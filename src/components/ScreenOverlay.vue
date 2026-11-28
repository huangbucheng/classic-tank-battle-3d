<template>
  <div v-if="error" class="overlay">
    <div class="panel narrow">
      <p class="kicker">无法启动战场</p>
      <h2>画面没能初始化</h2>
      <p class="lead">{{ error }}</p>
      <p class="tip">建议换用最新版 Chrome / Edge / Safari，或在浏览器设置里开启「硬件加速」后刷新页面。</p>
    </div>
  </div>

  <div v-else-if="loading" class="overlay">
    <div class="panel narrow">
      <div class="spinner" aria-hidden="true"></div>
      <h2>正在部署战场…</h2>
      <p class="lead">搭建立体地形、装甲与光影，马上就好。</p>
    </div>
  </div>

  <div v-else-if="state.phase === 'ready' || state.phase === 'paused'" class="overlay">
    <div class="panel">
      <template v-if="state.phase === 'ready'">
        <p class="kicker">IRON DUEL · 1V1 装甲对决</p>
        <h1>钢铁对决</h1>
        <p class="lead">经典坦克大战的立体重制：四方向走位、砖墙可击穿、钢墙挡弹、子弹互消。把对方的复活次数打光，或者撑到倒计时结束领先。</p>
        <div class="difficulty">
          <span class="field-label">选择对手强度</span>
          <div class="chips">
            <button v-for="item in difficulties" :key="item.key" type="button" class="chip" :class="{ active: difficulty === item.key }" :aria-pressed="difficulty === item.key" @click="$emit('difficulty', item.key)">
              <b>{{ item.label }}</b><small>{{ item.hint }}</small>
            </button>
          </div>
        </div>
        <div class="rules">
          <div><b>WASD / 方向键</b><span>移动并转向</span></div>
          <div><b>空格 / J</b><span>开火（按住连射）</span></div>
          <div><b>P / Esc</b><span>暂停</span></div>
          <div><b>R / M</b><span>重开 / 静音</span></div>
        </div>
        <p class="tip">创新玩法：空投补给会投放维修、护盾、速射、穿甲与跳弹；4 秒内连续命中可叠加连击得分。</p>
        <button type="button" class="primary-btn" @click="$emit('start')">开始战斗</button>
      </template>

      <template v-else>
        <p class="kicker">PAUSED</p>
        <h2>战场已暂停</h2>
        <p class="lead">剩余 {{ formatTime(state.timeLeft) }} · 玩家 {{ state.player.hp }} 装甲 / {{ state.player.revives }} 次复活。</p>
        <p class="tip">按 P 或 Esc 也可以继续。切到别的标签页会自动暂停，避免回来时被打个措手不及。</p>
        <div class="btn-row">
          <button type="button" class="primary-btn" @click="$emit('resume')">继续战斗</button>
          <button type="button" class="ghost-btn" @click="$emit('restart')">重新开局</button>
        </div>
      </template>
    </div>
  </div>

  <div v-else-if="state.phase === 'finished'" class="result-layer">
    <div class="panel result-card">
      <p class="kicker">MATCH OVER · 战场仍在你眼前</p>
      <h2 :class="resultClass">{{ resultTitle }}</h2>
      <p class="lead">{{ resultDescription }}</p>
      <div class="stats">
        <div><span>本局得分</span><b>{{ state.player.score }}</b></div>
        <div><span>命中次数</span><b>{{ state.player.hits }}</b></div>
        <div><span>最高连击</span><b>×{{ state.player.maxCombo }}</b></div>
        <div><span>历史最佳</span><b>{{ bestScore }}</b></div>
      </div>
      <p class="tip">剩余装甲 {{ state.player.hp }} · 剩余复活 {{ state.player.revives }}。战场与 HUD 保持可见，换个难度再打一局？</p>
      <div class="btn-row">
        <button type="button" class="primary-btn" @click="$emit('restart')">再来一局</button>
        <button type="button" class="ghost-btn" @click="$emit('back')">返回选择难度</button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { DIFFICULTY } from '../game/config.js'

const props = defineProps({
  state: { type: Object, required: true },
  loading: { type: Boolean, default: false },
  error: { type: String, default: '' },
  bestScore: { type: Number, default: 0 },
  difficulty: { type: String, default: 'normal' }
})
defineEmits(['start', 'resume', 'restart', 'difficulty', 'back'])

const difficulties = Object.values(DIFFICULTY)
const formatTime = (seconds) => {
  const s = Math.max(0, Math.floor(seconds))
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}
const resultTitle = computed(() => ({ win: '胜利 · 敌方装甲全灭', lose: '战败 · 已无复活次数', draw: '平局 · 势均力敌' })[props.state.status] || '对局结束')
const resultDescription = computed(() => ({
  win: '对方最后一次部署也被击毁，战场归你。',
  lose: '复活次数耗尽。试着利用砖墙掩体与空投补给扳回来。',
  draw: '倒计时结束时双方数据完全一致，再来一局分个高下。'
})[props.state.status] || '')
const resultClass = computed(() => props.state.status === 'win' ? 'win' : props.state.status === 'lose' ? 'lose' : '')
</script>

