import { CLOCK, GLASS, HOUSE, STUFF, SUN, WINDOW } from './plan';

const f = (value: number) => (Number.isInteger(value) ? `${value}.0` : String(value));
const vec = (values: readonly number[]) => `vec${values.length}(${values.map(f).join(', ')})`;

// the reader always looks straight ahead, so there is no turning, only a place to stand (uEye), how
// much is in view (uLens.xy) and where on the screen everything runs to (uLens.zw)
const EYE = `
uniform vec3 uEye;
uniform vec4 uLens;
vec4 seen(vec3 at) {
  vec3 from = at - uEye;
  return vec4(from.xy * uLens.xy + uLens.zw * from.z, (from.z - 0.06) * 1.003 - 0.06, from.z);
}`;

// where the picture gives way to the page: at the bottom once the statement is read, and on a
// phone at the top, behind the words. uEdge is how far the bottom has gone, how tall the picture
// is, and from where to where the top fades
const PAGE = `
uniform vec3 uPage;
uniform vec4 uEdge;
float page() {
  float y = gl_FragCoord.y / uEdge.y;
  return max(uEdge.x * smoothstep(0.30, 0.0, y), smoothstep(uEdge.z, uEdge.w, y));
}`;

const COMMON = `
precision highp float;
uniform vec3 uEye;
uniform float uNight;
uniform vec3 uPaper;
uniform vec3 uInk;
uniform vec3 uMark;
uniform vec3 uSky;
uniform vec3 uSun;
uniform vec3 uBeam;
uniform vec3 uLamp;
${PAGE}
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 t = fract(p);
  t = t * t * (3.0 - 2.0 * t);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), t.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), t.x), t.y);
}
vec3 shown(vec3 light) {
  // rolls off where it gets bright, and no steps in the dark
  vec3 c = light / (1.0 + max(light - 0.62, 0.0) * 0.62);
  c = pow(max(c, 0.0), vec3(1.0 / 2.2));
  c = mix(c, uPage, page());
  return c + (hash(gl_FragCoord.xy) - 0.5) / 255.0;
}
vec3 linear(vec3 c) { return pow(c, vec3(2.2)); }`;

export const ROOMS_VERTEX = `#version 300 es
layout(location = 0) in ivec3 aAt;
layout(location = 1) in uvec2 aKind;
layout(location = 2) in uvec4 aSize;
layout(location = 3) in uvec4 aOwn;
${EYE}
out vec3 vAt;
out vec2 vLight;
out vec2 vHere;
flat out vec3 vNormal;
flat out vec2 vSize;
flat out ivec3 vKind;
flat out float vTint;
flat out vec4 vPatch;
void main() {
  const vec2 corners[6] = vec2[6](vec2(0, 0), vec2(1, 0), vec2(0, 1), vec2(0, 1), vec2(1, 0), vec2(1, 1));
  vec2 corner = corners[gl_VertexID];
  int side = int(aKind.x);
  int normal = side >> 1;
  vec2 size = vec2(aSize.xy) / 1000.0;
  vec3 at = vec3(aAt) / 1000.0;
  at[(normal + 1) % 3] += corner.x * size.x;
  at[(normal + 2) % 3] += corner.y * size.y;
  vAt = at;
  vHere = corner * size;
  vSize = size;
  vNormal = vec3(0);
  vNormal[normal] = (side & 1) == 1 ? 1.0 : -1.0;
  // points of light lie on the edges of a side, not half a point inside
  vLight = vec2(aSize.zw) + 0.5 + corner * (vec2(aOwn.xy) - 1.0);
  vPatch = vec4(aSize.zw, aSize.zw + aOwn.xy) + vec4(0.5, 0.5, -0.5, -0.5);
  vKind = ivec3(int(aKind.y), int(aOwn.z), side);
  vTint = float(aOwn.w) / 255.0;
  gl_Position = seen(at);
}`;

