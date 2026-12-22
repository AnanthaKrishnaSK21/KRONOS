import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { AlertTriangle, Flame, LockOpen } from 'lucide-react'
import { SoundEngine } from '../utils/SoundEngine'
import { CornerScrews, ModuleHeader } from './HardwareChrome'
import { SPRING_ELASTIC, SPRING_MICRO } from '../utils/springs'

interface OverdriveButtonProps {
  overdrive: boolean
  onTriggerOverdrive: (next: boolean) => void
}

export function OverdriveButton({ overdrive, onTriggerOverdrive }: OverdriveButtonProps) {
  const [coverOpen, setCoverOpen] = useState(false)
  const [holding, setHolding] = useState(false)
  const [charge, setCharge] = useState(0) // 0..100
  const [burstKey, setBurstKey] = useState(0)
  const timerRef = useRef<number | null>(null)
  const tickRef = useRef(0)
  const chargeRef = useRef(0)
  const overdriveRef = useRef(overdrive)

  useEffect(() => {
    overdriveRef.current = overdrive
  }, [overdrive])

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current)
      timerRef.current = null
    }
  }, [])

  useEffect(() => clearTimer, [clearTimer])

  const startHold = () => {
    if (!coverOpen) return
    setHolding(true)
    tickRef.current = 0
    chargeRef.current = 0
    setCharge(0)
    clearTimer()
    timerRef.current = window.setInterval(() => {
      const next = Math.min(100, chargeRef.current + 4)
      chargeRef.current = next
      tickRef.current += 1
      if (tickRef.current % 3 === 0) {
        SoundEngine.playChargeTick(next / 100)
      }
      if (next >= 100) {
        clearTimer()
        chargeRef.current = 0
        setCharge(0)
        setHolding(false)
        setBurstKey((k) => k + 1)
        SoundEngine.playOverdriveBurst()
        onTriggerOverdrive(!overdriveRef.current)
      } else {
        setCharge(next)
      }
    }, 35)
  }

  const endHold = () => {
    setHolding(false)
    clearTimer()
    chargeRef.current = 0
    setCharge(0)
  }

  const segments = 12
  const litSegments = Math.round((charge / 100) * segments)

  return (
    <div className="hw-plate relative overflow-hidden rounded-xl p-5 sm:p-6">
      <CornerScrews />
      <ModuleHeader
        code="MOD-06"
        title="SAFETY // OVERDRIVE"
        active={overdrive}
        right={
          <span
            className={`font-mono text-[9px] tracking-[0.16em] uppercase ${
              overdrive ? 'text-[#ff4955]' : 'text-[#6e7685]'
            }`}
          >
            {overdrive ? 'ENGAGED' : coverOpen ? 'ARMED' : 'GUARDED'}
          </span>
        }
      />

      <div className="relative flex flex-col items-center gap-4">
        {/* Segmented LED Charge Meter */}
        <div className="hw-well flex w-full items-center gap-1 rounded-md p-2">
          {Array.from({ length: segments }).map((_, i) => {
            const lit = overdrive || i < litSegments
            return (
              <span
                key={i}
                className={`h-2.5 flex-1 rounded-[2px] transition-all duration-100 ${
                  lit
                    ? overdrive
                      ? 'bg-[#ff3b47] shadow-[0_0_8px_rgba(255,59,71,0.75)]'
                      : 'bg-[var(--accent)] shadow-[0_0_6px_var(--accent-glow)]'
                    : 'bg-[#1a1d24]'
                }`}
              />
            )
          })}
        </div>

        {/* Guarded Button Well */}
        <div className="relative flex h-28 w-full items-center justify-center rounded-lg border border-white/[0.06] bg-[#0a0b0e]">
          {/* Shockwave ripple on complete */}
          <AnimatePresence>
            {burstKey > 0 ? (
              <motion.span
                key={burstKey}
                initial={{ scale: 0.4, opacity: 0.9 }}
                animate={{ scale: 2.2, opacity: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.85, ease: [0.16, 1, 0.3, 1] }}
                className="pointer-events-none absolute h-20 w-20 rounded-full border-2 border-[#ff3b47]"
              />
            ) : null}
          </AnimatePresence>

          {/* Actual Crimson Hold Button */}
          <button
            type="button"
            data-cursor={coverOpen ? 'HOLD' : 'ARM'}
            onPointerDown={startHold}
            onPointerUp={endHold}
            onPointerLeave={endHold}
            onPointerCancel={endHold}
            style={{ touchAction: 'none' }}
            className={`relative flex h-[74px] w-[148px] flex-col items-center justify-center gap-1 rounded-lg border-t border-white/30 border-b border-black/90 font-mono text-[10px] font-bold tracking-[0.18em] text-white uppercase shadow-[0_6px_0_#3a070b,0_12px_24px_rgba(255,46,59,0.25),inset_0_1px_0_rgba(255,255,255,0.28)] transition-transform ${
              holding
                ? 'translate-y-1 scale-[0.98] bg-gradient-to-b from-[#ff545e] to-[#b51420]'
                : 'bg-gradient-to-b from-[#d92632] to-[#7d0d15]'
            }`}
          >
            <Flame className="h-4 w-4" />
            <span>{overdrive ? 'HOLD TO COOL' : holding ? `CHARGING ${charge}%` : 'HOLD TO FIRE'}</span>
          </button>

          {/* Flip-up Hazard Safety Cover */}
          <motion.button
            type="button"
            aria-label={coverOpen ? 'Close safety cover' : 'Open safety cover'}
            data-cursor={coverOpen ? 'CLOSE' : 'FLIP'}
            onClick={() => {
              SoundEngine.playToggle(!coverOpen)
              setCoverOpen((v) => !v)
              endHold()
            }}
            animate={{
              rotateX: coverOpen ? 76 : 0,
              y: coverOpen ? -38 : 0,
              opacity: coverOpen ? 0.35 : 0.96,
            }}
            transition={SPRING_ELASTIC}
            style={{ transformOrigin: 'top center', perspective: 600 }}
            className="hazard-stripes absolute inset-2 flex flex-col items-center justify-center gap-1 rounded-md border border-amber-400/40 bg-[#141518]/80 backdrop-blur-[2px]"
          >
            {coverOpen ? (
              <LockOpen className="h-4 w-4 text-amber-300" />
            ) : (
              <AlertTriangle className="h-5 w-5 text-amber-400" />
            )}
            <span className="rounded bg-black/80 px-2 py-0.5 font-mono text-[9px] font-bold tracking-[0.2em] text-amber-300 uppercase">
              {coverOpen ? 'TAP TO CLOSE GUARD' : 'DO NOT PRESS'}
            </span>
          </motion.button>
        </div>

        <p className="text-center font-mono text-[9px] tracking-[0.12em] text-[#6d7584] uppercase">
          {overdrive
            ? 'HARMONIC SATURATION +40% ACTIVE.'
            : 'FLIP GUARD & HOLD 1S TO UNLOCK OVERDRIVE.'}
        </p>

        {/* Quick toggle fallback button for cover state clarity */}
        <motion.button
          type="button"
          whileTap={{ scale: 0.96 }}
          transition={SPRING_MICRO}
          onClick={() => {
            SoundEngine.playToggle(!coverOpen)
            setCoverOpen((v) => !v)
            endHold()
          }}
          className="hw-key rounded px-3 py-1 font-mono text-[9px] tracking-[0.16em] text-[#b4bbc7] uppercase"
        >
          {coverOpen ? 'LOWER SAFETY GUARD' : 'LIFT SAFETY GUARD'}
        </motion.button>
      </div>
    </div>
  )
}
