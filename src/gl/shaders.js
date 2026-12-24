// GLSL shared by the block swarm, the backdrop, the floor and the shadow pass.
// One idea runs through all of it: every shape on the page is the same set of
// blocks, read from two "formation" textures (A and B) and mixed on the GPU.

export const KIND = {
  STATIC: 0,
  BIRD: 1,
  FLOCK: 2,
  CHAIN: 3,
  ORB: 4,
  WALL: 5,
  TUNNEL: 6,
  DIGITS: 7,
  ICON: 8,
};

/** Backdrop, palettes and the wipe between two colour worlds. */
export const WORLD_GLSL = /* glsl */ `
#define W_BG0 0
#define W_BG1 1
#define W_SKY 2
#define W_GROUND 3
#define W_KEY 4
#define W_PAL 5
#define W_MISC 9
uniform vec3 uWA[10];
uniform vec3 uWB[10];
uniform float uWipe;      // 0 = world A, 1 = world B
uniform int uWipeType;    // 0 fade, 1 circle, 2 straight edge, 3 blocks, 4 split, 5 shrink to a dot
uniform float uWipeA;     // angle of the straight edge
uniform vec2 uWipeC;      // centre of the circle, 0..1
uniform float uAspect;
uniform vec2 uRes;

float hash12(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }

float wipeMask(vec2 uv){
  if (uWipe <= 0.) return 0.;
  if (uWipe >= 1.) return 1.;
  if (uWipeType == 0) return uWipe;
  if (uWipeType == 1) {
    float r = length((uv - uWipeC) * vec2(uAspect, 1.));
    float R = uWipe * uWipe * (length(vec2(uAspect, 1.)) + .1);
    float soft = .012 + .1 * uWipe;
    return 1. - smoothstep(R - soft, R, r);
  }
  if (uWipeType == 2) {
    float y = dot((uv - .5) * vec2(uAspect, 1.), vec2(-sin(uWipeA), cos(uWipeA)));
    float e = mix(-1.05, 1.05, uWipe) * max(1., uAspect * .62);
    return 1. - smoothstep(e - .02, e + .02, y);
  }
  if (uWipeType == 4) {
    float d = abs(uv.x - uWipeC.x), e = uWipe * uWipe * 1.1;
    return 1. - smoothstep(e - .003 - .03 * uWipe, e, d);
  }
  if (uWipeType == 5) {
    float r = length((uv - uWipeC) * vec2(uAspect, 1.));
    float R = (1. - uWipe) * (1. - uWipe) * length(vec2(uAspect, 1.)) * .9;
    return smoothstep(R - .03 * (1. - uWipe), R + .003, r);
  }
  vec2 g = floor(vec2(uv.x * uAspect, uv.y) * 13.);
  float d = hash12(g) * .55 + .45 * (g.x / (13. * uAspect));
  return smoothstep(d - .001, d + .001, uWipe * 1.02);
}

vec3 bgOf(vec3 c0, vec3 c1, vec2 uv){
  vec2 p = (uv - vec2(.54, .56)) * vec2(min(uAspect, 1.9) * .62, .92);
  float v = smoothstep(.05, .86, length(p));
  return mix(c0, c1, v);
}
vec3 backdrop(vec2 uv, float m){
  return mix(bgOf(uWA[W_BG0], uWA[W_BG1], uv), bgOf(uWB[W_BG0], uWB[W_BG1], uv), m);
}
`;

export const SHADOW_GLSL = /* glsl */ `
uniform highp sampler2DShadow uShadow;
uniform mat4 uLightVP;
uniform float uShadowSoft;
uniform float uShadowOn;
float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
float shadowAt(vec3 wp, vec3 n, vec3 l){
  if (uShadowOn < .01) return 1.;
  vec4 c = uLightVP * vec4(wp + n * .035, 1.);
  vec3 s = c.xyz / c.w * .5 + .5;
  if (s.x < .002 || s.x > .998 || s.y < .002 || s.y > .998 || s.z > .999) return 1.;
  float bias = .0009 + .0016 * (1. - clamp(dot(n, l), 0., 1.));
  float a = ign(gl_FragCoord.xy) * 6.2831853;
  float sum = 0.;
  for (int i = 0; i < SHADOW_TAPS; i++) {
    float r = sqrt((float(i) + .5) / float(SHADOW_TAPS)) * uShadowSoft;
    float t = a + float(i) * 2.399963;
    sum += textureLod(uShadow, vec3(s.xy + vec2(cos(t), sin(t)) * r, s.z - bias), 0.);
  }
  float edge = smoothstep(0., .06, min(min(s.x, 1. - s.x), min(s.y, 1. - s.y)));
  return mix(1., sum / float(SHADOW_TAPS), edge * uShadowOn);
}
`;

