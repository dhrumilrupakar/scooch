// Pop-ups have to live inside the app's own colors, and inside whatever is full screen, or they can't be seen.
export const layer = () => typeof document === "undefined" ? undefined : document.fullscreenElement ?? document.querySelector("[data-app]") ?? document.body;
