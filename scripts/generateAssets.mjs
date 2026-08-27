/**
 * Regenerates the app's non-code assets: two short sound effects and the
 * confetti animation.
 *
 * They are generated rather than downloaded so the repository stays
 * self-contained, the licences stay unambiguous, and the "cheerful chime" can
 * be re-tuned by editing numbers instead of opening an audio editor.
 *
 *   node scripts/generateAssets.mjs
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const assets = join(here, '..', 'assets');

const SAMPLE_RATE = 22050;

/** Wraps mono 16-bit PCM samples in a RIFF/WAVE container. */
function encodeWav(samples) {
  const dataBytes = samples.length * 2;
  const buffer = Buffer.alloc(44 + dataBytes);

  buffer.write('RIFF', 0, 'ascii');
  buffer.writeUInt32LE(36 + dataBytes, 4);
  buffer.write('WAVE', 8, 'ascii');
  buffer.write('fmt ', 12, 'ascii');
  buffer.writeUInt32LE(16, 16); // PCM header size
  buffer.writeUInt16LE(1, 20); // format: PCM
  buffer.writeUInt16LE(1, 22); // channels: mono
  buffer.writeUInt32LE(SAMPLE_RATE, 24);
  buffer.writeUInt32LE(SAMPLE_RATE * 2, 28); // byte rate
  buffer.writeUInt16LE(2, 32); // block align
  buffer.writeUInt16LE(16, 34); // bits per sample
  buffer.write('data', 36, 'ascii');
  buffer.writeUInt32LE(dataBytes, 40);

  for (let i = 0; i < samples.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    buffer.writeInt16LE(Math.round(clamped * 32767), 44 + i * 2);
  }
  return buffer;
}

/** Adds a plucked, bell-like note into an existing sample buffer. */
function addNote(samples, { frequency, startSeconds, durationSeconds, gain, decay }) {
  const start = Math.floor(startSeconds * SAMPLE_RATE);
  const length = Math.floor(durationSeconds * SAMPLE_RATE);

  for (let i = 0; i < length; i += 1) {
    const index = start + i;
    if (index >= samples.length) break;
    const t = i / SAMPLE_RATE;
    // A tiny attack ramp keeps the note from clicking on the first sample.
    const attack = Math.min(1, t / 0.006);
    const envelope = attack * Math.exp(-decay * t);
    const fundamental = Math.sin(2 * Math.PI * frequency * t);
    const shimmer = 0.28 * Math.sin(2 * Math.PI * frequency * 2 * t);
    samples[index] += gain * envelope * (fundamental + shimmer);
  }
}

/** A rising four-note arpeggio: the "you got it" sound. */
function buildChime() {
  const samples = new Float32Array(Math.floor(1.25 * SAMPLE_RATE));
  const notes = [523.25, 659.25, 783.99, 1046.5]; // C5 E5 G5 C6

  notes.forEach((frequency, i) => {
    addNote(samples, {
      frequency,
      startSeconds: i * 0.085,
      durationSeconds: 1.2 - i * 0.085,
      gain: 0.34,
      decay: 4.2,
    });
  });

  return samples;
}

/** A soft, low "boop": a nudge, never a buzzer. */
function buildBoop() {
  const samples = new Float32Array(Math.floor(0.22 * SAMPLE_RATE));

  for (let i = 0; i < samples.length; i += 1) {
    const t = i / SAMPLE_RATE;
    const attack = Math.min(1, t / 0.01);
    const envelope = attack * Math.exp(-11 * t);
    // A gentle downward glide reads as "not quite" rather than "wrong".
    const frequency = 330 - 90 * (t / 0.22);
    samples[i] = 0.5 * envelope * Math.sin(2 * Math.PI * frequency * t);
  }

  return samples;
}

const CONFETTI_COLORS = [
  [0.231, 0.51, 0.965], // primary blue
  [0.133, 0.773, 0.369], // success green
  [0.976, 0.451, 0.086], // warm orange
  [0.984, 0.749, 0.141], // sunny yellow
  [0.914, 0.318, 0.612], // pink
];

const CONFETTI_WIDTH = 400;
const CONFETTI_HEIGHT = 800;
const CONFETTI_FRAMES = 90;
const CONFETTI_PIECES = 42;

/** Deterministic RNG so regenerating the asset does not churn the diff. */
function makeRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const EASE_OUT = { i: { x: [0.2], y: [1] }, o: { x: [0.4], y: [0] } };
const EASE_OUT_2D = { i: { x: 0.2, y: 1 }, o: { x: 0.4, y: 0 } };

