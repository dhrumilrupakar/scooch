// Remembers who you are in a room, so refreshing the page puts you back in the same seat.
const read = (store, key) => { try { return JSON.parse(store().getItem(key)); } catch { return null; } };
const write = (store, key, value) => {
  try { value == null ? store().removeItem(key) : store().setItem(key, JSON.stringify(value)); } catch {}
};
const local = () => localStorage;
const tab = () => sessionStorage;

// Hosts are remembered across tabs (closing one must not lose the room); viewers per tab.
export const loadSeat = (code) => read(tab, `seat:${code}`) || read(local, `host:${code}`);
export const saveSeat = (seat) =>
  seat.role === "host" ? write(local, `host:${seat.code}`, seat) : write(tab, `seat:${seat.code}`, seat);
export const clearSeat = (code) => { write(tab, `seat:${code}`, null); write(local, `host:${code}`, null); };
export const clearViewerSeat = (code) => write(tab, `seat:${code}`, null);

export const loadName = () => read(local, "name") || "";
export const saveName = (name) => write(local, "name", name);

export const loadProgress = (code) => read(local, `progress:${code}`);
export const saveProgress = (code, value) => write(local, `progress:${code}`, value);

// Makes sure one seat is used by one tab only. Resolves to a release function, or null if taken.
export async function claimSeat(id) {
  if (!navigator.locks) return () => {};
  for (let attempt = 0; attempt < 6; attempt++) {
    const release = await new Promise((resolve) => {
      navigator.locks.request(`seat-${id}`, { ifAvailable: true }, (lock) => {
        if (!lock) return resolve(null);
        return new Promise((done) => resolve(done));
      });
    });
    if (release) return release;
    await new Promise((r) => setTimeout(r, 400)); // a refreshing tab takes a moment to let go
  }
  return null;
}