/*
 * Blocks are solved off-screen, one pixel per block, in small programs (small
 * programs compile fast): ANIMATE plays the motion of one formation, FLY mixes
 * two animated formations. Drawing then only reads the result.
 * A block's place, turn and size lie in one texture, one above the other. With
 * three outputs instead, Direct3D would compile every program a second time at
 * its first draw.
 */
export const SOLVE_COMMON = /* glsl */ `
#define PI 3.14159265359
float hash11(float p){ p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
vec3 hash31(float p){ vec3 q = fract(vec3(p) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
vec4 qmul(vec4 a, vec4 b){ return vec4(a.w * b.xyz + b.w * a.xyz + cross(a.xyz, b.xyz), a.w * b.w - dot(a.xyz, b.xyz)); }
vec3 qrot(vec4 q, vec3 v){ return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
vec4 qaxis(vec3 ax, float a){ return vec4(ax * sin(a * .5), cos(a * .5)); }
vec4 qmixn(vec4 a, vec4 b, float t){ if (dot(a, b) < 0.) b = -b; return normalize(mix(a, b, t)); }
vec3 wob(vec3 p){
  return vec3(sin(p.y * 1.7 + p.z * 1.3) + cos(p.z * 2.1 - p.y),
              sin(p.z * 1.5 + p.x * 1.9) + cos(p.x * 2.3 - p.z),
              sin(p.x * 1.6 + p.y * 1.2) + cos(p.y * 2.2 - p.x)) * .5;
}
out vec4 o;
#define CELL ivec2(int(gl_FragCoord.x), int(gl_FragCoord.y) % ROWS)
void write(vec4 place, vec4 turn, vec4 size){ int part = int(gl_FragCoord.y) / ROWS; o = part == 0 ? place : part == 1 ? turn : size; }
`;

