import * as THREE from 'three'

const box = (w, h, d, material, x = 0, y = 0, z = 0) => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material)
  mesh.position.set(x, y, z)
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

/** 程序化低多边形坦克：车体、斜面装甲、炮塔、炮管、双侧履带、阵营发光条。 */
export class TankModel {
  constructor(scene, { armor, accent, glow }) {
    this.group = new THREE.Group()
    this.wheels = []
    this.flashTime = 0
    this.recoil = 0
    this.invulnUntil = 0
    this.shieldActive = false
    this.time = 0
    this.deployState = 'active'
    this.deployProgress = 1
    this.deployY = 0
    this.deployGlow = 0

    this.armorMat = new THREE.MeshStandardMaterial({
      color: armor,
      roughness: 0.48,
      metalness: 0.55,
      emissive: new THREE.Color(glow),
      emissiveIntensity: 0.12
    })
    this.darkMat = new THREE.MeshStandardMaterial({ color: 0x18242f, roughness: 0.85, metalness: 0.3 })
    this.metalMat = new THREE.MeshStandardMaterial({ color: 0x64798a, roughness: 0.38, metalness: 0.85 })
    this.glowMat = new THREE.MeshStandardMaterial({
      color: accent,
      emissive: accent,
      emissiveIntensity: 2.0,
      roughness: 0.3
    })
    this.baseColors = {
      armor: this.armorMat.color.clone(),
      metal: this.metalMat.color.clone(),
      glow: this.glowMat.color.clone()
    }
    this.baseGlowIntensity = this.glowMat.emissiveIntensity

    // 履带
    for (const side of [-1, 1]) {
      const track = new THREE.Group()
      track.position.x = side * 0.72
      const belt = box(0.42, 0.46, 2.0, this.darkMat, 0, 0.32, 0)
      track.add(belt)
      for (let i = 0; i < 5; i += 1) {
        const wheel = new THREE.Mesh(
          new THREE.CylinderGeometry(0.19, 0.19, 0.46, 10),
          this.metalMat
        )
        wheel.rotation.z = Math.PI / 2
        wheel.position.set(0, 0.32, -0.78 + i * 0.39)
        wheel.castShadow = true
        track.add(wheel)
        this.wheels.push(wheel)
      }
      const stripe = box(0.44, 0.08, 1.9, this.glowMat, side * 0.01, 0.56, 0)
      stripe.scale.set(0.98, 1, 1)
      track.add(stripe)
      this.group.add(track)
    }

    // 底盘与斜面首上装甲
    this.group.add(box(1.4, 0.4, 1.85, this.darkMat, 0, 0.44, 0))
    const glacis = box(1.4, 0.26, 0.62, this.armorMat, 0, 0.62, -0.78)
    glacis.rotation.x = -0.5
    this.group.add(glacis)
    this.group.add(box(1.22, 0.3, 1.45, this.armorMat, 0, 0.78, 0.1))

    // 阵营标识
    this.group.add(box(1.0, 0.055, 0.12, this.glowMat, 0, 0.95, 0.72))
    this.group.add(box(0.055, 0.05, 0.9, this.glowMat, -0.62, 0.95, 0.1))
    this.group.add(box(0.055, 0.05, 0.9, this.glowMat, 0.62, 0.95, 0.1))

    // 炮塔 + 炮管（整体做后坐）
    const turret = new THREE.Group()
    turret.position.set(0, 1.05, -0.05)
    const dome = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.58, 0.36, 8), this.armorMat)
    dome.castShadow = true
    dome.receiveShadow = true
    turret.add(dome)
    turret.add(box(0.72, 0.12, 0.72, this.darkMat, 0, 0.22, 0))
    const hatch = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.1, 8), this.metalMat)
    hatch.position.set(0, 0.3, 0.12)
    hatch.castShadow = true
    turret.add(hatch)

    this.cannon = new THREE.Group()
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 1.15, 10), this.metalMat)
    barrel.rotation.x = Math.PI / 2
    barrel.position.set(0, 0, -0.62)
    barrel.castShadow = true
    this.cannon.add(barrel)
    const muzzle = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.18, 10), this.darkMat)
    muzzle.rotation.x = Math.PI / 2
    muzzle.position.set(0, 0, -1.2)
    muzzle.castShadow = true
    this.cannon.add(muzzle)
    const barrelRing = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.035, 6, 12), this.glowMat)
    barrelRing.position.set(0, 0, -0.95)
    this.cannon.add(barrelRing)
    turret.add(this.cannon)
    this.group.add(turret)

    // 天线
    const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.025, 0.8, 6), this.metalMat)
    antenna.position.set(0.42, 1.42, 0.32)
    antenna.rotation.z = -0.16
    this.group.add(antenna)
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), this.glowMat)
    tip.position.set(0.49, 1.82, 0.32)
    this.group.add(tip)

    // 护盾能量环
    this.shieldRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.2, 0.055, 8, 40),
      new THREE.MeshBasicMaterial({ color: 0x7fd8ff, transparent: true, opacity: 0.75 })
    )
    this.shieldRing.rotation.x = Math.PI / 2
    this.shieldRing.position.y = 0.55
    this.shieldRing.visible = false
    this.group.add(this.shieldRing)

    // 复活落点光圈
    this.pad = new THREE.Mesh(
      new THREE.RingGeometry(0.75, 0.95, 32),
      new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.35, side: THREE.DoubleSide })
    )
    this.pad.rotation.x = -Math.PI / 2
    this.pad.position.y = 0.04
    this.group.add(this.pad)

    scene.add(this.group)
  }

  _restoreDeployMaterials() {
    this.armorMat.color.copy(this.baseColors.armor)
    this.metalMat.color.copy(this.baseColors.metal)
    this.glowMat.color.copy(this.baseColors.glow)
    this.glowMat.emissiveIntensity = this.baseGlowIntensity
  }

  setPose(x, z, angle) {
    const y = this.deployState === 'wrecked' ? 0.02 : this.deployY
    this.group.position.set(x, y, z)
    this.group.rotation.y = angle
  }

  setShield(active) {
    this.shieldActive = active
    this.shieldRing.visible = active && this.deployState === 'active'
  }

  setInvulnerable(until) {
    this.invulnUntil = until
  }

  /** 击毁 → 残骸 → 部署光束凝聚 → 可操作，视觉状态与 deploy 状态机严格一致。 */
  setDeploy(state, progress = 0) {
    const p = Math.max(0, Math.min(1, progress))
    this.deployState = state
    this.deployProgress = p
    this._restoreDeployMaterials()
    this.group.rotation.z = 0
    this.pad.visible = state !== 'wrecked'
    this.shieldRing.visible = this.shieldActive && state === 'active'

    if (state === 'wrecked') {
      this.deployY = 0.02
      this.deployGlow = 0
      this.group.visible = true
      this.group.position.y = this.deployY
      this.group.scale.set(1, 0.35, 1)
      this.group.rotation.z = 0.14
      this.armorMat.color.set(0x273039)
      this.metalMat.color.set(0x3d454b)
      this.glowMat.color.set(0x4b4038)
      this.glowMat.emissiveIntensity = 0.05
      return
    }

    if (state === 'returning') {
      const eased = 1 - Math.pow(1 - p, 3)
      const scale = 0.08 + 0.92 * eased
      this.deployY = (1 - p) * 0.55
      this.deployGlow = (1 - p) * 1.5
      this.group.visible = true
      this.group.position.y = this.deployY
      this.group.scale.setScalar(scale)
      this.pad.material.opacity = 0.35 + p * 0.45
      return
    }

    this.deployY = 0
    this.deployGlow = 0
    this.group.visible = true
    this.group.position.y = 0
    this.group.scale.setScalar(1)
    this.pad.material.opacity = 0.3
  }

  flash() {
    this.flashTime = 0.22
  }

  fire() {
    this.recoil = 0.28
  }

  muzzlePosition(target = new THREE.Vector3()) {
    target.set(0, 1.05, -1.55)
    return this.group.localToWorld(target)
  }

  update(dt, moving, now) {
    this.time += dt
    for (const wheel of this.wheels) wheel.rotation.x += moving * dt * 7
    const r = Math.max(0, this.recoil - dt * 1.6)
    this.recoil = r
    this.cannon.position.z = -r
    const f = Math.max(0, this.flashTime - dt)
    this.flashTime = f
    this.armorMat.emissiveIntensity = 0.12 + f * 5 + this.deployGlow
    const blinking = now < this.invulnUntil && Math.sin(now * 26) < -0.2
    this.shieldRing.visible = this.shieldActive && this.deployState === 'active'
    if (this.shieldRing.visible) {
      this.shieldRing.rotation.z += dt * 1.4
      this.shieldRing.material.opacity = 0.55 + Math.sin(this.time * 5) * 0.2
    }
    if (this.deployState === 'returning') {
      this.pad.material.opacity = 0.35 + this.deployProgress * 0.45
    } else if (this.deployState !== 'wrecked') {
      this.pad.material.opacity = 0.22 + Math.sin(this.time * 2.4) * 0.1
    }
    this.group.visible = this.deployState === 'wrecked' ? true : !blinking
  }

  dispose() {
    this.group.traverse((obj) => {
      if (obj.isMesh) {
        obj.geometry.dispose()
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose())
        else obj.material.dispose()
      }
    })
    this.group.parent?.remove(this.group)
  }
}
