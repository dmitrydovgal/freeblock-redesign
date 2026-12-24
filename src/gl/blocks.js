import * as THREE from 'three';
import { WORLD_GLSL, SHADOW_GLSL, SOLVE_COMMON, ANIMATE_GLSL, FLY_GLSL, DRAW_GLSL, KIND } from './shaders.js';

/**
 * A box with softened edges in 44 triangles. Vertices carry only their corner
 * sign and face normal; the shader sizes the bevel, so it stays the same width
 * whatever the block's proportions.
 */
function bevelBox() {
  const corner = [], normal = [], index = [];
  const ids = new Map();
  const key = (a, s, p) => `${a}${s}|${p}`;
  const probe = (i) => {
    const c = corner.slice(i * 3, i * 3 + 3), n = normal.slice(i * 3, i * 3 + 3);
    return new THREE.Vector3(...c.map((v, k) => v * (0.5 - 0.1 * (1 - Math.abs(n[k])))));
  };
  const tri = (a, b, c) => {
    const A = probe(a), B = probe(b), C = probe(c);
    const g = B.clone().sub(A).cross(C.clone().sub(A));
    const mid = A.add(B).add(C);
    index.push(...(g.dot(mid) > 0 ? [a, b, c] : [a, c, b]));
  };
  const quad = (a, b, c, d) => { tri(a, b, c); tri(a, c, d); };

  for (let a = 0; a < 3; a++) for (const s of [1, -1]) {
    const b = (a + 1) % 3, c = (a + 2) % 3, v = [];
    for (const [u, w] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const p = [0, 0, 0]; p[a] = s; p[b] = u; p[c] = w;
      const n = [0, 0, 0]; n[a] = s;
      ids.set(key(a, s, p), corner.length / 3);
      v.push(corner.length / 3);
      corner.push(...p); normal.push(...n);
    }
    quad(...v);
  }
  for (let c = 0; c < 3; c++) {
    const a = (c + 1) % 3, b = (c + 2) % 3;
    for (const sa of [1, -1]) for (const sb of [1, -1]) {
      const at = (t) => { const p = [0, 0, 0]; p[a] = sa; p[b] = sb; p[c] = t; return p; };
      quad(ids.get(key(a, sa, at(-1))), ids.get(key(a, sa, at(1))), ids.get(key(b, sb, at(1))), ids.get(key(b, sb, at(-1))));
    }
  }
  for (const x of [1, -1]) for (const y of [1, -1]) for (const z of [1, -1]) {
    const p = [x, y, z];
    tri(ids.get(key(0, x, p)), ids.get(key(1, y, p)), ids.get(key(2, z, p)));
  }
  return { corner, normal, index };
}

const kinds = Object.entries(KIND).map(([k, v]) => `#define KIND_${k} ${v}`).join('\n');

