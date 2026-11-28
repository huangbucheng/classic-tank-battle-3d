import * as THREE from 'three'
import { SceneBuilder } from './SceneBuilder.js'
import { TankModel } from './TankModel.js'
import { WorldModel } from './WorldModel.js'
import { Effects } from './Effects.js'
import { SoundKit } from './audio.js'
import {
  COLS, ROWS, TILE, BOARD_W, BOARD_H, DIRS, DIFFICULTY, PICKUP_TYPES,
  PLAYER_SPEED, BULLET_SPEED, BULLET_DAMAGE, MATCH_SECONDS, INVULN_SECONDS,
  PICKUP_INTERVAL, PICKUP_LIFETIME, MAX_PICKUPS, COMBO_WINDOW,
  RESPAWN_DELAY, MATERIALIZE_SECONDS, DEATH_SLOWMO_SECONDS, DEATH_SLOWMO_SCALE,
  FINISH_SETTLE_SECONDS, NPC_AIM_RANGE, NPC_PICKUP_RANGE,
  tileToWorld, worldToTile
} from './config.js'
import {
  createTankState, applyDamage, consumeRevive, registerHit, addScore,
  fireParams, canFire, consumePierceShot, applyPickup, activeEffects,
  isProtected, decideWinner
} from './rules.js'
import { bfs, hasLineOfSight } from './pathfinder.js'

const TANK_HALF = 0.7
const HIT_HALF = 0.86
const BULLET_LIFE = 3.2
const FIXED_STEP = 1 / 60
const COLORS = {
  player: { armor: 0x2f8f96, accent: 0x46d5c4, glow: 0x1c6d70, bullet: 0xa5fff0 },
  npc: { armor: 0xa35a42, accent: 0xef8b62, glow: 0x7b3b28, bullet: 0xffc08a }
}

const dirFromVector = (dx, dz) => {
  if (dz < 0) return 'up'
  if (dz > 0) return 'down'
  if (dx < 0) return 'left'
  return 'right'
}

/** 游戏主循环与全部运行时状态。Vue 只通过 onState 快照与公开方法访问它。 */
export class GameEngine {
  constructor({ canvas, onState = () => {}, onNotice = () => {}, onMuteChange = () => {} }) {
    this.onState = onState
    this.onNotice = onNotice
    this.onMuteChange = onMuteChange

    this.audio = new SoundKit()
    this.stage = new SceneBuilder(canvas)
    this.world = new WorldModel(this.stage.scene)
    this.effects = new Effects(this.stage.scene)

    this.tanks = {
      player: this._createTank('player', 'P', 'up'),
      npc: this._createTank('npc', 'N', 'down')
    }

    this.bulletGroup = new THREE.Group()
    this.pickupGroup = new THREE.Group()
    this.stage.scene.add(this.bulletGroup, this.pickupGroup)
    this._createBulletAssets()

    this.bullets = []
    this.pickups = []
    this.bulletId = 0
    this.pickupId = 0
    this.phase = 'ready'
    this.status = null
    this.difficulty = 'normal'
    this.now = 0
    this.timeLeft = MATCH_SECONDS
    this.pickupTimer = PICKUP_INTERVAL
    this.stateAccumulator = 0
    this.simAccumulator = 0
    this.perfFrames = 0
    this.perfTime = 0
    this.input = { up: false, down: false, left: false, right: false, fire: false }
    this.inputOrder = []
    this.brain = { path: [], pathAt: 0, decisionAt: 0, dodgeUntil: 0, dodgeDir: null, stuckFor: 0, lastX: 0, lastZ: 0 }
    this.finishing = false
    this.finishIn = 0
    this.pendingStatus = null
    this.timeScale = 1
    this.slowmoRemaining = 0

    this.clock = new THREE.Clock()
    this._bindEvents()
    this._pushState()
    this._loop = this._loop.bind(this)
    this.raf = requestAnimationFrame(this._loop)
  }

  _createTank(side, spawnKey, dir) {
    const c = COLORS[side]
    const model = new TankModel(this.stage.scene, c)
    const pos = tileToWorld(this.world.spawns[spawnKey].col, this.world.spawns[spawnKey].row)
    const tank = {
      side, state: createTankState(side), model,
      x: pos.x, z: pos.z, dir, angle: DIRS[dir].angle, moving: 0,
      deploy: 'active', respawnIn: 0
    }
    model.setDeploy('active', 1)
    model.setPose(tank.x, tank.z, tank.angle)
    return tank
  }

  _createBulletAssets() {
    this.bulletCoreGeo = new THREE.SphereGeometry(0.15, 12, 10)
    this.bulletHaloGeo = new THREE.SphereGeometry(0.3, 10, 8)
    this.bulletTailGeo = new THREE.CylinderGeometry(0.045, 0.13, 0.8, 8)
    this.bulletMats = {
      player: {
        core: new THREE.MeshBasicMaterial({ color: 0xd8fff8 }),
        halo: new THREE.MeshBasicMaterial({ color: 0x46d5c4, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }),
        tail: new THREE.MeshBasicMaterial({ color: 0x6ff0dd, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false })
      },
      npc: {
        core: new THREE.MeshBasicMaterial({ color: 0xffe4c4 }),
        halo: new THREE.MeshBasicMaterial({ color: 0xef8b62, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }),
        tail: new THREE.MeshBasicMaterial({ color: 0xffa66a, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false })
      }
    }
  }

