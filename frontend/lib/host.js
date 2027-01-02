import { CaptionSource, Captions, noCaptions } from "./captions";
import { takeOver } from "./handoff";
import { loadProgress, saveProgress } from "./identity";
import { captureStream, checkFile, convertCommand } from "./media";
import { applyQuality, preferredCodecs, readStats, tuneSdp } from "./rtc";
import { Sound } from "./sound";
import { HubSession } from "./hub";
import { sendJson } from "./session";

// The host plays a local file, captures what is playing, and sends it to each viewer
// over a separate peer connection. Chat and controls travel over the same connections.
export class HostSession extends HubSession {
  constructor(seat) {
    super(seat, {
      file: null, problem: null, playback: { paused: true, ended: false, time: 0, duration: 0, hasVideo: false, rate: 1 },
      quality: "auto", viewersControl: false, resume: loadProgress(seat.code),
      captions: noCaptions, sound: { tracks: [], choice: null, voices: "clear" }, volume: 1, muted: false,
    });
    this.tracks = { video: null, audio: null };
    this.sharedStream = new MediaStream(); // one stream id keeps sound and picture in sync
  }

  // ---------- local file ----------

  // Created with the first film: browsers only allow sound after a click.
  prepareSound() {
    this.sound = new Sound(this.video, () => {
      const { tracks, choice, voices } = this.sound;
      this.set({ sound: { tracks: tracks.map(({ id, label, detail, playable }) => ({ id, label, detail, playable })), choice, voices } });
    });
    this.applyVolume();
  }
  setVolume(volume) { this.set({ volume, muted: false }); this.applyVolume(); }
  toggleMute() { this.set({ muted: !this.state.muted }); this.applyVolume(); }
  applyVolume() { this.sound?.setVolume(this.state.muted ? 0 : this.state.volume); }

  prepareCaptions() {
    this.captions = new Captions(this, (id) => this.words.want(id, this.video.currentTime));
    this.words = new CaptionSource({
      onTracks: (tracks) => { this.captions.setTracks(tracks, this.url); this.broadcast(this.tracksMessage()); },
      onCues: (id, cues, done) => {
        this.captions.receive(id, cues, done);
        this.peers.forEach((peer) => { if (peer.reading === id) this.sendCues(peer, id, cues, done); });
      },
    });
  }
  async addSubtitles(file) {
    const id = await this.words?.add(file);
    if (id) this.chooseSubtitles(id);
    else this.set({ problem: { text: `No subtitles found in “${file.name}”. Choose an .srt, .vtt or .ass file.` } });
  }
  chooseSubtitles(id) { if (id != null) this.report("subtitles"); this.captions.choose(id); this.broadcast(this.tracksMessage()); }
  tracksMessage() { return { t: "tracks", film: this.url ?? null, tracks: this.words?.tracks ?? [], suggested: this.state.captions.choice }; }
  sendCues(peer, id, cues, done, fresh) {
    for (let i = 0; i === 0 || i < cues.length; i += 150)
      sendJson(peer.channel, { t: "cues", film: this.url, id, cues: cues.slice(i, i + 150), done: done && i + 150 >= cues.length, fresh: fresh && i === 0 });
  }
  position() { return this.video?.currentTime ?? 0; }

  attach(video) {
    if (this.video === video) return;
    this.video = video;
    const update = () => this.updatePlayback();
    for (const event of ["play", "pause", "seeked", "ended", "durationchange", "ratechange", "timeupdate"])
      video.addEventListener(event, update);
    video.addEventListener("loadedmetadata", () => this.onLoaded());
    video.addEventListener("error", () => this.onMediaError());
    const file = takeOver()?.[0]; // chosen on the home page
    if (file) this.openFile(file);
  }

