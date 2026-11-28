import * as THREE from 'three'

const MAX_PARTICLES = 720

/** 固定容量粒子池 + 爆炸闪光 + 镜头震动。所有对象数量有上限，长时间对局不会增长。 */
export class Effects {
  constructor(scene) {
    this.scene = scene
    this.particles = []
    this.geometry = new THREE.BufferGeometry()
    this.positions = new Float32Array(MAX_PARTICLES * 3)
    this.colors = new Float32Array(MAX_PARTICLES * 3)
    this.sizes = new Float32Array(MAX_PARTICLES)
    this.alphas = new Float32Array(MAX_PARTICLES)
    for (let i = 0; i < MAX_PARTICLES; i += 1) {
      this.particles.push({ life: 0, maxLife: 1, vx: 0, vy: 0, vz: 0, gravity: 0, size: 0 })
      this.positions[i * 3 + 1] = -999
      this.alphas[i] = 0
    }
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3))
    this.geometry.setAttribute('aColor', new THREE.BufferAttribute(this.colors, 3))
    this.geometry.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1))
    this.geometry.setAttribute('aAlpha', new THREE.BufferAttribute(this.alphas, 1))

    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute vec3 aColor;
        attribute float aSize;
        attribute float aAlpha;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vColor = aColor;
          vAlpha = aAlpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * (260.0 / max(1.0, -mv.z));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          if (vAlpha < 0.01) discard;
          float d = length(gl_PointCoord - vec2(0.5));
          if (d > 0.5) discard;
          float soft = smoothstep(0.5, 0.05, d);
          gl_FragColor = vec4(vColor, vAlpha * soft);
        }
      `
    })
    this.points = new THREE.Points(this.geometry, this.material)
    this.points.frustumCulled = false
    this.scene.add(this.points)

    this.flashGeometry = new THREE.SphereGeometry(1, 12, 10)
    this.flashes = []
    this.shakeAmount = 0
    this.shakeVector = new THREE.Vector3()
    this.cursor = 0

    // 击毁 / 重新部署的过渡道具：数量有上限，重置时全部清理
    this.wreckGeometry = new THREE.BoxGeometry(1.65, 0.34, 2.05)
    this.wreckMaterial = new THREE.MeshStandardMaterial({ color: 0x273039, roughness: 0.95, metalness: 0.18 })
    this.beamGeometry = new THREE.CylinderGeometry(0.45, 0.78, 3.6, 20, 1, true)
    this.ringGeometry = new THREE.RingGeometry(0.62, 0.92, 32)
    this.wrecks = []
    this.smokeSources = []
    this.deployBeams = []
    this.time = 0
  }

  _emit(x, y, z, color, opts = {}) {
    const index = this.cursor
    this.cursor = (this.cursor + 1) % MAX_PARTICLES
    const p = this.particles[index]
    p.life = opts.life ?? 0.6
    p.maxLife = p.life
    p.vx = opts.vx ?? 0
    p.vy = opts.vy ?? 0
    p.vz = opts.vz ?? 0
    p.gravity = opts.gravity ?? 9
    p.size = opts.size ?? 8
    const c = new THREE.Color(color)
    this.colors[index * 3] = c.r
    this.colors[index * 3 + 1] = c.g
    this.colors[index * 3 + 2] = c.b
    this.positions[index * 3] = x
    this.positions[index * 3 + 1] = y
    this.positions[index * 3 + 2] = z
    this.sizes[index] = p.size
    this.alphas[index] = 1
  }

  explosion(x, z, color = 0xffb067, power = 1) {
    const count = Math.min(34, Math.round(24 * power))
    for (let i = 0; i < count; i += 1) {
      const a = Math.random() * Math.PI * 2
      const speed = (1.5 + Math.random() * 5) * power
      this._emit(x, 0.55 + Math.random() * 0.4, z, i % 3 === 0 ? 0xfff0c0 : color, {
        vx: Math.cos(a) * speed,
        vz: Math.sin(a) * speed,
        vy: 1.4 + Math.random() * 3.6,
        gravity: 8,
        size: 7 + Math.random() * 9,
        life: 0.45 + Math.random() * 0.55
      })
    }
    this._addFlash(x, z, color, 1.1 * power)
    this.shake(0.32 * power)
  }

  debris(x, z, color = 0xa9614a, count = 10) {
    for (let i = 0; i < count; i += 1) {
      const a = Math.random() * Math.PI * 2
      this._emit(x, 0.3 + Math.random() * 0.5, z, color, {
        vx: Math.cos(a) * (1 + Math.random() * 3),
        vz: Math.sin(a) * (1 + Math.random() * 3),
        vy: 1 + Math.random() * 2.4,
        gravity: 12,
        size: 6 + Math.random() * 6,
        life: 0.5 + Math.random() * 0.4
      })
    }
  }

  sparks(x, z, color = 0x8fe8ff, count = 7) {
    for (let i = 0; i < count; i += 1) {
      const a = Math.random() * Math.PI * 2
      this._emit(x, 0.8, z, color, {
        vx: Math.cos(a) * (2 + Math.random() * 3),
        vz: Math.sin(a) * (2 + Math.random() * 3),
        vy: 0.6 + Math.random() * 2,
        gravity: 5,
        size: 4 + Math.random() * 5,
        life: 0.22 + Math.random() * 0.25
      })
    }
  }

  muzzle(x, z, dir, color = 0xffd79a) {
    for (let i = 0; i < 8; i += 1) {
      this._emit(x, 1.05, z, color, {
        vx: dir.x * (3 + Math.random() * 4) + (Math.random() - 0.5) * 2,
        vz: dir.z * (3 + Math.random() * 4) + (Math.random() - 0.5) * 2,
        vy: (Math.random() - 0.5) * 1.5,
        gravity: 1,
        size: 6 + Math.random() * 7,
        life: 0.12 + Math.random() * 0.16
      })
    }
    this.shake(0.055)
  }

  _removeWreck(key) {
    const index = this.wrecks.findIndex((w) => w.key === key)
    if (index === -1) return
    this.scene.remove(this.wrecks[index].mesh)
    this.wrecks.splice(index, 1)
  }

  /** 击毁处留下压扁的残骸与余烬，最多同时保留 4 处。 */
  wreck(x, z, color, key, life = 2) {
    this._removeWreck(key)
    const mesh = new THREE.Mesh(this.wreckGeometry, this.wreckMaterial)
    mesh.position.set(x, 0.18, z)
    mesh.rotation.set(0, (Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.18)
    mesh.castShadow = true
    mesh.receiveShadow = true
    this.scene.add(mesh)
    this.wrecks.push({ key, mesh, life, maxLife: life })
    if (this.wrecks.length > 4) {
      const oldest = this.wrecks.shift()
      this.scene.remove(oldest.mesh)
    }
    for (let i = 0; i < 10; i += 1) {
      const a = Math.random() * Math.PI * 2
      this._emit(x, 0.35, z, i % 3 === 0 ? 0xffc27a : color, {
        vx: Math.cos(a) * (0.7 + Math.random() * 1.6),
        vz: Math.sin(a) * (0.7 + Math.random() * 1.6),
        vy: 0.6 + Math.random() * 1.4,
        gravity: 4,
        size: 5 + Math.random() * 7,
        life: 0.4 + Math.random() * 0.45
      })
    }
  }

  /** 残骸持续冒烟：按固定间隔从粒子池发烟，不额外创建对象。 */
  wreckSmoke(x, z, color, key, life = 2) {
    this.smokeSources = this.smokeSources.filter((s) => s.key !== key)
    this.smokeSources.push({ key, x, z, color, life, timer: 0 })
    if (this.smokeSources.length > 4) this.smokeSources.shift()
  }

  _disposeBeam(entry) {
    this.scene.remove(entry.beam, entry.ring)
    entry.beamMat.dispose()
    entry.ringMat.dispose()
  }

  /** 出生点部署光束 + 地面扩散环 + 上升光粒，配合 TankModel 的凝聚动画。 */
  deployBeam(x, z, color, duration = 0.9) {
    const beamMat = new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending,
      depthWrite: false, side: THREE.DoubleSide
    })
    const beam = new THREE.Mesh(this.beamGeometry, beamMat)
    beam.position.set(x, 1.8, z)
    this.scene.add(beam)
    const ringMat = new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending,
      depthWrite: false, side: THREE.DoubleSide
    })
    const ring = new THREE.Mesh(this.ringGeometry, ringMat)
    ring.rotation.x = -Math.PI / 2
    ring.position.set(x, 0.07, z)
    this.scene.add(ring)
    this.deployBeams.push({ beam, ring, beamMat, ringMat, life: duration, maxLife: duration })
    if (this.deployBeams.length > 4) this._disposeBeam(this.deployBeams.shift())
    for (let i = 0; i < 24; i += 1) {
      const a = Math.random() * Math.PI * 2
      const radius = Math.random() * 0.85
      this._emit(x + Math.cos(a) * radius, 0.15 + Math.random() * 1.4, z + Math.sin(a) * radius, color, {
        vx: Math.cos(a) * 0.45,
        vz: Math.sin(a) * 0.45,
        vy: 1.6 + Math.random() * 2.2,
        gravity: -0.25,
        size: 5 + Math.random() * 9,
        life: 0.45 + Math.random() * 0.5
      })
    }
    this.shake(0.1)
  }

  _addFlash(x, z, color, scale) {
    const material = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    })
    const mesh = new THREE.Mesh(this.flashGeometry, material)
    mesh.position.set(x, 0.7, z)
    mesh.scale.setScalar(0.25)
    this.scene.add(mesh)
    this.flashes.push({ mesh, life: 0.34, maxLife: 0.34, scale })
  }

  shake(amount) {
    this.shakeAmount = Math.min(0.9, this.shakeAmount + amount)
  }

  getShake() {
    return this.shakeVector
  }

  update(dt) {
    this.time += dt
    for (let i = 0; i < MAX_PARTICLES; i += 1) {
      const p = this.particles[i]
      if (p.life <= 0) continue
      p.life -= dt
      if (p.life <= 0) {
        this.alphas[i] = 0
        this.positions[i * 3 + 1] = -999
        continue
      }
      p.vy -= p.gravity * dt
      this.positions[i * 3] += p.vx * dt
      this.positions[i * 3 + 1] += p.vy * dt
      this.positions[i * 3 + 2] += p.vz * dt
      if (this.positions[i * 3 + 1] < 0.05) {
        this.positions[i * 3 + 1] = 0.05
        p.vy *= -0.28
        p.vx *= 0.72
        p.vz *= 0.72
      }
      this.alphas[i] = Math.min(1, p.life / (p.maxLife * 0.6))
    }
    this.geometry.attributes.position.needsUpdate = true
    this.geometry.attributes.aColor.needsUpdate = true
    this.geometry.attributes.aSize.needsUpdate = true
    this.geometry.attributes.aAlpha.needsUpdate = true

    for (let i = this.flashes.length - 1; i >= 0; i -= 1) {
      const f = this.flashes[i]
      f.life -= dt
      if (f.life <= 0) {
        this.scene.remove(f.mesh)
        f.mesh.material.dispose()
        this.flashes.splice(i, 1)
        continue
      }
      const t = 1 - f.life / f.maxLife
      f.mesh.scale.setScalar(0.25 + t * f.scale * 2.2)
      f.mesh.material.opacity = 0.85 * (1 - t)
    }

    for (let i = this.smokeSources.length - 1; i >= 0; i -= 1) {
      const s = this.smokeSources[i]
      s.life -= dt
      s.timer -= dt
      if (s.life <= 0) {
        this.smokeSources.splice(i, 1)
        continue
      }
      if (s.timer <= 0) {
        s.timer = 0.07
        const fade = Math.min(1, s.life / 0.5)
        this._emit(s.x + (Math.random() - 0.5) * 0.4, 0.45, s.z + (Math.random() - 0.5) * 0.4,
          Math.random() < 0.18 ? s.color : 0x68727a, {
            vx: (Math.random() - 0.5) * 0.5,
            vz: (Math.random() - 0.5) * 0.5,
            vy: 0.7 + Math.random() * 0.5,
            gravity: -0.18,
            size: 9 + Math.random() * 9,
            life: (1.1 + Math.random() * 0.6) * fade
          })
      }
    }

    for (let i = this.wrecks.length - 1; i >= 0; i -= 1) {
      const w = this.wrecks[i]
      w.life -= dt
      if (w.life <= 0) {
        this.scene.remove(w.mesh)
        this.wrecks.splice(i, 1)
      }
    }

    for (let i = this.deployBeams.length - 1; i >= 0; i -= 1) {
      const entry = this.deployBeams[i]
      entry.life -= dt
      if (entry.life <= 0) {
        this._disposeBeam(entry)
        this.deployBeams.splice(i, 1)
        continue
      }
      const t = 1 - entry.life / entry.maxLife
      const pulse = 0.72 + Math.sin(this.time * 18) * 0.18
      entry.beam.scale.set(1 - t * 0.35, 1, 1 - t * 0.35)
      entry.beamMat.opacity = 0.36 * (1 - t) * pulse
      entry.ring.scale.setScalar(1 + t * 1.2)
      entry.ringMat.opacity = 0.85 * (1 - t)
    }

    this.shakeAmount = Math.max(0, this.shakeAmount - dt * 1.6)
    const s = this.shakeAmount
    this.shakeVector.set((Math.random() - 0.5) * s, (Math.random() - 0.5) * s * 0.6, (Math.random() - 0.5) * s)
  }

  clear() {
    for (let i = 0; i < MAX_PARTICLES; i += 1) {
      this.particles[i].life = 0
      this.alphas[i] = 0
      this.positions[i * 3 + 1] = -999
    }
    for (const f of this.flashes) {
      this.scene.remove(f.mesh)
      f.mesh.material.dispose()
    }
    this.flashes.length = 0
    for (const w of this.wrecks) this.scene.remove(w.mesh)
    this.wrecks.length = 0
    this.smokeSources.length = 0
    for (const entry of this.deployBeams) this._disposeBeam(entry)
    this.deployBeams.length = 0
    this.shakeAmount = 0
  }

  dispose() {
    this.clear()
    this.scene.remove(this.points)
    this.geometry.dispose()
    this.material.dispose()
    this.flashGeometry.dispose()
    this.wreckGeometry.dispose()
    this.wreckMaterial.dispose()
    this.beamGeometry.dispose()
    this.ringGeometry.dispose()
  }
}
