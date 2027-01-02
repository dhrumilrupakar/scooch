// YouTube's own player, kept in time with the room. It has to stay visible and untouched, and its
// sound is out of our reach, so lights follow a tapped beat instead.
const API = "https://www.youtube.com/iframe_api";
let loading;
const loadApi = () => (loading ??= new Promise((resolve, reject) => {
  if (window.YT?.Player) return resolve(window.YT);
  const earlier = window.onYouTubeIframeAPIReady;
  window.onYouTubeIframeAPIReady = () => { earlier?.(); resolve(window.YT); };
  const script = Object.assign(document.createElement("script"), { src: API, onerror: () => { loading = null; reject(new Error("YouTube didn't load")); } });
  document.head.append(script);
}));

export const youtubeId = (text) => {
  const t = text.trim();
  if (/^[\w-]{11}$/.test(t)) return t;
  try {
    const url = new URL(/^https?:/.test(t) ? t : `https://${t}`), host = url.hostname.replace(/^(www|m|music)\./, "");
    const id = host === "youtu.be" ? url.pathname.slice(1) : host === "youtube.com" || host === "youtube-nocookie.com"
      ? url.searchParams.get("v") ?? url.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)/)?.[1] : null;
    return /^[\w-]{11}$/.test(id || "") ? id : null;
  } catch { return null; }
};

export class Tube {
  constructor({ onEnded, onProblem, onChange }) { Object.assign(this, { onEnded, onProblem, onChange, volume: 1, moved: 0 }); }

  // personal: set once someone connects their account, so the player may recognise them (and their Premium)
  // if they're signed in to YouTube in this browser. Everyone else gets the player with fewer cookies.
  async mount(box) {
    this.box = box;
    if (this.video) await this.build();
  }
  unmount() { this.box = null; this.destroy(); }
  destroy() { try { this.player?.destroy?.(); } catch {} this.player = null; this.ready = false; }

  async show(video) {
    if (this.video === video) return;
    this.video = video;
    if (!video) return this.destroy();
    if (this.ready) this.player.loadVideoById(video);
    else if (this.box && !this.player) await this.build();
  }

  async build() {
    const box = this.box;
    let YT;
    try { YT = await loadApi(); } catch (error) { this.onProblem("load"); return; }
    if (box !== this.box || !box || !this.video || this.player) return;
    const frame = document.createElement("iframe");
    const query = new URLSearchParams({ enablejsapi: 1, autoplay: 1, controls: 0, disablekb: 1, playsinline: 1, rel: 0, origin: location.origin });
    Object.assign(frame, { src: `https://www.${this.personal ? "youtube" : "youtube-nocookie"}.com/embed/${this.video}?${query}`, allow: "autoplay; encrypted-media; picture-in-picture",
      title: "YouTube player", className: "size-full", referrerPolicy: "strict-origin-when-cross-origin" }); // YouTube refuses sites that hide who they are
    box.replaceChildren(frame);
    const asked = this.video;
    this.player = new YT.Player(frame, { events: {
      onReady: () => {
        this.ready = true;
        this.setVolume(this.volume);
        if (this.video !== asked) this.player.loadVideoById(this.video);
        this.onChange();
      },
      onStateChange: ({ data }) => { this.status = data; if (data === 0) this.onEnded(this.video); this.onChange(); },
      onError: ({ data }) => this.onProblem(data === 101 || data === 150 || data === 153 ? "refused" : "missing", this.video),
      onAutoplayBlocked: () => { this.blocked = true; this.onChange(); },
    } });
  }

  get playing() { return this.status === 1; }
  get position() { return this.ready ? this.player.getCurrentTime?.() ?? null : null; }
  get duration() { return (this.ready && this.player.getDuration?.()) || 0; }
  setVolume(volume) { this.volume = volume; if (this.ready) volume > 0 ? (this.player.unMute(), this.player.setVolume(volume * 100)) : this.player.mute(); }
  nudge() { this.blocked = false; if (this.ready) this.player.playVideo(); }

  // Jumping makes the player load again, so it happens only for a difference people would notice.
  follow(target, playing) {
    if (!this.ready) return;
    const now = performance.now(), off = (this.position ?? 0) - target;
    if (!playing) {
      if (this.status === 1 || this.status === 3) this.player.pauseVideo();
      if (this.status === 2 && Math.abs(off) > 1 && now - this.moved > 1500) { this.moved = now; this.player.seekTo(Math.max(0, target), true); }
      return;
    }
    if (target < 0) return;
    if ([2, 5, -1].includes(this.status) && !this.blocked && now - (this.asked ?? 0) > 1500) { this.asked = now; this.player.playVideo(); }
    if (this.status === 1 && Math.abs(off) > 0.8 && now - this.moved > 6000) { this.moved = now; this.player.seekTo(target + 0.3, true); }
  }
}