export const ANIMATE_GLSL = /* glsl */ `
#define SHZ .42
#define SHY .34
uniform highp sampler2D tF;
uniform mat4 uM;
uniform vec4 uQ;
uniform float uS;
uniform vec4 uP;
uniform float uTime;

#if KIND == KIND_ORB
float noise3(vec3 p){
  return (sin(p.x * 1.3 + p.y * 2.1) + sin(p.y * 1.7 - p.z * 1.9 + 1.3) + sin(p.z * 2.3 + p.x * 1.1 + 4.1)) / 3.;
}
#endif
#if KIND == KIND_FLOCK
vec3 flockPath(float x, float t){
  return vec3(x,
    (sin(x * .23 + t * .34) * 2.1 + sin(x * .11 - t * .21) * 1.5) * (1. - uP.w),
    cos(x * .19 + t * .27) * 3.2 + sin(x * .07) * 1.4);
}
#endif

void main(){
  ivec2 c = CELL;
  ivec2 b = ivec2(c.x * 3, c.y);
  float id = float(c.y * TEX_W + c.x), rnd = hash11(id + 1.7);
  vec4 a0 = texelFetch(tF, b, 0), q = texelFetch(tF, b + ivec2(1, 0), 0), a2 = texelFetch(tF, b + ivec2(2, 0), 0);
  vec3 p = a0.xyz, s = a2.xyz;
  float tone = a0.w, bone = a2.w;

#if KIND == KIND_BIRD
  if (bone > .5) {
    // the wing is stored flat and bent along a circular arc: root angle + curvature
    float sd = p.z < 0. ? -1. : 1.;
    float d = max(abs(p.z) - SHZ, 0.);
    float k = abs(uP.y) < 1e-3 ? 1e-3 : uP.y;
    float th = uP.x + k * d, off = p.y - SHY;
    p.z = sd * (SHZ + (sin(th) - sin(uP.x)) / k - sin(th) * off);
    p.y = SHY + (cos(uP.x) - cos(th)) / k + cos(th) * off;
    q = qmul(qaxis(vec3(1., 0., 0.), -sd * th), q);
  } else if (bone < -.5) {            // debris torn off the trailing edge
    float life = fract(rnd + uTime * (.05 + .07 * hash11(id + 3.)));
    p += vec3(-7.5, .6 * sin(id), 0.) * life * life + wob(p * .4 + uTime * .22 + id) * .55 * life;
    s *= smoothstep(0., .12, life) * (1. - smoothstep(.55, 1., life)) * uP.z;
    q = qmul(qaxis(normalize(hash31(id) - .5), uTime * 1.4 + id), q);
  }
#elif KIND == KIND_FLOCK
  float L = 30.;
  float x = mod(p.x + uTime * uP.x * (.85 + .3 * rnd) + uP.y + L, 2. * L) - L;
  vec3 ce = flockPath(x, uTime), c2 = flockPath(x + .25, uTime);
  vec3 tg = normalize(c2 - ce);
  vec3 sd = normalize(cross(tg, vec3(0., 1., 0.))), up = cross(sd, tg);
  float R = (1.75 + .8 * sin(x * .33 + uTime * .5) + .5 * sin(x * .8 - uTime * .37)) * uP.z;
  float a = p.z + x * .16 + uTime * .12;
  vec3 o = (sd * cos(a) * 1.7 + up * sin(a) * .85) * p.y * R;
  float seed = p.y;
  p = ce + o + wob(vec3(x * .5, seed * 3., a) + uTime * .3) * .35;
  q = qmul(qmul(qmul(qaxis(vec3(0., 1., 0.), atan(-tg.z, tg.x)), qaxis(vec3(0., 0., 1.), asin(clamp(tg.y, -1., 1.)))),
           qaxis(vec3(1., 0., 0.), sin(uTime * (5. + 3. * rnd) + id) * .75 + a * .2)), q);
  s *= smoothstep(L, L - 4., abs(x));
#elif KIND == KIND_CHAIN
  // bone = link index; every second link lies in the other plane
  float side = mod(abs(bone), 2.) < .5 ? 1. : -1.;
  vec4 r = qaxis(vec3(1., 0., 0.), sin(uTime * .35 + bone * .9) * .16 * uP.x * side);
  p = qrot(r, p);
  q = qmul(r, q);
#elif KIND == KIND_ORB
  vec3 n = normalize(p);
  float f = noise3(n * 2.7 + uTime * .33) * .5 + noise3(n * 6.3 - uTime * .42) * .34;
  float g = smoothstep(-.1, .7, f);
  p += n * f * uP.x;
  s *= vec3(1., 1., 1. + 5. * g) * mix(.72, 1.12, g);
  if (g > .68) tone = 1.;
#elif KIND == KIND_WALL
  // uP: flip progress, flip pattern, picture size, fold (1 = lies on the floor)
  vec2 uv = p.xy / uP.z + .5;
  float w;
  if (uP.y < .5) w = uv.x;
  else if (uP.y < 1.5) w = length(uv - .5) * 1.4;
  else if (uP.y < 2.5) w = (uv.x + 1. - uv.y) * .5;
  else if (uP.y < 3.5) w = 1. - abs(uv.y - .5) * 2.;
  else w = fract(sin(dot(floor(uv * 9.), vec2(12.98, 78.23))) * 43758.5) * .8 + uv.y * .2;
  if (bone > -.5) {
    float f = clamp(uP.x * 1.75 - w * .75, 0., 1.);
    f = f * f * (3. - 2. * f);
    float k = sin(f * PI);
    p.z += k * (.5 + .7 * rnd);
    s.xy *= 1. - .16 * k; s.z = mix(s.x, s.z, k);
    q = qmul(qaxis(vec3(0., 1., 0.), f * PI), q);
  } else p += wob(p * .4 + uTime * .2 + id) * .3;
  if (uP.w > 0.) {
    float th = -PI * .5 * clamp(uP.w * 1.6 - (1. - uv.y) * .6, 0., 1.);
    vec4 r = qaxis(vec3(1., 0., 0.), th);
    vec3 hinge = vec3(0., -uP.z * .5, 0.);
    p = hinge + qrot(r, p - hinge);
    q = qmul(r, q);
  }
#elif KIND == KIND_TUNNEL
  float a = uTime * .05 + p.z * .012 * uP.x;
  p.xy = mat2(cos(a), sin(a), -sin(a), cos(a)) * p.xy;
  q = qmul(qaxis(vec3(0., 0., 1.), a), q);
#elif KIND == KIND_DIGITS
  if (bone < -.5) p += wob(p * .5 + uTime * .2 + id) * .28;
  else {
    float w = sin(p.x * .9 + p.y * .5 - uTime * 1.15);
    p.z += (p.z > 0. ? 1. : -.15) * smoothstep(.55, 1., w) * .34 * uP.x;
  }
#else
  if (bone < -.5) p += wob(p * .5 + uTime * .2 + id) * .22;
#endif

  write(vec4((uM * vec4(p, 1.)).xyz, tone), qmul(uQ, q), vec4(s * uS, bone));
}
`;

