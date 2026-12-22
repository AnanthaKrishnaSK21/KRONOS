import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SoundEngine, type SynthParams } from './SoundEngine'

interface FakeOsc {
  type: string
  frequency: { value: number; setValueAtTime: () => void; exponentialRampToValueAtTime: () => void }
  detune: { value: number; setTargetAtTime: ReturnType<typeof vi.fn> }
  connect: ReturnType<typeof vi.fn>
  start: ReturnType<typeof vi.fn>
  stop: ReturnType<typeof vi.fn>
  onended: (() => void) | null
}

interface TestVoice {
  oscs: Array<{ node: FakeOsc; baseDetune: number }>
  startTime: number
}

const TEST_PARAMS: SynthParams = {
  cutoff: 62,
  resonance: 34,
  detune: 28,
  drive: 24,
  oscA: 78,
  oscB: 54,
  sub: 66,
  noise: 0,
  reverb: 42,
  overdrive: false,
}

function createFakeAudioContext() {
  const createdOscs: FakeOsc[] = []

  const makeParam = () => ({
    value: 0,
    setValueAtTime: vi.fn(),
    setTargetAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
    cancelScheduledValues: vi.fn(),
  })

  const makeNode = () => ({
    connect: vi.fn(),
    disconnect: vi.fn(),
    gain: makeParam(),
    frequency: makeParam(),
    Q: makeParam(),
    delayTime: makeParam(),
    threshold: makeParam(),
    knee: makeParam(),
    ratio: makeParam(),
    attack: makeParam(),
    release: makeParam(),
    type: 'sine',
    curve: null as Float32Array | null,
    oversample: 'none',
    fftSize: 512,
    smoothingTimeConstant: 0.78,
    buffer: null as AudioBuffer | null,
    loop: false,
  })

  class FakeAudioContext {
    public currentTime = 1.0
    public sampleRate = 48000
    public state = 'running'
    public destination = makeNode()
    public resume = vi.fn().mockResolvedValue(undefined)
    public createGain = () => makeNode()
    public createBiquadFilter = () => makeNode()
    public createDelay = () => makeNode()
    public createWaveShaper = () => makeNode()
    public createDynamicsCompressor = () => makeNode()
    public createAnalyser = () => makeNode()
    public createBuffer = () => ({
      getChannelData: () => new Float32Array(128),
    })
    public createBufferSource = () => ({
      ...makeNode(),
      start: vi.fn(),
      stop: vi.fn(),
    })
    public createOscillator = () => {
      const osc: FakeOsc = {
        type: 'sine',
        frequency: makeParam(),
        detune: { value: 0, setTargetAtTime: vi.fn() },
        connect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
        onended: null,
      }
      createdOscs.push(osc)
      return osc
    }
  }

  return { FakeAudioContext, createdOscs }
}

