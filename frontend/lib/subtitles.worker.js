// Finds the subtitles inside a film file and hands them over as [start, end, text].
// Runs in the background and reads only what it needs, straight from the host's disk.
import { cleanText } from "./subtitle-text";

const utf8 = new TextDecoder();
let film;

onmessage = async ({ data }) => {
  try {
    if (data.file) {
      film = null;
      const head = new DataView(await data.file.slice(0, 12).arrayBuffer());
      if (head.byteLength >= 12 && head.getUint32(0) === 0x1a45dfa3) film = new Matroska(data.file);
      else if (head.byteLength >= 12 && ["ftyp", "moov", "mdat", "free", "wide"].includes(name4(head, 4))) film = new Mp4(data.file);
      postMessage({ tracks: film ? await film.open() : [] });
    } else if (data.want != null) await film?.read(data.want, data.near ?? 0);
  } catch (error) { postMessage({ failed: String(error), want: data.want }); }
};

const send = (id, cues, done) => postMessage({ id, cues, done });
const name4 = (view, at) => String.fromCharCode(view.getUint8(at), view.getUint8(at + 1), view.getUint8(at + 2), view.getUint8(at + 3));
const bytes = async (file, from, to) => new Uint8Array(await file.slice(from, Math.min(to, file.size)).arrayBuffer());

// ---------- MP4 ----------

class Mp4 {
  constructor(file) { this.file = file; }

  async open() {
    for (let at = 0; at + 8 <= this.file.size; ) {
      const view = new DataView(await this.file.slice(at, at + 16).arrayBuffer());
      let size = view.getUint32(0);
      if (size === 1) size = Number(view.getBigUint64(8));
      if (size === 0) size = this.file.size - at;
      if (size < 8) break;
      if (name4(view, 4) === "moov") { this.moov = new DataView(await this.file.slice(at, at + size).arrayBuffer()); break; }
      at += size;
    }
    this.tracks = [];
    if (!this.moov) return [];
    const top = this.boxes(8, this.moov.byteLength);
    this.scale = this.time(top.mvhd[0]);
    for (const trak of top.trak ?? []) {
      const t = this.boxes(...trak), mdia = this.boxes(...t.mdia[0]), v = this.moov;
      const kind = name4(v, mdia.hdlr[0][0] + 8);
      if (!["sbtl", "subt", "text", "subp"].includes(kind)) continue;
      const stbl = this.boxes(...this.boxes(...mdia.minf[0]).stbl[0]);
      const codec = name4(v, stbl.stsd[0][0] + 12), mdhd = mdia.mdhd[0][0];
      const packed = v.getUint16(mdhd + (v.getUint8(mdhd) === 1 ? 32 : 20));
      const language = String.fromCharCode(...[10, 5, 0].map((s) => ((packed >> s) & 31) + 96));
      // "chapters" are stored as a text track too; those have no place on screen
      if (kind === "text" && codec === "text") continue;
      this.tracks.push({ stbl, edits: t.edts && this.boxes(...t.edts[0]).elst?.[0], codec, scale: this.time(mdia.mdhd[0]), language });
    }
    return this.tracks.map((t, id) => ({ id, language: t.language, name: "", text: ["tx3g", "text", "wvtt"].includes(t.codec) }));
  }

  boxes(from, to) { // children by name, each as [start of content, end]
    const found = {};
    for (let at = from; at + 8 <= to; ) {
      let size = this.moov.getUint32(at), skip = 8;
      if (size === 1) { size = Number(this.moov.getBigUint64(at + 8)); skip = 16; }
      if (size < 8) break;
      (found[name4(this.moov, at + 4)] ??= []).push([at + skip, at + size]);
      at += size;
    }
    return found;
  }
  time([at]) { return this.moov.getUint32(at + (this.moov.getUint8(at) === 1 ? 20 : 12)); }

