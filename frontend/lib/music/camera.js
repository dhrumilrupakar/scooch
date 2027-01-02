// Your own camera, dressed up before it leaves this device: a look, and something else behind you.
// Everyone receives the finished picture, and the original is never sent while a background is on.
import { startTicker } from "../ticker";
import { compile, fullScreen } from "./lights";
import { LIGHTS } from "./rules";
import { VERTEX } from "./shaders";

export const LOOKS = [["none", "None"], ["neon", "Neon ink"], ["heat", "Heat map"], ["comic", "Comic"], ["glitch", "Glitch"], ["bass", "Bass face"], ["twins", "Twins"], ["mono", "Black and white"]];
export const BACKDROPS = [["none", "My room"], ["blur", "Blurred"], ["room", "In the garage"], ["lights", "Just lights"]];
const WIDTH = 480, HEIGHT = 360, FOLDER = "/segment/";

const LOOK = {
  none: "", mono: `c = vec3(smoothstep(.05, .95, luma(c)));`,
  neon: `{ float e = edge(uv), l = smoothstep(.1, .9, luma(c)); c = mix(uC[0] * .6, mix(uC[2], uC[1], l), l * .85) + uC[3] * e * (1.1 + 1.6 * uBeat) ; }`,
  heat: `{ float l = clamp(luma(c) * 1.15 + .12 * uBeat, 0., 1.); c = mix(mix(vec3(.02, .02, .2), vec3(.5, .05, .6), smoothstep(0., .35, l)), mix(vec3(1., .35, .1), vec3(1., .97, .6), smoothstep(.55, 1., l)), smoothstep(.28, .62, l)); }`,
  comic: `{ vec2 g = mat2(.7, -.7, .7, .7) * gl_FragCoord.xy / 5.; float l = luma(c), dots = smoothstep(.12, .0, length(fract(g) - .5) - .62 * (1. - l) * .8); c = floor(c * 4. + .5) / 4. * 1.1; c = mix(c, c * .55, dots * step(l, .6)); c *= 1. - smoothstep(.25, .6, edge(uv)); }`,
  glitch: `{ float s = .006 + .03 * uBeat; c.r = texture(uVideo, uv + vec2(s, 0.)).r; c.b = texture(uVideo, uv - vec2(s, 0.)).b; c *= .88 + .12 * sin(uv.y * 360. * 2.1); }`,
  bass: "", twins: "",
};
const BEND = {
  glitch: `{ float row = floor(uv.y * 24.), n = fract(sin(row * 91.7 + floor(uTime * 9.) * 7.3) * 4371.); uv.x += step(.86 - .35 * uBeat, n) * (n - .5) * .22 * (.3 + uBeat); }`,
  bass: `{ vec2 d = uv - vec2(.5, .48); float r = length(d * vec2(1.33, 1.)); uv = vec2(.5, .48) + d * mix(1., .55 + .9 * r, smoothstep(.5, .0, r) * (.25 + .9 * uLow)); }`,
  twins: `uv.x = uv.x < .5 ? uv.x + .25 : .75 - (uv.x - .5);`,
};
const BEHIND = {
  blur: `{ vec3 s = vec3(0.); float n = 0.; for (int i = 0; i < 28; i++) { float a = float(i) * 2.4, r = sqrt(float(i) / 28.) * .075; vec2 q = uv + vec2(cos(a), sin(a) * 1.33) * r; float w = 1.02 - texture(uMask, q).r; s += texture(uVideo, q).rgb * w; n += w; } back = s / n; }`,
  room: `back = texture(uBack, at * .8 + .1).rgb * (.8 + .25 * uBeat);`,
  lights: `{ float a = sin(at.x * 3. + uTime * .5) + sin(at.y * 4. - uTime * .4) + sin((at.x + at.y) * 3. + uTime * .3); back = mix(uC[0], mix(uC[1], uC[2], .5 + .5 * sin(a * 1.5)), .45 + .2 * a * .5 + .3 * uBeat); }`,
};
const source = (look, backdrop) => `#version 300 es
precision highp float; out vec4 paint;
uniform sampler2D uVideo, uMask, uBack; uniform float uTime, uBeat, uLow; uniform vec3 uC[4];
float luma(vec3 c) { return dot(c, vec3(.3, .59, .11)); }
float edge(vec2 p) { vec2 d = vec2(1. / 480., 1. / 360.) * 1.2;
  float x = luma(texture(uVideo, p + vec2(d.x, 0.)).rgb) - luma(texture(uVideo, p - vec2(d.x, 0.)).rgb), y = luma(texture(uVideo, p + vec2(0., d.y)).rgb) - luma(texture(uVideo, p - vec2(0., d.y)).rgb);
  return smoothstep(.06, .4, length(vec2(x, y)) * 2.); }
void main() {
  vec2 at = gl_FragCoord.xy / vec2(480., 360.), uv = at; ${BEND[look] || ""}
  vec3 c = texture(uVideo, uv).rgb; ${LOOK[look]}
  ${BEHIND[backdrop] ? `vec3 back; ${BEHIND[backdrop]} c = mix(back, c, smoothstep(.35, .7, texture(uMask, uv).r));` : ""}
  paint = vec4(c, 1.);
}`;

