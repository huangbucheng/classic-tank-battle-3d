import { describe, it, expect } from 'vitest'
import {
  MAP, COLS, ROWS, BRICK_HP, FORTIFIED_HP,
  isPassableChar, isTankBlockedChar, isBulletBlockedChar,
  parseMap, tileToWorld, worldToTile
} from './config.js'
import { bfs } from './pathfinder.js'

describe('战场地图', () => {
  it('放大后的战场为 21×17，每行只用已知的六类地形字符', () => {
    expect(COLS).toBe(21)
    expect(ROWS).toBe(17)
    expect(MAP).toHaveLength(ROWS)
    for (const row of MAP) {
      expect(row).toHaveLength(COLS)
      expect(row).toMatch(/^[.BFSWGPN]+$/)
    }
  })

  it('双方出生点各只有一个，且被解析成可通行的空地', () => {
    const flat = MAP.join('')
    expect([...flat].filter((ch) => ch === 'P')).toHaveLength(1)
    expect([...flat].filter((ch) => ch === 'N')).toHaveLength(1)
    const { tiles, spawns } = parseMap()
    expect(tiles[spawns.P.row][spawns.P.col].type).toBe('.')
    expect(tiles[spawns.N.row][spawns.N.col].type).toBe('.')
  })

  it('开局时玩家出生点到 NPC 出生点存在只经过空地/草丛的通路', () => {
    const { spawns } = parseMap()
    const passable = (col, row) => col >= 0 && row >= 0 && col < COLS && row < ROWS && isPassableChar(MAP[row][col])
    const path = bfs(passable, COLS, ROWS, spawns.P, spawns.N)
    expect(path).not.toBeNull()
    expect(path.length).toBeGreaterThan(0)
    expect(path.at(-1)).toEqual(spawns.N)
    expect(path.every((step) => passable(step.col, step.row))).toBe(true)
  })

  it('格子坐标与世界坐标可以无损来回换算，包含放大后的右下角', () => {
    for (const [col, row] of [[0, 0], [7, 6], [20, 16], [3, 9]]) {
      const { x, z } = tileToWorld(col, row)
      expect(worldToTile(x, z)).toEqual({ col, row })
    }
  })

  it('砖墙 2 点耐久、加固工事 4 点耐久，钢墙不可被普通弹摧毁', () => {
    const { tiles } = parseMap()
    const all = tiles.flat()
    expect(all.filter((t) => t.type === 'B').every((t) => t.hp === BRICK_HP)).toBe(true)
    expect(all.filter((t) => t.type === 'F').length).toBeGreaterThan(3)
    expect(all.filter((t) => t.type === 'F').every((t) => t.hp === FORTIFIED_HP)).toBe(true)
    expect(FORTIFIED_HP).toBe(4)
    expect(all.filter((t) => t.type === 'S').every((t) => t.hp === Infinity)).toBe(true)
  })

  it('加固工事同时阻挡坦克和子弹，但草丛仍可通行', () => {
    expect(isTankBlockedChar('F')).toBe(true)
    expect(isBulletBlockedChar('F')).toBe(true)
    expect(isTankBlockedChar('G')).toBe(false)
    expect(isBulletBlockedChar('G')).toBe(false)
  })
})
