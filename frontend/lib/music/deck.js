// Plays songs so that everyone hears the same moment. Each song is decoded in full, which makes
// its position exact to the sample; small differences are closed by running a hair faster or slower.
const CLOSE_ENOUGH = 0.012, TOO_FAR = 0.15, NUDGE = 0.006;

export class Deck {
  constructor(onChange) {
    this.onChange = onChange;
    this.loaded = new Map(); // id -> { buffer, song, failed }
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

  setVolume(volume) {
    this.volume = volume;
    this.out?.gain.setTargetAtTime(volume, this.ctx.currentTime, 0.12);
  }

  // ---------- getting songs ready ----------

  async load(id, blob) {
    if (!this.ctx || this.loaded.has(id)) return;
    const entry = { id };
    this.loaded.set(id, entry);
    try {
      entry.buffer = await this.ctx.decodeAudioData(await blob.arrayBuffer());
      this.onChange();
      this.study(entry);
    } catch { entry.failed = true; this.onChange(); }
  }

  study(entry) {
    this.worker ??= Object.assign(new Worker(new URL("./beats.worker.js", import.meta.url)), {
      onmessage: ({ data }) => { const e = this.loaded.get(data.id); if (e) { e.song = data; this.onChange(); } },
    });
    const { buffer } = entry, step = Math.max(1, Math.round(buffer.sampleRate / 22_050));
    const channels = Array.from({ length: Math.min(2, buffer.numberOfChannels) }, (_, c) => buffer.getChannelData(c));
    const samples = new Float32Array(Math.floor(buffer.length / step)), share = 1 / (step * channels.length);
    for (const channel of channels)
      for (let i = 0, j = 0; i < samples.length; i++) for (let k = 0; k < step; k++) samples[i] += channel[j++] * share;
    this.worker.postMessage({ id: entry.id, samples, rate: buffer.sampleRate / step }, [samples.buffer]);
  }

  // Decoded songs are large, so only the ones in use stay.
  keep(ids) { for (const id of this.loaded.keys()) if (!ids.includes(id)) this.loaded.delete(id); }

  // ---------- keeping time ----------

  // The moment of the audio clock that is coming out of the speakers right now.
  hearing() {
    const { ctx } = this, stamp = ctx.getOutputTimestamp?.();
    if (stamp?.performanceTime > 0 && stamp.contextTime > 0) {
      const t = stamp.contextTime + (performance.now() - stamp.performanceTime) / 1000;
      if (t <= ctx.currentTime + 0.05 && ctx.currentTime - t < 1) return t;
    }
    return ctx.currentTime - (ctx.outputLatency || ctx.baseLatency || 0);
  }
  get position() { const p = this.playing; return p ? p.at + (this.hearing() - p.since) * p.rate : null; }

  // Called twice a second with where the song should be.
  follow(id, target, playing) {
    const entry = this.loaded.get(id);
    if (!playing || !entry?.buffer || !this.awake || target >= entry.buffer.duration) return this.silence();
    if (this.playing?.id !== id) return this.begin(entry, target);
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

  begin(entry, target) {
    this.silence();
    const { ctx } = this, now = ctx.currentTime;
    let since = now + 0.06, at = target + (since - this.hearing());
    if (at < 0) { since -= at; at = 0; }
    if (at >= entry.buffer.duration) return;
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
    p.fade.gain.cancelScheduledValues(now);
    p.fade.gain.setTargetAtTime(0, now, 0.015);
    p.source.stop(now + 0.1);
  }

  close() { this.worker?.terminate(); this.loaded.clear(); this.ctx?.close().catch(() => {}); }
}
