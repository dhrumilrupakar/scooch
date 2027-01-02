// What the music is doing at one moment, as a handful of numbers from 0 to 1 for the lights to follow.
export const quiet = { low: 0, mid: 0, high: 0, level: 0, beat: 0, count: 0, phase: 0, drop: 0, bands: new Float32Array(24) };

export function pulseOf(song, t) {
  if (!song || t < 0) return quiet;
  const { fps, count, bands, level, beats, drops } = song;
  const at = Math.min(level.length - 1.001, t * fps), f = Math.max(0, Math.floor(at)), mix = Math.max(0, at - f);
  const row = new Float32Array(count);
  for (let b = 0; b < count; b++) {
    const a = bands[f * count + b] ?? 0, next = bands[(f + 1) * count + b] ?? a;
    row[b] = (a + (next - a) * mix) / 255;
  }
  const mean = (from, to) => { let s = 0; for (let b = from; b < to; b++) s += row[b]; return s / (to - from); };
  const i = lastBefore(beats, t), since = i < 0 ? 9 : t - beats[i], gap = (beats[i + 1] ?? beats[i] + 0.5) - beats[i] || 0.5;
  const d = lastBefore(drops, t);
  return {
    low: mean(0, 5), mid: mean(7, 15), high: mean(17, 24), level: level[f] ?? 0,
    // A drum hit in silence isn't a beat anyone hears, so the flash follows how loud it is.
    beat: Math.exp(-since * 7) * Math.min(1, (level[f] ?? 0) * 1.4), count: Math.max(0, i), phase: Math.min(1, since / gap),
    drop: d < 0 ? 0 : Math.exp(-(t - drops[d]) / 2.2), bands: row,
  };
}

// For sound we aren't allowed to listen to (YouTube): someone taps the beat and we keep it going.
export function pulseOfTap(tap, t) {
  if (!tap || t < 0) {
    const sway = 0.5 + 0.5 * Math.sin(t * 0.8);
    return { ...quiet, low: 0.2 + 0.15 * sway, mid: 0.25, high: 0.2, level: 0.4, bands: wave(t, 0.25, 0) };
  }
  const gap = 60 / tap.bpm, count = Math.floor((t - tap.at) / gap), phase = (t - tap.at) / gap - count;
  const beat = Math.exp(-phase * gap * 7), off = Math.exp(-((phase + 0.5) % 1) * gap * 9);
  return { low: 0.25 + 0.7 * beat, mid: 0.35 + 0.3 * (count % 2 ? beat : 0), high: 0.2 + 0.5 * off, level: 0.7, beat,
    count: Math.max(0, count), phase, drop: 0, bands: wave(t, 0.35, beat) };
}
const wave = (t, height, beat) => Float32Array.from({ length: 24 }, (_, b) =>
  Math.min(1, height * (1 + Math.sin(t * 2 + b * 0.7) * 0.5 + Math.sin(t * 3.1 + b * 1.9) * 0.4) + beat * Math.exp(-b / 6) * 0.6));

function lastBefore(list, t) {
  let lo = 0, hi = list.length - 1, found = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (list[m] <= t) { found = m; lo = m + 1; } else hi = m - 1; }
  return found;
}