function confettiLayer(index, rng) {
  const color = CONFETTI_COLORS[index % CONFETTI_COLORS.length];
  const startX = 20 + rng() * (CONFETTI_WIDTH - 40);
  const driftX = startX + (rng() - 0.5) * 160;
  const startY = -60 - rng() * 220;
  const delay = Math.floor(rng() * 22);
  const fallFrames = 46 + Math.floor(rng() * 26);
  const endFrame = Math.min(CONFETTI_FRAMES, delay + fallFrames);
  const spin = (rng() < 0.5 ? -1 : 1) * (360 + Math.floor(rng() * 540));
  const width = 8 + Math.round(rng() * 8);
  const height = 12 + Math.round(rng() * 12);

  return {
    ddd: 0,
    ind: index + 1,
    ty: 4,
    nm: `confetti-${index + 1}`,
    sr: 1,
    ks: {
      o: {
        a: 1,
        k: [
          { t: delay, s: [0], ...EASE_OUT },
          { t: delay + 6, s: [100], ...EASE_OUT },
          { t: Math.max(delay + 7, endFrame - 12), s: [100], ...EASE_OUT },
          { t: endFrame, s: [0] },
        ],
      },
      r: {
        a: 1,
        k: [
          { t: delay, s: [0], ...EASE_OUT },
          { t: endFrame, s: [spin] },
        ],
      },
      p: {
        a: 1,
        k: [
          { t: delay, s: [startX, startY], ...EASE_OUT_2D },
          { t: endFrame, s: [driftX, CONFETTI_HEIGHT + 80] },
        ],
      },
      a: { a: 0, k: [0, 0] },
      s: { a: 0, k: [100, 100] },
    },
    ao: 0,
    shapes: [
      {
        ty: 'gr',
        nm: 'piece',
        it: [
          {
            ty: 'rc',
            d: 1,
            nm: 'rect',
            s: { a: 0, k: [width, height] },
            p: { a: 0, k: [0, 0] },
            r: { a: 0, k: 2 },
          },
          {
            ty: 'fl',
            nm: 'fill',
            c: { a: 0, k: [...color, 1] },
            o: { a: 0, k: 100 },
            r: 1,
          },
          {
            ty: 'tr',
            nm: 'transform',
            p: { a: 0, k: [0, 0] },
            a: { a: 0, k: [0, 0] },
            s: { a: 0, k: [100, 100] },
            r: { a: 0, k: 0 },
            o: { a: 0, k: 100 },
          },
        ],
      },
    ],
    ip: 0,
    op: CONFETTI_FRAMES,
    st: 0,
    bm: 0,
  };
}

function buildConfetti() {
  const rng = makeRng(20240527);
  return {
    v: '5.7.4',
    fr: 30,
    ip: 0,
    op: CONFETTI_FRAMES,
    w: CONFETTI_WIDTH,
    h: CONFETTI_HEIGHT,
    nm: 'daily-discovery-confetti',
    ddd: 0,
    assets: [],
    layers: Array.from({ length: CONFETTI_PIECES }, (_, i) => confettiLayer(i, rng)),
    markers: [],
  };
}

const LOADING_FRAMES = 60;
const LOADING_SIZE = 240;
const DOT_COLORS = [
  [0.231, 0.51, 0.965],
  [0.133, 0.773, 0.369],
  [0.976, 0.451, 0.086],
];

/** One bouncing dot in the loading animation. */
function loadingDot(index) {
  const color = DOT_COLORS[index % DOT_COLORS.length];
  const x = LOADING_SIZE / 2 + (index - 1) * 56;
  const restY = LOADING_SIZE / 2 + 20;
  const topY = restY - 46;
  // Keyframes must run forwards, so each dot's hop is written at its own place
  // in the cycle rather than shifted after the fact.
  const keys = [
    { t: 0, s: [x, index === 0 ? topY : restY] },
    { t: 20, s: [x, index === 1 ? topY : restY] },
    { t: 40, s: [x, index === 2 ? topY : restY] },
    { t: LOADING_FRAMES, s: [x, index === 0 ? topY : restY] },
  ];

  return {
    ddd: 0,
    ind: index + 1,
    ty: 4,
    nm: `dot-${index + 1}`,
    sr: 1,
    ks: {
      o: { a: 0, k: 100 },
      r: { a: 0, k: 0 },
      p: {
        a: 1,
        k: keys.map((key, i) =>
          i === keys.length - 1 ? key : { ...key, ...EASE_OUT_2D },
        ),
      },
      a: { a: 0, k: [0, 0] },
      s: { a: 0, k: [100, 100] },
    },
    ao: 0,
    shapes: [
      {
        ty: 'gr',
        nm: 'dot',
        it: [
          { ty: 'el', d: 1, nm: 'ellipse', s: { a: 0, k: [30, 30] }, p: { a: 0, k: [0, 0] } },
          { ty: 'fl', nm: 'fill', c: { a: 0, k: [...color, 1] }, o: { a: 0, k: 100 }, r: 1 },
          {
            ty: 'tr',
            nm: 'transform',
            p: { a: 0, k: [0, 0] },
            a: { a: 0, k: [0, 0] },
            s: { a: 0, k: [100, 100] },
            r: { a: 0, k: 0 },
            o: { a: 0, k: 100 },
          },
        ],
      },
    ],
    ip: 0,
    op: LOADING_FRAMES,
    st: 0,
    bm: 0,
  };
}

/** Three dots taking turns to hop: the "finding a surprise" animation. */
function buildLoading() {
  return {
    v: '5.7.4',
    fr: 30,
    ip: 0,
    op: LOADING_FRAMES,
    w: LOADING_SIZE,
    h: LOADING_SIZE,
    nm: 'daily-discovery-loading',
    ddd: 0,
    assets: [],
    layers: [0, 1, 2].map((index) => loadingDot(index)),
    markers: [],
  };
}

mkdirSync(join(assets, 'audio'), { recursive: true });
mkdirSync(join(assets, 'lottie'), { recursive: true });

const written = [
  ['audio/chime.wav', encodeWav(buildChime())],
  ['audio/boop.wav', encodeWav(buildBoop())],
  ['lottie/confetti.json', Buffer.from(`${JSON.stringify(buildConfetti(), null, 0)}\n`)],
  ['lottie/loading.json', Buffer.from(`${JSON.stringify(buildLoading(), null, 0)}\n`)],
];

for (const [name, contents] of written) {
  const target = join(assets, name);
  writeFileSync(target, contents);
  console.log(`wrote ${name} (${contents.length} bytes)`);
}