export class CameraStyle {
  // room() gives { pulse, look, canvas } of the room at this moment; changed(track) delivers a new track to send.
  constructor({ room, changed, problem }) {
    Object.assign(this, { room, changed, problem, look: "none", backdrop: "none", restUntil: 0 });
  }
  get plain() { return this.look === "none" && this.backdrop === "none"; }

  async start(raw) {
    this.raw = raw;
    return this.dress();
  }
  async choose(change) {
    Object.assign(this, change);
    if (!this.raw) return;
    const { raw } = this, track = await this.dress();
    if (track && this.raw === raw) this.changed(track);
  }
  stop() { this.raw?.stop(); this.raw = null; this.undress(); }

  async dress() {
    if (this.plain) { this.undress(); return this.raw; }
    if (this.backdrop !== "none" && !(await this.findPerson())) {
      this.backdrop = "none";
      this.problem("Backgrounds don't work in this browser. Looks still do.");
      return this.dress();
    }
    if (!this.raw) return null;
    this.video ??= Object.assign(document.createElement("video"), { muted: true, playsInline: true });
    if (this.video.srcObject?.getTracks()[0] !== this.raw) { this.video.srcObject = new MediaStream([this.raw]); await this.video.play().catch(() => {}); }
    if (!this.gl && !this.begin()) { this.look = this.backdrop = "none"; this.problem("Camera looks need graphics support this browser doesn't have."); return this.raw; }
    if (this.backdrop !== "none" && !this.masked) { await this.mask(); } // never send the real room, not even for one frame
    this.draw();
    this.stopTicker ??= startTicker(50, () => this.step());
    if (this.track?.readyState !== "live") [this.track] = this.canvas.captureStream(20).getTracks();
    return this.track;
  }
  undress() {
    this.stopTicker?.(); this.stopTicker = null;
    this.track?.stop(); this.track = null;
    this.masked = false;
    if (this.video) this.video.srcObject = null;
    this.gl?.getExtension("WEBGL_lose_context")?.loseContext();
    this.gl = null;
  }

  begin() {
    this.canvas = Object.assign(document.createElement("canvas"), { width: WIDTH, height: HEIGHT });
    const gl = (this.gl = this.canvas.getContext("webgl2", { antialias: false, alpha: false, preserveDrawingBuffer: true }));
    if (!gl) return false;
    fullScreen(gl);
    this.programs = new Map();
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    this.textures = [0, 1, 2].map((unit) => {
      const texture = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
      for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      return texture;
    });
    return true;
  }

  // Finding the person happens here in the browser, with a small model served by this site.
  findPerson() {
    return (this.finder ??= (async () => {
      try {
        if (!window.SelfieSegmentation) await new Promise((resolve, reject) => {
          document.head.append(Object.assign(document.createElement("script"), { src: `${FOLDER}selfie_segmentation.js`, onload: resolve, onerror: reject }));
        });
        const finder = new window.SelfieSegmentation({ locateFile: (file) => FOLDER + file });
        finder.setOptions({ modelSelection: 1 });
        finder.onResults(({ segmentationMask }) => { this.found = segmentationMask; });
        await finder.initialize();
        return finder;
      } catch (error) { console.warn("Could not load the background model", error); this.finder = null; return null; }
    })());
  }
  async mask() {
    if (this.masking || this.video.readyState < 2) return;
    this.masking = true;
    try {
      const finder = await this.finder;
      await finder.send({ image: this.video });
      const { gl } = this;
      if (gl && this.found) {
        gl.activeTexture(gl.TEXTURE1);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.found);
        this.masked = true;
      }
    } catch (error) { console.warn("Background skipped a frame", error); }
    this.masking = false;
  }

  // Never more than about half of this computer's time, so a slow one gets fewer frames, not a frozen page.
  async step() {
    const begun = performance.now();
    if (!this.raw || !this.gl || this.masking || begun < this.restUntil) return;
    if (this.backdrop !== "none") await this.mask();
    this.draw();
    const now = performance.now();
    this.restUntil = now + Math.min(400, now - begun > 25 ? now - begun : 0);
  }
  draw() {
    const { gl, video } = this;
    if (!gl || video.readyState < 2) return;
    const { pulse, look, canvas } = this.room(), key = `${this.look}/${this.backdrop}`;
    let painter = this.programs.get(key);
    if (!painter) this.programs.set(key, (painter = compile(gl, VERTEX, source(this.look, this.backdrop))));
    const { program, at } = painter;
    gl.activeTexture(gl.TEXTURE0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
    if (this.backdrop === "room" && canvas) { gl.activeTexture(gl.TEXTURE2); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas); }
    gl.viewport(0, 0, WIDTH, HEIGHT);
    gl.useProgram(program);
    ["uVideo", "uMask", "uBack"].forEach((name, unit) => gl.uniform1i(at(name), unit));
    gl.uniform1f(at("uTime"), (performance.now() / 1000) % 600);
    gl.uniform1f(at("uBeat"), pulse.beat); gl.uniform1f(at("uLow"), pulse.low);
    gl.uniform3fv(at("uC"), LIGHTS[look.lights][1].flatMap((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
