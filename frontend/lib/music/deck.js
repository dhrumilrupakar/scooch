// Plays songs so that everyone hears the same moment. Each song is decoded in full, which makes
// its position exact to the sample; small differences are closed by running a hair faster or slower.
// Songs too long to hold in memory play from disk instead, a little less exactly.
const CLOSE_ENOUGH = 0.012, TOO_FAR = 0.15, NUDGE = 0.006;
const small = () => (navigator.deviceMemory ?? 8) <= 4 || matchMedia("(pointer: coarse)").matches;

export class Deck {
  constructor(onChange) {
    this.onChange = onChange;
    this.loaded = new Map(); // id -> { length, buffer or reel, song, failed }
    this.volume = 1;
  }

  // Browsers allow sound only after a click or key press.
  wake() {
    if (!this.ctx) {
      const Context = window.AudioContext || window.webkitAudioContext;
      if (!Context) return;
      try { navigator.audioSession && (navigator.audioSession.type = "playback"); } catch {} // ignore the iPhone's silent switch
      this.ctx = new Context({ latencyHint: "playback" });
      this.out = this.ctx.createGain();
      this.out.gain.value = this.volume;
      this.out.connect(this.ctx.destination);
      this.ctx.onstatechange = () => this.onChange();
    }
    if (this.ctx.state !== "running") this.ctx.resume().catch(() => {});
  }
  get awake() { return this.ctx?.state === "running"; }

  // Down quickly when someone starts to talk, back up without a rush.
  setVolume(volume) {
    const slow = volume > this.volume && this.volume > 0 ? 0.3 : 0.07;
    this.volume = volume;
    this.out?.gain.setTargetAtTime(volume, this.ctx.currentTime, slow);
  }

  // ---------- getting songs ready ----------

  async load(id, blob, seconds = 0) {
    if (!this.ctx || this.loaded.has(id)) return;
    const entry = { id };
    this.loaded.set(id, entry);
    const most = small() ? 7 * 60 : 16 * 60; // decoded sound takes about 20 MB a minute
    try {
      if (seconds > most || blob.size > (small() ? 90e6 : 300e6)) throw new Error("too long to hold");
      const buffer = await this.ctx.decodeAudioData(await blob.arrayBuffer());
      Object.assign(entry, { buffer, length: buffer.duration });
      this.onChange();
      this.study(entry);
    } catch { await this.thread(entry, blob); }
  }

  // Straight from disk, whatever the length.
  async thread(entry, blob) {
    const el = new Audio(), url = URL.createObjectURL(blob);
    try {
      await new Promise((resolve, reject) => { el.onloadedmetadata = resolve; el.onerror = reject; el.preload = "auto"; el.src = url; });
      if (!Number.isFinite(el.duration)) throw new Error("no length");
      if (this.loaded.get(entry.id) !== entry || this.ctx.state === "closed") return URL.revokeObjectURL(url);
      const fade = this.ctx.createGain();
      fade.gain.value = 0;
      this.ctx.createMediaElementSource(el).connect(fade).connect(this.out);
      Object.assign(entry, { reel: { el, url, fade, late: 0.08 }, length: el.duration });
      this.onChange();
      this.skim(entry, blob);
    } catch { URL.revokeObjectURL(url); entry.failed = true; this.onChange(); }
  }

  listen(id, samples, rate) {
    this.worker ??= Object.assign(new Worker(new URL("./beats.worker.js", import.meta.url)), {
      onmessage: ({ data }) => { const e = this.loaded.get(data.id); if (e) { e.song = data; this.onChange(); } },
    });
    this.worker.postMessage({ id, samples, rate }, [samples.buffer]);
  }

  study(entry) {
    const { buffer } = entry, step = Math.max(1, Math.round(buffer.sampleRate / 22_050));
    const channels = Array.from({ length: Math.min(2, buffer.numberOfChannels) }, (_, c) => buffer.getChannelData(c));
    const samples = new Float32Array(Math.floor(buffer.length / step)), share = 1 / (step * channels.length);
    for (const channel of channels)
      for (let i = 0, j = 0; i < samples.length; i++) for (let k = 0; k < step; k++) samples[i] += channel[j++] * share;
    this.listen(entry.id, samples, buffer.sampleRate / step);
  }

  // For a song that isn't in memory: read it once in small pieces, only to find the beat.
  async skim(entry, blob) {
    if (entry.length > 90 * 60) return; // a whole evening's recording; the lights sway gently instead
    try {
      const { ALL_FORMATS, AudioBufferSink, BlobSource, Input } = await import("mediabunny");
      const track = await new Input({ formats: ALL_FORMATS, source: new BlobSource(blob) }).getPrimaryAudioTrack();
      let samples, rate, at = 0;
      for await (const { buffer } of new AudioBufferSink(track).buffers()) {
        if (this.loaded.get(entry.id) !== entry) return;
        const step = Math.max(1, Math.round(buffer.sampleRate / 11_025)), from = buffer.getChannelData(0);
        rate ??= buffer.sampleRate / step;
        samples ??= new Float32Array(Math.ceil(entry.length * rate) + 1);
        for (let j = 0; j + step <= from.length && at < samples.length; j += step) { let s = 0; for (let k = 0; k < step; k++) s += from[j + k]; samples[at++] = s / step; }
      }
      if (samples) this.listen(entry.id, samples, rate);
    } catch { /* no beat to be found: the lights manage without */ }
  }

