// Every room is a picture computed fresh for each frame from what the music is doing, so there is
// nothing to download. Sizes: y runs from -1 (floor) to 1 (ceiling), x is as wide as the screen.
export const VERTEX = `#version 300 es
in vec2 at; void main() { gl_Position = vec4(at, 0., 1.); }`;

// Folds of glossy liquid, without any noise textures: a wave pushed through itself a few times gives a height,
// and its slope gives the shine. Returns the slope in xy and the height in z.
export const FLUID = `
float fold(vec2 p, float t, float rough) {
  vec2 q = p;
  for (int i = 1; i < 5; i++) { float k = float(i); q += rough / k * sin(k * 1.35 * q.yx + vec2(t * 1.1, -t * .8) + vec2(k * 1.9, k * 1.1)); }
  return .5 + .25 * sin(q.x * 2.3 + q.y * 1.1) + .25 * sin(q.y * 1.7 - q.x * 1.2 + t * .5);
}
vec3 fluid(vec2 p, float t, float rough) {
  const vec2 e = vec2(.012, 0.); float h = fold(p, t, rough);
  return vec3((fold(p + e.xy, t, rough) - h) / e.x, (fold(p + e.yx, t, rough) - h) / e.x, h);
}`;

const COMMON = `#version 300 es
precision highp float;
out vec4 paint;
uniform vec2 uSize; uniform float uTime, uRide, uLow, uMid, uHigh, uLevel, uBeat, uDrop, uCount, uFade, uDrops;
uniform float uBands[24]; uniform vec3 uC[4]; uniform vec4 uFx; uniform sampler2D uPicture; uniform vec2 uPictureSize;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float cloud(vec2 p) { float s = 0., a = .5; for (int i = 0; i < 4; i++) { s += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= .5; } return s; }
float band(float x) { float i = clamp(x, 0., .999) * 24.; int a = int(i); return mix(uBands[a], uBands[min(a + 1, 23)], fract(i)); }
mat2 turn(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float box(vec2 p, vec2 b) { vec2 d = abs(p) - b; return length(max(d, 0.)) + min(max(d.x, d.y), 0.); }
`;