  // ---------- 公开接口 ----------

  setDifficulty(key) {
    if (DIFFICULTY[key]) this.difficulty = key
    this._pushState()
  }

  setMuted(muted) {
    this.audio.init()
    this.audio.setMuted(Boolean(muted))
    this.onMuteChange(Boolean(muted))
  }

  playUi() {
    this.audio.init()
    this.audio.ui()
  }

  setInput(key, value) {
    if (!(key in this.input)) return
    const active = Boolean(value)
    this.input[key] = active
    const index = this.inputOrder.indexOf(key)
    if (index !== -1) this.inputOrder.splice(index, 1)
    if (active) this.inputOrder.push(key)
  }

  start() {
    this.audio.init()
    this.audio.resume()
    this._resetMatch()
    this.phase = 'running'
    this.onNotice('战斗开始 · 击毁对方全部复活次数', 'info')
    this._pushState()
  }

  pause() {
    if (this.phase !== 'running') return
    this.phase = 'paused'
    this.input.fire = false
    this._pushState()
  }

  resume() {
    if (this.phase !== 'paused') return
    this.audio.resume()
    this.phase = 'running'
    this._pushState()
  }

  togglePause() {
    if (this.phase === 'running') this.pause()
    else if (this.phase === 'paused') this.resume()
  }

  restart() {
    this.audio.init()
    this.audio.resume()
    this._resetMatch()
    this.phase = 'running'
    this._pushState()
  }

  toReady() {
    this._resetMatch()
    this.phase = 'ready'
    this._pushState()
  }

  dispose() {
    cancelAnimationFrame(this.raf)
    window.removeEventListener('keydown', this._onKeyDown)
    window.removeEventListener('keyup', this._onKeyUp)
    window.removeEventListener('resize', this._onResize)
    document.removeEventListener('visibilitychange', this._onVisibility)
    for (const tank of Object.values(this.tanks)) tank.model.dispose()
    this._clearBullets()
    this._clearPickups()
    this.effects.dispose()
    this.world.dispose()
    this.stage.dispose()
  }

  // ---------- 事件 ----------

  _bindEvents() {
    this._onKeyDown = (event) => {
      const key = event.key.toLowerCase()
      const map = {
        w: 'up', arrowup: 'up', s: 'down', arrowdown: 'down',
        a: 'left', arrowleft: 'left', d: 'right', arrowright: 'right'
      }
      if (map[key]) {
        event.preventDefault()
        this.setInput(map[key], true)
        return
      }
      if (key === ' ' || key === 'j' || key === 'k') {
        event.preventDefault()
        this.setInput('fire', true)
        return
      }
      if (event.repeat) return
      if (key === 'p' || key === 'escape') this.togglePause()
      else if (key === 'r') (this.phase === 'ready' ? this.start() : this.restart())
      else if (key === 'm') this.setMuted(!this.audio.muted)
    }
    this._onKeyUp = (event) => {
      const key = event.key.toLowerCase()
      const map = {
        w: 'up', arrowup: 'up', s: 'down', arrowdown: 'down',
        a: 'left', arrowleft: 'left', d: 'right', arrowright: 'right'
      }
      if (map[key]) this.setInput(map[key], false)
      if (key === ' ' || key === 'j' || key === 'k') this.setInput('fire', false)
    }
    this._onResize = () => this.stage.resize(window.innerWidth, window.innerHeight)
    this._onVisibility = () => {
      if (document.hidden) this.pause()
    }
    window.addEventListener('keydown', this._onKeyDown)
    window.addEventListener('keyup', this._onKeyUp)
    window.addEventListener('resize', this._onResize)
    document.addEventListener('visibilitychange', this._onVisibility)
  }

  // ---------- 对局重置 ----------

  _resetMatch() {
    this.world.reset()
    this._clearBullets()
    this._clearPickups()
    this.effects.clear()
    this.now = 0
    this.timeLeft = MATCH_SECONDS
    this.pickupTimer = PICKUP_INTERVAL
    this.status = null
    this.bulletId = 0
    this.pickupId = 0
    this.stateAccumulator = 0
    this.simAccumulator = 0
    this.finishing = false
    this.finishIn = 0
    this.pendingStatus = null
    this.timeScale = 1
    this.slowmoRemaining = 0
    for (const key of Object.keys(this.input)) this.input[key] = false
    this.inputOrder.length = 0
    this.brain = { path: [], pathAt: 0, decisionAt: 0, dodgeUntil: 0, dodgeDir: null, stuckFor: 0, lastX: 0, lastZ: 0 }
    for (const side of ['player', 'npc']) {
      const tank = this.tanks[side]
      const key = side === 'player' ? 'P' : 'N'
      const spawn = this.world.spawns[key]
      const pos = tileToWorld(spawn.col, spawn.row)
      tank.state = createTankState(side)
      tank.x = pos.x
      tank.z = pos.z
      tank.dir = side === 'player' ? 'up' : 'down'
      tank.angle = DIRS[tank.dir].angle
      tank.moving = 0
      tank.deploy = 'active'
      tank.respawnIn = 0
      tank.model.setDeploy('active', 1)
      tank.model.setPose(tank.x, tank.z, tank.angle)
      tank.model.setShield(false)
      tank.model.setInvulnerable(0)
    }
    this.brain.lastX = this.tanks.npc.x
    this.brain.lastZ = this.tanks.npc.z
    this.clock.getDelta()
  }

