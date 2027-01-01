const ENTITIES = { amp: "&", lt: "<", gt: ">", nbsp: " ", lrm: "", rlm: "", quot: '"', "#39": "'" };

// Subtitle formats carry fonts, colors and positions. Keep the words.
export function cleanText(text) {
  if (/\{[^}]*\\p[1-9]/.test(text)) return ""; // a drawing, not words
  return text
    .replace(/\{\\[^}]*\}/g, "").replace(/\\N|\\n/g, "\n").replace(/\\h/g, " ")
    .replace(/<\/?[a-z][^>]*>|<\d[\d:.]*>/gi, "")
    .replace(/&(amp|lt|gt|nbsp|lrm|rlm|quot|#39);/g, (_, name) => ENTITIES[name])
    .replace(/\r/g, "").replace(/\0/g, "").split("\n").map((line) => line.trim()).filter(Boolean).join("\n").slice(0, 600);
}

// A separate .srt, .vtt or .ass file.
export function parseSubtitleFile(data) {
  let text;
  const head = new Uint8Array(data, 0, Math.min(2, data.byteLength));
  if (head[0] === 0xff && head[1] === 0xfe) text = new TextDecoder("utf-16le").decode(data);
  else try { text = new TextDecoder("utf-8", { fatal: true }).decode(data); } catch { text = new TextDecoder("windows-1252").decode(data); }
  const seconds = (s) => s.trim().replace(",", ".").split(":").reduce((sum, part) => sum * 60 + Number(part), 0);
  const cues = [];
  if (/^\s*\[Script Info\]/i.test(text)) {
    for (const [, line] of text.matchAll(/^Dialogue:\s*(.*)$/gm)) {
      const parts = line.split(",");
      cues.push([seconds(parts[1]), seconds(parts[2]), cleanText(parts.slice(9).join(","))]);
    }
  } else for (const block of text.replace(/\r/g, "").split(/\n\s*\n/)) {
    const m = block.match(/((?:\d+:)?\d+:\d+[.,]\d+)\s*-->\s*((?:\d+:)?\d+:\d+[.,]\d+)[^\n]*\n([\s\S]+)/);
    if (m) cues.push([seconds(m[1]), seconds(m[2]), cleanText(m[3])]);
  }
  return cues.filter(([start, end, words]) => words && end > start);
}

// What should be on screen at this moment. Cues are sorted by start.
export function cueAt(cues, time) {
  let low = 0, high = cues.length;
  while (low < high) { const mid = (low + high) >> 1; cues[mid][0] <= time ? (low = mid + 1) : (high = mid); }
  const lines = [];
  for (let i = low - 1; i >= 0 && i > low - 30; i--) if (cues[i][1] > time && !lines.includes(cues[i][2])) lines.unshift(cues[i][2]);
  return lines.join("\n");
}
export const mergeCues = (old, more) => [...old, ...more].sort((a, b) => a[0] - b[0]);
