import { Captions, noCaptions } from "./captions";
import { Faces, noFaces } from "./faces";
import { readStats, tuneSdp } from "./rtc";
import { Session, parseJson, sendJson } from "./session";

const HANDSHAKE_TIMEOUT = 20_000; // start over if no connection by then
const SILENCE_TIMEOUT = 10_000;   // the host speaks every second, so this means the link is dead
const BUFFER_MS = 1200;           // nobody notices a second of delay; everybody notices stutter

export class ViewerSession extends Session {
  constructor(seat) {
    super(seat, {
      status: "connecting", // connecting | waiting (host away) | connected
      attempts: 0, media: null, stream: null, stats: null, faces: noFaces, captions: noCaptions,
    });
    this.hostOnline = true;
    this.past = []; // where the film was, recently
    this.delay = BUFFER_MS / 1000;
    this.captions = new Captions(this, (id) => sendJson(this.channel, { t: "subtitles", id }));
    this.faces = new Faces(this, {
      send: (to, data) => sendJson(this.channel, { t: "faces", to, data }),
      announce: (status) => sendJson(this.channel, { t: "media", ...status }),
    });
  }

  start() { super.start(); this.reconnect(); }

  pollDelay() { return this.state.status === "connected" ? 20_000 : 1000; }

  onPoll(data, signals) {
    if (this.state.status !== "connected") {
      // While the host is unreachable, keep what we know: friends can go on talking without them.
      const known = new Map(this.state.people.map((p) => [p.id, p]));
      this.set({ people: data.people.map((p) => ({ cam: false, mic: false, ...known.get(p.id), ...p, status: "connecting" })) });
    }
    const cameBack = data.host_online && !this.hostOnline;
    this.hostOnline = data.host_online;
    if (this.state.status !== "connected") {
      this.set({ status: data.host_online ? "connecting" : "waiting" });
      if (cameBack) this.reconnect();
    }
    for (const s of signals) this.onSignal(s);
  }

  // A full fresh connection is quick and works in every case an ICE restart would,
  // plus the ones it would not: host refreshed, new network, crashed tab.
  async reconnect() {
    if (this.stopped) return;
    this.teardown();
    const sid = (this.sid = crypto.randomUUID());
    this.deadline = performance.now() + HANDSHAKE_TIMEOUT;
    this.queue = Promise.resolve();
    this.pendingIce = [];
    this.set({ status: this.hostOnline ? "connecting" : "waiting", attempts: this.state.attempts + 1 });
    this.nextPoll = 0;
    this.iceServers(); // warm the cache while the host prepares the offer
    await this.signal("ready", { sid });
  }

  teardown() {
    const { pc } = this;
    this.pc = this.channel = this.stats = null;
    if (pc) { pc.onconnectionstatechange = pc.ontrack = pc.ondatachannel = null; pc.close(); }
  }

  onSignal({ kind, data }) {
    if (data.sid !== this.sid) return;
    const { sid } = this;
    this.queue = this.queue.then(async () => {
      if (sid !== this.sid) return;
      if (kind === "offer" && !this.pc) await this.accept(data.sdp);
      else if (kind === "ice")
        for (const c of data.candidates)
          this.pc?.remoteDescription ? await this.pc.addIceCandidate(c) : this.pendingIce.push(c);
    }).catch((error) => console.warn("Handshake message failed", error));
  }

  async accept(sdp) {
    const { sid } = this;
    this.deadline = performance.now() + HANDSHAKE_TIMEOUT;
    const iceServers = await this.iceServers();
    if (sid !== this.sid || this.stopped) return;
    const pc = (this.pc = new RTCPeerConnection({ iceServers, bundlePolicy: "max-bundle" }));
    this.tracks = {};
    pc.ontrack = ({ track, receiver }) => {
      // A deeper buffer leaves time to re-request lost packets before they are needed.
      try { receiver.jitterBufferTarget = BUFFER_MS; } catch {}
      this.tracks[track.kind] = track;
      this.chooseStream();
    };
    pc.ondatachannel = ({ channel }) => {
      this.channel = channel;
      channel.onmessage = ({ data }) => { this.lastHeard = performance.now(); this.onMessage(parseJson(data)); };
      channel.onclose = () => { if (this.pc === pc) this.reconnect(); };
      const open = () => {
        this.lastHeard = performance.now();
        this.set({ status: "connected", attempts: 0 });
        sendJson(channel, { t: "hello" });
        sendJson(channel, { t: "media", ...this.faces.status });
      };
      channel.readyState === "open" ? open() : (channel.onopen = open);
    };
    pc.onconnectionstatechange = () => { if (this.pc === pc && pc.connectionState === "failed") this.reconnect(); };
    this.candidateSender(pc, sid);
    await pc.setRemoteDescription({ type: "offer", sdp });
    for (const c of this.pendingIce.splice(0)) await pc.addIceCandidate(c);
    const answer = await pc.createAnswer();
    await pc.setLocalDescription({ type: "answer", sdp: tuneSdp(answer.sdp) });
    await this.signal("answer", { sid, sdp: pc.localDescription.sdp });
  }