  // ---------- 主循环 ----------

  _loop() {
    this.raf = requestAnimationFrame(this._loop)
    const raw = Math.min(this.clock.getDelta(), 0.25)
    this._measurePerformance(raw)
    this._updateTimeScale(raw)
    // 固定步长模拟：低帧率下游戏时间仍与真实时间一致；慢镜只缩放模拟时间，不影响渲染帧率
    if (this.phase === 'running') {
      this.simAccumulator += raw * this.timeScale
      let steps = 0
      while (this.simAccumulator >= FIXED_STEP && steps < 15 && this.phase === 'running') {
        this._simulate(FIXED_STEP)
        this.simAccumulator -= FIXED_STEP
        steps += 1
      }
      if (steps >= 15) this.simAccumulator = 0
    } else {
      this.effects.update(raw)
    }
    this.world.update(raw)
    for (const tank of Object.values(this.tanks)) {
      tank.model.update(raw, this.phase === 'running' && !this.finishing ? tank.moving : 0, this.now)
    }
    this.stage.render(this.effects.getShake())
    this.stateAccumulator += raw
    if (this.stateAccumulator >= 0.05) {
      this.stateAccumulator = 0
      this._pushState()
    }
  }

  _simulate(dt) {
    this.now += dt
    this._updateDeploy(dt)
    if (this.finishing) {
      this._updateFinishCountdown(dt)
      this.effects.update(dt)
      return
    }
    this._updatePlayer(dt)
    this._updateNpc(dt)
    this._updateBullets(dt)
    if (!this.finishing) {
      this._updatePickups(dt)
      this._updateTimers(dt)
    }
    this.effects.update(dt)
  }

  _measurePerformance(raw) {
    if (this.stage.lowQuality || raw <= 0) return
    this.perfFrames += 1
    this.perfTime += raw
    if (this.perfTime < 2.5) return
    const fps = this.perfFrames / this.perfTime
    this.perfFrames = 0
    this.perfTime = 0
    if (fps < 24) {
      this.stage.setLowQuality()
      this.onNotice('已自动切换为流畅画质 · 关闭泛光以保证操作跟手', 'info')
    }
  }

  _updateTimeScale(raw) {
    if (this.phase !== 'running') return
    if (this.slowmoRemaining <= 0) {
      this.timeScale = 1
      return
    }
    this.slowmoRemaining = Math.max(0, this.slowmoRemaining - raw)
    const p = 1 - this.slowmoRemaining / DEATH_SLOWMO_SECONDS
    const eased = p * p * (3 - 2 * p)
    this.timeScale = DEATH_SLOWMO_SCALE + (1 - DEATH_SLOWMO_SCALE) * eased
    if (this.slowmoRemaining <= 0) this.timeScale = 1
  }

  _triggerSlowmo() {
    this.slowmoRemaining = DEATH_SLOWMO_SECONDS
    this.timeScale = DEATH_SLOWMO_SCALE
  }

  _updateDeploy(dt) {
    if (this.finishing) return
    for (const tank of Object.values(this.tanks)) {
      if (tank.deploy === 'active') continue
      tank.respawnIn = Math.max(0, tank.respawnIn - dt)
      if (tank.deploy === 'wrecked' && tank.respawnIn <= MATERIALIZE_SECONDS) {
        this._beginReturn(tank)
        continue
      }
      if (tank.deploy === 'returning') {
        const progress = Math.max(0, Math.min(1, 1 - tank.respawnIn / MATERIALIZE_SECONDS))
        tank.model.setDeploy('returning', progress)
        if (tank.respawnIn <= 0) this._completeDeploy(tank)
      }
    }
  }

  _findDeployPoint(side) {
    const key = side === 'player' ? 'P' : 'N'
    const spawn = this.world.spawns[key]
    const other = this.tanks[side === 'player' ? 'npc' : 'player']
    const cells = [{ col: spawn.col, row: spawn.row }]
    for (let radius = 1; radius <= 3; radius += 1) {
      for (let dc = -radius; dc <= radius; dc += 1) {
        for (let dr = -radius; dr <= radius; dr += 1) {
          if (Math.max(Math.abs(dc), Math.abs(dr)) !== radius) continue
          cells.push({ col: spawn.col + dc, row: spawn.row + dr })
        }
      }
    }
    for (const cell of cells) {
      if (cell.col < 0 || cell.row < 0 || cell.col >= COLS || cell.row >= ROWS) continue
      const { x, z } = tileToWorld(cell.col, cell.row)
      if (!this._tankCanOccupy(x, z)) continue
      if (other.deploy === 'active' && Math.abs(x - other.x) < 1.5 && Math.abs(z - other.z) < 1.5) continue
      return { x, z }
    }
    return tileToWorld(spawn.col, spawn.row)
  }

