import { useEffect, useState } from 'react'
import { motion, useMotionValue, useSpring } from 'motion/react'

export function CustomCursor() {
  const [enabled] = useState(() => {
    if (typeof window === 'undefined') return false
    const fine = window.matchMedia('(hover: hover) and (pointer: fine)')
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    return fine.matches && !reduced.matches
  })
  const [visible, setVisible] = useState(false)
  const [label, setLabel] = useState<string | null>(null)
  const [pressed, setPressed] = useState(false)

  const mx = useMotionValue(-100)
  const my = useMotionValue(-100)
  const x = useSpring(mx, { stiffness: 650, damping: 42, mass: 0.4 })
  const y = useSpring(my, { stiffness: 650, damping: 42, mass: 0.4 })

  useEffect(() => {
    if (!enabled) return
    document.documentElement.classList.add('custom-cursor-active')

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return
      mx.set(e.clientX)
      my.set(e.clientY)
      setVisible(true)
      const target = e.target as HTMLElement | null
      const tagged = target?.closest('[data-cursor]') as HTMLElement | null
      if (tagged) {
        setLabel(tagged.getAttribute('data-cursor'))
      } else if (target?.closest('button, a, [role="button"], [role="slider"]')) {
        setLabel('ENGAGE')
      } else {
        setLabel(null)
      }
    }

    const onDown = () => setPressed(true)
    const onUp = () => setPressed(false)
    const onLeave = () => setVisible(false)

    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('pointerup', onUp)
    document.addEventListener('mouseleave', onLeave)

    return () => {
      document.documentElement.classList.remove('custom-cursor-active')
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointerup', onUp)
      document.removeEventListener('mouseleave', onLeave)
    }
  }, [enabled, mx, my])

  if (!enabled) return null

  return (
    <motion.div
      aria-hidden="true"
      style={{ x, y, translateX: '-50%', translateY: '-50%' }}
      animate={{
        opacity: visible ? 1 : 0,
        scale: pressed ? 0.82 : label ? 1.18 : 1,
      }}
      transition={{ duration: 0.12 }}
      className="pointer-events-none fixed top-0 left-0 z-[120] hidden md:block"
    >
      <div
        className={`relative flex items-center justify-center rounded-full border transition-all duration-150 ${
          label
            ? 'h-9 w-9 border-[var(--accent)] bg-[var(--accent-dim)] shadow-[0_0_12px_rgba(var(--accent-rgb),0.3)]'
            : 'h-6 w-6 border-white/40 bg-transparent'
        }`}
      >
        <span className="h-1 w-1 rounded-full bg-[var(--accent)]" />
        {/* Hairline crosshair ticks */}
        <span className="absolute -top-1.5 h-1.5 w-[1px] bg-white/50" />
        <span className="absolute -bottom-1.5 h-1.5 w-[1px] bg-white/50" />
        <span className="absolute -left-1.5 h-[1px] w-1.5 bg-white/50" />
        <span className="absolute -right-1.5 h-[1px] w-1.5 bg-white/50" />
      </div>
      {label ? (
        <span className="absolute top-full left-1/2 mt-1.5 -translate-x-1/2 rounded-sm border border-white/10 bg-[#07080a]/90 px-1.5 py-0.5 font-mono text-[9px] tracking-[0.18em] text-[var(--accent)] whitespace-nowrap uppercase backdrop-blur-sm">
          {label}
        </span>
      ) : null}
    </motion.div>
  )
}
