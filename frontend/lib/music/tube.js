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
const frameFor = (path, query, personal) => Object.assign(document.createElement("iframe"), {
  src: `https://www.${personal ? "youtube" : "youtube-nocookie"}.com/embed/${path}?${new URLSearchParams({ enablejsapi: 1, playsinline: 1, rel: 0, origin: location.origin, ...query })}`, allow: "autoplay; encrypted-media; picture-in-picture",
  title: "YouTube player", className: "size-full", referrerPolicy: "strict-origin-when-cross-origin" }); // YouTube refuses sites that hide who they are

// What is in a playlist, read by YouTube's player itself: no key and no account. The player shows in `box` meanwhile.
export async function readPlaylist(list, box) {
  const YT = await loadApi().catch(() => { throw new Error("YouTube didn't load. An ad blocker or your network may be stopping it."); });
  const frame = frameFor("videoseries", { list });
  box.replaceChildren(frame);
  let player, timer, giveUp;
  try {
    return await new Promise((resolve, reject) => {
      const no = () => reject(new Error("That playlist can't be opened. It may be private, or a mix made for one person."));
      giveUp = setTimeout(no, 12_000);
      const look = () => { const found = player.getPlaylist?.(); if (found?.length) resolve([...new Set(found)]); };
      player = new YT.Player(frame, { events: { onReady: () => { look(); timer = setInterval(look, 300); }, onError: () => { look(); setTimeout(no, 1500); } } });
    });
  } finally { clearTimeout(giveUp); clearInterval(timer); try { player?.destroy?.(); } catch {} box.replaceChildren(); }
}

const ENDED = 0, PLAYING = 1, PAUSED = 2, BUFFERING = 3;

export class Tube {
  constructor(events) { Object.assign(this, events, { volume: 1, status: null }); } // onEnded, onProblem, onChange, onPressed

  // personal: set once someone connects their account, so the player may recognise them (and their Premium)
  // if they're signed in to YouTube in this browser. Everyone else gets the player with fewer cookies.
  async mount(box) {
    this.box = box;
    if (this.video) await this.build();
  }
  unmount() { this.box = null; this.destroy(); }
  destroy() { try { this.player?.destroy?.(); } catch {} this.player = this.frame = null; this.ready = false; this.status = null; }

  async show(video) {
    if (this.video === video) return;
    this.video = video;
    this.status = null; this.tries = 0;
    if (!video) return this.destroy();
    if (this.ready) this.player.loadVideoById(video);
    else if (this.box && !this.player) await this.build();
  }

  async build() {
    const box = this.box;
    let YT;
    try { YT = await loadApi(); } catch (error) { this.onProblem("load"); return; }
    if (box !== this.box || !box || !this.video || this.player) return;
    const frame = (this.frame = frameFor(this.video, { autoplay: 1, controls: 0, disablekb: 1 }, this.personal));
    box.replaceChildren(frame);
    const asked = this.video;
    this.player = new YT.Player(frame, { events: {
      onReady: () => {
        this.ready = true;
        this.sent = null; this.setVolume(this.volume, true);
        if (this.video !== asked) this.player.loadVideoById(this.video);
        this.onChange();
      },
      onStateChange: ({ data }) => this.changed(data),
      onError: ({ data }) => this.onProblem(data === 101 || data === 150 || data === 153 ? "refused" : "missing", this.video),
      onAutoplayBlocked: () => { this.blocked = true; this.onChange(); },
    } });
  }

  changed(status) {
    const before = this.status;
    this.status = status;
    if (status === PLAYING) { this.blocked = false; this.tries = 0; }
    if (status === ENDED) this.onEnded(this.video);
    // Someone pressed YouTube's own picture or button, rather than ours: then the room should follow.
    else if (document.activeElement === this.frame) {
      if (status === PAUSED && before === PLAYING && this.wanted === true) this.onPressed("pause");
      if (status === PLAYING && this.wanted === false) this.onPressed("play");
      if (status === PLAYING || status === PAUSED) setTimeout(() => this.frame?.blur(), 0);
    }
    this.onChange();
  }

  get playing() { return this.status === PLAYING; }
  // The player reports where it is a few times a second; in between, time goes on.
  get position() {
    if (!this.ready) return null;
    const told = this.player.getCurrentTime?.();
    if (!Number.isFinite(told)) return null;
    const now = performance.now();
    if (told !== this.told) { this.told = told; this.toldAt = now; }
    return this.playing ? told + Math.min(0.5, (now - this.toldAt) / 1000) : told;
  }
  get duration() { return (this.ready && this.player.getDuration?.()) || 0; }

  // Glides to a new loudness: fast on the way down, unhurried on the way up.
  setVolume(volume, now) {
    this.volume = volume;
    clearInterval(this.gliding);
    if (!this.ready) return;
    const send = (v) => {
      const whole = Math.round(v * 100);
      if (whole === this.sent) return;
      if (!whole) this.player.mute(); else { if (!this.sent) this.player.unMute(); this.player.setVolume(whole); }
      this.sent = whole;
    };
    if (now || this.sent == null) return send(volume);
    let at = this.sent / 100;
    const step = Math.abs(volume - at) / (volume < at ? 3 : 10) || 1;
    const glide = () => { at = volume < at ? Math.max(volume, at - step) : Math.min(volume, at + step); send(at); if (at === volume) clearInterval(this.gliding); };
    glide();
    this.gliding = setInterval(glide, 60);
  }

  // A click is enough permission for sound, but only wake a player that should be playing.
  nudge() { if (this.ready && this.wanted && !this.playing && (this.blocked || this.status !== BUFFERING)) { this.blocked = false; this.tries = 0; this.player.playVideo(); } }

  ask() { // browsers that refuse to start by themselves don't always say so
    const now = performance.now();
    if (this.blocked || now - (this.asked ?? -1e9) < 1500) return;
    this.asked = now;
    if ((this.tries = (this.tries || 0) + 1) > 4) { this.blocked = true; return this.onChange(); }
    this.player.playVideo();
  }
  jump(to) { this.moved = performance.now(); this.told = null; this.player.seekTo(Math.max(0, to), true); }

  // `stamp` changes when the room jumps, starts or stops: then act at once. Otherwise leave small differences alone,
  // because every jump makes the player load again.
  follow({ target, playing, waiting, leads, stamp }) {
    this.wanted = waiting ? leads : playing;
    if (!this.ready) return;
    const fresh = stamp !== this.stamp, off = (this.position ?? 0) - target, { status } = this;
    this.stamp = stamp;
    if (waiting) { // the host's player sets the start; the others may warm up meanwhile
      if (!leads) return;
      if (fresh && (status === ENDED || (this.position ?? 0) > 1)) this.jump(0);
      if (status !== PLAYING && status !== BUFFERING) this.ask();
      return;
    }
    if (!playing) {
      if (status === PLAYING || status === BUFFERING || status === -1) this.player.pauseVideo();
      if (Math.abs(off) > (fresh ? 0.3 : 1) && status !== ENDED && (fresh || performance.now() - this.moved > 1500)) this.jump(target);
      return;
    }
    if (target < -0.05) return;
    if (fresh && Math.abs(off) > 0.4) this.jump(target + 0.1);
    else if (status === PLAYING && Math.abs(off) > 0.8 && performance.now() - (this.moved ?? -1e9) > 5000) this.jump(target + 0.3);
    if (status !== PLAYING && status !== BUFFERING && status !== ENDED) fresh ? (this.asked = performance.now(), this.player.playVideo()) : this.ask();
  }
}
