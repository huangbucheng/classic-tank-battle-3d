/** Web Audio 合成音效。首次用户手势后初始化；不可用/被拦截时静默降级，游戏不受影响。 */
export class SoundKit {
  constructor() {
    this.ctx = null
    this.master = null
    this.noiseBuffer = null
    this.muted = false
    this.failed = false
  }

  init() {
    if (this.ctx || this.failed) return
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext
      if (!AudioContextClass) {
        this.failed = true
        return
      }
      this.ctx = new AudioContextClass()
      this.master = this.ctx.createGain()
      this.master.gain.value = 0.32
      this.master.connect(this.ctx.destination)
      const length = Math.floor(this.ctx.sampleRate * 0.5)
      const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate)
      const data = buffer.getChannelData(0)
      for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1
      this.noiseBuffer = buffer
    } catch {
      this.failed = true
      this.ctx = null
    }
    this.resume()
  }

  resume() {
    try {
      if (this.ctx?.state === 'suspended') this.ctx.resume()
    } catch {
      // 自动播放策略拦截时保持静音即可
    }
  }

  setMuted(muted) {
    this.muted = muted
    try {
      if (this.master) this.master.gain.value = muted ? 0 : 0.32
    } catch {
      // 忽略音频设备异常
    }
  }

  _ready() {
    return Boolean(this.ctx && this.master && !this.muted)
  }

  _tone({ freq = 440, to = freq, duration = 0.16, type = 'sine', volume = 0.5, delay = 0 }) {
    if (!this._ready()) return
    const now = this.ctx.currentTime + delay
    const osc = this.ctx.createOscillator()
    const gain = this.ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(freq, now)
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), now + duration)
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.012)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration)
    osc.connect(gain).connect(this.master)
    osc.start(now)
    osc.stop(now + duration + 0.02)
  }

  _noise({ duration = 0.2, volume = 0.5, freq = 1200, delay = 0 }) {
    if (!this._ready() || !this.noiseBuffer) return
    const now = this.ctx.currentTime + delay
    const src = this.ctx.createBufferSource()
    src.buffer = this.noiseBuffer
    const filter = this.ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(freq, now)
    filter.frequency.exponentialRampToValueAtTime(Math.max(80, freq * 0.25), now + duration)
    const gain = this.ctx.createGain()
    gain.gain.setValueAtTime(volume, now)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration)
    src.connect(filter).connect(gain).connect(this.master)
    src.start(now)
    src.stop(now + duration + 0.02)
  }

  shoot() {
    this._tone({ freq: 320, to: 90, duration: 0.13, type: 'square', volume: 0.28 })
    this._noise({ duration: 0.1, volume: 0.3, freq: 2400 })
  }

  hit() {
    this._tone({ freq: 220, to: 110, duration: 0.2, type: 'triangle', volume: 0.35 })
    this._noise({ duration: 0.16, volume: 0.24, freq: 1600 })
  }

  wall() {
    this._noise({ duration: 0.12, volume: 0.22, freq: 900 })
  }

  bounce() {
    this._tone({ freq: 760, to: 1180, duration: 0.09, type: 'sine', volume: 0.22 })
  }

  explosion() {
    this._noise({ duration: 0.5, volume: 0.55, freq: 1500 })
    this._tone({ freq: 130, to: 38, duration: 0.42, type: 'sawtooth', volume: 0.32 })
  }

  pickup() {
    this._tone({ freq: 620, to: 940, duration: 0.13, type: 'sine', volume: 0.28 })
    this._tone({ freq: 940, to: 1320, duration: 0.14, type: 'sine', volume: 0.24, delay: 0.09 })
  }

  deploy() {
    this._tone({ freq: 180, to: 760, duration: 0.52, type: 'sine', volume: 0.22 })
    this._tone({ freq: 360, to: 1080, duration: 0.38, type: 'triangle', volume: 0.16, delay: 0.12 })
  }

  ui() {
    this._tone({ freq: 520, to: 680, duration: 0.08, type: 'sine', volume: 0.2 })
  }

  win() {
    ;[523, 659, 784, 1047].forEach((f, i) => {
      this._tone({ freq: f, to: f * 1.02, duration: 0.24, type: 'triangle', volume: 0.3, delay: i * 0.13 })
    })
  }

  lose() {
    ;[440, 370, 294, 220].forEach((f, i) => {
      this._tone({ freq: f, to: f * 0.9, duration: 0.3, type: 'sawtooth', volume: 0.24, delay: i * 0.15 })
    })
  }
}
