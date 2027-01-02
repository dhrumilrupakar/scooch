// Carries songs and pictures between two people over their own data channel. The receiver asks for
// one thing at a time; asking for something else drops the first, so a skipped song costs nothing.
const PIECE = 16 * 1024, AHEAD = 1024 * 1024, STALLED = 15_000;

export class Courier {
  // find(id) gives a file to send; arrived(id, blob) hands over a finished one.
  constructor(channel, { find, arrived, progress }) {
    Object.assign(this, { channel, find, arrived, progress });
    channel.binaryType = "arraybuffer";
    channel.bufferedAmountLowThreshold = AHEAD / 2;
    channel.onmessage = ({ data }) => (typeof data === "string" ? this.onNote(data) : this.onPiece(data));
  }

  get open() { return this.channel.readyState === "open"; }
  note(message) { try { if (this.open) this.channel.send(JSON.stringify(message)); } catch {} }

  // ---------- receiving ----------

  // Call as often as you like with whatever is needed most; {id, size, type} or null.
  want(file) {
    if (!this.open) return;
    const now = performance.now();
    if (!file) { this.wanted = this.incoming = null; return; }
    if (this.wanted?.id === file.id && now - this.heard < STALLED) return;
    this.wanted = file;
    this.incoming = null;
    this.heard = now;
    this.note({ want: file.id });
  }

  onNote(text) {
    let message;
    try { message = JSON.parse(text); } catch { return; }
    if (typeof message?.want === "string") this.serve(message.want);
    if (message?.file && message.file === this.wanted?.id) { this.heard = performance.now(); this.incoming = { pieces: [], size: 0 }; }
    if (message?.end && message.end === this.wanted?.id && this.incoming) {
      const { id, size, type } = this.wanted, got = this.incoming;
      this.wanted = this.incoming = null;
      if (got.size === size) this.arrived(id, new Blob(got.pieces, { type }));
    }
  }

  onPiece(data) {
    const { incoming, wanted } = this;
    if (!incoming || !wanted) return; // the tail of something no longer wanted
    incoming.size += data.byteLength;
    if (incoming.size > wanted.size) { this.incoming = null; return; } // more than was announced
    incoming.pieces.push(data);
    this.heard = performance.now();
    this.progress?.(wanted.id, incoming.size / wanted.size);
  }

  // ---------- sending ----------

  async serve(id) {
    const turn = (this.turn = {});
    const blob = await this.find(id);
    if (!blob || this.turn !== turn) return; // not here yet: they will ask again
    this.note({ file: id });
    try {
      for (let at = 0; at < blob.size; at += PIECE * 16) {
        const part = await blob.slice(at, at + PIECE * 16).arrayBuffer();
        for (let i = 0; i < part.byteLength; i += PIECE) {
          if (this.channel.bufferedAmount > AHEAD)
            await new Promise((resolve) => this.channel.addEventListener("bufferedamountlow", resolve, { once: true }));
          if (this.turn !== turn || !this.open) return;
          this.channel.send(part.slice(i, i + PIECE));
        }
      }
      this.note({ end: id });
    } catch { /* the connection went away */ }
  }
}