  _beginReturn(tank) {
    const point = this._findDeployPoint(tank.side)
    tank.x = point.x
    tank.z = point.z
    tank.dir = tank.side === 'player' ? 'up' : 'down'
    tank.angle = DIRS[tank.dir].angle
    tank.moving = 0
    tank.deploy = 'returning'
    tank.model.setPose(tank.x, tank.z, tank.angle)
    tank.model.setDeploy('returning', 0)
    this.effects.deployBeam(tank.x, tank.z, COLORS[tank.side].accent, MATERIALIZE_SECONDS + 0.2)
    this.audio.deploy()
    this.onNotice(tank.side === 'player' ? '部署光束锁定 · 车体正在凝聚' : '敌方正在重新部署 · 准备拦截', tank.side === 'player' ? 'good' : 'warn')
    this._pushState()
  }

  _completeDeploy(tank) {
    tank.deploy = 'active'
    tank.respawnIn = 0
    tank.moving = 0
    tank.state.effects.invulnUntil = this.now + INVULN_SECONDS
    tank.model.setDeploy('active', 1)
    tank.model.setInvulnerable(tank.state.effects.invulnUntil)
    tank.model.setShield(false)
    this.onNotice(tank.side === 'player' ? '装甲重新部署完成 · 2 秒无敌' : '敌方重新部署完成 · 小心反扑', tank.side === 'player' ? 'good' : 'warn')
    this._pushState()
  }

  _updateFinishCountdown(dt) {
    if (!this.finishing) return
    this.finishIn = Math.max(0, this.finishIn - dt)
    if (this.finishIn <= 0 && this.pendingStatus) this._finish(this.pendingStatus)
  }

  _currentDirection() {
    for (let i = this.inputOrder.length - 1; i >= 0; i -= 1) {
      const key = this.inputOrder[i]
      if (key !== 'fire' && this.input[key]) return key
    }
    return null
  }

  _updatePlayer(dt) {
    const tank = this.tanks.player
    if (this.finishing || tank.deploy !== 'active') {
      tank.moving = 0
      return
    }
    this._moveTank(tank, this._currentDirection(), PLAYER_SPEED, dt)
    if (this.input.fire) this._tryFire(tank)
  }

  _updateNpc(dt) {
    const npc = this.tanks.npc
    const player = this.tanks.player
    if (this.finishing || npc.deploy !== 'active' || player.deploy !== 'active') {
      npc.moving = 0
      return
    }
    const cfg = DIFFICULTY[this.difficulty]
    const brain = this.brain
    let dir = null

    const nc = worldToTile(npc.x, npc.z)
    const pc = worldToTile(player.x, player.z)
    const aligned =
      (Math.abs(npc.x - player.x) < cfg.aimError && Math.abs(npc.z - player.z) < NPC_AIM_RANGE) ||
      (Math.abs(npc.z - player.z) < cfg.aimError && Math.abs(npc.x - player.x) < NPC_AIM_RANGE)
    const los = hasLineOfSight((c, r) => this.world.isBulletBlocked(c, r), nc, pc)

    if (aligned && los && this.now >= brain.decisionAt) {
      const byColumn = Math.abs(npc.x - player.x) < Math.abs(npc.z - player.z)
      npc.dir = byColumn
        ? (player.z < npc.z ? 'up' : 'down')
        : (player.x < npc.x ? 'left' : 'right')
      npc.angle = DIRS[npc.dir].angle
      npc.model.setPose(npc.x, npc.z, npc.angle)
      this._tryFire(npc, cfg.fireCooldown)
      brain.decisionAt = this.now + cfg.reactionDelay
      npc.moving = 0
      return
    }

    // 危险闪避：来弹逼近时横向挪一格
    if (this.difficulty === 'hard' && this.now > brain.dodgeUntil) {
      const threat = this.bullets.find((b) => b.alive && b.owner === 'player' &&
        Math.hypot(b.x - npc.x, b.z - npc.z) < 5 &&
        ((Math.abs(b.x - npc.x) < 1 && b.dz !== 0) || (Math.abs(b.z - npc.z) < 1 && b.dx !== 0)))
      if (threat) {
        const options = threat.dx !== 0
          ? [{ key: 'up', c: 0, r: -1 }, { key: 'down', c: 0, r: 1 }]
          : [{ key: 'left', c: -1, r: 0 }, { key: 'right', c: 1, r: 0 }]
        const free = options.find((o) => !this.world.isTankBlocked(nc.col + o.c, nc.row + o.r))
        if (free) {
          brain.dodgeDir = free.key
          brain.dodgeUntil = this.now + 0.5
        }
      }
    }

    if (this.now < brain.dodgeUntil && brain.dodgeDir) {
      dir = brain.dodgeDir
    } else {
      if (this.now >= brain.pathAt) {
        brain.pathAt = this.now + 0.42
        brain.path = this._npcPath(brain) || []
      }
      dir = this._npcStepDirection(npc, brain)
    }

    this._moveTank(npc, dir, cfg.npcSpeed, dt)

    // 卡住超过 0.9 秒就清空路径重新规划
    if (Math.hypot(npc.x - brain.lastX, npc.z - brain.lastZ) < 0.012) brain.stuckFor += dt
    else brain.stuckFor = 0
    brain.lastX = npc.x
    brain.lastZ = npc.z
    if (brain.stuckFor > 0.9) {
      brain.path = []
      brain.pathAt = 0
      brain.stuckFor = 0
    }
  }

