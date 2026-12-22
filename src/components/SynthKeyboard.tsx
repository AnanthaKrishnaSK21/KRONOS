import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Circle, Play, Square, Trash2 } from 'lucide-react'
import { SoundEngine, type SynthParams } from '../utils/SoundEngine'
import { CornerScrews, ModuleHeader } from './HardwareChrome'

interface SynthKeyboardProps {
  params: SynthParams
  onNotePlay?: (noteLabel: string) => void
}

interface KeyDef {
  note: string
  semi: number
  keyHint: string
  sharp?: boolean
}

interface RecordedNote {
  semi: number
  freq: number
  label: string
  startMs: number
  endMs: number
}

const KEYS: KeyDef[] = [
  { note: 'C', semi: 0, keyHint: 'A' },
  { note: 'C#', semi: 1, keyHint: 'W', sharp: true },
  { note: 'D', semi: 2, keyHint: 'S' },
  { note: 'D#', semi: 3, keyHint: 'E', sharp: true },
  { note: 'E', semi: 4, keyHint: 'D' },
  { note: 'F', semi: 5, keyHint: 'F' },
  { note: 'F#', semi: 6, keyHint: 'T', sharp: true },
  { note: 'G', semi: 7, keyHint: 'G' },
  { note: 'G#', semi: 8, keyHint: 'Y', sharp: true },
  { note: 'A', semi: 9, keyHint: 'H' },
  { note: 'A#', semi: 10, keyHint: 'U', sharp: true },
  { note: 'B', semi: 11, keyHint: 'J' },
  { note: 'C', semi: 12, keyHint: 'K' },
  { note: 'C#', semi: 13, keyHint: 'O', sharp: true },
  { note: 'D', semi: 14, keyHint: 'L' },
]

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12)
}

