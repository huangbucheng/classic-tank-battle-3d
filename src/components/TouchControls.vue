<template>
  <div class="touch-layer" :class="{ inactive: !active }" aria-label="触控操作">
    <div class="dpad">
      <button type="button" class="key up" aria-label="向上移动" @pointerdown.prevent="press('up', $event)" @pointerup.prevent="release('up')" @pointercancel.prevent="release('up')">▲</button>
      <button type="button" class="key left" aria-label="向左移动" @pointerdown.prevent="press('left', $event)" @pointerup.prevent="release('left')" @pointercancel.prevent="release('left')">◀</button>
      <button type="button" class="key down" aria-label="向下移动" @pointerdown.prevent="press('down', $event)" @pointerup.prevent="release('down')" @pointercancel.prevent="release('down')">▼</button>
      <button type="button" class="key right" aria-label="向右移动" @pointerdown.prevent="press('right', $event)" @pointerup.prevent="release('right')" @pointercancel.prevent="release('right')">▶</button>
    </div>
    <button type="button" class="fire" aria-label="开火" @pointerdown.prevent="press('fire', $event)" @pointerup.prevent="release('fire')" @pointercancel.prevent="release('fire')">
      <span>开火</span>
    </button>
  </div>
</template>

<script setup>
import { onBeforeUnmount } from 'vue'

const props = defineProps({ active: { type: Boolean, default: true } })
const emit = defineEmits(['input'])
const held = new Set()

function press(key, event) {
  if (!props.active) return
  try { event.target.setPointerCapture(event.pointerId) } catch { /* 某些浏览器不支持捕获，忽略 */ }
  held.add(key)
  emit('input', { key, value: true })
}
function release(key) {
  if (!held.has(key)) return
  held.delete(key)
  emit('input', { key, value: false })
}
function releaseAll() {
  for (const key of Array.from(held)) release(key)
}
defineExpose({ releaseAll })
onBeforeUnmount(releaseAll)
</script>

<style scoped>
.touch-layer { position: absolute; inset: auto 0 0 0; z-index: 6; display: flex; align-items: flex-end; justify-content: space-between; padding: 0 20px calc(20px + env(safe-area-inset-bottom)); pointer-events: none; transition: opacity 0.2s; }
.touch-layer.inactive { opacity: 0.35; }
.dpad { position: relative; width: 156px; height: 156px; pointer-events: auto; }
.key { position: absolute; width: 52px; height: 52px; border-radius: 14px; border: 1px solid rgba(140, 190, 210, 0.35); background: rgba(18, 32, 44, 0.82); color: var(--gray-100); font-size: 16px; cursor: pointer; touch-action: none; transition: background 0.1s, transform 0.1s, border-color 0.1s; }
.key:hover, .key:focus-visible { border-color: var(--primary); }
.key:active { background: var(--primary-soft); border-color: var(--primary); transform: scale(0.94); }
.key.up { left: 52px; top: 0; }
.key.left { left: 0; top: 52px; }
.key.down { left: 52px; top: 104px; }
.key.right { left: 104px; top: 52px; }
.fire { width: 96px; height: 96px; border-radius: 50%; border: 2px solid rgba(239, 139, 98, 0.6); background: radial-gradient(circle at 35% 30%, rgba(239, 139, 98, 0.35), rgba(20, 32, 44, 0.9)); color: var(--gray-100); font-size: 17px; font-weight: 700; letter-spacing: 0.1em; cursor: pointer; pointer-events: auto; touch-action: none; transition: transform 0.1s, box-shadow 0.1s; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4); }
.fire:hover, .fire:focus-visible { box-shadow: 0 0 24px rgba(239, 139, 98, 0.5); }
.fire:active { transform: scale(0.92); }
@media (max-width: 420px) {
  .dpad { width: 132px; height: 132px; }
  .key { width: 44px; height: 44px; }
  .key.up { left: 44px; }
  .key.left { top: 44px; }
  .key.down { left: 44px; top: 88px; }
  .key.right { left: 88px; top: 44px; }
  .fire { width: 80px; height: 80px; font-size: 15px; }
}
</style>
