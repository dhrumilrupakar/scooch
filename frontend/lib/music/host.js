import { HubSession } from "../hub";
import { sendJson } from "../session";
import { Courier } from "./courier";
import { Music, noMusic, wallClock } from "./music";
import { MAX_QUEUE, cleanCover, cleanLook, cleanSong, emptyJam, inOrder } from "./rules";

const keyOf = (code) => `jam:${code}`;
const PER_PERSON = 20, WAIT_FOR_SONG = 30_000;
const FOR_EVERYONE = ["add", "vote", "remove"]; // the rest is the host's, unless the room is open

// Keeps the queue, decides what plays when, and passes each song on to whoever needs it.
export class JamHost extends HubSession {
  constructor(seat) {
    super(seat, noMusic);
    this.music = new Music(this);
    try {
      const { jam, covers } = JSON.parse(localStorage.getItem(keyOf(seat.code))) ?? {};
      if (jam) this.set({ jam: { ...emptyJam, ...jam }, covers: covers ?? {} });
    } catch {}
  }

  async start() {
    await this.music.lookAround();
    if (this.stopped) return;
    const { queue, now } = this.state.jam, here = (song) => song.kind === "youtube" || this.music.here.has(song.id);
    // Songs that were on their way when the page closed still are; the host's own can't come from anyone else.
    const keep = (song) => here(song) || song.by !== this.seat.id;
    this.update({ queue: queue.filter(keep).map((s) => ({ ...s, ready: here(s) })), now: now && here(now.song) ? now : null });
    super.start();
  }

  // ---------- the one place the room changes ----------

  update(change) {
    const jam = { ...this.state.jam, ...change };
    if (change.queue) jam.queue = inOrder(change.queue);
    this.set({ jam });
    this.broadcast({ t: "jam", jam });
    this.remember();
    this.music.forgetUnused();
    this.music.tick();
  }
  remember() {
    try { localStorage.setItem(keyOf(this.seat.code), JSON.stringify({ jam: this.state.jam, covers: this.state.covers })); }
    catch { try { localStorage.setItem(keyOf(this.seat.code), JSON.stringify({ jam: this.state.jam })); } catch {} }
  }

  act(wish, by = this.seat.id) {
    const { jam } = this.state, { queue, now } = jam, mine = by === this.seat.id;
    if (!mine && !jam.open && !FOR_EVERYONE.includes(wish.do)) return;
    const song = queue.find((s) => s.id === wish.id);
    switch (wish.do) {
      case "add": {
        const added = cleanSong(wish.song);
        if (added?.kind === "youtube" && !this.state.can.youtube) return;
        if (!added || queue.some((s) => s.id === added.id) || now?.song.id === added.id) return;
        if (queue.length >= MAX_QUEUE || (!mine && queue.filter((s) => s.by === by).length >= PER_PERSON)) return;
        this.update({ queue: [...queue, { ...added, by, byName: this.nameOf(by), votes: [], ready: added.kind === "youtube" || this.music.here.has(added.id) }] });
        this.report(added.kind === "youtube" ? "song-youtube" : "song-file", true);
        if (!this.state.jam.now) this.next();
        return;
      }
      case "vote":
        if (song) this.update({ queue: queue.map((s) => (s !== song ? s : { ...s, votes: s.votes.includes(by) ? s.votes.filter((v) => v !== by) : [...s.votes, by] })) });
        return;
      case "remove":
        if (song && (mine || jam.open || song.by === by)) this.update({ queue: queue.filter((s) => s !== song) });
        return;
      case "play": if (now && !now.playing && !now.waiting) this.update({ now: { ...now, playing: true, at: wallClock() + 150 } }); return;
      case "pause": if (now?.playing) this.update({ now: { ...now, playing: false, pos: Math.max(0, this.music.target()) } }); return;
      case "seek": if (now && !now.waiting && Number.isFinite(wish.to)) this.update({ now: { ...now, pos: Math.min(Math.max(0, wish.to), now.song.seconds || Infinity), at: wallClock() + 150 } }); return;
      case "skip": this.next(); return;
      case "pick": if (song) this.begin(song); return;
      case "look": this.changeLook(wish.look, by); return;
      case "tap": // the beat of a YouTube song, tapped by hand
        if (now?.song.kind === "youtube" && wish.tap?.bpm >= 50 && wish.tap.bpm <= 220 && Number.isFinite(wish.tap.at))
          this.update({ now: { ...now, song: { ...now.song, tap: { bpm: wish.tap.bpm, at: wish.tap.at } } } });
        return;
    }
  }
  setOpen(open) { this.update({ open }); }

  changeLook(change, by) {
    const look = cleanLook(change, this.state.jam.look);
    if (look.picture?.id !== this.state.jam.look.picture?.id) look.picture = { ...look.picture, by };
    this.update({ look });
  }

  shareCover(id, url, from) {
    if (!cleanCover(url) || ![this.state.jam.now?.song, ...this.state.jam.queue].some((s) => s?.id === id)) return;
    this.music.setCover(id, url);
    this.peers.forEach((peer) => peer.id !== from && sendJson(peer.channel, { t: "cover", id, url }));
    this.remember();
  }

  // ---------- what plays ----------

  next() {
    const { queue } = this.state.jam;
    const song = queue.find((s) => s.ready) ?? queue[0];
    if (song) this.begin(song); else this.update({ now: null });
  }
  begin(song) {
    this.update({ now: { song, pos: 0, at: wallClock(), playing: false, waiting: true }, queue: this.state.jam.queue.filter((s) => s !== song) });
  }

