import React, { useEffect, useRef } from 'react'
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

  // Real-time Oscilloscope driven by Web Audio Analyser OR live synthesized parameter curve
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let raf = 0
    let phase = 0
    const timeData = new Uint8Array(128)

    const getAccentHex = () => {
      if (accent === 'cyan') return '#00F0FF'
      if (accent === 'volt') return '#B8FF00'
      return '#FF6B2B'
    }

    const draw = () => {
      const w = canvas.width
      const h = canvas.height
      const mid = h / 2
      const color = getAccentHex()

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

      // Center zero line
      ctx.strokeStyle = 'rgba(255,255,255,0.1)'
      ctx.beginPath()
      ctx.moveTo(0, mid)
      ctx.lineTo(w, mid)
      ctx.stroke()

      const analyser = SoundEngine.getAnalyser()
      let hasLiveSignal = false
      if (analyser) {
        analyser.getByteTimeDomainData(timeData)
        for (let i = 0; i < timeData.length; i++) {
          if (Math.abs(timeData[i] - 128) > 2) {
            hasLiveSignal = true
            break
          }
        }
      }

      ctx.save()
      ctx.strokeStyle = params.overdrive ? '#ff3b47' : color
      ctx.lineWidth = 2.2
      ctx.shadowColor = params.overdrive ? 'rgba(255,59,71,0.75)' : color
      ctx.shadowBlur = 10
      ctx.beginPath()

      const freq = 1.6 + (params.cutoff / 100) * 4.5
      const detuneSpread = (params.detune / 100) * 0.65
      const driveMult = 1 + (params.drive / 100) * 2.2 + (params.overdrive ? 1.8 : 0)
      const amp = (h * 0.34) * (0.45 + (params.oscA + params.oscB) / 280)

      for (let x = 0; x < w; x++) {
        const t = x / w
        let y = 0
        if (hasLiveSignal) {
          const idx = Math.floor(t * (timeData.length - 1))
          const norm = (timeData[idx] - 128) / 128
          y = mid + norm * (h * 0.44)
        } else {
          const w1 = Math.sin((t * freq * Math.PI * 2) + phase)
          const w2 = Math.sin((t * (freq * (1 + detuneSpread * 0.14)) * Math.PI * 2) - phase * 0.6)
          const res = Math.sin((t * freq * 3 * Math.PI * 2) + phase * 1.4) * (params.resonance / 100) * 0.28
          const raw = (w1 * 0.62 + w2 * 0.38 + res) * driveMult
          const shaped = Math.tanh(raw)
          y = mid + shaped * amp
        }
        if (x === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      ctx.stroke()
      ctx.restore()

      phase += playing ? 0.09 + (bpm / 180) * 0.05 : 0.032
      raf = requestAnimationFrame(draw)
    }

    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [params, bpm, playing, accent])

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

        {/* Dynamic specular sheen opposite the tilt angle */}
        <motion.div
          aria-hidden="true"
          style={{ background: sheenBg }}
          className="pointer-events-none absolute inset-0 z-10 rounded-xl"
        />

        <ModuleHeader
          code="MOD-01"
          title="OSCILLOSCOPE // TELEMETRY"
          active={playing || params.overdrive}
          right={
            <span className="font-mono text-[10px] tracking-[0.14em] text-[#7c8494]">
              {params.overdrive ? 'OVERDRIVE' : 'NOMINAL'}
            </span>
          }
        />

        {/* CRT Frosted Glass Screen */}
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
          className="hw-screen relative overflow-hidden rounded-lg border border-white/[0.06] p-2 transition-transform active:scale-[0.995]"
        >
          <div className="mb-1.5 flex items-center justify-between px-2 font-mono text-[9px] tracking-[0.16em] text-[#6d7584] uppercase">
            <span>CH-A: SAW/SQ</span>
            <span className="text-[var(--accent)] tabular-nums">
              {Math.round(140 + Math.pow(params.cutoff / 100, 2.2) * 8200)} HZ
            </span>
            <span>48KHZ / 24B</span>
          </div>

          <canvas
            ref={canvasRef}
            width={520}
            height={176}
            className="h-[156px] w-full rounded sm:h-[176px]"
          />

          <div className="mt-1.5 flex items-center justify-between px-2 font-mono text-[9px] tracking-[0.14em] text-[#5e6573] uppercase">
            <span>STEP {(activeStep + 1).toString().padStart(2, '0')}/16</span>
            <span className="text-white/45">TAP SCREEN TO AUDITION</span>
            <span>Q: {(0.8 + (params.resonance / 100) * 14).toFixed(1)}</span>
          </div>
        </div>

        {/* Bottom mini OLED readouts + hardware vents */}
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
            <div className="engraved-label text-[8px] text-[#6d7584]">CPU LOAD</div>
            <div className="font-mono text-sm font-semibold tabular-nums text-[#eef0f4]">
              {(12.4 + (playing ? 8.2 : 0) + params.reverb * 0.09).toFixed(1)}
              <span className="text-[9px] text-[var(--accent)]">%</span>
            </div>
          </div>
        </div>

        {/* Machined ventilation louver strip */}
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