describe('SoundEngine sustained voice release', () => {
  beforeEach(() => {
    const { FakeAudioContext } = createFakeAudioContext()
    ;(globalThis as unknown as { window: Record<string, unknown> }).window = {
      AudioContext: FakeAudioContext,
    }
    SoundEngine.setMuted(false)
  })

  afterEach(() => {
    SoundEngine.stopAllSustainedNotes()
    delete (globalThis as unknown as { window?: Record<string, unknown> }).window
  })

  it('stopVoicesByPrefix("loop-") stops loop voices while keeping live-* voices held', () => {
    SoundEngine.startSustainedNote('live-kbd-0', 261.63, TEST_PARAMS)
    SoundEngine.startSustainedNote('loop-0-4', 329.63, TEST_PARAMS)

    const voices = (SoundEngine as unknown as { voices: Map<string, TestVoice> }).voices
    const liveVoice = voices.get('live-kbd-0')!
    const loopVoice = voices.get('loop-0-4')!

    expect(voices.size).toBe(2)

    SoundEngine.stopVoicesByPrefix('loop-')

    expect(voices.has('live-kbd-0')).toBe(true)
    expect(voices.has('loop-0-4')).toBe(false)
    expect(loopVoice.oscs.every((o) => o.node.stop.mock.calls.length === 1)).toBe(true)
    expect(liveVoice.oscs.every((o) => o.node.stop.mock.calls.length === 0)).toBe(true)
  })

  it('stopVoicesByPrefix("live-") stops live held keys without cutting loop-* voices', () => {
    SoundEngine.startSustainedNote('live-pointer-2', 293.66, TEST_PARAMS)
    SoundEngine.startSustainedNote('loop-1-7', 392.0, TEST_PARAMS)

    const voices = (SoundEngine as unknown as { voices: Map<string, TestVoice> }).voices
    const liveVoice = voices.get('live-pointer-2')!
    const loopVoice = voices.get('loop-1-7')!

    SoundEngine.stopVoicesByPrefix('live-')

    expect(voices.has('live-pointer-2')).toBe(false)
    expect(voices.has('loop-1-7')).toBe(true)
    expect(liveVoice.oscs.every((o) => o.node.stop.mock.calls.length === 1)).toBe(true)
    expect(loopVoice.oscs.every((o) => o.node.stop.mock.calls.length === 0)).toBe(true)
  })

  it('stopAllSustainedNotes() and setMuted(true) release all active voices', () => {
    SoundEngine.startSustainedNote('live-kbd-0', 261.63, TEST_PARAMS)
    SoundEngine.startSustainedNote('loop-0-4', 329.63, TEST_PARAMS)

    const voices = (SoundEngine as unknown as { voices: Map<string, TestVoice> }).voices
    const allOscs = Array.from(voices.values()).flatMap((v) => v.oscs)

    SoundEngine.setMuted(true)

    expect(voices.size).toBe(0)
    expect(allOscs.every((o) => o.node.stop.mock.calls.length === 1)).toBe(true)
  })

  it('schedules sustained start/stop times and cancels future loop voices immediately on Stop', () => {
    SoundEngine.startSustainedNote('loop-0-0', 220, TEST_PARAMS, 1.5)
    const voices = (SoundEngine as unknown as { voices: Map<string, TestVoice> }).voices
    const loopVoice = voices.get('loop-0-0')!
    expect(loopVoice.startTime).toBeCloseTo(1.5, 5)
    expect(loopVoice.oscs.every((o) => o.node.start.mock.calls[0]?.[0] === 1.5)).toBe(true)

    // Scheduled future release keeps voice tracked so Stop can cancel it
    SoundEngine.stopSustainedNote('loop-0-0', 1.9)
    expect(voices.has('loop-0-0')).toBe(true)

    // Immediate stop overrides the future schedule
    SoundEngine.stopVoicesByPrefix('loop-')
    expect(voices.has('loop-0-0')).toBe(false)
    expect(loopVoice.oscs.every((o) => o.node.stop.mock.calls.length === 2)).toBe(true)
  })

  it('schedules drums with future start time and cancels them on cancelScheduledDrums()', () => {
    SoundEngine.playDrum('kick', TEST_PARAMS, 0, 1.4)
    const shots = (SoundEngine as unknown as { scheduledOneShots: Set<{ nodes: Array<{ stop: ReturnType<typeof vi.fn> }> }> }).scheduledOneShots
    expect(shots.size).toBe(1)
    const [shot] = Array.from(shots)
    expect(shot.nodes[0].stop).toHaveBeenCalledTimes(1)

    SoundEngine.cancelScheduledDrums()
    expect(shots.size).toBe(0)
    expect(shot.nodes[0].stop).toHaveBeenCalledTimes(2)
  })

  it('applies ±200 cents pitch bend to held and new notes', () => {
    SoundEngine.setPitchBend(50)
    SoundEngine.startSustainedNote('live-kbd-0', 261.63, TEST_PARAMS)
    const voices = (SoundEngine as unknown as { voices: Map<string, TestVoice> }).voices
    const held = voices.get('live-kbd-0')!

    SoundEngine.setPitchBend(100) // +2 semitones (+200 cents)
    for (const o of held.oscs) {
      expect(o.node.detune.setTargetAtTime).toHaveBeenCalledWith(o.baseDetune + 200, expect.any(Number), 0.012)
    }

    SoundEngine.setPitchBend(0) // -2 semitones (-200 cents)
    SoundEngine.startSustainedNote('live-kbd-2', 293.66, TEST_PARAMS)
    const newer = voices.get('live-kbd-2')!
    for (const o of newer.oscs) {
      expect(o.node.detune.value).toBeCloseTo(o.baseDetune - 200, 4)
    }
    SoundEngine.setPitchBend(50)
  })

  it('exposes real sample rate and live active voice count', () => {
    SoundEngine.startSustainedNote('live-kbd-0', 261.63, TEST_PARAMS)
    expect(SoundEngine.getSampleRate()).toBe(48000)
    expect(SoundEngine.getActiveVoiceCount()).toBeGreaterThanOrEqual(1)
  })

  it('removes scheduled-release voice on onended without deleting a newer same-ID voice', () => {
    const voices = (SoundEngine as unknown as { voices: Map<string, TestVoice> }).voices
    SoundEngine.startSustainedNote('loop-0-0', 220, TEST_PARAMS, 1.0)
    const oldVoice = voices.get('loop-0-0')!
    SoundEngine.stopSustainedNote('loop-0-0', 1.2)

    // Verify onended is attached and does NOT delete a newer voice sharing the same ID
    expect(typeof oldVoice.oscs[0].node.onended).toBe('function')
    SoundEngine.startSustainedNote('loop-0-0', 330, TEST_PARAMS, 1.3)
    const newVoice = voices.get('loop-0-0')!
    oldVoice.oscs[0].node.onended?.()
    expect(voices.get('loop-0-0')).toBe(newVoice)

    // When the newer voice ends, it removes itself cleanly
    newVoice.oscs[0].node.onended?.()
    expect(voices.has('loop-0-0')).toBe(false)
  })

  it('keeps masterGain strictly silent (never schedules 0.0001) when reordering DSP while muted', () => {
    SoundEngine.startSustainedNote('live-kbd-0', 261.63, TEST_PARAMS) // init context
    const masterGain = (
      SoundEngine as unknown as { masterGain: { gain: { setTargetAtTime: ReturnType<typeof vi.fn> } } }
    ).masterGain
    SoundEngine.setMuted(true)
    masterGain.gain.setTargetAtTime.mockClear()

    SoundEngine.setDspChain([
      { id: 'filter', enabled: true },
      { id: 'delay', enabled: true },
      { id: 'chorus', enabled: false },
      { id: 'bitcrush', enabled: true },
    ])

    const nonZeroCalls = masterGain.gain.setTargetAtTime.mock.calls.filter(
      (call) => Number(call[0]) > 0,
    )
    expect(nonZeroCalls).toEqual([])
  })

  it('configures analyser fftSize to 2048', () => {
    SoundEngine.startSustainedNote('live-kbd-0', 261.63, TEST_PARAMS) // init context
    const analyser = SoundEngine.getAnalyser()
    expect(analyser).not.toBeNull()
    expect(analyser?.fftSize).toBe(2048)
  })
})
