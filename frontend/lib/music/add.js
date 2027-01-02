// Turns files and links into songs for the queue: reads the title, artist and cover from the file itself.
import { MAX_PICTURE, songType } from "./rules";

export async function readSong(file) {
  const type = songType(file.name);
  if (!type) throw new Error(`“${file.name}” isn't a song this room can play. MP3, M4A, FLAC, WAV and OGG work.`);
  if (!file.size) throw new Error(`“${file.name}” is empty.`);
  const song = { id: crypto.randomUUID(), kind: "file", type, size: file.size, seconds: 0, title: "", artist: "" };
  let cover = null;
  try {
    const { ALL_FORMATS, BlobSource, Input } = await import("mediabunny");
    const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
    song.seconds = (await input.computeDuration()) || 0;
    const tags = await input.getMetadataTags();
    song.title = tags.title || ""; song.artist = tags.artist || "";
    const picture = tags.images?.find((i) => i.kind === "coverFront") ?? tags.images?.[0];
    if (picture) cover = await shrink(new Blob([picture.data], { type: picture.mimeType }), 128, 0.7).then(dataUrl).catch(() => null);
  } catch { /* an unusual file: the browser may still play it */ }
  if (!song.title) {
    const name = file.name.replace(/\.[^.]+$/, "").replace(/_/g, " ").trim(), split = name.match(/^(?:\d+[ .-]+)?(.+?) - (.+)$/);
    [song.artist, song.title] = split ? [song.artist || split[1], split[2]] : [song.artist, name];
  }
  return { song, cover };
}

// A lossless file can be a hundred times what it needs to be on its way through the air. This makes a copy that
// sounds the same to nearly everyone and arrives in seconds. The owner goes on hearing the original.
export async function lighter(blob) {
  const { ALL_FORMATS, BlobSource, BufferTarget, Conversion, Input, Output, WebMOutputFormat, canEncodeAudio } = await import("mediabunny");
  if (!(await canEncodeAudio("opus", { bitrate: 256_000, numberOfChannels: 2, sampleRate: 48_000 }))) return null;
  const output = new Output({ format: new WebMOutputFormat(), target: new BufferTarget() });
  const conversion = await Conversion.init({ input: new Input({ formats: ALL_FORMATS, source: new BlobSource(blob) }), output, audio: { codec: "opus", bitrate: 256_000, sampleRate: 48_000, numberOfChannels: 2 }, video: { discard: true }, tags: {}, showWarnings: false });
  if (!conversion.isValid) return null;
  await conversion.execute();
  const light = new Blob([output.target.buffer], { type: "audio/webm" });
  return light.size < blob.size ? light : null;
}

async function shrink(blob, size, quality) {
  const image = await createImageBitmap(blob), scale = Math.min(1, size / Math.max(image.width, image.height));
  const canvas = Object.assign(document.createElement("canvas"), { width: Math.max(1, Math.round(image.width * scale)), height: Math.max(1, Math.round(image.height * scale)) });
  canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error())), "image/jpeg", quality));
}
const dataUrl = (blob) => new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = reject; r.readAsDataURL(blob); });

// Redrawing the picture also drops anything hidden in it, such as where a photo was taken.
export async function readPicture(file) {
  let blob;
  try { blob = await shrink(file, 1600, 0.82); } catch { throw new Error("That picture can't be opened. Choose a JPG, PNG or WebP."); }
  if (blob.size > MAX_PICTURE) blob = await shrink(blob, 1000, 0.7);
  return { id: crypto.randomUUID(), blob };
}