export const ROOMS_FRAGMENT = `#version 300 es
${COMMON}
uniform sampler2D uLight;
uniform vec2 uLightSize;
uniform vec3 uMost;
uniform vec3 uWindows[4];
uniform bool uStill;
in vec3 vAt;
in vec2 vLight;
in vec2 vHere;
flat in vec3 vNormal;
flat in vec2 vSize;
flat in ivec3 vKind;
flat in float vTint;
flat in vec4 vPatch;
out vec4 outColour;

const vec3 SUN = ${vec(SUN)};

vec3 point(vec2 at) {
  at = clamp(at, vPatch.xy, vPatch.zw);
  vec2 down = vec2(0.0, uLightSize.y / 3.0);
  return vec3(texture(uLight, at / uLightSize).r, texture(uLight, (at + down) / uLightSize).r, texture(uLight, (at + 2.0 * down) / uLightSize).r);
}

// the light that was worked out beforehand, blended over four by four of its points. a picture
// has 256 steps, and with less than this one can see them on a wall
vec3 kept(vec2 at) {
  vec2 whole = floor(at - 0.5);
  vec2 t = at - 0.5 - whole;
  vec2 s = 1.0 - t;
  vec2 a = s * s * s / 6.0;
  vec2 b = (4.0 - 6.0 * t * t + 3.0 * t * t * t) / 6.0;
  vec2 d = t * t * t / 6.0;
  vec2 c = 1.0 - a - b - d;
  vec2 near = a + b;
  vec2 far = c + d;
  vec2 low = whole - 0.5 + b / near;
  vec2 high = whole + 1.5 + d / far;
  vec3 sum = near.y * (near.x * point(low) + far.x * point(vec2(high.x, low.y))) + far.y * (near.x * point(vec2(low.x, high.y)) + far.x * point(high));
  return sum * sum * sum * uMost;
}

// how much of a window a point sees through one spot on its glass. soft is how blurred it is
float window(float along, float y, float soft) {
  float half_ = ${f(WINDOW.half - WINDOW.frame)};
  float side = smoothstep(half_ + soft, half_ - soft, abs(along)) * smoothstep(0.032 - soft, 0.032 + soft, abs(along));
  float low = ${f(WINDOW.sill + WINDOW.frame)};
  float high = ${f(WINDOW.top - WINDOW.frame)};
  float up = smoothstep(low - soft, low + soft, y) * smoothstep(high + soft, high - soft, y);
  float pane = (high - low) / ${f(WINDOW.rows)};
  float t = abs(fract((y - low) / pane + 0.5) - 0.5) * pane;
  float bars = mix(smoothstep(${f(WINDOW.bar / 2)} - soft, ${f(WINDOW.bar / 2)} + soft, t), 0.94, smoothstep(0.02, 0.09, soft));
  return side * up * bars;
}

// follows a ray from a point out to the glass
float through(vec3 at, vec3 ray, float spread) {
  if (ray.x >= -0.02) return 0.0;
  float far = (${f(GLASS)} - at.x) / ray.x;
  vec3 glass = at + ray * far;
  vec3 edge = at + ray * ((${f(HOUSE.left)} - at.x) / ray.x);
  float soft = 0.004 + far * spread;
  float sum = 0.0;
  vec3 windows = uWindows[vKind.y];
  for (int i = 0; i < 3; i++) {
    float reveal = smoothstep(${f(WINDOW.half)} + soft, ${f(WINDOW.half)} - soft, abs(edge.z - windows[i]))
      * smoothstep(${f(WINDOW.sill)} - soft, ${f(WINDOW.sill)} + soft, edge.y) * smoothstep(${f(WINDOW.top)} + soft, ${f(WINDOW.top)} - soft, edge.y);
    sum += window(glass.z - windows[i], glass.y, soft) * reveal;
  }
  return sum;
}

// the moulding around a panel: light on one edge, shade on the other
float panel(vec2 at, vec2 low, vec2 high) {
  vec2 middle = (low + high) / 2.0;
  vec2 d = abs(at - middle) - (high - low) / 2.0;
  float out_ = max(d.x, d.y);
  float w = max(0.012, fwidth(out_));
  float edge = exp(-out_ * out_ / (w * w));
  float lit = d.x > d.y ? sign(at.x - middle.x) : sign(at.y - middle.y);
  return edge * lit * 0.012 / w;
}

float strokes(vec2 at, vec2 size, float seed) {
  float row = floor(at.y / 0.021);
  float lines = floor((size.y - 0.05) / 0.021);
  if (row < 1.0 || row > lines) return 0.0;
  float right = size.x * mix(0.45, 0.88, hash(vec2(row, seed * 91.0)));
  float t = abs(fract(at.y / 0.021) - 0.5) * 0.021;
  float w = fwidth(at.y);
  return smoothstep(0.0022 + w, 0.0022 - w, t) * step(0.012, at.x) * step(at.x, right) * min(1.0, 0.0044 / w);
}

vec3 surface(out float gloss) {
  int stuff = vKind.x;
  gloss = 0.0;
  if (stuff == ${STUFF.plaster}) {
    vec2 at = abs(vNormal.x) > 0.5 ? vAt.zy : vAt.xy;
    // limewash, put on with a wide brush
    float wash = noise(at * vec2(1.3, 1.9)) * 0.5 + noise(at * vec2(4.1, 3.0) + 7.0) * 0.3 + noise(at * vec2(13.0, 8.0) + 3.0) * 0.2;
    return uPaper * (0.93 + 0.12 * wash);
  }
  if (stuff == ${STUFF.ceiling}) return uPaper;
  if (stuff == ${STUFF.boards}) {
    float broad = 0.148;
    float plank = floor(vAt.x / broad);
    float shift = hash(vec2(plank, 3.0)) * 7.0;
    float piece = floor((vAt.z + shift) / 2.3);
    float tone = hash(vec2(plank, piece));
    float grain = noise(vec2(vAt.x * 90.0 + tone * 40.0, vAt.z * 3.0 + tone * 90.0));
    float w = fwidth(vAt.x);
    float gap = smoothstep(0.0022 + w, 0.0022, abs(fract(vAt.x / broad + 0.5) - 0.5) * broad) * min(1.0, 0.0044 / w);
    float wz = fwidth(vAt.z);
    float end = smoothstep(0.002 + wz, 0.002, abs(fract((vAt.z + shift) / 2.3 + 0.5) - 0.5) * 2.3) * min(1.0, 0.004 / wz);
    gloss = 1.0;
    vec3 oak = linear(vec3(0.80, 0.715, 0.585));
    return oak * (0.80 + 0.26 * tone + 0.10 * (grain - 0.5) * min(1.0, 0.012 / w)) * (1.0 - 0.6 * max(gap, end));
  }
  if (stuff == ${STUFF.paint}) return uPaper * 1.04;
  if (stuff == ${STUFF.door}) {
    float shape = 0.0;
    if (abs(vNormal.x) > 0.5) {
      vec2 at = vHere;
      shape += panel(at, vec2(0.17, 0.14), vec2(0.80, vSize.y - 0.14));
      shape += panel(at, vec2(0.95, 0.14), vec2(1.20, vSize.y - 0.14));
      shape += panel(at, vec2(1.35, 0.14), vec2(2.18, vSize.y - 0.14));
    }
    return uPaper * (1.02 - 0.30 * shape);
  }
  if (stuff == ${STUFF.wood}) {
    vec2 at = vHere * (vSize.x > vSize.y ? vec2(3.0, 60.0) : vec2(60.0, 3.0));
    gloss = 0.35;
    return linear(vec3(0.47, 0.365, 0.28)) * (0.55 + vTint * 0.9) * (0.9 + 0.2 * noise(at + vTint * 50.0));
  }
  if (stuff == ${STUFF.paper}) {
    vec3 sheet = linear(vec3(0.975, 0.975, 0.955));
    return vKind.z == 4 ? mix(sheet, linear(vec3(0.17, 0.22, 0.27)), 0.75 * strokes(vec2(vHere.x, vSize.y - vHere.y - 0.02), vSize, vTint)) : sheet;
  }
  if (stuff == ${STUFF.statement}) {
    if (!uStill) discard;
    vec2 at = vec2(vHere.x, vSize.y - vHere.y);
    vec3 sheet = linear(vec3(0.985, 0.98, 0.955));
    float w = fwidth(at.y);
    float title = step(0.07, at.x) * step(at.x, 0.52) * smoothstep(0.012 + w, 0.012 - w, abs(at.y - 0.09));
    float rows = step(0.36, at.y) * step(at.y, 0.88) * step(0.07, at.x) * step(at.x, vSize.x - 0.07);
    float line = rows * smoothstep(0.0016 + w, 0.0016 - w, abs(fract((at.y - 0.36) / 0.104 + 0.5) - 0.5) * 0.104);
    float words = rows * strokes(vec2(mod(at.x - 0.07, 0.9), at.y - 0.02), vec2(0.62, 1.0), 0.31) * step(0.5, fract((at.y - 0.36) / 0.104 + 0.35));
    return mix(sheet, linear(vec3(0.12, 0.16, 0.20)), max(max(title, line * 0.6), words * 0.6));
  }
  if (stuff == ${STUFF.folder}) {
    vec3 cover = vTint > 0.94 ? linear(uMark) : vTint > 0.66 ? linear(vec3(0.42, 0.51, 0.53)) : vTint > 0.38 ? linear(vec3(0.24, 0.31, 0.35)) : vTint > 0.2 ? linear(vec3(0.70, 0.74, 0.69)) : linear(vec3(0.55, 0.42, 0.33));
    if (vKind.z != 4) return cover;
    // the label on its back
    vec2 at = vec2(vHere.x / vSize.x, vHere.y);
    float label = step(0.2, at.x) * step(at.x, 0.8) * step(0.15, at.y) * step(at.y, 0.235);
    return mix(cover, linear(vec3(0.95, 0.95, 0.92)), label);
  }
  if (stuff == ${STUFF.cork}) return linear(vec3(0.70, 0.58, 0.44)) * (0.86 + 0.28 * hash(floor(vHere * 260.0)));
  gloss = 0.4;
  return linear(vec3(0.33, 0.36, 0.38)) * (0.6 + vTint);
}

void main() {
  if (vKind.x == ${STUFF.sky}) {
    float up = vHere.x / vSize.x;
    vec3 day = mix(vec3(0.93, 0.95, 0.90), vec3(0.90, 0.965, 1.0), up) * 1.25;
    vec3 night = mix(vec3(0.055, 0.085, 0.125), vec3(0.030, 0.055, 0.105), up);
    outColour = vec4(shown(mix(day, night, uNight)), 1.0);
    return;
  }
  vec3 baked = kept(vLight);
  float beam = max(0.0, -dot(vNormal, SUN)) * through(vAt, -SUN, 0.009);
  float gloss;
  vec3 own = surface(gloss);
  vec3 light = baked.x * uSky + baked.y * uSun + baked.z * uLamp + beam * uBeam;
  vec3 colour = own * light;
  if (gloss > 0.0) {
    // varnish: the windows again, stretched towards the reader
    vec3 ray = normalize(vAt - uEye);
    vec3 back = reflect(ray, vNormal);
    float facing = 1.0 - abs(dot(ray, vNormal));
    float fresnel = 0.035 + 0.6 * pow(facing, 5.0);
    colour += gloss * fresnel * through(vAt, back, 0.055) * uSky * 1.1;
  }
  outColour = vec4(shown(colour), 1.0);
}`;

