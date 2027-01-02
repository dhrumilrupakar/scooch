import { api } from "./api";
import { Faces, noFaces } from "./faces";
import { REACTIONS, Session, parseJson, sendJson } from "./session";

// The person who opened the room holds it together: one connection to each guest, carrying chat,
// the guest list and camera handshakes. What the room is for (a film, music) is added on top.
export class HubSession extends Session {
  constructor(seat, initial) {
    super(seat, { peers: {}, faces: noFaces, ...initial });
    this.peers = new Map();
    this.ticks = 0;
    this.media = new Map(); // who has their camera or microphone on
    this.faces = new Faces(this, {
      send: (to, data) => sendJson(this.peers.get(to)?.channel, { t: "faces", from: seat.id, data }),
      announce: (status) => this.setMedia(seat.id, status),
    });
  }

  // ---------- for each kind of room to fill in ----------

  async prepare() {}            // anything needed before connecting to someone
  addMedia() {}                 // what to send them, before the offer is made
  greet() {}                    // what to tell them first
  tuneAnswer(sdp) { return sdp; }
  onAnswered() {}
  onRoomMessage() {}            // messages only this kind of room knows
  onQuickMessage() {}           // ones too frequent to count against the limit on messages
  onClosed() {}

  // ---------- connections ----------

  pollDelay() {
    const busy = [...this.peers.values()].some((p) => p.pc.connectionState !== "connected");
    return busy ? 1000 : 2500;
  }

  onPoll(data, signals) {
    for (const id of this.media.keys()) if (!data.people.some((p) => p.id === id)) this.media.delete(id);
    this.set({ people: data.people.map((p) => ({ ...p, cam: false, mic: false, ...this.media.get(p.id) })) });
    const latest = new Map();
    for (const s of signals) if (s.kind === "ready") latest.set(s.from, s);
    for (const s of signals) {
      if (s.kind === "ready") { if (latest.get(s.from) === s) this.connect(s.from, s.data.sid); }
      else this.onSignal(s);
    }
    for (const [id, peer] of this.peers) if (data.ids && !data.ids.includes(id)) { // removed by the people who run the site
      sendJson(peer.channel, { t: "kicked" });
      setTimeout(() => { if (this.peers.get(id) === peer) { this.drop(id); this.publishPeople(); } }, 300);
    }
    for (const id of this.peers.keys()) if (!data.people.some((p) => p.id === id)) {
      // Missing from the list can just mean a slow check-in, so a live connection stays.
      if (this.peers.get(id).pc.connectionState !== "connected") this.drop(id);
    }
    this.publishPeople();
  }

  nameOf(id) { return this.state.people.find((p) => p.id === id)?.name || this.peers.get(id)?.name || "Guest"; }

  async connect(id, sid) {
    const returning = this.known?.has(id);
    this.drop(id);
    const peer = { id, sid, name: this.nameOf(id), queue: Promise.resolve(), pendingIce: [], recent: [] };
    this.connecting ??= new Map();
    this.connecting.set(id, sid);
    const [iceServers] = await Promise.all([this.iceServers(), this.prepare()]);
    if (this.stopped || this.connecting.get(id) !== sid) return; // a newer attempt took over

    const pc = (peer.pc = new RTCPeerConnection({ iceServers, bundlePolicy: "max-bundle" }));
    this.peers.set(id, peer);
    this.addMedia(peer);
    peer.channel = pc.createDataChannel("room");
    peer.channel.onopen = () => {
      sendJson(peer.channel, { t: "history", chat: this.state.chat });
      this.greet(peer);
      if (!returning) this.announce(`${peer.name} joined`);
      (this.known ??= new Set()).add(id);
      this.publishPeople();
    };
    peer.channel.onmessage = ({ data }) => this.onMessage(peer, parseJson(data));
    peer.channel.onclose = () => { if (this.peers.get(id) === peer) { this.drop(id); this.publishPeople(); } };
    pc.onconnectionstatechange = () => {
      if (this.peers.get(id) !== peer) return;
      if (pc.connectionState === "failed") this.drop(id); // the viewer asks for a new connection
      this.publishPeople();
    };
    this.candidateSender(pc, sid, id);
    try {
      await pc.setLocalDescription(await pc.createOffer());
      this.nextPoll = 0;
      await this.signal("offer", { sid, sdp: pc.localDescription.sdp }, id);
    } catch (error) {
      console.error("Could not start a connection", error);
      if (this.peers.get(id) === peer) this.drop(id);
    }
  }

  onSignal({ from, kind, data }) {
    const peer = this.peers.get(from);
    if (!peer || peer.sid !== data.sid) return; // left over from an earlier attempt
    peer.queue = peer.queue.then(async () => {
      if (kind === "answer" && peer.pc.signalingState === "have-local-offer") {
        await peer.pc.setRemoteDescription({ type: "answer", sdp: this.tuneAnswer(data.sdp) });
        for (const c of peer.pendingIce.splice(0)) await peer.pc.addIceCandidate(c);
        this.onAnswered(peer);
      }
      if (kind === "ice")
        for (const c of data.candidates)
          peer.pc.remoteDescription ? await peer.pc.addIceCandidate(c) : peer.pendingIce.push(c);
    }).catch((error) => console.warn("Handshake message ignored", error));
  }

