// 全局数值与地图定义。所有常量集中在此，其他模块不得散落魔法数字。

export const COLS = 21
export const ROWS = 17
export const TILE = 2
export const BOARD_W = COLS * TILE
export const BOARD_H = ROWS * TILE

export const MAX_HP = 100
export const BULLET_DAMAGE = 25
export const INITIAL_REVIVES = 2
export const MATCH_SECONDS = 150
export const BRICK_HP = 2
export const FORTIFIED_HP = 4
export const INVULN_SECONDS = 2

// 击毁 / 重新部署的过渡节奏（除慢镜为真实秒外，均为游戏秒，随 this.now 走）
export const RESPAWN_DELAY = 2.6         // 被击毁到重新部署完成的总时长
export const MATERIALIZE_SECONDS = 0.7   // 末段：部署光束 + 车体凝聚动画
export const DEATH_SLOWMO_SECONDS = 0.65 // 击毁瞬间全局慢镜的真实时长
export const DEATH_SLOWMO_SCALE = 0.35
export const FINISH_SETTLE_SECONDS = 1.2 // 最后一次击毁到结算面板的过渡

export const PLAYER_SPEED = 7.2
export const BULLET_SPEED = 24
export const FIRE_COOLDOWN = 0.42
export const MAX_BULLETS = 2
export const RAPID_COOLDOWN = 0.18
export const RAPID_MAX_BULLETS = 4

export const PICKUP_INTERVAL = 12
export const PICKUP_LIFETIME = 15
export const MAX_PICKUPS = 2
export const COMBO_WINDOW = 4
export const COMBO_MAX = 3

// 大场地后 NPC 的视线与抢道具半径按板面尺寸同步放大
export const NPC_AIM_RANGE = Math.max(BOARD_W, BOARD_H)
export const NPC_PICKUP_RANGE = Math.min(BOARD_W, BOARD_H) * 0.52

// . 空地 / B 砖墙 / F 加固工事 / S 钢墙 / W 水 / G 草丛 / P 玩家出生点 / N NPC 出生点
// 21×17 对称布局：四角砖墙堡垒、内侧短掩体、钢墙碉堡、正中钢制核心、水池、草丛与加固工事交错，
// 外圈整圈留空保证双方出生点（(10,15) 与 (10,1)）之间存在只经空地/草丛的连通路径（单测校验）。
export const MAP = [
  '.....................',
  '..........N..........',
  '..BB..S.......S..BB..',
  '..BB.............BB..',
  '.GG.....F...F.....GG.',
  '.GG...BB.....BB...GG.',
  '....B...........B....',
  '.....W..S...S..W.....',
  '.W..FWG...S...GWF..W.',
  '.....W..S...S..W.....',
  '....BW.........WB....',
  '.GG...BB.....BB...GG.',
  '.GG.....F...F.....GG.',
  '..BB.............BB..',
  '..BB..S.......S..BB..',
  '..........P..........',
  '.....................'
]

export const DIFFICULTY = {
  easy: { key: 'easy', label: '新兵', hint: '移动慢、瞄准松散', npcSpeed: 5.2, fireCooldown: 1.0, reactionDelay: 0.55, aimError: 1.6 },
  normal: { key: 'normal', label: '老兵', hint: '标准对局节奏', npcSpeed: 6.3, fireCooldown: 0.72, reactionDelay: 0.32, aimError: 1.0 },
  hard: { key: 'hard', label: '王牌', hint: '走位凶、反应快', npcSpeed: 7.2, fireCooldown: 0.52, reactionDelay: 0.16, aimError: 0.55 }
}

export const PICKUP_TYPES = [
  { key: 'repair', label: '维修', hint: '恢复 40 点装甲', color: 0x68d8a0, duration: 0 },
  { key: 'shield', label: '护盾', hint: '4 秒免疫伤害', color: 0x5aa9f5, duration: 4 },
  { key: 'rapid', label: '速射', hint: '8 秒连发', color: 0xf5c35a, duration: 8 },
  { key: 'pierce', label: '穿甲', hint: '3 发可击碎钢墙', color: 0xef8b62, duration: 0 },
  { key: 'ricochet', label: '跳弹', hint: '8 秒钢墙反弹', color: 0xb98cf5, duration: 8 }
]

// 车头朝 -Z；角度为 Three.js 的 Y 轴旋转
export const DIRS = {
  up: { x: 0, z: -1, angle: 0 },
  right: { x: 1, z: 0, angle: -Math.PI / 2 },
  down: { x: 0, z: 1, angle: Math.PI },
  left: { x: -1, z: 0, angle: Math.PI / 2 }
}

export const isTankBlockedChar = (ch) => ch === 'B' || ch === 'F' || ch === 'S' || ch === 'W'
export const isBulletBlockedChar = (ch) => ch === 'B' || ch === 'F' || ch === 'S'
export const isPassableChar = (ch) => ch === '.' || ch === 'G' || ch === 'P' || ch === 'N'

export function tileToWorld(col, row) {
  return {
    x: (col + 0.5) * TILE - BOARD_W / 2,
    z: (row + 0.5) * TILE - BOARD_H / 2
  }
}

export function worldToTile(x, z) {
  return {
    col: Math.floor((x + BOARD_W / 2) / TILE),
    row: Math.floor((z + BOARD_H / 2) / TILE)
  }
}

export function inBounds(col, row) {
  return col >= 0 && col < COLS && row >= 0 && row < ROWS
}

export function parseMap(matrix = MAP) {
  const tiles = []
  const spawns = {}
  for (let row = 0; row < ROWS; row += 1) {
    const line = []
    for (let col = 0; col < COLS; col += 1) {
      const ch = matrix[row][col] || '.'
      if (ch === 'P' || ch === 'N') {
        spawns[ch] = { col, row }
        line.push({ col, row, type: '.', hp: 0 })
      } else {
        const hp = ch === 'B' ? BRICK_HP : ch === 'F' ? FORTIFIED_HP : ch === 'S' ? Infinity : 0
        line.push({ col, row, type: ch, hp })
      }
    }
    tiles.push(line)
  }
  return { tiles, spawns }
}
