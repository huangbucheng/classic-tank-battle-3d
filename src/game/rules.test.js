import { describe, it, expect } from 'vitest'
import {
  createTankState, applyDamage, consumeRevive, registerHit,
  applyPickup, consumePierceShot, fireParams, canFire, decideWinner
} from './rules.js'

const tank = () => createTankState('player')

describe('装甲、护盾与复活', () => {
  it('四次普通命中应当摧毁一次部署，且不会扣成负数', () => {
    const t = tank()
    const results = [1, 2, 3, 4].map(() => applyDamage(t, 25, 10))
    expect(results.map((r) => r.hp)).toEqual([75, 50, 25, 0])
    expect(results[3].destroyed).toBe(true)
    expect(applyDamage(t, 25, 11).hp).toBe(0)
  })

  it('复活无敌或护盾生效期间，命中应当被完全挡下', () => {
    const invuln = tank()
    invuln.effects.invulnUntil = 20
    expect(applyDamage(invuln, 25, 10)).toMatchObject({ blocked: true, hp: 100, destroyed: false })
    const shield = tank()
    shield.effects.shieldUntil = 20
    expect(applyDamage(shield, 25, 10)).toMatchObject({ blocked: true, hp: 100 })
  })

  it('装甲归零时消耗一次复活并恢复满血，次数耗尽后不再复活', () => {
    const t = tank()
    t.hp = 0
    expect(consumeRevive(t)).toBe(true)
    expect(t.revives).toBe(1)
    expect(t.hp).toBe(100)
    t.hp = 0
    expect(consumeRevive(t)).toBe(true)
    t.hp = 0
    expect(consumeRevive(t)).toBe(false)
    expect(t.revives).toBe(0)
  })
})

describe('连击与计分', () => {
  it('4 秒内的连续命中倍率依次为 1 / 2 / 3 并封顶，得分按倍率累加', () => {
    const t = tank()
    expect(registerHit(t, 0).combo).toBe(1)
    expect(registerHit(t, 1).combo).toBe(2)
    expect(registerHit(t, 2).combo).toBe(3)
    expect(registerHit(t, 3).combo).toBe(3)
    expect(t.score).toBe(900)
    expect(t.hits).toBe(4)
  })

  it('超过 4 秒窗口或自身被命中后，连击应当重新从 ×1 开始', () => {
    const t = tank()
    registerHit(t, 0)
    registerHit(t, 1)
    expect(registerHit(t, 10).combo).toBe(1)
    registerHit(t, 11)
    applyDamage(t, 25, 12)
    expect(registerHit(t, 13).combo).toBe(1)
  })
})

describe('补给效果', () => {
  it('维修最多把装甲补到上限，不会溢出', () => {
    const t = tank()
    t.hp = 80
    applyPickup(t, 'repair', 5)
    expect(t.hp).toBe(100)
  })

  it('护盾持续 4 秒，过期后不再免伤', () => {
    const t = tank()
    applyPickup(t, 'shield', 5)
    expect(applyDamage(t, 25, 6).blocked).toBe(true)
    expect(applyDamage(t, 25, 9.1).blocked).toBe(false)
    expect(t.hp).toBe(75)
  })

  it('穿甲补给给 3 发，逐发消耗且不会变成负数', () => {
    const t = tank()
    applyPickup(t, 'pierce', 0)
    expect(t.effects.pierceShots).toBe(3)
    expect([1, 2, 3, 4].map(() => consumePierceShot(t))).toEqual([true, true, true, false])
    expect(t.effects.pierceShots).toBe(0)
  })

  it('速射期间冷却更短且允许更多同时在场子弹', () => {
    const t = tank()
    const normal = fireParams(t, 0)
    applyPickup(t, 'rapid', 0)
    const rapid = fireParams(t, 1)
    expect(rapid.cooldown).toBeLessThan(normal.cooldown)
    expect(rapid.maxBullets).toBeGreaterThan(normal.maxBullets)
    t.lastFireAt = 1
    expect(canFire(t, 0, 1 + rapid.cooldown + 0.01, rapid)).toBe(true)
    expect(canFire(t, rapid.maxBullets, 1 + rapid.cooldown + 0.01, rapid)).toBe(false)
  })

  it('冷却未到或子弹已满时不能开火', () => {
    const t = tank()
    t.lastFireAt = 0
    expect(canFire(t, 0, 0.1)).toBe(false)
    expect(canFire(t, 0, 0.5)).toBe(true)
    expect(canFire(t, 2, 0.5)).toBe(false)
  })
})

describe('倒计时胜负判定', () => {
  it('剩余复活次数优先于装甲值，装甲明显落后仍应判胜', () => {
    const p = tank()
    const n = tank()
    p.hp = 1
    n.hp = 100
    expect(decideWinner(p, n)).toBe('lose')
    n.revives = 1
    expect(decideWinner(p, n)).toBe('win')
  })

  it('复活相同时比较装甲，装甲也相同时比较得分，全同则平局', () => {
    const p = tank()
    const n = tank()
    p.hp = 80
    expect(decideWinner(p, n)).toBe('lose')
    p.hp = 100
    p.score = 120
    expect(decideWinner(p, n)).toBe('win')
    p.score = 0
    expect(decideWinner(p, n)).toBe('draw')
  })
})
