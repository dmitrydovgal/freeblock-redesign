import * as THREE from 'three';
import { N8AOPass } from 'n8ao';
import { WORLD_GLSL, SHADOW_GLSL } from './shaders.js';

const c = (hex) => { const k = new THREE.Color(hex); return new THREE.Vector3(k.r, k.g, k.b); };
const v = (r, g, b) => new THREE.Vector3(r, g, b);

/*
 * Colour worlds. Only brand blue, white and ink are used; each world decides
 * which of them is the air, which is the light and which is the material.
 * pal: [main, accent, secondary, free block]
 */
export const WORLDS = {
  blue: {
    bg: ['#0a3aff', '#0024dc'], sky: v(0.5, 0.6, 1.0), ground: v(0.02, 0.1, 0.8), key: v(0.78, 0.66, 0.3),
    pal: ['#ffffff', '#0b1230', '#b4c4ff', '#0b1230'], misc: v(0.5, 1.0, 0), ao: '#0016b4', shadow: '#0014a8', shadowK: 0.5,
  },
  white: {
    bg: ['#f7f9ff', '#dfe6ff'], sky: v(0.46, 0.5, 0.64), ground: v(0.15, 0.17, 0.32), key: v(0.8, 0.78, 0.78),
    pal: ['#0a3aff', '#0b1230', '#86a0ff', '#0b1230'], misc: v(0.55, 1.5, 0), ao: '#0a1a78', shadow: '#3f5fe0', shadowK: 0.3,
  },
  ice: {
    bg: ['#dbe4ff', '#b7c8ff'], sky: v(0.6, 0.68, 0.94), ground: v(0.2, 0.28, 0.72), key: v(0.6, 0.52, 0.32),
    pal: ['#ffffff', '#0a3aff', '#a9bcff', '#0b1230'], misc: v(0.4, 1.0, 0), ao: '#1a37c8', shadow: '#2e50e6', shadowK: 0.42,
  },
  ink: {
    bg: ['#0b1236', '#03040c'], sky: v(0.3, 0.36, 0.62), ground: v(0.03, 0.05, 0.16), key: v(0.95, 0.98, 1.12),
    pal: ['#1546ff', '#ffffff', '#1b2a68', '#ffffff'], misc: v(0.8, 1.7, 0), ao: '#000214', shadow: '#000108', shadowK: 0.55,
  },
};
for (const w of Object.values(WORLDS)) {
  w.vec = [c(w.bg[0]), c(w.bg[1]), w.sky, w.ground, w.key, ...w.pal.map(c), w.misc];
  w.aoC = new THREE.Color(w.ao);
  w.shC = c(w.shadow);
}

const FS_VERT = /* glsl */ `out vec2 vUv; void main(){ vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 1., 1.); }`;

function fsTriangle() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  return g;
}

