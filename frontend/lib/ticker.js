// Browsers slow down timers in background tabs, which would stall reconnection.
// A timer inside a worker keeps its pace.
export function startTicker(ms, onTick) {
  let worker, interval;
  try {
    const url = URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${ms})`]));
    worker = new Worker(url);
    worker.onmessage = onTick;
    URL.revokeObjectURL(url);
  } catch {
    interval = setInterval(onTick, ms);
  }
  return () => {
    worker?.terminate();
    clearInterval(interval);
  };
}
