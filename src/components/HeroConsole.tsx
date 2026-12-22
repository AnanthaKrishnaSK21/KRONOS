import React, { useEffect, useRef, useState } from 'react'
import { motion, useMotionTemplate, useMotionValue, useSpring } from 'motion/react'
import { SoundEngine, type SynthParams } from '../utils/SoundEngine'
import { CornerScrews, ModuleHeader } from './HardwareChrome'

interface HeroConsoleProps {
  params: SynthParams
  bpm: number
  playing: boolean
  activeStep: number
  accent: string
  onTriggerChord: () => void
}

type DisplayMode = 'scope' | 'fft'

export function HeroConsole({
  params,
  bpm,
  playing,
  activeStep,
  accent,
  onTriggerChord,
}: HeroConsoleProps) {
  const cardRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [displayMode, setDisplayMode] = useState<DisplayMode>('scope')
  const [vuLevel, setVuLevel] = useState(0)
  const [vuPeak, setVuPeak] = useState(0)
  const [activeVoices, setActiveVoices] = useState(0)
  const [sampleRate, setSampleRate] = useState<number | null>(null)
  const vuRef = useRef({ level: 0, peak: 0, holdFrames: 0 })

  const rxRaw = useMotionValue(0)
  const ryRaw = useMotionValue(0)
  const sxRaw = useMotionValue(50)
  const syRaw = useMotionValue(50)

  const rotateX = useSpring(rxRaw, { stiffness: 260, damping: 24, mass: 0.9 })
  const rotateY = useSpring(ryRaw, { stiffness: 260, damping: 24, mass: 0.9 })
  const sheenX = useSpring(sxRaw, { stiffness: 200, damping: 26 })
  const sheenY = useSpring(syRaw, { stiffness: 200, damping: 26 })

  const sheenBg = useMotionTemplate`radial-gradient(420px circle at ${sheenX}% ${sheenY}%, rgba(255,255,255,0.095), transparent 62%)`

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' || !cardRef.current) return
    const rect = cardRef.current.getBoundingClientRect()
    const px = (e.clientX - rect.left) / rect.width
    const py = (e.clientY - rect.top) / rect.height
    ryRaw.set((px - 0.5) * 14)
    rxRaw.set((0.5 - py) * 12)
    sxRaw.set(100 - px * 100)
    syRaw.set(100 - py * 100)
  }

  const handlePointerLeave = () => {
    rxRaw.set(0)
    ryRaw.set(0)
    sxRaw.set(50)
    syRaw.set(20)
  }

  // Real-time Oscilloscope / Logarithmic FFT Spectrum + VU Ballistics
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let raf = 0
    let phase = 0
    let meterTick = 0
    let timeData = new Uint8Array(1024)
    let freqData = new Uint8Array(1024)
    let rmsBuf = new Float32Array(new ArrayBuffer(1024 * 4))

    const getAccentHex = () => {
      if (accent === 'cyan') return '#00F0FF'
      if (accent === 'volt') return '#B8FF00'
      return '#FF6B2B'
    }

    const draw = () => {
      const w = canvas.width
      const h = canvas.height
      const mid = h / 2
      const color = params.overdrive ? '#ff3b47' : getAccentHex()

      ctx.clearRect(0, 0, w, h)

      // Subtle CRT grid
      ctx.strokeStyle = 'rgba(255,255,255,0.045)'
      ctx.lineWidth = 1
      ctx.beginPath()
      for (let gx = 0; gx <= w; gx += w / 8) {
        ctx.moveTo(gx, 0)
        ctx.lineTo(gx, h)
      }
      for (let gy = 0; gy <= h; gy += h / 4) {
        ctx.moveTo(0, gy)
        ctx.lineTo(w, gy)
      }
      ctx.stroke()

      const analyser = SoundEngine.getAnalyser()
      let hasLiveSignal = false
      let rawRms = 0

      if (analyser) {
        if (freqData.length !== analyser.frequencyBinCount) {
          freqData = new Uint8Array(analyser.frequencyBinCount)
        }
        if (timeData.length !== analyser.fftSize) {
          timeData = new Uint8Array(analyser.fftSize)
          rmsBuf = new Float32Array(new ArrayBuffer(analyser.fftSize * 4))
        }
        rawRms = SoundEngine.getMeterLevel(rmsBuf)
        analyser.getByteTimeDomainData(timeData)
        analyser.getByteFrequencyData(freqData)
        for (let i = 0; i < timeData.length; i++) {
          if (Math.abs(timeData[i] - 128) > 2) {
            hasLiveSignal = true
            break
          }
        }
      }

      // Smooth VU meter ballistics (fast attack, graceful decay, lingering peak)
      const st = vuRef.current
      const target = hasLiveSignal ? rawRms : playing ? 0.14 : 0.03
      if (target > st.level) st.level = st.level * 0.35 + target * 0.65
      else st.level = Math.max(0, st.level * 0.89)

      if (st.level >= st.peak) {
        st.peak = st.level
        st.holdFrames = 38
      } else if (st.holdFrames > 0) {
        st.holdFrames -= 1
      } else {
        st.peak = Math.max(st.level, st.peak - 0.015)
      }

      meterTick += 1
      if (meterTick % 3 === 0) {
        setVuLevel(st.level)
        setVuPeak(st.peak)
        setActiveVoices(SoundEngine.getActiveVoiceCount())
        const sr = SoundEngine.getSampleRate()
        if (sr !== null) setSampleRate(sr)
      }

      if (displayMode === 'scope') {
        // Center zero line
        ctx.strokeStyle = 'rgba(255,255,255,0.1)'
        ctx.beginPath()
        ctx.moveTo(0, mid)
        ctx.lineTo(w, mid)
        ctx.stroke()

        ctx.save()
        ctx.strokeStyle = color
        ctx.lineWidth = 2.2
        ctx.shadowColor = color
        ctx.shadowBlur = 10
        ctx.beginPath()

        const freq = 1.6 + (params.cutoff / 100) * 4.5
        const detuneSpread = (params.detune / 100) * 0.65
        const driveMult = 1 + (params.drive / 100) * 2.2 + (params.overdrive ? 1.8 : 0)
        const amp = h * 0.34 * (0.45 + (params.oscA + params.oscB) / 280)

        for (let x = 0; x < w; x++) {
          const t = x / w
          let y = 0
          if (hasLiveSignal) {
            const idx = Math.floor(t * (timeData.length - 1))
            const norm = (timeData[idx] - 128) / 128
            y = mid + norm * (h * 0.44)
          } else {
            const w1 = Math.sin(t * freq * Math.PI * 2 + phase)
            const w2 = Math.sin(t * (freq * (1 + detuneSpread * 0.14)) * Math.PI * 2 - phase * 0.6)
            const res = Math.sin(t * freq * 3 * Math.PI * 2 + phase * 1.4) * (params.resonance / 100) * 0.28
            const raw = (w1 * 0.62 + w2 * 0.38 + res) * driveMult
            y = mid + Math.tanh(raw) * amp
          }
          if (x === 0) ctx.moveTo(x, y)
          else ctx.lineTo(x, y)
        }
        ctx.stroke()
        ctx.restore()
      } else {
        // Logarithmic FFT Spectrum Analyzer + Cutoff Curve Overlay
        const bars = 32
        const gap = 4
        const barW = (w - gap * (bars - 1)) / bars
        const cutoffNorm = params.cutoff / 100

        for (let i = 0; i < bars; i++) {
          const t0 = i / bars
          const t1 = (i + 1) / bars
          // Logarithmic band mapping across analyser.frequencyBinCount (1024 bins at fftSize=2048)
          const minBin = 1
          const maxBin = Math.max(minBin + 1, Math.floor(freqData.length * 0.78))
          const lo = Math.min(freqData.length - 1, Math.floor(minBin * Math.pow(maxBin / minBin, t0)))
          const hi = Math.min(
            freqData.length - 1,
            Math.max(lo + 1, Math.floor(minBin * Math.pow(maxBin / minBin, t1))),
          )
          let mag = 0
          if (hasLiveSignal) {
            let sum = 0
            const count = hi - lo + 1
            for (let b = lo; b <= hi; b++) sum += freqData[b]
            mag = sum / count / 255
          } else {
            // Synthesized preview spectrum reflecting filter cutoff & resonance
            const slope = t0 <= cutoffNorm ? 0.65 - t0 * 0.25 : Math.max(0.04, 0.55 * Math.exp(-(t0 - cutoffNorm) * 7))
            const peakBump = Math.exp(-Math.pow((t0 - cutoffNorm) * 10, 2)) * (params.resonance / 100) * 0.45
            const flutter = 0.06 * Math.sin(phase * 1.8 + i * 0.55)
            mag = Math.max(0.04, Math.min(1, slope + peakBump + flutter))
          }

          const bh = mag * (h - 14)
          const x = i * (barW + gap)
          ctx.fillStyle = color
          ctx.globalAlpha = 0.22 + mag * 0.75
          ctx.fillRect(x, h - bh, barW, bh)
          ctx.globalAlpha = 1
          // Crisp cap LED
          ctx.fillStyle = '#eef0f4'
          ctx.fillRect(x, h - bh - 2, barW, 2)
        }

        // Filter cutoff marker line
        const cutX = cutoffNorm * w
        ctx.strokeStyle = 'rgba(255,255,255,0.45)'
        ctx.setLineDash([4, 4])
        ctx.beginPath()
        ctx.moveTo(cutX, 0)
        ctx.lineTo(cutX, h)
        ctx.stroke()
        ctx.setLineDash([])
      }

      phase += playing ? 0.09 + (bpm / 180) * 0.05 : 0.032
      raf = requestAnimationFrame(draw)
    }

    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [params, bpm, playing, accent, displayMode])

  const vuSegments = 14

  return (
    <div style={{ perspective: 1100 }} className="w-full">
      <motion.div
        ref={cardRef}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        style={{ rotateX, rotateY, transformStyle: 'preserve-3d' }}
        className="hw-plate relative overflow-hidden rounded-xl p-5 sm:p-6"
      >
        <CornerScrews />

        <motion.div
          aria-hidden="true"
          style={{ background: sheenBg }}
          className="pointer-events-none absolute inset-0 z-10 rounded-xl"
        />

        <ModuleHeader
          code="MOD-01"
          title="SCOPE / FFT // TELEMETRY"
          active={playing || params.overdrive}
          right={
            <div className="hw-well flex items-center rounded p-0.5">
              {(['scope', 'fft'] as DisplayMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    SoundEngine.playClick(mode === 'fft' ? 1.2 : 0.95, 0.07)
                    setDisplayMode(mode)
                  }}
                  className={`rounded-[3px] px-2 py-0.5 font-mono text-[9px] font-semibold tracking-[0.14em] uppercase transition-colors ${
                    displayMode === mode
                      ? 'bg-[var(--accent)] text-[#08090c]'
                      : 'text-[#7c8494] hover:text-white'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          }
        />

        {/* CRT Screen + Vertical Ballistic VU Meter */}
        <div className="flex gap-3">
          <div
            role="button"
            tabIndex={0}
            data-cursor="PING"
            onClick={onTriggerChord}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                onTriggerChord()
              }
            }}
            className="hw-screen relative min-w-0 flex-1 overflow-hidden rounded-lg border border-white/[0.06] p-2 transition-transform active:scale-[0.995]"
          >
            <div className="mb-1.5 flex items-center justify-between px-2 font-mono text-[9px] tracking-[0.16em] text-[#6d7584] uppercase">
              <span>{displayMode === 'scope' ? 'CH-A: SAW/SQ' : 'LOG FFT 512'}</span>
              <span className="text-[var(--accent)] tabular-nums">
                {Math.round(140 + Math.pow(params.cutoff / 100, 2.2) * 8200)} HZ
              </span>
              <span>{sampleRate ? `${(sampleRate / 1000).toFixed(1)}KHZ` : 'IDLE'}</span>
            </div>

            <canvas
              ref={canvasRef}
              width={480}
              height={176}
              className="h-[156px] w-full rounded sm:h-[176px]"
            />

            <div className="mt-1.5 flex items-center justify-between px-2 font-mono text-[9px] tracking-[0.14em] text-[#5e6573] uppercase">
              <span>STEP {(activeStep + 1).toString().padStart(2, '0')}/16</span>
              <span className="text-white/45">TAP TO AUDITION</span>
              <span>Q: {(0.8 + (params.resonance / 100) * 14).toFixed(1)}</span>
            </div>
          </div>

          {/* Real-time Vertical LED VU Peak Meter */}
          <div className="hw-well flex w-7 shrink-0 flex-col items-center justify-between rounded-lg p-1.5">
            <span className="font-mono text-[7px] tracking-[0.1em] text-[#6d7584]">VU</span>
            <div className="flex flex-1 flex-col-reverse justify-between gap-[3px] py-1.5">
              {Array.from({ length: vuSegments }).map((_, idx) => {
                const threshold = (idx + 1) / vuSegments
                const lit = vuLevel >= threshold - 0.04
                const isPeak = Math.round(vuPeak * vuSegments) === idx + 1 && vuPeak > 0.08
                const colorClass =
                  idx >= 12
                    ? 'bg-[#ff3b47] shadow-[0_0_6px_rgba(255,59,71,0.8)]'
                    : idx >= 9
                      ? 'bg-[#ffb020] shadow-[0_0_5px_rgba(255,176,32,0.7)]'
                      : 'bg-[var(--accent)] shadow-[0_0_5px_var(--accent-glow)]'
                return (
                  <span
                    key={idx}
                    className={`h-[6px] w-3.5 rounded-[1px] transition-colors duration-75 ${
                      lit || isPeak ? colorClass : 'bg-[#171a20]'
                    }`}
                  />
                )
              })}
            </div>
            <span className="font-mono text-[7px] text-[#6d7584]">
              {vuLevel > 0.85 ? 'PK' : 'dB'}
            </span>
          </div>
        </div>

        {/* Bottom mini OLED readouts */}
        <div className="mt-4 grid grid-cols-3 gap-2.5">
          <div className="hw-well rounded-md px-3 py-2">
            <div className="engraved-label text-[8px] text-[#6d7584]">TEMPO</div>
            <div className="font-mono text-sm font-semibold tabular-nums text-[#eef0f4]">
              {bpm} <span className="text-[9px] text-[var(--accent)]">BPM</span>
            </div>
          </div>
          <div className="hw-well rounded-md px-3 py-2">
            <div className="engraved-label text-[8px] text-[#6d7584]">DRIVE</div>
            <div className="font-mono text-sm font-semibold tabular-nums text-[#eef0f4]">
              {params.drive + (params.overdrive ? 40 : 0)}
              <span className="text-[9px] text-[var(--accent)]">%</span>
            </div>
          </div>
          <div className="hw-well rounded-md px-3 py-2">
            <div className="engraved-label text-[8px] text-[#6d7584]">VOICES</div>
            <div className="font-mono text-sm font-semibold tabular-nums text-[#eef0f4]">
              {activeVoices.toString().padStart(2, '0')}
              <span className="ml-1 text-[9px] text-[var(--accent)]">ACT</span>
            </div>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between gap-4">
          <div className="hw-vents h-2.5 flex-1 rounded-sm" />
          <span className="font-mono text-[9px] tracking-[0.18em] text-[#555c69] uppercase">
            SN: KR09-8841-A
          </span>
        </div>
      </motion.div>
    </div>
  )
}
