export const canHost = () =>
  typeof HTMLMediaElement !== "undefined" &&
  "RTCPeerConnection" in window &&
  Boolean(HTMLMediaElement.prototype.captureStream || HTMLMediaElement.prototype.mozCaptureStream);

export const captureStream = (element) =>
  element.captureStream ? element.captureStream() : element.mozCaptureStream();

export const ACCEPT = "video/mp4,video/webm,video/quicktime,audio/mpeg,audio/*,.mp4,.m4v,.mkv,.webm,.mov,.mp3,.m4a,.flac,.wav,.ogg";
const KNOWN = /\.(mp4|m4v|mkv|webm|mov|mp3|m4a|aac|flac|wav|ogg|opus)$/i;

export function checkFile(file) {
  if (!file.size) return "That file is empty.";
  if (!KNOWN.test(file.name) && !/^(video|audio)\//.test(file.type))
    return "That doesn't look like a video or audio file. Try an MP4, MKV or MP3.";
  return null;
}

// Conversion happens on the host's own computer; nothing is uploaded.
export function convertCommand(name, { video }) {
  const quote = (s) => `"${s.replace(/["$`\\]/g, "_")}"`;
  const output = name.replace(/\.[^.]+$/, "") + " (scooch).mp4";
  const codec = video ? "-c:v libx264 -crf 18 -preset fast -pix_fmt yuv420p" : "-c:v copy";
  return `ffmpeg -i ${quote(name)} -map 0:v:0 -map 0:a:0? ${codec} -c:a aac -b:a 256k -ac 2 -movflags +faststart ${quote(output)}`;
}

export function formatTime(seconds) {
  if (!Number.isFinite(seconds)) return "0:00";
  const s = Math.max(0, Math.floor(seconds));
  const mm = Math.floor(s / 60) % 60, hh = Math.floor(s / 3600);
  return `${hh ? `${hh}:${String(mm).padStart(2, "0")}` : mm}:${String(s % 60).padStart(2, "0")}`;
}

export const formatSize = (bytes) =>
  bytes > 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(bytes / 1e6))} MB`;
