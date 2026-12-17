const SFX_STORAGE_KEY = 'ps99flip_sfx_muted';

let audioCtx: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;
let mutedState = false;

try {
  mutedState = window.localStorage.getItem(SFX_STORAGE_KEY) === '1';
} catch {
  mutedState = false;
}

function getAudioContext(): AudioContext | null {
  if (mutedState || typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    try {
      audioCtx = new Ctx();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) {
    return noiseBuffer;
  }
  const length = Math.floor(ctx.sampleRate * 0.25);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBuffer = buffer;
  return buffer;
}

function synthTone(options: {
  freq: number;
  freqEnd?: number;
  durationSec: number;
  type?: OscillatorType;
  gainPeak?: number;
  delaySec?: number;
  attackSec?: number;
  filterHz?: number;
  filterType?: BiquadFilterType;
}): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const start = ctx.currentTime + (options.delaySec || 0);
    const attack = options.attackSec ?? 0.008;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = options.type || 'triangle';
    osc.frequency.setValueAtTime(options.freq, start);
    if (options.freqEnd !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(24, options.freqEnd),
        start + options.durationSec
      );
    }

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(options.gainPeak ?? 0.055, start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + options.durationSec);

    if (options.filterHz) {
      const filter = ctx.createBiquadFilter();
      filter.type = options.filterType || 'lowpass';
      filter.frequency.setValueAtTime(options.filterHz, start);
      osc.connect(filter);
      filter.connect(gain);
    } else {
      osc.connect(gain);
    }

    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + options.durationSec + 0.03);
  } catch {
    // Ignore Web Audio errors when autoplay is blocked
  }
}

function synthNoiseBurst(options: {
  durationSec: number;
  filterHz: number;
  q?: number;
  gainPeak: number;
  delaySec?: number;
  filterType?: BiquadFilterType;
}): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const start = ctx.currentTime + (options.delaySec || 0);
    const src = ctx.createBufferSource();
    src.buffer = getNoiseBuffer(ctx);

    const filter = ctx.createBiquadFilter();
    filter.type = options.filterType || 'bandpass';
    filter.frequency.setValueAtTime(options.filterHz, start);
    filter.Q.setValueAtTime(options.q ?? 2.4, start);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(options.gainPeak, start + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + options.durationSec);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(start);
    src.stop(start + options.durationSec + 0.02);
  } catch {
    // Ignore Web Audio errors
  }
}

export function isSfxMuted(): boolean {
  return mutedState;
}

export function setSfxMuted(next: boolean): boolean {
  mutedState = next;
  try {
    window.localStorage.setItem(SFX_STORAGE_KEY, next ? '1' : '0');
  } catch {
    // Ignore storage errors
  }
  if (!next) {
    playClick();
  }
  return mutedState;
}

/** Tactile mechanical switch click + subtle warm body */
export function playClick(): void {
  synthNoiseBurst({ durationSec: 0.025, filterHz: 2600, q: 1.8, gainPeak: 0.032 });
  synthTone({ freq: 880, freqEnd: 460, durationSec: 0.038, type: 'triangle', gainPeak: 0.042, attackSec: 0.003 });
  synthTone({ freq: 240, freqEnd: 160, durationSec: 0.032, type: 'sine', gainPeak: 0.03, attackSec: 0.003 });
}

/** Metallic harmonic ping that climbs in pitch during coinflip & jackpot spins */
export function playCoinTick(pitchBoost = 0): void {
  const base = 920 + Math.min(pitchBoost, 10) * 65;
  synthTone({ freq: base, freqEnd: base * 1.24, durationSec: 0.05, type: 'sine', gainPeak: 0.042, attackSec: 0.003 });
  synthTone({ freq: base * 2.02, freqEnd: base * 2.4, durationSec: 0.04, type: 'triangle', gainPeak: 0.02, attackSec: 0.003 });
}

