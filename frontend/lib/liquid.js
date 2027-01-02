import { compile, fullScreen } from "./music/lights";
import { FLUID, VERTEX } from "./music/shaders";

const LENSES = 4;
const SOURCE = `#version 300 es
precision highp float;
out vec4 paint;
uniform vec2 uSize, uPoint; uniform float uTime, uWarm, uNear, uSplit, uGlow, uFade;
uniform vec4 uLens[${LENSES}]; uniform float uRound[${LENSES}];
${FLUID}
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec3 ramp(float x, float warm) {
  vec3 deep = mix(vec3(.004, .13, .135), vec3(.2, .025, .05), warm), mid = mix(vec3(.0, .5, .48), vec3(.95, .22, .06), warm);
  vec3 high = mix(vec3(.55, .97, .92), vec3(1., .66, .33), warm), tip = vec3(.95, .78, 1.);
  return x < .38 ? mix(deep, mid, x / .38) : x < .72 ? mix(mid, high, (x - .38) / .34) : mix(high, tip, (x - .72) / .28);
}
vec3 light(vec2 p) {
  vec2 away = p - uPoint; p += away * .16 * exp(-dot(away, away) * 2.2); // the liquid leans away from your hand
  vec3 f = fluid(p * vec2(.86, 1.05) * mix(1.2, 1., smoothstep(.5, 1.3, uSize.x / uSize.y)) + vec2(1.3, .2), uTime, .62);
  float warm = mix(uWarm, smoothstep(-.28, .28, p.x + (f.z - .5) * .5), uSplit);
  float lean = mix(1., 1. + uNear * (warm * 2. - 1.) * .55, uSplit);
  vec3 n = normalize(vec3(-f.xy * .5, 1.)), lamp = normalize(vec3(-.55, .75, .6)), other = normalize(vec3(.8, -.45, .5));
  float lit = max(dot(n, lamp), 0.), back = max(dot(n, other), 0.), sheen = pow(1. - n.z, 1.4), deep = smoothstep(.0, .85, f.z);
  float shine = pow(max(dot(n, normalize(lamp + vec3(0., 0., 1.))), 0.), 36.);
  vec3 c = ramp(clamp(.1 + lit * .42 + deep * .2, 0., 1.), warm) * (.05 + 1.15 * mix(.25, 1., deep) * lit * lit);
  c += ramp(.97, warm) * pow(back, 3.) * (.1 + .5 * deep);                                  // lavender from behind
  c += ramp(clamp(.55 + .45 * n.x - .25 * n.y, .35, 1.), warm) * sheen * (.1 + .6 * deep);
  c += ramp(.86, warm) * shine * (.08 + .5 * deep);
  c *= .42 + .75 * smoothstep(.1, .8, f.z + .25 * sin(p.x * 1.1 + uTime * .7 + 1.) * sin(p.y * 1.3 - uTime * .5)); // pools of dark between the folds
  return c * uGlow * lean;
}
float pane(vec2 p, vec2 half_, float r) { vec2 d = abs(p) - half_ + r; return length(max(d, 0.)) + min(max(d.x, d.y), 0.) - r; }
void main() {
  vec2 at = gl_FragCoord.xy, p = (at * 2. - uSize) / uSize.y; float inside = 0., rim = 0.;
  for (int i = 0; i < ${LENSES}; i++) {
    if (uLens[i].z <= 0.) continue;
    vec2 o = at - uLens[i].xy; float d = pane(o, uLens[i].zw, uRound[i]);
    if (d > 0.) { rim += .0; continue; }
    float bezel = min(uRound[i] * 1.5, 60. * uSize.y / 800.), e = clamp(1. + d / bezel, 0., 1.);
    vec2 way = normalize(vec2(pane(o + vec2(1., 0.), uLens[i].zw, uRound[i]) - d, pane(o + vec2(0., 1.), uLens[i].zw, uRound[i]) - d) + 1e-5);
    p = p + o / uSize.y * -.18 - way * (1. - sqrt(1. - e * e)) * .55;  // a flat slab, rounded off at the edge
    inside = smoothstep(0., -1.5, d); rim += inside * pow(e, 5.) * (.35 + .65 * abs(dot(way, normalize(vec2(-.5, 1.)))));
  }
  vec3 c = light(p);
  c = mix(c, c * .58 + .012, inside) + c * rim * .9 + rim * .035;
  c = c / (1. + max(max(c.r, max(c.g, c.b)) - .9, 0.)) + (hash(at) - .5) / 200.;
  paint = vec4(max(c, 0.) * uFade, 1.);
}`;

