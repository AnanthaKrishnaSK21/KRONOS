import { useState } from 'react'
import { motion } from 'motion/react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { SoundEngine, type SynthParams } from '../utils/SoundEngine'
import { CornerScrews, ModuleHeader } from './HardwareChrome'
import { SPRING_ELASTIC } from '../utils/springs'

export interface PatchPreset {
  id: string
  slot: string
  name: string
  tag: string
  bpm: number
  params: Partial<SynthParams>
}

interface PresetDeckProps {
  presets: PatchPreset[]
  activeId: string
  onSelect: (preset: PatchPreset) => void
}

export function PresetDeck({ presets, activeId, onSelect }: PresetDeckProps) {
  const [index, setIndex] = useState(0)

  const go = (dir: -1 | 1) => {
    const next = Math.max(0, Math.min(presets.length - 1, index + dir))
    if (next !== index) {
      setIndex(next)
      SoundEngine.playClick(dir > 0 ? 1.15 : 0.92, 0.08)
    }
  }

  return (
    <section className="hw-plate relative overflow-hidden rounded-xl p-5 sm:p-6">
      <CornerScrews />
      <ModuleHeader
        code="MOD-05"
        title="PATCH CARTRIDGE DECK"
        active={true}
        right={
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Previous preset"
              onClick={() => go(-1)}
              disabled={index === 0}
              className="hw-key flex h-7 w-7 items-center justify-center rounded text-[#cfd4de] disabled:opacity-35"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="font-mono text-[10px] tabular-nums text-[#7c8494]">
              {(index + 1).toString().padStart(2, '0')}/{presets.length.toString().padStart(2, '0')}
            </span>
            <button
              type="button"
              aria-label="Next preset"
              onClick={() => go(1)}
              disabled={index === presets.length - 1}
              className="hw-key flex h-7 w-7 items-center justify-center rounded text-[#cfd4de] disabled:opacity-35"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        }
      />

      <div className="overflow-hidden">
        <motion.div
          drag="x"
          dragConstraints={{ left: -((presets.length - 1) * 236), right: 0 }}
          dragElastic={0.18}
          onDragEnd={(_, info) => {
            if (info.offset.x < -55 || info.velocity.x < -280) go(1)
            else if (info.offset.x > 55 || info.velocity.x > 280) go(-1)
          }}
          animate={{ x: -(index * 236) }}
          transition={SPRING_ELASTIC}
          style={{ touchAction: 'pan-y' }}
          className="flex cursor-grab gap-4 active:cursor-grabbing"
        >
          {presets.map((preset, i) => {
            const isActive = preset.id === activeId
            const dist = Math.abs(i - index)
            return (
              <motion.button
                key={preset.id}
                type="button"
                data-cursor="LOAD"
                animate={{
                  scale: dist === 0 ? 1 : dist === 1 ? 0.96 : 0.92,
                  opacity: dist === 0 ? 1 : dist === 1 ? 0.78 : 0.55,
                }}
                transition={SPRING_ELASTIC}
                onClick={() => {
                  setIndex(i)
                  onSelect(preset)
                }}
                className={`relative flex w-[220px] shrink-0 flex-col justify-between rounded-lg border p-4 text-left transition-colors ${
                  isActive
                    ? 'border-[var(--accent)] bg-gradient-to-br from-[#232730] to-[#121419] shadow-[0_12px_24px_-8px_rgba(0,0,0,0.9),0_0_0_1px_rgba(var(--accent-rgb),0.25)]'
                    : 'border-white/[0.07] bg-gradient-to-br from-[#191c22] to-[#101216] hover:border-white/[0.16]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[9px] tracking-[0.16em] text-[#7a8291]">
                    {preset.slot}
                  </span>
                  <span className={`led-dot ${isActive ? 'active' : ''}`} />
                </div>

                <div className="my-5">
                  <div className="font-display text-lg font-bold tracking-[-0.02em] text-[#eef0f4]">
                    {preset.name}
                  </div>
                  <div className="mt-1 font-mono text-[9px] tracking-[0.16em] text-[var(--accent)] uppercase">
                    {preset.tag}
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-white/[0.06] pt-2.5 font-mono text-[9px] tracking-[0.14em] text-[#6d7584] uppercase">
                  <span>{preset.bpm} BPM</span>
                  <span>{isActive ? 'LOADED' : 'TAP TO LOAD'}</span>
                </div>
              </motion.button>
            )
          })}
        </motion.div>
      </div>
    </section>
  )
}
