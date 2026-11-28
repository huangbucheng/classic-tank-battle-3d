# 钢铁对决 · 设计契约

## 数据模型

### 地图（`config.js`）
- `COLS = 21`、`ROWS = 17`、`TILE = 2`（世界 42 × 34）。
- `MAP`：`ROWS` 个长度为 `COLS` 的字符串。字符：`'.'` 空地、`'B'` 砖墙、`'F'` 加固工事、`'S'` 钢墙、`'W'` 水、`'G'` 草丛、`'P'` 玩家出生点、`'N'` NPC 出生点。地图外圈留空，双方出生点之间保持只经空地/草丛的连通路径。
- 过渡常量：`RESPAWN_DELAY = 2.6`、`MATERIALIZE_SECONDS = 0.7`、`DEATH_SLOWMO_SECONDS = 0.65`、`DEATH_SLOWMO_SCALE = 0.35`、`FINISH_SETTLE_SECONDS = 1.2`。
- `DIFFICULTY`：`easy | normal | hard` → `{ npcSpeed, fireCooldown, reactionDelay, aimError }`。

### 运行时状态（仅存在于 `GameEngine` 实例，不持久化）
- `phase`: `'ready' | 'running' | 'paused' | 'finished'`（单一状态字符串，不用多个布尔）。`finishing` 是 `running` 内的结算过渡标志，不另设 phase。
- `tanks.player` / `tanks.npc`：`{ side, x, z, dir, angle, moving, deploy, respawnIn, state, model }`；`deploy` 为 `'active' | 'wrecked' | 'returning'`，`state` 保存 HP / 复活 / 增益 / 连击 / 得分。
- `bullets[]`：`{ id, owner, x, z, dir, speed, damage, pierce, ricochet, bouncesLeft, life, alive, mesh }`。
- `tiles[][]`：`{ type, hp, group }`，砖墙 hp 2、加固工事 hp 4、钢墙 hp Infinity。
- `pickups[]`：`{ id, type, col, row, age, taken, mesh }`。
- `timeLeft`：秒，初始 150；`status` 结算结果 `'win' | 'lose' | 'draw' | null`。
- `finishing` / `finishIn` / `pendingStatus`：最后一次击毁后的 1.2 秒过渡；`timeScale` / `slowmoRemaining`：击毁瞬间的真实时间慢镜。

### 持久化
- 仅一项：`localStorage['iron-duel-best-score']` = 整数字符串。读取时 `try/catch` + `Number.isFinite` 校验，坏数据按 0；写入失败忽略，不影响游戏。**不使用服务端存储、不使用 `/tmp`、不使用模块级变量做持久化。**

## 页面结构

单页（`index.html` → `App.vue`），无路由。三层：
1. Three.js `<canvas>` 全屏铺底（战场与所有 3D 实体）。
2. HUD 层：`GameHud.vue`（左上玩家、右上 NPC、顶部中央比分/倒计时/连击、底部操作提示），`TouchControls.vue`（仅小屏/触控设备显示）。
3. 覆盖层：`ScreenOverlay.vue`，`ready/paused/loading/error` 用全屏覆盖层；`finished` 用底部停靠的半透明「场景内结算卡片」，不遮挡战场与 HUD。`App.vue` 另在 `running` 显示部署 / 结算过渡横幅。

## 接口契约（Vue ↔ 引擎）

- `new GameEngine({ canvas, onState, onNotice, onMuteChange })`：构造时建场景、资源并启动 `requestAnimationFrame` 循环；`ready` 阶段只渲染不模拟。
- `engine.setDifficulty(key)` / `start()` / `pause()` / `resume()` / `togglePause()` / `restart()` / `toReady()` / `dispose()` / `setInput(key, value)` / `setMuted(muted)` / `playUi()`。
- `onState(snapshot)`：约每 50ms 推送**纯数据**快照，UI 只读取：
  ```
  { phase, status, difficulty, timeLeft,
    player: {hp,maxHp,revives,effects,combo,score,hits,maxCombo},
    npc: {...same...},
    deploy: { player: {state, respawnIn}, npc: {state, respawnIn} },
    finishing, finishIn, pickups: [{id,type,label}] }
  ```
  快照不含 Three.js 对象，避免 Vue 响应式代理污染渲染对象。
- UI → 引擎只通过上述方法；UI 不直接读写 `engine.tanks` 等内部字段。
- 输入：键盘（`WASD`/方向键、`Space`/`J`、`P`/`Esc`、`R`、`M`）与触控摇杆/开火键，统一写入 `engine.input` 结构；部署 / 结算过渡期间触控层与暂停按钮禁用。

## 纯逻辑模块契约（可单测，无 DOM / 无 Three.js）

- `rules.js`：`createTankState(side)`、`applyDamage(tank, amount, now)`、`consumeRevive(tank)`、`registerHit(attacker, now)`、`applyPickup(tank, type, now)`、`decideWinner(player, npc)`、`fireParams(tank, now)`、`canFire(tank, ownBulletCount, now, params)` 等。全部为纯函数或只改传入的普通对象，返回可断言的结果。
- `pathfinder.js`：`bfs(passable, cols, rows, from, to)` 返回从起点之后第一步到终点的格子数组或 `null`；`hasLineOfSight(blocked, a, b)` 返回布尔（砖墙 / 加固工事 / 钢墙阻断，水与草不阻断子弹视线）。

## 错误处理策略（全局一致）

| 场景 | 处理 |
| --- | --- |
| WebGL 不可用 / 上下文创建失败 | 引擎构造抛专用错误 → `App.vue` 显示中文提示与解决办法，不显示堆栈 |
| 音频不可用 / 自动播放被拦 | `audio.js` 内部降级为无操作，游戏继续 |
| localStorage 不可用 / 数据损坏 | 最高分按 0，游戏继续 |
| 窗口尺寸 / DPR 变化 | 重算相机与渲染尺寸 |
| 页面隐藏 | 自动进入 `paused`，回来由用户手动继续 |
| 帧间隔异常 | 原始 `raw` clamp 到 0.25s，模拟用 `1/60` 固定步长且单帧最多 15 步；击毁慢镜只缩放模拟时间 |

无外部接口、无密钥、无服务端调用；所有数值常量集中在 `config.js`。