  _npcPassable(col, row) {
    if (col < 0 || row < 0 || col >= COLS || row >= ROWS) return false
    return !this.world.isTankBlocked(col, row)
  }

  _npcPath(brain) {
    const npc = this.tanks.npc
    const player = this.tanks.player
    const from = worldToTile(npc.x, npc.z)
    let goal = worldToTile(player.x, player.z)
    const nearby = this.pickups
      .filter((p) => Math.hypot(p.x - npc.x, p.z - npc.z) < NPC_PICKUP_RANGE)
      .sort((a, b) => Math.hypot(a.x - npc.x, a.z - npc.z) - Math.hypot(b.x - npc.x, b.z - npc.z))[0]
    if (nearby && Math.random() > 0.35) goal = { col: nearby.col, row: nearby.row }
    if (goal.col === from.col && goal.row === from.row) {
      const candidates = [
        { col: from.col + 1, row: from.row }, { col: from.col - 1, row: from.row },
        { col: from.col, row: from.row + 1 }, { col: from.col, row: from.row - 1 }
      ].filter((t) => this._npcPassable(t.col, t.row))
      if (candidates.length) goal = candidates[Math.floor(Math.random() * candidates.length)]
    }
    return bfs((c, r) => this._npcPassable(c, r), COLS, ROWS, from, goal)
  }

  _npcStepDirection(npc, brain) {
    const cur = worldToTile(npc.x, npc.z)
    const next = brain.path?.[0]
    if (!next) return null
    if (next.col === cur.col && next.row === cur.row) {
      brain.path.shift()
      return null
    }
    const center = tileToWorld(cur.col, cur.row)
    if (next.col !== cur.col) {
      if (Math.abs(npc.z - center.z) > 0.14) return npc.z > center.z ? 'up' : 'down'
      return next.col > cur.col ? 'right' : 'left'
    }
    if (Math.abs(npc.x - center.x) > 0.14) return npc.x > center.x ? 'left' : 'right'
    return next.row > cur.row ? 'down' : 'up'
  }

  // ---------- 移动与碰撞 ----------

  _tankCanOccupy(x, z) {
    const corners = [
      [-TANK_HALF, -TANK_HALF], [TANK_HALF, -TANK_HALF],
      [-TANK_HALF, TANK_HALF], [TANK_HALF, TANK_HALF]
    ]
    for (const [dx, dz] of corners) {
      const { col, row } = worldToTile(x + dx, z + dz)
      if (this.world.isTankBlocked(col, row)) return false
    }
    return true
  }

  _moveTank(tank, dir, speed, dt) {
    if (tank.deploy !== 'active' || !dir) {
      tank.moving = 0
      return
    }
    const d = DIRS[dir]
    tank.dir = dir
    tank.angle = d.angle
    const nx = tank.x + d.x * speed * dt
    const nz = tank.z + d.z * speed * dt
    const other = tank.side === 'player' ? this.tanks.npc : this.tanks.player
    const overlaps = other.deploy === 'active' && Math.abs(nx - other.x) < 1.5 && Math.abs(nz - other.z) < 1.5
    if (this._tankCanOccupy(nx, nz) && !overlaps) {
      tank.x = nx
      tank.z = nz
      tank.moving = 1
    } else {
      tank.moving = 0
    }
    tank.model.setPose(tank.x, tank.z, tank.angle)
  }

  // ---------- 子弹 ----------

  _tryFire(tank, cooldownOverride) {
    if (this.finishing || tank.deploy !== 'active') return
    const state = tank.state
    const params = fireParams(state, this.now)
    if (cooldownOverride !== undefined) params.cooldown = cooldownOverride
    const ownCount = this.bullets.reduce((n, b) => n + (b.alive && b.owner === tank.side ? 1 : 0), 0)
    if (!canFire(state, ownCount, this.now, params)) return
    state.lastFireAt = this.now
    if (params.pierce) consumePierceShot(state)
    this._spawnBullet(tank, params)
    tank.model.fire()
    const d = DIRS[tank.dir]
    this.effects.muzzle(tank.x + d.x * 1.4, tank.z + d.z * 1.4, d, COLORS[tank.side].bullet)
    this.audio.shoot()
  }

