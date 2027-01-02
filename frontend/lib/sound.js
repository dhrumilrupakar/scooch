import { languageName } from "./language";

// The film's sound. Everything the host's file plays passes through here on its way to the
// viewers, for three reasons: WebRTC throws away the center channel of surround sound (which
// is where the speech is), browsers cannot switch audio tracks, and many cannot decode Dolby.

export const VOICES = {
  original: { label: "As recorded", front: 0.8, center: 0.57, surround: 0.4, lfe: 0, side: 1, presence: 0, bass: 0, squeeze: null },
  clear: { label: "Clearer voices", front: 0.55, center: 1, surround: 0.3, lfe: 0.1, side: 0.7, presence: 3, bass: -3, squeeze: [-26, 3] },
  clearest: { label: "Clearest, for quiet rooms", front: 0.35, center: 1.15, surround: 0.15, lfe: 0, side: 0.4, presence: 5, bass: -8, squeeze: [-36, 6] },
};
const LAYOUTS = {
  3: ["L", "R", "C"], 4: ["L", "R", "SL", "SR"], 5: ["L", "R", "C", "SL", "SR"], 6: ["L", "R", "C", "LFE", "SL", "SR"],
  7: ["L", "R", "C", "LFE", "B", "SL", "SR"], 8: ["L", "R", "C", "LFE", "SL", "SR", "SL", "SR"],
};
const BROWSER_CODECS = /^(aac|mp3|opus|vorbis|flac|pcm)/;
const AHEAD = 3; // seconds scheduled in advance, so a busy or hidden tab never runs dry

export class Sound {
  constructor(video, onChange) {
    this.video = video;
    this.onChange = onChange;
    this.voices = "clear";
    this.reset();
    const ctx = (this.ctx = new AudioContext({ sampleRate: 48000 }));
    const gain = (value = 1) => new GainNode(ctx, { gain: value });
    this.element = gain(0);
    this.decoded = gain(0);
    ctx.createMediaElementSource(video).connect(this.element);
    this.input = gain();
    this.element.connect(this.input);
    this.decoded.connect(this.input);
    this.split = ctx.createChannelSplitter(8);
    this.merge = ctx.createChannelMerger(2);
    this.input.connect(this.split);
    this.bass = new BiquadFilterNode(ctx, { type: "lowshelf", frequency: 140 });
    this.presence = new BiquadFilterNode(ctx, { type: "peaking", frequency: 2400, Q: 0.7 });
    this.squeeze = new DynamicsCompressorNode(ctx, { knee: 18, attack: 0.005, release: 0.25 });
    this.out = gain();
    const limiter = new DynamicsCompressorNode(ctx, { threshold: -3, knee: 0, ratio: 20, attack: 0.002, release: 0.1 });
    this.merge.connect(this.bass).connect(this.presence);
    this.out.connect(limiter);
    const sender = new MediaStreamAudioDestinationNode(ctx, { channelCount: 2 });
    // The picture takes a little longer to get going than the sound does; this evens them out.
    this.lag = new DelayNode(ctx, { maxDelayTime: 0.5 });
    limiter.connect(this.lag).connect(sender);
    this.track = sender.stream.getAudioTracks()[0]; // stays the same whatever is playing
    this.speaker = gain(); // the host's own volume, which viewers never notice
    limiter.connect(this.speaker).connect(ctx.destination);
    for (const event of ["playing", "seeked", "ratechange"]) video.addEventListener(event, () => this.restart());
    for (const event of ["pause", "seeking", "waiting", "ended", "emptied"]) video.addEventListener(event, () => this.silence());
    this.wake = () => { if (ctx.state === "suspended") ctx.resume(); };
    addEventListener("pointerdown", this.wake);
    addEventListener("keydown", this.wake);
    this.wire();
  }

  reset() {
    this.tracks = [];
    this.choice = null;
    this.known = false; // whether the file could be read at all
  }

  setVolume(value) { this.speaker.gain.setTargetAtTime(value, this.ctx.currentTime, 0.015); }

  // ---------- what to play ----------

  async open(file) {
    this.silence();
    this.input_?.dispose();
    this.input_ = null;
    this.reset();
    const id = (this.file = {});
    this.wake();
    this.wire();
    try {
      // Loaded only when a film is opened, so viewers never download it.
      const [{ Input, BlobSource, ALL_FORMATS, AudioBufferSink }, { registerAc3Decoder }] =
        await Promise.all([import("mediabunny"), import("@mediabunny/ac3")]);
      if (!registered) { registerAc3Decoder(); registered = true; }
      const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
      const found = await input.getAudioTracks();
      const tracks = [];
      for (const [index, track] of found.entries()) {
        const codec = await track.getCodec(), channels = await track.getNumberOfChannels();
        const disposition = await track.getDisposition();
        const shape = { 1: "mono", 2: "stereo", 6: "5.1", 8: "7.1" }[channels] ?? `${channels} channels`;
        const name = await track.getName(), language = languageName(await track.getLanguageCode());
        const playable = codec ? await track.canDecode() : false;
        tracks.push({
          id: index, channels, playable, main: disposition.default, browser: codec ? BROWSER_CODECS.test(codec) : false,
          label: [language || (!name && `Track ${index + 1}`), name].filter(Boolean).join(", "), detail: playable ? shape : "can't be played",
          sink: new AudioBufferSink(track),
        });
      }
      if (this.file !== id) return input.dispose();
      this.input_ = input;
      this.tracks = tracks;
      this.known = true;
      this.choice = (tracks.find((t) => t.main && t.playable) ?? tracks.find((t) => t.playable))?.id ?? null;
    } catch (error) { console.warn("Reading the audio tracks failed; using the browser's own sound", error); }
    if (this.file !== id) return;
    this.wire();
    this.restart();
    this.onChange();
  }

