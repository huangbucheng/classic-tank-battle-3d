import * as THREE from 'three'
import { COLS, ROWS, TILE, BRICK_HP, FORTIFIED_HP, parseMap, tileToWorld, isTankBlockedChar, isBulletBlockedChar } from './config.js'

const makeBox = (w, h, d, material, x, y, z) => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material)
  mesh.position.set(x, y, z)
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

/** 砖 / 钢 / 水 / 草的程序化模型，以及受损、摧毁与重置。 */
export class WorldModel {
  constructor(scene) {
    this.scene = scene
    const { tiles, spawns } = parseMap()
    this.tiles = tiles
    this.spawns = spawns
    this.objects = new Map()
    this.grassGroups = []
    this.time = 0

    this.brickMats = [0xa9614a, 0xb96b4d, 0x96513c, 0xc27a58].map(
      (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.92, metalness: 0.05 })
    )
    this.mortarMat = new THREE.MeshStandardMaterial({ color: 0x4a332c, roughness: 1 })
    // 加固工事：橄榄色分层混凝土，明显区别于红砖与蓝灰钢墙
    this.fortifiedMat = new THREE.MeshStandardMaterial({ color: 0x6b6a4e, roughness: 0.86, metalness: 0.22 })
    this.steelMat = new THREE.MeshStandardMaterial({ color: 0x6e8294, roughness: 0.32, metalness: 0.88 })
    this.steelTopMat = new THREE.MeshStandardMaterial({ color: 0x92a6b6, roughness: 0.28, metalness: 0.9 })
    this.rivetMat = new THREE.MeshStandardMaterial({ color: 0xc6d6e2, roughness: 0.3, metalness: 0.95 })
    this.steelGlowMat = new THREE.MeshStandardMaterial({
      color: 0x244a5a, emissive: 0x3aa0c8, emissiveIntensity: 1.1, roughness: 0.4
    })
    this.basinMat = new THREE.MeshStandardMaterial({ color: 0x0a2233, roughness: 0.6, metalness: 0.2 })
    this.grassMat = new THREE.MeshStandardMaterial({
      color: 0x4e9b62,
      roughness: 0.9,
      transparent: true,
      opacity: 0.76,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide
    })
    this.waterMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: `
        uniform float uTime;
        varying vec2 vUv;
        varying float vWave;
        void main() {
          vUv = uv;
          vec3 p = position;
          float w = sin(p.x * 5.0 + uTime * 1.7) * 0.035 + cos(p.y * 6.5 - uTime * 1.3) * 0.035;
          p.z += w;
          vWave = w;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        varying vec2 vUv;
        varying float vWave;
        void main() {
          float bands = sin((vUv.x + vUv.y) * 20.0 + uTime * 2.2) * 0.5 + 0.5;
          vec3 deep = vec3(0.025, 0.13, 0.24);
          vec3 shallow = vec3(0.10, 0.42, 0.58);
          vec3 col = mix(deep, shallow, clamp(bands * 0.35 + vWave * 5.0 + 0.25, 0.0, 1.0));
          gl_FragColor = vec4(col, 0.86);
        }
      `
    })

    for (let row = 0; row < ROWS; row += 1) {
      for (let col = 0; col < COLS; col += 1) {
        const type = this.tiles[row][col].type
        if (type === '.') continue
        const group = this._buildTile(type, col, row)
        const { x, z } = tileToWorld(col, row)
        group.position.set(x, 0, z)
        this.scene.add(group)
        this.objects.set(`${col},${row}`, { group, type, originalType: type })
      }
    }

    this._buildSpawnPads()
  }

  _buildTile(type, col, row) {
    const group = new THREE.Group()
    if (type === 'B') {
      group.add(makeBox(1.92, 0.1, 1.92, this.mortarMat, 0, 0.05, 0))
      const positions = [
        [-0.49, 0.3, -0.49], [0.49, 0.3, -0.49],
        [-0.49, 0.3, 0.49], [0.49, 0.3, 0.49]
      ]
      positions.forEach((p, i) => {
        const brick = makeBox(0.92, 0.44, 0.92, this.brickMats[i % this.brickMats.length], p[0], p[1], p[2])
        brick.rotation.y = ((col * 7 + row * 11 + i * 13) % 9 - 4) * 0.008
        group.add(brick)
      })
      positions.slice(0, 2).forEach((p, i) => {
        const brick = makeBox(0.9, 0.4, 0.9, this.brickMats[(i + 2) % this.brickMats.length], p[0] * 0.5, 0.76, p[2] * 0.5)
        brick.rotation.y = 0.02 + i * 0.03
        group.add(brick)
      })
    } else if (type === 'S') {
      group.add(makeBox(1.86, 0.82, 1.86, this.steelMat, 0, 0.45, 0))
      group.add(makeBox(1.66, 0.14, 1.66, this.steelTopMat, 0, 0.93, 0))
      group.add(makeBox(1.7, 0.05, 0.14, this.steelGlowMat, 0, 1.01, -0.72))
      group.add(makeBox(1.7, 0.05, 0.14, this.steelGlowMat, 0, 1.01, 0.72))
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const rivet = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), this.rivetMat)
          rivet.position.set(sx * 0.72, 1.02, sz * 0.72)
          group.add(rivet)
        }
      }
    } else if (type === 'F') {
      // 加固工事：底座 + 3 层收分混凝土块 + 金属护角 + 顶部发光压条（受损时逐层隐藏尾部子物体）
      group.add(makeBox(1.9, 0.12, 1.9, this.mortarMat, 0, 0.06, 0))
      for (let layer = 0; layer < 3; layer += 1) {
        const w = 1.72 - layer * 0.14
        const block = makeBox(w, 0.3, w, this.fortifiedMat, 0, 0.22 + layer * 0.3, 0)
        block.rotation.y = ((col * 3 + row * 5 + layer) % 5 - 2) * 0.01
        group.add(block)
      }
      for (let i = 0; i < 4; i += 1) {
        const sx = i % 2 === 0 ? -1 : 1
        const sz = i < 2 ? -1 : 1
        group.add(makeBox(0.16, 0.9, 0.16, this.steelTopMat, sx * 0.82, 0.5, sz * 0.82))
      }
      group.add(makeBox(1.5, 0.1, 1.5, this.steelGlowMat, 0, 1.02, 0))
    } else if (type === 'W') {
      group.add(makeBox(1.98, 0.14, 1.98, this.basinMat, 0, -0.02, 0))
      const surface = new THREE.Mesh(new THREE.PlaneGeometry(1.98, 1.98, 10, 10), this.waterMat)
      surface.rotation.x = -Math.PI / 2
      surface.position.y = 0.08
      surface.renderOrder = 2
      group.add(surface)
    } else if (type === 'G') {
      for (let i = 0; i < 9; i += 1) {
        const angle = (i / 9) * Math.PI * 2 + col * 0.7
        const radius = 0.35 + ((i * 37 + col * 13 + row * 7) % 50) / 100
        const blade = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.62, 4), this.grassMat)
        blade.position.set(Math.cos(angle) * radius, 0.3, Math.sin(angle) * radius)
        blade.rotation.z = Math.cos(angle) * 0.25
        blade.rotation.x = Math.sin(angle) * 0.25
        blade.renderOrder = 20
        group.add(blade)
      }
      this.grassGroups.push(group)
    }
    return group
  }

  _buildSpawnPads() {
    const colors = { P: 0x46d5c4, N: 0xef8b62 }
    for (const key of ['P', 'N']) {
      const spawn = this.spawns[key]
      if (!spawn) continue
      const { x, z } = tileToWorld(spawn.col, spawn.row)
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.62, 0.82, 32),
        new THREE.MeshBasicMaterial({ color: colors[key], transparent: true, opacity: 0.38, side: THREE.DoubleSide })
      )
      ring.rotation.x = -Math.PI / 2
      ring.position.set(x, 0.035, z)
      this.scene.add(ring)
    }
  }

  typeAt(col, row) {
    if (col < 0 || row < 0 || col >= COLS || row >= ROWS) return 'OUT'
    return this.tiles[row][col].type
  }

  isTankBlocked(col, row) {
    const type = this.typeAt(col, row)
    return type === 'OUT' || isTankBlockedChar(type)
  }

  isBulletBlocked(col, row) {
    const type = this.typeAt(col, row)
    return type === 'OUT' || isBulletBlockedChar(type)
  }

  /** 返回 {changed, destroyed, type, position}；钢墙只有穿甲弹能摧毁。 */
  damage(col, row, pierce) {
    const tile = this.tiles[row]?.[col]
    if (!tile) return { changed: false, destroyed: false, type: 'OUT' }
    const obj = this.objects.get(`${col},${row}`)
    if (!obj) return { changed: false, destroyed: false, type: tile.type }
    const { x, z } = tileToWorld(col, row)
    const type = tile.type

    if (type === 'B' || type === 'F') {
      const maxHp = type === 'F' ? FORTIFIED_HP : BRICK_HP
      tile.hp -= pierce ? 2 : 1
      if (tile.hp <= 0) {
        tile.type = '.'
        obj.group.visible = false
        return { changed: true, destroyed: true, type, position: { x, z } }
      }
      // 按已损失耐久逐层隐藏顶部子物体（砖墙 2 段、加固工事 4 段）
      const lost = Math.min(obj.group.children.length, (maxHp - tile.hp) * 2)
      for (let i = 1; i <= lost; i += 1) {
        obj.group.children[obj.group.children.length - i].visible = false
      }
      return { changed: true, destroyed: false, type, position: { x, z } }
    }
    if (type === 'S' && pierce) {
      tile.type = '.'
      obj.group.visible = false
      return { changed: true, destroyed: true, type: 'S', position: { x, z } }
    }
    return { changed: false, destroyed: false, type, position: { x, z } }
  }

  reset() {
    for (const [key, obj] of this.objects) {
      const [col, row] = key.split(',').map(Number)
      obj.group.visible = true
      for (const child of obj.group.children) child.visible = true
      const tile = this.tiles[row][col]
      tile.type = obj.originalType
      tile.hp = obj.originalType === 'B' ? BRICK_HP
        : obj.originalType === 'F' ? FORTIFIED_HP
          : obj.originalType === 'S' ? Infinity : 0
    }
  }

  update(dt) {
    this.time += dt
    this.waterMat.uniforms.uTime.value = this.time
    for (let i = 0; i < this.grassGroups.length; i += 1) {
      this.grassGroups[i].rotation.y = Math.sin(this.time * 0.9 + i) * 0.035
    }
  }

  dispose() {
    for (const obj of this.objects.values()) {
      obj.group.traverse((child) => {
        if (child.isMesh) child.geometry.dispose()
      })
      this.scene.remove(obj.group)
    }
    this.objects.clear()
  }
}
