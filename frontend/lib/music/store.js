// Songs wait on this device while they are in a queue, so a refresh doesn't fetch them again.
// They are kept out of memory where the browser allows it, and removed once they're done with.
const KEEP = 12 * 3600_000;
const memory = new Map();
let opening;

function database() {
  return (opening ??= new Promise((resolve) => {
    try {
      const request = indexedDB.open("opengarage", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("songs");
      request.onsuccess = () => { resolve(request.result); sweep(request.result); };
      request.onerror = () => resolve(null);
    } catch { resolve(null); } // private windows: fall back to memory
  }));
}

async function run(mode, work) {
  const db = await database();
  if (!db) return undefined;
  return new Promise((resolve, reject) => {
    const transaction = db.transaction("songs", mode);
    const request = work(transaction.objectStore("songs"));
    transaction.oncomplete = () => resolve(request?.result ?? true);
    transaction.onerror = transaction.onabort = () => reject(transaction.error);
  });
}

function sweep(db) {
  const store = db.transaction("songs", "readwrite").objectStore("songs");
  store.openCursor().onsuccess = ({ target: { result: cursor } }) => {
    if (!cursor) return;
    if (Date.now() - cursor.value.at > KEEP) cursor.delete();
    cursor.continue();
  };
}

export const songs = {
  async put(id, blob) {
    if (blob.size > 400e6) return void memory.set(id, blob); // a file this size stays where it is on disk; a copy would take too long
    try { if (await run("readwrite", (s) => s.put({ blob, at: Date.now() }, id))) return; } catch {} // disk full
    memory.set(id, blob);
  },
  async get(id) {
    if (memory.has(id)) return memory.get(id);
    try { const found = await run("readonly", (s) => s.get(id)); return found?.blob ?? null; } catch { return null; }
  },
  async remove(id) { memory.delete(id); try { await run("readwrite", (s) => s.delete(id)); } catch {} },
};
