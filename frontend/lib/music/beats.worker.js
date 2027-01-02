// Listens to a whole song ahead of time: how loud each part of the sound is, where the beats fall,
// and where it drops. Everyone works from the same file, so everyone's lights agree.
const SIZE = 1024, HOP = 512, BANDS = 24;

onmessage = ({ data: { id, samples, rate } }) => {
  const result = analyse(samples, rate);
  postMessage({ id, ...result }, [result.bands.buffer, result.level.buffer, result.beats.buffer]);
};

function analyse(samples, rate) {
  const frames = Math.max(1, Math.floor((samples.length - SIZE) / HOP) + 1), fps = rate / HOP;
  const window = Float32Array.from({ length: SIZE }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / SIZE));
  const edges = Array.from({ length: BANDS + 1 }, (_, i) => Math.round((40 * (Math.min(10_000, rate / 2) / 40) ** (i / BANDS)) / (rate / SIZE)));
  for (let i = 1; i <= BANDS; i++) edges[i] = Math.max(edges[i], edges[i - 1] + 1);
  const loud = new Float32Array(frames * BANDS), onset = new Float32Array(frames), level = new Float32Array(frames);
  const re = new Float32Array(SIZE), im = new Float32Array(SIZE);
  for (let f = 0; f < frames; f++) {
    for (let i = 0; i < SIZE; i++) { re[i] = (samples[f * HOP + i] || 0) * window[i]; im[i] = 0; }
    fft(re, im);
    for (let b = 0; b < BANDS; b++) {
      let sum = 0;
      for (let k = edges[b]; k < edges[b + 1] && k < SIZE / 2; k++) sum += re[k] * re[k] + im[k] * im[k];
      const value = Math.log1p(40 * Math.sqrt(sum / (edges[b + 1] - edges[b])));
      loud[f * BANDS + b] = value;
      level[f] += value / BANDS;
      if (f) onset[f] += Math.max(0, value - loud[(f - 1) * BANDS + b]) * (b < 6 ? 2 : 1); // drums and bass count double
    }
  }
  // Each band is measured against its own loudest moments, so quiet recordings dance as well.
  const bands = new Uint8Array(frames * BANDS);
  for (let b = 0; b < BANDS; b++) {
    const top = percentile(loud, b, BANDS, 0.98) || 1, floor = percentile(loud, b, BANDS, 0.1);
    for (let f = 0; f < frames; f++)
      bands[f * BANDS + b] = 255 * Math.min(1, Math.max(0, (loud[f * BANDS + b] - floor * 0.8) / (top - floor * 0.8 || 1)));
  }
  const peak = percentile(level, 0, 1, 0.98) || 1;
  for (let f = 0; f < frames; f++) level[f] = Math.min(1, level[f] / peak);
  const { beats, bpm } = findBeats(onset, fps);
  return { fps, count: BANDS, bands, level, beats, bpm, drops: findDrops(bands, level, fps, beats) };
}

function percentile(values, start, step, p) {
  const some = [], jump = step * Math.max(1, Math.floor(values.length / step / 4000));
  for (let i = start; i < values.length; i += jump) some.push(values[i]);
  return some.sort((a, b) => a - b)[Math.floor(p * (some.length - 1))];
}

