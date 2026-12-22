import { motion } from 'motion/react'
import { SoundEngine } from '../utils/SoundEngine'
import { SPRING_MICRO } from '../utils/springs'

interface ToggleSwitchProps {
  label: string
  sublabel?: string
  checked: boolean
  onChange: (checked: boolean) => void
  danger?: boolean
}

export function ToggleSwitch({
  label,
  sublabel,
  checked,
  onChange,
  danger = false,
}: ToggleSwitchProps) {
  const handleToggle = () => {
    const next = !checked
    SoundEngine.playToggle(next)
    onChange(next)
  }

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      data-cursor="FLIP"
      onClick={handleToggle}
      className="group flex w-full items-center justify-between gap-3 rounded-md border border-white/[0.05] bg-[#101216]/80 px-3 py-2.5 text-left transition-colors hover:border-white/[0.11] focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent)]"
    >
      <div className="flex items-center gap-2.5">
        <span className={`led-dot ${checked ? (danger ? 'danger' : 'active') : ''}`} />
        <div>
          <div className="font-mono text-[10px] font-medium tracking-[0.14em] text-[#e6e8ec] uppercase">
            {label}
          </div>
          {sublabel ? (
            <div className="font-mono text-[9px] tracking-[0.1em] text-[#6d7584] uppercase">
              {sublabel}
            </div>
          ) : null}
        </div>
      </div>

      {/* Physical recessed toggle track */}
      <div className="hw-well relative flex h-6 w-11 shrink-0 items-center rounded-full p-0.5">
        <motion.span
          layout
          transition={SPRING_MICRO}
          style={{
            marginLeft: checked ? 'auto' : '0px',
          }}
          className={`flex h-5 w-5 items-center justify-center rounded-full border-t border-white/25 border-b border-black/80 shadow-[0_2px_5px_rgba(0,0,0,0.85)] ${
            checked
              ? danger
                ? 'bg-gradient-to-b from-[#ff525e] to-[#a6121d]'
                : 'bg-gradient-to-b from-[var(--accent)] to-[#1c1f26]'
              : 'bg-gradient-to-b from-[#3b404c] to-[#1b1f26]'
          }`}
        >
          <span className="h-1.5 w-[2px] rounded-full bg-black/50" />
        </motion.span>
      </div>
    </button>
  )
}
