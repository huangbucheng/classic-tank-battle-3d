// 纯逻辑：不依赖 DOM、Three.js、网络。可单独单测。
import {
  MAX_HP, INITIAL_REVIVES, FIRE_COOLDOWN, MAX_BULLETS,
  RAPID_COOLDOWN, RAPID_MAX_BULLETS, COMBO_WINDOW, COMBO_MAX, PICKUP_TYPES
} from './config.js'

export function createTankState(side) {
  return {
    side,
    hp: MAX_HP,
    maxHp: MAX_HP,
    revives: INITIAL_REVIVES,
    score: 0,
    hits: 0,
    combo: 0,
    maxCombo: 0,
    lastHitAt: -Infinity,
    lastFireAt: -Infinity,
    effects: {
      invulnUntil: 0,
      shieldUntil: 0,
      rapidUntil: 0,
      ricochetUntil: 0,
      pierceShots: 0
    }
  }
}

export function isProtected(tank, now) {
  return now < tank.effects.invulnUntil || now < tank.effects.shieldUntil
}

/** 返回 {blocked, hp, destroyed}；护盾/复活无敌期间不掉血。 */
export function applyDamage(tank, amount, now) {
  if (isProtected(tank, now)) {
    return { blocked: true, hp: tank.hp, destroyed: false }
  }
  const hp = Math.max(0, tank.hp - Math.max(0, amount))
  tank.hp = hp
  tank.combo = 0
  tank.lastHitAt = -Infinity
  return { blocked: false, hp, destroyed: hp === 0 }
}

/** 消耗一次复活并满血；次数耗尽返回 false。 */
export function consumeRevive(tank) {
  if (tank.revives <= 0) return false
  tank.revives -= 1
  tank.hp = tank.maxHp
  tank.combo = 0
  tank.lastHitAt = -Infinity
  return true
}

/** 命中对手：累计连击、加分，返回本次倍率与得分。 */
export function registerHit(attacker, now) {
  if (now - attacker.lastHitAt > COMBO_WINDOW) attacker.combo = 1
  else attacker.combo = Math.min(COMBO_MAX, attacker.combo + 1)
  attacker.lastHitAt = now
  attacker.maxCombo = Math.max(attacker.maxCombo, attacker.combo)
  const gained = 100 * attacker.combo
  attacker.score += gained
  attacker.hits += 1
  return { combo: attacker.combo, gained }
}

export function addScore(tank, points) {
  tank.score += points
  return tank.score
}

/** 当前开火参数：速射改变冷却与同时在场弹数，穿甲弹消耗独立计数。 */
export function fireParams(tank, now) {
  const rapid = now < tank.effects.rapidUntil
  return {
    rapid,
    cooldown: rapid ? RAPID_COOLDOWN : FIRE_COOLDOWN,
    maxBullets: rapid ? RAPID_MAX_BULLETS : MAX_BULLETS,
    ricochet: now < tank.effects.ricochetUntil,
    pierce: tank.effects.pierceShots > 0
  }
}

export function canFire(tank, ownBulletCount, now, params = fireParams(tank, now)) {
  if (now - tank.lastFireAt < params.cooldown) return false
  if (ownBulletCount >= params.maxBullets) return false
  return true
}

export function consumePierceShot(tank) {
  if (tank.effects.pierceShots <= 0) return false
  tank.effects.pierceShots -= 1
  return true
}

/** 应用补给效果，返回用于 HUD 提示的文案。 */
export function applyPickup(tank, type, now) {
  const info = PICKUP_TYPES.find((item) => item.key === type)
  if (!info) return { label: '', changed: false }
  switch (type) {
    case 'repair':
      tank.hp = Math.min(tank.maxHp, tank.hp + 40)
      break
    case 'shield':
      tank.effects.shieldUntil = now + 4
      break
    case 'rapid':
      tank.effects.rapidUntil = now + 8
      break
    case 'pierce':
      tank.effects.pierceShots = 3
      break
    case 'ricochet':
      tank.effects.ricochetUntil = now + 8
      break
    default:
      return { label: '', changed: false }
  }
  return { label: info.label, changed: true }
}

export function activeEffects(tank, now) {
  const result = []
  if (now < tank.effects.shieldUntil) result.push({ key: 'shield', remaining: tank.effects.shieldUntil - now })
  if (now < tank.effects.rapidUntil) result.push({ key: 'rapid', remaining: tank.effects.rapidUntil - now })
  if (now < tank.effects.ricochetUntil) result.push({ key: 'ricochet', remaining: tank.effects.ricochetUntil - now })
  if (tank.effects.pierceShots > 0) result.push({ key: 'pierce', remaining: tank.effects.pierceShots })
  if (now < tank.effects.invulnUntil) result.push({ key: 'invuln', remaining: tank.effects.invulnUntil - now })
  return result
}

/** 倒计时结束：按剩余复活 → 当前 HP → 得分 判定，返回玩家视角结果。 */
export function decideWinner(player, npc) {
  if (player.revives !== npc.revives) return player.revives > npc.revives ? 'win' : 'lose'
  if (player.hp !== npc.hp) return player.hp > npc.hp ? 'win' : 'lose'
  if (player.score !== npc.score) return player.score > npc.score ? 'win' : 'lose'
  return 'draw'
}
