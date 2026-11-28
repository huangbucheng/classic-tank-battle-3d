<template>
  <div class="app-shell">
    <canvas ref="canvasRef" class="battle-canvas" aria-label="三维坦克战场"></canvas>
    <div class="vignette" aria-hidden="true"></div>

    <GameHud :state="state" :muted="muted" @toggle-pause="togglePause" @toggle-mute="toggleMute" />
    <TouchControls v-if="showTouchControls" ref="touchRef" :active="touchActive" @input="onTouchInput" />

    <div v-if="showHint" class="bottom-hint">
      WASD / 方向键移动 · 空格开火 · P 暂停 · R 重开 · M 静音
    </div>

    <Transition name="banner">
      <div v-if="sceneBanner" class="scene-banner" :class="`tone-${sceneBanner.tone}`" role="status" aria-live="polite">
        <strong>{{ sceneBanner.title }}</strong>
        <span>{{ sceneBanner.detail }}</span>
      </div>
    </Transition>

    <Transition name="toast">
      <div v-if="toast" class="toast" :class="`tone-${toast.tone}`" role="status" aria-live="polite">{{ toast.text }}</div>
    </Transition>

    <ScreenOverlay
      :state="state" :loading="loading" :error="error" :best-score="bestScore" :difficulty="difficulty"
      @start="startGame" @resume="resumeGame" @restart="restartGame"
      @difficulty="setDifficulty" @back="backToReady"
    />
  </div>
</template>

<script setup>
import { reactive, ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import GameHud from './components/GameHud.vue'
import ScreenOverlay from './components/ScreenOverlay.vue'
import TouchControls from './components/TouchControls.vue'
import { GameEngine } from './game/GameEngine.js'

const BEST_KEY = 'iron-duel-best-score'
const emptySide = () => ({ hp: 100, maxHp: 100, revives: 2, score: 0, hits: 0, maxCombo: 0, combo: 0, effects: [] })
const emptyDeploy = () => ({ state: 'active', respawnIn: 0 })

function readBest() {
  try {
    const value = Number(localStorage.getItem(BEST_KEY))
    return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0
  } catch {
    return 0
  }
}
function writeBest(value) {
  try { localStorage.setItem(BEST_KEY, String(value)) } catch { /* 隐私模式下不保存，不影响游戏 */ }
}

const canvasRef = ref(null)
const touchRef = ref(null)
const loading = ref(true)
const error = ref('')
const muted = ref(false)
const difficulty = ref('normal')
const bestScore = ref(readBest())
const toast = ref(null)
const viewport = reactive({ coarse: false, narrow: false })
const state = reactive({
  phase: 'ready', status: null, difficulty: 'normal', timeLeft: 150,
  player: emptySide(), npc: emptySide(), pickups: [],
  deploy: { player: emptyDeploy(), npc: emptyDeploy() },
  finishing: false, finishIn: 0
})

let engine = null
let toastTimer = null
let previousPhase = 'ready'
const showTouch = computed(() => viewport.coarse || viewport.narrow)
const playerDeploy = computed(() => state.deploy?.player || emptyDeploy())
const npcDeploy = computed(() => state.deploy?.npc || emptyDeploy())
const touchActive = computed(() => state.phase === 'running' && !state.finishing && playerDeploy.value.state === 'active')
const showTouchControls = computed(() => showTouch.value && state.phase === 'running' && !state.finishing)
const showHint = computed(() => state.phase === 'running' && !state.finishing)
const sceneBanner = computed(() => {
  if (state.phase !== 'running') return null
  if (state.finishing) {
    return { tone: 'settle', title: '战斗结束 · 战场结算中', detail: '最后一击的余波正在散去，战场仍在你眼前' }
  }
  const player = playerDeploy.value
  const npc = npcDeploy.value
  if (player.state === 'wrecked') {
    return { tone: 'warn', title: `装甲被击毁 · ${Math.max(1, Math.ceil(player.respawnIn))} 秒后重新部署`, detail: '战场进入慢镜，残骸仍在冒烟' }
  }
  if (player.state === 'returning') {
    return { tone: 'good', title: '部署光束锁定 · 车体凝聚中', detail: '完成后获得 2 秒无敌' }
  }
  if (npc.state === 'wrecked') {
    return { tone: 'good', title: `敌方装甲被击毁 · ${Math.max(1, Math.ceil(npc.respawnIn))} 秒后返场`, detail: '利用间隙抢占空投补给' }
  }
  if (npc.state === 'returning') {
    return { tone: 'warn', title: '敌方正在重新部署', detail: '部署完成后会有短暂无敌' }
  }
  return null
})

function applyState(snapshot) {
  Object.assign(state, snapshot)
  if (snapshot.phase === 'finished' && previousPhase !== 'finished') {
    if (state.player.score > bestScore.value) {
      bestScore.value = state.player.score
      writeBest(bestScore.value)
    }
  }
  previousPhase = snapshot.phase
}

function showNotice(text, tone = 'info') {
  toast.value = { text, tone }
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toast.value = null }, 2300)
}