  // Decoded songs are large, so only the ones in use stay.
  keep(ids) { for (const [id, entry] of this.loaded) if (!ids.includes(id)) { this.loaded.delete(id); unload(entry); } }

  // ---------- keeping time ----------

  get latency() { return this.ctx.outputLatency || this.ctx.baseLatency || 0; }
  // The moment of the audio clock that is coming out of the speakers right now.
  hearing() {
    const { ctx } = this, stamp = ctx.getOutputTimestamp?.();
    if (stamp?.performanceTime > 0 && stamp.contextTime > 0) {
      const t = stamp.contextTime + (performance.now() - stamp.performanceTime) / 1000;
      if (t <= ctx.currentTime + 0.05 && ctx.currentTime - t < 1) return t;
    }
    return ctx.currentTime - this.latency;
  }
  get position() {
    const p = this.playing;
    if (!p) return null;
    return p.reel ? p.reel.el.currentTime - this.latency : p.at + (this.hearing() - p.since) * p.rate;
  }

  // Called often with where the song should be. `stamp` changes when the room jumps, starts or stops.
  follow(id, target, playing, stamp) {
    const entry = this.loaded.get(id);
    if (!playing || !entry?.length || !this.awake || target >= entry.length) return this.silence();
    const moved = this.stamp !== stamp;
    this.stamp = stamp;
    if (this.playing?.id !== id || (moved && Math.abs(this.position - target) > 0.03)) return this.begin(entry, target);
    if (this.playing.reel) return this.steer(target);
    const p = this.playing;
    if (target < 0 || this.hearing() < p.since) return; // hasn't started yet
    p.off.push(this.position - target);
    if (p.off.length > 5) p.off.shift();
    const off = [...p.off].sort((a, b) => a - b)[p.off.length >> 1];
    if (Math.abs(off) > TOO_FAR && p.off.length >= 2) return this.begin(entry, target);
    this.pace(Math.abs(off) < CLOSE_ENOUGH / (p.rate === 1 ? 1 : 3) ? 1 : 1 - Math.max(-NUDGE, Math.min(NUDGE, off * 0.25)));
  }

  pace(rate) {
    const p = this.playing, now = this.ctx.currentTime;
    if (rate === p.rate) return;
    p.at += (now - p.since) * p.rate; p.since = now; p.rate = rate;
    p.source.playbackRate.setValueAtTime(rate, now);
  }

  // A song on disk: starting takes a moment, which is measured and allowed for the next time.
  steer(target) {
    const p = this.playing, { reel } = p, { el } = reel;
    if (target < 0 || el.paused || el.seeking || el.readyState < 3) return;
    const off = this.position - target;
    if (Math.abs(off) > 0.12) {
      if (performance.now() - p.jumped < 1200) return;
      if (Math.abs(off) < 0.6) reel.late = Math.min(0.6, Math.max(0, reel.late - off * 0.7));
      p.jumped = performance.now();
      el.currentTime = target + this.latency + reel.late;
    } else { const rate = Math.abs(off) < 0.015 ? 1 : 1 - Math.max(-0.02, Math.min(0.02, off * 0.3)); if (Math.abs(rate - el.playbackRate) > 0.001) el.playbackRate = rate; }
  }

  begin(entry, target) {
    this.silence();
    const { ctx } = this, now = ctx.currentTime;
    if (entry.reel) {
      const { reel } = entry, { el, fade } = reel, wait = Math.max(0, -target - reel.late);
      clearTimeout(reel.stopping); clearTimeout(reel.starting);
      el.playbackRate = 1;
      el.currentTime = Math.max(0, target + this.latency + reel.late);
      reel.starting = setTimeout(() => el.play().catch(() => {}), wait * 1000);
      fade.gain.cancelScheduledValues(now); fade.gain.setTargetAtTime(1, now + wait, 0.02);
      this.playing = { id: entry.id, reel, jumped: performance.now() + wait * 1000 - 600 };
      return;
    }
    let since = now + 0.06, at = target + (since - this.hearing());
    if (at < 0) { since -= at; at = 0; }
    if (at >= entry.length) return;
    const source = ctx.createBufferSource(), fade = ctx.createGain();
    source.buffer = entry.buffer;
    source.connect(fade).connect(this.out);
    fade.gain.setValueAtTime(0, since);
    fade.gain.linearRampToValueAtTime(1, since + 0.02);
    source.start(since, at);
    this.playing = { id: entry.id, source, fade, since, at, rate: 1, off: [] };
  }

  silence() {
    const p = this.playing;
    if (!p) return;
    this.playing = null;
    const now = this.ctx.currentTime;
    if (p.reel) {
      clearTimeout(p.reel.starting);
      p.reel.fade.gain.cancelScheduledValues(now); p.reel.fade.gain.setTargetAtTime(0, now, 0.015);
      p.reel.stopping = setTimeout(() => p.reel.el.pause(), 90);
      return;
    }
    p.fade.gain.cancelScheduledValues(now);
    p.fade.gain.setTargetAtTime(0, now, 0.015);
    p.source.stop(now + 0.1);
  }

  close() { this.worker?.terminate(); this.keep([]); this.ctx?.close().catch(() => {}); }
}

function unload({ reel }) {
  if (!reel) return;
  clearTimeout(reel.starting); clearTimeout(reel.stopping);
  reel.el.pause(); reel.el.removeAttribute("src"); reel.el.load(); reel.fade.disconnect();
  URL.revokeObjectURL(reel.url);
}