const SCENE = {
  // Folds of glossy liquid. The bass swells it, each beat runs along the shine, and a drop floods it with light.
  liquid: `${FLUID}
vec3 tone(float x) { return x < .4 ? mix(uC[0] * 1.3, uC[2], x / .4) : x < .75 ? mix(uC[2], uC[1], (x - .4) / .35) : mix(uC[1], uC[3], (x - .75) / .25); }
vec3 scene(vec2 p) {
  p *= 1. - .05 * uLow - .05 * uDrop;
  vec3 f = fluid(p * vec2(.8, 1.) * mix(1.25, 1., smoothstep(.5, 1.3, uSize.x / uSize.y)) + vec2(1.3, .2), 50. + uRide * .42, .6 + .07 * uMid);
  vec3 n = normalize(vec3(-f.xy * (.46 + .14 * uLow), 1.)), lamp = normalize(vec3(-.55, .75, .6)), other = normalize(vec3(.8, -.45, .5));
  float lit = max(dot(n, lamp), 0.), back = max(dot(n, other), 0.), sheen = pow(1. - n.z, 1.4), deep = smoothstep(0., .85, f.z), v = band(fract(f.z * .8 + .1));
  float shine = pow(max(dot(n, normalize(lamp + vec3(0., 0., 1.))), 0.), 34.);
  vec3 c = tone(clamp(.12 + lit * .5 + deep * .22, 0., 1.)) * (.05 + 1.1 * mix(.4, 1., deep) * lit * lit) * (.5 + .42 * uLevel + .2 * v);
  c += uC[3] * pow(back, 3.) * (.02 + .09 * deep) * (.6 + .6 * uMid);
  c += tone(clamp(.6 + .4 * n.x - .25 * n.y, .35, 1.)) * sheen * (.05 + .28 * deep) * (.6 + .5 * v);
  c += mix(uC[1], uC[3], .55) * shine * (.04 + .16 * deep + .26 * uBeat);
  c *= .5 + .65 * smoothstep(.08, .78, f.z + .25 * sin(p.x * 1.1 + uRide * .2) * sin(p.y * 1.3 - uRide * .15) + .12 * uLow);
  return c * (1. + .3 * uDrop);
}`,
  // The inside of a garage at night. The door rides up with the music and lets the light in.
  garage: `
vec3 scene(vec2 p) {
  float wide = uSize.x / uSize.y, half_ = min(1.25, wide * .74), ground = -.5;
  float gap = .07 + .62 * smoothstep(.1, 1., uLevel) * (.75 + .25 * uLow) + .25 * uDrop;
  float lift = ground + min(gap, 1.0);
  vec3 c = vec3(0.);
  float inside = step(abs(p.x), half_) * step(p.y, .62);
  // how much light from the opening lands here
  float away = length(vec2(max(abs(p.x) - half_ * .9, 0.), max(p.y - lift, 0.)));
  float spill = (gap * 1.2 + .15) * (.7 + .45 * uBeat) / (1. + away * away * 9.);
  if (p.y > ground) {
    // block wall
    vec2 b = vec2(p.x * 3.2 + .5 * mod(floor(p.y * 7.), 2.), p.y * 7.), f = fract(b);
    float joint = smoothstep(.0, .05, f.x) * smoothstep(.0, .09, f.y);
    vec3 wall = mix(uC[0], vec3(.16), .45) * (.55 + .5 * hash(floor(b))) * mix(.55, 1., joint) * (.8 + .4 * noise(p * 40.));
    c = wall * (.35 + 1.6 * spill * mix(uC[1], vec3(1.), .25));
    if (inside > .5) {
      if (p.y > lift) { // the door, in slats that have rolled up by as much as it is open
        float slat = (p.y - lift) * 9.5, s = fract(slat);
        vec3 steel = mix(uC[0], vec3(.3, .31, .33), .6) * (.5 + .6 * smoothstep(0., .25, s) * smoothstep(1., .6, s)) * (.9 + .2 * noise(vec2(p.x * 3., p.y * 90.)));
        c = steel * (.28 + 1.3 * spill * uC[1] * smoothstep(1., .1, s));
        // a row of little windows, each listening to its own part of the sound
        float row = (p.y - lift - .42) / .17, n = 12., col = (p.x / half_ * .5 + .5) * n;
        if (row > 0. && row < 1.) {
          float i = floor(col), v = band((i + .5) / n), pane = smoothstep(.0, .05, .5 - .09 - abs(fract(col) - .5)) * smoothstep(0., .1, .42 - abs(row - .5));
          c = mix(c, mix(uC[2], uC[3], v) * (.12 + 1.5 * v * v), pane);
        }
        c += uC[1] * .9 * exp(-(p.y - lift) * 60.) * (.6 + uBeat);
      } else { // outside: glare and haze
        float h = (p.y - ground) / max(gap, .01);
        c = mix(uC[3], uC[1], .35 + .5 * h) * (1.05 + .35 * uBeat);
        c *= .82 + .3 * cloud(vec2(p.x * 2. + uTime * .15, p.y * 4. - uTime * .1));
      }
    }
    // two tubes on the wall, one for the even beats and one for the odd
    for (int i = 0; i < 2; i++) {
      float side = i == 0 ? -1. : 1., x = side * (half_ + min(.22, (wide - half_) * .5)), on = mod(uCount, 2.) == float(i) ? uBeat : uBeat * .25;
      float d = box(p - vec2(x, .05), vec2(.012, .42)) - .008;
      vec3 tube = i == 0 ? uC[2] : mix(uC[1], uC[3], .3);
      c += tube * ((.25 + on) * .035 / (abs(d) + .035) * .9 + smoothstep(.006, 0., d) * (.9 + on));
    }
  } else { // wet concrete
    float depth = .5 / (ground - p.y + .02), fan = half_ * (1. + (ground - p.y) * 1.5);
    vec2 g = vec2(p.x * depth, depth * 1.4);
    float wet = cloud(g * 1.6), lane = smoothstep(fan, fan * .55, abs(p.x + (wet - .5) * .12));
    c = mix(uC[0], vec3(.12), .4) * (.4 + .5 * noise(g * 14.));
    c += mix(uC[1], uC[3], .3) * lane * (.12 + gap * 1.15) * (.55 + .45 * uBeat) * exp(-(ground - p.y) * 2.1) * (.45 + 1.1 * smoothstep(.35, .7, wet));
    for (int i = 0; i < 2; i++) { float side = i == 0 ? -1. : 1., x = side * (half_ + min(.22, (wide - half_) * .5));
      c += (i == 0 ? uC[2] : uC[1]) * (mod(uCount, 2.) == float(i) ? uBeat : .15) * .05 / (abs(p.x - x + (wet - .5) * .1) + .05) * exp(-(ground - p.y) * 3.); }
  }
  return c;
}`,
  // A road at night, lamps going by. The skyline is the sound itself.
  tunnel: `
vec3 scene(vec2 p) {
  float wide = uSize.x / uSize.y, far = -.08; vec3 c;
  if (p.y > far) {
    float h = (p.y - far);
    c = mix(mix(uC[2], uC[1], .35) * .55, uC[0], smoothstep(0., .8, h)) + uC[1] * .35 * uLow * exp(-h * 7.);
    c += uC[3] * step(.997, hash(floor(p * 190.))) * (.3 + uHigh) * smoothstep(.2, .7, h);
    for (int l = 0; l < 2; l++) {
      float s = l == 0 ? 15. : 9., x = p.x / wide * s + float(l) * 3.7, id = floor(x);
      float v = band(fract(abs(id + .5) / s + .02)), tall = (l == 0 ? .2 : .1) + .3 * hash(vec2(id, l)) + .34 * v;
      if (h < tall * (1. - .25 * float(l))) {
        vec2 w = vec2(fract(x) * 7., h * (l == 0 ? 42. : 34.)); float lit = step(.52, hash(floor(w) + id * 7.)) * step(.25, fract(w.x)) * step(.35, fract(w.y)) * step(.5, w.x) * step(w.x, 6.5);
        c = uC[0] * (l == 0 ? .9 : .5) + mix(uC[1], uC[3], hash(floor(w) + 3.)) * lit * (.15 + 1.1 * v * smoothstep(tall, 0., h)) * (l == 0 ? .5 : .9);
      }
    }
  } else {
    float d = far - p.y, z = .32 / d; vec2 g = vec2(p.x * z, z + uRide * 2.6);
    c = mix(uC[0], vec3(.09), .5) * (.6 + .4 * noise(g * vec2(20., 6.)));
    float edge = smoothstep(.03, .0, abs(abs(g.x) - 1.15) - .02), dash = smoothstep(.02, .0, abs(g.x) - .025) * step(.5, fract(g.y * .5));
    c += mix(uC[3], uC[1], .3) * (edge * .8 + dash) * (.45 + .7 * uBeat) * exp(-z * .1);
    c += mix(uC[2], uC[1], .5) * .22 * (.5 + uLow) * exp(-d * 4.) + uC[1] * .1 * smoothstep(1.3, 2.2, abs(g.x)) * 0.;
  }
  for (int i = 0; i < 7; i++) { // lamps on both sides
    float z = fract(float(i) / 7. - uRide * .16), k = .28 / (1.02 - z); if (z > .985) continue;
    float on = .55 + .6 * uBeat * step(.5, fract((float(i) + uCount) * .5));
    for (int s = -1; s <= 1; s += 2) {
      vec2 lamp = vec2(float(s) * 1.5, .95) * k + vec2(0., far); float reach = length((p - lamp) * vec2(1., 1.25));
      float pole = smoothstep(.012 * k, 0., abs(p.x - lamp.x - float(s) * .12 * k)) * step(far - 1.0 * k, p.y) * step(p.y, lamp.y);
      c = mix(c, uC[0] * .5, pole * smoothstep(0., .3, z));
      c += mix(uC[1], uC[3], .35) * on * k * .03 / (reach + .012 * k) * smoothstep(0., .25, z) * smoothstep(.985, .8, z);
    }
  }
  return c;
}`,
  // Somewhere warm, looking out at blurred city lights through a wet window.
  rain: `
vec3 city(vec2 p) {
  vec3 c = mix(uC[0] * 1.1, mix(uC[2], uC[0], .55), smoothstep(-.9, .7, p.y) * .8);
  for (int l = 0; l < 3; l++) {
    float s = 1.7 + float(l) * .9; vec2 q = p * s + vec2(uRide * .05 * float(l + 1), float(l) * 4.3), i = floor(q);
    for (int a = -1; a <= 1; a++) for (int b = -1; b <= 1; b++) {
      vec2 cell = i + vec2(a, b); float r = hash(cell + float(l) * 9.); if (r < .42) continue;
      vec2 o = cell + .2 + .6 * vec2(hash(cell + 1.3), hash(cell + 2.7)) - q; float v = band(hash(cell + 5.1)), size = .24 + .2 * r + .09 * v;
      float disc = smoothstep(size, size * .82, length(o)) * (.55 + .45 * smoothstep(size * .55, size, length(o)));
      c += mix(r > .72 ? uC[1] : uC[2], uC[3], hash(cell + 8.) * .5) * disc * (.1 + .75 * v * v) * smoothstep(1., -.5, p.y - .1);
    }
  }
  return c;
}
vec3 scene(vec2 p) {
  vec2 bend = vec2(0.); float shine = 0., clear_ = 0.;
  for (int l = 0; l < 2; l++) { // drops running down
    float s = 3.2 + float(l) * 2.4; vec2 q = vec2(p.x * s, p.y * s * .32); float id = floor(q.x);
    q.y += uTime * (.05 + .07 * hash(vec2(id, l))) + hash(vec2(id, 9.)) * 7.; vec2 cell = vec2(id, floor(q.y)), f = fract(q) - .5;
    float r = hash(cell + float(l) * 3.); if (r > .3) {
      f.x -= (r - .6) * .5 + sin(p.y * 9. + r * 6.) * .05; vec2 d = vec2(f.x, (f.y + .3) * 3.1); float m = smoothstep(.13, .05, length(d));
      float trail = smoothstep(.06, .0, abs(f.x)) * smoothstep(-.3, -.2, f.y) * smoothstep(.5, -.3, f.y);
      bend += d * m * 2.6; shine += m * smoothstep(.1, .0, length(d - vec2(-.035, .045))); clear_ = max(clear_, max(m, trail * .6)); }
  }
  { vec2 q = p * 15., i = floor(q), f = fract(q) - .5; float r = hash(i); vec2 d = f - (vec2(hash(i + 1.), hash(i + 2.)) - .5) * .6; // still ones
    float m = smoothstep(.2 * r, .06 * r, length(d)) * step(.45, r); bend += d * m * 1.6; clear_ = max(clear_, m * .8); }
  vec3 c = city(p - bend) * mix(.8, 1.15, clear_);
  c += uC[3] * shine * (.25 + .6 * uHigh) + uC[1] * .05 * uBeat;
  return c;
}`,
  aurora: `
vec3 sky(vec2 p) {
  vec3 c = mix(uC[0] * 1.2, uC[0] * .35, smoothstep(-.2, 1., p.y));
  float star = hash(floor(p * 210.)); c += uC[3] * step(.9965, star) * (.35 + .65 * sin(uTime * 2. + star * 900.) * sin(uTime * 1.3 + star * 400.)) * (.5 + uHigh);
  for (int i = 0; i < 3; i++) {
    float k = float(i), x = p.x * (.8 + k * .25) + k * 2.1, wave = (cloud(vec2(x * 1.1 + uRide * .12, uTime * .06 + k * 5.)) - .5) * 1.3;
    float h = p.y - (-.02 + k * .17) - wave * .55, v = band(fract(x * .16 + k * .31 + .5));
    float ray = .45 + .75 * noise(vec2(x * 16. + wave * 12., uTime * .5 + k)) * (.5 + .7 * uMid), tall = .22 + .5 * v + .15 * uDrop;
    c += mix(uC[1], mix(uC[2], uC[3], .15), smoothstep(0., tall * 1.1, h)) * smoothstep(-.03, .03, h) * exp(-max(h, 0.) / tall * 2.2) * ray * (.3 + .6 * v + .22 * uBeat);
  }
  return c;
}
vec3 scene(vec2 p) {
  float shore = -.42, ridge = shore + .1 + .24 * cloud(vec2(p.x * 1.3 + 4., 1.)) + .05 * noise(vec2(p.x * 9., 2.));
  if (p.y > ridge) return sky(p);
  if (p.y > shore) return uC[0] * (.25 + .5 * smoothstep(shore, ridge, p.y) * (.4 + uLevel));
  float d = shore - p.y, ripple = (noise(vec2(p.x * 7. / (d + .15), d * 90. / (d * 2. + .3) - uTime * 1.5)) - .5) * (.05 + .1 * uLow);
  return sky(vec2(p.x + ripple, shore + d * 1.25 + ripple * 2.)) * .55 * exp(-d * .7) + uC[0] * .15;
}`,
  lava: `
vec3 scene(vec2 p) {
  float f = 0., wide = uSize.x / uSize.y; vec2 lean = vec2(0.);
  for (int i = 0; i < 9; i++) {
    float k = float(i), v = band(k / 9.), s = hash(vec2(k, 3.));
    vec2 o = vec2(sin(uTime * (.13 + .09 * s) + k * 2.4) * wide * .72, sin(uRide * (.16 + .12 * s) + k * 1.7) * .95);
    vec2 d = p - o; float r = .17 + .13 * s + .15 * v + .04 * uBeat, g = r * r / (dot(d, d) + .004); f += g; lean += d * g;
  }
  float pool = .06 / (abs(p.y + 1.08) + .05) + .05 / (abs(p.y - 1.1) + .05); f += pool;
  float body = smoothstep(.94, 1.03, f), core = smoothstep(1., 3.6, f); vec2 n = lean / (f + .001) * 3.;
  vec3 c = mix(uC[0], uC[2] * .5, .25 + .3 * smoothstep(1., -1., p.y)) + uC[1] * .3 * smoothstep(.35, .95, f) * (.6 + .6 * uBeat);
  vec3 wax = mix(uC[2], uC[1], smoothstep(.0, 1., core + .35 * p.y + .2)); wax = mix(wax, uC[3], core * (.35 + .4 * uLow));
  wax *= .85 + .35 * clamp(dot(normalize(vec3(-n, 1.)), normalize(vec3(-.4, .7, .7))), 0., 1.);
  return mix(c, wax, body);
}`,
  picture: `
vec3 scene(vec2 p) {
  vec2 screen = vec2(uSize.x / uSize.y, 1.), image = vec2(uPictureSize.x / uPictureSize.y, 1.);
  float fit = max(screen.x / image.x, 1.); p *= 1. - .035 * uBeat - .05 * uDrop; p += .012 * vec2(sin(uTime * .3), cos(uTime * .23));
  vec2 uv = p / (image * fit * 1.06) * .5 + .5; vec3 c = texture(uPicture, vec2(uv.x, 1. - uv.y)).rgb;
  float edge = length(p / screen); c *= .62 + .2 * uLevel + .16 * uBeat;
  return c + mix(uC[1], uC[2], .5 + .5 * sin(uTime * .4)) * (.1 * uLow + .22 * uBeat) * smoothstep(.45, 1.2, edge);
}`,
};

