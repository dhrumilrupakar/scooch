import { GuestSession } from "../guest";
import { sendJson } from "../session";
import { Courier } from "./courier";
import { Music, noMusic, wallClock } from "./music";

// Follows the host's queue and clock, and fetches songs before they are needed.
export class JamGuest extends GuestSession {
  constructor(seat) {
    super(seat, noMusic);
    this.music = new Music(this);
    this.echoes = [];
  }

  act(wish) { sendJson(this.channel, { t: "act", wish }); }
  shareCover(id, url) { this.music.setCover(id, url); sendJson(this.channel, { t: "cover", id, url }); }

  onExtraChannel(channel) {
    if (channel.label !== "files") return;
    this.files = new Courier(channel, {
      find: (id, full) => this.music.find(id, full),
      arrived: (id, blob) => this.music.arrived(id, blob),
      progress: (id, part) => this.music.onProgress(id, part),
    });
  }
  onOpen() { this.echoes = []; this.pings = 0; this.ping(); }

  // How far apart the two clocks are: the quickest answers are the least delayed, so the most honest.
  ping() { this.pingedAt = performance.now(); this.pings++; sendJson(this.channel, { t: "ping", sent: wallClock() }); }
  onPong({ sent, host }) {
    const now = wallClock(), trip = now - sent;
    if (!(trip >= 0) || !Number.isFinite(host)) return;
    this.echoes = [...this.echoes.slice(-11), { trip, offset: host - (sent + trip / 2) }];
    const best = [...this.echoes].sort((a, b) => a.trip - b.trip).slice(0, 3);
    this.music.offset = best.reduce((sum, e) => sum + e.offset, 0) / best.length;
  }

  onRoomMessage(message) {
    if (message.t === "pong") this.onPong(message);
    if (message.t === "jam") {
      const first = !this.joined;
      this.joined = true;
      this.set({ jam: message.jam });
      if (first) this.music.lookAround().then(() => this.music.tick());
      else this.music.forgetUnused();
      this.collect();
      this.music.tick();
    }
    if (message.t === "cover") this.music.setCover(message.id, message.url);
  }

  // What's playing first, then the room's picture, then the next three songs.
  collect() {
    const { now, queue, look } = this.state.jam;
    const files = [now?.song, look.picture && { ...look.picture, type: "image/jpeg" }, ...queue.filter((s) => s.ready).slice(0, 3)];
    const next = files.find((f) => f?.size && !this.music.here.has(f.id));
    this.files?.want(next ? { ...next, full: this.music.full.has(next.id) } : null);
  }

  onSteady() {
    if (performance.now() - this.pingedAt > (this.pings < 8 ? 400 : 8000)) this.ping();
    this.collect();
  }
  onTick() { super.onTick(); this.music.tick(); } // the song goes on even while the host is away
  async leave() { const done = super.leave(); this.music.close(true); await done; }
  stop() { super.stop(); this.music.close(Boolean(this.state.ended)); }
}
