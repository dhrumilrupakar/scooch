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
vec3 ramp(float x, float warm) { // four steps, none of them bright
  vec3 deep = mix(vec3(.006, .022, .03), vec3(.03, .014, .01), warm), mid = mix(vec3(.016, .098, .12), vec3(.125, .05, .03), warm);
  vec3 high = mix(vec3(.085, .25, .275), vec3(.3, .15, .085), warm), tip = mix(vec3(.37, .47, .47), vec3(.5, .39, .3), warm);
  return x < .4 ? mix(deep, mid, x / .4) : x < .78 ? mix(mid, high, (x - .4) / .38) : mix(high, tip, (x - .78) / .22);
}
vec3 light(vec2 p) {
  vec2 away = p - uPoint; p += away * .08 * exp(-dot(away, away) * 1.6); // the liquid gives way under your hand
  vec3 f = fluid(p * vec2(.62, .78) * mix(1.25, 1., smoothstep(.5, 1.3, uSize.x / uSize.y)) + vec2(1.3, .2), uTime, .62);
  float warm = mix(uWarm, smoothstep(-.55, .55, p.x + (f.z - .5) * .4), uSplit);
  float lean = mix(1., 1. + uNear * (warm * 2. - 1.) * .45, uSplit);
  vec3 n = normalize(vec3(-f.xy * .55, 1.)), lamp = normalize(vec3(-.5, .8, .5));
  float lit = max(dot(n, lamp), 0.), deep = smoothstep(.05, .95, f.z), edge = pow(max(dot(n, normalize(lamp + vec3(0., 0., .9))), 0.), 26.);
  vec3 c = ramp(clamp(.08 + .62 * deep * lit + .3 * deep, 0., .9), warm) * (.3 + .9 * lit);
  c += ramp(.84, warm) * edge * deep * .22;                       // one soft line of shine along a fold
  c *= .35 + .65 * smoothstep(.0, .75, f.z);
  vec2 pool = p - vec2(.55 * sin(uTime * .21 + 1.) + .35, .35 * cos(uTime * .17)) * vec2(uSize.x / uSize.y, 1.); // a wide, faint gradient that is always there
  c += ramp(.52, warm) * .55 * exp(-dot(pool, pool) * .55);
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
    p = p + o / uSize.y * -.1 - way * (1. - sqrt(1. - e * e)) * .4;  // a flat slab, rounded off at the edge
    inside = smoothstep(0., -1.5, d); rim += inside * pow(e, 7.) * (.2 + .8 * abs(dot(way, normalize(vec2(-.5, 1.)))));
  }
  vec3 c = light(p);
  c = mix(c, c * .72 + .004, inside) + c * rim * .7 + rim * .018;
  c = c / (1. + max(max(c.r, max(c.g, c.b)) - .9, 0.)) + (hash(at + fract(uTime)) - .5) / 110.;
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
    if (!this.still) this.time += gone * 0.11;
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