  // For music, leave the empty video track out so the player doesn't wait for a picture.
  chooseStream() {
    const hasVideo = this.state.media?.hasVideo ?? true;
    const tracks = [this.tracks?.audio, hasVideo && this.tracks?.video].filter(Boolean);
    const current = this.state.stream?.getTracks() ?? [];
    if (tracks.length && (tracks.length !== current.length || tracks.some((t) => !current.includes(t))))
      this.set({ stream: new MediaStream(tracks) });
  }

  onMessage(message) {
    if (!message) return;
    if (message.t === "state") { this.past = [...this.past.slice(-11), { at: performance.now(), ...message }]; this.set({ media: { ...message, heardAt: performance.now() } }); this.chooseStream(); }
    if (message.t === "tracks") {
      const { choice } = this.captions.state, same = this.captions.film === message.film;
      this.captions.setTracks(message.tracks, message.film, message.suggested);
      if (same && choice != null && choice === this.captions.state.choice) this.captions.show(choice); // after a reconnect, catch up
    }
    if (message.t === "cues" && message.film === this.captions.film) this.captions.receive(message.id, message.cues, message.done, message.fresh);
    if (message.t === "people") { this.set({ people: message.people }); this.faces.sync(message.people); }
    if (message.t === "faces") this.faces.onSignal(message.from, message.data);
    if (message.t === "chat") this.addChat(message.message);
    if (message.t === "history") this.set({ chat: message.chat });
    if (message.t === "react") this.addReaction(message.emoji, message.name);
    if (message.t === "kicked") this.end("removed");
    if (message.t === "closed") this.end("closed");
  }

  sendChat(text) { sendJson(this.channel, { t: "chat", text }); }
  react(emoji) { sendJson(this.channel, { t: "react", emoji }); }
  control(action, value) { sendJson(this.channel, { t: "control", action, value }); }

  chooseSubtitles(id) { this.captions.choose(id); }

  // The picture arrives a moment after the host's messages do, so look back by that much.
  position() {
    const then = performance.now() - this.delay * 1000;
    const known = this.past.findLast((p) => p.at <= then) ?? this.past[0];
    if (!known) return 0;
    return known.time + (known.paused || known.ended ? 0 : (Math.max(0, then - known.at) / 1000) * known.rate);
  }

  async leave() {
    this.end("left");
    await this.call("leave", {}, { keepalive: true }).catch(() => {});
  }

  onTick() {
    this.faces.tick();
    const now = performance.now();
    if (this.state.status === "connected") {
      if (now - this.lastHeard > SILENCE_TIMEOUT) this.reconnect();
      else if (now - (this.measuredAt ?? 0) > 2000) { this.measuredAt = now; this.measure(); }
    } else if (now > this.deadline && this.hostOnline) this.reconnect();
  }

  // Back from sleep or a network change: don't wait for the timeout if the link is already dead.
  onWake() {
    if (document.visibilityState === "visible" && this.state.status === "connected" &&
        performance.now() - this.lastHeard > 4000) this.reconnect();
  }

  async measure() {
    const { pc } = this;
    try {
      const stats = await readStats(pc, "inbound", this.stats);
      if (pc === this.pc) { this.stats = stats; this.set({ stats }); if (stats.buffered != null) this.delay = stats.buffered + 0.08; }
    } catch {}
  }

  stop() { super.stop(); this.teardown(); this.faces.stop(); }
}