  drop(id) {
    this.connecting?.delete(id);
    const peer = this.peers.get(id);
    if (!peer) return;
    this.peers.delete(id);
    peer.pc.close();
  }

  // ---------- messages ----------

  broadcast(message) { this.peers.forEach((peer) => sendJson(peer.channel, message)); }

  announce(text) { this.relay({ id: crypto.randomUUID(), system: true, text, at: Date.now() }); }
  relay(message) { this.addChat(message); this.broadcast({ t: "chat", message }); }

  publishPeople() {
    const peers = {};
    const list = this.state.people.map((p) => {
      const pc = this.peers.get(p.id)?.pc;
      const status = p.role === "host" || pc?.connectionState === "connected" ? "connected" : "connecting";
      const since = status === "connected" ? null : this.state.peers[p.id]?.since ?? performance.now();
      peers[p.id] = { ...this.state.peers[p.id], status, since, stuck: since != null && performance.now() - since > 30_000 };
      return { ...p, status };
    });
    this.set({ peers });
    const text = JSON.stringify(list);
    if (text !== this.lastPeople) { this.lastPeople = text; this.broadcast({ t: "people", people: list }); this.faces.sync(list); }
  }

  setMedia(id, { cam, mic }) {
    const status = { cam: cam === true, mic: mic === true };
    this.media.set(id, status);
    this.set({ people: this.state.people.map((p) => (p.id === id ? { ...p, ...status } : p)) });
    this.publishPeople();
  }

  // Everything a viewer sends is checked here; the sender is known from the connection itself.
  onMessage(peer, message) {
    if (!message) return;
    const now = Date.now();
    if (message.t === "faces") { // camera handshakes, passed on to whoever they are for
      if (now - (peer.burstAt || 0) > 10_000) { peer.burstAt = now; peer.burst = 0; }
      if (++peer.burst > 300 || typeof message.to !== "string") return;
      if (message.to === this.seat.id) this.faces.onSignal(peer.id, message.data);
      else sendJson(this.peers.get(message.to)?.channel, { t: "faces", from: peer.id, data: message.data });
      return;
    }
    if (this.onQuickMessage(peer, message)) return;
    peer.recent = peer.recent.filter((t) => now - t < 5000);
    if (peer.recent.length >= 12) return;
    peer.recent.push(now);
    if (message.t === "chat" && typeof message.text === "string") {
      const text = message.text.trim().slice(0, 500);
      if (text) this.relay({ id: crypto.randomUUID(), from: peer.id, name: peer.name, text, at: now });
    }
    if (message.t === "react" && REACTIONS.includes(message.emoji)) this.react(message.emoji, peer.name);
    this.onRoomMessage(peer, message);
    if (message.t === "media") this.setMedia(peer.id, message);
    if (message.t === "hello") { // sent once the viewer is ready to listen
      sendJson(peer.channel, { t: "people", people: JSON.parse(this.lastPeople || "[]") });
    }
  }

  sendChat(text) {
    text = text.trim().slice(0, 500);
    if (text) this.relay({ id: crypto.randomUUID(), from: this.seat.id, name: this.seat.name, text, at: Date.now() });
  }
  react(emoji, name = this.seat.name) { this.addReaction(emoji, name); this.broadcast({ t: "react", emoji, name }); }

  deleteChat(id) {
    this.set({ chat: this.state.chat.filter((m) => m.id !== id) });
    this.broadcast({ t: "history", chat: this.state.chat });
  }

  // ---------- room ----------

  async kick(id) {
    const name = this.nameOf(id);
    await this.call("kick", { id });
    sendJson(this.peers.get(id)?.channel, { t: "kicked" });
    setTimeout(() => { this.drop(id); this.publishPeople(); }, 300);
    this.set({ people: this.state.people.filter((p) => p.id !== id) });
    this.announce(`${name} was removed`);
  }
  async setLocked(locked) {
    await this.call("settings", { locked });
    this.set({ room: { ...this.state.room, locked } });
  }
  async closeRoom() {
    await api(`/rooms/${this.seat.code}`, { method: "DELETE", token: this.seat.token });
    this.broadcast({ t: "closed" });
    await new Promise((r) => setTimeout(r, 300));
    this.onClosed();
    this.end("left");
    this.stop();
  }

  // ---------- upkeep ----------

  onTick() {
    this.ticks++;
    this.faces.tick();
  }

  stop() {
    super.stop();
    this.faces.stop();
    this.peers.forEach((peer) => peer.pc.close());
    this.peers.clear();
  }
}