  _spawnBullet(tank, params) {
    const d = DIRS[tank.dir]
    const mats = this.bulletMats[tank.side]
    const group = new THREE.Group()
    const core = new THREE.Mesh(this.bulletCoreGeo, mats.core)
    const halo = new THREE.Mesh(this.bulletHaloGeo, mats.halo)
    const tail = new THREE.Mesh(this.bulletTailGeo, mats.tail)
    tail.rotation.x = Math.PI / 2
    tail.position.z = 0.42
    group.add(core, halo, tail)
    group.rotation.y = tank.angle
    const bullet = {
      id: this.bulletId++,
      owner: tank.side,
      x: tank.x + d.x * 1.25,
      z: tank.z + d.z * 1.25,
      dx: d.x,
      dz: d.z,
      dir: tank.dir,
      speed: BULLET_SPEED,
      damage: BULLET_DAMAGE,
      pierce: params.pierce,
      ricochet: params.ricochet,
      bouncesLeft: params.ricochet ? 2 : 0,
      life: BULLET_LIFE,
      alive: true,
      mesh: group
    }
    group.position.set(bullet.x, 1.05, bullet.z)
    this.bulletGroup.add(group)
    this.bullets.push(bullet)
  }

  _updateBullets(dt) {
    for (const b of this.bullets) {
      if (!b.alive) continue
      b.life -= dt
      if (b.life <= 0) {
        b.alive = false
        continue
      }
      const steps = Math.max(1, Math.ceil((b.speed * dt) / 0.32))
      const step = (b.speed * dt) / steps
      for (let s = 0; s < steps && b.alive; s += 1) {
        b.x += b.dx * step
        b.z += b.dz * step
        if (Math.abs(b.x) > BOARD_W / 2 - 0.05 || Math.abs(b.z) > BOARD_H / 2 - 0.05) {
          this.effects.sparks(b.x, b.z, COLORS[b.owner].bullet, 5)
          b.alive = false
          break
        }
        const { col, row } = worldToTile(b.x, b.z)
        const type = this.world.typeAt(col, row)
        if (type === 'B' || type === 'F' || type === 'S') {
          if (!this._hitWall(b, col, row, type)) break
          continue
        }
        if (this._hitBullet(b)) break
        if (this._hitTank(b)) break
      }
      b.mesh.position.set(b.x, 1.05, b.z)
      b.mesh.rotation.y = DIRS[b.dir].angle
    }
    if (this.bullets.some((b) => !b.alive)) this._sweepBullets()
  }

  /** 返回 true 表示子弹继续飞行，false 表示已销毁。 */
  _hitWall(b, col, row, type) {
    const result = this.world.damage(col, row, b.pierce)
    const wall = result.type || type
    const palette = wall === 'S'
      ? { debris: 0x9fb3c4, flash: 0x8fd8ff, spark: 0xa8d8ff, destroyScore: 40 }
      : wall === 'F'
        ? { debris: 0x9ba07a, flash: 0xd6d9a0, spark: 0xd6d9a0, destroyScore: 35 }
        : { debris: 0xa9614a, flash: 0xd99168, spark: 0xd99168, destroyScore: 20 }
    const attacker = this.tanks[b.owner].state
    if (result.destroyed) {
      addScore(attacker, palette.destroyScore)
      this.effects.debris(b.x, b.z, palette.debris, wall === 'F' ? 16 : 12)
      this.effects.explosion(b.x, b.z, palette.flash, 0.55)
      this.audio.explosion()
      if (b.pierce) return true
      b.alive = false
      return false
    }
    if (result.changed) {
      addScore(attacker, wall === 'F' ? 8 : 5)
      this.effects.debris(b.x, b.z, palette.debris, 6)
      this.audio.wall()
    }
    if (wall === 'S' && b.ricochet && b.bouncesLeft > 0) {
      const center = tileToWorld(col, row)
      const options = b.dx !== 0
        ? [{ dx: 0, dz: -1 }, { dx: 0, dz: 1 }]
        : [{ dx: -1, dz: 0 }, { dx: 1, dz: 0 }]
      const free = options.find((o) => !this.world.isBulletBlocked(col + o.dx, row + o.dz))
      if (free) {
        b.bouncesLeft -= 1
        b.dx = free.dx
        b.dz = free.dz
        b.dir = dirFromVector(b.dx, b.dz)
        b.x = center.x + b.dx * (TILE / 2 + 0.12)
        b.z = center.z + b.dz * (TILE / 2 + 0.12)
        b.mesh.rotation.y = DIRS[b.dir].angle
        this.effects.sparks(b.x, b.z, 0xb98cf5, 9)
        this.audio.bounce()
        return true
      }
    }
    this.effects.sparks(b.x, b.z, palette.spark, 8)
    this.audio.wall()
    b.alive = false
    return false
  }

  _hitBullet(b) {
    for (const other of this.bullets) {
      if (!other.alive || other.owner === b.owner || other.id === b.id) continue
      if (Math.hypot(other.x - b.x, other.z - b.z) < 0.42) {
        other.alive = false
        b.alive = false
        this.effects.sparks((b.x + other.x) / 2, (b.z + other.z) / 2, 0xffffff, 12)
        this.audio.wall()
        return true
      }
    }
    return false
  }

