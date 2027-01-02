// Where everything on the stage goes, worked out from the room there is. Nothing ever lies on top of the video:
// cameras get a side of their own, and the video takes what is left.
const GAP = 10, FACE = 4 / 3;
export const SIDES = ["right", "left", "top", "bottom"];
export const SHAPES = { "16:9": 16 / 9, "4:3": 4 / 3, "1:1": 1, "9:16": 9 / 16 };

// The largest tiles for `n` faces in a box.
function pack(n, w, h, most) {
  let best = { size: 0 };
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols), size = Math.min(most, (w - GAP * (cols - 1)) / cols, ((h - GAP * (rows - 1)) / rows) * FACE);
    if (size > best.size + 0.5) best = { size, cols, rows };
  }
  return best;
}
function place(ids, box, most) { // centred rows
  const { size, cols } = pack(ids.length, box.w, box.h, most), high = size / FACE, rows = Math.ceil(ids.length / cols), out = {};
  const top = box.y + (box.h - rows * high - (rows - 1) * GAP) / 2;
  ids.forEach((id, i) => {
    const row = Math.floor(i / cols), inRow = Math.min(cols, ids.length - row * cols), left = box.x + (box.w - inRow * size - (inRow - 1) * GAP) / 2;
    out[id] = { x: left + (i % cols) * (size + GAP), y: top + row * (high + GAP), w: size, h: high };
  });
  return out;
}

// faces: [{id, side}], where a side may also be "middle" while there is no video; ratio: the video's shape, "fill", or null when there is no video.
export function arrange({ w, h, faces, ratio }) {
  const wide = w > 640 && w / h > 1.15, main = { x: 0, y: 0, w, h }, tiles = {}, video = ratio != null, groups = new Map();
  for (const { id, side } of faces) { const s = side === "middle" && !video ? "middle" : wide ? (SIDES.includes(side) ? side : "right") : side === "top" ? "top" : "bottom"; groups.set(s, [...(groups.get(s) ?? []), id]); }
  for (const [side, ids] of groups) {
    if (side === "middle") continue;
    const beside = side === "left" || side === "right";
    const room = beside ? { w: Math.min(290, w * 0.25), h: main.h } : { w: main.w, h: Math.min(wide ? 150 : 128, h * (video ? 0.34 : 0.28)) };
    let { size, cols, rows } = pack(ids.length, room.w, room.h, 290);
    if (beside && size < 110 && ids.length > 3) ({ size, cols, rows } = pack(ids.length, room.w * 1.5, room.h, 290)); // a crowd gets a second column
    const need = beside ? cols * size + (cols - 1) * GAP : rows * (size / FACE) + (rows - 1) * GAP, box = { ...main };
    if (beside) { box.w = need; if (side === "right") box.x = main.x + main.w - need; else main.x += need + GAP; main.w -= need + GAP; }
    else { box.h = need; if (side === "bottom") box.y = main.y + main.h - need; else main.y += need + GAP; main.h -= need + GAP; }
    Object.assign(tiles, place(ids, box, size));
  }
  const middle = groups.get("middle"); // without a video, the faces are the main thing
  if (middle) Object.assign(tiles, place(middle, main, middle.length === 1 ? 480 : 360));
  if (!video) return { tiles, video: null };
  const r = ratio === "fill" ? main.w / main.h : ratio, vw = Math.min(main.w, main.h * r);
  return { tiles, video: { x: main.x + (main.w - vw) / 2, y: main.y + (main.h - vw / r) / 2, w: vw, h: vw / r } };
}

// Which side a tile belongs to when it's let go at this point.
export const inMiddle = (x, y, w, h) => Math.abs(x / w - 0.5) < 0.22 && Math.abs(y / h - 0.5) < 0.25;
export const sideAt = (x, y, w, h) => [["left", x / w], ["right", 1 - x / w], ["top", (y / h) * 1.15], ["bottom", (1 - y / h) * 1.15]].sort((a, b) => a[1] - b[1])[0][0];