  // A song starts once it is ready on this computer, a moment ahead so that everyone starts together.
  launch() {
    const { now } = this.state.jam, { song } = now, entry = this.music.deck.loaded.get(song.id);
    if (song.kind === "youtube") {
      if (this.music.tube.playing || wallClock() - now.at > 6000) this.update({ now: { ...now, waiting: false, playing: true, at: wallClock(), pos: this.music.tube.position ?? 0 } });
      return;
    }
    if (entry?.failed) { this.report("song-failed", true); this.announce(`“${song.title}” can't be played in the host's browser`); return this.next(); }
    if (entry?.buffer) return this.update({ now: { ...now, song: { ...song, seconds: entry.buffer.duration }, waiting: false, playing: true, pos: 0, at: wallClock() + 700 } });
    if (this.music.here.has(song.id)) { now.at = wallClock(); return; } // only the browser's sound lock is in the way
    if (wallClock() - now.at > WAIT_FOR_SONG) { this.report("song-failed", true); this.announce(`“${song.title}” never arrived from ${song.byName}`); this.next(); }
  }

  onTubeEnded(video) { if (this.state.jam.now?.song.video === video && !this.state.jam.now.waiting) this.next(); }
  onTubeProblem(why, video) {
    const { now } = this.state.jam;
    if (why === "load") return this.set({ notice: "YouTube didn't load. An ad blocker or your network may be stopping it." });
    if (now?.song.video !== video) return;
    this.report("song-failed", true);
    this.announce(why === "refused" ? `“${now.song.title}” isn't allowed on other websites` : `“${now.song.title}” can't be played`);
    this.next();
  }

  followTube() {
    const { now } = this.state.jam, { tube } = this.music;
    if (!now?.playing || now.song.kind !== "youtube" || !tube.playing) return;
    if (tube.duration && Math.abs(tube.duration - now.song.seconds) > 1) return this.update({ now: { ...now, song: { ...now.song, seconds: tube.duration } } });
    // An ad or slow start holds the host's player up: the room waits for it instead of leaving it behind.
    const off = (tube.position ?? 0) - this.music.target();
    this.behind = Math.abs(off) > 1.2 ? (this.behind || 0) + 1 : 0;
    if (this.behind > 4) { this.behind = 0; this.update({ now: { ...now, pos: tube.position, at: wallClock() } }); }
  }

  // ---------- passing songs on ----------

  addMedia(peer) {
    peer.files = new Courier(peer.pc.createDataChannel("files"), {
      find: (id) => this.music.find(id),
      arrived: (id, blob) => this.music.arrived(id, blob),
      progress: (id, part) => this.music.onProgress(id, part),
    });
  }
  onArrived(id) {
    const { queue, now } = this.state.jam;
    if (now?.song.id === id) this.update({ now: { ...now, song: { ...now.song, ready: true } } });
    else this.update({ queue: queue.map((s) => (s.id === id ? { ...s, ready: true } : s)) });
  }
  collect() {
    const { queue, now, look } = this.state.jam, wanted = new Map();
    const picture = look.picture && { ...look.picture, type: "image/jpeg" };
    for (const file of [now?.song, picture, ...queue])
      if (file?.size && !this.music.here.has(file.id) && !wanted.has(file.by)) wanted.set(file.by, file);
    this.peers.forEach((peer) => peer.files?.want(wanted.get(peer.id) ?? null));
    // Someone who left took their unsent songs with them.
    const gone = queue.filter((s) => !s.ready && s.by !== this.seat.id && !this.state.people.some((p) => p.id === s.by));
    if (gone.length && this.state.people.length) this.update({ queue: queue.filter((s) => !gone.includes(s)) });
  }

  greet(peer) {
    sendJson(peer.channel, { t: "jam", jam: this.state.jam });
    for (const [id, url] of Object.entries(this.state.covers)) sendJson(peer.channel, { t: "cover", id, url });
  }
  onQuickMessage(peer, message) {
    if (!["ping", "act", "cover"].includes(message.t)) return false;
    const now = performance.now();
    if (now - (peer.quickAt ?? -1e9) > 10_000) { peer.quickAt = now; peer.quick = 0; }
    if (++peer.quick > 150) return true;
    if (message.t === "ping") sendJson(peer.channel, { t: "pong", sent: message.sent, host: wallClock() });
    if (message.t === "act" && message.wish && typeof message.wish === "object") this.act(message.wish, peer.id);
    if (message.t === "cover" && [this.state.jam.now?.song, ...this.state.jam.queue].some((s) => s?.id === message.id && s.by === peer.id)) this.shareCover(message.id, message.url, peer.id);
    return true;
  }

  // ---------- upkeep ----------

  onTick() {
    super.onTick();
    const { now } = this.state.jam;
    if (now?.waiting) this.launch();
    else if (now?.playing && now.song.seconds && this.music.target() >= now.song.seconds + (now.song.kind === "youtube" ? 3 : 0)) this.next();
    this.followTube();
    this.collect();
    this.music.tick();
    if (this.ticks % 2 === 0) this.broadcast({ t: "alive" });
  }
  onClosed() { this.music.close(true); try { localStorage.removeItem(keyOf(this.seat.code)); } catch {} }
  stop() { super.stop(); this.music.close(Boolean(this.state.ended)); }
}