  async read(id) {
    const { stbl, edits, codec, scale } = this.tracks[id], v = this.moov;
    const table = (name) => { const at = stbl[name]?.[0]?.[0]; return at === undefined ? null : { at: at + 8, count: v.getUint32(at + 4) }; };
    const stsz = stbl.stsz[0][0], fixed = v.getUint32(stsz + 4), total = v.getUint32(stsz + 8);
    const sizeOf = (i) => fixed || v.getUint32(stsz + 12 + i * 4);
    const stsc = table("stsc"), offsets = table("stco") ?? table("co64"), wide = !stbl.stco;
    let shift = 0;
    if (edits) { // a delay, or a trimmed beginning
      const count = v.getUint32(edits[0] + 4), long = v.getUint8(edits[0]) === 1;
      for (let i = 0, at = edits[0] + 8; i < count; i++, at += long ? 20 : 12) {
        const length = long ? Number(v.getBigUint64(at)) : v.getUint32(at);
        const start = long ? Number(v.getBigInt64(at + 8)) : v.getInt32(at + 4);
        if (start === -1) shift += length / this.scale; else { shift -= start / scale; break; }
      }
    }
    const places = [];
    for (let chunk = 1, entry = 0, sample = 0; chunk <= offsets.count && sample < total; chunk++) {
      while (entry + 1 < stsc.count && v.getUint32(stsc.at + (entry + 1) * 12) <= chunk) entry++;
      let at = wide ? Number(v.getBigUint64(offsets.at + (chunk - 1) * 8)) : v.getUint32(offsets.at + (chunk - 1) * 4);
      for (let n = v.getUint32(stsc.at + entry * 12 + 4); n > 0 && sample < total; n--, sample++) { places.push([at, sizeOf(sample)]); at += sizeOf(sample); }
    }
    const stts = table("stts"), times = [];
    for (let i = 0, clock = 0; i < stts.count; i++) {
      const count = v.getUint32(stts.at + i * 8), length = v.getUint32(stts.at + i * 8 + 4);
      for (let n = 0; n < count; n++) { times.push([clock / scale + shift, (clock + length) / scale + shift]); clock += length; }
    }
    for (let i = 0; i < places.length; i += 200) {
      const cues = await Promise.all(places.slice(i, i + 200).map(async ([at, size], n) => {
        if (size <= 2 || !times[i + n]) return null;
        const text = cleanText(codec === "wvtt" ? vttSample(await bytes(this.file, at, at + size)) : timedText(await bytes(this.file, at, at + size)));
        return text && [...times[i + n], text];
      }));
      send(id, cues.filter(Boolean), i + 200 >= places.length);
    }
    if (!places.length) send(id, [], true);
  }
}

function timedText(data) {
  const length = (data[0] << 8) | data[1], text = data.subarray(2, 2 + length);
  if (text[0] === 0xfe && text[1] === 0xff) return new TextDecoder("utf-16be").decode(text);
  if (text[0] === 0xff && text[1] === 0xfe) return new TextDecoder("utf-16le").decode(text);
  return utf8.decode(text);
}
function vttSample(data) { // vttc boxes, each with a payl box holding the words
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength), lines = [];
  const walk = (from, to) => {
    for (let at = from; at + 8 <= to; ) {
      const size = view.getUint32(at), name = name4(view, at + 4);
      if (size < 8) return;
      if (name === "vttc") walk(at + 8, at + size);
      if (name === "payl") lines.push(utf8.decode(data.subarray(at + 8, at + size)));
      at += size;
    }
  };
  walk(0, data.length);
  return lines.join("\n");
}

// ---------- MKV ----------

const ID = {
  segment: 0x18538067, seekHead: 0x114d9b74, info: 0x1549a966, tracks: 0x1654ae6b, cluster: 0x1f43b675, cues: 0x1c53bb6b,
  clusterTime: 0xe7, simpleBlock: 0xa3, blockGroup: 0xa0, block: 0xa1, blockDuration: 0x9b,
};

class Matroska {
  constructor(file) { this.file = file; this.data = new Uint8Array(0); this.from = 0; }

  async load(at, need, chunk = 1 << 16) {
    if (at >= this.from && at + need <= this.from + this.data.length) return;
    this.data = await bytes(this.file, at, at + Math.max(need, chunk));
    this.from = at;
  }
  // element header at a file position, from the loaded part
  head(at) { return header(this.data, at - this.from, at); }