/** Multi-tap ivory & felt dice clatter for Dice Duels auto-rolls */
export function playDiceClatter(): void {
  const taps = [
    { delay: 0, filterHz: 1450, bodyFreq: 210, snapFreq: 480 },
    { delay: 0.065, filterHz: 1850, bodyFreq: 260, snapFreq: 560 },
    { delay: 0.135, filterHz: 1600, bodyFreq: 230, snapFreq: 520 },
    { delay: 0.215, filterHz: 2150, bodyFreq: 310, snapFreq: 690 },
  ];
  for (const t of taps) {
    synthNoiseBurst({
      delaySec: t.delay,
      durationSec: 0.038,
      filterHz: t.filterHz,
      q: 3.2,
      gainPeak: 0.052,
    });
    synthTone({
      delaySec: t.delay,
      freq: t.bodyFreq,
      freqEnd: t.bodyFreq * 0.65,
      durationSec: 0.05,
      type: 'triangle',
      gainPeak: 0.045,
      filterHz: 900,
    });
    synthTone({
      delaySec: t.delay + 0.005,
      freq: t.snapFreq,
      freqEnd: t.snapFreq * 1.18,
      durationSec: 0.035,
      type: 'sine',
      gainPeak: 0.025,
    });
  }
}

/** Crystalline major-9 chime for linking accounts, deposits, or confirmations */
export function playSuccessChime(): void {
  const notes = [587.33, 739.99, 880, 1174.66]; // D5 - F#5 - A5 - D6
  notes.forEach((freq, i) => {
    const delay = i * 0.065;
    synthTone({
      delaySec: delay,
      freq,
      durationSec: i === notes.length - 1 ? 0.34 : 0.18,
      type: 'sine',
      gainPeak: 0.052,
      attackSec: 0.008,
    });
    synthTone({
      delaySec: delay,
      freq: freq * 2,
      durationSec: 0.14,
      type: 'triangle',
      gainPeak: 0.016,
      attackSec: 0.006,
    });
  });
}

/** Sparkling gem cascade for Owner Test Bot grants & promo redemptions */
export function playGemGrant(): void {
  const arpeggio = [659.25, 830.61, 987.77, 1318.51, 1661.22]; // E5 major + sparkle
  arpeggio.forEach((freq, idx) => {
    const delay = idx * 0.05;
    synthTone({
      delaySec: delay,
      freq,
      durationSec: 0.24,
      type: 'sine',
      gainPeak: 0.05,
      attackSec: 0.005,
    });
    synthTone({
      delaySec: delay + 0.01,
      freq: freq * 1.5,
      durationSec: 0.16,
      type: 'triangle',
      gainPeak: 0.018,
      attackSec: 0.005,
    });
  });
}

/** Chordal PvP victory fanfare with bright harmonic shimmer */
export function playWinFanfare(): void {
  const fanfare = [
    { freq: 523.25, delay: 0, dur: 0.16 }, // C5
    { freq: 659.25, delay: 0.08, dur: 0.16 }, // E5
    { freq: 783.99, delay: 0.16, dur: 0.18 }, // G5
    { freq: 1046.5, delay: 0.25, dur: 0.44 }, // C6
    { freq: 1318.51, delay: 0.27, dur: 0.42 }, // E6
    { freq: 1567.98, delay: 0.3, dur: 0.4 }, // G6
  ];
  for (const n of fanfare) {
    synthTone({
      delaySec: n.delay,
      freq: n.freq,
      durationSec: n.dur,
      type: 'triangle',
      gainPeak: 0.052,
      attackSec: 0.008,
      filterHz: 3200,
    });
    synthTone({
      delaySec: n.delay,
      freq: n.freq * 0.5,
      durationSec: n.dur,
      type: 'sine',
      gainPeak: 0.03,
      attackSec: 0.01,
    });
  }
}

/** Subtle weighted low sub drop for match losses */
export function playLossThud(): void {
  synthTone({
    freq: 196,
    freqEnd: 92,
    durationSec: 0.24,
    type: 'triangle',
    gainPeak: 0.055,
    filterHz: 520,
  });
  synthTone({
    delaySec: 0.09,
    freq: 138,
    freqEnd: 68,
    durationSec: 0.28,
    type: 'sine',
    gainPeak: 0.05,
  });
}
