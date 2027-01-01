// Carries a chosen file from the home page into the room without leaving the browser.
let pending = null;
export const handOver = (file) => { pending = file; };
export const takeOver = () => { const file = pending; pending = null; return file; };