  _hitTank(b) {
    const side = b.owner === 'player' ? 'npc' : 'player'
    const target = this.tanks[side]
    if (this.finishing || target.deploy !== 'active') return false
    if (Math.abs(b.x - target.x) > HIT_HALF || Math.abs(b.z - target.z) > HIT_HALF) return false
    b.alive = false
    const protectedHit = isProtected(target.state, this.now)
    const result = applyDamage(target.state, b.damage, this.now)
    this.effects.explosion(b.x, b.z, COLORS[b.owner].bullet, protectedHit ? 0.35 : 0.75)
    if (protectedHit) {
      this.effects.sparks(target.x, target.z, 0x7fd8ff, 10)
      this.audio.wall()
      this.onNotice(side === 'player' ? '护盾/无敌挡下这一击' : '敌方护盾挡下了攻击', 'info')
      return true
    }
    this.audio.hit()
    target.model.flash()
    const attacker = this.tanks[b.owner].state
    const info = registerHit(attacker, this.now)
    if (info.combo > 1 && b.owner === 'player') this.onNotice(`连击 ×${info.combo} · +${info.gained}`, 'good')
    if (result.destroyed) this._onTankDestroyed(side)
    return true
  }

  _onTankDestroyed(side) {
    const tank = this.tanks[side]
    const x = tank.x
    const z = tank.z
    const hasRevive = consumeRevive(tank.state)
    const wreckLife = hasRevive ? RESPAWN_DELAY - MATERIALIZE_SECONDS + 0.25 : FINISH_SETTLE_SECONDS + 3

    this.effects.explosion(x, z, COLORS[side].accent, 1.7)
    this.effects.wreck(x, z, COLORS[side].accent, side, wreckLife)
    this.effects.wreckSmoke(x, z, COLORS[side].accent, side, wreckLife)
    this.audio.explosion()
    this._triggerSlowmo()

    for (const b of this.bullets) {
      if (!hasRevive || b.owner === side) b.alive = false
    }
    tank.deploy = 'wrecked'
    tank.respawnIn = 0
    tank.moving = 0
    tank.model.setDeploy('wrecked', 0)
    tank.model.setShield(false)
    tank.model.setInvulnerable(0)
    this.input.fire = false

    const effects = tank.state.effects
    effects.shieldUntil = 0
    effects.rapidUntil = 0
    effects.ricochetUntil = 0
    effects.pierceShots = 0
    effects.invulnUntil = 0

    if (!hasRevive) {
      const winner = side === 'npc' ? 'player' : 'npc'
      addScore(this.tanks[winner].state, 1000)
      this.pendingStatus = side === 'npc' ? 'win' : 'lose'
      this.finishIn = FINISH_SETTLE_SECONDS
      this.finishing = true
      this.onNotice('最后一击 · 战场结算中…', 'info')
      this._pushState()
      return
    }

    tank.respawnIn = RESPAWN_DELAY
    this.onNotice(side === 'player' ? `装甲被击毁 · ${Math.ceil(RESPAWN_DELAY)} 秒后重新部署` : '敌方装甲被击毁 · 正在等待重新部署', side === 'player' ? 'warn' : 'good')
    this._pushState()
  }

  _sweepBullets() {
    for (const b of this.bullets) {
      if (!b.alive) this.bulletGroup.remove(b.mesh)
    }
    this.bullets = this.bullets.filter((b) => b.alive)
  }

  _clearBullets() {
    for (const b of this.bullets) this.bulletGroup.remove(b.mesh)
    this.bullets = []
  }

  // ---------- 补给 ----------

  _updatePickups(dt) {
    for (const p of this.pickups) {
      if (p.taken) continue
      p.age += dt
      p.mesh.rotation.y += dt * 1.5
      p.mesh.position.y = 0.72 + Math.sin(this.now * 3 + p.id) * 0.12
      const blink = PICKUP_LIFETIME - p.age < 4
      p.mesh.visible = !blink || Math.sin(this.now * 12) > -0.2
      if (p.age >= PICKUP_LIFETIME) {
        p.taken = true
        continue
      }
      for (const tank of Object.values(this.tanks)) {
        if (tank.deploy !== 'active') continue
        if (Math.hypot(tank.x - p.x, tank.z - p.z) < 0.95) {
          p.taken = true
          const info = applyPickup(tank.state, p.type, this.now)
          addScore(tank.state, 50)
          this.effects.sparks(p.x, p.z, p.color, 16)
          this.audio.pickup()
          this.onNotice(`${tank.side === 'player' ? '你' : '敌方'}获得「${info.label}」 · ${p.hint}`, tank.side === 'player' ? 'good' : 'warn')
          break
        }
      }
    }
    if (this.pickups.some((p) => p.taken)) this._sweepPickups()
    for (const tank of Object.values(this.tanks)) {
      tank.model.setShield(tank.deploy === 'active' && this.now < tank.state.effects.shieldUntil)
    }
  }

