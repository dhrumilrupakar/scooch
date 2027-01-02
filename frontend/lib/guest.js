import { Faces, noFaces } from "./faces";
import { Session, parseJson, sendJson } from "./session";

const HANDSHAKE_TIMEOUT = 20_000; // start over if no connection by then
const SILENCE_TIMEOUT = 10_000;   // the host speaks every second, so this means the link is dead

// Anyone who joined by link: one connection to the host, rebuilt from scratch whenever it breaks.
export class GuestSession extends Session {
  constructor(seat, initial) {
    super(seat, {
      status: "connecting", // connecting | waiting (host away) | connected
      attempts: 0, faces: noFaces, ...initial,
    });
    this.hostOnline = true;
    this.faces = new Faces(this, {
      send: (to, data) => sendJson(this.channel, { t: "faces", to, data }),
      announce: (status) => sendJson(this.channel, { t: "media", ...status }),
    });
  }

  // ---------- for each kind of room to fill in ----------

  receive() {}                  // set up for what the host sends, before answering
  tuneAnswer(sdp) { return sdp; }
  onOpen() {}
  onRoomMessage() {}
  onSteady() {}                 // called twice a second while connected

  // ---------- connection ----------

  start() { this.begun = performance.now(); super.start(); this.reconnect(); }

  // How long the first connection took, or that it never came. Said once.
  tellOutcome(connected) {
    if (this.outcome) return;
    this.outcome = true;
    const seconds = (performance.now() - this.begun) / 1000;
    this.report(!connected ? "connected-never" : seconds < 4 ? "connected-fast" : seconds < 10 ? "connected-okay" : "connected-slow");
  }

  pollDelay() { return this.state.status === "connected" ? 20_000 : 1000; }

  onPoll(data, signals) {
    if (this.state.status !== "connected") {
      // While the host is unreachable, keep what we know: friends can go on talking without them.
      const known = new Map(this.state.people.map((p) => [p.id, p]));
      this.set({ people: data.people.map((p) => ({ cam: false, mic: false, ...known.get(p.id), ...p, status: "connecting" })) });
    }
    const cameBack = data.host_online && !this.hostOnline;
    if (!data.host_online || cameBack) this.begun = performance.now(); // waiting for the host isn't a slow connection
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
    if (this.state.status === "connected" && (this.drops = (this.drops || 0) + 1) <= 3) this.report("dropped", true);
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
    this.pc = this.channel = null;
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
    this.receive(pc);
    pc.ondatachannel = ({ channel }) => {
      if (channel.label !== "room") return this.onExtraChannel?.(channel);
      this.channel = channel;
      channel.onmessage = ({ data }) => { this.lastHeard = performance.now(); this.onMessage(parseJson(data)); };
      channel.onclose = () => { if (this.pc === pc) this.reconnect(); };
      const open = () => {
        this.lastHeard = performance.now();
        this.set({ status: "connected", attempts: 0 });
        this.tellOutcome(true);
        sendJson(channel, { t: "hello" });
        sendJson(channel, { t: "media", ...this.faces.status });
        this.onOpen();
      };
      channel.readyState === "open" ? open() : (channel.onopen = open);
    };
    pc.onconnectionstatechange = () => { if (this.pc === pc && pc.connectionState === "failed") this.reconnect(); };
    this.candidateSender(pc, sid);
    await pc.setRemoteDescription({ type: "offer", sdp });
    for (const c of this.pendingIce.splice(0)) await pc.addIceCandidate(c);
    const answer = await pc.createAnswer();
    await pc.setLocalDescription({ type: "answer", sdp: this.tuneAnswer(answer.sdp) });
    await this.signal("answer", { sid, sdp: pc.localDescription.sdp });
  }

  onMessage(message) {
    if (!message) return;
    if (message.t === "people") { this.set({ people: message.people }); this.faces.sync(message.people); }
    if (message.t === "faces") this.faces.onSignal(message.from, message.data);
    if (message.t === "chat") this.addChat(message.message);
    if (message.t === "history") this.set({ chat: message.chat });
    if (message.t === "react") this.addReaction(message.emoji, message.name);
    if (message.t === "kicked") this.end("removed");
    if (message.t === "closed") this.end("closed");
    this.onRoomMessage(message);
  }

  sendChat(text) { sendJson(this.channel, { t: "chat", text }); }
  react(emoji) { sendJson(this.channel, { t: "react", emoji }); }

  async leave() {
    this.end("left");
    await this.call("leave", {}, { keepalive: true }).catch(() => {});
  }

  onTick() {
    this.faces.tick();
    const now = performance.now();
    if (this.state.status === "connected") {
      if (now - this.lastHeard > SILENCE_TIMEOUT) this.reconnect();
      else this.onSteady(now);
    } else if (!this.outcome && this.hostOnline && now - this.begun > 45_000) this.tellOutcome(false);
    if (this.state.status !== "connected" && now > this.deadline && this.hostOnline) this.reconnect();
  }

  // Back from sleep or a network change: don't wait for the timeout if the link is already dead.
  onWake() {
    if (document.visibilityState === "visible" && this.state.status === "connected" &&
        performance.now() - this.lastHeard > 4000) this.reconnect();
  }

  stop() {
    if (!this.outcome && this.hostOnline && performance.now() - this.begun > 15_000) this.tellOutcome(false); // gave up waiting
    super.stop(); this.teardown(); this.faces.stop();
  }
}