// Filters bend the picture before it is drawn (WARP) or recolor it afterwards (GRADE).
const WARP = {
  tape: `p.x += (noise(vec2(p.y * 3., floor(uTime * 12.))) - .5) * .02 * (.4 + uBeat) + step(.985, noise(vec2(floor(p.y * 30.), floor(uTime * 8.)))) * .08;`,
  mirror: `{ float a = atan(p.y, p.x) + uTime * .05, n = 3.14159 / 4., r = length(p); a = abs(mod(a, 2. * n) - n); p = r * vec2(cos(a), sin(a)) * (1.1 - .12 * uBeat); p = turn(uRide * .06) * (p - vec2(.35, .1)); }`,
  pixels: `{ float s = 46. - 12. * uBeat; p = (floor(p * s) + .5) / s; }`,
};
const GRADE = {
  tape: `c = mix(vec3(dot(c, vec3(.3, .59, .11))), c, .72) * vec3(1.06, .99, .9) + .025; c *= .9 + .1 * sin(gl_FragCoord.y * 1.6); c += (hash(gl_FragCoord.xy + fract(uTime) * 90.) - .5) * .07;`,
  heat: `{ float l = clamp(dot(c, vec3(.35, .5, .15)) * 1.25, 0., 1.); c = mix(mix(vec3(.02, .02, .14), vec3(.45, .05, .55), smoothstep(0., .35, l)), mix(vec3(.98, .35, .1), vec3(1., .97, .6), smoothstep(.55, 1., l)), smoothstep(.28, .62, l)); }`,
  mono: `{ float l = dot(c, vec3(.3, .59, .11)); c = vec3(smoothstep(.0, .95, l)) + (hash(gl_FragCoord.xy + fract(uTime) * 70.) - .5) * .05; }`,
};