  openFile(file) {
    const problem = checkFile(file);
    if (problem) return this.set({ problem: { text: problem } });
    const v = this.video;
    if (!this.sound) { this.prepareSound(); this.prepareCaptions(); }
    // The previous file's picture track stays alive but stops, so start from a clean slate.
    this.useTracks({ video: null, audio: this.sound.track });
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = URL.createObjectURL(file); // plays from disk; the file is never uploaded
    this.checkedSound = false;
    this.playedSince = null;
    this.set({ file: { name: file.name, size: file.size }, problem: null });
    v.src = this.url;
    if (!this.captured) {
      this.captured = captureStream(v);
      this.captured.addEventListener("addtrack", ({ track }) => { if (track.kind === "video") this.useTracks({ video: track }); });
    }
    v.load();
    this.sound.open(file);
    this.words.open(file);
  }

  onLoaded() {
    const { video: v, state } = this;
    // Firefox may already have tracks here without announcing them.
    for (const track of this.captured.getVideoTracks())
      if (!this.tracks.video && track.readyState === "live") this.useTracks({ video: track });
    if (!v.videoWidth) this.useTracks({ video: null });
    const saved = state.resume;
    if (saved && saved.name === state.file.name && saved.size === state.file.size && saved.time < v.duration - 15)
      v.currentTime = saved.time;
    this.set({ resume: null });
    this.report("film", true);
    this.peers.forEach((peer) => applyQuality(peer.senders.video, this.state.quality, v));
    this.updatePlayback();
    v.play().catch(() => {}); // if the browser wants a click first, the play button is right there
  }

  onMediaError() {
    if (!this.state.file) return;
    const { name } = this.state.file;
    this.report("film-format", true);
    this.useTracks({ video: null });
    this.set({
      file: null,
      problem: {
        text: `Your browser can't play “${name}”. It probably uses a format browsers don't support. Converting it once fixes that:`,
        command: convertCommand(name, { video: true }),
      },
    });
  }

  // Chrome plays files whose sound or picture it cannot decode, without saying so.
  checkDecoding() {
    const v = this.video;
    if (this.checkedSound || !this.state.file || v.paused) return;
    this.playedSince ??= v.currentTime;
    if (v.currentTime - this.playedSince < 3) return;
    this.checkedSound = true;
    const { known, tracks, current } = this.sound;
    const silent = known ? tracks.length > 0 && !current : v.webkitAudioDecodedByteCount === 0;
    const blind = !v.videoWidth && /\.(mp4|m4v|mkv|mov|webm)$/i.test(this.state.file.name);
    if (silent || blind) {
      this.report("film-format", true);
      this.set({
        problem: {
          text: blind
            ? "Only the sound is playing: this browser can't decode the picture (often HEVC/H.265). Converting the file once fixes that:"
            : "This film's sound can't be played here. It's probably DTS or TrueHD, which browsers don't support. This keeps the picture as it is and converts the sound:",
          command: convertCommand(this.state.file.name, { video: blind }),
        },
      });
    }
  }

  useTracks(changes) {
    Object.assign(this.tracks, changes);
    this.peers.forEach((peer) => this.feed(peer));
  }

  feed(peer) {
    for (const kind of ["video", "audio"]) {
      const sender = peer.senders[kind], track = this.tracks[kind];
      if (track && kind === "video") track.contentHint = "motion";
      if (track && kind === "audio") track.contentHint = "music";
      if (sender.track !== track) sender.replaceTrack(track).catch(() => {});
    }
    if (this.tracks.video) applyQuality(peer.senders.video, this.state.quality, this.video);
  }

  // ---------- playback ----------

  updatePlayback() {
    const v = this.video, old = this.state.playback;
    const next = {
      paused: v.paused, ended: v.ended, time: v.currentTime, rate: v.playbackRate, hasVideo: v.videoWidth > 0, heardAt: performance.now(),
      duration: Number.isFinite(v.duration) ? v.duration : 0,
    };
    this.set({ playback: next });
    // A jump is announced right away, so bars and subtitles everywhere follow without delay.
    const expected = old.time + (old.paused ? 0 : ((next.heardAt - (old.heardAt ?? 0)) / 1000) * old.rate);
    if (Math.abs(next.time - expected) > 1 || old.rate !== next.rate || old.paused !== next.paused || old.ended !== next.ended || old.hasVideo !== next.hasVideo) this.broadcastState();
  }