<style scoped>
.overlay { position: absolute; inset: 0; z-index: 8; display: flex; align-items: center; justify-content: center; padding: 24px; background: radial-gradient(ellipse at center, rgba(8, 16, 24, 0.55), rgba(6, 12, 19, 0.9)); backdrop-filter: blur(4px); }
.panel { width: min(560px, 100%); max-height: calc(100vh - 48px); overflow-y: auto; background: linear-gradient(155deg, rgba(24, 39, 54, 0.97), rgba(12, 21, 30, 0.97)); border: 1px solid rgba(120, 170, 200, 0.22); border-radius: 24px; padding: 32px; box-shadow: var(--shadow); }
.panel.narrow { width: min(420px, 100%); text-align: center; }
.result-layer { position: absolute; inset: 0; z-index: 7; display: flex; align-items: flex-end; justify-content: center; padding: 0 24px 28px; pointer-events: none; }
.result-card { width: min(560px, 100%); max-height: min(72vh, 520px); padding: 24px 28px; background: linear-gradient(155deg, rgba(24, 39, 54, 0.84), rgba(12, 21, 30, 0.8)); backdrop-filter: blur(6px); pointer-events: auto; animation: card-in 0.35s ease-out; }
.result-card .lead { margin-top: 8px; }
.result-card .stats { margin-top: 16px; }
.result-card .tip { margin-top: 12px; }
.result-card .btn-row { margin-top: 16px; }
@keyframes card-in { from { opacity: 0; transform: translateY(16px) scale(0.98); } to { opacity: 1; transform: translateY(0) scale(1); } }
.kicker { margin: 0 0 8px; font-size: 12px; letter-spacing: 0.22em; color: var(--primary); text-transform: uppercase; }
h1 { margin: 0; font-size: 44px; letter-spacing: 0.08em; line-height: 1.15; }
h2 { margin: 0 0 12px; font-size: 28px; letter-spacing: 0.04em; }
h2.win { color: var(--primary); }
h2.lose { color: var(--danger); }
.lead { margin: 12px 0 0; color: var(--gray-200); font-size: 15px; line-height: 1.65; max-width: 62ch; }
.tip { margin: 16px 0 0; font-size: 13px; color: var(--gray-300); line-height: 1.6; }
.field-label { font-size: 13px; color: var(--gray-300); }
.difficulty { margin-top: 24px; }
.chips { display: flex; gap: 8px; margin-top: 8px; flex-wrap: wrap; }
.chip { flex: 1 1 130px; min-width: 120px; min-height: 64px; display: flex; flex-direction: column; align-items: flex-start; justify-content: center; gap: 2px; padding: 8px 12px; border-radius: var(--radius-sm); border: 1px solid rgba(140, 180, 210, 0.2); background: rgba(11, 19, 28, 0.7); color: var(--gray-200); cursor: pointer; text-align: left; transition: background 0.15s, border-color 0.15s, transform 0.12s; }
.chip small { font-size: 11px; color: var(--gray-300); }
.chip:hover { background: var(--ink-600); border-color: var(--primary); }
.chip:active { transform: scale(0.97); }
.chip.active { border-color: var(--primary); background: var(--primary-soft); color: var(--primary); }
.rules { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; margin-top: 24px; }
.rules > div { display: flex; flex-direction: column; gap: 2px; padding: 8px 12px; border-radius: var(--radius-sm); background: rgba(11, 19, 28, 0.55); border: 1px solid rgba(140, 180, 210, 0.12); }
.rules b { font-size: 13px; color: var(--gray-100); }
.rules span { font-size: 12px; color: var(--gray-300); }
.stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; margin-top: 24px; }
.stats > div { display: flex; flex-direction: column; gap: 4px; padding: 12px; border-radius: var(--radius-sm); background: rgba(11, 19, 28, 0.6); border: 1px solid rgba(140, 180, 210, 0.12); }
.stats span { font-size: 12px; color: var(--gray-300); }
.stats b { font-size: 20px; font-variant-numeric: tabular-nums; }
.btn-row { display: flex; gap: 12px; margin-top: 24px; flex-wrap: wrap; }
.primary-btn, .ghost-btn { min-height: 46px; padding: 0 24px; border-radius: var(--radius-sm); font-size: 16px; font-weight: 600; cursor: pointer; transition: background 0.15s, border-color 0.15s, transform 0.12s, box-shadow 0.15s; }
.primary-btn { flex: 1; border: 1px solid var(--primary); background: linear-gradient(120deg, var(--primary-deep), var(--primary)); color: #08171a; margin-top: 24px; box-shadow: 0 8px 24px rgba(70, 213, 196, 0.22); }
.btn-row .primary-btn { margin-top: 0; }
.primary-btn:hover { filter: brightness(1.1); box-shadow: 0 10px 30px rgba(70, 213, 196, 0.35); }
.primary-btn:active { transform: translateY(1px) scale(0.99); }
.ghost-btn { background: transparent; border: 1px solid rgba(140, 180, 210, 0.35); color: var(--gray-100); }
.ghost-btn:hover { border-color: var(--primary); background: var(--primary-soft); }
.ghost-btn:active { transform: scale(0.98); }
.spinner { width: 36px; height: 36px; margin: 0 auto 16px; border-radius: 50%; border: 3px solid rgba(70, 213, 196, 0.2); border-top-color: var(--primary); animation: spin 0.9s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
@media (max-width: 620px) {
  .panel { padding: 20px; border-radius: 18px; }
  .result-layer { padding: 0 8px calc(16px + env(safe-area-inset-bottom)); }
  .result-card { padding: 16px; }
  h1 { font-size: 32px; }
  h2 { font-size: 22px; }
  .stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .rules { gap: 6px; }
}
</style>
