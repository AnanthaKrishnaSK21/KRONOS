import React, { useCallback, useRef } from 'react'
import { SoundEngine } from '../utils/SoundEngine'

interface RotaryKnobProps {
  label: string
  unit?: string
  value: number // 0..100
  defaultValue?: number
  min?: number
  max?: number
  displayValue?: string
  onChange: (value: number) => void
  size?: number
}

export function RotaryKnob({
  label,
  unit = '%',
  value,
  defaultValue,
  min = 0,
  max = 100,
  displayValue,
  onChange,
  size = 76,
}: RotaryKnobProps) {
  const dragRef = useRef<{ startY: number; startValue: number; lastDetent: number } | null>(null)
  const norm = Math.max(0, Math.min(1, (value - min) / (max - min)))
  const angle = -135 + norm * 270

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault()
      e.currentTarget.setPointerCapture(e.pointerId)
      dragRef.current = {
        startY: e.clientY,
        startValue: value,
        lastDetent: Math.round(norm * 20),
      }
      SoundEngine.playClick(1.1, 0.08)
    },
    [value, norm],
  )

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!dragRef.current) return
      const deltaY = dragRef.current.startY - e.clientY
      const range = max - min
      // Shift+Drag gives fine precision (0.25x travel speed)
      const sensitivity = e.shiftKey ? 520 : 140
      const next = Math.max(min, Math.min(max, dragRef.current.startValue + (deltaY / sensitivity) * range))
      const rounded = Math.round(next)
      const detent = Math.round(((rounded - min) / range) * 20)
      if (detent !== dragRef.current.lastDetent) {
        dragRef.current.lastDetent = detent
        SoundEngine.playDetent((rounded - min) / range)
      }
      onChange(rounded)
    },
    [max, min, onChange],
  )

  const handlePointerUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current) {
      e.currentTarget.releasePointerCapture(e.pointerId)
      dragRef.current = null
    }
  }, [])

  const handleDoubleClick = useCallback(() => {
    if (typeof defaultValue === 'number') {
      SoundEngine.playClick(1.3, 0.08)
      onChange(defaultValue)
    }
  }, [defaultValue, onChange])

  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      e.preventDefault()
      const step = (e.shiftKey ? 1 : 2) * (e.deltaY < 0 ? 1 : -1)
      const next = Math.max(min, Math.min(max, value + step))
      if (next !== value) {
        SoundEngine.playDetent((next - min) / (max - min))
        onChange(next)
      }
    },
    [max, min, onChange, value],
  )

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      const step = e.shiftKey ? 1 : 2
      if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
        e.preventDefault()
        onChange(Math.min(max, value + step))
        SoundEngine.playDetent((value + step - min) / (max - min))
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
        e.preventDefault()
        onChange(Math.max(min, value - step))
        SoundEngine.playDetent((value - step - min) / (max - min))
      }
    },
    [max, min, onChange, value],
  )

  const radius = size / 2 - 5
  const circumference = 2 * Math.PI * radius
  const arcLength = circumference * 0.75
  const strokeDashoffset = arcLength - norm * arcLength

  return (
    <div className="flex flex-col items-center gap-2 select-none">
      <div
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        title="Drag vertically · Shift+Drag for fine tuning · Double-click to reset"
        data-cursor="ROTATE"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onDoubleClick={handleDoubleClick}
        onWheel={handleWheel}
        onKeyDown={handleKeyDown}
        style={{ width: size, height: size, touchAction: 'none' }}
        className="group relative flex cursor-ns-resize items-center justify-center rounded-full focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent)]"
      >
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          className="pointer-events-none absolute inset-0"
        >
          {Array.from({ length: 13 }).map((_, idx) => {
            const deg = -135 + (idx / 12) * 270
            const rad = ((deg - 90) * Math.PI) / 180
            const r1 = size / 2 - 1
            const r2 = size / 2 - 4
            const cx = size / 2
            const cy = size / 2
            const lit = idx / 12 <= norm + 0.01
            return (
              <line
                key={idx}
                x1={cx + Math.cos(rad) * r1}
                y1={cy + Math.sin(rad) * r1}
                x2={cx + Math.cos(rad) * r2}
                y2={cy + Math.sin(rad) * r2}
                stroke={lit ? 'var(--accent)' : 'rgba(255,255,255,0.16)'}
                strokeWidth={idx % 3 === 0 ? 1.5 : 1}
                strokeLinecap="round"
              />
            )
          })}

          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="rgba(0,0,0,0.7)"
            strokeWidth={3}
            strokeDasharray={`${arcLength} ${circumference}`}
            strokeLinecap="round"
            transform={`rotate(135 ${size / 2} ${size / 2})`}
          />

          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="var(--accent)"
            strokeWidth={2.5}
            strokeDasharray={`${arcLength} ${circumference}`}
            strokeDashoffset={strokeDashoffset}
            strokeLinecap="round"
            transform={`rotate(135 ${size / 2} ${size / 2})`}
            style={{ filter: 'drop-shadow(0 0 4px rgba(var(--accent-rgb), 0.7))' }}
          />
        </svg>

        <div
          style={{
            width: size - 20,
            height: size - 20,
            transform: `rotate(${angle}deg)`,
          }}
          className="relative flex items-start justify-center rounded-full border border-white/10 bg-[radial-gradient(circle_at_35%_25%,#323742_0%,#181b21_62%,#0f1115_100%)] shadow-[0_8px_16px_rgba(0,0,0,0.85),inset_0_2px_3px_rgba(255,255,255,0.14),inset_0_-3px_6px_rgba(0,0,0,0.8)] transition-shadow group-hover:shadow-[0_8px_18px_rgba(0,0,0,0.9),0_0_0_1px_rgba(var(--accent-rgb),0.25),inset_0_2px_3px_rgba(255,255,255,0.16)]"
        >
          <span
            className="mt-1.5 h-3 w-[3px] rounded-full bg-[var(--accent)]"
            style={{ boxShadow: '0 0 6px var(--accent-glow)' }}
          />
        </div>
      </div>

      <div className="flex flex-col items-center gap-0.5">
        <span className="engraved-label text-[9px] text-[#8d95a3]">{label}</span>
        <span className="hw-well rounded px-1.5 py-0.5 font-mono text-[10px] font-medium tabular-nums text-[var(--accent)]">
          {displayValue ?? `${value}${unit}`}
        </span>
      </div>
    </div>
  )
}