// Paints the flowing light behind a page. read() says which light, and which elements are glass.
export class Liquid {
  constructor(canvas, read) {
    const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "low-power" });
    if (!gl) return;
    Object.assign(this, { canvas, gl, read, sharp: Math.max(0.75, Math.min(devicePixelRatio, 2) * 0.6), slow: 0, fade: 0, near: 0, warm: read().warm, glow: read().glow, point: [3, 3], to: [3, 3], last: 0, seen: true, time: 40 + Math.random() * 60 });
    this.still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.begin();
    this.move = (e) => { if (e.pointerType === "mouse") { const r = canvas.getBoundingClientRect(); this.to = [((e.clientX - r.left) * 2 - r.width) / r.height, (r.height - (e.clientY - r.top) * 2) / r.height]; } };
    addEventListener("pointermove", this.move, { passive: true });
    this.watch = new IntersectionObserver(([e]) => { this.seen = e.isIntersecting; });
    this.watch.observe(canvas);
    canvas.addEventListener("webglcontextlost", (e) => e.preventDefault());
    canvas.addEventListener("webglcontextrestored", () => this.begin());
    const loop = (now) => { this.frame = requestAnimationFrame(loop); if (this.seen && now - this.last > 30) this.draw(now); }; // slow light doesn't need more than 30 pictures a second
    this.frame = requestAnimationFrame(loop);
  }
  begin() { fullScreen(this.gl); this.painter = compile(this.gl, VERTEX, SOURCE); }

  draw(now) {
    const { gl, canvas } = this, { near = 0, warm, split = 0, glow, lenses } = this.read();
    if (gl.isContextLost()) return;
    const gone = Math.min(0.1, (now - this.last) / 1000), ease = (a, b, speed) => a + (b - a) * (1 - Math.exp(-gone * speed));
    this.last = now;
    this.slow = this.slow * 0.9 + gone * 0.1;
    if (this.slow > 0.055 && this.sharp > 0.25) { this.sharp *= 0.75; this.slow = 0.03; }
    if (!this.still) this.time += gone * 0.16;
    this.near = ease(this.near, near, 2.2); this.warm = ease(this.warm, warm, 2); this.glow = ease(this.glow, glow, 1.6); this.fade = this.still ? 1 : ease(this.fade, 1, 2.5);
    if (!this.still) this.point = this.point.map((v, i) => ease(v, this.to[i], 2.4));
    const box = canvas.getBoundingClientRect(), scale = this.sharp * Math.min(1, 1600 / (box.width || 1)), width = Math.max(2, Math.round(box.width * scale)), height = Math.max(2, Math.round(box.height * scale));
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    const spots = new Float32Array(LENSES * 4), rounds = new Float32Array(LENSES);
    [...lenses].slice(0, LENSES).forEach((el, i) => {
      const r = el.getBoundingClientRect();
      spots.set([(r.left - box.left + r.width / 2) * scale, (box.bottom - r.top - r.height / 2) * scale, (r.width / 2) * scale, (r.height / 2) * scale], i * 4);
      rounds[i] = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, r.width / 2, r.height / 2) * scale;
    });
    const { program, at } = this.painter;
    gl.viewport(0, 0, width, height); gl.useProgram(program);
    gl.uniform2f(at("uSize"), width, height); gl.uniform2f(at("uPoint"), ...this.point);
    for (const [name, v] of [["uTime", this.time], ["uWarm", this.warm], ["uNear", this.near], ["uSplit", split], ["uGlow", this.glow], ["uFade", this.fade]]) gl.uniform1f(at(name), v);
    gl.uniform4fv(at("uLens"), spots); gl.uniform1fv(at("uRound"), rounds);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  stop() { if (!this.gl) return; cancelAnimationFrame(this.frame); removeEventListener("pointermove", this.move); this.watch.disconnect(); this.gl.getExtension("WEBGL_lose_context")?.loseContext(); }
}
