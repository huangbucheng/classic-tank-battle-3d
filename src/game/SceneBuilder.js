import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { BOARD_W, BOARD_H, COLS, ROWS, TILE } from './config.js'

const BG = 0x0b1219

/** 相机、灯光、场地、色调与 Bloom 的拥有者；不关心游戏逻辑。 */
export class SceneBuilder {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance'
    })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.1
    this.renderer.outputColorSpace = THREE.SRGBColorSpace

    this.scene = new THREE.Scene()
    this.scene.background = new THREE.Color(BG)
    // 场地放大后相机更远，雾的近远平面按板面同步后移，保持同样的纵深感
    const extent = Math.max(BOARD_W, BOARD_H)
    this.scene.fog = new THREE.Fog(BG, extent * 1.9, extent * 4.1)

    this.camera = new THREE.PerspectiveCamera(45, 1, 0.1, 300)
    this.cameraDirection = new THREE.Vector3(0, 0.79, 0.62).normalize()
    this.baseCameraPosition = new THREE.Vector3()

    this._buildLights()
    this._buildArena()

    this.composer = new EffectComposer(this.renderer)
    this.composer.addPass(new RenderPass(this.scene, this.camera))
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.52, 0.5, 0.82)
    this.composer.addPass(this.bloom)
    this.composer.addPass(new OutputPass())

    this.shake = new THREE.Vector3()
    this.resize(Math.max(window.innerWidth, 1), Math.max(window.innerHeight, 1))
  }

  _buildLights() {
    const hemi = new THREE.HemisphereLight(0xa8cbe8, 0x17222d, 1.15)
    this.scene.add(hemi)

    const extent = Math.max(BOARD_W, BOARD_H)
    const key = new THREE.DirectionalLight(0xffeed6, 2.15)
    key.position.set(-extent * 0.45, extent * 0.9, extent * 0.38)
    key.castShadow = true
    key.shadow.mapSize.set(2048, 2048)
    const shadowHalf = extent / 2 + 6
    key.shadow.camera.left = -shadowHalf
    key.shadow.camera.right = shadowHalf
    key.shadow.camera.top = shadowHalf
    key.shadow.camera.bottom = -shadowHalf
    key.shadow.camera.near = 1
    key.shadow.camera.far = extent * 2.6
    key.shadow.bias = -0.0006
    key.shadow.normalBias = 0.02
    this.scene.add(key)

    const rim = new THREE.DirectionalLight(0x4c9dff, 0.85)
    rim.position.set(extent * 0.55, extent * 0.33, -extent * 0.5)
    this.scene.add(rim)

    const fill = new THREE.PointLight(0x46d5c4, 12, extent * 1.4, 2)
    fill.position.set(0, 8, 0)
    this.scene.add(fill)
  }

  _buildArena() {
    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(BOARD_W + 1.6, 1.1, BOARD_H + 1.6),
      new THREE.MeshStandardMaterial({ color: 0x16232f, roughness: 0.92, metalness: 0.12 })
    )
    slab.position.y = -0.57
    slab.receiveShadow = true
    this.scene.add(slab)

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(BOARD_W, BOARD_H),
      new THREE.MeshStandardMaterial({ color: 0x21313f, roughness: 0.95, metalness: 0.05 })
    )
    floor.rotation.x = -Math.PI / 2
    floor.position.y = 0.005
    floor.receiveShadow = true
    this.scene.add(floor)

    // 细网格线，强调经典格子地图
    const points = []
    for (let c = 0; c <= COLS; c += 1) {
      const x = c * TILE - BOARD_W / 2
      points.push(x, 0.02, -BOARD_H / 2, x, 0.02, BOARD_H / 2)
    }
    for (let r = 0; r <= ROWS; r += 1) {
      const z = r * TILE - BOARD_H / 2
      points.push(-BOARD_W / 2, 0.02, z, BOARD_W / 2, 0.02, z)
    }
    const gridGeo = new THREE.BufferGeometry()
    gridGeo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
    const grid = new THREE.LineSegments(
      gridGeo,
      new THREE.LineBasicMaterial({ color: 0x3a576e, transparent: true, opacity: 0.32 })
    )
    this.scene.add(grid)

    const frameMat = new THREE.MeshStandardMaterial({ color: 0x2a3c4c, roughness: 0.5, metalness: 0.7 })
    const glowMat = new THREE.MeshStandardMaterial({
      color: 0x1c4a52,
      emissive: 0x46d5c4,
      emissiveIntensity: 1.3,
      roughness: 0.35
    })
    const borders = [
      { w: BOARD_W + 1.6, d: 0.5, x: 0, z: -BOARD_H / 2 - 0.55 },
      { w: BOARD_W + 1.6, d: 0.5, x: 0, z: BOARD_H / 2 + 0.55 },
      { w: 0.5, d: BOARD_H + 1.6, x: -BOARD_W / 2 - 0.55, z: 0 },
      { w: 0.5, d: BOARD_H + 1.6, x: BOARD_W / 2 + 0.55, z: 0 }
    ]
    for (const b of borders) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(b.w, 0.55, b.d), frameMat)
      bar.position.set(b.x, 0.05, b.z)
      bar.castShadow = true
      bar.receiveShadow = true
      this.scene.add(bar)
      const strip = new THREE.Mesh(new THREE.BoxGeometry(b.w - 0.4, 0.04, b.d - 0.4), glowMat)
      strip.position.set(b.x, 0.35, b.z)
      this.scene.add(strip)
    }

    // 场地外一圈暗色台面与四角灯柱，增强沙盘感
    const table = new THREE.Mesh(
      new THREE.PlaneGeometry(120, 120),
      new THREE.MeshStandardMaterial({ color: 0x0e1720, roughness: 1 })
    )
    table.rotation.x = -Math.PI / 2
    table.position.y = -1.15
    table.receiveShadow = true
    this.scene.add(table)

    const pylonMat = new THREE.MeshStandardMaterial({ color: 0x30465a, roughness: 0.5, metalness: 0.6 })
    const lampMat = new THREE.MeshStandardMaterial({ color: 0x2d6b70, emissive: 0x46d5c4, emissiveIntensity: 2.2 })
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const px = sx * (BOARD_W / 2 + 1.5)
        const pz = sz * (BOARD_H / 2 + 1.5)
        const pylon = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 2.4, 8), pylonMat)
        pylon.position.set(px, 1.1, pz)
        pylon.castShadow = true
        this.scene.add(pylon)
        const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), lampMat)
        lamp.position.set(px, 2.45, pz)
        this.scene.add(lamp)
      }
    }
  }

  resize(width, height) {
    const w = Math.max(1, Math.floor(width))
    const h = Math.max(1, Math.floor(height))
    const aspect = w / h
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))
    // 取景半径按板面成比例（原 15×13 时等价于 16.5 / 17.8），保证整块场地完整入镜
    const fitV = BOARD_H * 0.635
    const fitH = BOARD_W * 0.593
    const distance = Math.max(fitV / tanHalf, fitH / (tanHalf * aspect))
    this.baseCameraPosition.copy(this.cameraDirection).multiplyScalar(distance)
    this.camera.aspect = aspect
    this.camera.position.copy(this.baseCameraPosition)
    this.camera.lookAt(0, 0, 0)
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(w, h, false)
    this.composer.setSize(w, h)
    this.bloom.resolution.set(w, h)
  }

  /** 低端设备/软件渲染时关掉 Bloom 并降像素比，优先保证操作跟手。 */
  setLowQuality() {
    if (this.lowQuality) return
    this.lowQuality = true
    this.bloom.enabled = false
    this.renderer.setPixelRatio(1)
    this.composer.setPixelRatio(1)
    this.resize(window.innerWidth, window.innerHeight)
  }

  render(shake = this.shake) {
    this.camera.position.copy(this.baseCameraPosition).add(shake)
    this.camera.lookAt(shake.x * 0.4, 0, shake.z * 0.4)
    this.composer.render()
  }

  dispose() {
    this.composer.dispose()
    this.renderer.dispose()
  }
}
