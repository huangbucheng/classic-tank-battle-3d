import { describe, it, expect } from 'vitest'
import { bfs, hasLineOfSight } from './pathfinder.js'

const cols = 5
const rows = 5
const open = () => true

describe('BFS 四方向寻路', () => {
  it('空场中返回曼哈顿距离长度的最短路径', () => {
    const path = bfs(open, cols, rows, { col: 0, row: 0 }, { col: 3, row: 2 })
    expect(path).not.toBeNull()
    expect(path).toHaveLength(5)
    expect(path.at(-1)).toEqual({ col: 3, row: 2 })
    expect(path.every((step, i) => {
      const prev = i === 0 ? { col: 0, row: 0 } : path[i - 1]
      return Math.abs(step.col - prev.col) + Math.abs(step.row - prev.row) === 1
    })).toBe(true)
  })

  it('一堵墙挡住直线时应当绕行，而不是穿墙', () => {
    const wallColumn = 2
    const passable = (col, row) => !(col === wallColumn && row < 4)
    const path = bfs(passable, cols, rows, { col: 0, row: 0 }, { col: 4, row: 0 })
    expect(path).not.toBeNull()
    expect(path.some((step) => step.col === wallColumn && step.row < 4)).toBe(false)
    expect(path.at(-1)).toEqual({ col: 4, row: 0 })
  })

  it('目标被完全封锁或自身就在不可通行格时返回 null', () => {
    expect(bfs((c, r) => !(c === 4 && r === 4), cols, rows, { col: 0, row: 0 }, { col: 4, row: 4 })).toBeNull()
    const isolated = (c, r) => !(c === 1 && r === 0 || c === 0 && r === 1)
    expect(bfs(isolated, cols, rows, { col: 0, row: 0 }, { col: 4, row: 4 })).toBeNull()
  })

  it('起点等于终点时返回空路径；越界坐标返回 null', () => {
    expect(bfs(open, cols, rows, { col: 2, row: 2 }, { col: 2, row: 2 })).toEqual([])
    expect(bfs(open, cols, rows, { col: -1, row: 0 }, { col: 2, row: 2 })).toBeNull()
    expect(bfs(open, cols, rows, { col: 0, row: 0 }, { col: 9, row: 9 })).toBeNull()
  })
})

describe('子弹视线判定', () => {
  const a = { col: 0, row: 2 }
  const b = { col: 4, row: 2 }

  it('同一行且中间没有实体墙时可以直击', () => {
    expect(hasLineOfSight(() => false, a, b)).toBe(true)
  })

  it('砖墙或钢墙阻断视线，水面与草丛不阻断', () => {
    expect(hasLineOfSight((col) => col === 2, a, b)).toBe(false)
    expect(hasLineOfSight(() => false, a, b)).toBe(true)
  })

  it('不在同一行/列时没有直射视线', () => {
    expect(hasLineOfSight(() => false, a, { col: 3, row: 4 })).toBe(false)
  })

  it('同一列时只检查两点之间的格子，端点自身不算遮挡', () => {
    const top = { col: 2, row: 0 }
    const bottom = { col: 2, row: 4 }
    expect(hasLineOfSight((c, r) => c === 2 && r === 2, top, bottom)).toBe(false)
    expect(hasLineOfSight((c, r) => c === 2 && r === 0, top, bottom)).toBe(true)
  })
})