function startGame() {
  if (!engine) return
  engine.setDifficulty(difficulty.value)
  engine.playUi()
  engine.start()
}
function setDifficulty(key) {
  difficulty.value = key
  engine?.setDifficulty(key)
  engine?.playUi()
}
function restartGame() { engine?.restart() }
function resumeGame() { engine?.resume() }
function backToReady() { engine?.toReady() }
function togglePause() { engine?.togglePause() }
function toggleMute() { engine?.setMuted(!muted.value) }
function onTouchInput({ key, value }) { engine?.setInput(key, value) }

function onResize() {
  viewport.narrow = window.innerWidth < 900
}

const touchReleaseKey = computed(() => `${state.phase}:${state.finishing}:${playerDeploy.value.state}`)
watch(touchReleaseKey, () => {
  if (!touchActive.value) touchRef.value?.releaseAll()
})

onMounted(() => {
  viewport.coarse = window.matchMedia?.('(pointer: coarse)').matches || false
  onResize()
  window.addEventListener('resize', onResize)
  requestAnimationFrame(() => {
    try {
      engine = new GameEngine({
        canvas: canvasRef.value,
        onState: applyState,
        onNotice: showNotice,
        onMuteChange: (value) => { muted.value = value }
      })
      engine.setDifficulty(difficulty.value)
    } catch (cause) {
      console.warn('WebGL 初始化失败', cause?.message || 'unknown')
      error.value = '浏览器没能创建 WebGL 三维画布，可能是硬件加速被关闭或显卡驱动不受支持。'
    } finally {
      loading.value = false
    }
  })
})

onBeforeUnmount(() => {
  clearTimeout(toastTimer)
  window.removeEventListener('resize', onResize)
  engine?.dispose()
  engine = null
})
</script>

<style scoped>
.app-shell { position: relative; width: 100%; height: 100%; overflow: hidden; background: var(--ink-900); }
.battle-canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; outline: none; }
.vignette { position: absolute; inset: 0; pointer-events: none; z-index: 2; background: radial-gradient(ellipse at 50% 45%, transparent 45%, rgba(4, 9, 14, 0.55) 100%); }
.bottom-hint { position: absolute; bottom: 16px; left: 50%; transform: translateX(-50%); z-index: 3; padding: 6px 16px; border-radius: 999px; background: rgba(11, 19, 28, 0.72); border: 1px solid rgba(140, 180, 210, 0.14); font-size: 12px; color: var(--gray-300); white-space: nowrap; pointer-events: none; }
.scene-banner { position: absolute; top: 156px; left: 50%; transform: translateX(-50%); z-index: 5; display: flex; flex-direction: column; gap: 4px; width: min(480px, 88vw); padding: 12px 20px; border-radius: var(--radius); background: rgba(12, 22, 31, 0.82); border: 1px solid rgba(140, 180, 210, 0.28); box-shadow: var(--shadow); backdrop-filter: blur(4px); text-align: center; pointer-events: none; }
.scene-banner strong { font-size: 15px; letter-spacing: 0.04em; font-variant-numeric: tabular-nums; }
.scene-banner span { font-size: 12px; color: var(--gray-300); }
.scene-banner.tone-good { border-color: rgba(70, 213, 196, 0.55); }
.scene-banner.tone-good strong { color: var(--primary); }
.scene-banner.tone-warn { border-color: rgba(239, 139, 98, 0.55); }
.scene-banner.tone-warn strong { color: var(--danger); }
.scene-banner.tone-settle { border-color: rgba(140, 180, 210, 0.45); }
.banner-enter-active, .banner-leave-active { transition: opacity 0.25s, transform 0.25s; }
.banner-enter-from, .banner-leave-to { opacity: 0; transform: translate(-50%, -12px); }
.toast { position: absolute; top: 132px; left: 50%; transform: translateX(-50%); z-index: 7; padding: 8px 18px; border-radius: 999px; background: rgba(15, 27, 38, 0.94); border: 1px solid rgba(140, 180, 210, 0.3); font-size: 14px; color: var(--gray-100); box-shadow: var(--shadow); pointer-events: none; white-space: nowrap; max-width: 90vw; overflow: hidden; text-overflow: ellipsis; }
.toast.tone-good { border-color: rgba(70, 213, 196, 0.6); color: var(--primary); }
.toast.tone-warn { border-color: rgba(239, 139, 98, 0.6); color: var(--danger); }
.toast-enter-active, .toast-leave-active { transition: opacity 0.25s, transform 0.25s; }
.toast-enter-from, .toast-leave-to { opacity: 0; transform: translate(-50%, -12px); }
@media (max-width: 900px) { .bottom-hint { display: none; } }
@media (max-width: 620px) { .toast { top: 116px; font-size: 12px; } .scene-banner { top: 160px; width: 90vw; padding: 8px 12px; } .scene-banner strong { font-size: 13px; } }
</style>