  async open() {
    let at = 0;
    const next = async () => { await this.load(at, 12); return at < this.file.size ? this.head(at) : null; };
    at = (await next()).end;
    const segment = await next();
    if (segment?.id !== ID.segment) return [];
    this.start = at = segment.start;
    this.end = Math.min(segment.end, this.file.size);
    this.scale = 1e6;
    const seek = {}, parsed = {};
    for (let el; at < this.end && (el = await next()); at = el.end) {
      if (el.id === ID.cluster) { this.firstCluster = at; break; }
      if (![ID.seekHead, ID.info, ID.tracks, ID.cues].includes(el.id)) continue;
      parsed[el.id] = await bytes(this.file, el.start, el.end);
      if (el.id === ID.seekHead)
        for (const s of list(parsed[el.id], 0x4dbb)) {
          const fields = map(s);
          if (fields[0x53ab] && fields[0x53ac]) seek[number(fields[0x53ab][0])] = this.start + number(fields[0x53ac][0]);
        }
    }
    for (const id of [ID.info, ID.tracks, ID.cues]) if (!parsed[id] && seek[id]) {
      at = seek[id];
      const el = await next();
      if (el?.id === id) parsed[id] = await bytes(this.file, el.start, el.end);
    }
    if (parsed[ID.info]) this.scale = number(map(parsed[ID.info])[0x2ad7b1]?.[0] ?? [0x0f, 0x42, 0x40]);
    this.tracks = list(parsed[ID.tracks] ?? new Uint8Array(0), 0xae).map(map).filter((t) => t[0x83] && number(t[0x83][0]) === 17).map((t) => {
      const text = (id) => (t[id] ? utf8.decode(t[id][0]).replace(/\0+$/, "") : "");
      const encoding = t[0x6d80] && map(list(t[0x6d80][0], 0x6240)[0]), packing = encoding?.[0x5034] && map(encoding[0x5034][0]);
      return {
        number: number(t[0xd7][0]), codec: text(0x86), language: text(0x22b59d) || text(0x22b59c) || "eng", name: text(0x536e),
        forced: t[0x55aa] && number(t[0x55aa][0]) === 1, cues: [],
        zlib: packing && (!packing[0x4254] || number(packing[0x4254][0]) === 0), prefix: packing?.[0x4254] && number(packing[0x4254][0]) === 3 ? packing[0x4255]?.[0] : null,
      };
    });
    // The index at the end of the file usually says exactly where every subtitle is.
    this.clusters = [];
    for (const point of list(parsed[ID.cues] ?? new Uint8Array(0), 0xbb)) {
      const p = map(point), time = number(p[0xb3][0]);
      for (const raw of p[0xb7] ?? []) {
        const c = map(raw), track = this.tracks.find((t) => t.number === number(c[0xf7][0])), cluster = this.start + number(c[0xf1][0]);
        if (track && c[0xf0]) track.cues.push([cluster, number(c[0xf0][0])]);
        else if (!track) this.clusters.push([(time * this.scale) / 1e9, cluster]);
      }
    }
    return this.tracks.map((t, id) => ({ id, language: t.language, name: [t.name, t.forced && !/forced/i.test(t.name) && "forced"].filter(Boolean).join(", "), text: t.codec.startsWith("S_TEXT") }));
  }

  async read(id, near) {
    const track = this.tracks[id];
    if (track.cues.length) return this.readIndexed(id, track);
    if (!this.scanning) this.scanning = this.scan(near);
  }

  async readIndexed(id, track) {
    const starts = new Map();
    const startOf = (cluster) => {
      if (!starts.has(cluster)) starts.set(cluster, (async () => {
        const data = await bytes(this.file, cluster, cluster + 256), el = header(data, 0, 0);
        for (let at = el.start; at < data.length - 12; ) {
          const child = header(data, at, at);
          if (child.id === ID.clusterTime) return { body: cluster + el.start, time: number(data.subarray(child.start, child.end)) };
          at = child.end;
        }
        return { body: cluster + el.start, time: 0 };
      })());
      return starts.get(cluster);
    };
    for (let i = 0; i < track.cues.length; i += 150) {
      const cues = await Promise.all(track.cues.slice(i, i + 150).map(async ([cluster, relative]) => {
        const { body, time } = await startOf(cluster), at = body + relative;
        let data = await bytes(this.file, at, at + 2048), el = header(data, 0, 0);
        if (el.end > data.length) data = await bytes(this.file, at, at + el.end);
        return this.cue(track, el.id, data.subarray(el.start, el.end), time);
      }));
      send(id, cues.filter(Boolean), i + 150 >= track.cues.length);
    }
  }

