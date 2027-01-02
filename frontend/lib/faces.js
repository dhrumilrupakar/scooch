// Cameras and microphones. Everyone who is in the room connects to everyone else directly,
// over connections of their own: whatever happens here cannot disturb the film.
// Handshakes travel over the room's existing data channels, relayed by the host.

const RETRY_AFTER = 15_000;
const CAMERA = { width: { ideal: 480 }, height: { ideal: 360 }, frameRate: { ideal: 20, max: 24 }, facingMode: "user" };
// Echo cancellation keeps the film's own sound, coming out of your speakers, out of your microphone.
const MICROPHONE = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
const KINDS = { mic: "audio", cam: "video" };

export const noFaces = { cam: false, mic: false, busy: null, error: null, self: null, streams: {}, speaking: [], links: {} };

export class Faces {
  // `send(to, data)` delivers a handshake message, `announce({cam, mic})` tells the room what is on.
  constructor(session, { send, announce }) {
    Object.assign(this, { session, send, announce });
    this.me = session.seat.id;
    this.links = new Map();
    this.local = { audio: null, video: null };
    this.shared = new MediaStream(); // one stream id keeps lips and voice together
    this.people = [];
    this.failures = new Map();
    this.talked = new Map(); // who -> when they were last heard
  }

  // ---------- who is talking ----------

  // Checked many times a second while anyone could be heard, and held for a moment so a breath doesn't count as silence.
  hear() {
    const now = performance.now();
    for (const link of this.links.values()) {
      const heard = link.pc?.connectionState === "connected" && link.pc.getReceivers().find((r) => r.track.kind === "audio")?.getSynchronizationSources?.()[0];
      const news = heard && heard.timestamp !== link.heardAt;
      if (news) link.heardAt = heard.timestamp;
      if (news && heard.audioLevel > 0.012 && this.people.some((p) => p.id === link.id && p.mic)) this.talked.set(link.id, now);
    }
    if (this.meter) {
      this.meter.node.getFloatTimeDomainData(this.meter.data);
      if (Math.sqrt(this.meter.data.reduce((sum, v) => sum + v * v, 0) / this.meter.data.length) > 0.02) this.talked.set(this.me, now);
    }
    const speaking = [...this.talked].filter(([id, at]) => now - at < 900 && (id === this.me || this.links.has(id))).map(([id]) => id).sort();
    if (speaking.join() !== this.state.speaking.join()) { this.set({ speaking }); this.onSpeaking?.(); }
  }
  // Your own voice, measured on this device only.
  watch(track) {
    this.meter?.ctx.close().catch(() => {}); this.meter = null; this.talked.delete(this.me);
    if (!track) return;
    try {
      const ctx = new AudioContext(), node = ctx.createAnalyser();
      node.fftSize = 1024;
      ctx.createMediaStreamSource(new MediaStream([track])).connect(node);
      this.meter = { ctx, node, data: new Float32Array(1024) };
    } catch {}
  }

  get state() { return this.session.state.faces; }
  set(patch) { if (!this.stopped) this.session.set({ faces: { ...this.state, ...patch } }); }
  get status() { return { cam: this.state.cam, mic: this.state.mic }; }

  // ---------- your own camera and microphone ----------

