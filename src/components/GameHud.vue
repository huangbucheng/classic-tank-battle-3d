<template>
  <header class="hud">
    <section class="side player-side" aria-label="玩家状态">
      <div class="side-head">
        <span class="marker player-marker" aria-hidden="true"></span>
        <span class="side-name">玩家 · 钢铁蓝</span>
      </div>
      <div class="hp-line">
        <div class="hp-track" role="progressbar" :aria-valuenow="state.player.hp" aria-valuemin="0" :aria-valuemax="state.player.maxHp" aria-label="玩家装甲">
          <div class="hp-fill" :style="{ width: hpPercent(state.player) + '%' }"></div>
        </div>
        <span class="hp-value">{{ state.player.hp }}</span>
      </div>
      <div class="meta-line">
        <span>复活 <b>{{ state.player.revives }}</b></span>
        <span class="divider" aria-hidden="true">·</span>
        <span>{{ state.player.score }} 分</span>
        <span class="divider" aria-hidden="true">·</span>
        <span>命中 {{ state.player.hits }}</span>
      </div>
      <div class="effect-line">
        <span v-if="state.player.effects.length === 0" class="effect-empty">暂无增益 · 去抢空投补给</span>
        <span v-for="e in state.player.effects" :key="e.key" class="effect-chip">{{ effectName(e.key) }}<i>{{ e.remaining }}</i></span>
      </div>
    </section>

    <section class="center" aria-label="对局信息">
      <div class="timer" :class="{ urgent: state.timeLeft <= 20 }">{{ formatTime(state.timeLeft) }}</div>
      <div class="center-sub">
        <span v-if="state.finishing" class="settling">战场结算中…</span>
        <span v-else-if="state.player.combo > 1" class="combo">连击 ×{{ state.player.combo }}</span>
        <span v-else>击毁对方全部复活次数</span>
      </div>
      <div class="actions">
        <button type="button" class="icon-btn" :disabled="pauseDisabled" :aria-label="state.phase === 'paused' ? '继续游戏' : '暂停游戏'" @click="$emit('toggle-pause')">
          {{ state.phase === 'paused' ? '▶' : 'Ⅱ' }}
        </button>
        <button type="button" class="icon-btn" :aria-label="muted ? '开启音效' : '关闭音效'" @click="$emit('toggle-mute')">
          {{ muted ? '🔇' : '♪' }}
        </button>
      </div>
    </section>

    <section class="side npc-side" aria-label="敌方状态">
      <div class="side-head">
        <span class="side-name">{{ difficultyLabel }} · 敌方</span>
        <span class="marker npc-marker" aria-hidden="true"></span>
      </div>
      <div class="hp-line">
        <span class="hp-value">{{ state.npc.hp }}</span>
        <div class="hp-track" role="progressbar" :aria-valuenow="state.npc.hp" aria-valuemin="0" :aria-valuemax="state.npc.maxHp" aria-label="敌方装甲">
          <div class="hp-fill npc-fill" :style="{ width: hpPercent(state.npc) + '%' }"></div>
        </div>
      </div>
      <div class="meta-line">
        <span>命中 {{ state.npc.hits }}</span>
        <span class="divider" aria-hidden="true">·</span>
        <span>{{ state.npc.score }} 分</span>
        <span class="divider" aria-hidden="true">·</span>
        <span>复活 <b>{{ state.npc.revives }}</b></span>
      </div>
      <div class="effect-line right">
        <span v-if="state.npc.effects.length === 0" class="effect-empty">敌方暂无增益</span>
        <span v-for="e in state.npc.effects" :key="e.key" class="effect-chip enemy">{{ effectName(e.key) }}<i>{{ e.remaining }}</i></span>
      </div>
    </section>
  </header>
</template>

<script setup>
import { computed } from 'vue'
import { DIFFICULTY } from '../game/config.js'

const props = defineProps({
  state: { type: Object, required: true },
  muted: { type: Boolean, default: false }
})
defineEmits(['toggle-mute', 'toggle-pause'])

const effectsMap = {
  shield: '护盾', rapid: '速射', ricochet: '跳弹', pierce: '穿甲', invuln: '无敌'
}
const effectName = (key) => effectsMap[key] || key
const difficultyLabel = computed(() => DIFFICULTY[props.state.difficulty]?.label || '老兵')
const pauseDisabled = computed(() => props.state.phase === 'ready' || props.state.phase === 'finished' || Boolean(props.state.finishing))
const hpPercent = (side) => Math.max(0, Math.min(100, (side.hp / side.maxHp) * 100))
const formatTime = (seconds) => {
  const s = Math.max(0, Math.floor(seconds))
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}
</script>

