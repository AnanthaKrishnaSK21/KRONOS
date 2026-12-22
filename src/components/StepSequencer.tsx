import { Play, Square, Shuffle, Trash2 } from 'lucide-react'
import { SoundEngine } from '../utils/SoundEngine'
import { CornerScrews, ModuleHeader } from './HardwareChrome'

export type TrackKey = 'kick' | 'snare' | 'hat' | 'bass'

export interface SequencerGrid {
  kick: boolean[]
  snare: boolean[]
  hat: boolean[]
  bass: boolean[]
}

interface StepSequencerProps {
  grid: SequencerGrid
  activeStep: number
  playing: boolean
  bpm: number
  compactMode: boolean
  onTogglePlay: () => void
  onToggleStep: (track: TrackKey, step: number) => void
  onRandomize: () => void
  onClear: () => void
  onBpmChange: (bpm: number) => void
}

const TRACKS: { key: TrackKey; label: string; code: string }[] = [
  { key: 'kick', label: 'KICK', code: 'TR-01' },
  { key: 'snare', label: 'SNARE', code: 'TR-02' },
  { key: 'hat', label: 'HI-HAT', code: 'TR-03' },
  { key: 'bass', label: 'BASS', code: 'TR-04' },
]

export function StepSequencer({
  grid,
  activeStep,
  playing,
  bpm,
  compactMode,
  onTogglePlay,
  onToggleStep,
  onRandomize,
  onClear,
  onBpmChange,
}: StepSequencerProps) {
  return (
    <section className="hw-plate relative rounded-xl p-5 sm:p-6">
      <CornerScrews />
      <ModuleHeader
        code="MOD-03"
        title="16-STEP PATTERN SEQUENCER"
        active={playing}
        right={
          <div className="flex flex-wrap items-center gap-2">
            {/* BPM Stepper */}
            <div className="hw-well flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px]">
              <button
                type="button"
                aria-label="Decrease BPM"
                onClick={() => {
                  SoundEngine.playDetent(0.3)
                  onBpmChange(Math.max(70, bpm - 2))
                }}
                className="px-1 text-[#9aa2b0] hover:text-white"
              >
                −
              </button>
              <span className="min-w-[46px] text-center tabular-nums text-[var(--accent)]">
                {bpm} BPM
              </span>
              <button
                type="button"
                aria-label="Increase BPM"
                onClick={() => {
                  SoundEngine.playDetent(0.7)
                  onBpmChange(Math.min(180, bpm + 2))
                }}
                className="px-1 text-[#9aa2b0] hover:text-white"
              >
                +
              </button>
            </div>

            <button
              type="button"
              data-cursor="RAND"
              onClick={onRandomize}
              className="hw-key flex items-center gap-1.5 rounded px-2.5 py-1 font-mono text-[9px] tracking-[0.14em] text-[#cbd0da] uppercase"
            >
              <Shuffle className="h-3 w-3" />
              <span className="hidden sm:inline">MUTATE</span>
            </button>

            <button
              type="button"
              data-cursor="CLEAR"
              onClick={onClear}
              className="hw-key flex items-center gap-1.5 rounded px-2.5 py-1 font-mono text-[9px] tracking-[0.14em] text-[#9aa2b0] uppercase"
            >
              <Trash2 className="h-3 w-3" />
              <span className="hidden sm:inline">CLR</span>
            </button>

            <button
              type="button"
              data-cursor={playing ? 'STOP' : 'PLAY'}
              onClick={onTogglePlay}
              className={`${
                playing ? 'hw-key-accent' : 'hw-key text-[#eef0f4]'
              } flex items-center gap-1.5 rounded px-3 py-1 font-mono text-[10px] font-semibold tracking-[0.16em] uppercase`}
            >
              {playing ? <Square className="h-3 w-3 fill-current" /> : <Play className="h-3 w-3 fill-current" />}
              <span>{playing ? 'STOP' : 'RUN'}</span>
            </button>
          </div>
        }
      />

      <div className="overflow-x-auto pb-1">
        <div className="min-w-[640px] space-y-2.5">
          {/* Playhead LED bar */}
          <div className="grid grid-cols-[88px_repeat(16,minmax(0,1fr))] items-center gap-1.5">
            <span className="font-mono text-[9px] tracking-[0.14em] text-[#5e6573] uppercase">
              CLOCK
            </span>
            {Array.from({ length: 16 }).map((_, s) => {
              const isHead = playing && activeStep === s
              const isBeat = s % 4 === 0
              return (
                <div key={s} className="flex flex-col items-center gap-1">
                  <span
                    className={`h-1.5 w-full rounded-full transition-all duration-75 ${
                      isHead
                        ? 'bg-[var(--accent)] shadow-[0_0_8px_var(--accent-glow)]'
                        : isBeat
                          ? 'bg-white/15'
                          : 'bg-white/[0.05]'
                    }`}
                  />
                  <span className="font-mono text-[8px] tabular-nums text-[#555c69]">
                    {(s + 1).toString().padStart(2, '0')}
                  </span>
                </div>
              )
            })}
          </div>

          {/* Tracks */}
          {TRACKS.map((track) => (
            <div
              key={track.key}
              className="grid grid-cols-[88px_repeat(16,minmax(0,1fr))] items-center gap-1.5"
            >
              <div className="flex flex-col pr-2">
                <span className="font-mono text-[10px] font-semibold tracking-[0.14em] text-[#e6e8ec]">
                  {track.label}
                </span>
                <span className="font-mono text-[8px] tracking-[0.14em] text-[#5c6472]">
                  {track.code}
                </span>
              </div>

              {grid[track.key].map((on, s) => {
                const isHead = playing && activeStep === s
                const isQuarter = Math.floor(s / 4) % 2 === 1
                return (
                  <button
                    key={s}
                    type="button"
                    aria-label={`${track.label} step ${s + 1} ${on ? 'active' : 'inactive'}`}
                    aria-pressed={on}
                    data-pressed={on}
                    data-cursor="STEP"
                    onClick={() => onToggleStep(track.key, s)}
                    className={`hw-key relative flex items-center justify-center rounded-[5px] ${
                      compactMode ? 'h-8' : 'h-11'
                    } ${
                      on
                        ? 'border-[rgba(var(--accent-rgb),0.4)]'
                        : isQuarter
                          ? 'opacity-85'
                          : ''
                    } ${isHead ? 'ring-1 ring-[var(--accent)]' : ''}`}
                  >
                    <span
                      className={`h-1.5 w-3.5 rounded-[1px] transition-all duration-100 ${
                        on
                          ? 'bg-[var(--accent)] shadow-[0_0_8px_var(--accent-glow)]'
                          : 'bg-[#0b0d10]'
                      }`}
                    />
                  </button>
                )
              })}
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
