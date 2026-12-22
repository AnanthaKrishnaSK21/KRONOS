import { useEffect, useState } from 'react'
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
  const [activeSemis, setActiveSemis] = useState<number[]>([])

  const triggerNote = (key: KeyDef) => {
    const midi = (octave + 1) * 12 + key.semi
    const freq = midiToFreq(midi)
    SoundEngine.playSynthNote(freq, params, 0.34)
    const displayOct = octave + (key.semi >= 12 ? 1 : 0)
    onNotePlay?.(`${key.note}${displayOct} // ${Math.round(freq)}HZ`)
    setActiveSemis((prev) => (prev.includes(key.semi) ? prev : [...prev, key.semi]))
    window.setTimeout(() => {
      setActiveSemis((prev) => prev.filter((s) => s !== key.semi))
    }, 180)
  }

  // QWERTY performance mapping (guarded against typing in inputs)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return
      const tag = (document.activeElement?.tagName || '').toLowerCase()
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return

      const lower = e.key.toLowerCase()
      if (lower === 'z') {
        setOctave((o) => Math.max(1, o - 1))
        SoundEngine.playDetent(0.25)
        return
      }
      if (lower === 'x' && e.shiftKey) {
        setOctave((o) => Math.min(5, o + 1))
        SoundEngine.playDetent(0.75)
        return
      }

      const match = KEYS.find((k) => k.keyHint.toLowerCase() === lower)
      if (match) {
        triggerNote(match)
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [octave, params])

  const whites = KEYS.filter((k) => !k.sharp)

  return (
    <section className="hw-plate relative rounded-xl p-5 sm:p-6">
      <CornerScrews />
      <ModuleHeader
        code="MOD-02D"
        title="POLYPHONIC KEYBED // QWERTY A–L"
        active={activeSemis.length > 0}
        right={
          <div className="hw-well flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px]">
            <button
              type="button"
              aria-label="Octave down"
              onClick={() => {
                SoundEngine.playDetent(0.3)
                setOctave((o) => Math.max(1, o - 1))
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
                setOctave((o) => Math.min(5, o + 1))
              }}
              className="px-1 text-[#9aa2b0] hover:text-white"
            >
              +
            </button>
          </div>
        }
      />

      <div className="hw-well overflow-x-auto rounded-lg p-2.5">
        <div className="flex min-w-[540px] gap-1.5">
          {KEYS.map((k) => {
            const isActive = activeSemis.includes(k.semi)
            return (
              <button
                key={k.semi}
                type="button"
                data-cursor="PLAY"
                data-pressed={isActive}
                onPointerDown={(e) => {
                  e.preventDefault()
                  triggerNote(k)
                }}
                style={{ touchAction: 'none' }}
                className={`relative flex flex-1 flex-col items-center justify-between rounded-[5px] border px-1 py-2.5 transition-all select-none ${
                  k.sharp
                    ? `h-20 border-white/[0.08] bg-gradient-to-b from-[#171a20] to-[#0b0d10] shadow-[0_4px_0_#040507] ${
                        isActive ? 'translate-y-[2px] border-[var(--accent)]' : ''
                      }`
                    : `h-28 border-white/[0.14] bg-gradient-to-b from-[#2c313c] to-[#1a1e25] shadow-[0_5px_0_#08090c] ${
                        isActive ? 'translate-y-[2px] border-[var(--accent)]' : ''
                      }`
                }`}
              >
                <span
                  className={`h-1 w-4 rounded-full ${
                    isActive
                      ? 'bg-[var(--accent)] shadow-[0_0_8px_var(--accent-glow)]'
                      : 'bg-black/45'
                  }`}
                />
                <div className="flex flex-col items-center gap-0.5">
                  <span className="font-mono text-[10px] font-semibold text-[#eef0f4]">
                    {k.note}
                  </span>
                  <span className="font-mono text-[8px] tracking-[0.12em] text-[#7c8494]">
                    {k.keyHint}
                  </span>
                </div>
              </button>
            )
          })}
        </div>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[9px] tracking-[0.12em] text-[#6d7584] uppercase">
        <span>{whites.length} NATURAL · 6 SHARP KEYS</span>
        <span>PRESS Z / SHIFT+X TO SHIFT OCTAVE</span>
      </div>
    </section>
  )
}
