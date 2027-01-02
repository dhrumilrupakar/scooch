// Playlists someone keeps for another evening. They live in this browser only: names, YouTube links,
// and copies of the songs that were brought from this device.
let opening;
const database = () => (opening ??= new Promise((resolve, reject) => {
  const request = indexedDB.open("opengarage-playlists", 1);
  request.onupgradeneeded = () => { request.result.createObjectStore("lists", { keyPath: "id" }); request.result.createObjectStore("files"); };
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => { opening = null; reject(new Error("This browser won't let us save playlists. Private windows often don't.")); };
}));
async function run(mode, work) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const t = db.transaction(["lists", "files"], mode), request = work(t.objectStore("lists"), t.objectStore("files"));
    t.oncomplete = () => resolve(request?.result);
    t.onerror = t.onabort = () => reject(new Error("There isn't enough space on this device to keep those songs."));
  });
}

export const playlists = {
  all: async () => (await run("readonly", (lists) => lists.getAll())).sort((a, b) => a.name.localeCompare(b.name)),
  file: (key) => run("readonly", (_, files) => files.get(key)),
  async save(list, blobs = new Map()) {
    if (blobs.size) navigator.storage?.persist?.().catch(() => {}); // ask the browser not to clear them by itself
    await run("readwrite", (lists, files) => { for (const [key, blob] of blobs) files.put(blob, key); lists.put(list); });
  },
  // Files are only let go once no other playlist holds them.
  async remove(id) {
    const all = await this.all(), kept = new Set(all.filter((l) => l.id !== id).flatMap((l) => l.songs.map((s) => s.file)));
    const gone = all.find((l) => l.id === id)?.songs.filter((s) => s.file && !kept.has(s.file)) ?? [];
    await run("readwrite", (lists, files) => { lists.delete(id); for (const s of gone) files.delete(s.file); });
  },
};