const EFFECTS = `
vec3 lasers(vec2 p) {
  vec3 c = vec3(0.); float bar = floor(uCount / 4.);
  for (int i = 0; i < 8; i++) {
    float k = float(i), side = k < 4. ? -1. : 1., j = mod(k, 4.); vec2 from = vec2(side * uSize.x / uSize.y * .62, 1.12);
    float swing = sin(uRide * .5 + bar * 1.7 + j * .5) * .55, a = -1.5708 - side * (.1 + j * .2) + swing * (.5 + .25 * j);
    vec2 way = vec2(cos(a), sin(a)), d = p - from; float along = dot(d, way), off = abs(dot(d, vec2(-way.y, way.x)));
    float on = .25 + .95 * uBands[int(j) * 4 + 2];
    c += (mod(k + bar, 2.) < 1. ? uC[1] : mix(uC[2], uC[3], .25)) * on * smoothstep(0., .1, along) * (.0032 / (off + .0025) * .45 + .012 / (off + .05) * .3) * exp(-along * .35);
  }
  return c * (.35 + .65 * smoothstep(.15, .6, uLevel));
}
vec3 ball(vec2 p) {
  vec3 d = normalize(vec3(p.x, p.y - .55, 1.15)); d.xz *= turn(uRide * .22 + uTime * .05); vec2 q = vec2(atan(d.x, d.z) * 5.1, d.y * 8.5), i = floor(q), f = fract(q) - .5;
  float r = hash(i), spot = smoothstep(.27, .1, length(f * vec2(1., 1.2) + (vec2(hash(i + 4.), hash(i + 6.)) - .5) * .35)) * step(.35, r);
  return mix(uC[3], r > .7 ? uC[1] : uC[2], .45) * spot * (.12 + .4 * band(hash(i + 2.)) + .18 * uBeat);
}
vec3 drops(vec2 p) { // small lights hanging in the water, each listening to its own part of the sound
  vec3 c = vec3(0.);
  for (int l = 0; l < 3; l++) {
    float k = float(l), s = 2.1 + k * 1.3; vec2 q = p * s + vec2(k * 7.1 + uRide * (.05 + .03 * k), -uRide * (.09 + .05 * k)), i = floor(q);
    for (int a = -1; a <= 1; a++) for (int b = -1; b <= 1; b++) {
      vec2 cell = i + vec2(a, b); float r = hash(cell + k * 13.); if (r < .74) continue;
      vec2 o = cell + .5 + .32 * vec2(sin(uTime * .5 + r * 40.), cos(uTime * .4 + r * 70.)) - q; float v = band(hash(cell + 4.)), d = length(o), size = (.014 + .02 * hash(cell + 2.)) * (1. + .8 * v);
      c += mix(r > .78 ? uC[1] : uC[3], uC[3], .35) * (smoothstep(size, size * .3, d) * (.2 + .7 * v) + .0018 * (.3 + 1.6 * v + .5 * uBeat) / (d * d + .012) * smoothstep(.62, .1, d)) * (1. - .2 * k);
    }
  }
  return c;
}
float smoke(vec2 p) { return smoothstep(.3, .95, cloud(vec2(p.x * 1.1 - uTime * .07, p.y * 1.7 - uTime * .035) + cloud(p * 1.4 + uTime * .05)) + .25 - p.y * .32); }
vec4 confetti(vec2 p) {
  if (uDrop < .03) return vec4(0.);
  float age = -2.2 * log(uDrop), a = 0.; vec3 c = vec3(0.);
  for (int l = 0; l < 3; l++) {
    float s = 6.5 + float(l) * 2.5; vec2 q = p * s; q.y += (age * 1.15 - 2.1 * exp(-age * 2.2)) * s * .42; vec2 i = floor(q); float r = hash(i + float(l) * 17.); if (r < .55) continue;
    vec2 f = fract(q) - .5 - vec2(sin(age * 2.5 + r * 30.) * .16, 0.); f = turn(age * (r - .5) * 9. + r * 6.) * f; f.y /= abs(cos(age * (3. + r * 5.) + r * 9.)) + .12;
    if (box(f, vec2(.11, .17)) < 0.) { float h = hash(i + 7.); c = h < .33 ? uC[1] : h < .66 ? uC[2] * 1.3 : uC[3]; a = smoothstep(.03, .14, uDrop); }
  }
  return vec4(c, a);
}`;

