import { HubSession } from "../hub";
import { sendJson } from "../session";
import { Courier } from "./courier";
import { Music, noMusic, wallClock } from "./music";
import { MAX_PAST, MAX_QUEUE, REPEATS, cleanCover, cleanLook, cleanSong, emptyJam, fresh, inOrder, shuffled } from "./rules";

const keyOf = (code) => `jam:${code}`;
const PER_PERSON = 100, WAIT_FOR_SONG = 30_000, PAST_BYTES = 1.5e9; // played songs stay on this device up to here, so you can go back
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
    const { queue, now, past } = this.state.jam, here = (song) => song.kind === "youtube" || this.music.here.has(song.id);
    // Songs that were on their way when the page closed still are; the host's own can't come from anyone else.
    const keep = (song) => here(song) || song.by !== this.seat.id;
    this.update({ queue: queue.filter(keep).map((s) => ({ ...s, ready: here(s) })), now: now && here(now.song) ? now : null, past: past.filter(here) });
    super.start();
  }

  // ---------- the one place the room changes ----------

  update(change) {
    const jam = { ...this.state.jam, ...change };
    if (change.queue) jam.queue = inOrder(change.queue);
    if (change.past) {
      let bytes = 0;
      jam.past = change.past.slice(-MAX_PAST).reverse().filter((s) => (bytes += s.size || 0) < PAST_BYTES || !s.size).reverse();
    }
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
    const ids = Array.isArray(wish.ids) ? wish.ids : [wish.id], picked = queue.filter((s) => ids.includes(s.id));
    switch (wish.do) {
      case "add": {
        const next = [...queue];
        for (const one of Array.isArray(wish.songs) ? wish.songs.slice(0, MAX_QUEUE) : [wish.song]) {
          const added = cleanSong(one);
          if (added?.kind === "youtube" && !this.state.can.youtube) continue;
          if (!added || next.some((s) => s.id === added.id) || now?.song.id === added.id) continue;
          if (next.length >= MAX_QUEUE || (!mine && next.filter((s) => s.by === by).length >= PER_PERSON)) break;
          const song = { ...added, by, byName: this.nameOf(by), votes: [], n: (this.count = (this.count ?? Math.max(0, ...queue.map((s) => s.n || 0))) + 1), ready: added.kind === "youtube" || this.music.here.has(added.id) };
          if (jam.shuffle) next.splice(Math.floor(Math.random() * (next.length + 1)), 0, song); else next.push(song);
          this.report(added.kind === "youtube" ? "song-youtube" : "song-file", true);
        }
        if (next.length === queue.length) return;
        this.update({ queue: next });
        if (!this.state.jam.now) this.next();
        return;
      }
      case "vote":
        if (song) this.update({ queue: queue.map((s) => (s !== song ? s : { ...s, votes: s.votes.includes(by) ? s.votes.filter((v) => v !== by) : [...s.votes, by] })) });
        return;
      case "remove":
        this.update({ queue: queue.filter((s) => !picked.includes(s) || !(mine || jam.open || s.by === by)) });
        return;
      case "first": if (picked.length) this.update({ queue: [...picked.map((s) => ({ ...s, pin: true })), ...queue.filter((s) => !picked.includes(s))] }); return;
      case "shuffle": {
        const on = !jam.shuffle;
        this.update({ shuffle: on, queue: on ? shuffled(queue) : [...queue].sort((a, b) => (a.n || 0) - (b.n || 0)) });
        return;
      }
      case "repeat": if (REPEATS.includes(wish.repeat)) this.update({ repeat: wish.repeat }); return;
      case "back": this.back(); return;
      case "again": if (!now && jam.past.length) { this.update({ queue: [...jam.past.map(fresh), ...queue], past: [] }); this.next(); } return;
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

  // On to the next song. What was playing goes to the back of the line when everything repeats, and can always be gone back to.
  next() {
    const { queue, now, past, repeat, shuffle } = this.state.jam, done = now?.song, line = [...queue];
    if (done && repeat === "all" && line.length < MAX_QUEUE) {
      const half = Math.ceil(line.length / 2); // shuffled, but not straight after itself
      line.splice(shuffle ? half + Math.floor(Math.random() * (line.length - half + 1)) : line.length, 0, fresh(done));
    }
    const song = line.find((s) => s.ready) ?? line[0];
    this.set({ jam: { ...this.state.jam, queue: line, past: done ? [...past.filter((s) => s.id !== done.id), fresh(done)] : past } });
    if (song) this.begin(song, false); else this.update({ now: null, past: this.state.jam.past });
  }
  // The song ran out by itself.
  finished() { const { now, repeat } = this.state.jam; if (now && repeat === "one") this.begin(now.song, false); else this.next(); }
  back() {
    const { now, past, queue } = this.state.jam, song = past.at(-1);
    if (now && (!song || this.music.heard() > 4)) return now.waiting ? undefined : this.update({ now: { ...now, pos: 0, at: wallClock() + 150 } });
    if (!song) return;
    this.set({ jam: { ...this.state.jam, past: past.slice(0, -1), queue: [...(now ? [{ ...fresh(now.song), pin: true }] : []), ...queue.filter((s) => s.id !== song.id)] } });
    this.begin(song, false);
  }
  begin(song, keep = true) {
    const { now, past, queue } = this.state.jam;
    this.update({ now: { song, pos: 0, at: wallClock(), playing: false, waiting: true }, queue: queue.filter((s) => s.id !== song.id),
      past: keep && now ? [...past.filter((s) => s.id !== now.song.id), fresh(now.song)] : past });
  }

  // A song starts once it is ready on this computer, a moment ahead so that everyone starts together.
  launch() {
    const { now } = this.state.jam, { song } = now, entry = this.music.deck.loaded.get(song.id);
    if (song.kind === "youtube") {
      const { tube } = this.music; // the clock starts when the picture really does, so the bar is never ahead of it
      if (tube.playing || (!tube.ready && wallClock() - now.at > 15_000)) this.update({ now: { ...now, song: { ...song, seconds: tube.duration || song.seconds }, waiting: false, playing: true, at: wallClock(), pos: tube.position ?? 0 } });
      return;
    }
    if (entry?.failed) { this.report("song-failed", true); this.announce(`“${song.title}” can't be played in the host's browser`); return this.next(); }
    if (entry?.length) return this.update({ now: { ...now, song: { ...song, seconds: entry.length }, waiting: false, playing: true, pos: 0, at: wallClock() + 450 } });
    if (this.music.here.has(song.id)) { now.at = wallClock(); return; } // only the browser's sound lock is in the way
    if (wallClock() - Math.max(now.at, this.music.progressAt ?? 0) > WAIT_FOR_SONG) { this.report("song-failed", true); this.announce(`“${song.title}” never arrived from ${song.byName}`); this.next(); }
  }

  onTubeEnded(video) { if (this.state.jam.now?.song.video === video && !this.state.jam.now.waiting) this.finished(); }
  onTube() { if (this.state.jam.now?.waiting && this.state.jam.now.song.kind === "youtube" && this.music.tube.playing) this.launch(); }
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
    this.behind = Math.abs(off) > 0.5 ? (this.behind || 0) + 1 : 0;
    if (this.behind > 2) { this.behind = 0; this.update({ now: { ...now, pos: tube.position, at: wallClock() } }); }
  }

  // ---------- passing songs on ----------

  addMedia(peer) {
    peer.files = new Courier(peer.pc.createDataChannel("files"), {
      find: (id, full) => this.music.find(id, full),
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
    this.peers.forEach((peer) => { const next = wanted.get(peer.id); peer.files?.want(next ? { ...next, full: this.music.full.has(next.id) } : null); });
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
    else if (now?.playing && now.song.seconds && this.music.target() >= now.song.seconds + (now.song.kind === "youtube" ? 3 : 0)) this.finished();
    this.followTube();
    this.collect();
    this.music.tick();
    if (this.ticks % 2 === 0) this.broadcast({ t: "alive" });
  }
  onClosed() { this.music.close(true); try { localStorage.removeItem(keyOf(this.seat.code)); } catch {} }
  stop() { super.stop(); this.music.close(Boolean(this.state.ended)); }
}
