/**
 * Pure Web Audio API tactile sound & modular DSP engine for KRONOS-09.
 * Features a live re-routable signal chain matching DspModuleDock order,
 * real FFT spectrum data, and peak/RMS VU telemetry.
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
  reverb: number // 0..100 (ECHO wet mix)
  overdrive: boolean
  analogDrift?: boolean
}

export interface DspChainItem {
  id: string
  enabled: boolean
}

interface SustainedOsc {
  node: OscillatorNode
  baseDetune: number
}

interface SustainedVoice {
  oscs: SustainedOsc[]
  env: GainNode
  noise?: AudioBufferSourceNode
  startTime: number
  endedAt?: number
}

interface ScheduledOneShot {
  nodes: Array<{ stop: (when?: number) => void }>
  env: GainNode
  endTime: number
}

class SoundEngineClass {
  private ctx: AudioContext | null = null
  private inputBus: GainNode | null = null
  private masterGain: GainNode | null = null
  private masterLimiter: DynamicsCompressorNode | null = null
  private analyser: AnalyserNode | null = null
  private muted = false
  private noiseBuffer: AudioBuffer | null = null
  private voices = new Map<string, SustainedVoice>()
  private scheduledOneShots = new Set<ScheduledOneShot>()
  private dynamicMergeNodes: GainNode[] = []
  private lastChainKey = ''
  private rewireTimer: number | null = null
  private bendCents = 0 // ±200 cents (±2 semitones)

  // Persistent FX nodes for dynamic signal chain routing
  private fxFilter: BiquadFilterNode | null = null
  private fxDelay: DelayNode | null = null
  private fxDelayFeedback: GainNode | null = null
  private fxDelayWet: GainNode | null = null
  private fxDelayBus: GainNode | null = null
  private fxChorusDelay: DelayNode | null = null
  private fxChorusLfo: OscillatorNode | null = null
  private fxChorusDepth: GainNode | null = null
  private fxBitcrush: WaveShaperNode | null = null

  private activeChain: DspChainItem[] = [
    { id: 'bitcrush', enabled: false },
    { id: 'chorus', enabled: true },
    { id: 'delay', enabled: true },
    { id: 'filter', enabled: true },
  ]

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      if (!AudioCtx) return null
      const ctx = new AudioCtx()
      this.ctx = ctx

      this.inputBus = ctx.createGain()
      this.inputBus.gain.value = 1

      this.masterGain = ctx.createGain()
      this.masterGain.gain.value = this.muted ? 0 : 0.72

      this.analyser = ctx.createAnalyser()
      this.analyser.fftSize = 2048
      this.analyser.smoothingTimeConstant = 0.78

      // Build reusable DSP effect nodes
      this.fxFilter = ctx.createBiquadFilter()
      this.fxFilter.type = 'lowpass'
      this.fxFilter.frequency.value = 3200
      this.fxFilter.Q.value = 2.2

      // Tape delay sub-bus (input -> delay -> feedback -> delay, dry+wet sum)
      this.fxDelayBus = ctx.createGain()
      this.fxDelay = ctx.createDelay(1.0)
      this.fxDelay.delayTime.value = 0.28
      this.fxDelayFeedback = ctx.createGain()
      this.fxDelayFeedback.gain.value = 0.34
      this.fxDelayWet = ctx.createGain()
      this.fxDelayWet.gain.value = 0.32
      this.fxDelayBus.connect(this.fxDelay)
      this.fxDelay.connect(this.fxDelayFeedback)
      this.fxDelayFeedback.connect(this.fxDelay)
      this.fxDelay.connect(this.fxDelayWet)

      // Chorus modulated delay
      this.fxChorusDelay = ctx.createDelay(0.08)
      this.fxChorusDelay.delayTime.value = 0.018
      this.fxChorusLfo = ctx.createOscillator()
      this.fxChorusLfo.type = 'sine'
      this.fxChorusLfo.frequency.value = 0.45
      this.fxChorusDepth = ctx.createGain()
      this.fxChorusDepth.gain.value = 0.004
      this.fxChorusLfo.connect(this.fxChorusDepth)
      this.fxChorusDepth.connect(this.fxChorusDelay.delayTime)
      this.fxChorusLfo.start()

      // Bitcrusher / stepped quantization waveshaper
      this.fxBitcrush = ctx.createWaveShaper()
      const steps = 20
      const samples = 1024
      const curve = new Float32Array(samples)
      for (let i = 0; i < samples; i++) {
        const x = (i * 2) / samples - 1
        curve[i] = Math.round(x * steps) / steps
      }
      this.fxBitcrush.curve = curve
      this.fxBitcrush.oversample = 'none'

      // Fixed safety brickwall limiter placed permanently AFTER masterGain
      this.masterLimiter = ctx.createDynamicsCompressor()
      this.masterLimiter.threshold.value = -1.5
      this.masterLimiter.knee.value = 3
      this.masterLimiter.ratio.value = 20
      this.masterLimiter.attack.value = 0.002
      this.masterLimiter.release.value = 0.12

      this.masterGain.connect(this.masterLimiter)
      this.masterLimiter.connect(this.analyser)
      this.analyser.connect(ctx.destination)

      this.lastChainKey = this.computeChainKey(this.activeChain)
      this.reconnectChain()
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {})
    }
    return this.ctx
  }

  private computeChainKey(chain: DspChainItem[]): string {
    return chain.map((c) => `${c.id}:${c.enabled ? 1 : 0}`).join('|')
  }

  /** Rewires the Web Audio DSP graph only when order or bypass changes, with a short gain fade */
  public setDspChain(chain: DspChainItem[]): void {
    const nextChain = chain.map((c) => ({ id: c.id, enabled: c.enabled }))
    const nextKey = this.computeChainKey(nextChain)
    if (nextKey === this.lastChainKey) return
    this.activeChain = nextChain
    this.lastChainKey = nextKey
    if (!this.ctx || !this.masterGain) return

    const ctx = this.ctx
    const master = this.masterGain
    const targetGain = this.muted ? 0 : 0.72

    if (this.rewireTimer !== null && typeof window !== 'undefined' && typeof window.clearTimeout === 'function') {
      window.clearTimeout(this.rewireTimer)
      this.rewireTimer = null
    }

    // When muted, rewire immediately without touching masterGain (keep strictly 0)
    if (this.muted) {
      this.reconnectChain()
      return
    }

    // Short 12ms fade-down before rewiring to prevent audio clicks
    const now = ctx.currentTime
    try {
      master.gain.cancelScheduledValues(now)
      master.gain.setTargetAtTime(0.0001, now, 0.004)
    } catch {
      // ignore scheduling edge cases
    }

    const performRewire = () => {
      this.rewireTimer = null
      this.reconnectChain()
      if (!this.ctx || !this.masterGain) return
      const t = this.ctx.currentTime
      try {
        this.masterGain.gain.cancelScheduledValues(t)
        this.masterGain.gain.setTargetAtTime(this.muted ? 0 : targetGain, t, 0.006)
      } catch {
        // ignore scheduling edge cases
      }
    }

    if (typeof window !== 'undefined' && typeof window.setTimeout === 'function') {
      this.rewireTimer = window.setTimeout(performRewire, 14)
    } else {
      performRewire()
    }
  }

  /** Sets live pitch bend (±2 semitones) for all held and future notes (0..100, 50 = center) */
  public setPitchBend(value01To100: number): void {
    const clamped = Math.max(0, Math.min(100, value01To100))
    this.bendCents = ((clamped - 50) / 50) * 200
    if (!this.ctx) return
    const now = this.ctx.currentTime
    for (const voice of this.voices.values()) {
      for (const osc of voice.oscs) {
        try {
          osc.node.detune.setTargetAtTime(osc.baseDetune + this.bendCents, now, 0.012)
        } catch {
          // ignore stopped oscillators
        }
      }
    }
  }

  private driftOffset(enabled?: boolean): number {
    return enabled ? (Math.random() * 2 - 1) * 7 : 0
  }

  /** Updates live filter cutoff/resonance & delay wet mix from console params */
  public syncParams(params: SynthParams): void {
    if (!this.ctx || !this.fxFilter || !this.fxDelayWet) return
    const now = this.ctx.currentTime
    const cutoffHz = 140 + Math.pow(params.cutoff / 100, 2.2) * 8200
    this.fxFilter.frequency.setTargetAtTime(Math.min(cutoffHz, 14000), now, 0.03)
    this.fxFilter.Q.setTargetAtTime(0.8 + (params.resonance / 100) * 12, now, 0.03)
    this.fxDelayWet.gain.setTargetAtTime(0.12 + (params.reverb / 100) * 0.36, now, 0.04)
  }

  private reconnectChain(): void {
    if (!this.ctx || !this.inputBus || !this.masterGain) return

    // Safely disconnect managed dynamic routing nodes only (masterGain -> masterLimiter -> analyser stays fixed)
    try {
      this.inputBus.disconnect()
      this.fxFilter?.disconnect()
      this.fxDelayBus?.disconnect()
      this.fxDelayWet?.disconnect()
      this.fxChorusDelay?.disconnect()
      this.fxBitcrush?.disconnect()
      for (const m of this.dynamicMergeNodes) {
        m.disconnect()
      }
    } catch {
      // ignore unconnected nodes
    }
    this.dynamicMergeNodes = []

    // Re-establish internal delay feedback loop
    if (this.fxDelayBus && this.fxDelay && this.fxDelayFeedback && this.fxDelayWet) {
      this.fxDelayBus.connect(this.fxDelay)
    }

    let tail: AudioNode = this.inputBus
    const dryMerge = (source: AudioNode, wet: AudioNode) => {
      const merge = this.ctx!.createGain()
      this.dynamicMergeNodes.push(merge)
      source.connect(merge)
      wet.connect(merge)
      return merge
    }

    for (const mod of this.activeChain) {
      if (!mod.enabled) continue
      if (mod.id === 'bitcrush' && this.fxBitcrush) {
        tail.connect(this.fxBitcrush)
        tail = this.fxBitcrush
      } else if (mod.id === 'chorus' && this.fxChorusDelay) {
        const merge = this.ctx.createGain()
        this.dynamicMergeNodes.push(merge)
        tail.connect(merge)
        tail.connect(this.fxChorusDelay)
        this.fxChorusDelay.connect(merge)
        tail = merge
      } else if (mod.id === 'delay' && this.fxDelayBus && this.fxDelayWet) {
        tail.connect(this.fxDelayBus)
        tail = dryMerge(tail, this.fxDelayWet)
      } else if (mod.id === 'filter' && this.fxFilter) {
        tail.connect(this.fxFilter)
        tail = this.fxFilter
      }
    }

    tail.connect(this.masterGain)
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
    if (muted) this.stopAllSustainedNotes()
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.72, this.ctx.currentTime, 0.015)
    }
  }

  /** Returns live AudioContext.currentTime, initializing the context if needed */
  public getAudioTime(): number {
    const ctx = this.ensureContext()
    return ctx ? ctx.currentTime : performance.now() / 1000
  }

  private trackOneShot(nodes: Array<{ stop: (when?: number) => void }>, env: GainNode, endTime: number): void {
    const shot: ScheduledOneShot = { nodes, env, endTime }
    this.scheduledOneShots.add(shot)
    // Prune already-finished shots cheaply
    if (this.scheduledOneShots.size > 48 && this.ctx) {
      const now = this.ctx.currentTime
      for (const s of this.scheduledOneShots) {
        if (s.endTime < now) this.scheduledOneShots.delete(s)
      }
    }
  }

  /** Immediately cancels any scheduled drums/one-shots that have not yet finished */
  public cancelScheduledDrums(): void {
    const ctx = this.ctx
    if (!ctx) return
    const now = ctx.currentTime
    for (const shot of this.scheduledOneShots) {
      if (shot.endTime > now) {
        try {
          shot.env.gain.cancelScheduledValues(now)
          shot.env.gain.setValueAtTime(0.0001, now)
        } catch {
          // ignore scheduling edge cases
        }
        shot.nodes.forEach((n) => {
          try {
            n.stop(now + 0.005)
          } catch {
            // already stopped
          }
        })
      }
    }
    this.scheduledOneShots.clear()
  }

  /** Returns the active AudioContext sample rate, or null if not yet initialized */
  public getSampleRate(): number | null {
    return this.ctx ? this.ctx.sampleRate : null
  }

  /** Returns live count of active sustained voices + active scheduled one-shots */
  public getActiveVoiceCount(): number {
    if (this.ctx) {
      const now = this.ctx.currentTime
      for (const s of this.scheduledOneShots) {
        if (s.endTime < now) this.scheduledOneShots.delete(s)
      }
      for (const [id, v] of this.voices.entries()) {
        if (v.endedAt !== undefined && v.endedAt < now) {
          this.voices.delete(id)
        }
      }
    }
    return this.voices.size + this.scheduledOneShots.size
  }

  public getAnalyser(): AnalyserNode | null {
    return this.analyser
  }

  /** Computes current RMS level (0..1) from the live analyser */
  public getMeterLevel(buf: Float32Array<ArrayBuffer>): number {
    if (!this.analyser) return 0
    this.analyser.getFloatTimeDomainData(buf)
    let sum = 0
    for (let i = 0; i < buf.length; i++) {
      sum += buf[i] * buf[i]
    }
    const rms = Math.sqrt(sum / buf.length)
    return Math.min(1, rms * 2.8)
  }

  /** Crisp mechanical key / button click (bypasses FX chain so clicks stay dry) */
  public playClick(pitch = 1, volume = 0.12): void {
    if (this.muted) return
    const ctx = this.ensureContext()
    if (!ctx || !this.masterGain) return
    const now = ctx.currentTime

    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(1400 * pitch, now)
    osc.frequency.exponentialRampToValueAtTime(220 * pitch, now + 0.026)

    gain.gain.setValueAtTime(volume, now)
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.03)

    osc.connect(gain)
    gain.connect(this.masterGain)
    osc.start(now)
    osc.stop(now + 0.036)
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
    osc.frequency.exponentialRampToValueAtTime(base * 0.4, now + 0.015)

    gain.gain.setValueAtTime(0.055, now)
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

    gain.gain.setValueAtTime(0.085, now)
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
    if (!ctx || !this.inputBus) return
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
      gain.connect(this.inputBus!)
      osc.start(now + idx * 0.02)
      osc.stop(now + 0.62)
    })
  }

  /** Real polyphonic synth voice routed through the active DSP signal chain */
  public playSynthNote(freq: number, params: SynthParams, duration = 0.28, startTime?: number): void {
    if (this.muted) return
    const ctx = this.ensureContext()
    if (!ctx || !this.inputBus) return
    this.syncParams(params)
    const now = startTime !== undefined ? Math.max(ctx.currentTime, startTime) : ctx.currentTime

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
    env.connect(this.inputBus)

    const detuneCents = (params.detune / 100) * 28
    const shotNodes: Array<{ stop: (when?: number) => void }> = []
    const endTime = now + duration + 0.35

    if (params.oscA > 2) {
      const oscA = ctx.createOscillator()
      const gA = ctx.createGain()
      oscA.type = 'sawtooth'
      oscA.frequency.value = freq
      oscA.detune.value = -detuneCents + this.driftOffset(params.analogDrift) + this.bendCents
      gA.gain.value = params.oscA / 120
      oscA.connect(gA)
      gA.connect(bus)
      oscA.start(now)
      oscA.stop(endTime)
      shotNodes.push(oscA)
    }

    if (params.oscB > 2) {
      const oscB = ctx.createOscillator()
      const gB = ctx.createGain()
      oscB.type = 'square'
      oscB.frequency.value = freq * 1.002
      oscB.detune.value = detuneCents + this.driftOffset(params.analogDrift) + this.bendCents
      gB.gain.value = params.oscB / 160
      oscB.connect(gB)
      gB.connect(bus)
      oscB.start(now)
      oscB.stop(endTime)
      shotNodes.push(oscB)
    }

    if (params.sub > 2) {
      const sub = ctx.createOscillator()
      const gS = ctx.createGain()
      sub.type = 'sine'
      sub.frequency.value = freq * 0.5
      sub.detune.value = this.driftOffset(params.analogDrift) + this.bendCents
      gS.gain.value = params.sub / 100
      sub.connect(gS)
      gS.connect(bus)
      sub.start(now)
      sub.stop(endTime)
      shotNodes.push(sub)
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
      shotNodes.push(noise)
    }

    if (shotNodes.length > 0) {
      this.trackOneShot(shotNodes, env, endTime)
    }
  }

  /** Starts a real sustained polyphonic voice that holds until stopSustainedNote is called */
  public startSustainedNote(
    voiceId: string,
    freq: number,
    params: SynthParams,
    startTime?: number,
  ): void {
    if (this.muted) return
    const ctx = this.ensureContext()
    if (!ctx || !this.inputBus) return
    // Release any existing voice on the same ID first to prevent overlap/leaks
    this.stopSustainedNote(voiceId)
    this.syncParams(params)
    const now = startTime !== undefined ? Math.max(ctx.currentTime, startTime) : ctx.currentTime

    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    const cutoffHz = 140 + Math.pow(params.cutoff / 100, 2.2) * 8200
    filter.frequency.setValueAtTime(Math.min(cutoffHz * 1.25, 14000), now)
    filter.frequency.setTargetAtTime(Math.max(120, cutoffHz * 0.72), now + 0.08, 0.14)
    filter.Q.value = 0.8 + (params.resonance / 100) * 14

    const env = ctx.createGain()
    const peak = params.overdrive ? 0.22 : 0.15
    env.gain.setValueAtTime(0.001, now)
    env.gain.linearRampToValueAtTime(peak, now + 0.015)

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
    env.connect(this.inputBus)

    const detuneCents = (params.detune / 100) * 28
    const oscs: SustainedOsc[] = []

    if (params.oscA > 2) {
      const oscA = ctx.createOscillator()
      const gA = ctx.createGain()
      const baseDetune = -detuneCents + this.driftOffset(params.analogDrift)
      oscA.type = 'sawtooth'
      oscA.frequency.value = freq
      oscA.detune.value = baseDetune + this.bendCents
      gA.gain.value = params.oscA / 120
      oscA.connect(gA)
      gA.connect(bus)
      oscA.start(now)
      oscs.push({ node: oscA, baseDetune })
    }

    if (params.oscB > 2) {
      const oscB = ctx.createOscillator()
      const gB = ctx.createGain()
      const baseDetune = detuneCents + this.driftOffset(params.analogDrift)
      oscB.type = 'square'
      oscB.frequency.value = freq * 1.002
      oscB.detune.value = baseDetune + this.bendCents
      gB.gain.value = params.oscB / 160
      oscB.connect(gB)
      gB.connect(bus)
      oscB.start(now)
      oscs.push({ node: oscB, baseDetune })
    }

    if (params.sub > 2) {
      const sub = ctx.createOscillator()
      const gS = ctx.createGain()
      const baseDetune = this.driftOffset(params.analogDrift)
      sub.type = 'sine'
      sub.frequency.value = freq * 0.5
      sub.detune.value = baseDetune + this.bendCents
      gS.gain.value = params.sub / 100
      sub.connect(gS)
      gS.connect(bus)
      sub.start(now)
      oscs.push({ node: sub, baseDetune })
    }

    let noise: AudioBufferSourceNode | undefined
    if (params.noise > 6) {
      noise = ctx.createBufferSource()
      noise.buffer = this.getNoiseBuffer(ctx)
      noise.loop = true
      const gN = ctx.createGain()
      gN.gain.value = (params.noise / 100) * 0.06
      noise.connect(gN)
      gN.connect(bus)
      noise.start(now)
    }

    const voice: SustainedVoice = { oscs, env, noise, startTime: now }
    // Ensure voice is removed from map when its primary oscillator ends,
    // without deleting a newer voice that may have reused the same voiceId.
    if (oscs.length > 0) {
      oscs[0].node.onended = () => {
        if (this.voices.get(voiceId) === voice) {
          this.voices.delete(voiceId)
        }
      }
    }
    this.voices.set(voiceId, voice)
  }

  /** Smoothly releases and disposes a sustained voice (or cancels a future scheduled one) */
  public stopSustainedNote(voiceId: string, stopTime?: number): void {
    const voice = this.voices.get(voiceId)
    if (!voice || !this.ctx) return
    const ctxNow = this.ctx.currentTime
    const isScheduledStop = stopTime !== undefined
    const targetTime = isScheduledStop ? Math.max(ctxNow, stopTime) : ctxNow

    // Immediate cancellation path (e.g., user hits Stop)
    if (!isScheduledStop) {
      this.voices.delete(voiceId)
      const release = voice.startTime > ctxNow ? 0.01 : 0.09
      try {
        voice.env.gain.cancelScheduledValues(ctxNow)
        voice.env.gain.setValueAtTime(
          voice.startTime > ctxNow ? 0.0001 : Math.max(0.001, voice.env.gain.value),
          ctxNow,
        )
        voice.env.gain.exponentialRampToValueAtTime(0.0008, ctxNow + release)
      } catch {
        // ignore scheduling edge cases
      }
      const stopAt = ctxNow + release + 0.02
      voice.oscs.forEach((o) => {
        try {
          o.node.stop(stopAt)
        } catch {
          // already stopped
        }
      })
      if (voice.noise) {
        try {
          voice.noise.stop(stopAt)
        } catch {
          // already stopped
        }
      }
      return
    }

    // Scheduled release path for lookahead loop playback (keep voice in Map until Stop or overwrite)
    const release = 0.09
    try {
      voice.env.gain.setValueAtTime(Math.max(0.001, voice.env.gain.value), targetTime)
      voice.env.gain.exponentialRampToValueAtTime(0.0008, targetTime + release)
    } catch {
      // ignore scheduling edge cases
    }
    const stopAt = targetTime + release + 0.03
    voice.endedAt = stopAt
    voice.oscs.forEach((o) => {
      try {
        o.node.stop(stopAt)
      } catch {
        // already stopped
      }
    })
    if (voice.noise) {
      try {
        voice.noise.stop(stopAt)
      } catch {
        // already stopped
      }
    }
  }

  /** Stops only sustained voices whose ID begins with the given prefix */
  public stopVoicesByPrefix(prefix: string): void {
    for (const id of Array.from(this.voices.keys())) {
      if (id.startsWith(prefix)) {
        this.stopSustainedNote(id)
      }
    }
  }

  /** Stops all currently held sustained voices */
  public stopAllSustainedNotes(): void {
    for (const id of Array.from(this.voices.keys())) {
      this.stopSustainedNote(id)
    }
  }

  /** Sequencer voices: kick, snare, hat, bass routed through inputBus */
  public playDrum(
    type: 'kick' | 'snare' | 'hat' | 'bass',
    params: SynthParams,
    stepIndex = 0,
    startTime?: number,
  ): void {
    if (this.muted) return
    const ctx = this.ensureContext()
    if (!ctx || !this.inputBus) return
    const now = startTime !== undefined ? Math.max(ctx.currentTime, startTime) : ctx.currentTime

    if (type === 'kick') {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(145, now)
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.12)
      gain.gain.setValueAtTime(params.overdrive ? 0.45 : 0.32, now)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22)
      osc.connect(gain)
      gain.connect(this.inputBus)
      osc.start(now)
      osc.stop(now + 0.25)
      this.trackOneShot([osc], gain, now + 0.25)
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
      gain.connect(this.inputBus)
      noise.start(now)
      noise.stop(now + 0.12)
      this.trackOneShot([noise], gain, now + 0.12)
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
      gain.connect(this.inputBus)
      noise.start(now)
      noise.stop(now + 0.05)
      this.trackOneShot([noise], gain, now + 0.05)
    } else if (type === 'bass') {
      const scale = [55, 55, 65.41, 73.42, 82.41, 55, 98.0, 82.41]
      const f = scale[stepIndex % scale.length]
      this.playSynthNote(f, params, 0.18, now)
    }
  }
}

export const SoundEngine = new SoundEngineClass()
