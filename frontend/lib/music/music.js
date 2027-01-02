// The part of a music room that is the same for everyone: fetching songs, playing them at the
// shared moment, and telling the lights what is going on. Who decides is up to host.js and guest.js.
import { api } from "../api";
import { lighter, readPicture, readSong } from "./add";
import { CameraStyle } from "./camera";
import { Deck } from "./deck";
import { pulseOf, pulseOfTap, quiet } from "./pulse";
import { findLinks } from "./links";
import { MAX_QUEUE, cleanCover, emptyJam } from "./rules";
import { playlists } from "./playlists";
import { songs } from "./store";
import { Tube, readPlaylist } from "./tube";

const load = (key, otherwise) => { try { return JSON.parse(localStorage.getItem(key)) ?? otherwise; } catch { return otherwise; } };
const save = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} };

export const wallClock = () => performance.timeOrigin + performance.now();
export const noMusic = { jam: emptyJam, covers: {}, sound: { asleep: true, loading: false, missing: false, progress: null, analysed: false }, volume: 0.8, dip: true, adding: 0, notice: null, picture: null, calm: false, camera: { look: "none", backdrop: "none", busy: false } };

export class Music {
  constructor(session) {
    this.session = session;
    this.here = new Set();    // files this device has
    this.full = new Set();    // songs whose light copy this browser can't play
    this.light = new Map();   // light copies for the others, made or being made
    this.offset = 0;          // the host's clock minus ours
    this.deck = new Deck(() => this.tick());
    this.tube = new Tube({
      onEnded: (video) => session.onTubeEnded?.(video),
      onProblem: (why, video) => session.onTubeProblem?.(why, video),
      onChange: () => { session.onTube?.(); this.tick(); },
      onPressed: (what) => this.pressed(what),
    });
    session.faces.onSpeaking = () => this.applyVolume();
    const calm = load("calm", null) ?? matchMedia("(prefers-reduced-motion: reduce)").matches;
    session.set({ volume: load("volume", 0.8), dip: load("dip", true), calm });
    this.camera = session.faces.style = new CameraStyle({
      room: () => ({ pulse: this.pulse(), look: this.jam.look, canvas: this.lights?.copy }),
      changed: (track) => session.faces.swapVideo(track),
      problem: (notice) => session.set({ notice, camera: { ...this.state.camera, backdrop: this.camera.backdrop, look: this.camera.look } }),
    });
  }
  get state() { return this.session.state; }
  get jam() { return this.state.jam; }
  get now() { return this.jam.now; }
  hostClock() { return wallClock() + this.offset; }

  // Where the song should be at this moment. Negative just before it starts.
  target() {
    const { now } = this;
    if (!now) return 0;
    return now.playing ? now.pos + (this.hostClock() - now.at) / 1000 : now.pos;
  }
  // What the progress bar shows: where the sound or picture really is, not where it was meant to be.
  heard() {
    const { now } = this;
    if (!now || now.waiting) return 0;
    const real = now.song.kind === "youtube" ? (this.tube.status === 0 ? null : this.tube.position) : this.deck.playing?.id === now.song.id ? this.deck.position : null;
    return Math.max(0, now.playing ? real ?? this.target() : now.pos);
  }
  get mayRun() { return this.session.seat.role === "host" || this.jam.open; }
  // Somebody used YouTube's own button instead of ours.
  pressed(what) {
    if (this.mayRun) this.session.act({ do: what });
    else this.session.set({ notice: `Only the host can ${what} the music.` });
  }

  pulse() {
    const { now } = this;
    if (!now || !now.playing) return quiet;
    if (now.song.kind === "youtube") return this.tube.playing ? pulseOfTap(now.song.tap, this.target()) : quiet;
    const entry = this.deck.loaded.get(now.song.id);
    if (entry?.reel && !entry.song) return pulseOfTap(null, this.target());
    return pulseOf(entry?.song, this.deck.position ?? this.target());
  }

  // ---------- what you can do ----------

  // Any touch may wake the sound, but only the play button starts a video the browser held back: otherwise the
  // same click would start it on the way down and pause it on the way up.
  wake() { this.deck.wake(); if (this.now?.playing) this.tube.nudge(); this.applyVolume(); this.tick(); }
  start() { this.wake(); this.tube.nudge(); }
  setVolume(volume) { this.session.set({ volume }); save("volume", volume); this.applyVolume(); }
  setDip(dip) { this.session.set({ dip }); save("dip", dip); this.applyVolume(); }
  setCalm(calm) { this.session.set({ calm }); save("calm", calm); }
  async setCamera(change) {
    this.session.set({ camera: { ...this.state.camera, ...change, busy: true } });
    if (this.lights) this.lights.wanted = this.state.camera.backdrop === "room";
    await this.camera.choose(change);
    this.session.set({ camera: { ...this.state.camera, busy: false } });
  }
  applyVolume() {
    const { volume, dip, faces } = this.state;
    const wanted = volume ** 1.6 * (dip && faces.speaking.length ? 0.22 : 1);
    if (wanted === this.applied && this.deck.ctx === this.appliedTo) return;
    this.applied = wanted; this.appliedTo = this.deck.ctx;
    this.deck.setVolume(wanted); this.tube.setVolume(wanted);
  }

