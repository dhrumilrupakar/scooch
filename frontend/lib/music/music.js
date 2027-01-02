// The part of a music room that is the same for everyone: fetching songs, playing them at the
// shared moment, and telling the lights what is going on. Who decides is up to host.js and guest.js.
import { api } from "../api";
import { readPicture, readSong } from "./add";
import { CameraStyle } from "./camera";
import { Deck } from "./deck";
import { pulseOf, pulseOfTap, quiet } from "./pulse";
import { cleanCover, emptyJam } from "./rules";
import { songs } from "./store";
import { Tube, youtubeId } from "./tube";

const load = (key, otherwise) => { try { return JSON.parse(localStorage.getItem(key)) ?? otherwise; } catch { return otherwise; } };
const save = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} };

export const wallClock = () => performance.timeOrigin + performance.now();
export const noMusic = { jam: emptyJam, covers: {}, sound: { asleep: true, loading: false, missing: false, progress: null, analysed: false }, volume: 0.8, dip: true, adding: 0, notice: null, picture: null, calm: false, camera: { look: "none", backdrop: "none", busy: false } };

export class Music {
  constructor(session) {
    this.session = session;
    this.here = new Set();    // files this device has
    this.offset = 0;          // the host's clock minus ours
    this.deck = new Deck(() => this.tick());
    this.tube = new Tube({
      onEnded: (video) => session.onTubeEnded?.(video),
      onProblem: (why, video) => session.onTubeProblem?.(why, video),
      onChange: () => this.tick(),
    });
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
  pulse() {
    const { now } = this;
    if (!now || !now.playing) return quiet;
    if (now.song.kind === "youtube") return this.tube.playing ? pulseOfTap(now.song.tap, this.target()) : quiet;
    return pulseOf(this.deck.loaded.get(now.song.id)?.song, this.deck.position ?? this.target());
  }

  // ---------- what you can do ----------

  wake() { this.deck.wake(); this.tube.nudge(); this.applyVolume(); this.tick(); }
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
    const wanted = volume ** 1.6 * (dip && faces.speaking.length ? 0.35 : 1);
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
        await songs.put(song.id, new Blob([file], { type: song.type }));
        this.here.add(song.id);
        this.session.act({ do: "add", song });
        if (cleanCover(cover)) this.session.shareCover(song.id, cover);
      } catch (error) { this.session.set({ notice: error.message }); }
      this.session.set({ adding: this.state.adding - 1 });
    }
  }

  async addLink(link) {
    this.wake();
    const video = youtubeId(link);
    if (!video) throw new Error(/spotify|apple\.com/.test(link) ? "Spotify and Apple Music links can't play here. Paste the song's YouTube link, or add the file." : "That isn't a YouTube link.");
    await this.addVideo(video);
  }
  async addVideo(video) {
    const { title, artist } = await api(`/rooms/${this.session.seat.code}/youtube/${video}`, { token: this.session.seat.token });
    this.session.act({ do: "add", song: { id: crypto.randomUUID(), kind: "youtube", video, title, artist: artist.replace(/ - Topic$/, "") } });
  }

  async addPicture(file) {
    const { id, blob } = await readPicture(file);
    await songs.put(id, blob);
    this.here.add(id);
    this.session.act({ do: "look", look: { scene: "picture", picture: { id, size: blob.size } } });
  }

  setCover(id, url) { if (cleanCover(url)) this.session.set({ covers: { ...this.state.covers, [id]: url } }); }

  // ---------- files ----------

  async find(id) { return this.here.has(id) ? songs.get(id) : null; }
  async arrived(id, blob) {
    await songs.put(id, blob);
    this.here.add(id);
    this.session.onArrived?.(id);
    this.tick();
  }
  // After a refresh, see what is still on this device.
  async lookAround() {
    const { now, queue, look } = this.jam;
    for (const id of [now?.song.id, look.picture?.id, ...queue.map((s) => s.id)])
      if (id && !this.here.has(id) && (await songs.get(id))) this.here.add(id);
  }
  forgetUnused() {
    const { now, queue, look } = this.jam, used = new Set([now?.song.id, look.picture?.id, ...queue.map((s) => s.id)]);
    for (const id of this.here) if (!used.has(id)) { this.here.delete(id); songs.remove(id); }
    const covers = Object.fromEntries(Object.entries(this.state.covers).filter(([id]) => used.has(id)));
    if (Object.keys(covers).length !== Object.keys(this.state.covers).length) this.session.set({ covers });
  }

  // ---------- twice a second, and whenever something changes ----------

  tick() {
    if (this.closed) return;
    const { now } = this, song = now?.song, target = this.target();
    const isFile = song?.kind === "file", entry = isFile ? this.deck.loaded.get(song.id) : null;
    if (isFile && !entry && this.here.has(song.id)) this.prepare(song.id);
    const next = this.jam.queue[0];
    const soon = next?.kind === "file" && song?.seconds && song.seconds - target < 25;
    if (soon && this.here.has(next.id) && !this.deck.loaded.has(next.id)) this.prepare(next.id);
    this.deck.keep([song?.id, soon ? next.id : null]);

    if (isFile) this.deck.follow(song.id, target, now.playing); else if (this.deck.playing) this.deck.silence();
    this.tube.show(song?.kind === "youtube" ? song.video : null);
    if (song?.kind === "youtube") this.tube.follow(target, now.playing);
    this.applyVolume();

    const sound = {
      asleep: isFile ? !this.deck.awake : song ? Boolean(this.tube.blocked) : false,
      loading: isFile && !entry?.buffer && !entry?.failed, failed: Boolean(entry?.failed),
      progress: isFile && !this.here.has(song.id) ? this.progress?.id === song.id ? this.progress.part : 0 : null,
      analysed: Boolean(entry?.song),
    };
    if (JSON.stringify(sound) !== JSON.stringify(this.state.sound)) this.session.set({ sound });
    this.showPicture();
  }
  async prepare(id) {
    if (!this.deck.ctx || this.preparing === id) return;
    this.preparing = id;
    const blob = await songs.get(id);
    if (blob) await this.deck.load(id, blob); else this.here.delete(id);
    this.preparing = null;
  }
  onProgress(id, part) { this.progress = { id, part: Math.round(part * 50) / 50 }; if (id === this.now?.song.id) this.tick(); }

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
