/**
 * Pure AudioContext.currentTime lookahead scheduler for KRONOS-09.
 * Decoupled from React so timing invariants are directly unit-testable.
 */

export interface ScheduledStepEvent {
  step: number
  time: number
}

export interface StepSchedulerOptions {
  getTime: () => number
  getBpm: () => number
  onScheduleStep: (step: number, time: number) => void
  onCancel?: () => void
  totalSteps?: number
  scheduleAheadSec?: number
  intervalMs?: number
}

export class StepSequencerScheduler {
  private readonly getTime: () => number
  private readonly getBpm: () => number
  private readonly onScheduleStep: (step: number, time: number) => void
  private readonly onCancel?: () => void
  private readonly totalSteps: number
  private readonly scheduleAheadSec: number
  private readonly intervalMs: number

  private timerId: number | null = null
  private running = false
  private currentStep = 0
  private nextStepTime = 0
  private visualQueue: ScheduledStepEvent[] = []

  constructor(options: StepSchedulerOptions) {
    this.getTime = options.getTime
    this.getBpm = options.getBpm
    this.onScheduleStep = options.onScheduleStep
    this.onCancel = options.onCancel
    this.totalSteps = options.totalSteps ?? 16
    this.scheduleAheadSec = options.scheduleAheadSec ?? 0.12
    this.intervalMs = options.intervalMs ?? 25
  }

  public isRunning(): boolean {
    return this.running
  }

  public start(): void {
    if (this.running) return
    this.running = true
    this.currentStep = 0
    this.visualQueue = []
    this.nextStepTime = this.getTime() + 0.02
    this.tick()
    this.timerId = window.setInterval(() => this.tick(), this.intervalMs)
  }

  public stop(): void {
    if (!this.running && this.timerId === null) return
    this.running = false
    if (this.timerId !== null) {
      window.clearInterval(this.timerId)
      this.timerId = null
    }
    this.visualQueue = []
    this.currentStep = 0
    this.onCancel?.()
  }

  /** Advance scheduling up to currentTime + scheduleAheadSec */
  public tick(): void {
    if (!this.running) return
    const now = this.getTime()
    // Guard against huge jumps after background tab sleep
    if (this.nextStepTime < now - 0.15) {
      this.nextStepTime = now + 0.02
    }
    while (this.nextStepTime < now + this.scheduleAheadSec) {
      const step = this.currentStep
      const time = this.nextStepTime
      this.onScheduleStep(step, time)
      this.visualQueue.push({ step, time })

      const bpm = Math.max(40, Math.min(260, this.getBpm()))
      const sixteenthSec = 60 / bpm / 4
      this.nextStepTime += sixteenthSec
      this.currentStep = (this.currentStep + 1) % this.totalSteps
    }
  }

  /** Returns the latest step whose audio time has arrived, pruning older events */
  public consumeVisualStep(now: number): number | null {
    let latest: number | null = null
    while (this.visualQueue.length > 0 && this.visualQueue[0].time <= now) {
      latest = this.visualQueue.shift()!.step
    }
    return latest
  }
}
