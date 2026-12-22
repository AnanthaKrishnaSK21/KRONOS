import { useCallback, useEffect, useRef, useState } from 'react'
import { motion } from 'motion/react'
import Lenis from 'lenis'
import { Volume2, VolumeX, Layers, Sparkles, RotateCcw, Keyboard, Undo2, Download } from 'lucide-react'
import { SoundEngine, type SynthParams } from './utils/SoundEngine'
import { StepSequencerScheduler } from './utils/LookaheadScheduler'
import { CornerScrews, ModuleHeader } from './components/HardwareChrome'
import { SPRING_HEAVY, SPRING_MICRO } from './utils/springs'
import { CustomCursor } from './components/CustomCursor'
import { HeroConsole } from './components/HeroConsole'
import { RotaryKnob } from './components/RotaryKnob'
import { ChannelFader } from './components/ChannelFader'
import { ToggleSwitch } from './components/ToggleSwitch'
import { SynthKeyboard } from './components/SynthKeyboard'
import { StepSequencer, type SequencerGrid, type TrackKey } from './components/StepSequencer'
import { DspModuleDock, type DspModule } from './components/DspModuleDock'
import { PresetDeck, type PatchPreset } from './components/PresetDeck'
import { OverdriveButton } from './components/OverdriveButton'
import { ShortcutHUD } from './components/ShortcutHUD'

type AccentKey = 'amber' | 'cyan' | 'volt'

const INITIAL_PARAMS: SynthParams = {
  cutoff: 62,
  resonance: 34,
  detune: 28,
  drive: 24,
  oscA: 78,
  oscB: 54,
  sub: 66,
  noise: 14,
  reverb: 42,
  overdrive: false,
  analogDrift: true,
}

const PRESETS: PatchPreset[] = [
  {
    id: 'berlin-dub',
    slot: 'BANK A-01',
    name: 'Berlin Dub',
    tag: 'WARM SUB // LOW PASS',
    bpm: 118,
    params: { cutoff: 42, resonance: 52, detune: 18, drive: 30, oscA: 70, oscB: 40, sub: 85, noise: 10, reverb: 68 },
  },
  {
    id: 'sub-harmonic',
    slot: 'BANK A-02',
    name: 'Sub Harmonic',
    tag: 'HEAVY SINE // TIGHT',
    bpm: 126,
    params: { cutoff: 58, resonance: 28, detune: 22, drive: 44, oscA: 60, oscB: 32, sub: 96, noise: 6, reverb: 24 },
  },
  {
    id: 'glass-arp',
    slot: 'BANK A-03',
    name: 'Glass Arp',
    tag: 'BRIGHT SAW // DETUNE',
    bpm: 132,
    params: { cutoff: 88, resonance: 46, detune: 64, drive: 18, oscA: 82, oscB: 74, sub: 28, noise: 18, reverb: 72 },
  },
  {
    id: 'acid-303',
    slot: 'BANK A-04',
    name: 'Acid 303',
    tag: 'HIGH Q // RESONANT',
    bpm: 138,
    params: { cutoff: 54, resonance: 92, detune: 12, drive: 68, oscA: 90, oscB: 20, sub: 48, noise: 8, reverb: 28 },
  },
  {
    id: 'tape-drone',
    slot: 'BANK A-05',
    name: 'Tape Drone',
    tag: 'DRIFT // SATURATED',
    bpm: 92,
    params: { cutoff: 34, resonance: 40, detune: 78, drive: 52, oscA: 68, oscB: 72, sub: 60, noise: 38, reverb: 86 },
  },
  {
    id: 'modular-kick',
    slot: 'BANK A-06',
    name: 'Modular Kick',
    tag: 'PUNCH // DRY',
    bpm: 142,
    params: { cutoff: 66, resonance: 22, detune: 8, drive: 74, oscA: 48, oscB: 30, sub: 98, noise: 24, reverb: 12 },
  },
]