  choose(id) {
    if (!this.tracks[id]?.playable) return;
    this.choice = id;
    this.wire();
    this.restart();
    this.onChange();
  }

  setVoices(voices) { this.voices = voices; this.wire(); this.onChange(); }

  get current() { return this.tracks[this.choice]; }

  // The browser plays the first track it understands. That is reliable with a single track;
  // with more, decode the chosen one here. (At other speeds the browser keeps the pitch right.)
  get viaBrowser() {
    const t = this.current;
    if (!t) return true;
    if (!t.browser) return false;
    return this.tracks.length === 1 || (this.video.playbackRate !== 1 && t === this.tracks.find((x) => x.browser));
  }

  // ---------- mixing ----------

  wire() {
    const { ctx } = this, mix = VOICES[this.voices], count = this.current?.channels ?? 2, layout = LAYOUTS[count];
    this.input.channelCountMode = "explicit";
    this.input.channelInterpretation = layout ? "discrete" : "speakers";
    this.input.channelCount = layout ? count : 2;
    this.mixers?.forEach((node) => node.disconnect());
    this.split.disconnect();
    this.mixers = [];
    const send = (channel, left, right) => [left, right].forEach((level, side) => {
      if (!level) return;
      const node = new GainNode(ctx, { gain: level });
      this.split.connect(node, channel);
      node.connect(this.merge, 0, side);
      this.mixers.push(node);
    });
    if (layout) layout.forEach((name, i) => {
      // 7.1 has twice the surround speakers, so each counts half.
      const s = mix.surround * (count === 8 ? 0.7 : 1);
      const [left, right] = { L: [mix.front, 0], R: [0, mix.front], C: [mix.center, mix.center], LFE: [mix.lfe, mix.lfe], SL: [s, 0], SR: [0, s], B: [s * 0.7, s * 0.7] }[name];
      send(i, left, right);
    });
    else { // stereo: speech sits in the middle, music spreads to the sides
      send(0, (1 + mix.side) / 2, (1 - mix.side) / 2);
      send(1, (1 - mix.side) / 2, (1 + mix.side) / 2);
    }
    this.bass.gain.value = mix.bass;
    this.presence.gain.value = mix.presence;
    this.presence.disconnect();
    this.squeeze.disconnect();
    if (mix.squeeze) {
      [this.squeeze.threshold.value, this.squeeze.ratio.value] = mix.squeeze;
      this.presence.connect(this.squeeze).connect(this.out);
    } else this.presence.connect(this.out);
    this.element.gain.value = this.viaBrowser ? 1 : 0;
    this.decoded.gain.value = this.viaBrowser ? 0 : 1;
  }

  // ---------- playing a decoded track in time with the picture ----------

  silence() {
    this.run = null;
    this.playing?.forEach((node) => { try { node.stop(); } catch {} node.disconnect(); });
    this.playing = new Set();
  }

  restart() {
    this.silence();
    this.element.gain.value = this.viaBrowser ? 1 : 0;
    this.decoded.gain.value = this.viaBrowser ? 0 : 1;
    this.lag.delayTime.value = this.viaBrowser ? 0.03 : 0.07;
    const { video } = this;
    if (this.viaBrowser || video.paused || video.seeking || video.readyState < 3) return;
    this.play((this.run = {}), this.current.sink, video.playbackRate);
  }

  async play(run, sink, rate) {
    const { ctx, video } = this;
    run.rate = rate;
    run.film = null;
    run.iterator = sink.buffers(Math.max(0, video.currentTime));
    try {
      for await (const { buffer, timestamp, duration } of run.iterator) {
        if (this.run !== run) break;
        if (run.film === null) { run.film = video.currentTime; run.clock = ctx.currentTime; } // decoding took a moment: start from now
        let when = run.clock + (timestamp - run.film) / rate, skip = 0;
        const now = ctx.currentTime + 0.005;
        if (when < now) { skip = (now - when) * rate; when = now; }
        if (skip < duration) {
          const node = new AudioBufferSourceNode(ctx, { buffer, playbackRate: rate });
          node.connect(this.decoded);
          node.start(when, skip);
          this.playing.add(node);
          node.onended = () => this.playing.delete(node);
        }
        while (this.run === run && when - ctx.currentTime > AHEAD) await new Promise((next) => (run.next = next));
      }
    } catch (error) { if (this.run === run) console.warn("Audio decoding stopped", error); }
  }

  // Twice a second: carry on scheduling, and start over if sound and picture have drifted apart.
  tick() {
    const { run, video, ctx } = this;
    if (!run) return;
    run.next?.();
    if (run.film == null || video.paused || ctx.state !== "running") return;
    const drift = video.currentTime - (run.film + (ctx.currentTime - run.clock) * run.rate);
    run.late = Math.abs(drift) > 0.07 ? (run.late || 0) + 1 : 0;
    if (run.late > 1) this.restart();
  }

  close() {
    this.silence();
    this.file = null;
    this.input_?.dispose();
    removeEventListener("pointerdown", this.wake);
    removeEventListener("keydown", this.wake);
    if (this.ctx.state !== "closed") this.ctx.close();
  }
}
let registered = false;
