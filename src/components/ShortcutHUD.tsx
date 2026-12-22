import { AnimatePresence, motion } from 'motion/react'
import { X } from 'lucide-react'
import { SPRING_MICRO } from '../utils/springs'

interface ShortcutHUDProps {
  open: boolean
  onClose: () => void
}

const SHORTCUTS = [
  { key: 'SPACE', desc: 'Start / Stop 16-step sequencer' },
  { key: 'A – L', desc: 'Play polyphonic white keys' },
  { key: 'W E T Y U O', desc: 'Play sharp / flat keys' },
  { key: 'Z / SHIFT+X', desc: 'Shift keyboard octave down / up' },
  { key: 'C', desc: 'Audition chord (A min 7)' },
  { key: 'R', desc: 'Mutate synth patch parameters' },
  { key: 'M', desc: 'Mute / Unmute master audio' },
  { key: 'X', desc: 'Toggle X-Ray Blueprint overlay' },
  { key: 'SHIFT + DRAG', desc: 'Fine-tune rotary knobs (0.25x)' },
  { key: 'DBL-CLICK', desc: 'Reset rotary knob to default' },
  { key: '?', desc: 'Toggle this shortcut panel' },
]

export function ShortcutHUD({ open, onClose }: ShortcutHUDProps) {
  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={SPRING_MICRO}
            onClick={(e) => e.stopPropagation()}
            className="hw-plate w-full max-w-md rounded-xl p-5 sm:p-6"
          >
            <div className="mb-4 flex items-center justify-between border-b border-white/[0.08] pb-3">
              <div className="flex items-center gap-2">
                <span className="led-dot active" />
                <span className="font-mono text-xs font-semibold tracking-[0.16em] text-[#eef0f4] uppercase">
                  KEYMAP // SHORTCUTS
                </span>
              </div>
              <button
                type="button"
                aria-label="Close shortcuts"
                onClick={onClose}
                className="hw-key flex h-7 w-7 items-center justify-center rounded text-[#cbd0da]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="space-y-2">
              {SHORTCUTS.map((s) => (
                <div
                  key={s.key}
                  className="flex items-center justify-between gap-3 rounded border border-white/[0.04] bg-[#0c0e12] px-3 py-2"
                >
                  <span className="font-mono text-[10px] tracking-[0.06em] text-[#9aa2b0]">
                    {s.desc}
                  </span>
                  <kbd className="hw-well shrink-0 rounded px-2 py-0.5 font-mono text-[9px] font-semibold tracking-[0.14em] text-[var(--accent)]">
                    {s.key}
                  </kbd>
                </div>
              ))}
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  )
}