function findBeats(raw, fps) {
  // Compare with the surroundings, so a loud chorus doesn't drown out a quiet verse.
  const n = raw.length, half = Math.round(fps * 0.75), onset = new Float32Array(n);
  let sum = 0, count = 0;
  for (let i = 0; i < Math.min(half, n); i++) { sum += raw[i]; count++; }
  for (let i = 0; i < n; i++) {
    if (i + half < n) { sum += raw[i + half]; count++; }
    if (i - half - 1 >= 0) { sum -= raw[i - half - 1]; count--; }
    onset[i] = Math.max(0, raw[i] - sum / count);
  }
  let spread = 0;
  for (const v of onset) spread += v * v;
  spread = Math.sqrt(spread / n) || 1;
  for (let i = 0; i < n; i++) onset[i] /= spread;

  // Tempo: the delay at which the song looks most like itself, favoring the speeds people tap to.
  const echo = (lag) => { let s = 0; for (let i = lag; i < n; i++) s += onset[i] * onset[i - lag]; return s / n; };
  let best = 0, period = fps / 2;
  const shortest = Math.floor((60 / 190) * fps), longest = Math.ceil((60 / 60) * fps), scores = new Map();
  for (let lag = shortest; lag <= longest; lag++) {
    const bpm = (60 * fps) / lag;
    const score = (echo(lag) + 0.5 * echo(lag * 2) + 0.25 * echo(lag * 4)) * Math.exp(-0.5 * (Math.log2(bpm / 120) / 0.9) ** 2);
    scores.set(lag, score);
    if (score > best) { best = score; period = lag; }
  }
  // The true tempo usually falls between two frames.
  const a = scores.get(period - 1), b = scores.get(period), c = scores.get(period + 1);
  if (a != null && c != null && a - 2 * b + c) period += (0.5 * (a - c)) / (a - 2 * b + c);
  if (n < period * 4) return { beats: new Float32Array(0), bpm: 0 };

  // Beats: the path through the song that hits strong onsets while keeping steady time.
  const score = new Float32Array(n), from = new Int32Array(n).fill(-1);
  for (let i = 0; i < n; i++) {
    let top = 0, where = -1;
    for (let j = Math.max(0, Math.round(i - period * 2)); j <= i - period / 2; j++) {
      const value = score[j] - 100 * Math.log((i - j) / period) ** 2;
      if (value > top) { top = value; where = j; }
    }
    score[i] = onset[i] + top; from[i] = where;
  }
  let end = n - 1;
  for (let i = Math.max(0, Math.floor(n - period * 1.5)); i < n; i++) if (score[i] > score[end]) end = i;
  const path = [];
  for (let i = end; i >= 0; i = from[i]) path.push(i);
  // An onset is measured once the sound is already in the window: its middle is where it happened.
  return { beats: Float32Array.from(path.reverse(), (i) => (i * HOP + SIZE / 2) / (fps * HOP)), bpm: (60 * fps) / period };
}

// A drop: the bass and the loudness of the next seconds stand well above those just before.
function findDrops(bands, level, fps, beats) {
  const n = level.length, span = Math.round(fps * 4), total = new Float32Array(n + 1);
  for (let f = 0; f < n; f++) {
    let low = 0;
    for (let b = 0; b < 5; b++) low += bands[f * BANDS + b];
    total[f + 1] = total[f] + low / 5 / 255 + level[f];
  }
  const found = [];
  for (let f = span; f < n - span; f++) {
    const rise = (total[f + span] - 2 * total[f] + total[f - span]) / span;
    if (rise < 0.42) continue;
    const last = found[found.length - 1];
    if (last && f - last.f < fps * 12) { if (rise > last.rise) Object.assign(last, { f, rise }); }
    else found.push({ f, rise });
  }
  return found.map(({ f }) => { // land on the nearest beat
    const t = f / fps;
    let near = t;
    for (const b of beats) if (Math.abs(b - t) < 0.5 && (near === t || Math.abs(b - t) < Math.abs(near - t))) near = b;
    return near;
  });
}

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const step = (-2 * Math.PI) / size, wr = Math.cos(step), wi = Math.sin(step);
    for (let i = 0; i < n; i += size) {
      let r = 1, m = 0;
      for (let k = i; k < i + size / 2; k++) {
        const o = k + size / 2, x = re[o] * r - im[o] * m, y = re[o] * m + im[o] * r;
        re[o] = re[k] - x; im[o] = im[k] - y; re[k] += x; im[k] += y;
        const next = r * wr - m * wi; m = r * wi + m * wr; r = next;
      }
    }
  }
}
