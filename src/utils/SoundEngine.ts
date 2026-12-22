/**
 * Pure Web Audio API tactile sound & synth engine for KRONOS-09.
 * Zero external audio assets required. Lazy-initializes on first user gesture.
 */

export interface SynthParams {
  cutoff: number // 0..100
  resonance: number // 0..100
  detune: number // 0..100
  drive: number // 0..100
  oscA: number // 0..100
  oscB: number // 0..100
  sub: number // 0..100
  noise: number // 0..100
  reverb: number // 0..100
  overdrive: boolean
}

class SoundEngineClass {
  private ctx: AudioContext | null = null
  private masterGain: GainNode | null = null
  private analyser: AnalyserNode | null = null
  private muted = false
  private noiseBuffer: AudioBuffer | null = null

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      if (!AudioCtx) return null
      this.ctx = new AudioCtx()
      this.masterGain = this.ctx.createGain()
      this.masterGain.gain.value = this.muted ? 0 : 0.72
      this.analyser = this.ctx.createAnalyser()
      this.analyser.fftSize = 256
      this.analyser.smoothingTimeConstant = 0.75
      this.masterGain.connect(this.analyser)
      this.analyser.connect(this.ctx.destination)
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {})
    }
    return this.ctx
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer) return this.noiseBuffer
    const length = ctx.sampleRate * 0.6
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1
    }
    this.noiseBuffer = buffer
    return buffer
  }

  public isMuted(): boolean {
    return this.muted
  }

  public setMuted(muted: boolean): void {
    this.muted = muted
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.72, this.ctx.currentTime, 0.015)
    }
  }

  public getAnalyser(): AnalyserNode | null {
    return this.analyser
  }

  /** Crisp mechanical key / button click */
  public playClick(pitch = 1, volume = 0.14): void {
    if (this.muted) return
    const ctx = this.ensureContext()
    if (!ctx || !this.masterGain) return
    const now = ctx.currentTime

    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(1400 * pitch, now)
    osc.frequency.exponentialRampToValueAtTime(220 * pitch, now + 0.028)

    gain.gain.setValueAtTime(volume, now)
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.032)

    osc.connect(gain)
    gain.connect(this.masterGain)
    osc.start(now)
    osc.stop(now + 0.038)
  }

  /** Soft rotary detent tick */
  public playDetent(normalized = 0.5): void {
    if (this.muted) return
    const ctx = this.ensureContext()
    if (!ctx || !this.masterGain) return
    const now = ctx.currentTime

    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    const base = 780 + normalized * 620
    osc.frequency.setValueAtTime(base, now)
    osc.frequency.exponentialRampToValueAtTime(base * 0.4, now + 0.016)

    gain.gain.setValueAtTime(0.06, now)
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.018)

    osc.connect(gain)
    gain.connect(this.masterGain)
    osc.start(now)
    osc.stop(now + 0.022)
  }

  /** Heavy pneumatic switch thud */
  public playToggle(on: boolean): void {
    if (this.muted) return
    const ctx = this.ensureContext()
    if (!ctx || !this.masterGain) return
    const now = ctx.currentTime

    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'square'
    osc.frequency.setValueAtTime(on ? 210 : 140, now)
    osc.frequency.exponentialRampToValueAtTime(on ? 420 : 68, now + 0.045)

    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = 950

    gain.gain.setValueAtTime(0.09, now)
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.052)

    osc.connect(filter)
    filter.connect(gain)
    gain.connect(this.masterGain)
    osc.start(now)
    osc.stop(now + 0.058)
  }

  /** Synthesized charge tone for the Overdrive safety button */
  public playChargeTick(progress: number): void {
    if (this.muted) return
    const ctx = this.ensureContext()
    if (!ctx || !this.masterGain) return
    const now = ctx.currentTime

    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sawtooth'
    osc.frequency.setValueAtTime(140 + progress * 680, now)

    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = 600 + progress * 2400

    gain.gain.setValueAtTime(0.055, now)
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.06)

    osc.connect(filter)
    filter.connect(gain)
    gain.connect(this.masterGain)
    osc.start(now)
    osc.stop(now + 0.065)
  }

  /** Celebratory harmonic burst when Overdrive locks in */
  public playOverdriveBurst(): void {
    if (this.muted) return
    const ctx = this.ensureContext()
    if (!ctx || !this.masterGain) return
    const now = ctx.currentTime

    const freqs = [110, 165, 220, 330, 440, 660]
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = idx % 2 === 0 ? 'sawtooth' : 'triangle'
      osc.frequency.setValueAtTime(f, now)
      osc.frequency.exponentialRampToValueAtTime(f * 1.02, now + 0.55)

      const filter = ctx.createBiquadFilter()
      filter.type = 'lowpass'
      filter.frequency.setValueAtTime(3200, now)
      filter.frequency.exponentialRampToValueAtTime(320, now + 0.55)

      gain.gain.setValueAtTime(0.065, now + idx * 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.58)

      osc.connect(filter)
      filter.connect(gain)
      gain.connect(this.masterGain!)
      osc.start(now + idx * 0.02)
      osc.stop(now + 0.62)
    })
  }

  /** Real polyphonic chord / voice preview shaped by console knobs & faders */
  public playSynthNote(freq: number, params: SynthParams, duration = 0.28): void {
    if (this.muted) return
    const ctx = this.ensureContext()
    if (!ctx || !this.masterGain) return
    const now = ctx.currentTime

    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    const cutoffHz = 140 + Math.pow(params.cutoff / 100, 2.2) * 8200
    filter.frequency.setValueAtTime(Math.min(cutoffHz * 1.4, 14000), now)
    filter.frequency.exponentialRampToValueAtTime(Math.max(120, cutoffHz * 0.55), now + duration)
    filter.Q.value = 0.8 + (params.resonance / 100) * 14

    const env = ctx.createGain()
    const peak = params.overdrive ? 0.24 : 0.16
    env.gain.setValueAtTime(0.001, now)
    env.gain.linearRampToValueAtTime(peak, now + 0.012)
    env.gain.exponentialRampToValueAtTime(0.0008, now + duration + params.reverb * 0.003)

    // Wave shaper for Drive / Overdrive
    const shaper = ctx.createWaveShaper()
    const driveAmount = (params.drive + (params.overdrive ? 45 : 0)) * 0.65
    if (driveAmount > 2) {
      const k = driveAmount
      const n = 256
      const curve = new Float32Array(n)
      for (let i = 0; i < n; i++) {
        const x = (i * 2) / n - 1
        curve[i] = ((Math.PI + k) * x) / (Math.PI + k * Math.abs(x))
      }
      shaper.curve = curve
      shaper.oversample = '2x'
    }

    const bus = ctx.createGain()
    bus.connect(shaper)
    shaper.connect(filter)
    filter.connect(env)
    env.connect(this.masterGain)

    const detuneCents = (params.detune / 100) * 28

    if (params.oscA > 2) {
      const oscA = ctx.createOscillator()
      const gA = ctx.createGain()
      oscA.type = 'sawtooth'
      oscA.frequency.value = freq
      oscA.detune.value = -detuneCents
      gA.gain.value = params.oscA / 120
      oscA.connect(gA)
      gA.connect(bus)
      oscA.start(now)
      oscA.stop(now + duration + 0.35)
    }

    if (params.oscB > 2) {
      const oscB = ctx.createOscillator()
      const gB = ctx.createGain()
      oscB.type = 'square'
      oscB.frequency.value = freq * 1.002
      oscB.detune.value = detuneCents
      gB.gain.value = params.oscB / 160
      oscB.connect(gB)
      gB.connect(bus)
      oscB.start(now)
      oscB.stop(now + duration + 0.35)
    }

    if (params.sub > 2) {
      const sub = ctx.createOscillator()
      const gS = ctx.createGain()
      sub.type = 'sine'
      sub.frequency.value = freq * 0.5
      gS.gain.value = params.sub / 100
      sub.connect(gS)
      gS.connect(bus)
      sub.start(now)
      sub.stop(now + duration + 0.35)
    }

    if (params.noise > 4) {
      const noise = ctx.createBufferSource()
      noise.buffer = this.getNoiseBuffer(ctx)
      const gN = ctx.createGain()
      gN.gain.setValueAtTime((params.noise / 100) * 0.14, now)
      gN.gain.exponentialRampToValueAtTime(0.0008, now + 0.08)
      noise.connect(gN)
      gN.connect(bus)
      noise.start(now)
      noise.stop(now + 0.1)
    }
  }

  /** Sequencer voices: kick, snare, hat, bass */
  public playDrum(type: 'kick' | 'snare' | 'hat' | 'bass', params: SynthParams, stepIndex = 0): void {
    if (this.muted) return
    const ctx = this.ensureContext()
    if (!ctx || !this.masterGain) return
    const now = ctx.currentTime

    if (type === 'kick') {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(145, now)
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.12)
      gain.gain.setValueAtTime(params.overdrive ? 0.45 : 0.32, now)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22)
      osc.connect(gain)
      gain.connect(this.masterGain)
      osc.start(now)
      osc.stop(now + 0.25)
    } else if (type === 'snare') {
      const noise = ctx.createBufferSource()
      noise.buffer = this.getNoiseBuffer(ctx)
      const filter = ctx.createBiquadFilter()
      filter.type = 'highpass'
      filter.frequency.value = 1100
      const gain = ctx.createGain()
      gain.gain.setValueAtTime(0.18, now)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11)
      noise.connect(filter)
      filter.connect(gain)
      gain.connect(this.masterGain)
      noise.start(now)
      noise.stop(now + 0.12)
    } else if (type === 'hat') {
      const noise = ctx.createBufferSource()
      noise.buffer = this.getNoiseBuffer(ctx)
      const filter = ctx.createBiquadFilter()
      filter.type = 'highpass'
      filter.frequency.value = 5400
      const gain = ctx.createGain()
      gain.gain.setValueAtTime(0.09, now)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045)
      noise.connect(filter)
      filter.connect(gain)
      gain.connect(this.masterGain)
      noise.start(now)
      noise.stop(now + 0.05)
    } else if (type === 'bass') {
      const scale = [55, 55, 65.41, 73.42, 82.41, 55, 98.0, 82.41]
      const f = scale[stepIndex % scale.length]
      this.playSynthNote(f, params, 0.18)
    }
  }
}

export const SoundEngine = new SoundEngineClass()
