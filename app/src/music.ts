// Procedural tavern ambience — no audio files, no copyrighted material.
// Warm lute-like plucked arpeggio over a slow Am–F–C–G walk, a soft low
// drone, very quiet fireplace noise with rare crackles, and an occasional
// soft chime. Everything is synthesized with WebAudio at low volume.

export type TavernMusic = {
  stop: () => void
  suspend: () => void
  resume: () => void
}

const NOTE = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12)

// One bar each: root (bass), chord tones for the arpeggio (MIDI).
// A minor pentatonic colour throughout so nothing ever clashes.
const BARS: { root: number; tones: number[] }[] = [
  { root: 45, tones: [57, 60, 64, 67, 69, 67, 64, 60] }, // Am
  { root: 41, tones: [53, 57, 60, 64, 65, 64, 60, 57] }, // F
  { root: 48, tones: [55, 60, 64, 67, 72, 67, 64, 60] }, // C
  { root: 43, tones: [55, 59, 62, 67, 69, 67, 62, 59] }, // G
]
const STEP = 0.58 // seconds per arpeggio step — slow and unhurried
const CHIME_NOTES = [81, 84, 88, 91] // A5 C6 E6 G6, soft and rare

export function createTavernMusic(): TavernMusic | null {
  const Ctx = window.AudioContext || (window as any).webkitAudioContext
  if (!Ctx) return null
  const ctx: AudioContext = new Ctx()

  const master = ctx.createGain()
  master.gain.value = 0
  const warmth = ctx.createBiquadFilter()
  warmth.type = 'lowpass'; warmth.frequency.value = 5200
  master.connect(warmth); warmth.connect(ctx.destination)
  master.gain.linearRampToValueAtTime(0.055, ctx.currentTime + 2.5) // gentle fade-in

  // Short feedback delay = wooden-room warmth, kept subtle.
  const delay = ctx.createDelay(1); delay.delayTime.value = 0.29
  const delayGain = ctx.createGain(); delayGain.gain.value = 0.16
  const delayFilter = ctx.createBiquadFilter()
  delayFilter.type = 'lowpass'; delayFilter.frequency.value = 1800
  delay.connect(delayFilter); delayFilter.connect(delayGain); delayGain.connect(delay)
  delayGain.connect(master)

  const nodes: AudioNode[] = [master, warmth, delay, delayGain, delayFilter]
  let stopped = false

  // Lute-ish pluck: triangle body + faint octave harmonic, fast attack,
  // long exponential decay, slight random detune so it feels hand-played.
  const pluck = (midi: number, at: number, vol: number, dur = 2.2) => {
    const body = ctx.createOscillator(); body.type = 'triangle'
    body.frequency.value = NOTE(midi)
    body.detune.value = (Math.random() - 0.5) * 6
    const harm = ctx.createOscillator(); harm.type = 'sine'
    harm.frequency.value = NOTE(midi) * 2
    const g = ctx.createGain()
    g.gain.setValueAtTime(0, at)
    g.gain.linearRampToValueAtTime(vol, at + 0.012)
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur)
    const hg = ctx.createGain(); hg.gain.value = 0.18
    body.connect(g); harm.connect(hg); hg.connect(g)
    g.connect(master); g.connect(delay)
    body.start(at); harm.start(at); body.stop(at + dur + 0.1); harm.stop(at + dur + 0.1)
  }

  const bass = (midi: number, at: number) => {
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = NOTE(midi)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0, at)
    g.gain.linearRampToValueAtTime(0.32, at + 0.08)
    g.gain.exponentialRampToValueAtTime(0.0001, at + STEP * 8)
    o.connect(g); g.connect(master); o.start(at); o.stop(at + STEP * 8 + 0.1)
  }

  // Soft low drone: root + fifth, detuned pair, slow breathing LFO.
  const droneGain = ctx.createGain(); droneGain.gain.value = 0.05
  const droneFilter = ctx.createBiquadFilter()
  droneFilter.type = 'lowpass'; droneFilter.frequency.value = 320
  droneGain.connect(droneFilter); droneFilter.connect(master)
  ;[45, 52, 57].forEach((midi, i) => {
    const o = ctx.createOscillator(); o.type = 'sine'
    o.frequency.value = NOTE(midi); o.detune.value = i === 1 ? 4 : -3
    const g = ctx.createGain(); g.gain.value = i === 2 ? 0.35 : 0.6
    o.connect(g); g.connect(droneGain); o.start(); nodes.push(o, g)
  })
  const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07
  const lfoGain = ctx.createGain(); lfoGain.gain.value = 0.018
  lfo.connect(lfoGain); lfoGain.connect(droneGain.gain); lfo.start()
  nodes.push(droneGain, droneFilter, lfo, lfoGain)

  // Fireplace: looped brown noise through a low filter, barely audible,
  // plus rare soft crackles.
  const noiseLen = ctx.sampleRate * 4
  const noiseBuf = ctx.createBuffer(1, noiseLen, ctx.sampleRate)
  const data = noiseBuf.getChannelData(0)
  let last = 0
  for (let i = 0; i < noiseLen; i++) {
    const white = Math.random() * 2 - 1
    last = (last + 0.02 * white) / 1.02
    data[i] = last * 3.2
  }
  const fire = ctx.createBufferSource(); fire.buffer = noiseBuf; fire.loop = true
  const fireFilter = ctx.createBiquadFilter()
  fireFilter.type = 'lowpass'; fireFilter.frequency.value = 420
  const fireGain = ctx.createGain(); fireGain.gain.value = 0.05
  fire.connect(fireFilter); fireFilter.connect(fireGain); fireGain.connect(master)
  fire.start(); nodes.push(fire, fireFilter, fireGain)

  const crackle = () => {
    if (stopped) return
    const at = ctx.currentTime + 0.05
    const src = ctx.createBufferSource(); src.buffer = noiseBuf
    src.playbackRate.value = 2.5 + Math.random() * 2
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'
    f.frequency.value = 900 + Math.random() * 1400; f.Q.value = 6
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.12 + Math.random() * 0.1, at)
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.05 + Math.random() * 0.06)
    src.connect(f); f.connect(g); g.connect(master)
    src.start(at, Math.random() * 3); src.stop(at + 0.2)
    crackleTimer = window.setTimeout(crackle, 900 + Math.random() * 3800)
  }
  let crackleTimer = window.setTimeout(crackle, 1500)

  // Occasional soft chime, long decay, never loud.
  const chime = () => {
    if (stopped) return
    const at = ctx.currentTime + 0.05
    const midi = CHIME_NOTES[Math.floor(Math.random() * CHIME_NOTES.length)]
    ;[1, 2.76].forEach((mult, i) => {
      const o = ctx.createOscillator(); o.type = 'sine'
      o.frequency.value = NOTE(midi) * mult
      const g = ctx.createGain()
      g.gain.setValueAtTime(i === 0 ? 0.07 : 0.018, at)
      g.gain.exponentialRampToValueAtTime(0.0001, at + 4.5)
      o.connect(g); g.connect(master); g.connect(delay)
      o.start(at); o.stop(at + 4.6)
    })
    chimeTimer = window.setTimeout(chime, 16000 + Math.random() * 14000)
  }
  let chimeTimer = window.setTimeout(chime, 9000 + Math.random() * 6000)

  // Lookahead scheduler: seamless loop, humanised timing/velocity.
  let step = 0
  let nextAt = ctx.currentTime + 0.15
  const schedule = () => {
    while (nextAt < ctx.currentTime + 0.7) {
      const bar = BARS[Math.floor(step / 8) % BARS.length]
      const inBar = step % 8
      const at = nextAt + (Math.random() - 0.5) * 0.02
      if (inBar === 0) bass(bar.root, at)
      if (inBar === 4) bass(bar.root + 7, at)
      // Occasional rest keeps it breathing instead of mechanical.
      if (!(inBar === 7 && Math.random() < 0.45)) {
        pluck(bar.tones[inBar], at, 0.34 + Math.random() * 0.12)
      }
      // Soft harmony a third below on the downbeats.
      if (inBar === 0 || inBar === 4) pluck(bar.tones[inBar] - 4, at + 0.01, 0.13, 2.8)
      step++; nextAt += STEP
    }
  }
  schedule()
  const timer = window.setInterval(schedule, 250)

  return {
    stop: () => {
      stopped = true
      window.clearInterval(timer)
      window.clearTimeout(crackleTimer)
      window.clearTimeout(chimeTimer)
      master.gain.cancelScheduledValues(ctx.currentTime)
      master.gain.setValueAtTime(master.gain.value, ctx.currentTime)
      master.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.6)
      window.setTimeout(() => {
        nodes.forEach((n) => { try { (n as OscillatorNode).stop?.() } catch {} try { n.disconnect() } catch {} })
        ctx.close().catch(() => {})
      }, 700)
    },
    suspend: () => { ctx.suspend().catch(() => {}) },
    resume: () => { ctx.resume().catch(() => {}) },
  }
}
