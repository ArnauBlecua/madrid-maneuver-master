// Synthesized car sound (Web Audio): engine following rpm and load, tyre roll and squeal,
// wind, horn, crash thumps and a quiet city bed. Browser-only; created on the first user gesture.
// One graph: sources -> sfx bus -> master -> limiter -> destination (+ analyser for level checks).

export interface CarSoundState {
  active: boolean; // driving (not menu, not paused)
  engineOn: boolean;
  rpm: number;
  throttle: number; // 0..1
  speed: number; // m/s (absolute)
  latAcc: number; // m/s²
  longAcc: number; // m/s²
  braking: boolean;
  horn: boolean;
  inside: boolean; // first-person camera: muffled outside sounds, louder engine
  impact: number; // m/s of speed lost suddenly this frame
}

export const SOUND = {
  MASTER: 0.8,
  ENGINE: 0.32,
  ROAD: 0.12,
  WIND: 0.22,
  SQUEAL: 0.18,
  HORN: 0.22,
  CITY: 0.035,
  SQUEAL_LAT: 5.5, // m/s² of lateral acceleration where tyres start to squeal
  SQUEAL_BRAKE: 6.5, // m/s² of deceleration where tyres start to squeal
};

function noiseBuffer(ctx: AudioContext, seconds = 2) {
  const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
  const d = buf.getChannelData(0);
  let b = 0;
  for (let i = 0; i < d.length; i++) {
    // slightly pink: smoother than pure white noise
    b = 0.97 * b + 0.03 * (Math.random() * 2 - 1);
    d[i] = (Math.random() * 2 - 1) * 0.5 + b * 4;
  }
  return buf;
}

export class CarAudio {
  readonly ctx: AudioContext;
  private master: GainNode;
  private analyser: AnalyserNode;
  private engineOsc: OscillatorNode[] = [];
  private engineFilter: BiquadFilterNode;
  private engineGain: GainNode;
  private rumbleGain: GainNode;
  private roadGain: GainNode;
  private windGain: GainNode;
  private windFilter: BiquadFilterNode;
  private squealGain: GainNode;
  private hornGain: GainNode;
  private cityGain: GainNode;
  private outsideFilter: BiquadFilterNode;
  private noise: AudioBuffer;
  private levelBuf = new Float32Array(1024);

  constructor() {
    const ctx = new AudioContext();
    this.ctx = ctx;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.2;
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    this.master.connect(limiter).connect(ctx.destination);
    limiter.connect(this.analyser);
    this.noise = noiseBuffer(ctx);

    // sounds coming from outside the cabin go through a filter that closes when the camera is inside
    this.outsideFilter = ctx.createBiquadFilter();
    this.outsideFilter.type = "lowpass";
    this.outsideFilter.frequency.value = 12000;
    this.outsideFilter.connect(this.master);

    // engine: firing-frequency sawtooth + octave square + sub sine through a load-dependent low-pass
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = "lowpass";
    this.engineFilter.Q.value = 1.2;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineFilter.connect(this.engineGain).connect(this.master);
    const types: OscillatorType[] = ["sawtooth", "square", "sine"];
    const mix = [0.5, 0.18, 0.6];
    types.forEach((t, i) => {
      const o = ctx.createOscillator();
      o.type = t;
      const g = ctx.createGain();
      g.gain.value = mix[i]!;
      o.connect(g).connect(this.engineFilter);
      o.start();
      this.engineOsc.push(o);
    });
    // engine rumble (combustion noise)
    this.rumbleGain = this.noiseVoice(180, "lowpass", 0.7, this.master);
    // tyre roll on asphalt
    this.roadGain = this.noiseVoice(420, "lowpass", 0.5, this.outsideFilter);
    // wind
    this.windFilter = ctx.createBiquadFilter();
    this.windGain = this.noiseVoice(700, "bandpass", 0.6, this.outsideFilter, this.windFilter);
    // tyre squeal: narrow resonant band
    this.squealGain = this.noiseVoice(2300, "bandpass", 14, this.outsideFilter);
    // city bed
    this.cityGain = this.noiseVoice(500, "lowpass", 0.4, this.outsideFilter);
    // horn: two detuned square waves (typical dual-tone car horn)
    this.hornGain = ctx.createGain();
    this.hornGain.gain.value = 0;
    const hornFilter = ctx.createBiquadFilter();
    hornFilter.type = "bandpass";
    hornFilter.frequency.value = 900;
    hornFilter.Q.value = 0.8;
    hornFilter.connect(this.hornGain).connect(this.master);
    for (const f of [415, 520]) {
      const o = ctx.createOscillator();
      o.type = "square";
      o.frequency.value = f;
      o.connect(hornFilter);
      o.start();
    }
  }

