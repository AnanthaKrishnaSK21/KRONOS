import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { StepSequencerScheduler } from './LookaheadScheduler'

describe('StepSequencerScheduler', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    ;(globalThis as unknown as { window: Record<string, unknown> }).window = {
      setInterval: globalThis.setInterval.bind(globalThis),
      clearInterval: globalThis.clearInterval.bind(globalThis),
    }
  })

  afterEach(() => {
    vi.useRealTimers()
    delete (globalThis as unknown as { window?: Record<string, unknown> }).window
  })

  it('always starts on step 0 (step 1) and schedules ahead within the lookahead window', () => {
    let clock = 10.0
    const scheduled: Array<{ step: number; time: number }> = []

    const scheduler = new StepSequencerScheduler({
      getTime: () => clock,
      getBpm: () => 120, // 0.125s per 16th
      onScheduleStep: (step, time) => scheduled.push({ step, time }),
      scheduleAheadSec: 0.2,
    })

    scheduler.start()
    expect(scheduled[0]?.step).toBe(0)
    expect(scheduled[0]?.time).toBeCloseTo(10.02, 5)
    expect(scheduled.map((s) => s.step)).toEqual([0, 1])

    clock += 0.15
    scheduler.tick()
    expect(scheduled.map((s) => s.step)).toEqual([0, 1, 2])
    scheduler.stop()
  })

  it('changes BPM smoothly without restarting or skipping steps', () => {
    let clock = 5.0
    let bpm = 120 // 0.125s per 16th
    const scheduled: Array<{ step: number; time: number }> = []

    const scheduler = new StepSequencerScheduler({
      getTime: () => clock,
      getBpm: () => bpm,
      onScheduleStep: (step, time) => scheduled.push({ step, time }),
      scheduleAheadSec: 0.1,
    })

    scheduler.start()
    expect(scheduled.map((s) => s.step)).toEqual([0])

    // Change BPM mid-run to 240 (0.0625s per 16th)
    bpm = 240
    clock = 5.13
    scheduler.tick()

    // Should continue straight to step 1, 2, 3 without resetting to 0 or skipping
    expect(scheduled[0].step).toBe(0)
    expect(scheduled[1].step).toBe(1)
    expect(scheduled[2].step).toBe(2)

    const deltaAfterChange = scheduled[2].time - scheduled[1].time
    expect(deltaAfterChange).toBeCloseTo(60 / 240 / 4, 5)
    scheduler.stop()
  })

  it('stop() invokes onCancel and stops further scheduling', () => {
    let clock = 0
    const onCancel = vi.fn()
    const scheduled: number[] = []

    const scheduler = new StepSequencerScheduler({
      getTime: () => clock,
      getBpm: () => 120,
      onScheduleStep: (step) => scheduled.push(step),
      onCancel,
      scheduleAheadSec: 0.12,
    })

    scheduler.start()
    const countBeforeStop = scheduled.length
    scheduler.stop()
    expect(onCancel).toHaveBeenCalledTimes(1)

    clock += 1.0
    vi.advanceTimersByTime(200)
    expect(scheduled.length).toBe(countBeforeStop)
  })

  it('consumeVisualStep returns only the latest step whose audio time has arrived', () => {
    const clock = 1.0
    const scheduler = new StepSequencerScheduler({
      getTime: () => clock,
      getBpm: () => 120,
      onScheduleStep: () => {},
      scheduleAheadSec: 0.3,
    })

    scheduler.start()
    expect(scheduler.consumeVisualStep(1.0)).toBeNull()
    expect(scheduler.consumeVisualStep(1.02)).toBe(0)
    expect(scheduler.consumeVisualStep(1.16)).toBe(1)
    expect(scheduler.consumeVisualStep(1.16)).toBeNull()
    scheduler.stop()
  })
})
