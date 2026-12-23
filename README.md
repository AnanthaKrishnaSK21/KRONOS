# KRONOS-09

**`UNIT-09 // REV 4.2`** — A dark-mode, neo-skeuomorphic modular DSP synthesizer and tactile control console built with React, TypeScript, Tailwind CSS, Motion, Lenis, and the Web Audio API.

No external audio samples or backend required. Every dial, fader, switch, key, pad, and reorderable DSP block is wired directly to a real-time Web Audio graph with lookahead scheduling.

---

## Features

### Interactive Hardware Rack
- **Magnetic 3D Hero Console (`MOD-01`)** — Real-time cursor-driven 3D tilt with dynamic specular sheen, dual **Scope / Logarithmic FFT Spectrum Analyzer** (`fftSize: 2048`, 32 averaged bands), **14-segment ballistic VU peak meter**, and live OLED readouts (`TEMPO`, `DRIVE`, `VOICES`, and real `AudioContext.sampleRate`).
- **Rotary Knob Bank (`MOD-02A`)** — Draggable knurled dials (`CUTOFF`, `RESONANCE`, `DETUNE`, `DRIVE`) with LED arc rings, audio detent ticks, scroll wheel support, **Shift+Drag** fine tuning (`0.25×`), and **double-click** reset.
- **Channel Fader Mixer (`MOD-02B`)** — Vertical faders (`OSC A`, `OSC B`, `SUB`, `NOISE`, `ECHO`) plus a spring-loaded **`BEND`** wheel (`±2` semitones across held and new notes).
- **System Bus Switches (`MOD-02C`)** — Tactile toggle switches for `ANALOG DRIFT` (per-oscillator random detune), `COMPACT PADS`, `X-RAY OVERLAY` (blueprint wireframe mode), and `AUDIO MUTE`.
- **Polyphonic Keybed (`MOD-02D`)** — 15-key tactile keyboard (`C`–`D`) with **`OCT 0–8`** full MIDI range, QWERTY mapping (`A–L`, `W E T Y U O`), **hold-to-sustain**, **hold-and-slide glissando** (mouse & touch), blur/tab-switch release protection, and a built-in **Rec / Play Loop** tape recorder with a DOM-ref progress bar (zero per-frame React state updates).
- **16-Step Pattern Sequencer (`MOD-03`)** — 4-track (`KICK`, `SNARE`, `HI-HAT`, `BASS`) × 16-step matrix driven by an `AudioContext.currentTime` lookahead scheduler (`120ms` window, `25ms` poll). Always starts on step 1, supports live BPM changes (`70–180`) without skipping or restarting steps, and cancels already-scheduled notes on stop.
- **Reorderable DSP Signal Chain (`MOD-04`)** — Drag-to-reorder effects dock (`BITCRUSH`, `CHORUS`, `TAPE DELAY`, `LP FILTER`) with per-module bypass. Rewiring happens only when order or bypass actually changes, with a short gain fade when unmuted.
- **Preset Cartridge Deck (`MOD-05`)** — Swipeable / arrow-navigable carousel with 6 factory patches (`Berlin Dub`, `Sub Harmonic`, `Glass Arp`, `Acid 303`, `Tape Drone`, `Modular Kick`).
- **Guarded Safety Overdrive (`MOD-06`)** — Flip-open hazard cover hiding a hold-to-charge crimson button that toggles `+40%` harmonic saturation and switches the CRT trace to crimson.

### Visual & Ergonomic Details
- **Switchable Phosphor Accents** — `AMB` (`#FF6B2B`), `CYN` (`#00F0FF`), and `VLT` (`#B8FF00`) via CSS custom properties and a shared-element `layoutId` pill selector.
- **Obsidian Neo-Skeuomorphism** — Matte `#0B0C0E` chassis with SVG grain overlay, brushed-metal bevels, recessed wells, corner screws, ventilation louvers, frosted scanline CRT glass, and `1U–6U` desktop rack rails.
- **Precision Custom Cursor** — Context-aware magnetic crosshair reticle on desktop fine pointers showing action labels (`ROTATE`, `SLIDE`, `DRAG`, `FLIP`, `HOLD`, `REC`, `LOOP`), automatically disabled on touch devices and reduced-motion preferences.
- **Patch Utilities** — Undo stack (`UNDO`), clipboard JSON export (`JSON`), `INIT` reset, `MUTATE PATCH`, and a keyboard shortcuts overlay (`?`).

