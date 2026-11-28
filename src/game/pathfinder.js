// 纯逻辑寻路与视线判定。passable / blocked 均由调用方注入，避免耦合 Three.js。

const STEPS = [
  { dc: 0, dr: -1 },
  { dc: 1, dr: 0 },
  { dc: 0, dr: 1 },
  { dc: -1, dr: 0 }
]

/**
 * 四方向 BFS。返回从起点之后第一步到终点的格子数组；不可达返回 null。
 * @param {(col:number,row:number)=>boolean} passable
 */
export function bfs(passable, cols, rows, from, to) {
  if (!from || !to) return null
  if (from.col < 0 || from.row < 0 || from.col >= cols || from.row >= rows) return null
  if (to.col < 0 || to.row < 0 || to.col >= cols || to.row >= rows) return null
  if (!passable(to.col, to.row)) return null
  if (from.col === to.col && from.row === to.row) return []

  const total = cols * rows
  const parent = new Int32Array(total).fill(-1)
  const seen = new Uint8Array(total)
  const startIndex = from.row * cols + from.col
  const goalIndex = to.row * cols + to.col
  const queue = [startIndex]
  seen[startIndex] = 1
  let head = 0

  while (head < queue.length) {
    const current = queue[head]
    head += 1
    if (current === goalIndex) break
    const col = current % cols
    const row = Math.floor(current / cols)
    for (const step of STEPS) {
      const nc = col + step.dc
      const nr = row + step.dr
      if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue
      const next = nr * cols + nc
      if (seen[next] || !passable(nc, nr)) continue
      seen[next] = 1
      parent[next] = current
      queue.push(next)
    }
  }

  if (!seen[goalIndex]) return null
  const path = []
  let node = goalIndex
  while (node !== startIndex && node !== -1) {
    path.push({ col: node % cols, row: Math.floor(node / cols) })
    node = parent[node]
  }
  return path.reverse()
}

/**
 * 同一行/列且中间没有被 blocked 的格子时，子弹可以直击。
 * @param {(col:number,row:number)=>boolean} blocked 对子弹阻挡的格子（砖/钢）
 */
export function hasLineOfSight(blocked, a, b) {
  if (!a || !b) return false
  if (a.col !== b.col && a.row !== b.row) return false
  if (a.col === b.col && a.row === b.row) return true
  if (a.col === b.col) {
    const from = Math.min(a.row, b.row)
    const to = Math.max(a.row, b.row)
    for (let row = from + 1; row < to; row += 1) {
      if (blocked(a.col, row)) return false
    }
    return true
  }
  const from = Math.min(a.col, b.col)
  const to = Math.max(a.col, b.col)
  for (let col = from + 1; col < to; col += 1) {
    if (blocked(col, a.row)) return false
  }
  return true
}