  control(action, value) {
    const v = this.video;
    if (!this.state.file) return;
    if (action === "play") v.play().catch(() => {});
    if (action === "pause") v.pause();
    if (action === "seek" && Number.isFinite(value)) v.currentTime = Math.min(Math.max(0, value), v.duration || 0);
    if (action === "rate") v.playbackRate = value;
  }

  setQuality(quality) {
    this.set({ quality });
    this.peers.forEach((peer) => applyQuality(peer.senders.video, quality, this.video));
  }

  setViewersControl(viewersControl) { this.set({ viewersControl }); this.broadcastState(); }

  // ---------- what each viewer gets ----------

  prepare() { return (this.codecs ??= preferredCodecs(1080).then((codecs) => { this.codecOrder = codecs; })); }

  addMedia(peer) {
    peer.senders = {};
    for (const kind of ["audio", "video"]) {
      const transceiver = peer.pc.addTransceiver(kind, { direction: "sendonly", streams: [this.sharedStream] });
      peer.senders[kind] = transceiver.sender;
      if (kind === "video" && this.codecOrder) try { transceiver.setCodecPreferences(this.codecOrder); } catch {}
    }
    this.feed(peer);
  }

  tuneAnswer(sdp) { return tuneSdp(sdp, { startKbps: 3000 }); }
  onAnswered(peer) { this.feed(peer); }
  greet(peer) { sendJson(peer.channel, this.stateMessage()); sendJson(peer.channel, this.tracksMessage()); }

  onRoomMessage(peer, message) {
    if (message.t === "control" && this.state.viewersControl && ["play", "pause", "seek"].includes(message.action))
      this.control(message.action, message.value);
    if (message.t === "subtitles") {
      peer.reading = message.id;
      const have = this.captions?.store.get(message.id);
      if (have) this.sendCues(peer, message.id, have.cues, have.done, true);
      if (!have?.done) this.words?.want(message.id, this.video.currentTime);
    }
  }

  onClosed() { saveProgress(this.seat.code, null); }

  stateMessage() {
    const { file, playback, viewersControl } = this.state;
    // the exact position now, not the last one the browser happened to report
    return { t: "state", title: file?.name ?? null, ...playback, time: this.position(), viewersControl };
  }
  broadcastState() { this.broadcast(this.stateMessage()); }

  // ---------- upkeep ----------

  onTick() {
    super.onTick();
    this.sound?.tick();
    if (this.ticks % 2 === 0) this.broadcastState(); // also tells viewers the host is alive
    if (this.ticks % 4 === 0) this.measure();
    if (this.video && this.state.file) {
      this.checkDecoding();
      if (this.ticks % 10 === 0 && this.video.currentTime > 5)
        saveProgress(this.seat.code, { ...this.state.file, time: this.video.currentTime });
    }
  }

  async measure() {
    for (const peer of this.peers.values()) {
      if (peer.pc.connectionState !== "connected") continue;
      try {
        peer.stats = await readStats(peer.pc, "outbound", peer.stats);
        // Every stream is "limited" while it ramps up; only a lasting limit is worth mentioning.
        peer.limited = peer.stats.limit === "none" ? 0 : (peer.limited || 0) + 1;
        const stats = { ...peer.stats, limit: peer.limited > 8 ? peer.stats.limit : "none" };
        this.set({ peers: { ...this.state.peers, [peer.id]: { ...this.state.peers[peer.id], stats } } });
      } catch {}
    }
  }

  stop() {
    super.stop();
    this.sound?.close();
    this.words?.close();
    if (this.url) URL.revokeObjectURL(this.url);
  }
}