  private noiseVoice(freq: number, type: BiquadFilterType, q: number, dest: AudioNode, filter?: BiquadFilterNode) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    src.playbackRate.value = 0.9 + Math.random() * 0.2;
    const f = filter ?? this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.value = 0;
    src.connect(f).connect(g).connect(dest);
    src.start();
    return g;
  }

  resume() {
    if (this.ctx.state === "suspended") void this.ctx.resume();
  }

  private set(p: AudioParam, v: number, tc = 0.06) {
    p.setTargetAtTime(v, this.ctx.currentTime, tc);
  }

  update(s: CarSoundState, muted: boolean) {
    const on = s.active && !muted;
    this.set(this.master.gain, on ? SOUND.MASTER : 0, 0.15);
    if (!on) return;
    const rpm = s.engineOn ? Math.max(0, s.rpm) : 0;
    const fire = rpm / 30; // 4-cylinder four-stroke: two firings per revolution
    const load = s.engineOn ? 0.35 + 0.65 * s.throttle : 0;
    if (this.engineOsc[0]) this.set(this.engineOsc[0].frequency, Math.max(20, fire), 0.03);
    if (this.engineOsc[1]) this.set(this.engineOsc[1].frequency, Math.max(20, fire * 2), 0.03);
    if (this.engineOsc[2]) this.set(this.engineOsc[2].frequency, Math.max(15, fire / 2), 0.03);
    this.set(this.engineFilter.frequency, 220 + rpm * 0.22 + s.throttle * 1400, 0.05);
    const engineVol = s.engineOn ? SOUND.ENGINE * (0.45 + 0.55 * load) * (s.inside ? 1.15 : 0.85) : 0;
    this.set(this.engineGain.gain, engineVol, 0.05);
    this.set(this.rumbleGain.gain, s.engineOn ? 0.05 + 0.12 * load * (rpm / 6000) : 0, 0.08);

    const v = s.speed;
    this.set(this.roadGain.gain, Math.min(1, v / 25) * SOUND.ROAD, 0.1);
    this.set(this.windGain.gain, Math.min(1, (v / 33) ** 2) * SOUND.WIND, 0.2);
    this.set(this.windFilter.frequency, 400 + v * 30, 0.2);
    const lat = Math.max(0, Math.abs(s.latAcc) - SOUND.SQUEAL_LAT) / 4;
    const brake = s.braking ? Math.max(0, -s.longAcc - SOUND.SQUEAL_BRAKE) / 3 : 0;
    this.set(this.squealGain.gain, v > 3 ? Math.min(1, Math.max(lat, brake)) * SOUND.SQUEAL : 0, 0.05);
    this.set(this.hornGain.gain, s.horn ? SOUND.HORN : 0, 0.015);
    this.set(this.cityGain.gain, SOUND.CITY, 0.5);
    this.set(this.outsideFilter.frequency, s.inside ? 1800 : 12000, 0.2);
    if (s.impact > 2.5) this.thump(Math.min(1, s.impact / 10));
  }

  private nextBeep = 0;
  private tone: OscillatorNode | null = null;
  /** Parking-sensor beeps: faster as `dist` (m) shrinks, continuous under 0.3 m; null = silent. */
  sensor(dist: number | null) {
    const t = this.ctx.currentTime;
    if (dist !== null && dist < 0.3) {
      if (!this.tone) {
        const o = this.ctx.createOscillator();
        o.frequency.value = 2100;
        const g = this.ctx.createGain();
        g.gain.value = 0.07;
        o.connect(g).connect(this.master);
        o.start();
        this.tone = o;
      }
      return;
    }
    if (this.tone) {
      this.tone.stop();
      this.tone = null;
    }
    if (dist === null || t < this.nextBeep) return;
    const o = this.ctx.createOscillator();
    o.frequency.value = 2100;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.08, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + 0.08);
    this.nextBeep = t + 0.12 + Math.min(1, dist / 2.5) * 0.6;
  }

  /** Short low thud for collisions. */
  thump(strength: number) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = 260;
    const g = this.ctx.createGain();
    const t = this.ctx.currentTime;
    g.gain.setValueAtTime(0.9 * strength, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    src.connect(f).connect(g).connect(this.master);
    src.start(t);
    src.stop(t + 0.4);
  }

  /** Peak and RMS of the master output (for automated level checks). */
  levels() {
    this.analyser.getFloatTimeDomainData(this.levelBuf);
    let peak = 0;
    let sum = 0;
    for (const x of this.levelBuf) {
      peak = Math.max(peak, Math.abs(x));
      sum += x * x;
    }
    return { peak, rms: Math.sqrt(sum / this.levelBuf.length), state: this.ctx.state };
  }
}

let instance: CarAudio | null = null;
/** Creates (on a user gesture) or resumes the shared car audio. */
export function ensureCarAudio(): CarAudio | null {
  if (typeof window === "undefined" || !("AudioContext" in window)) return null;
  if (!instance) instance = new CarAudio();
  instance.resume();
  return instance;
}
export function carAudio() {
  return instance;
}