// flat things on a wall: the names over the doors
export const NAMES_VERTEX = `#version 300 es
layout(location = 0) in vec3 aAt;
layout(location = 1) in vec2 aPart;
${EYE}
out vec2 vPart;
void main() {
  vPart = aPart;
  gl_Position = seen(aAt);
}`;

export const NAMES_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uNames;
uniform vec3 uInk;
${PAGE}
in vec2 vPart;
out vec4 outColour;
void main() {
  float ink = texture(uNames, vPart).a * 0.88 * (1.0 - page());
  outColour = vec4(uInk * ink, ink);
}`;

// a real clock: a drum on the wall, found by following the ray instead of by drawing its sides
export const CLOCK_FRAGMENT = `#version 300 es
${COMMON}
uniform vec4 uTime;
in vec2 vPart;
out vec4 outColour;
const float R = ${f(CLOCK.radius)};
const float DEEP = 0.05;
float hand(vec2 at, float turn, float from, float to, float w, float px) {
  vec2 way = vec2(sin(turn), cos(turn));
  float t = clamp(dot(at, way), from, to);
  return smoothstep(w + px, w - px, length(at - way * t));
}
void main() {
  vec3 middle = ${vec(CLOCK.at)};
  // vPart is a point on a plane just in front of the clock
  vec3 at = vec3(vPart, middle.z - DEEP);
  vec3 ray = normalize(at - uEye);
  vec2 here = vPart - middle.xy;
  float px = fwidth(here.x) * 0.9;
  float inside = smoothstep(R + px, R - px, length(here));
  // light by day comes from the left and above, by night from the lamp under it
  vec2 from = normalize(mix(vec2(-0.75, 0.66), vec2(-0.42, -0.9), uNight));
  float lit = mix(0.80, 0.62, uNight);
  vec3 tone = mix(vec3(1.0), vec3(1.0, 0.80, 0.50), uNight) * lit;

  // the shadow it throws, and the side of the drum
  vec2 onWall = here + ray.xy / ray.z * DEEP;
  float shadow = 0.42 * smoothstep(R + 0.075, R - 0.02, length(onWall + from * 0.05));
  vec2 slope = ray.xy / ray.z;
  float drum = 0.0;
  float edge = 0.0;
  for (int i = 0; i <= 6; i++) {
    vec2 step_ = here + slope * DEEP * float(i) / 6.0;
    float d = smoothstep(R + px, R - px, length(step_));
    if (d > drum) edge = dot(normalize(step_), from);
    drum = max(drum, d);
  }
  vec3 rim = linear(vec3(0.17, 0.21, 0.25)) * (0.8 + 0.7 * edge) * tone;

  vec3 white = linear(vec3(0.965, 0.965, 0.94));
  vec3 ink = linear(vec3(0.10, 0.135, 0.17));
  float r = length(here);
  float turn = atan(here.x, here.y);
  vec3 face = white;
  // how long somebody has been here, as a slice of the hour
  float gone = mod(uTime.x - uTime.w, 6.2831853);
  float back = mod(uTime.x - turn, 6.2831853);
  float slice = smoothstep(gone + px / max(r, 0.01), gone - px / max(r, 0.01), back) * smoothstep(R * 0.80 + px, R * 0.80 - px, r);
  face = mix(face, linear(uMark), slice);
  float minute = abs(fract(turn / 6.2831853 * 60.0 + 0.5) - 0.5) / 60.0 * 6.2831853 * r;
  float hour = abs(fract(turn / 6.2831853 * 12.0 + 0.5) - 0.5) / 12.0 * 6.2831853 * r;
  float ticks = smoothstep(0.0015 + px, 0.0015 - px, minute) * step(R * 0.86, r) * step(r, R * 0.91);
  ticks = max(ticks, smoothstep(0.0042 + px, 0.0042 - px, hour) * smoothstep(R * 0.755 - px, R * 0.755 + px, r) * step(r, R * 0.91));
  face = mix(face, ink, ticks * 0.9);
  vec2 thrown = from * -0.007;
  float under = max(hand(here - thrown, uTime.y, -0.03, R * 0.50, 0.0085, px * 2.0), hand(here - thrown, uTime.x, -0.04, R * 0.76, 0.006, px * 2.0));
  face *= 1.0 - 0.22 * under;
  face = mix(face, ink, hand(here, uTime.y, -0.03, R * 0.50, 0.0085, px));
  face = mix(face, ink, hand(here, uTime.x, -0.04, R * 0.76, 0.006, px));
  face = mix(face, linear(vec3(0.62, 0.17, 0.14)), hand(here, uTime.z, -0.05, R * 0.82, 0.0018, px));
  face = mix(face, ink, smoothstep(0.012 + px, 0.012 - px, r));
  // the frame, and the shadow the frame throws on the face
  float frame = smoothstep(R - 0.018 - px, R - 0.018 + px, r);
  face *= 1.0 - 0.3 * smoothstep(R - 0.055, R - 0.012, length(here - from * 0.012));
  vec3 metal = linear(vec3(0.15, 0.19, 0.23)) * (0.9 + 0.8 * dot(normalize(here + 1e-5), from));
  face = mix(face * tone, metal * tone, frame);

  vec3 colour = mix(rim, face, inside);
  float solid = max(drum, inside);
  float alpha = mix(shadow * (1.0 - page()), 1.0, solid);
  outColour = vec4(shown(colour) * solid, alpha);
}`;

// lamp shades and door knobs: round things
export const ROUND_VERTEX = `#version 300 es
layout(location = 0) in vec3 aAt;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in float aGlow;
${EYE}
out vec3 vNormal;
out vec3 vAt;
out float vGlow;
void main() {
  vNormal = aNormal;
  vAt = aAt;
  vGlow = aGlow;
  gl_Position = seen(aAt);
}`;

export const ROUND_FRAGMENT = `#version 300 es
${COMMON}
in vec3 vNormal;
in vec3 vAt;
in float vGlow;
out vec4 outColour;
void main() {
  vec3 n = normalize(vNormal);
  if (dot(n, vAt - uEye) > 0.0) n = -n;
  float left = 0.5 - 0.5 * n.x;
  // cloth. vGlow is 0 at its lower edge and 1 at the upper one
  vec3 own = linear(vec3(0.93, 0.91, 0.84));
  vec3 day = own * (0.34 + 0.95 * left + 0.12 * n.y);
  vec3 night = linear(vec3(1.0, 0.80, 0.45)) * (0.8 + 0.5 * vGlow);
  outColour = vec4(shown(mix(day, night, uNight)), 1.0);
}`;