export const FLY_GLSL = /* glsl */ `
uniform highp sampler2D tA, tB;
uniform float uMix;
uniform vec4 uFly;        // stagger, randomness, swirl (rad), noise
uniform vec4 uFly2;       // tumble (rad), shrink, arc height, pull to centre
uniform vec3 uDir;        // direction of the wave that starts the flight
uniform vec3 uAxis;       // swirl axis
uniform vec3 uCA, uCB;    // centres of A and B
uniform float uTime;
uniform float uBreath;
uniform vec3 uRo, uRd;    // pointer ray
uniform vec2 uPush;       // strength, radius
uniform vec4 uFree;       // the free block: xyz, weight
uniform vec4 uFreeQ;
uniform vec3 uFreeS;
uniform float uIntro;     // 0..1 first assembly
uniform vec3 uIntroC;     // the point everything comes out of
void main(){
  ivec2 c = CELL, up = ivec2(0, ROWS);
  int id = c.y * TEX_W + c.x;
  float fid = float(id), rnd = hash11(fid + 1.7);
  vec4 pa = texelFetch(tA, c, 0), qa = texelFetch(tA, c + up, 0), sa = texelFetch(tA, c + up * 2, 0);
  vec4 pb = texelFetch(tB, c, 0), qb = texelFetch(tB, c + up, 0), sb = texelFetch(tB, c + up * 2, 0);
  float d = clamp(mix(dot(pa.xyz - uCA, uDir) + .5, rnd, uFly.y), 0., 1.);
  float t = clamp(uMix * (1. + uFly.x) - d * uFly.x, 0., 1.);
  float e = t * t * t * (t * (6. * t - 15.) + 10.);
  float h = sin(PI * e);
  vec3 ce = mix(uCA, uCB, e);
  vec3 r = (mix(pa.xyz, pb.xyz, e) - ce) * (1. - uFly2.w * h);
  r = qrot(qaxis(uAxis, uFly.z * h * (.55 + .9 * rnd)), r);
  vec3 p = ce + r + wob(r * .32 + rnd * 5.) * uFly.w * h;
  p.y += uFly2.z * h * (.4 + rnd);
  vec4 q = qmul(qaxis(normalize(hash31(fid + 9.) - .5), uFly2.x * h * (.4 + rnd)), qmixn(qa, qb, e));
  vec3 s = mix(sa.xyz, sb.xyz, e) * (1. - uFly2.y * h);
  float ta = floor(pa.w + .5), tb = floor(pb.w + .5);

  // first assembly: out of a single point
  float it = clamp(uIntro * 1.9 - (rnd * .5 + .4 * clamp(length(p - uIntroC) / 7., 0., 1.)), 0., 1.);
  float iq = 1. - pow(1. - it, 4.);
  p = mix(uIntroC + (p - uIntroC) * .02 + normalize(hash31(fid + 4.) - .5) * (.18 + 1.6 * sin(it * PI)), p, iq);
  q = qmul(qaxis(normalize(hash31(fid) - .5), (1. - iq) * 7.), q);
  s *= smoothstep(0., .35, it);

  if (id == 0) {
    p = mix(p, uFree.xyz, uFree.w); q = qmixn(q, uFreeQ, uFree.w); s = uFreeS * uFree.w;
    ta = 3.; tb = 3.;
  }
  p += wob(p * .35 + uTime * .24) * uBreath;
  vec3 v = p - uRo; v -= uRd * dot(v, uRd);
  float f = exp(-dot(v, v) / (uPush.y * uPush.y)) * uPush.x;
  p += normalize(v + 1e-4) * f * uPush.y * .62 - uRd * f * .25;
  q = qmul(qaxis(normalize(hash31(fid + 2.) - .5), f * 1.9 * (rnd + .3)), q);
  write(vec4(p, ta + 4. * tb), q, vec4(s, e));
}
`;

/** Reads solved blocks back while drawing them. */
export const DRAW_GLSL = /* glsl */ `
in vec3 corner;
uniform highp sampler2D tSwarm;
uniform float uBevel;
vec3 qrot(vec4 q, vec3 v){ return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
ivec2 cell(){ return ivec2(gl_InstanceID % TEX_W, gl_InstanceID / TEX_W); }
/** part: 0 place, 1 turn, 2 size */
vec4 swarm(ivec2 c, int part){ return texelFetch(tSwarm, c + ivec2(0, ROWS * part), 0); }
vec3 cornerPos(vec3 size){
  vec3 h = max(size, 0.) * .5;
  float b = min(uBevel, min(h.x, min(h.y, h.z)) * .62);
  return corner * (h - b * (1. - abs(normal)));
}
`;
