// What a music room is made of, and what anyone may ask of it. Guests' requests are checked by the host.
import { youtubeId } from "./tube";

export const MAX_SONG = 80e6, MAX_SECONDS = 15 * 60, MAX_QUEUE = 60, MAX_PICTURE = 3e6;
export const SCENES = [["liquid", "Liquid light"], ["garage", "The garage"], ["tunnel", "Night drive"], ["rain", "Rainy window"], ["aurora", "Northern lights"], ["lava", "Lava lamp"], ["picture", "Your picture"]];
export const EFFECTS = [["drops", "Glowing drops"], ["lasers", "Lasers"], ["disco", "Mirror ball"], ["smoke", "Smoke"], ["confetti", "Confetti on drops"]];
export const FILTERS = [["none", "None"], ["tape", "Old tape"], ["mirror", "Kaleidoscope"], ["pixels", "Pixels"], ["heat", "Heat map"], ["mono", "Black and white"]];
// Each set of lights: background, main, second and spark color.
export const LIGHTS = {
  ember: ["Ember", ["#140508", "#ff8a45", "#b5265a", "#f3d0ff"]],
  deep: ["Deep sea", ["#011d1c", "#16c2b4", "#5a4be0", "#f0cdff"]],
  sodium: ["Street lamp", ["#160b05", "#ff8a1f", "#c22e12", "#ffe2a8"]],
  arcade: ["Arcade", ["#0a0620", "#ff2e88", "#2b6bff", "#8dfff2"]],
  lagoon: ["Lagoon", ["#03141a", "#12c7b0", "#1f5fd6", "#d9fff0"]],
  neon: ["Lime sign", ["#07120a", "#9be81e", "#109a6c", "#f6ffd1"]],
  rose: ["Dusk", ["#170812", "#ff6f61", "#8a3ab9", "#ffd9c7"]],
  snow: ["White light", ["#0b0e13", "#dfe9f5", "#6f87a6", "#ffffff"]],
};
export const DEFAULT_LOOK = { scene: "liquid", lights: "ember", filter: "none", effects: ["drops"], picture: null };
export const emptyJam = { queue: [], now: null, look: DEFAULT_LOOK, open: false };

const TYPES = { mp3: "audio/mpeg", m4a: "audio/mp4", aac: "audio/aac", flac: "audio/flac", wav: "audio/wav", ogg: "audio/ogg", opus: "audio/ogg", weba: "audio/webm" };
export const ACCEPT_SONGS = Object.keys(TYPES).map((e) => `.${e}`).join(",") + ",audio/*";
export const songType = (name) => TYPES[name.match(/\.([a-z0-9]+)$/i)?.[1].toLowerCase()];

const text = (value, max) => (typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max) : "");
const isId = (value) => typeof value === "string" && /^[0-9a-f-]{36}$/.test(value);
const has = (list, value) => list.some(([id]) => id === value);

export function cleanSong(song) {
  if (!isId(song?.id)) return null;
  const common = { id: song.id, title: text(song.title, 200) || "Untitled", artist: text(song.artist, 100) };
  const seconds = Number(song.seconds) || 0;
  if (song.kind === "youtube")
    return youtubeId(String(song.video)) === song.video ? { ...common, kind: "youtube", video: song.video, seconds: 0 } : null;
  if (song.kind !== "file" || !Object.values(TYPES).includes(song.type) || !(song.size > 0 && song.size <= MAX_SONG) || seconds < 0 || seconds > MAX_SECONDS) return null;
  return { ...common, kind: "file", type: song.type, size: song.size, seconds };
}

export function cleanLook(change, look) {
  const next = { ...look };
  if (has(SCENES, change?.scene)) next.scene = change.scene;
  if (Object.hasOwn(LIGHTS, change?.lights)) next.lights = change.lights;
  if (has(FILTERS, change?.filter)) next.filter = change.filter;
  if (Array.isArray(change?.effects)) next.effects = EFFECTS.map(([id]) => id).filter((id) => change.effects.includes(id));
  if (isId(change?.picture?.id) && change.picture.size > 0 && change.picture.size <= MAX_PICTURE)
    next.picture = { id: change.picture.id, size: change.picture.size };
  if (next.scene === "picture" && !next.picture) next.scene = look.scene;
  return next;
}

export const cleanCover = (url) => (typeof url === "string" && url.length < 24_000 && /^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/.test(url) ? url : null);

// Most wanted first; equal votes keep the order they were added in.
export const inOrder = (queue) => queue.map((song, i) => [song, i]).sort(([a, i], [b, j]) => b.votes.length - a.votes.length || i - j).map(([song]) => song);