<style scoped>
.hud {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  gap: 16px;
  align-items: start;
  padding: 16px 24px 0;
  pointer-events: none;
  z-index: 4;
}
.side {
  background: linear-gradient(160deg, rgba(20, 33, 46, 0.92), rgba(13, 22, 32, 0.82));
  border: 1px solid rgba(120, 160, 190, 0.16);
  border-radius: var(--radius);
  padding: 12px 16px;
  box-shadow: var(--shadow);
  max-width: 340px;
  min-width: 0;
}
.npc-side { justify-self: end; }
.side-head { display: flex; align-items: center; gap: 8px; font-size: 14px; letter-spacing: 0.06em; color: var(--gray-200); }
.npc-side .side-head { justify-content: flex-end; }
.marker { width: 10px; height: 10px; border-radius: 50%; flex: none; }
.player-marker { background: var(--primary); box-shadow: 0 0 12px var(--primary); }
.npc-marker { background: var(--danger); box-shadow: 0 0 12px var(--danger); }
.hp-line { display: flex; align-items: center; gap: 8px; margin-top: 8px; }
.hp-track { flex: 1; height: 12px; border-radius: 8px; background: #0a131c; border: 1px solid rgba(140, 180, 210, 0.18); overflow: hidden; }
.hp-fill { height: 100%; border-radius: 8px; background: linear-gradient(90deg, var(--primary-deep), var(--primary)); transition: width 0.2s ease; box-shadow: 0 0 12px rgba(70, 213, 196, 0.5); }
.npc-fill { background: linear-gradient(90deg, var(--danger), var(--danger-deep)); box-shadow: 0 0 12px rgba(239, 139, 98, 0.45); }
.hp-value { font-size: 14px; font-variant-numeric: tabular-nums; color: var(--gray-100); min-width: 32px; text-align: center; }
.meta-line { display: flex; align-items: center; gap: 8px; margin-top: 8px; font-size: 13px; color: var(--gray-300); white-space: nowrap; }
.meta-line b { color: var(--gray-100); font-size: 15px; }
.divider { color: var(--ink-400); }
.effect-line { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 8px; min-height: 24px; align-items: center; }
.effect-line.right { justify-content: flex-end; }
.effect-empty { font-size: 12px; color: var(--gray-300); }
.effect-chip { font-size: 12px; padding: 2px 8px; border-radius: 999px; background: var(--primary-soft); border: 1px solid rgba(70, 213, 196, 0.35); color: var(--primary); }
.effect-chip.enemy { background: rgba(239, 139, 98, 0.14); border-color: rgba(239, 139, 98, 0.35); color: var(--danger); }
.effect-chip i { font-style: normal; margin-left: 4px; opacity: 0.75; font-variant-numeric: tabular-nums; }
.center { text-align: center; padding-top: 4px; }
.timer { font-size: 34px; font-weight: 700; letter-spacing: 0.08em; font-variant-numeric: tabular-nums; color: var(--gray-100); text-shadow: 0 2px 18px rgba(0, 0, 0, 0.6); line-height: 1.2; }
.timer.urgent { color: var(--danger); }
.center-sub { font-size: 12px; color: var(--gray-300); margin-top: 4px; min-height: 20px; }
.combo { color: var(--primary); font-weight: 700; letter-spacing: 0.08em; }
.settling { color: var(--gray-200); letter-spacing: 0.06em; }
.actions { display: flex; gap: 8px; justify-content: center; margin-top: 8px; pointer-events: auto; }
.icon-btn { width: 34px; height: 34px; border-radius: var(--radius-sm); border: 1px solid rgba(140, 180, 210, 0.22); background: rgba(20, 33, 46, 0.9); color: var(--gray-100); cursor: pointer; transition: background 0.15s, border-color 0.15s, transform 0.12s; font-size: 15px; }
.icon-btn:hover:not(:disabled) { background: var(--ink-500); border-color: var(--primary); }
.icon-btn:active:not(:disabled) { transform: scale(0.93); }
.icon-btn:disabled { opacity: 0.4; cursor: not-allowed; }
@media (max-width: 760px) {
  .hud { padding: 8px 8px 0; gap: 4px; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); }
  .side { padding: 8px; border-radius: var(--radius-sm); }
  .side-head { font-size: 11px; }
  .meta-line { font-size: 10px; gap: 4px; flex-wrap: wrap; }
  .hp-line { margin-top: 4px; }
  .effect-line { margin-top: 4px; min-height: 16px; }
  .effect-empty { font-size: 10px; }
  .effect-chip { font-size: 10px; padding: 1px 6px; }
  .timer { font-size: 22px; }
  .center-sub { display: none; }
  .actions { margin-top: 4px; }
  .icon-btn { width: 28px; height: 28px; font-size: 12px; }
}
</style>