export class Blocks {
  /** @param {number} count @param {number} texW blocks per texture row */
  constructor(count, texW, { shadowTaps = 10 } = {}) {
    this.count = count;
    this.texW = texW;

    const g = new THREE.InstancedBufferGeometry();
    const box = bevelBox();
    g.setAttribute('corner', new THREE.Float32BufferAttribute(box.corner, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(box.normal, 3));
    // three.js needs a position attribute for bookkeeping; the shader ignores it
    g.setAttribute('position', new THREE.Float32BufferAttribute(box.corner, 3));
    g.setIndex(box.index);
    g.instanceCount = count;
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
    this.geometry = g;

    const V3 = () => new THREE.Vector3();
    const V4 = (...a) => new THREE.Vector4(...a);
    const side = () => ({ formation: null, m: new THREE.Matrix4(), q: V4(0, 0, 0, 1), s: 1, p: V4(), c: V3() });
    /** What the swarm is flying from (a) and to (b): formation, transform and motion parameters. */
    this.a = side();
    this.b = side();
    const time = { value: 0 };
    this.uniforms = {
      uMix: { value: 0 },
      uFly: { value: V4(0.6, 0.5, 0, 0.6) },
      uFly2: { value: V4(3, 0.2, 0, 0) },
      uDir: { value: V3() }, uAxis: { value: new THREE.Vector3(0, 1, 0) },
      uCA: { value: this.a.c }, uCB: { value: this.b.c },
      uTime: time,
      uBreath: { value: 0.012 },
      uRo: { value: V3() }, uRd: { value: new THREE.Vector3(0, 0, -1) }, uPush: { value: new THREE.Vector2(0, 1.4) },
      uFree: { value: V4(0, 0, 0, 0) }, uFreeQ: { value: V4(0, 0, 0, 1) }, uFreeS: { value: new THREE.Vector3(0.3, 0.3, 0.3) },
      uIntro: { value: 1 }, uIntroC: { value: V3() },
    };
    this.animU = {
      tF: { value: null }, uM: { value: null }, uQ: { value: null }, uS: { value: 1 }, uP: { value: null }, uTime: time,
    };
    this.uBevel = { value: 0.016 };
    this.shared = {};
    this.shadowTaps = shadowTaps;
  }

  /** @param {object} shared uniforms owned by the stage (worlds, light, shadow, images) */
  build(shared) {
    this.shared = shared;
    const H = Math.ceil(this.count / this.texW), grid = { TEX_W: this.texW, ROWS: H };
    const defines = { ...grid, SHADOW_TAPS: this.shadowTaps };

    const target = () => new THREE.WebGLRenderTarget(this.texW, H * 3, {
      type: THREE.FloatType, format: THREE.RGBAFormat, depthBuffer: false, generateMipmaps: false,
      minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
    });
    this.rtA = target(); this.rtB = target(); this.solved = target();
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const pass = (fragment, uniforms, extra = {}) => new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, defines: { ...grid, ...extra }, uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
      vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `precision highp float; precision highp int; precision highp sampler2D;\n${kinds}\n${SOLVE_COMMON}\n${fragment}`,
    });
    this.animate = Object.values(KIND).map((k) => pass(ANIMATE_GLSL, this.animU, { KIND: k }));
    this.fly = pass(FLY_GLSL, { ...this.uniforms, tA: { value: this.rtA.texture }, tB: { value: this.rtB.texture } });
    this.solver = new THREE.Mesh(tri, this.fly);
    this.solver.frustumCulled = false;
    this.solveScene = new THREE.Scene();
    this.solveScene.add(this.solver);
    this.solveCam = new THREE.Camera();
    const read = { tSwarm: { value: this.solved.texture }, uBevel: this.uBevel };
    /** Picture wall: its formation texture, image size, and which side of the flight it is on (0 off, 1 = A, 2 = B). */
    this.wall = { tW: { value: null }, uWall: { value: new THREE.Vector2(6, 0) } };