const INITIAL_MODULES: DspModule[] = [
  { id: 'bitcrush', code: 'FX-01', name: 'BITCRUSH', param: '12-BIT / 16KHZ', enabled: false },
  { id: 'chorus', code: 'FX-02', name: 'CHORUS', param: 'STEREO 0.45HZ', enabled: true },
  { id: 'delay', code: 'FX-03', name: 'TAPE DELAY', param: '280MS // 34% FB', enabled: true },
  { id: 'filter', code: 'FX-04', name: 'LP FILTER', param: 'LADDER LPF', enabled: true },
]

const INITIAL_GRID: SequencerGrid = {
  kick: [true, false, false, false, true, false, false, false, true, false, false, false, true, false, true, false],
  snare: [false, false, false, false, true, false, false, false, false, false, false, false, true, false, false, false],
  hat: [true, false, true, false, true, false, true, true, true, false, true, false, true, false, true, false],
  bass: [true, false, false, true, false, false, true, false, true, false, false, true, false, true, false, false],
}

export function App() {
  const [accent, setAccent] = useState<AccentKey>('amber')
  const [muted, setMuted] = useState(false)
  const [blueprint, setBlueprint] = useState(false)
  const [analogDrift, setAnalogDrift] = useState(true)
  const [compactMode, setCompactMode] = useState(false)
  const [showShortcuts, setShowShortcuts] = useState(false)

  const [params, setParams] = useState<SynthParams>(INITIAL_PARAMS)
  const [history, setHistory] = useState<SynthParams[]>([])
  const [pitchBend, setPitchBend] = useState(50)
  const [bpm, setBpm] = useState(118)
  const [playing, setPlaying] = useState(false)
  const [activeStep, setActiveStep] = useState(0)
  const [grid, setGrid] = useState<SequencerGrid>(INITIAL_GRID)
  const [modules, setModules] = useState<DspModule[]>(INITIAL_MODULES)
  const [activePreset, setActivePreset] = useState<string>(PRESETS[0].id)
  const [statusLog, setStatusLog] = useState('UNIT-09 ONLINE // READY')

  const paramsRef = useRef(params)
  const gridRef = useRef(grid)
  const bpmRef = useRef(bpm)
  const historyRef = useRef(history)
  const mutedRef = useRef(muted)
  const schedulerRef = useRef<StepSequencerScheduler | null>(null)
  useEffect(() => {
    paramsRef.current = params
    SoundEngine.syncParams(params)
  }, [params])
  useEffect(() => {
    SoundEngine.setPitchBend(pitchBend)
  }, [pitchBend])
  useEffect(() => {
    gridRef.current = grid
  }, [grid])
  useEffect(() => {
    bpmRef.current = bpm
  }, [bpm])
  useEffect(() => {
    historyRef.current = history
  }, [history])
  useEffect(() => {
    mutedRef.current = muted
  }, [muted])

  // Sync live DSP signal chain whenever modules are reordered or bypassed
  useEffect(() => {
    SoundEngine.setDspChain(modules.map((m) => ({ id: m.id, enabled: m.enabled })))
  }, [modules])

  useEffect(() => {
    document.documentElement.setAttribute('data-accent', accent)
  }, [accent])

  useEffect(() => {
    document.documentElement.classList.toggle('blueprint-mode', blueprint)
  }, [blueprint])

  // Lenis smooth momentum scrolling
  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced) return
    const lenis = new Lenis({ duration: 1.05, smoothWheel: true })
    let raf = 0
    const onRaf = (time: number) => {
      lenis.raf(time)
      raf = requestAnimationFrame(onRaf)
    }
    raf = requestAnimationFrame(onRaf)
    return () => {
      cancelAnimationFrame(raf)
      lenis.destroy()
    }
  }, [])

  // Lookahead sequencer clock synced to AudioContext.currentTime
  useEffect(() => {
    if (!playing) {
      schedulerRef.current?.stop()
      schedulerRef.current = null
      return
    }

    const scheduler = new StepSequencerScheduler({
      getTime: () => SoundEngine.getAudioTime(),
      getBpm: () => bpmRef.current,
      onScheduleStep: (step, time) => {
        const g = gridRef.current
        const p = paramsRef.current
        if (g.kick[step]) SoundEngine.playDrum('kick', p, step, time)
        if (g.snare[step]) SoundEngine.playDrum('snare', p, step, time)
        if (g.hat[step]) SoundEngine.playDrum('hat', p, step, time)
        if (g.bass[step]) SoundEngine.playDrum('bass', p, step, time)
      },
      onCancel: () => {
        SoundEngine.cancelScheduledDrums()
      },
    })
    schedulerRef.current = scheduler
    scheduler.start()

    let raf = 0
    const syncPlayhead = () => {
      const nextStep = scheduler.consumeVisualStep(SoundEngine.getAudioTime())
      if (nextStep !== null) {
        setActiveStep(nextStep)
      }
      raf = requestAnimationFrame(syncPlayhead)
    }
    raf = requestAnimationFrame(syncPlayhead)

    return () => {
      cancelAnimationFrame(raf)
      scheduler.stop()
      schedulerRef.current = null
    }
  }, [playing])

  const pushHistory = useCallback((snapshot: SynthParams) => {
    setHistory((prev) => [...prev.slice(-11), snapshot])
  }, [])

  const updateParam = useCallback(<K extends keyof SynthParams>(key: K, value: SynthParams[K]) => {
    setParams((prev) => ({ ...prev, [key]: value }))
  }, [])

  const triggerChord = useCallback(() => {
    const chord = [110, 164.81, 220, 261.63]
    chord.forEach((f, idx) => {
      window.setTimeout(() => {
        SoundEngine.playSynthNote(f, paramsRef.current, 0.36)
      }, idx * 24)
    })
    setStatusLog('CHORD AUDITION // A MIN 7')
  }, [])

  const randomizePatch = useCallback(() => {
    SoundEngine.playClick(1.25, 0.1)
    setParams((prev) => {
      pushHistory(prev)
      return {
        ...prev,
        cutoff: 20 + Math.floor(Math.random() * 75),
        resonance: 10 + Math.floor(Math.random() * 82),
        detune: 5 + Math.floor(Math.random() * 70),
        drive: 10 + Math.floor(Math.random() * 70),
        oscA: 40 + Math.floor(Math.random() * 58),
        oscB: 15 + Math.floor(Math.random() * 75),
        sub: 25 + Math.floor(Math.random() * 72),
        noise: Math.floor(Math.random() * 40),
        reverb: 15 + Math.floor(Math.random() * 75),
      }
    })
    setStatusLog('PATCH MUTATED // NEW SEED')
  }, [pushHistory])

  const undoPatch = useCallback(() => {
    const prev = historyRef.current
    if (prev.length === 0) return
    const last = prev[prev.length - 1]
    setHistory(prev.slice(0, -1))
    setParams(last)
    SoundEngine.playClick(0.88, 0.08)
    setStatusLog('UNDO // PREVIOUS PATCH RESTORED')
  }, [])

  const exportPatch = useCallback(() => {
    const payload = JSON.stringify(
      {
        unit: 'KRONOS-09',
        version: '4.2',
        bpm,
        accent,
        params: paramsRef.current,
        dspChain: modules.map((m) => ({ id: m.id, enabled: m.enabled })),
      },
      null,
      2,
    )
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(payload).catch(() => {})
    }
    SoundEngine.playClick(1.3, 0.09)
    setStatusLog('PATCH JSON COPIED TO CLIPBOARD')
  }, [accent, bpm, modules])

  const resetPatch = useCallback(() => {
    SoundEngine.playToggle(false)
    setParams((prev) => {
      pushHistory(prev)
      return INITIAL_PARAMS
    })
    setBpm(118)
    setActivePreset(PRESETS[0].id)
    setStatusLog('INIT PATCH RESTORED')
  }, [pushHistory])

  const toggleMute = useCallback(() => {
    const next = !mutedRef.current
    mutedRef.current = next
    setMuted(next)
    SoundEngine.setMuted(next)
    if (!next) SoundEngine.playToggle(true)
    setStatusLog(next ? 'AUDIO OUTPUT MUTED' : 'AUDIO ENGINE ARMED')
  }, [])

  // Global console shortcuts (Space, C, M, X, R, ?)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const tag = (document.activeElement?.tagName || '').toLowerCase()
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return

      if (e.key === ' ') {
        e.preventDefault()
        setPlaying((prev) => {
          const next = !prev
          SoundEngine.playToggle(next)
          if (next) setActiveStep(0)
          setStatusLog(next ? `SEQUENCER RUNNING // ${bpm} BPM` : 'SEQUENCER HALTED')
          return next
        })
      } else if (e.key === '?') {
        e.preventDefault()
        SoundEngine.playClick(1.15, 0.07)
        setShowShortcuts((v) => !v)
      } else if (e.key.toLowerCase() === 'c') {
        triggerChord()
      } else if (e.key.toLowerCase() === 'm') {
        toggleMute()
      } else if (e.key.toLowerCase() === 'x' && !e.shiftKey) {
        setBlueprint((v) => {
          SoundEngine.playToggle(!v)
          setStatusLog(!v ? 'X-RAY BLUEPRINT ACTIVE' : 'STANDARD CHASSIS VIEW')
          return !v
        })
      } else if (e.key.toLowerCase() === 'r') {
        randomizePatch()
      } else if (e.key === 'Escape') {
        setShowShortcuts(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [bpm, randomizePatch, toggleMute, triggerChord])

  const handleToggleStep = (track: TrackKey, step: number) => {
    setGrid((prev) => {
      const nextVal = !prev[track][step]
      const updated = { ...prev, [track]: prev[track].map((v, i) => (i === step ? nextVal : v)) }
      if (nextVal) SoundEngine.playDrum(track, paramsRef.current, step)
      else SoundEngine.playClick(0.75, 0.06)
      return updated
    })
  }

  const randomizeGrid = () => {
    SoundEngine.playClick(1.2, 0.09)
    setGrid({
      kick: Array.from({ length: 16 }, (_, i) => i % 4 === 0 || Math.random() < 0.14),
      snare: Array.from({ length: 16 }, (_, i) => i === 4 || i === 12 || Math.random() < 0.08),
      hat: Array.from({ length: 16 }, () => Math.random() < 0.45),
      bass: Array.from({ length: 16 }, () => Math.random() < 0.28),
    })
    setStatusLog('PATTERN MUTATED // 16-STEP')
  }

  const clearGrid = () => {
    SoundEngine.playClick(0.7, 0.09)
    setGrid({
      kick: Array(16).fill(false),
      snare: Array(16).fill(false),
      hat: Array(16).fill(false),
      bass: Array(16).fill(false),
    })
    setStatusLog('SEQUENCER BUFFER CLEARED')
  }

  const handleSelectPreset = (preset: PatchPreset) => {
    setActivePreset(preset.id)
    setBpm(preset.bpm)
    setParams((prev) => {
      pushHistory(prev)
      return { ...prev, ...preset.params }
    })
    SoundEngine.playSynthNote(110, { ...paramsRef.current, ...preset.params }, 0.34)
    setStatusLog(`LOADED ${preset.slot} // ${preset.name.toUpperCase()}`)
  }

  const ACCENTS: { key: AccentKey; hex: string; label: string }[] = [
    { key: 'amber', hex: '#FF6B2B', label: 'AMB' },
    { key: 'cyan', hex: '#00F0FF', label: 'CYN' },
    { key: 'volt', hex: '#B8FF00', label: 'VLT' },
  ]

  return (
    <div className="chassis-grain relative min-h-screen w-full overflow-x-hidden pb-16">
      <div className="noise-overlay" aria-hidden="true" />
      <div className="blueprint-grid" aria-hidden="true" />
      <CustomCursor />
      <ShortcutHUD open={showShortcuts} onClose={() => setShowShortcuts(false)} />

      {/* Subtle 19-inch studio mounting rack rails on wide desktops */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-y-0 left-3 z-10 hidden flex-col justify-between py-24 font-mono text-[8px] tracking-[0.18em] text-white/[0.14] xl:flex">
        {['1U', '2U', '3U', '4U', '5U', '6U'].map((u) => (
          <div key={u} className="flex flex-col items-center gap-1.5">
            <span className="h-2 w-2 rounded-full border border-white/10 bg-black/70" />
            <span>{u}</span>
          </div>
        ))}
      </div>
      <div aria-hidden="true" className="pointer-events-none fixed inset-y-0 right-3 z-10 hidden flex-col justify-between py-24 font-mono text-[8px] tracking-[0.18em] text-white/[0.14] xl:flex">
        {['1U', '2U', '3U', '4U', '5U', '6U'].map((u) => (
          <div key={u} className="flex flex-col items-center gap-1.5">
            <span className="h-2 w-2 rounded-full border border-white/10 bg-black/70" />
            <span>{u}</span>
          </div>
        ))}
      </div>

      {/* Top Hardware Bezel Navigation */}
      <header className="sticky top-0 z-40 border-b border-white/[0.06] bg-[#0b0c0e]/88 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1380px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="led-dot active animate-led-breathe" />
            <span className="font-display text-sm font-bold tracking-[0.06em] text-[#eef0f4]">
              KRONOS-09
            </span>
            <span className="hidden rounded border border-white/[0.08] bg-white/[0.02] px-1.5 py-0.5 font-mono text-[9px] tracking-[0.16em] text-[#7c8494] sm:inline">
              UNIT-09 // REV 4.2
            </span>
          </div>

          <div className="hw-well hidden items-center gap-2 rounded px-3 py-1 font-mono text-[10px] tracking-[0.14em] text-[#8d95a3] lg:flex">
            <span className="text-[var(--accent)]">●</span>
            <span>{statusLog}</span>
          </div>

          <div className="flex items-center gap-2">
            {/* Accent Phosphor Segmented Switch */}
            <div className="hw-well flex items-center rounded-md p-0.5">
              {ACCENTS.map((a) => {
                const active = accent === a.key
                return (
                  <button
                    key={a.key}
                    type="button"
                    aria-label={`Set phosphor accent to ${a.key}`}
                    onClick={() => {
                      setAccent(a.key)
                      SoundEngine.playClick(1.18, 0.08)
                      setStatusLog(`PHOSPHOR // ${a.key.toUpperCase()}`)
                    }}
                    className={`relative px-2 py-1 font-mono text-[9px] font-semibold tracking-[0.14em] transition-colors ${
                      active ? 'text-[#08090c]' : 'text-[#808896] hover:text-white'
                    }`}
                  >
                    {active ? (
                      <motion.span
                        layoutId="accent-pill"
                        transition={SPRING_MICRO}
                        style={{ backgroundColor: a.hex }}
                        className="absolute inset-0 rounded-[4px] shadow-[0_0_10px_rgba(var(--accent-rgb),0.4)]"
                      />
                    ) : null}
                    <span className="relative z-10">{a.label}</span>
                  </button>
                )
              })}
            </div>

            <button
              type="button"
              aria-label="Keyboard shortcuts"
              title="Keyboard shortcuts (?)"
              onClick={() => {
                SoundEngine.playClick(1.1, 0.07)
                setShowShortcuts((v) => !v)
              }}
              className="hw-key flex items-center gap-1 rounded-md px-2 py-1.5 font-mono text-[9px] font-semibold tracking-[0.14em] text-[#cbd0da] uppercase"
            >
              <Keyboard className="h-3.5 w-3.5" />
              <span className="hidden md:inline">?</span>
            </button>

            <button
              type="button"
              onClick={() => {
                SoundEngine.playToggle(!blueprint)
                setBlueprint((v) => !v)
                setStatusLog(!blueprint ? 'X-RAY BLUEPRINT ACTIVE' : 'STANDARD CHASSIS VIEW')
              }}
              className={`${
                blueprint ? 'hw-key-accent' : 'hw-key text-[#cbd0da]'
              } flex items-center gap-1.5 rounded-md px-2.5 py-1.5 font-mono text-[9px] font-semibold tracking-[0.14em] uppercase`}
            >
              <Layers className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">X-RAY</span>
            </button>

            <button
              type="button"
              aria-label={muted ? 'Unmute audio engine' : 'Mute audio engine'}
              onClick={toggleMute}
              className={`hw-key flex items-center gap-1.5 rounded-md px-2.5 py-1.5 font-mono text-[9px] font-semibold tracking-[0.14em] uppercase ${
                muted ? 'text-[#ff5964]' : 'text-[var(--accent)]'
              }`}
            >
              {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{muted ? 'MUTED' : 'SFX ON'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Modular Rack */}
      <main className="mx-auto max-w-[1380px] space-y-5 px-4 pt-6 sm:px-6 sm:pt-8">
        {/* Hero Stage */}
        <section className="grid grid-cols-1 items-center gap-6 lg:grid-cols-12 lg:gap-8">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={SPRING_HEAVY}
            className="space-y-5 lg:col-span-6"
          >
            <div className="inline-flex items-center gap-2 rounded-full border border-white/[0.08] bg-[#121418] px-3 py-1">
              <span className="led-dot active animate-led-breathe" />
              <span className="font-mono text-[10px] tracking-[0.16em] text-[#9aa2b0] uppercase">
                DSP ENGINE LOCKED // 48.0 KHZ
              </span>
            </div>

            <h1 className="font-display text-4xl font-bold leading-[0.94] tracking-[-0.04em] text-[#eef0f4] sm:text-6xl">
              ANALOG MASS.
              <br />
              <span className="text-[var(--accent)]">DIGITAL</span> PRECISION.
            </h1>

            <p className="max-w-lg font-mono text-xs leading-relaxed tracking-[0.02em] text-[#8b93a2] sm:text-[13px]">
              A live modular synthesizer wired straight to the Web Audio graph. Drag the signal
              chain to reroute effects, play keys A–L on your keyboard, or lift the hazard guard
              for harmonic saturation.
            </p>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                data-cursor="PING"
                onClick={triggerChord}
                className="hw-key-accent flex items-center gap-2 rounded-md px-5 py-3 font-mono text-[11px] font-bold tracking-[0.16em] uppercase"
              >
                <Sparkles className="h-3.5 w-3.5" />
                AUDITION CHORD
              </button>

              <button
                type="button"
                data-cursor="RAND"
                onClick={randomizePatch}
                className="hw-key flex items-center gap-2 rounded-md px-4 py-3 font-mono text-[11px] font-semibold tracking-[0.15em] text-[#e6e8ec] uppercase"
              >
                MUTATE PATCH
              </button>

              <button
                type="button"
                data-cursor="UNDO"
                disabled={history.length === 0}
                onClick={undoPatch}
                className="hw-key flex items-center gap-1.5 rounded-md px-3 py-3 font-mono text-[10px] tracking-[0.14em] text-[#a5adb9] uppercase disabled:opacity-35"
              >
                <Undo2 className="h-3.5 w-3.5" />
                UNDO
              </button>

              <button
                type="button"
                data-cursor="SAVE"
                onClick={exportPatch}
                className="hw-key flex items-center gap-1.5 rounded-md px-3 py-3 font-mono text-[10px] tracking-[0.14em] text-[#a5adb9] uppercase"
              >
                <Download className="h-3.5 w-3.5" />
                JSON
              </button>

              <button
                type="button"
                data-cursor="INIT"
                onClick={resetPatch}
                className="hw-key flex items-center gap-1.5 rounded-md px-3 py-3 font-mono text-[10px] tracking-[0.14em] text-[#8f97a6] uppercase"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                INIT
              </button>
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ ...SPRING_HEAVY, delay: 0.08 }}
            className="lg:col-span-6"
          >
            <HeroConsole
              params={params}
              bpm={bpm}
              playing={playing}
              activeStep={activeStep}
              accent={accent}
              onTriggerChord={triggerChord}
            />
          </motion.div>
        </section>

        {/* Bento Hardware Grid: Knobs + Faders + Switches */}
        <motion.section
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={SPRING_HEAVY}
          className="grid grid-cols-1 gap-5 lg:grid-cols-12"
        >
          <div className="hw-plate relative rounded-xl p-5 sm:p-6 lg:col-span-5">
            <CornerScrews />
            <ModuleHeader
              code="MOD-02A"
              title="FILTER & TONE DIALS"
              active={true}
              right={
                <span className="font-mono text-[9px] tracking-[0.14em] text-[#6d7584]">
                  SHIFT: FINE · DBL-CLK: RST
                </span>
              }
            />

            <div className="grid grid-cols-2 place-items-center gap-y-6 pt-2 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4">
              <RotaryKnob
                label="CUTOFF"
                value={params.cutoff}
                defaultValue={INITIAL_PARAMS.cutoff}
                displayValue={`${Math.round(140 + Math.pow(params.cutoff / 100, 2.2) * 8200)}`}
                onChange={(v) => updateParam('cutoff', v)}
              />
              <RotaryKnob
                label="RESONANCE"
                value={params.resonance}
                defaultValue={INITIAL_PARAMS.resonance}
                onChange={(v) => updateParam('resonance', v)}
              />
              <RotaryKnob
                label="DETUNE"
                value={params.detune}
                defaultValue={INITIAL_PARAMS.detune}
                displayValue={`${Math.round((params.detune / 100) * 28)}c`}
                onChange={(v) => updateParam('detune', v)}
              />
              <RotaryKnob
                label="DRIVE"
                value={params.drive}
                defaultValue={INITIAL_PARAMS.drive}
                onChange={(v) => updateParam('drive', v)}
              />
            </div>

            <div className="mt-6 hw-vents h-2.5 w-full rounded-sm" />
          </div>

          <div className="hw-plate relative rounded-xl p-5 sm:p-6 lg:col-span-4">
            <CornerScrews />
            <ModuleHeader
              code="MOD-02B"
              title="MIXER FADERS"
              active={true}
              right={
                <span className="font-mono text-[9px] tracking-[0.14em] text-[#6d7584]">
                  CH 1–5 + BEND
                </span>
              }
            />

            <div className="flex items-end justify-between gap-2 overflow-x-auto pb-1">
              <ChannelFader label="OSC A" value={params.oscA} onChange={(v) => updateParam('oscA', v)} />
              <ChannelFader label="OSC B" value={params.oscB} onChange={(v) => updateParam('oscB', v)} />
              <ChannelFader label="SUB" value={params.sub} onChange={(v) => updateParam('sub', v)} />
              <ChannelFader label="NOISE" value={params.noise} onChange={(v) => updateParam('noise', v)} />
              <ChannelFader label="ECHO" value={params.reverb} onChange={(v) => updateParam('reverb', v)} />
              <ChannelFader
                label="BEND"
                value={pitchBend}
                springReturn
                returnValue={50}
                onChange={setPitchBend}
              />
            </div>
          </div>

          <div className="hw-plate relative rounded-xl p-5 sm:p-6 lg:col-span-3">
            <CornerScrews />
            <ModuleHeader code="MOD-02C" title="SYSTEM BUS" active={analogDrift || blueprint} />

            <div className="space-y-2.5">
              <ToggleSwitch
                label="ANALOG DRIFT"
                sublabel="THERMAL PITCH VARIANCE"
                checked={analogDrift}
                onChange={(v) => {
                  setAnalogDrift(v)
                  updateParam('analogDrift', v)
                  setStatusLog(v ? 'ANALOG DRIFT ENGAGED' : 'CRYSTAL LOCKED')
                }}
              />
              <ToggleSwitch
                label="COMPACT PADS"
                sublabel="SEQUENCER KEY HEIGHT"
                checked={compactMode}
                onChange={setCompactMode}
              />
              <ToggleSwitch
                label="X-RAY OVERLAY"
                sublabel="BLUEPRINT WIREFRAME"
                checked={blueprint}
                onChange={setBlueprint}
              />
              <ToggleSwitch
                label="AUDIO MUTE"
                sublabel="MASTER DAC OUTPUT"
                checked={muted}
                onChange={toggleMute}
                danger
              />
            </div>
          </div>
        </motion.section>

        {/* Playable Polyphonic Mini-Keyboard */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={SPRING_HEAVY}
        >
          <SynthKeyboard
            params={params}
            onNotePlay={(label) => setStatusLog(`NOTE // ${label}`)}
          />
        </motion.div>

        {/* 16-Step Sequencer */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={SPRING_HEAVY}
        >
          <StepSequencer
            grid={grid}
            activeStep={activeStep}
            playing={playing}
            bpm={bpm}
            compactMode={compactMode}
            onTogglePlay={() => {
              const next = !playing
              SoundEngine.playToggle(next)
              if (next) setActiveStep(0)
              setPlaying(next)
              setStatusLog(next ? `SEQUENCER RUNNING // ${bpm} BPM` : 'SEQUENCER HALTED')
            }}
            onToggleStep={handleToggleStep}
            onRandomize={randomizeGrid}
            onClear={clearGrid}
            onBpmChange={setBpm}
          />
        </motion.div>

        {/* Reorderable LIVE DSP Signal Chain */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={SPRING_HEAVY}
        >
          <DspModuleDock
            modules={modules}
            onReorder={(next) => {
              setModules(next)
              setStatusLog(`CHAIN: ${next.filter((m) => m.enabled).map((m) => m.name.slice(0, 3)).join(' > ')}`)
            }}
            onToggle={(id) => {
              setModules((prev) =>
                prev.map((m) => (m.id === id ? { ...m, enabled: !m.enabled } : m)),
              )
            }}
          />
        </motion.div>

        {/* Bottom Asymmetric Split: Preset Deck + Guarded Safety Overdrive */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={SPRING_HEAVY}
          className="grid grid-cols-1 gap-5 lg:grid-cols-12"
        >
          <div className="lg:col-span-8">
            <PresetDeck presets={PRESETS} activeId={activePreset} onSelect={handleSelectPreset} />
          </div>
          <div className="lg:col-span-4">
            <OverdriveButton
              overdrive={params.overdrive}
              onTriggerOverdrive={(next) => {
                updateParam('overdrive', next)
                setStatusLog(next ? 'OVERDRIVE ENGAGED // +40% GAIN' : 'THERMAL COOLING COMPLETE')
              }}
            />
          </div>
        </motion.div>

        {/* Footer Chassis Plate */}
        <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-white/[0.06] pt-5 font-mono text-[10px] tracking-[0.14em] text-[#5e6573] uppercase">
          <span>KRONOS-09 // MODULAR DSP CONSOLE</span>
          <span>PRESS ? FOR SHORTCUTS · LIVE WEB AUDIO DSP</span>
          <span className="tabular-nums">SERIAL: KR09-8841-A</span>
        </footer>
      </main>
    </div>
  )
}

export default App
