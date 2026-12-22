import React from 'react'

export function ScrewHead({ className = '' }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none inline-flex h-2.5 w-2.5 items-center justify-center rounded-full border border-black/80 bg-gradient-to-br from-[#2f343f] to-[#111317] shadow-[inset_0_1px_1px_rgba(255,255,255,0.18),0_1px_0_rgba(255,255,255,0.06)] ${className}`}
    >
      <span className="h-[1px] w-1.5 -rotate-45 bg-[#08090c]/90 shadow-[0_1px_0_rgba(255,255,255,0.08)]" />
    </span>
  )
}

export function ModuleHeader({
  code,
  title,
  active = false,
  right,
}: {
  code: string
  title: string
  active?: boolean
  right?: React.ReactNode
}) {
  return (
    <div className="mb-4 flex items-center justify-between border-b border-white/[0.06] pb-2.5">
      <div className="flex items-center gap-2.5">
        <span className={`led-dot ${active ? 'active animate-led-breathe' : ''}`} />
        <span className="engraved-label text-[#7f8796]">{code}</span>
        <span className="text-white/15">/</span>
        <span className="font-mono text-[11px] font-medium tracking-[0.14em] text-[#e6e8ec] uppercase">
          {title}
        </span>
      </div>
      {right ? <div className="flex items-center gap-2">{right}</div> : null}
    </div>
  )
}

export function CornerScrews() {
  return (
    <>
      <ScrewHead className="absolute top-2.5 left-2.5" />
      <ScrewHead className="absolute top-2.5 right-2.5" />
      <ScrewHead className="absolute bottom-2.5 left-2.5" />
      <ScrewHead className="absolute bottom-2.5 right-2.5" />
    </>
  )
}
