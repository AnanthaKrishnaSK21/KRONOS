import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SoundEngine, type SynthParams } from './SoundEngine'

interface FakeOsc {
  type: string
  frequency: { value: number; setValueAtTime: () => void; exponentialRampToValueAtTime: () => void }
  detune: { value: number }
  connect: ReturnType<typeof vi.fn>
  start: ReturnType<typeof vi.fn>
  stop: ReturnType<typeof vi.fn>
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
        detune: { value: 0 },
        connect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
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

    const voices = (SoundEngine as unknown as { voices: Map<string, { oscs: FakeOsc[] }> }).voices
    const liveVoice = voices.get('live-kbd-0')!
    const loopVoice = voices.get('loop-0-4')!

    expect(voices.size).toBe(2)

    SoundEngine.stopVoicesByPrefix('loop-')

    expect(voices.has('live-kbd-0')).toBe(true)
    expect(voices.has('loop-0-4')).toBe(false)
    expect(loopVoice.oscs.every((o) => o.stop.mock.calls.length === 1)).toBe(true)
    expect(liveVoice.oscs.every((o) => o.stop.mock.calls.length === 0)).toBe(true)
  })

  it('stopVoicesByPrefix("live-") stops live held keys without cutting loop-* voices', () => {
    SoundEngine.startSustainedNote('live-pointer-2', 293.66, TEST_PARAMS)
    SoundEngine.startSustainedNote('loop-1-7', 392.0, TEST_PARAMS)

    const voices = (SoundEngine as unknown as { voices: Map<string, { oscs: FakeOsc[] }> }).voices
    const liveVoice = voices.get('live-pointer-2')!
    const loopVoice = voices.get('loop-1-7')!

    SoundEngine.stopVoicesByPrefix('live-')

    expect(voices.has('live-pointer-2')).toBe(false)
    expect(voices.has('loop-1-7')).toBe(true)
    expect(liveVoice.oscs.every((o) => o.stop.mock.calls.length === 1)).toBe(true)
    expect(loopVoice.oscs.every((o) => o.stop.mock.calls.length === 0)).toBe(true)
  })

  it('stopAllSustainedNotes() and setMuted(true) release all active voices', () => {
    SoundEngine.startSustainedNote('live-kbd-0', 261.63, TEST_PARAMS)
    SoundEngine.startSustainedNote('loop-0-4', 329.63, TEST_PARAMS)

    const voices = (SoundEngine as unknown as { voices: Map<string, { oscs: FakeOsc[] }> }).voices
    const allOscs = Array.from(voices.values()).flatMap((v) => v.oscs)

    SoundEngine.setMuted(true)

    expect(voices.size).toBe(0)
    expect(allOscs.every((o) => o.stop.mock.calls.length === 1)).toBe(true)
  })
})