  async addFiles(files) {
    this.wake();
    this.session.set({ notice: null, adding: this.state.adding + files.length });
    for (const file of files) {
      try {
        const { song, cover } = await readSong(file);
        if (this.jam.queue.length >= MAX_QUEUE) throw new Error(`The queue is full at ${MAX_QUEUE} songs.`);
        await songs.put(song.id, new Blob([file], { type: song.type }));
        this.here.add(song.id);
        this.session.act({ do: "add", song });
        if (cleanCover(cover)) this.session.shareCover(song.id, cover);
      } catch (error) { this.session.set({ notice: error.message }); }
      this.session.set({ adding: this.state.adding - 1 });
    }
  }

  // Any number of links at once. `box` is where YouTube's player may show while it reads a playlist.
  async addLinks(text, box) {
    this.wake();
    const { videos, lists } = findLinks(text);
    if (!videos.length && !lists.length) throw new Error(/spotify|apple\.com/.test(text) ? "Spotify and Apple Music links can't play here. Paste the song's YouTube link, or add the file." : "That isn't a YouTube link.");
    for (const list of lists) videos.push(...(await readPlaylist(list, box)).map((video) => ({ video })));
    return this.addVideos(videos);
  }
  // Looks the titles up a few at a time, and adds them in the order they were given.
  async addVideos(all) {
    this.wake();
    const videos = all.slice(0, MAX_QUEUE - this.jam.queue.length), { code, token } = this.session.seat;
    if (!videos.length) throw new Error(`The queue is full at ${MAX_QUEUE} songs.`);
    let added = 0, problem;
    this.session.set({ adding: this.state.adding + videos.length });
    for (let i = 0; i < videos.length; i += 5) {
      const some = videos.slice(i, i + 5);
      const found = await Promise.all(some.map(({ video, title, artist, tall }) => api(`/rooms/${code}/youtube/${video}`, { token })
        .then((d) => ({ video, title: d.title, artist: d.artist, tall: tall || d.tall }), (error) => { problem = error; return error.status === 429 || error.status === 502 || !error.status ? { video, title: title ?? "YouTube video", artist, tall } : null; })));
      const good = found.filter(Boolean).map((v) => ({ id: crypto.randomUUID(), kind: "youtube", ...v, artist: (v.artist ?? "").replace(/ - Topic$/, "") }));
      if (good.length) this.session.act({ do: "add", songs: good });
      added += good.length;
      this.session.set({ adding: this.state.adding - some.length });
    }
    if (!added) throw problem;
    return { added, left: all.length - added };
  }

  // ---------- playlists on this device ----------

  // Keeps songs for another time. Files that someone else brought stay theirs, so they're left out.
  async savePlaylist(list, chosen) {
    const mine = chosen.filter((s) => s.kind === "youtube" || (s.by === this.session.seat.id && this.here.has(s.id))), blobs = new Map(), kept = [...(list.songs ?? [])];
    for (const s of mine) {
      if (kept.some((k) => s.kind === "youtube" ? k.video === s.video : k.file === s.id)) continue;
      const cover = this.state.covers[s.id];
      if (s.kind === "youtube") kept.push({ video: s.video, title: s.title, artist: s.artist, tall: s.tall });
      else {
        const blob = await songs.get(s.id);
        if (!blob) continue;
        blobs.set(s.id, blob);
        kept.push({ file: s.id, title: s.title, artist: s.artist, type: s.type, size: s.size, seconds: s.seconds, ...(cover && { cover }) });
      }
    }
    if (!kept.length) throw new Error("There is nothing to keep. Only YouTube songs and files you brought yourself can be saved.");
    await playlists.save({ id: list.id ?? crypto.randomUUID(), name: list.name.trim().slice(0, 60) || "My playlist", songs: kept }, blobs);
    return { kept: kept.length, left: chosen.length - mine.length };
  }
  async addSaved(saved) {
    this.wake();
    const room = MAX_QUEUE - this.jam.queue.length, ready = [], covers = [];
    if (room <= 0) throw new Error(`The queue is full at ${MAX_QUEUE} songs.`);
    for (const s of saved.slice(0, room)) {
      const id = crypto.randomUUID();
      if (s.video) { ready.push({ id, kind: "youtube", video: s.video, title: s.title, artist: s.artist, tall: s.tall }); continue; }
      const blob = await playlists.file(s.file);
      if (!blob) continue;
      await songs.put(id, blob);
      this.here.add(id);
      ready.push({ id, kind: "file", type: s.type, size: s.size, seconds: s.seconds, title: s.title, artist: s.artist });
      if (s.cover) covers.push([id, s.cover]);
    }
    if (!ready.length) throw new Error("Those songs are no longer on this device.");
    this.session.act({ do: "add", songs: ready });
    for (const [id, url] of covers) this.session.shareCover(id, url);
    return ready.length;
  }

