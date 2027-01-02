// Carries chosen files from a start page into the room without leaving the browser.
let pending = null;
export const handOver = (files) => { pending = files; };
export const takeOver = () => { const files = pending; pending = null; return files; };