export class Stage {
  constructor(canvas, { mobile = false } = {}) {
    this.mobile = mobile;
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false, depth: false }));
    r.outputColorSpace = THREE.LinearSRGBColorSpace; // the final pass encodes sRGB itself
    r.autoClear = false;
    r.info.autoReset = false;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(32, 1, 0.08, 260);
    this.focus = new THREE.Vector3();

    const S = (this.shadowSize = mobile ? 1024 : 2048);
    this.shadowRT = new THREE.WebGLRenderTarget(S, S, { depthBuffer: true, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
    const dt = new THREE.DepthTexture(S, S, THREE.UnsignedIntType);
    dt.compareFunction = THREE.LessEqualCompare;
    dt.minFilter = dt.magFilter = THREE.LinearFilter;
    this.shadowRT.depthTexture = dt;
    this.light = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 60);
    this.lightDir = new THREE.Vector3(-0.42, 0.86, 0.5).normalize();
    this.lightExtent = 8;
    this._light0 = this.lightDir.clone();

    this.shared = {
      uWA: { value: WORLDS.blue.vec }, uWB: { value: WORLDS.blue.vec },
      uWipe: { value: 0 }, uWipeType: { value: 0 }, uWipeC: { value: new THREE.Vector2(0.5, 0.5) }, uWipeA: { value: 0 },
      uAspect: { value: 1 }, uRes: { value: new THREE.Vector2(1, 1) },
      uShadow: { value: dt }, uLightVP: { value: new THREE.Matrix4() }, uShadowSoft: { value: 0.0042 }, uShadowOn: { value: 1 },
      uL: { value: this.lightDir }, uSpin: { value: new THREE.Vector2(1, 0) }, uImg0: { value: null }, uImg1: { value: null }, uImgOn: { value: 0 },
      uClear: { value: new THREE.Vector3(0.5, 0.1, 0) }, uFog: { value: new THREE.Vector2(26, 40) },
    };

    const tri = fsTriangle();
    this.backdrop = new THREE.Mesh(tri, new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, depthWrite: false, depthTest: false, uniforms: this.shared, vertexShader: FS_VERT,
      fragmentShader: `precision highp float; ${WORLD_GLSL} in vec2 vUv; out vec4 o;
        void main(){ o = vec4(backdrop(vUv, wipeMask(vUv)), 1.); }`,
    }));
    this.backdrop.frustumCulled = false;
    this.backdrop.renderOrder = -10;
    this.scene.add(this.backdrop);

    // The floor has exactly the backdrop's colour, so only shadows give it away.
    this.floorU = { uShC: { value: new THREE.Vector3() }, uShK: { value: 0.4 }, uFloorR: { value: 14 }, uFloorC: { value: new THREE.Vector3() } };
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, defines: { SHADOW_TAPS: mobile ? 8 : 16 }, uniforms: { ...this.shared, ...this.floorU },
      vertexShader: `out vec3 vP; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `precision highp float; ${WORLD_GLSL} ${SHADOW_GLSL}
        uniform vec3 uL, uShC, uFloorC; uniform float uShK, uFloorR; in vec3 vP; out vec4 o;
        void main(){
          vec2 uv = gl_FragCoord.xy / uRes; vec3 bg = backdrop(uv, wipeMask(uv));
          float far = 1. - smoothstep(uFloorR * .45, uFloorR, length(vP.xz - uFloorC.xz));
          float s = 1. - shadowAt(vP, vec3(0., 1., 0.), uL);
          o = vec4(mix(bg, uShC, s * uShK * far), 1.);
        }`,
    }));
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.scale.set(90, 90, 1);
    this.floor.visible = false;
    this.scene.add(this.floor);

    this.color = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.ao = new N8AOPass(this.scene, this.camera, 4, 4);
    this.ao.renderToScreen = false;
    this.ao.beautyRenderTarget.samples = mobile ? 2 : 4;
    Object.assign(this.ao.configuration, { gammaCorrection: false, transparencyAware: false, aoRadius: 0.75, distanceFalloff: 0.6, intensity: 2.6, colorMultiply: true });
    this.ao.setQualityMode('Low');
    this.ao.configuration.halfRes = true;
    this.useAO = !mobile;

    this.final = new THREE.Mesh(tri, new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false,
      uniforms: { tC: { value: null }, uRush: { value: 0 }, uRushC: { value: new THREE.Vector2(0.5, 0.5) }, uPan: { value: new THREE.Vector2() }, uTime: { value: 0 }, uVig: { value: 0.1 }, uAspect: this.shared.uAspect },
      vertexShader: FS_VERT,
      fragmentShader: `precision highp float; uniform sampler2D tC; uniform float uRush, uTime, uVig, uAspect; uniform vec2 uRushC, uPan; in vec2 vUv; out vec4 o;
        float h(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        vec3 enc(vec3 x){ return mix(x * 12.92, 1.055 * pow(max(x, 0.), vec3(1. / 2.4)) - .055, step(.0031308, x)); }
        void main(){
          vec2 d = vUv - uRushC; vec3 col;
          float n = h(gl_FragCoord.xy + fract(uTime) * 61.);
          if (uRush > .004 || dot(uPan, uPan) > 1e-6) {
            // radial smear grows towards the edges with camera speed
            float k = uRush * smoothstep(.05, .75, length(d * vec2(uAspect, 1.) * .7));
            vec3 s = vec3(0.); float w = 0.;
            for (int i = 0; i < 12; i++) { float t = (float(i) + n) / 12.; vec2 p = vUv - d * t * k * .34 + uPan * (t - .5); s += textureLod(tC, p, 0.).rgb; w += 1.; }
            col = s / w;
          } else col = textureLod(tC, vUv, 0.).rgb;
          col *= 1. - uVig * smoothstep(.45, 1.05, length(d * vec2(min(uAspect, 1.8) * .62, .95)));
          o = vec4(enc(clamp(col, 0., 1.)) + (n - .5) / 90., 1.);
        }`,
    }));
    this.final.frustumCulled = false;
    this.finalScene = new THREE.Scene();
    this.finalScene.add(this.final);
    this.finalCam = new THREE.Camera();
    this.dpr = 1;
    this._aoC = new THREE.Color();
  }

  setBlocks(blocks) {
    this.blocks = blocks.build(this.shared);
    this.scene.add(blocks.mesh);
  }

  /** @param {number} dpr effective pixel ratio */
  resize(w, h, dpr) {
    this.w = w; this.h = h; this.dpr = dpr;
    this.renderer.setPixelRatio(1);
    const W = Math.max(2, Math.round(w * dpr)), H = Math.max(2, Math.round(h * dpr));
    this.renderer.setSize(W, H, false);
    this.color.setSize(W, H);
    this.ao.setSize(W, H);
    if (!this.direct) this.direct = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: this.mobile ? 2 : 4, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.direct.setSize(W, H);
    this.shared.uRes.value.set(W, H);
    this.shared.uAspect.value = w / h;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** Two worlds and how far the wipe between them has gone. */
  setWorld(a, b, t, type = 0, cx = 0.5, cy = 0.5, angle = 0) {
    const A = WORLDS[a], B = WORLDS[b], s = this.shared;
    s.uWA.value = A.vec; s.uWB.value = B.vec;
    s.uWipe.value = t; s.uWipeType.value = type; s.uWipeC.value.set(cx, cy); s.uWipeA.value = angle;
    this.ao.configuration.color.copy(this._aoC.copy(A.aoC).lerp(B.aoC, t)).convertLinearToSRGB();
    this.floorU.uShC.value.copy(A.shC).lerp(B.shC, t);
    this.floorU.uShK.value = A.shadowK + (B.shadowK - A.shadowK) * t;
  }

  /** Turns the whole light rig, so a set looks the same whichever way it faces. */
  spinLight(rad) {
    this.lightDir.copy(this._light0).applyAxisAngle(THREE.Object3D.DEFAULT_UP, rad);
    this.shared.uSpin.value.set(Math.cos(rad), Math.sin(rad));
  }

  /** Compiles every shader without blocking the page, so the loader keeps moving. */
  async warm() {
    // a program depends on its geometry and on where it draws to: compile with the real ones, or it is compiled again at the first draw
    const r = this.renderer, s = new THREE.Scene(), z = new THREE.Scene(), g = this.final.geometry;
    const add = (m, geometry = g, to = s) => { const q = new THREE.Mesh(geometry, m); q.frustumCulled = false; to.add(q); };
    const B = this.blocks;
    for (const m of [...B.animate, B.fly]) add(m);
    for (const o of [B.mesh, B.depthMesh, this.backdrop, this.floor]) add(o.material, o.geometry);
    add(this.final.material, g, z);
    if (this.useAO) for (const k of ['copyQuad', 'depthDownsampleQuad', 'effectShaderQuad', 'effectCompositerQuad', 'poissonBlurQuad', 'accumulationQuad']) {
      const m = this.ao[k]?.material; if (m) add(m);
    }
    r.setRenderTarget(this.color);
    const a = r.compileAsync(s, this.camera);
    r.setRenderTarget(null);
    await Promise.all([a, r.compileAsync(z, this.finalCam)]);
  }

  /** The first frame in pieces: drivers finish shaders on first use, one long stop would freeze the loader. */
  async first() {
    const r = this.renderer, rt = this.useAO ? this.ao.beautyRenderTarget : this.direct, breathe = () => new Promise((f) => setTimeout(f, 16));
    this.blocks.solve(r); await breathe();
    this.updateLight();
    for (const [to, scene, cam] of [[this.shadowRT, this.blocks.depthScene, this.light], [rt, this.scene, this.camera]]) {
      r.setRenderTarget(to); r.clear(true, true, false); r.render(scene, cam); r.setRenderTarget(null); await breathe();
    }
    this.render(0);
  }

  updateLight() {
    const L = this.light, e = this.lightExtent;
    L.left = -e; L.right = e; L.top = e; L.bottom = -e; L.near = 0.1; L.far = e * 5;
    // snap to the texel grid so shadows do not crawl when the focus moves
    L.position.copy(this.focus).addScaledVector(this.lightDir, e * 2.5);
    L.up.set(0, 1, 0);
    L.lookAt(this.focus);
    L.updateProjectionMatrix();
    L.updateMatrixWorld(true);
    this.shared.uLightVP.value.multiplyMatrices(L.projectionMatrix, L.matrixWorldInverse.copy(L.matrixWorld).invert());
  }

  render(time) {
    const r = this.renderer;
    r.info.reset();
    this.blocks.solve(r);
    this.updateLight();
    if (this.shared.uShadowOn.value > 0.5) {
      r.setRenderTarget(this.shadowRT);
      r.clear(true, true, false);
      r.render(this.blocks.depthScene, this.light);
    }
    let src;
    if (this.useAO) {
      r.setRenderTarget(this.ao.beautyRenderTarget);
      r.clear(true, true, false);
      this.ao.render(r, this.color, null, 0, false);
      src = this.color.texture;
    } else {
      r.setRenderTarget(this.direct);
      r.clear(true, true, false);
      r.render(this.scene, this.camera);
      src = this.direct.texture;
    }
    const u = this.final.material.uniforms;
    u.tC.value = src; u.uTime.value = time;
    r.setRenderTarget(null);
    r.render(this.finalScene, this.finalCam);
  }
}