  async toggle(what) {
    const kind = KINDS[what];
    if (this.state.busy) return;
    if (this.local[kind]) return this.turnOff(what);
    this.set({ busy: what, error: null });
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new DOMException("", "NotSupportedError");
      const stream = await navigator.mediaDevices.getUserMedia(what === "cam" ? { video: CAMERA } : { audio: MICROPHONE });
      const [raw] = stream.getTracks();
      if (this.stopped) return raw.stop();
      raw.onended = () => { if (this.local[kind]) this.turnOff(what); }; // unplugged, or access taken back
      const track = (what === "cam" && (await this.style?.start(raw))) || raw;
      if (this.stopped) return raw.stop();
      track.contentHint = what === "cam" ? "motion" : "speech";
      this.local[kind] = track;
      if (what === "mic") this.watch(track);
      this.changed({ busy: null, [what]: true });
      this.session.report?.(what === "cam" ? "camera" : "mic");
    } catch (error) {
      const name = what === "cam" ? "camera" : "microphone";
      this.set({ busy: null, error: {
        NotAllowedError: `Your browser is blocking the ${name}. Allow it from the icon beside the web address, then try again.`,
        NotFoundError: `No ${name} found. Connect one and try again.`,
        NotReadableError: `Another app is using your ${name}. Close it and try again.`,
      }[error.name] || `Couldn't turn on your ${name}.` });
    }
  }

  // Stops the device itself rather than muting it, so the camera light really goes out.
  turnOff(what) {
    const kind = KINDS[what];
    this.local[kind]?.stop();
    this.local[kind] = null;
    if (what === "cam") this.style?.stop(); else this.watch(null);
    this.changed({ [what]: false });
  }

  // A different look for the same camera: swap the picture without anyone noticing a gap.
  swapVideo(track) {
    if (!this.local.video || this.stopped) return;
    track.contentHint = "motion";
    this.local.video = track;
    this.set({ self: new MediaStream([track]) });
    this.feedAll();
  }

  changed(patch) {
    this.set({ ...patch, self: this.local.video ? new MediaStream([this.local.video]) : null });
    this.feedAll();
    this.announce(this.status);
    this.sync(this.people);
  }

  // ---------- connections ----------

  // Called with every new guest list. A pair connects once either of them has something on.
  sync(people) {
    this.people = people;
    if (this.stopped) return;
    const live = this.state.cam || this.state.mic;
    const wanted = new Set(people.filter((p) => p.id !== this.me && (live || p.cam || p.mic)).map((p) => p.id));
    for (const id of this.links.keys()) if (!wanted.has(id)) this.close(id);
    for (const p of people)
      // Exactly one side of each pair starts, so offers never collide.
      if (wanted.has(p.id) && p.status === "connected" && this.me < p.id && !this.links.has(p.id)) this.open(p.id);
  }

  create(id, sid, iceServers) {
    const pc = new RTCPeerConnection({ iceServers, bundlePolicy: "max-bundle" });
    const link = { id, sid, pc, senders: {}, pending: [], since: performance.now(), queue: Promise.resolve() };
    this.links.set(id, link);
    pc.ontrack = ({ track }) => {
      const mine = this.state.streams[id] || {};
      this.set({ streams: { ...this.state.streams, [id]: { ...mine, [track.kind]: new MediaStream([track]) } } });
    };
    pc.onconnectionstatechange = () => { link.since = performance.now(); if (pc.connectionState === "connected") { this.failures.delete(id); this.feedAll(); } };
    let batch = [], timer;
    pc.onicecandidate = ({ candidate }) => {
      if (!candidate) return;
      batch.push(candidate.toJSON());
      timer ??= setTimeout(() => { timer = null; this.send(id, { k: "ice", sid, candidates: batch }); batch = []; }, 200);
    };
    return link;
  }

  async open(id) {
    const sid = crypto.randomUUID();
    this.links.set(id, { id, sid, since: performance.now() }); // holds the place while settings load
    const ice = await this.session.iceServers();
    if (this.stopped || this.links.get(id)?.sid !== sid) return;
    const link = this.create(id, sid, ice);
    try {
      for (const kind of ["audio", "video"])
        link.senders[kind] = link.pc.addTransceiver(kind, { direction: "sendrecv", streams: [this.shared] }).sender;
      this.feed(link);
      await link.pc.setLocalDescription(await link.pc.createOffer());
      this.send(id, { k: "offer", sid, sdp: link.pc.localDescription.sdp });
    } catch (error) { console.warn("Could not start a camera connection", error); }
  }

  async onSignal(from, data) {
    if (this.stopped || !data || typeof data.sid !== "string" || !this.people.some((p) => p.id === from)) return;
    if (data.k === "offer") return this.accept(from, data);
    if (data.k === "retry" && this.me < from) { if (this.links.get(from)?.sid === data.sid) this.close(from); return this.sync(this.people); }
    const link = this.links.get(from);
    if (!link || link.sid !== data.sid) return; // left over from an earlier attempt
    if (!link.pc) { if (data.k === "ice") link.pending.push(...data.candidates); return; }
    link.queue = link.queue.then(async () => {
      if (data.k === "answer" && link.pc.signalingState === "have-local-offer") {
        await link.pc.setRemoteDescription({ type: "answer", sdp: data.sdp });
        for (const c of link.pending.splice(0)) await link.pc.addIceCandidate(c);
      }
      if (data.k === "ice")
        for (const c of data.candidates)
          link.pc.remoteDescription ? await link.pc.addIceCandidate(c) : link.pending.push(c);
    }).catch((error) => console.warn("Camera handshake message ignored", error));
  }

  async accept(from, { sid, sdp }) {
    this.close(from);
    const early = [];
    this.links.set(from, { id: from, sid, pending: early, since: performance.now() });
    const ice = await this.session.iceServers();
    if (this.stopped || this.links.get(from)?.sid !== sid) return;
    const link = this.create(from, sid, ice);
    link.pending.push(...early);
    link.queue = link.queue.then(async () => {
      await link.pc.setRemoteDescription({ type: "offer", sdp });
      for (const transceiver of link.pc.getTransceivers()) {
        transceiver.direction = "sendrecv";
        transceiver.sender.setStreams?.(this.shared);
        link.senders[transceiver.receiver.track.kind] = transceiver.sender;
      }
      this.feed(link);
      await link.pc.setLocalDescription(await link.pc.createAnswer());
      this.send(from, { k: "answer", sid, sdp: link.pc.localDescription.sdp });
      for (const c of link.pending.splice(0)) await link.pc.addIceCandidate(c);
    }).catch((error) => console.warn("Could not answer a camera connection", error));
  }

  feedAll() { this.links.forEach((link) => this.feed(link)); }

  // You send your picture once per person, so it gets smaller as the group grows:
  // about 1 Mbps of upload in total, whether two people are watching or nine.
  feed(link) {
    const people = this.links.size;
    const picture = {
      maxBitrate: Math.round(Math.min(250_000, Math.max(110_000, 900_000 / people))),
      scaleResolutionDownBy: people > 5 ? 2 : people > 3 ? 1.5 : 1,
      maxFramerate: people > 5 ? 15 : 20,
    };
    for (const kind of ["audio", "video"]) {
      const sender = link.senders?.[kind];
      if (!sender) continue;
      if (sender.track !== this.local[kind]) sender.replaceTrack(this.local[kind]).catch(() => {});
      // Small and modest on purpose: when bandwidth is short, the film comes first.
      const params = sender.getParameters();
      if (!params.encodings?.length) continue;
      Object.assign(params.encodings[0], kind === "video"
        ? { ...picture, priority: "very-low", networkPriority: "very-low" }
        : { maxBitrate: 40_000 });
      sender.setParameters(params).catch(() => {});
    }
  }

  close(id) {
    const link = this.links.get(id);
    if (!link) return;
    this.links.delete(id);
    link.pc?.close();
    this.feedAll();
    if (this.state.streams[id]) {
      const { [id]: _, ...streams } = this.state.streams;
      this.set({ streams });
    }
  }

  // ---------- upkeep, twice a second ----------

  tick() {
    const now = performance.now();
    this.listening ??= setInterval(() => (this.links.size || this.meter) && this.hear(), 100);
    this.hear();
    for (const link of [...this.links.values()]) {
      const state = link.pc?.connectionState;
      const limit = state === "failed" ? 2000 : state === "disconnected" ? 8000 : RETRY_AFTER;
      if (state !== "connected" && now - link.since > limit) {
        this.failures.set(link.id, (this.failures.get(link.id) || 0) + 1);
        if (this.me < link.id) { this.close(link.id); this.sync(this.people); }
        else { this.send(link.id, { k: "retry", sid: link.sid }); link.since = now; }
        continue;
      }
    }
    const links = {};
    for (const [id, link] of this.links)
      links[id] = link.pc?.connectionState === "connected" ? "connected" : this.failures.get(id) ? "blocked" : "connecting";
    if (JSON.stringify(links) !== JSON.stringify(this.state.links)) this.set({ links });
  }

  stop() {
    clearInterval(this.listening); this.watch(null);
    for (const kind of ["audio", "video"]) this.local[kind]?.stop();
    this.style?.stop();
    this.links.forEach((link) => link.pc?.close());
    this.links.clear();
    this.stopped = true;
  }
}
