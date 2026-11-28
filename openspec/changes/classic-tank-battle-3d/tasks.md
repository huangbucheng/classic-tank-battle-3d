# 钢铁对决 · 实施清单

## 实现

- [x] T1 脚手架：Vite + Vue 3 + Three.js 工程，`package.json` / `vite.config.js` / `index.html` / `src/main.js` / `start-preview.sh`，`base` 取环境变量、`allowedHosts: true`。
- [x] T2 规则层：`config.js`（地图矩阵、常量、难度表）、`rules.js`（伤害/复活/连击/道具/胜负）、`pathfinder.js`（BFS 与视线）。
- [x] T3 场景与模型：`SceneBuilder.js`（相机/灯光/阴影/雾/色调/Bloom/场地）、`TankModel.js`、`WorldModel.js`（砖/钢/水/草程序化模型 + 受损表现）。
- [x] T4 表现层：`Effects.js`（粒子池、爆炸、炮口闪光、镜头震动、受击闪烁）、`audio.js`（Web Audio 合成音效）。
- [x] T5 引擎：`GameEngine.js` 主循环、输入、AABB 碰撞、子弹互消、墙体破坏、复活、道具投放、NPC 寻路 AI、状态快照上报。
- [x] T6 UI：`App.vue`、`GameHud.vue`、`ScreenOverlay.vue`、`TouchControls.vue`、`styles.css`（四态交互、加载/空/错误态、响应式与触控）。
- [x] T7 单测：`rules.test.js`、`pathfinder.test.js`、`config.test.js`（纯逻辑、无网络、无渲染）。
- [x] T8 联调与发布准备：跑通测试与构建、启动预览、确认无后端长驻进程与函数路由冲突。

## 验证

- [x] T1v `npm install && npm run build` 退出码 0；`npm run dev` 能启动并绑定 0.0.0.0。
- [x] T2v `npx vitest run src/game/config.test.js` 通过：地图 21×17、P/N 各唯一、P 到 N 存在只经空地/草丛的连通路径、F 加固工事 4 HP 且同时阻挡坦克与子弹。
- [x] T3v 构建产物中 Three.js 被正确打包；浏览器打开有立体战场、完整入镜的 21×17 场地、砖/钢/水/草/加固 5 类障碍、坦克与阴影，无控制台报错。
- [x] T4v 开火可见炮口闪光与爆炸粒子；静音按钮可切换且不抛异常。
- [x] T5v 浏览器中：WASD 移动会撞墙停住；空格出弹；子弹命中砖墙两次后消失、命中钢墙停止、加固工事 4 下摧毁；子弹相撞同归于尽；HP 归零先慢镜 / 残骸 / 倒计时，再部署光束凝聚并给 2 秒无敌；复活耗尽延迟 1.2 秒进入场景内结算卡片。
- [x] T6v 浏览器中：血条/复活/比分/倒计时随游戏变化；开始→暂停→继续→结算流程可用；窄屏出现虚拟摇杆与开火键；按钮有 hover/focus/active/disabled 样式。
- [x] T7v `npm run test` 全部测试通过，包含护盾免伤、连击上限与重置、平局判定、BFS 被封锁返回 null。
- [x] T8v `git status --short` 无 `node_modules`/`dist` 被跟踪；`npm run build` 退出码 0；预览面板可打开并实际玩一局。

## 评审

- [x] R1 错误处理一致：WebGL / 音频 / localStorage / resize / 切后台均按 `design.md` 的策略降级，界面不出现堆栈与错误码。
- [x] R2 前端与 Vite 环境变量中无服务端密钥；无第三方 API 直连；无硬编码凭据。
- [x] R3 无 `/tmp`、无进程内存变量充当持久化；唯一持久化是 `localStorage` 最高分；无 `listen`、无常驻 WebSocket、无 Serverless 函数目录冲突。
- [x] R4 Vue 规范：组件多词命名、props 带类型与默认值、`v-for` 有唯一 key、样式 scoped、单组件不超过 200 行。

## 迭代二 · 四项调整（见 proposal.md §8）

- [x] T9 放大战场：`config.js` 改 21×17 / 150s 与新对称地图；`SceneBuilder.js` 相机取景、阴影、雾、补光按板面成比例；`GameEngine.js` NPC 对齐与拾取半径按板面放宽；`App.vue` 初始 `timeLeft` 同步。
- [x] T10 丰富障碍：新增 `'F'` 加固工事（4 HP、独立外观、更高得分），打通 `config.js` / `WorldModel.js` / `GameEngine.js` 的解析、建模、受损、重置与子弹判定。
- [x] T11 死亡 / 重生过渡：每坦克 `deploy` 状态机 + `respawnIn`；慢镜 `timeScale`、击毁演出、残骸冒烟、场景内倒计时横幅、部署光束与凝聚（`TankModel.js` / `Effects.js`）、2 秒无敌、最终击毁 1.2s 结算过渡；各系统对非 `active` 坦克短路。
- [x] T12 结算留在游戏界面：`ScreenOverlay.vue` 把 `finished` 从全屏覆盖层改为半透明场景内卡片（战场/HUD/动画仍可见），`App.vue` 触控层仅 `running` 显示并接入 `finishing`/部署状态。
- [x] T13 单测与验证：更新 `config.test.js`（21×17、F 耐久、连通性），`npm run test` / `npm run build` 通过，浏览器实开一局确认四点与预览无白屏。

## 迭代二验证

- [x] T13v `npm run test` 26 项全绿、`npm run build` 退出码 0；预览中继模拟确认放大场地四角完整入镜、6 处加固工事可 4 下摧毁、击毁→慢镜→倒计时→部署光束→无敌过渡、结算时战场/HUD/水面动画仍可见，且无失败请求与页面错误；`git status --short` 干净。