export function SynthKeyboard({ params, onNotePlay }: SynthKeyboardProps) {
  const [octave, setOctave] = useState(3)
  const [liveSemis, setLiveSemis] = useState<number[]>([])
  const [loopSemis, setLoopSemis] = useState<number[]>([])

  // Recorder & looper state
  const [isRecording, setIsRecording] = useState(false)
  const [isLooping, setIsLooping] = useState(false)
  const [recordedNotes, setRecordedNotes] = useState<RecordedNote[]>([])
  const [loopDurationMs, setLoopDurationMs] = useState(0)
  const [loopProgress, setLoopProgress] = useState(0) // 0..1

  // Refs for low-latency audio/pointer callbacks
  const paramsRef = useRef(params)
  const octaveRef = useRef(octave)
  const isRecordingRef = useRef(false)
  const recStartRef = useRef(0)
  const recOpenMapRef = useRef<Map<number, RecordedNote>>(new Map())
  const recNotesRef = useRef<RecordedNote[]>([])
  const pointerDownRef = useRef(false)
  const pointerSemiRef = useRef<number | null>(null)
  const loopTimersRef = useRef<number[]>([])
  const progressRafRef = useRef(0)
  const loopCycleStartRef = useRef(0)

  useEffect(() => {
    paramsRef.current = params
  }, [params])

  useEffect(() => {
    octaveRef.current = octave
  }, [octave])

  useEffect(() => {
    isRecordingRef.current = isRecording
  }, [isRecording])

  const startLiveNote = useCallback(
    (semi: number, source: 'pointer' | 'kbd') => {
      const key = KEYS.find((k) => k.semi === semi)
      if (!key) return
      const oct = octaveRef.current
      const midi = (oct + 1) * 12 + key.semi
      const freq = midiToFreq(midi)
      const displayOct = oct + (key.semi >= 12 ? 1 : 0)
      const label = `${key.note}${displayOct} // ${Math.round(freq)}HZ`
      const voiceId = `live-${source}-${semi}`

      SoundEngine.startSustainedNote(voiceId, freq, paramsRef.current)
      onNotePlay?.(label)
      setLiveSemis((prev) => (prev.includes(semi) ? prev : [...prev, semi]))

      if (isRecordingRef.current) {
        const nowRel = Math.max(0, performance.now() - recStartRef.current)
        recOpenMapRef.current.set(semi, {
          semi,
          freq,
          label,
          startMs: nowRel,
          endMs: nowRel + 120,
        })
      }
    },
    [onNotePlay],
  )

  const stopLiveNote = useCallback((semi: number, source: 'pointer' | 'kbd') => {
    const voiceId = `live-${source}-${semi}`
    SoundEngine.stopSustainedNote(voiceId)
    setLiveSemis((prev) => prev.filter((s) => s !== semi))

    if (isRecordingRef.current) {
      const open = recOpenMapRef.current.get(semi)
      if (open) {
        const nowRel = Math.max(open.startMs + 60, performance.now() - recStartRef.current)
        open.endMs = nowRel
        recNotesRef.current.push({ ...open })
        recOpenMapRef.current.delete(semi)
      }
    }
  }, [])

  const stopLoopPlayback = useCallback(() => {
    loopTimersRef.current.forEach((id) => window.clearTimeout(id))
    loopTimersRef.current = []
    if (progressRafRef.current) {
      cancelAnimationFrame(progressRafRef.current)
      progressRafRef.current = 0
    }
    SoundEngine.stopVoicesByPrefix('loop-')
    setLoopSemis([])
    setLoopProgress(0)
    setIsLooping(false)
  }, [])

  // Start/Stop Recording
  const handleToggleRecord = () => {
    if (isRecording) {
      // Finalize recording
      const nowRel = performance.now() - recStartRef.current
      recOpenMapRef.current.forEach((open) => {
        open.endMs = Math.max(open.startMs + 80, nowRel)
        recNotesRef.current.push({ ...open })
      })
      recOpenMapRef.current.clear()

      const finalNotes = [...recNotesRef.current].sort((a, b) => a.startMs - b.startMs)
      const maxEnd = finalNotes.reduce((acc, n) => Math.max(acc, n.endMs), 0)
      const dur = Math.max(400, Math.round(maxEnd + 160))

      setIsRecording(false)
      isRecordingRef.current = false
      setRecordedNotes(finalNotes)
      setLoopDurationMs(finalNotes.length > 0 ? dur : 0)
      SoundEngine.playToggle(false)
      onNotePlay?.(
        finalNotes.length > 0
          ? `REC SAVED // ${finalNotes.length} NOTES (${(dur / 1000).toFixed(1)}S)`
          : 'REC EMPTY',
      )
    } else {
      // Begin new recording take
      stopLoopPlayback()
      recNotesRef.current = []
      recOpenMapRef.current.clear()
      recStartRef.current = performance.now()
      setRecordedNotes([])
      setLoopDurationMs(0)
      setIsRecording(true)
      isRecordingRef.current = true
      SoundEngine.playToggle(true)
      onNotePlay?.('REC ARMED // PLAY KEYS')
    }
  }

  // Schedule continuous loop playback
  useEffect(() => {
    if (!isLooping || recordedNotes.length === 0 || loopDurationMs <= 0) return

    let active = true

    const scheduleCycle = () => {
      if (!active) return
      loopCycleStartRef.current = performance.now()

      recordedNotes.forEach((note, idx) => {
        const onId = window.setTimeout(() => {
          if (!active) return
          const vId = `loop-${idx}-${note.semi}`
          SoundEngine.startSustainedNote(vId, note.freq, paramsRef.current)
          setLoopSemis((prev) => (prev.includes(note.semi) ? prev : [...prev, note.semi]))
        }, note.startMs)

        const offId = window.setTimeout(() => {
          if (!active) return
          const vId = `loop-${idx}-${note.semi}`
          SoundEngine.stopSustainedNote(vId)
          setLoopSemis((prev) => prev.filter((s) => s !== note.semi))
        }, note.endMs)

        loopTimersRef.current.push(onId, offId)
      })

      const nextCycleId = window.setTimeout(() => {
        if (!active) return
        loopTimersRef.current = []
        scheduleCycle()
      }, loopDurationMs)
      loopTimersRef.current.push(nextCycleId)
    }

    scheduleCycle()

    const tickProgress = () => {
      if (!active) return
      const elapsed = (performance.now() - loopCycleStartRef.current) % loopDurationMs
      setLoopProgress(elapsed / loopDurationMs)
      progressRafRef.current = requestAnimationFrame(tickProgress)
    }
    progressRafRef.current = requestAnimationFrame(tickProgress)

    return () => {
      active = false
      loopTimersRef.current.forEach((id) => window.clearTimeout(id))
      loopTimersRef.current = []
      if (progressRafRef.current) cancelAnimationFrame(progressRafRef.current)
      SoundEngine.stopVoicesByPrefix('loop-')
      setLoopSemis([])
    }
  }, [isLooping, recordedNotes, loopDurationMs])

  // Global pointer release & tab-switch/blur cleanup so keys never get stuck
  useEffect(() => {
    const releasePointer = () => {
      if (pointerDownRef.current) {
        pointerDownRef.current = false
        if (pointerSemiRef.current !== null) {
          stopLiveNote(pointerSemiRef.current, 'pointer')
          pointerSemiRef.current = null
        }
      }
    }

    const releaseAllLive = () => {
      releasePointer()
      SoundEngine.stopVoicesByPrefix('live-')
      if (isRecordingRef.current && recOpenMapRef.current.size > 0) {
        const nowRel = performance.now() - recStartRef.current
        recOpenMapRef.current.forEach((open) => {
          open.endMs = Math.max(open.startMs + 60, nowRel)
          recNotesRef.current.push({ ...open })
        })
        recOpenMapRef.current.clear()
      }
      setLiveSemis([])
    }

    const onVisibilityChange = () => {
      if (document.hidden) releaseAllLive()
    }

    window.addEventListener('pointerup', releasePointer)
    window.addEventListener('pointercancel', releasePointer)
    window.addEventListener('blur', releaseAllLive)
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      window.removeEventListener('pointerup', releasePointer)
      window.removeEventListener('pointercancel', releasePointer)
      window.removeEventListener('blur', releaseAllLive)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [stopLiveNote])

  // QWERTY performance mapping with hold-to-sustain (keydown + keyup)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return
      const tag = (document.activeElement?.tagName || '').toLowerCase()
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return

      const lower = e.key.toLowerCase()
      if (lower === 'z') {
        setOctave((o) => Math.max(0, o - 1))
        SoundEngine.playDetent(0.25)
        return
      }
      if (lower === 'x' && e.shiftKey) {
        setOctave((o) => Math.min(8, o + 1))
        SoundEngine.playDetent(0.75)
        return
      }

      const match = KEYS.find((k) => k.keyHint.toLowerCase() === lower)
      if (match) {
        startLiveNote(match.semi, 'kbd')
      }
    }

    const onKeyUp = (e: KeyboardEvent) => {
      const lower = e.key.toLowerCase()
      const match = KEYS.find((k) => k.keyHint.toLowerCase() === lower)
      if (match) {
        stopLiveNote(match.semi, 'kbd')
      }
    }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
    }
  }, [startLiveNote, stopLiveNote])

  // Pointer hold-and-slide glissando handler across keys
  const handleKeybedPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-key-semi]')
    const semiAttr = el?.getAttribute('data-key-semi')
    if (semiAttr === null || semiAttr === undefined) return
    e.preventDefault()
    pointerDownRef.current = true
    const semi = Number(semiAttr)
    pointerSemiRef.current = semi
    startLiveNote(semi, 'pointer')
  }

  const handleKeybedPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointerDownRef.current) return
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-key-semi]')
    const semiAttr = el?.getAttribute('data-key-semi')
    if (semiAttr === null || semiAttr === undefined) {
      if (pointerSemiRef.current !== null) {
        stopLiveNote(pointerSemiRef.current, 'pointer')
        pointerSemiRef.current = null
      }
      return
    }
    const nextSemi = Number(semiAttr)
    if (nextSemi !== pointerSemiRef.current) {
      if (pointerSemiRef.current !== null) {
        stopLiveNote(pointerSemiRef.current, 'pointer')
      }
      pointerSemiRef.current = nextSemi
      startLiveNote(nextSemi, 'pointer')
    }
  }

  const handleClear = () => {
    stopLoopPlayback()
    setIsRecording(false)
    isRecordingRef.current = false
    recNotesRef.current = []
    recOpenMapRef.current.clear()
    setRecordedNotes([])
    setLoopDurationMs(0)
    SoundEngine.playClick(0.75, 0.08)
    onNotePlay?.('KEYBED LOOP CLEARED')
  }

  const handleToggleLoopPlay = () => {
    if (recordedNotes.length === 0) return
    if (isLooping) {
      stopLoopPlayback()
      SoundEngine.playToggle(false)
      onNotePlay?.('LOOP STOPPED')
    } else {
      SoundEngine.playToggle(true)
      setIsLooping(true)
      onNotePlay?.(`LOOPING // ${(loopDurationMs / 1000).toFixed(1)}S`)
    }
  }

  const whites = KEYS.filter((k) => !k.sharp)

  return (
    <section className="hw-plate relative rounded-xl p-5 sm:p-6">
      <CornerScrews />
      <ModuleHeader
        code="MOD-02D"
        title="POLYPHONIC KEYBED // HOLD, SLIDE & LOOP"
        active={liveSemis.length > 0 || loopSemis.length > 0 || isRecording}
        right={
          <div className="flex flex-wrap items-center gap-2">
            {/* REC Button */}
            <button
              type="button"
              data-cursor={isRecording ? 'STOP' : 'REC'}
              onClick={handleToggleRecord}
              className={`hw-key flex items-center gap-1.5 rounded px-2.5 py-1 font-mono text-[9px] font-semibold tracking-[0.14em] uppercase ${
                isRecording
                  ? 'border-[#ff3b47]/60 text-[#ff4955]'
                  : 'text-[#e6e8ec]'
              }`}
            >
              <Circle
                className={`h-2.5 w-2.5 ${
                  isRecording ? 'animate-pulse fill-[#ff3b47] text-[#ff3b47]' : 'fill-[#ff3b47]/60 text-[#ff3b47]/60'
                }`}
              />
              <span>{isRecording ? 'STOP REC' : 'REC'}</span>
            </button>

            {/* PLAY / STOP LOOP Button */}
            <button
              type="button"
              data-cursor={isLooping ? 'STOP' : 'LOOP'}
              disabled={recordedNotes.length === 0 || isRecording}
              onClick={handleToggleLoopPlay}
              className={`${
                isLooping ? 'hw-key-accent' : 'hw-key text-[#eef0f4]'
              } flex items-center gap-1.5 rounded px-2.5 py-1 font-mono text-[9px] font-semibold tracking-[0.14em] uppercase disabled:opacity-35`}
            >
              {isLooping ? (
                <Square className="h-2.5 w-2.5 fill-current" />
              ) : (
                <Play className="h-2.5 w-2.5 fill-current" />
              )}
              <span>{isLooping ? 'STOP' : 'PLAY LOOP'}</span>
            </button>

            {/* CLEAR Button */}
            <button
              type="button"
              aria-label="Clear recorded loop"
              disabled={recordedNotes.length === 0 && !isRecording}
              onClick={handleClear}
              className="hw-key flex items-center gap-1 rounded px-2 py-1 font-mono text-[9px] tracking-[0.14em] text-[#9aa2b0] uppercase disabled:opacity-35"
            >
              <Trash2 className="h-3 w-3" />
            </button>

            {/* Octave Stepper */}
            <div className="hw-well flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px]">
              <button
                type="button"
                aria-label="Octave down"
                onClick={() => {
                  SoundEngine.playDetent(0.3)
                  setOctave((o) => Math.max(0, o - 1))
                }}
                className="px-1 text-[#9aa2b0] hover:text-white"
              >
                −
              </button>
              <span className="min-w-[44px] text-center tabular-nums text-[var(--accent)]">
                OCT {octave}
              </span>
              <button
                type="button"
                aria-label="Octave up"
                onClick={() => {
                  SoundEngine.playDetent(0.7)
                  setOctave((o) => Math.min(8, o + 1))
                }}
                className="px-1 text-[#9aa2b0] hover:text-white"
              >
                +
              </button>
            </div>
          </div>
        }
      />

      {/* Mini OLED Tape Loop Progress Bar */}
      <div className="hw-well mb-3 flex items-center gap-3 rounded-md px-3 py-1.5 font-mono text-[9px] tracking-[0.14em] uppercase">
        <span
          className={`shrink-0 ${
            isRecording
              ? 'text-[#ff4955]'
              : isLooping
                ? 'text-[var(--accent)]'
                : 'text-[#7c8494]'
          }`}
        >
          {isRecording
            ? '● RECORDING'
            : isLooping
              ? '▶ LOOP ACTIVE'
              : recordedNotes.length > 0
                ? 'TAKE READY'
                : 'TAPE IDLE'}
        </span>

        <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-[#15181e]">
          <div
            style={{
              width: isLooping ? `${Math.round(loopProgress * 100)}%` : isRecording ? '100%' : '0%',
            }}
            className={`h-full rounded-full transition-[width] duration-75 ${
              isRecording
                ? 'animate-pulse bg-[#ff3b47]'
                : 'bg-[var(--accent)] shadow-[0_0_8px_var(--accent-glow)]'
            }`}
          />
        </div>

        <span className="shrink-0 tabular-nums text-[#8d95a3]">
          {recordedNotes.length.toString().padStart(2, '0')} EVT ·{' '}
          {(loopDurationMs / 1000).toFixed(1)}S
        </span>
      </div>

      {/* Hold-and-Slide Tactile Keybed */}
      <div className="hw-well overflow-x-auto rounded-lg p-2.5">
        <div
          onPointerDown={handleKeybedPointerDown}
          onPointerMove={handleKeybedPointerMove}
          style={{ touchAction: 'none' }}
          className="flex min-w-[540px] gap-1.5"
        >
          {KEYS.map((k) => {
            const isLive = liveSemis.includes(k.semi)
            const isLoop = loopSemis.includes(k.semi)
            const isActive = isLive || isLoop
            return (
              <div
                key={k.semi}
                role="button"
                tabIndex={-1}
                data-key-semi={k.semi}
                data-cursor="SLIDE"
                data-pressed={isActive}
                className={`relative flex flex-1 cursor-pointer flex-col items-center justify-between rounded-[5px] border px-1 py-2.5 transition-all select-none ${
                  k.sharp
                    ? `h-20 border-white/[0.08] bg-gradient-to-b from-[#171a20] to-[#0b0d10] shadow-[0_4px_0_#040507] ${
                        isActive ? 'translate-y-[2px] border-[var(--accent)] brightness-125' : ''
                      }`
                    : `h-28 border-white/[0.14] bg-gradient-to-b from-[#2c313c] to-[#1a1e25] shadow-[0_5px_0_#08090c] ${
                        isActive ? 'translate-y-[2px] border-[var(--accent)] brightness-110' : ''
                      }`
                }`}
              >
                <span
                  className={`h-1 w-4 rounded-full ${
                    isLive
                      ? 'bg-[var(--accent)] shadow-[0_0_8px_var(--accent-glow)]'
                      : isLoop
                        ? 'bg-[#ff4955] shadow-[0_0_8px_rgba(255,73,85,0.75)]'
                        : 'bg-black/45'
                  }`}
                />
                <div className="pointer-events-none flex flex-col items-center gap-0.5">
                  <span className="font-mono text-[10px] font-semibold text-[#eef0f4]">
                    {k.note}
                  </span>
                  <span className="font-mono text-[8px] tracking-[0.12em] text-[#7c8494]">
                    {k.keyHint}
                  </span>
                </div>
              </div>
            )
          })}
        </div>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[9px] tracking-[0.12em] text-[#6d7584] uppercase">
        <span>{whites.length} NATURAL · 6 SHARP KEYS · HOLD & SLIDE TO GLISSANDO</span>
        <span>PRESS Z / SHIFT+X TO SHIFT OCTAVE</span>
      </div>
    </section>
  )
}