    this.material = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      defines,
      uniforms: { ...read, ...this.wall, ...shared },
      vertexShader: `${DRAW_GLSL}
        uniform highp sampler2D tW; uniform vec2 uWall;
        uniform vec3 uClear;    // blocks vanish below this height of the screen: edge, softness, strength
        uniform vec3 uWA[10], uWB[10];
        out vec3 vN; out vec3 vP; out vec3 vA0; out vec3 vA1; out vec3 vI;
        vec3 colorOf(int tone, bool b){ return b ? uWB[5 + tone] : uWA[5 + tone]; }
        void main(){
          ivec2 c = cell();
          vec4 P = swarm(c, 0), Q = swarm(c, 1), S = swarm(c, 2);
          if (uClear.z > 0.) {
            vec4 h = projectionMatrix * viewMatrix * vec4(P.xyz, 1.);
            S.xyz *= mix(1., smoothstep(uClear.x - uClear.y, uClear.x, h.y / h.w * .5 + .5), uClear.z);
          }
          vec3 wp = P.xyz + qrot(Q, cornerPos(S.xyz));
          vN = qrot(Q, normal);
          vP = wp;
          // the block's own colour in both worlds, half-way through a flight it changes tone
          int ta = int(mod(P.w + .5, 4.)), tb = int((P.w + .5) / 4.);
          float k = smoothstep(.35, .65, S.w);
          vA0 = mix(colorOf(ta, false), colorOf(tb, false), k);
          vA1 = mix(colorOf(ta, true), colorOf(tb, true), k);
          vI = vec3(0.);
          // picture wall: every block shows its own piece of the image
          float isW = uWall.y > 1.5 ? S.w : (uWall.y > .5 ? 1. - S.w : 0.);
          if (isW > .001 && abs(normal.z) > .5) {
            ivec2 b = ivec2(c.x * 3, c.y);
            vec4 w0 = texelFetch(tW, b, 0), w2 = texelFetch(tW, b + ivec2(2, 0), 0);
            if (w2.w > -.5) {
              vec2 lo = corner.xy * w2.xy * .5;
              if (normal.z < 0.) lo.x = -lo.x;
              vI = vec3((w0.xy + lo) / uWall.x + .5, (normal.z > 0. ? 1. : 2.) + isW * .9);
            }
          }
          gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.);
        }`,
      fragmentShader: `precision highp float;
        ${WORLD_GLSL}
        ${SHADOW_GLSL}
        uniform vec3 uL;
        uniform vec2 uSpin;     // cos, sin of the turn of the whole light rig
        uniform sampler2D uImg0, uImg1;
        uniform float uImgOn;
        uniform vec2 uFog;      // start, length
        in vec3 vN; in vec3 vP; in vec3 vA0; in vec3 vA1; in vec3 vI;
        out vec4 outColor;
        void main(){
          vec2 uv = gl_FragCoord.xy / uRes;
          float m = wipeMask(uv);
          vec3 N = normalize(vN), V = normalize(cameraPosition - vP);
          float dist = length(cameraPosition - vP);
          vec3 alb = mix(vA0, vA1, m);
          vec3 sky = mix(uWA[W_SKY], uWB[W_SKY], m), gnd = mix(uWA[W_GROUND], uWB[W_GROUND], m);
          vec3 key = mix(uWA[W_KEY], uWB[W_KEY], m), misc = mix(uWA[W_MISC], uWB[W_MISC], m);

          float ndl = dot(N, uL);
          float sh = ndl > -.02 ? shadowAt(vP, N, uL) : 0.;
          float dif = clamp(ndl, 0., 1.) * sh;
          float nx = N.x * uSpin.x - N.z * uSpin.y;
          vec3 amb = mix(gnd, sky, clamp(N.y * .5 + .5 + nx * .08, 0., 1.));
          vec3 col = alb * (amb + key * dif);

          // satin highlight + a soft box reflected at grazing angles
          vec3 H = normalize(uL + V);
          float ndv = clamp(dot(N, V), 0., 1.);
          float sp = pow(clamp(dot(N, H), 0., 1.), 90.) * 1.4 + pow(clamp(dot(N, H), 0., 1.), 14.) * .16;
          vec3 R = reflect(-V, N);
          R.xz = vec2(R.x * uSpin.x - R.z * uSpin.y, R.x * uSpin.y + R.z * uSpin.x);
          float box = smoothstep(.25, .85, dot(R, normalize(vec3(-.35, .8, .5)))) + .35 * smoothstep(.5, .95, dot(R, normalize(vec3(.9, .1, .35))));
          float F = .035 + .55 * pow(1. - ndv, 5.);
          col += key * sp * sh * misc.x + (sky * .7 + key * .5) * box * F * misc.y;

          if (vI.z > .5 && uImgOn > .5) {
            bool back = vI.z > 1.99;
            float w = clamp(back ? (vI.z - 2.) / .9 : (vI.z - 1.) / .9, 0., 1.);
            vec3 im = back ? texture(uImg1, vI.xy).rgb : texture(uImg0, vI.xy).rgb;
            float facing = clamp(dot(N, V), 0., 1.);
            vec3 lit = im * (.34 + .7 * smoothstep(.1, .85, facing)) + key * sp * .25 + box * F * .3;
            col = mix(col, lit, w);
          }
          vec3 bg = backdrop(uv, m);
          float fog = clamp((dist - uFog.x) / uFog.y, 0., 1.);
          col = mix(col, bg, fog * fog * (3. - 2. * fog));
          outColor = vec4(col, 1.);
        }`,
    });
    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;

    this.depthMaterial = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      defines,
      uniforms: { ...read, uLightVP: shared.uLightVP },
      vertexShader: `${DRAW_GLSL}
        uniform mat4 uLightVP;
        void main(){ ivec2 c = cell(); gl_Position = uLightVP * vec4(swarm(c, 0).xyz + qrot(swarm(c, 1), cornerPos(swarm(c, 2).xyz)), 1.); }`,
      fragmentShader: `precision highp float; out vec4 c; void main(){ c = vec4(1.); }`,
      side: THREE.DoubleSide,
    });
    this.depthMesh = new THREE.Mesh(this.geometry, this.depthMaterial);
    this.depthMesh.frustumCulled = false;
    this.depthScene = new THREE.Scene();
    this.depthScene.add(this.depthMesh);
    this.depthScene.matrixWorldAutoUpdate = false;
    return this;
  }

  /** @param {'a'|'b'} side @param {Formation} f */
  set(side, f) { this[side].formation = f; this[side].p.set(...f.params); return this[side]; }

  /** Draws every motion program once: the driver finishes compiling only at the first draw. */
  async prime(renderer, formation) {
    const au = this.animU;
    au.tF.value = formation.texture; au.uM.value = this.a.m; au.uQ.value = this.a.q; au.uP.value = this.a.p;
    for (const m of this.animate) {
      this.solver.material = m;
      m.uniformsNeedUpdate = true;
      renderer.setRenderTarget(this.rtA);
      renderer.render(this.solveScene, this.solveCam);
      renderer.setRenderTarget(null);
      await new Promise((r) => setTimeout(r));
    }
  }

  solve(renderer) {
    const mix = this.uniforms.uMix.value, au = this.animU;
    for (const [side, rt, skip] of [[this.a, this.rtA, mix >= 1], [this.b, this.rtB, mix <= 0]]) {
      const f = side.formation;
      if (!f || skip) continue;
      au.tF.value = f.texture; au.uM.value = side.m; au.uQ.value = side.q; au.uS.value = side.s; au.uP.value = side.p;
      side.c.setFromMatrixPosition(side.m);
      this.solver.material = this.animate[f.kind];
      this.solver.material.uniformsNeedUpdate = true;
      renderer.setRenderTarget(rt);
      renderer.render(this.solveScene, this.solveCam);
    }
    // the picture wall reads its own layout while drawing
    const wa = this.a.formation?.kind === KIND.WALL, wb = this.b.formation?.kind === KIND.WALL;
    const w = wb && mix > 0 ? this.b : wa ? this.a : null;
    this.wall.uWall.value.set(w ? w.p.z : 6, !w || (w === this.a && mix >= 1) ? 0 : w === this.b ? 2 : 1);
    if (w) this.wall.tW.value = w.formation.texture;
    this.solver.material = this.fly;
    renderer.setRenderTarget(this.solved);
    renderer.render(this.solveScene, this.solveCam);
  }
}

