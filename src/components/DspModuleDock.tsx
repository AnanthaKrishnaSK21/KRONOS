import { Reorder } from 'motion/react'
import { ArrowRight, GripVertical } from 'lucide-react'
import { SoundEngine } from '../utils/SoundEngine'
import { CornerScrews, ModuleHeader } from './HardwareChrome'
import { SPRING_ELASTIC } from '../utils/springs'

export interface DspModule {
  id: string
  code: string
  name: string
  param: string
  enabled: boolean
}

interface DspModuleDockProps {
  modules: DspModule[]
  onReorder: (next: DspModule[]) => void
  onToggle: (id: string) => void
}

export function DspModuleDock({ modules, onReorder, onToggle }: DspModuleDockProps) {
  return (
    <section className="hw-plate relative rounded-xl p-5 sm:p-6">
      <CornerScrews />
      <ModuleHeader
        code="MOD-04"
        title="DSP SIGNAL CHAIN // DRAG TO REORDER"
        active={modules.some((m) => m.enabled)}
        right={
          <span className="hidden font-mono text-[9px] tracking-[0.16em] text-[#6d7584] uppercase sm:inline">
            SERIAL ROUTING
          </span>
        }
      />

      <Reorder.Group
        axis="x"
        values={modules}
        onReorder={(next) => {
          onReorder(next)
        }}
        className="flex gap-3 overflow-x-auto pb-2"
      >
        {modules.map((mod, idx) => (
          <div key={mod.id} className="flex shrink-0 items-center gap-2.5">
            <Reorder.Item
              value={mod}
              whileDrag={{
                scale: 1.05,
                rotate: -1.5,
                zIndex: 30,
                boxShadow: '0 22px 40px rgba(0,0,0,0.92)',
              }}
              transition={SPRING_ELASTIC}
              data-cursor="DRAG"
              onDragStart={() => SoundEngine.playClick(0.9, 0.08)}
              onDragEnd={() => SoundEngine.playClick(1.15, 0.08)}
              className={`group relative w-[164px] cursor-grab rounded-lg border p-3.5 select-none active:cursor-grabbing ${
                mod.enabled
                  ? 'border-[rgba(var(--accent-rgb),0.32)] bg-gradient-to-b from-[#20242d] to-[#13161b]'
                  : 'border-white/[0.06] bg-gradient-to-b from-[#16181e] to-[#0f1115]'
              } shadow-[0_8px_18px_-6px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.08)]`}
            >
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <GripVertical className="h-3.5 w-3.5 text-[#5c6472] transition-colors group-hover:text-white/70" />
                  <span className="font-mono text-[9px] tracking-[0.14em] text-[#757d8c]">
                    {mod.code}
                  </span>
                </div>
                <span className={`led-dot ${mod.enabled ? 'active' : ''}`} />
              </div>

              <div className="font-mono text-xs font-semibold tracking-[0.1em] text-[#eef0f4] uppercase">
                {mod.name}
              </div>
              <div className="mt-0.5 font-mono text-[9px] tracking-[0.1em] text-[#737b8a] uppercase">
                {mod.param}
              </div>

              <button
                type="button"
                data-cursor="FLIP"
                onClick={(e) => {
                  e.stopPropagation()
                  SoundEngine.playToggle(!mod.enabled)
                  onToggle(mod.id)
                }}
                className={`hw-key mt-3 w-full rounded px-2 py-1 font-mono text-[9px] font-semibold tracking-[0.16em] uppercase ${
                  mod.enabled ? 'text-[var(--accent)]' : 'text-[#6e7685]'
                }`}
              >
                {mod.enabled ? 'ACTIVE' : 'BYPASS'}
              </button>
            </Reorder.Item>

            {idx < modules.length - 1 ? (
              <ArrowRight className="h-3.5 w-3.5 shrink-0 text-white/20" />
            ) : null}
          </div>
        ))}
      </Reorder.Group>
    </section>
  )
}
