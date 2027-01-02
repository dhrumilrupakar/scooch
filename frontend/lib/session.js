import { api } from "./api";
import { startTicker } from "./ticker";

// Shared by host and viewer: observable state plus a reliable mailbox for handshakes.
export class Session {
  constructor(seat, initial) {
    this.seat = seat;
    this.state = {
      room: null, people: [], chat: [], reactions: [], serverOk: true, ended: null, can: { cameras: true, youtube: true }, word: null, ...initial,
    };
    this.listeners = new Set();
    this.seen = new Set();
    this.acks = [];
    this.nextPoll = 0;
    this.failures = 0;
    this.polling = false;
    this.subscribe = (fn) => { this.listeners.add(fn); return () => this.listeners.delete(fn); };
    this.getState = () => this.state;
  }

  set(patch) {
    for (const key in patch) {
      if (this.state[key] !== patch[key]) {
        this.state = { ...this.state, ...patch };
        this.listeners.forEach((fn) => fn());
        return;
      }
    }
  }

  path(suffix) { return `/rooms/${this.seat.code}/${suffix}`; }
  call(suffix, body, options) {
    return api(this.path(suffix), { method: "POST", body: body ?? {}, token: this.seat.token, ...options });
  }

  // Tells the site's totals that a kind of thing happened. Never what was played or who did it.
  report(event, each = false) {
    this.reported ??= new Set();
    if (this.reported.has(event) && !each) return;
    this.reported.add(event);
    this.call("report", { event }, { keepalive: true }).catch(() => {});
  }

  // What the people who run the site allow, and anything they have written to this room.
  heed({ can, message }) {
    if (can && JSON.stringify(can) !== JSON.stringify(this.state.can)) this.set({ can });
    if (can?.cameras === false) for (const what of ["cam", "mic"]) if (this.faces?.state[what]) this.faces.turnOff(what);
    if (message && message.id !== this.state.word?.id) this.set({ word: message });
  }

  start() {
    this.stopTicker = startTicker(500, () => this.tick());
    this.wake = () => { this.nextPoll = 0; this.onWake?.(); };
    window.addEventListener("online", this.wake);
    document.addEventListener("visibilitychange", this.wake);
    this.tick();
  }

  stop() {
    this.stopped = true;
    this.stopTicker?.();
    window.removeEventListener("online", this.wake);
    document.removeEventListener("visibilitychange", this.wake);
  }

  end(reason) {
    if (this.state.ended) return;
    this.set({ ended: reason });
    this.stop();
  }

  tick() {
    if (this.stopped) return;
    this.onTick?.();
    if (!this.polling && performance.now() >= this.nextPoll) this.poll();
  }

  async poll() {
    this.polling = true;
    const ack = this.acks.slice(0, 500);
    try {
      const data = await this.call("poll", { ack });
      if (this.stopped) return;
      this.acks = this.acks.slice(ack.length);
      this.failures = 0;
      this.set({ serverOk: true, room: data.room });
      this.heed(data);
      const fresh = data.signals.filter((s) => !this.seen.has(s.id));
      for (const s of fresh) { this.seen.add(s.id); this.acks.push(s.id); }
      this.onPoll(data, fresh.map((s) => ({ from: s.from_id, kind: s.kind, data: JSON.parse(s.data) })));
      this.nextPoll = performance.now() + this.pollDelay();
    } catch (error) {
      if (this.stopped) return;
      if (error.status === 401) return this.end("removed");
      if (error.status === 404) return this.end("closed");
      // Keep going: an established stream does not need the server.
      this.failures++;
      if (this.failures > 2) this.set({ serverOk: false });
      this.nextPoll = performance.now() + Math.min(10000, 1000 * 2 ** (this.failures - 1));
    } finally {
      this.polling = false;
    }
  }

  async signal(kind, data, to) {
    for (let attempt = 0; attempt < 4 && !this.stopped; attempt++) {
      try { return await this.call("signal", { kind, data: JSON.stringify(data), to }); }
      catch (error) {
        if (error.status && error.status < 500) return; // the other side left
        await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
      }
    }
  }

  // ICE candidates arrive in bursts; sending them in batches keeps requests low.
  candidateSender(pc, sid, to) {
    let batch = [], timer;
    pc.onicecandidate = ({ candidate }) => {
      if (!candidate) return;
      batch.push(candidate.toJSON());
      timer ??= setTimeout(() => {
        timer = null;
        if (pc.signalingState !== "closed") this.signal("ice", { sid, candidates: batch }, to);
        batch = [];
      }, 250);
    };
  }

  async iceServers() {
    if (this.ice && performance.now() - this.ice.at < 3600_000) return this.ice.servers;
    try {
      const { iceServers } = await api(this.path("ice"), { token: this.seat.token });
      this.ice = { servers: iceServers, at: performance.now() };
      return iceServers;
    } catch {
      return this.ice?.servers ?? [{ urls: "stun:stun.cloudflare.com:3478" }];
    }
  }

  addChat(message) { this.set({ chat: [...this.state.chat, message].slice(-200) }); }
  addReaction(emoji, name) {
    const reaction = { id: crypto.randomUUID(), emoji, name, x: 8 + Math.random() * 60 };
    this.set({ reactions: [...this.state.reactions, reaction].slice(-30) });
    setTimeout(() => this.set({ reactions: this.state.reactions.filter((r) => r !== reaction) }), 3000);
  }
}

export const sendJson = (channel, message) => {
  try { if (channel?.readyState === "open") channel.send(JSON.stringify(message)); } catch {}
};
export const parseJson = (text) => { try { return JSON.parse(text); } catch { return null; } };
export const REACTIONS = ["😂", "😮", "😢", "❤️", "👏", "🔥"];