  _spawnPickup() {
    if (this.pickups.length >= MAX_PICKUPS) return
    const candidates = []
    for (let row = 1; row < ROWS - 1; row += 1) {
      for (let col = 1; col < COLS - 1; col += 1) {
        if (this.world.typeAt(col, row) !== '.') continue
        const { x, z } = tileToWorld(col, row)
        if (Object.values(this.tanks).some((t) => Math.hypot(t.x - x, t.z - z) < 5)) continue
        if (this.pickups.some((p) => p.col === col && p.row === row)) continue
        candidates.push({ col, row, x, z })
      }
    }
    if (!candidates.length) return
    const spot = candidates[Math.floor(Math.random() * candidates.length)]
    const info = PICKUP_TYPES[Math.floor(Math.random() * PICKUP_TYPES.length)]
    const group = new THREE.Group()
    const shell = new THREE.Mesh(
      new THREE.BoxGeometry(0.82, 0.82, 0.82),
      new THREE.MeshStandardMaterial({ color: 0x1e3040, roughness: 0.4, metalness: 0.7 })
    )
    shell.castShadow = true
    group.add(shell)
    const core = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.34, 0),
      new THREE.MeshStandardMaterial({ color: info.color, emissive: info.color, emissiveIntensity: 1.8, roughness: 0.25 })
    )
    group.add(core)
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.6, 0.035, 6, 24),
      new THREE.MeshBasicMaterial({ color: info.color, transparent: true, opacity: 0.8 })
    )
    ring.rotation.x = Math.PI / 2
    ring.position.y = -0.52
    group.add(ring)
    group.position.set(spot.x, 0.72, spot.z)
    this.pickupGroup.add(group)
    this.pickups.push({
      id: this.pickupId++, type: info.key, label: info.label, hint: info.hint, color: info.color,
      col: spot.col, row: spot.row, x: spot.x, z: spot.z, age: 0, taken: false, mesh: group
    })
    this.onNotice(`空投补给 · ${info.label}`, 'info')
  }

  _sweepPickups() {
    for (const p of this.pickups) {
      if (!p.taken) continue
      this.pickupGroup.remove(p.mesh)
      p.mesh.traverse((child) => {
        if (child.isMesh) {
          child.geometry.dispose()
          child.material.dispose()
        }
      })
    }
    this.pickups = this.pickups.filter((p) => !p.taken)
  }

  _clearPickups() {
    for (const p of this.pickups) {
      this.pickupGroup.remove(p.mesh)
      p.mesh.traverse((child) => {
        if (child.isMesh) {
          child.geometry.dispose()
          child.material.dispose()
        }
      })
    }
    this.pickups = []
  }

  // ---------- 计时与状态 ----------

  _updateTimers(dt) {
    if (this.finishing) return
    this.timeLeft = Math.max(0, this.timeLeft - dt)
    this.pickupTimer -= dt
    if (this.pickupTimer <= 0) {
      this.pickupTimer = PICKUP_INTERVAL
      this._spawnPickup()
    }
    if (this.timeLeft <= 0 && this.phase === 'running') {
      this._finish(decideWinner(this.tanks.player.state, this.tanks.npc.state))
    }
  }

  _finish(status) {
    if (this.phase === 'finished') return
    this.phase = 'finished'
    this.status = status
    this.finishing = false
    this.finishIn = 0
    this.pendingStatus = null
    this.slowmoRemaining = 0
    this.timeScale = 1
    for (const key of Object.keys(this.input)) this.input[key] = false
    this.inputOrder.length = 0
    if (status === 'win') this.audio.win()
    else if (status === 'lose') this.audio.lose()
    this._pushState()
  }

  _sideSnapshot(side) {
    const s = this.tanks[side].state
    const combo = this.now - s.lastHitAt <= COMBO_WINDOW ? s.combo : 0
    return {
      hp: s.hp,
      maxHp: s.maxHp,
      revives: s.revives,
      score: s.score,
      hits: s.hits,
      maxCombo: s.maxCombo,
      combo,
      effects: activeEffects(s, this.now).map((e) => ({ key: e.key, remaining: Math.max(0, Math.ceil(e.remaining)) }))
    }
  }

  _deploySnapshot(side) {
    const tank = this.tanks[side]
    return {
      state: tank.deploy,
      respawnIn: Math.max(0, Math.round(tank.respawnIn * 10) / 10)
    }
  }

  _pushState() {
    this.onState({
      phase: this.phase,
      status: this.status,
      difficulty: this.difficulty,
      timeLeft: Math.ceil(this.timeLeft),
      player: this._sideSnapshot('player'),
      npc: this._sideSnapshot('npc'),
      deploy: {
        player: this._deploySnapshot('player'),
        npc: this._deploySnapshot('npc')
      },
      finishing: this.finishing,
      finishIn: Math.max(0, Math.round(this.finishIn * 10) / 10),
      pickups: this.pickups.map((p) => ({ id: p.id, type: p.type, label: p.label }))
    })
  }
}