  // No index: walk through the whole file, beginning where the film is playing now.
  async scan(near) {
    const first = this.firstCluster ?? this.start;
    const from = this.clusters.filter(([time]) => time <= near).pop()?.[1] ?? first;
    const found = this.tracks.map(() => []);
    const flush = (done) => found.forEach((cues, id) => { if (cues.length || done) send(id, cues.splice(0), done); });
    let last = Date.now();
    for (const [begin, end] of [[from, this.end], [first, from]])
      for (let at = begin, time = 0; at < end; ) {
        if (!(at >= this.from && at + 16 <= this.from + this.data.length)) await this.load(at, 16, 1 << 20);
        if (at - this.from + 2 > this.data.length) break;
        const el = this.head(at);
        if (!el.id) break;
        if (el.id === ID.cluster) { at = el.start; continue; }
        if (el.id === ID.clusterTime || el.id === ID.blockGroup || el.id === ID.simpleBlock) {
          await this.load(at, Math.min(el.start - at + 12, this.end - at), 1 << 20);
          const body = this.data.subarray(el.start - this.from);
          if (el.id === ID.clusterTime) time = number(body.subarray(0, el.end - el.start));
          else {
            const block = el.id === ID.blockGroup ? header(body, 0, 0) : { id: ID.block, start: 0 };
            const index = block.id === ID.block ? this.tracks.findIndex((t) => t.number === vint(body, block.start).value) : -1;
            if (index >= 0) {
              await this.load(at, el.end - at, 1 << 20);
              const cue = await this.cue(this.tracks[index], el.id, this.data.slice(el.start - this.from, el.end - this.from), time);
              if (cue) found[index].push(cue);
            }
          }
        }
        at = el.end;
        if (Date.now() - last > 400) { flush(false); last = Date.now(); }
      }
    flush(true);
  }

  async cue(track, id, body, clusterTime) {
    const group = id === ID.blockGroup ? map(body) : { [ID.block]: [body] }, block = group[ID.block]?.[0];
    if (!block) return null;
    const at = vint(block, 0).length, offset = ((block[at] << 8) | block[at + 1]) << 16 >> 16;
    let data = block.subarray(at + 3);
    if (track.prefix) data = new Uint8Array([...track.prefix, ...data]);
    if (track.zlib) data = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate"))).arrayBuffer());
    let text = utf8.decode(data);
    if (/S_TEXT\/(ASS|SSA)/.test(track.codec)) text = text.split(",").slice(8).join(",");
    text = cleanText(text);
    const start = ((clusterTime + offset) * this.scale) / 1e9;
    const length = group[ID.blockDuration] ? (number(group[ID.blockDuration][0]) * this.scale) / 1e9 : 4;
    return text && [start, start + length, text];
  }
}

function vint(data, at, keepMarker) {
  const first = data[at];
  let length = 1;
  while (length <= 8 && !(first & (0x80 >> (length - 1)))) length++;
  let value = keepMarker ? first : first & (0xff >> length), ones = value === 0xff >> length;
  for (let i = 1; i < length; i++) { value = value * 256 + data[at + i]; ones &&= data[at + i] === 0xff; }
  return { value, length, unknown: ones };
}
function header(data, at, position) {
  const id = vint(data, at, true), size = vint(data, at + id.length), start = position + id.length + size.length;
  return { id: id.value, start, end: size.unknown ? Infinity : start + size.value };
}
function number(data) { let n = 0; for (const b of data) n = n * 256 + b; return n; }
function map(data) {
  const fields = {};
  for (let at = 0; at < data.length; ) {
    const el = header(data, at, at);
    if (!el.id || el.end > data.length) break;
    (fields[el.id] ??= []).push(data.subarray(el.start, el.end));
    at = el.end;
  }
  return fields;
}
const list = (data, id) => map(data)[id] ?? [];
