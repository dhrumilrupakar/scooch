import { Captions, noCaptions } from "./captions";
import { GuestSession } from "./guest";
import { readStats, tuneSdp } from "./rtc";
import { sendJson } from "./session";

const BUFFER_MS = 1200; // nobody notices a second of delay; everybody notices stutter

// Watches a film that the host is playing.
export class ViewerSession extends GuestSession {
  constructor(seat) {
    super(seat, { media: null, stream: null, stats: null, captions: noCaptions });
    this.past = []; // where the film was, recently
    this.delay = BUFFER_MS / 1000;
    this.captions = new Captions(this, (id) => sendJson(this.channel, { t: "subtitles", id }));
  }

  receive(pc) {
    this.tracks = {};
    this.stats = null;
    pc.ontrack = ({ track, receiver }) => {
      // A deeper buffer leaves time to re-request lost packets before they are needed.
      try { receiver.jitterBufferTarget = BUFFER_MS; } catch {}
      this.tracks[track.kind] = track;
      this.chooseStream();
    };
  }
  tuneAnswer(sdp) { return tuneSdp(sdp); }

  // For music, leave the empty video track out so the player doesn't wait for a picture.
  chooseStream() {
    const hasVideo = this.state.media?.hasVideo ?? true;
    const tracks = [this.tracks?.audio, hasVideo && this.tracks?.video].filter(Boolean);
    const current = this.state.stream?.getTracks() ?? [];
    if (tracks.length && (tracks.length !== current.length || tracks.some((t) => !current.includes(t))))
      this.set({ stream: new MediaStream(tracks) });
  }

  onRoomMessage(message) {
    if (message.t === "state") { this.past = [...this.past.slice(-11), { at: performance.now(), ...message }]; this.set({ media: { ...message, heardAt: performance.now() } }); this.chooseStream(); }
    if (message.t === "tracks") {
      const { choice } = this.captions.state, same = this.captions.film === message.film;
      this.captions.setTracks(message.tracks, message.film, message.suggested);
      if (same && choice != null && choice === this.captions.state.choice) this.captions.show(choice); // after a reconnect, catch up
    }
    if (message.t === "cues" && message.film === this.captions.film) this.captions.receive(message.id, message.cues, message.done, message.fresh);
  }

  control(action, value) { sendJson(this.channel, { t: "control", action, value }); }

  chooseSubtitles(id) { if (id != null) this.report("subtitles"); this.captions.choose(id); }

  // The picture arrives a moment after the host's messages do, so look back by that much.
  position() {
    const then = performance.now() - this.delay * 1000;
    const known = this.past.findLast((p) => p.at <= then) ?? this.past[0];
    if (!known) return 0;
    return known.time + (known.paused || known.ended ? 0 : (Math.max(0, then - known.at) / 1000) * known.rate);
  }

  onSteady(now) {
    if (now - (this.measuredAt ?? 0) > 2000) { this.measuredAt = now; this.measure(); }
  }

  async measure() {
    const { pc } = this;
    try {
      const stats = await readStats(pc, "inbound", this.stats);
      if (pc === this.pc) { this.stats = stats; this.set({ stats }); if (stats.buffered != null) this.delay = stats.buffered + 0.08; }
    } catch {}
  }

}
