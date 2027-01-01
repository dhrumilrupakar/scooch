import { languageCode, languageName } from "./language";
import { mergeCues, parseSubtitleFile } from "./subtitle-text";

export const noCaptions = { tracks: [], choice: null, cues: [], loading: false };
const remembered = {
  get() { try { return JSON.parse(localStorage.getItem("subtitles")); } catch { return null; } },
  set(value) { try { localStorage.setItem("subtitles", JSON.stringify(value)); } catch {} },
};

// What one person has chosen to read. The host gets the words from the file, viewers from the host.
export class Captions {
  constructor(session, ask) {
    this.session = session;
    this.ask = ask; // requests the words of a track
    this.store = new Map();
  }
  get state() { return this.session.state.captions; }
  set(patch) { this.session.set({ captions: { ...this.state, ...patch } }); }

  setTracks(tracks, film, suggested = null) {
    if (film !== this.film) {
      this.film = film;
      this.store.clear();
      this.own = false;
      this.set({ tracks, choice: null, cues: [], loading: false });
    } else this.set({ tracks });
    if (this.own) return;
    // Your last choice wins; until you have made one, you see what the host sees.
    const last = remembered.get(), usable = tracks.filter((t) => t.text);
    const choice = last?.off ? null : last?.language ? usable.find((t) => t.language === last.language)?.id ?? null : suggested;
    if (choice !== this.state.choice) this.show(choice);
  }

  choose(id) {
    this.own = true;
    const track = this.state.tracks.find((t) => t.id === id);
    if (id == null) remembered.set({ off: true });
    else if (track?.language) remembered.set({ language: track.language });
    this.show(id);
  }

  show(id) {
    const have = this.store.get(id);
    this.set({ choice: id, cues: have?.cues ?? [], loading: id != null && !have?.done });
    if (id != null && !have?.done) this.ask(id);
  }

  receive(id, cues, done, fresh) {
    const have = (!fresh && this.store.get(id)) || { cues: [] };
    const next = { cues: cues.length ? mergeCues(have.cues, cues) : have.cues, done };
    this.store.set(id, next);
    if (this.state.choice === id) this.set({ cues: next.cues, loading: !done });
  }
}

// The host's side: reads the file in the background and passes words on to whoever wants them.
export class CaptionSource {
  constructor({ onTracks, onCues }) { Object.assign(this, { onTracks, onCues }); this.extra = 0; }

  open(file) {
    this.worker?.terminate();
    this.tracks = [];
    this.asked = new Set();
    this.extras = new Map();
    this.onTracks([]);
    const worker = (this.worker = new Worker(new URL("./subtitles.worker.js", import.meta.url), { type: "module" }));
    worker.onmessage = ({ data }) => {
      if (data.failed) { console.warn("Reading subtitles failed", data.failed); if (data.want != null) this.onCues(data.want, [], true); return; }
      if (data.tracks) {
        this.tracks = data.tracks.map(({ id, language, name, text }) => {
          const words = languageName(language);
          return { id, language: languageCode(language), text, label: [words || (!name && `Subtitles ${id + 1}`), name].filter(Boolean).join(", ").slice(0, 80) };
        });
        this.onTracks(this.tracks);
      } else this.onCues(data.id, data.cues, data.done);
    };
    worker.postMessage({ file });
  }

  want(id, near) {
    if (this.asked.has(id) || !this.tracks.some((t) => t.id === id && t.text)) return;
    this.asked.add(id);
    this.worker.postMessage({ want: id, near });
  }

  async add(file) {
    const cues = file.size < 8e6 ? parseSubtitleFile(await file.arrayBuffer()) : [];
    if (!cues.length) return null;
    const id = `file-${++this.extra}`;
    this.asked.add(id);
    this.tracks = [...this.tracks, { id, language: "", text: true, label: file.name.replace(/\.[^.]+$/, "").slice(0, 80) }];
    this.onTracks(this.tracks);
    this.onCues(id, cues, true);
    return id;
  }

  close() { this.worker?.terminate(); }
}