export const fragment = (scene, filter) => `${COMMON}${SCENE[scene]}${EFFECTS}
void main() {
  vec2 p = (gl_FragCoord.xy * 2. - uSize) / uSize.y, flat_ = p; ${WARP[filter] || ""}
  vec3 c = scene(p);
  if (uFx.z > 0.) { float s = smoke(p); c = mix(c, c * .75 + mix(uC[2], uC[1], .5 + .5 * sin(p.x + uTime * .2)) * (.07 + .2 * uLevel + .12 * uBeat), s * .6 * uFx.z); }
  if (uDrops > 0.) c += drops(p) * uDrops;
  if (uFx.y > 0.) c += ball(p) * uFx.y;
  if (uFx.x > 0.) c += lasers(p) * uFx.x;
  if (uFx.w > 0.) { vec4 k = confetti(p); c = mix(c, k.rgb, k.a * uFx.w); }
  ${GRADE[filter] || ""}
  c *= 1. - .22 * dot(flat_, flat_) / (1. + uSize.x * uSize.x / uSize.y / uSize.y);
  c = c / (1. + max(max(c.r, max(c.g, c.b)) - .85, 0.)); // bright lights soften instead of clipping
  c += (hash(gl_FragCoord.xy) - .5) / 255. * 1.5;         // no stripes in dark gradients
  paint = vec4(max(c, 0.) * uFade, 1.);
}`;
