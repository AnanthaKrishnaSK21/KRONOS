import React, { useCallback, useRef, useState } from 'react'
import { motion } from 'motion/react'
import { SoundEngine } from '../utils/SoundEngine'
import { SPRING_ELASTIC } from '../utils/springs'

interface ChannelFaderProps {
  label: string
  value: number // 0..100
  onChange: (value: number) => void
  springReturn?: boolean
  returnValue?: number
  height?: number
}

export function ChannelFader({
  label,
  value,
  onChange,
  springReturn = false,
  returnValue = 50,
  height = 148,
}: ChannelFaderProps) {
  const trackRef = useRef<HTMLDivElement>(null)
  const draggingRef = useRef(false)
  const [isDragging, setIsDragging] = useState(false)
  const lastDetent = useRef(Math.round(value / 8))

  const updateFromClientY = useCallback(
    (clientY: number) => {
      const rect = trackRef.current?.getBoundingClientRect()
      if (!rect) return
      const pad = 12
      const rel = 1 - (clientY - (rect.top + pad)) / (rect.height - pad * 2)
      const clamped = Math.max(0, Math.min(100, Math.round(rel * 100)))
      const detent = Math.round(clamped / 8)
      if (detent !== lastDetent.current) {
        lastDetent.current = detent
        SoundEngine.playDetent(clamped / 100)
      }
      onChange(clamped)
    },
    [onChange],
  )

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault()
      draggingRef.current = true
      setIsDragging(true)
      e.currentTarget.setPointerCapture(e.pointerId)
      SoundEngine.playClick(0.95, 0.08)
      updateFromClientY(e.clientY)
    },
    [updateFromClientY],
  )

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!draggingRef.current) return
      updateFromClientY(e.clientY)
    },
    [updateFromClientY],
  )

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!draggingRef.current) return
      draggingRef.current = false
      setIsDragging(false)
      e.currentTarget.releasePointerCapture(e.pointerId)
      if (springReturn) {
        onChange(returnValue)
        SoundEngine.playClick(1.25, 0.07)
      }
    },
    [onChange, returnValue, springReturn],
  )

  const topPercent = 100 - value

  return (
    <div className="flex flex-col items-center gap-2 select-none">
      <div
        ref={trackRef}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={value}
        data-cursor="SLIDE"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        style={{ height, touchAction: 'none' }}
        className="relative flex w-10 cursor-ns-resize justify-center py-3 focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent)]"
      >
        {/* Side calibration ticks */}
        <div className="pointer-events-none absolute inset-y-3 left-0 flex flex-col justify-between">
          {Array.from({ length: 7 }).map((_, i) => (
            <span key={i} className={`h-[1px] bg-white/15 ${i === 3 ? 'w-2.5 bg-white/35' : 'w-1.5'}`} />
          ))}
        </div>
        <div className="pointer-events-none absolute inset-y-3 right-0 flex flex-col justify-between">
          {Array.from({ length: 7 }).map((_, i) => (
            <span key={i} className={`h-[1px] bg-white/15 ${i === 3 ? 'w-2.5 bg-white/35' : 'w-1.5'}`} />
          ))}
        </div>

        {/* Recessed fader slot */}
        <div className="hw-well relative h-full w-2 rounded-full">
          {/* Active phosphor fill */}
          <div
            style={{ height: `${value}%` }}
            className="absolute inset-x-0 bottom-0 rounded-full bg-[var(--accent)] opacity-80 shadow-[0_0_8px_rgba(var(--accent-rgb),0.45)]"
          />
        </div>

        {/* Beveled metal thumb cap */}
        <motion.div
          animate={{ top: `calc(${topPercent}% - 10px)` }}
          transition={springReturn && !isDragging ? SPRING_ELASTIC : { duration: 0.04 }}
          style={{ position: 'absolute', left: '50%', x: '-50%' }}
          className="pointer-events-none flex h-5 w-7 items-center justify-center rounded-[3px] border-t border-white/25 border-b border-black/90 bg-gradient-to-b from-[#3d4350] via-[#242830] to-[#15181d] shadow-[0_6px_12px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.2)]"
        >
          <span
            className="h-[2px] w-4 rounded-full bg-[var(--accent)]"
            style={{ boxShadow: '0 0 6px var(--accent-glow)' }}
          />
        </motion.div>
      </div>

      <span className="engraved-label text-[9px] text-[#8d95a3]">{label}</span>
      <span className="hw-well min-w-[38px] rounded px-1 py-0.5 text-center font-mono text-[10px] tabular-nums text-[var(--accent)]">
        {value.toString().padStart(3, '0')}
      </span>
    </div>
  )
}