/** Collects blocks for one shape and packs them into a float texture. */
export class Formation {
  constructor(kind = KIND.STATIC, params = [0, 0, 0, 0]) {
    this.kind = kind;
    this.params = params;
    this.items = [];
    this.position = new THREE.Vector3();
    this.quaternion = new THREE.Quaternion();
    this.scale = 1;
  }

  /** p [x,y,z], q [x,y,z,w], s [x,y,z] */
  add(p, q, s, tone = 0, bone = 0) {
    this.items.push([p[0], p[1], p[2], tone, q[0], q[1], q[2], q[3], s[0], s[1], s[2], bone]);
    return this;
  }

  /**
   * @param {number} count blocks available
   * @param {(item:number[], i:number)=>number} [order] sort key: neighbours in the key travel together
   */
  pack(count, texW, rand, order) {
    // `fixed` leading blocks keep their slots, so they stay put between shapes that share them
    const fixed = this.items.slice(0, this.fixed || 0);
    let it = this.items.slice(fixed.length);
    const room = count - 1 - fixed.length;
    if (it.length > room) {
      // too many: drop evenly
      const step = it.length / room, out = [];
      for (let i = 0; i < room; i++) out.push(it[Math.floor(i * step)]);
      it = out;
    }
    if (order) it = it.map((v, i) => [order(v, i), v]).sort((a, b) => a[0] - b[0]).map((v) => v[1]);
    const real = it.length, rest = room - real, first = 1 + fixed.length;
    const h = Math.ceil(count / texW);
    const data = new Float32Array(texW * 3 * h * 4);
    let r = 0, spare = 0;
    for (let i = 1; i < count; i++) {
      // spread the spare (hidden) blocks evenly between the visible ones
      const wantSpare = Math.floor(((i - first) / room) * rest + 0.5);
      let v;
      if (i < first) v = fixed[i - 1];
      else if (spare < wantSpare || r >= real) {
        spare++;
        const src = real ? it[Math.floor(rand() * real)] : [0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0];
        v = src.slice(); v[8] = v[9] = v[10] = 0; if (v[11] < 0) v[11] = 0;
      } else v = it[r++];
      const o = (Math.floor(i / texW) * texW * 3 + (i % texW) * 3) * 4;
      for (let k = 0; k < 12; k++) data[o + k] = v[k];
    }
    // instance 0 is the free block; the journey drives it directly
    data[7] = 1;
    const t = new THREE.DataTexture(data, texW * 3, h, THREE.RGBAFormat, THREE.FloatType);
    t.minFilter = t.magFilter = THREE.NearestFilter;
    t.generateMipmaps = false;
    t.needsUpdate = true;
    this.texture = t;
    this.used = real + fixed.length;
    this.items = null;
    return this;
  }
}