  async addPicture(file) {
    const { id, blob } = await readPicture(file);
    await songs.put(id, blob);
    this.here.add(id);
    this.session.act({ do: "look", look: { scene: "picture", picture: { id, size: blob.size } } });
  }

  setCover(id, url) { if (cleanCover(url)) this.session.set({ covers: { ...this.state.covers, [id]: url } }); }

  // ---------- files ----------

  // What to send someone. Big lossless files go out as a light copy, unless they can't play that or ask for the original.
  async find(id, full) {
    if (!this.here.has(id)) return null;
    const blob = await songs.get(id);
    if (!blob || full || blob.size < 30e6 || !/flac|wav/.test(blob.type)) return blob;
    if (!this.light.has(id)) this.light.set(id, lighter(blob).catch(() => null));
    return (await this.light.get(id)) ?? blob;
  }
  async arrived(id, blob) {
    await songs.put(id, blob);
    this.here.add(id);
    this.session.onArrived?.(id);
    this.tick();
  }
  // After a refresh, see what is still on this device.
  async lookAround() {
    const { now, queue, look, past } = this.jam;
    for (const id of [now?.song.id, look.picture?.id, ...queue.map((s) => s.id), ...past.map((s) => s.id)])
      if (id && !this.here.has(id) && (await songs.get(id))) this.here.add(id);
  }
  forgetUnused() {
    const { now, queue, look } = this.jam, used = new Set([now?.song.id, look.picture?.id, ...queue.map((s) => s.id), ...this.jam.past.map((s) => s.id)]);
    for (const id of this.light.keys()) if (!used.has(id)) this.light.delete(id);
    for (const id of this.here) if (!used.has(id)) { this.here.delete(id); songs.remove(id); }
    const covers = Object.fromEntries(Object.entries(this.state.covers).filter(([id]) => used.has(id)));
    if (Object.keys(covers).length !== Object.keys(this.state.covers).length) this.session.set({ covers });
  }

  // ---------- twice a second, and whenever something changes ----------

  tick() {
    if (this.closed) return;
    const { now } = this, song = now?.song, target = this.target();
    const isFile = song?.kind === "file", entry = isFile ? this.deck.loaded.get(song.id) : null;
    if (isFile && !entry && this.here.has(song.id)) this.prepare(song);
    const next = this.jam.repeat === "one" ? null : this.jam.queue[0], stamp = now && `${song.id} ${now.at} ${now.pos} ${now.playing}`;
    const soon = next?.kind === "file" && song?.seconds && song.seconds - target < 25;
    if (soon && this.here.has(next.id) && !this.deck.loaded.has(next.id)) this.prepare(next);
    this.deck.keep([song?.id, soon ? next.id : null]);

    if (isFile) this.deck.follow(song.id, target, now.playing, stamp); else if (this.deck.playing) this.deck.silence();
    this.tube.show(song?.kind === "youtube" ? song.video : null);
    if (song?.kind === "youtube") this.tube.follow({ target, playing: now.playing, waiting: now.waiting, leads: this.session.seat.role === "host", stamp });
    if (entry?.failed && song.by !== this.session.seat.id && !this.full.has(song.id)) { this.full.add(song.id); this.here.delete(song.id); this.deck.loaded.delete(song.id); return this.session.collect(); }
    this.applyVolume();

    const sound = {
      asleep: isFile ? !this.deck.awake : song ? Boolean(this.tube.blocked) : false,
      loading: isFile && !entry?.length && !entry?.failed, failed: Boolean(entry?.failed),
      progress: isFile && !this.here.has(song.id) ? this.progress?.id === song.id ? this.progress.part : 0 : null,
      analysed: Boolean(entry?.song),
    };
    if (JSON.stringify(sound) !== JSON.stringify(this.state.sound)) this.session.set({ sound });
    this.showPicture();
  }
  async prepare({ id, seconds }) {
    if (!this.deck.ctx || this.preparing === id) return;
    this.preparing = id;
    const blob = await songs.get(id);
    if (blob) await this.deck.load(id, blob, seconds); else this.here.delete(id);
    this.preparing = null;
  }
  onProgress(id, part) { this.progressAt = wallClock(); this.progress = { id, part: Math.round(part * 50) / 50 }; if (id === this.now?.song.id) this.tick(); }

  async showPicture() {
    const id = this.jam.look.picture?.id;
    if (!id || this.state.picture?.id === id || this.reading === id || !this.here.has(id)) return;
    this.reading = id;
    const blob = await songs.get(id);
    if (!blob || this.closed) return;
    if (this.state.picture) URL.revokeObjectURL(this.state.picture.url);
    this.session.set({ picture: { id, url: URL.createObjectURL(blob) } });
  }

  close(forget) {
    this.closed = true;
    this.deck.close();
    this.tube.unmount();
    if (this.state.picture) URL.revokeObjectURL(this.state.picture.url);
    if (forget) for (const id of this.here) songs.remove(id);
  }
}
