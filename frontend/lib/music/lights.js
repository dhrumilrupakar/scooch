import { LIGHTS } from "./rules";
import { VERTEX, fragment } from "./shaders";
import { quiet } from "./pulse";

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const NUMBERS = { uLow: "low", uMid: "mid", uHigh: "high", uLevel: "level", uBeat: "beat", uDrop: "drop", uCount: "count" };

export function compile(gl, vertex, source) {
  const program = gl.createProgram();
  for (const [type, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, source]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, text); gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.bindAttribLocation(program, 0, "at");
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost())
    console.error(gl.getAttachedShaders(program).map((s) => gl.getShaderInfoLog(s)).join("\n") || gl.getProgramInfoLog(program));
  const places = {};
  return { program, at: (name) => (name in places ? places[name] : (places[name] = gl.getUniformLocation(program, name))) };
}
export function fullScreen(gl) {
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
}

// Draws the room behind everything. read() gives the look and what the music is doing.
export class Lights {
  constructor(canvas, read) {
    Object.assign(this, { canvas, read, shown: { ...quiet }, colors: null, ride: 0, fx: [0, 0, 0, 0, 0], sharp: 1, slow: 0, fade: 0, last: performance.now() });
    this.copy = Object.assign(document.createElement("canvas"), { width: 320, height: 180 }); // for cameras that want to stand in the room
    this.copyTo = this.copy.getContext("2d");
    canvas.addEventListener("webglcontextlost", (e) => e.preventDefault());
    canvas.addEventListener("webglcontextrestored", () => this.begin());
    this.begin();
    const loop = (now) => { this.frame = requestAnimationFrame(loop); this.draw(now); };
    if (this.gl) this.frame = requestAnimationFrame(loop);
  }
  begin() {
    const gl = (this.gl = this.canvas.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "high-performance" }));
    this.programs = new Map();
    this.pictureUrl = null;
    if (!gl) return;
    fullScreen(gl);
    this.picture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.picture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
    for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    this.pictureSize = [1, 1];
  }

  async loadPicture(url) {
    this.pictureUrl = url;
    const image = new Image();
    image.src = url;
    try { await image.decode(); } catch { return; }
    if (this.pictureUrl !== url || !this.gl) return;
    this.gl.bindTexture(this.gl.TEXTURE_2D, this.picture);
    this.gl.texImage2D(this.gl.TEXTURE_2D, 0, this.gl.RGBA, this.gl.RGBA, this.gl.UNSIGNED_BYTE, image);
    this.pictureSize = [image.width, image.height];
  }

  draw(now) {
    const { gl, canvas, shown } = this, { look, pulse, picture, calm } = this.read();
    if (!gl || gl.isContextLost()) return;
    const gone = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    // Slower computers get a coarser picture rather than a jerky one.
    this.slow = this.slow * 0.95 + gone * 0.05;
    if (this.slow > 0.03 && this.sharp > 0.35) { this.sharp *= 0.8; this.slow = 0.016; }
    const scale = this.sharp * Math.min(1, 1440 / canvas.clientWidth || 1);
    const width = Math.max(2, Math.round(canvas.clientWidth * scale)), height = Math.max(2, Math.round(canvas.clientHeight * scale));
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }

    // Up at once, down gently. Calm lights keep the movement and lose the flashes.
    const ease = (from, to, up, down) => from + (to - from) * (1 - Math.exp(-gone * (to > from ? up : down)));
    for (const key of ["low", "mid", "high", "level"]) shown[key] = ease(shown[key], pulse[key], calm ? 3 : 24, calm ? 2 : 7);
    shown.beat = calm ? 0 : pulse.beat; shown.count = pulse.count; shown.drop = ease(shown.drop, pulse.drop, calm ? 1 : 30, 30);
    shown.bands = Float32Array.from(pulse.bands, (v, i) => ease(shown.bands[i], v, calm ? 3 : 26, calm ? 2 : 8));
    this.ride += gone * (0.25 + 1.5 * shown.level + 1.2 * shown.low + (calm ? 0 : 1.5 * shown.drop));
    const wanted = LIGHTS[look.lights][1].map(rgb);
    this.colors = this.colors ? this.colors.map((c, i) => c.map((v, k) => ease(v, wanted[i][k], 4, 4))) : wanted;
    ["lasers", "disco", "smoke", "confetti", "drops"].forEach((id, i) => { this.fx[i] = ease(this.fx[i], look.effects.includes(id) && !(calm && id === "lasers") ? 1 : 0, 5, 5); if (this.fx[i] < 0.01) this.fx[i] = 0; });

    // Changing rooms: lights down, move, lights up.
    const next = `${look.scene}/${look.filter}`;
    this.place ??= next;
    this.fade = ease(this.fade, this.place === next ? 1 : 0, 5, 12);
    if (this.place !== next && this.fade < 0.06) this.place = next;
    if (picture && picture !== this.pictureUrl) this.loadPicture(picture);

    let painter = this.programs.get(this.place);
    if (!painter) {
      const [scene, filter] = this.place.split("/");
      painter = compile(gl, VERTEX, fragment(scene, filter));
      this.programs.set(this.place, painter);
    }
    const { program, at } = painter;
    gl.viewport(0, 0, width, height);
    gl.useProgram(program);
    gl.uniform2f(at("uSize"), width, height);
    gl.uniform1f(at("uTime"), (now / 1000) % 3600);
    gl.uniform1f(at("uRide"), this.ride);
    for (const name in NUMBERS) gl.uniform1f(at(name), shown[NUMBERS[name]]);
    gl.uniform1f(at("uFade"), this.fade);
    gl.uniform1fv(at("uBands"), shown.bands);
    gl.uniform3fv(at("uC"), this.colors.flat());
    gl.uniform4fv(at("uFx"), this.fx.slice(0, 4));
    gl.uniform1f(at("uDrops"), this.fx[4]);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.picture);
    gl.uniform1i(at("uPicture"), 0);
    gl.uniform2f(at("uPictureSize"), ...this.pictureSize);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (this.wanted) this.copyTo.drawImage(canvas, 0, 0, 320, 180); // has to happen before the browser shows the frame
  }

  stop() { cancelAnimationFrame(this.frame); this.gl?.getExtension("WEBGL_lose_context")?.loseContext(); }
}