---

## Audio Signal Path

```text
[Synth Voices / Drums / Overdrive]
        │
        ▼
    inputBus
        │
        ▼
┌─────────────────────────────────────────────┐
│ Reorderable / Bypassable DSP Chain          │
│ (BITCRUSH · CHORUS · TAPE DELAY · LP FILTER)│
└─────────────────────────────────────────────┘
        │
        ▼
   masterGain (0.72 / muted 0, short fade on rewire)
        │
        ▼
  masterLimiter (FIXED brickwall: -1.5 dB, 20:1)
        │
        ▼
     analyser (fftSize: 2048, RMS VU + FFT)
        │
        ▼
  ctx.destination
```

UI foley (clicks, detents, toggles, charge ticks) routes directly to `masterGain`, bypassing the movable FX chain while remaining protected by `masterLimiter`.

---

## Keyboard Shortcuts

| Key | Action |
| --- | --- |
| `Space` | Run / Stop 16-step sequencer |
| `A – L` | Play white keys |
| `W E T Y U O` | Play sharp / flat keys |
| `Z` / `Shift+X` | Shift octave down / up (`OCT 0–8`) |
| `C` | Audition chord (A min 7) |
| `R` | Mutate synth patch |
| `M` | Mute / Unmute master audio |
| `X` | Toggle X-Ray Blueprint overlay |
| `Shift + Drag` | Fine-tune rotary knob (`0.25×`) |
| `Double-Click` | Reset rotary knob to default |
| `?` | Toggle shortcuts modal |

---

## Getting Started

```bash
git clone https://github.com/AnanthaKrishnaSK21/KRONOS.git
cd KRONOS
npm install
npm run dev
```

### Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start local Vite dev server |
| `npm run build` | Type-check (`tsc -b`) and build production bundle |
| `npm run lint` | Run `oxlint` across the codebase |
| `npm test` | Run Vitest unit tests (`SoundEngine` & `LookaheadScheduler`) |
| `npm run preview` | Preview the production build locally |

---

## Project Structure

```text
src/
├── App.tsx                         # Main state store, rack layout, sequencer wiring, shortcuts, patch I/O
├── index.css                       # Tailwind v4 + Obsidian Neo-Skeuomorphism design tokens & utilities
├── main.tsx                        # React entry point
├── utils/
│   ├── SoundEngine.ts              # Singleton Web Audio engine, DSP chain, voices, drums, analyser
│   ├── SoundEngine.test.ts         # Voice release, scheduling, bend, mute rewire & FFT tests
│   ├── LookaheadScheduler.ts       # Pure AudioContext.currentTime lookahead step scheduler
│   ├── LookaheadScheduler.test.ts  # Start-on-step-1, live BPM change, cancel & visual sync tests
│   └── springs.ts                  # Shared Motion spring physics presets
└── components/
    ├── HeroConsole.tsx             # 3D tilt console, SCOPE/FFT canvas, VU meter & OLED readouts
    ├── RotaryKnob.tsx              # Draggable dial w/ LED arc, Shift fine-tune & dbl-click reset
    ├── ChannelFader.tsx            # Vertical mixer fader & spring-return BEND wheel
    ├── ToggleSwitch.tsx            # Tactile sliding toggle switch
    ├── SynthKeyboard.tsx           # 15-key polyphonic keybed, OCT 0–8, glissando & loop recorder
    ├── StepSequencer.tsx           # 4×16 drum/bass pattern sequencer
    ├── DspModuleDock.tsx           # Drag-to-reorder DSP signal chain dock
    ├── PresetDeck.tsx              # Swipeable preset cartridge carousel
    ├── OverdriveButton.tsx         # Guarded safety cover & hold-to-charge Overdrive button
    ├── CustomCursor.tsx            # Magnetic crosshair reticle cursor
    ├── HardwareChrome.tsx          # CornerScrews & ModuleHeader primitives
    └── ShortcutHUD.tsx             # Keyboard shortcuts modal overlay
```

---

## Tech Stack

- **React 19** + **TypeScript**
- **Vite 8**
- **Tailwind CSS v4** (`@tailwindcss/vite`)
- **Motion** (`motion/react`)
- **Lenis** smooth scrolling
- **Lucide React** icons
- **Web Audio API** (native, zero external audio assets)
- **Vitest** + **Oxlint**

---

## License

Private / personal project. Add a license file if you plan to distribute or accept contributions.
