/*
 * Particle arc reactor for the pure mode.
 *
 * Adapted from "3D ThreeJS Interactive Animation Arc Reactor [R] to restart
 * animation FULL SCREEN better" by Kam (KAM.SOFTWARE):
 * https://codepen.io/kam_UIX/pen/01a25aad-7d1c-7ca0-8e18-87738dfa1939
 *
 * Public CodePen Pens are licensed under the MIT License:
 * https://blog.codepen.io/documentation/licensing/
 * Copyright (c) 2026 Kam. See THIRD_PARTY_NOTICES.md for the full notice.
 *
 * The site-specific UI panels, branding and keyboard help from the Pen have
 * been removed; only the reactor, its geometric HUD frame and the editable
 * orbit interaction remain. The site's mode switch is the only visible chrome.
 */

import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const TAU = Math.PI * 2;
const START_TIME = 10.5;
const STILL_TIME = 12;

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const sm = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (array) => array[(Math.random() * array.length) | 0];
const nz = (x, y) =>
  0.5 + 0.25 * Math.sin(x * 3.1 + Math.sin(y * 2.3)) + 0.25 * Math.sin(y * 4.7 + Math.sin(x * 1.9));

export function createReactor(canvas, options = {}) {
  const glCanvas = canvas;
  const hudCanvas = options.hudCanvas || null;
  const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

  let reduced = Boolean(options.reducedMotion ?? reducedMotionQuery.matches);
  let active = false;
  let rafId = 0;
  let lastTime = 0;
  let elapsed = START_TIME;
  let rotation = 0;
  let firstFrameSeen = false;
  let homing = false;
  let rendering = false;

  const renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: false });
  renderer.setClearColor(0x000000, 1);

  const scene = new THREE.Scene();
  const stack = new THREE.Group();
  stack.rotation.set(0.45, 1.1, 0);
  scene.add(stack);

  const camera = new THREE.PerspectiveCamera(30, 16 / 9, 0.1, 300);
  const CAMZ = 25;
  camera.position.set(0, 0, CAMZ);

  const HOME_POS = new THREE.Vector3(0, 0, CAMZ);
  const HOME_TGT = new THREE.Vector3(0, 0, 0);

  const controls = new OrbitControls(camera, glCanvas);
  controls.enableDamping = !reduced;
  controls.dampingFactor = 0.07;
  controls.rotateSpeed = 0.6;
  controls.zoomSpeed = 0.8;
  controls.panSpeed = 0.7;
  controls.minDistance = 10;
  controls.maxDistance = 95;
  controls.screenSpacePanning = true;

  controls.addEventListener("start", () => {
    homing = false;
  });

  glCanvas.addEventListener("dblclick", () => {
    if (reduced) {
      camera.position.copy(HOME_POS);
      controls.target.copy(HOME_TGT);
      controls.update();
      renderFrame(0, false);
      return;
    }
    homing = true;
  });

  /* ------------------------------------------------------------------------
     Particle generation
     ------------------------------------------------------------------------ */

  const color = (hex) => new THREE.Color(hex);
  const BLUE = ["#2aa8ff", "#4fc3ff", "#8fe0ff", "#1a6fe0", "#cff3ff", "#0f5fd0"].map(color);
  const GOLD = ["#ffcf5a", "#f2b233", "#ffe9a8", "#d9902a"].map(color);
  const WHITE = ["#e8f6ff", "#bfe3ff", "#9fc9e8"].map(color);
  const DEEP = ["#1a6fe0", "#0f5fd0", "#2aa8ff", "#1a6fe0", "#4fc3ff", "#0a45a8"].map(color);

  const haze = (push, count, radius, palette, alpha) => {
    for (let index = 0; index < count; index += 1) {
      push(rnd(0, radius), rnd(0, TAU), 0, 0, rnd(26, 64), pick(palette), alpha, 0.9);
    }
  };

  function createBuffers(radius) {
    const buffers = {
      rad: [],
      ang: [],
      z: [],
      spd: [],
      size: [],
      col: [],
      hot: [],
      a: [],
    };
    const pixelsPerUnit = radius * 34;

    const push = (rad, ang, z, spd, size, col, alpha, hot) => {
      buffers.rad.push(rad);
      buffers.ang.push(ang);
      buffers.z.push(z);
      buffers.spd.push(spd);
      buffers.size.push(size);
      buffers.col.push(col.r, col.g, col.b);
      buffers.hot.push(hot || 0);
      buffers.a.push(alpha);
    };

    const arc = (r, start, length, spd, palette, size = 1, alpha = 0.9, z = 0, hot = 0, step = 1.7) => {
      const count = Math.max(2, Math.floor((length * r * pixelsPerUnit) / step));
      const col = pick(palette);
      for (let index = 0; index < count; index += 1) {
        push(r, start + (length * index) / count, z, spd, size * rnd(0.8, 1.15), col, alpha, hot);
      }
    };

    const rings = (r, spd, palette, size, alpha, z, hot, dense = 1) => {
      let start = rnd(0, TAU);
      let left = TAU;
      while (left > 0.1) {
        const length = Math.min(left, rnd(0.5, 2.6));
        const gap = rnd(0.04, 0.6) / dense;
        arc(r, start, length, spd, palette, size, alpha, z, hot);
        start += length + gap;
        left -= length + gap;
      }
    };

    const ticks = (r, count, length, spd, palette, size = 0.9, alpha = 0.7, z = 0, hot = 0, major = 0) => {
      for (let index = 0; index < count; index += 1) {
        const ang = (index / count) * TAU;
        const tickLength = major && index % major === 0 ? length * 2 : length;
        const col = pick(palette);
        for (let step = 0; step < 3; step += 1) {
          push(r + (tickLength * step) / 2, ang, z, spd, size, col, alpha, hot);
        }
      }
    };

    const beads = (r, count, rx, ry, spd, palette, size = 0.8, alpha = 0.8, z = 0, hot = 0) => {
      for (let index = 0; index < count; index += 1) {
        const ang = ((index + rnd(-0.25, 0.25)) / count) * TAU;
        const col = pick(palette);
        for (let step = 0; step < 9; step += 1) {
          const t = (step / 9) * TAU;
          push(r + rx * Math.cos(t), ang + (ry * Math.sin(t)) / r, z, spd, size, col, alpha, hot);
        }
      }
    };

    const fill = (r0, r1, count, spdF, paletteF, size = 0.9, alpha = 0.6, zRange = 0, hot = 0, nk = 0) => {
      for (let index = 0; index < count; index += 1) {
        const r = Math.sqrt(rnd(r0 * r0, r1 * r1));
        const ang = rnd(0, TAU);
        let value = alpha;
        if (nk) {
          const x = r * Math.cos(ang);
          const y = r * Math.sin(ang);
          value *= Math.pow(nz(x * 7, y * 7), nk) * 1.7;
        }
        push(r, ang, rnd(-zRange, zRange), spdF(r), size * rnd(0.7, 1.3), paletteF(r), value, hot);
      }
    };

    const spokes = (r0, r1, count, spdF, palette, size = 0.8, alpha = 0.4, z = 0, hot = 0.8) => {
      for (let index = 0; index < count; index += 1) {
        const ang = rnd(0, TAU);
        const r = rnd(r0, r1);
        const length = rnd(0.02, 0.08);
        const spd = spdF();
        const col = pick(palette);
        for (let step = 0; step < 4; step += 1) {
          push(r + (length * step) / 3, ang, z, spd, size, col, alpha, hot);
        }
      }
    };

    return { buffers, push, arc, rings, ticks, beads, fill, spokes };
  }

  const DISCS = [
    { R: 6.0, z: -9.0, t0: 0.3 },
    { R: 2.8, z: -4.5, t0: 0.7 },
    { R: 2.3, z: -1.2, t0: 1.1 },
    { R: 3.1, z: 1.8, t0: 1.5 },
    { R: 3.8, z: 5.2, t0: 1.9 },
    { R: 5.0, z: 9.0, t0: 2.3 },
  ];

  function buildDisc(index) {
    const R = DISCS[index].R;
    const { buffers, push, rings, ticks, beads, fill, spokes } = createBuffers(R);
    const sp = () => (Math.random() < 0.5 ? -1 : 1) * rnd(0.04, 0.3);
    const bl = () => pick(BLUE);
    const gd = () => pick(GOLD);

    if (index === 0) {
      push(0, 0, 0, 0, 24, BLUE[1], 0.22, 0.9);
      push(0, 0, 0, 0, 12, GOLD[0], 0.35, 0.3);
      haze(push, 70, 0.62, DEEP, 0.05);
      fill(0, 0.1, 520, () => sp() * 2, bl, 1.25, 0.95, 0, 0.9);
      fill(0, 0.045, 160, () => 0, gd, 1.25, 0.95, 0, 0.2);
      [0.11, 0.14, 0.18, 0.22, 0.27, 0.32, 0.38, 0.45, 0.52, 0.6, 0.68].forEach((r, k) =>
        rings(r, sp(), k % 4 === 1 ? WHITE : BLUE, 1, 0.85, 0, 0.85, k < 4 ? 2 : 1)
      );
      [0.16, 0.24].forEach((r) => rings(r, sp(), GOLD, 1.1, 0.9, 0, 0.25));
      beads(0.3, 46, 0.018, 0.05, sp(), BLUE, 0.85, 0.85, 0, 0.85);
      beads(0.42, 62, 0.02, 0.046, sp(), BLUE, 0.85, 0.85, 0, 0.85);
      beads(0.55, 76, 0.018, 0.04, sp(), WHITE, 0.8, 0.8, 0, 0.7);
      beads(0.7, 92, 0.016, 0.034, sp(), BLUE, 0.8, 0.8, 0, 0.85);
      ticks(0.74, 220, 0.016, sp(), WHITE, 0.8, 0.55, 0, 0.6, 5);
      ticks(0.88, 150, 0.03, sp(), BLUE, 0.8, 0.45, 0, 0.8, 6);
      spokes(0.72, 1.0, 240, sp, BLUE, 0.8, 0.4);
      fill(0.08, 0.62, 4200, () => sp() * 0.6, bl, 0.9, 0.6, 0, 0.85, 1.0);
      fill(0.6, 1.0, 700, () => sp() * 0.5, bl, 0.8, 0.35, 0, 0.8, 0);
    } else if (index === 1) {
      push(0, 0, 0, 0, 18, GOLD[0], 0.3, 0.3);
      push(0, 0, 0, 0, 22, BLUE[1], 0.18, 0.9);
      haze(push, 40, 0.7, DEEP, 0.06);
      fill(0, 0.12, 220, () => sp(), gd, 1.3, 0.95, 0, 0.2);
      fill(0.1, 0.2, 160, () => sp(), bl, 1.1, 0.9, 0, 0.9);
      [0.15, 0.2, 0.26, 0.33, 0.41, 0.5, 0.6, 0.7, 0.8].forEach((r, k) =>
        rings(r, sp(), k % 3 === 0 ? WHITE : BLUE, 1, 0.85, 0, 0.85, 1.3)
      );
      rings(0.23, sp(), GOLD, 1.1, 0.9, 0, 0.25);
      beads(0.36, 40, 0.028, 0.07, sp(), BLUE, 0.85, 0.85, 0, 0.85);
      beads(0.56, 56, 0.025, 0.06, sp(), WHITE, 0.8, 0.8, 0, 0.7);
      beads(0.76, 72, 0.022, 0.05, sp(), BLUE, 0.8, 0.8, 0, 0.85);
      ticks(0.9, 150, 0.04, sp(), BLUE, 0.8, 0.5, 0, 0.8, 5);
      fill(0.1, 0.95, 1500, () => sp() * 0.6, bl, 0.9, 0.5, 0, 0.85, 1.0);
    } else if (index === 2) {
      [-0.2, -0.1, 0, 0.1, 0.2].forEach((z) =>
        [0.3, 0.45, 0.6, 0.75, 0.9].forEach((r) =>
          rings(r, sp(), Math.random() < 0.2 ? WHITE : BLUE, 0.9, 0.5, z, 0.7, 1)
        )
      );
      haze(push, 36, 0.85, DEEP, 0.05);
      beads(0.55, 50, 0.022, 0.06, sp(), BLUE, 0.85, 0.8, 0, 0.8);
      beads(0.82, 70, 0.02, 0.05, sp(), WHITE, 0.8, 0.8, 0, 0.7);
      ticks(0.96, 200, 0.03, sp(), WHITE, 0.8, 0.6, 0.2, 0.6, 5);
      ticks(0.96, 200, 0.03, sp(), WHITE, 0.8, 0.6, -0.2, 0.6, 5);
      fill(0, 0.95, 900, () => sp() * 0.5, bl, 0.85, 0.32, 0.2, 0.85, 0);
    } else if (index === 3) {
      for (let r = 0.3; r < 0.95; r += 0.07) {
        rings(r, sp(), Math.random() < 0.5 ? WHITE : BLUE, 0.85, 0.55, 0, 0.6, 1.5);
      }
      ticks(0.97, 260, 0.03, sp(), WHITE, 0.8, 0.7, 0, 0.5, 5);
      ticks(0.62, 170, 0.025, sp(), BLUE, 0.8, 0.5, 0, 0.6, 5);
      [0.07, 0.11, 0.15, 0.2, 0.25].forEach((r) => rings(r, sp(), GOLD, 1.15, 0.95, 0, 0.15, 2));
      fill(0, 0.24, 520, () => sp(), gd, 1.15, 0.9, 0, 0.1);
      ticks(0.3, 60, 0.02, sp(), GOLD, 1, 0.9, 0, 0.1, 3);
      beads(0.45, 40, 0.02, 0.05, sp(), BLUE, 0.9, 0.7, 0, 0.8);
      haze(push, 30, 0.9, DEEP, 0.035);
      fill(0.3, 0.98, 500, () => sp() * 0.5, bl, 0.8, 0.3, 0, 0.8, 0);
    } else if (index === 4) {
      fill(0, 0.97, 7500, () => sp() * 0.4, () => (Math.random() < 0.05 ? pick(WHITE) : pick(DEEP)), 0.95, 0.55, 0.07, 0.85, 1.1);
      [-0.07, 0, 0.07].forEach((z) => rings(0.985, sp(), [BLUE[1], BLUE[2]], 1.2, 0.8, z, 0.7, 4));
      ticks(0.9, 220, 0.03, sp(), BLUE, 0.9, 0.55, 0.07, 0.8, 5);
      rings(0.5, sp(), WHITE, 1, 0.6, 0, 0.7, 2);
      rings(0.72, sp(), WHITE, 1, 0.6, 0, 0.7, 2);
      fill(0, 0.97, 200, () => 0, () => WHITE[0], 1.6, 0.8, 0.07, 0.5, 0);
    } else {
      fill(0, 0.98, 9500, () => sp() * 0.4, () => (Math.random() < 0.05 ? pick(WHITE) : pick(DEEP)), 1.0, 0.55, 0.08, 0.85, 1.0);
      [-0.08, 0, 0.08].forEach((z) => rings(0.99, sp(), [BLUE[1], BLUE[2]], 1.25, 0.85, z, 0.7, 4));
      ticks(0.92, 260, 0.035, sp(), BLUE, 0.9, 0.6, 0.08, 0.8, 5);
      rings(0.55, sp(), WHITE, 1, 0.6, 0, 0.7, 2);
      rings(0.75, sp(), WHITE, 1, 0.6, 0, 0.7, 2);
      spokes(0.15, 0.97, 170, () => 0, WHITE, 0.9, 0.55, 0.08, 0.6);
      fill(0, 0.98, 260, () => 0, () => WHITE[0], 1.7, 0.8, 0.08, 0.5, 0);
    }

    return buffers;
  }

  const vertexShader = `
    attribute float aRad, aAng, aZ, aSpd, aSize, aHot, aA;
    attribute vec3 aCol;
    uniform float uRot, uAppear, uHeat, uBoost, uK, uTime;
    varying vec3 vC;
    varying float vA;

    void main() {
      float ang = aAng + uRot * aSpd;
      vec3 p = vec3(cos(ang), sin(ang), 0.) * aRad;
      p.z = aZ;
      vec4 mv = modelViewMatrix * vec4(p, 1.);
      gl_Position = projectionMatrix * mv;
      float ap = smoothstep(aRad - .12, aRad + .02, uAppear * 1.14);
      float tw = .86 + .14 * sin(uTime * 3. + aAng * 17. + aRad * 40.);
      vec3 hot = vec3(1., .46, .12);
      vC = mix(aCol, hot, uHeat * aHot) * uBoost;
      vA = aA * ap * tw;
      gl_PointSize = max(1., aSize * 1.3 * uK * ${CAMZ}. / -mv.z);
    }
  `;

  const fragmentShader = `
    varying vec3 vC;
    varying float vA;

    void main() {
      vec2 d = gl_PointCoord - .5;
      float r = length(d) * 2.;
      float a = smoothstep(1., .15, r) * vA * 1.3;
      if (a < .01) discard;
      gl_FragColor = vec4(vC, a);
    }
  `;

  const discs = DISCS.map((spec, index) => {
    const buffers = buildDisc(index);
    const count = buffers.rad.length;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));

    const addAttribute = (name, values, itemSize) => {
      geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(values), itemSize));
    };

    addAttribute("aRad", buffers.rad, 1);
    addAttribute("aAng", buffers.ang, 1);
    addAttribute("aZ", buffers.z, 1);
    addAttribute("aSpd", buffers.spd, 1);
    addAttribute("aSize", buffers.size, 1);
    addAttribute("aHot", buffers.hot, 1);
    addAttribute("aA", buffers.a, 1);
    addAttribute("aCol", buffers.col, 3);

    const material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uRot: { value: 0 },
        uAppear: { value: 0 },
        uHeat: { value: 1 },
        uBoost: { value: 1 },
        uK: { value: 1 },
        uTime: { value: 0 },
      },
    });

    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    points.scale.setScalar(spec.R);
    points.renderOrder = index;
    stack.add(points);

    return { points, material };
  });

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1280, 720), 0.6, 0.6, 0.1);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  /* ------------------------------------------------------------------------
     HUD overlay (geometry only — the Pen's text panels were intentionally
     removed so the pure mode keeps no extra interface).
     ------------------------------------------------------------------------ */

  const context = hudCanvas ? hudCanvas.getContext("2d") : null;
  let width = window.innerWidth;
  let height = window.innerHeight;
  let pixelRatio = 1;

  const gauges = [
    [570, 48, 6],
    [585, 48, 6],
    [1137, 77, 7],
    [1187, 77, 7],
    [666, 133, 6],
    [702, 133, 6],
    [739, 133, 6],
    [776, 133, 6],
    [812, 133, 6],
    [1203, 366, 14],
  ].map(([x, y, r], index) => ({
    x,
    y,
    r,
    phase: index * 1.3,
    speed: 0.5 + (index % 4) * 0.25,
  }));

  const X = (x) => (x / 1280) * width;
  const Y = (y) => (y / 720) * height;
  const scaleFor = () => Math.min(width / 1280, height / 720);

  function segment(x1, y1, x2, y2, progress) {
    context.beginPath();
    context.moveTo(X(x1), Y(y1));
    context.lineTo(X(lerp(x1, x2, progress)), Y(lerp(y1, y2, progress)));
    context.stroke();
  }

  function drawOverlay(time) {
    if (!context) return;

    context.clearRect(0, 0, width, height);
    const progress = sm(0.2, 2.6, time);
    const s = scaleFor();

    context.lineWidth = Math.max(1, s * 1.1);
    context.strokeStyle = "rgba(110,185,225,.55)";
    segment(12, 9, 1268, 9, progress);
    segment(12, 708, 1268, 708, progress);
    segment(14, 40, 14, 680, progress);
    segment(1266, 40, 1266, 680, progress);

    context.strokeStyle = "rgba(190,235,255,.85)";
    [
      [12, 9, 1, 1],
      [1268, 9, -1, 1],
      [12, 708, 1, -1],
      [1268, 708, -1, -1],
    ].forEach(([x, y, dx, dy]) => {
      context.beginPath();
      context.moveTo(X(x), Y(y + dy * 18 * progress));
      context.lineTo(X(x), Y(y));
      context.lineTo(X(x + dx * 18 * progress), Y(y));
      context.stroke();
    });

    context.fillStyle = "rgba(120,200,240,.55)";
    if (progress > 0.6) {
      [
        [430, 9],
        [500, 9],
        [690, 9],
        [790, 9],
        [1010, 9],
        [1230, 9],
        [160, 708],
        [470, 708],
        [650, 708],
        [1000, 708],
      ].forEach(([x, y]) => {
        const direction = y < 100 ? 1 : -1;
        context.beginPath();
        context.moveTo(X(x), Y(y));
        context.lineTo(X(x + 14), Y(y));
        context.lineTo(X(x + 11), Y(y + direction * 4));
        context.lineTo(X(x + 3), Y(y + direction * 4));
        context.closePath();
        context.fill();
      });
    }

    context.strokeStyle = "rgba(100,170,210,.4)";
    if (progress > 0.8) {
      context.beginPath();
      for (let y = 44; y < 676; y += 7) {
        const length = y % 35 < 7 ? 7 : 3;
        context.moveTo(X(14), Y(y));
        context.lineTo(X(14 + length), Y(y));
        context.moveTo(X(1266), Y(y));
        context.lineTo(X(1266 - length), Y(y));
      }
      context.stroke();
    }

    context.strokeStyle = "rgba(70,190,255,.35)";
    if (time > 4) {
      segment(1110, 190, 1232, 190, sm(4, 5, time));
      segment(78, 457, 300, 457, sm(5, 6, time));
      segment(80, 553, 478, 553, sm(6, 7, time));
      segment(478, 553, 650, 553, sm(6, 7, time));
    }

    if (time > 1.8) {
      gauges.forEach((gauge) => {
        const alpha = sm(1.8 + (gauge.phase % 3), 3 + (gauge.phase % 3), time);
        const value = 0.5 + 0.4 * Math.sin(time * gauge.speed + gauge.phase);
        const radius = gauge.r * s;
        context.globalAlpha = alpha;

        context.strokeStyle = "rgba(120,190,230,.35)";
        context.lineWidth = Math.max(1, s);
        context.beginPath();
        context.arc(X(gauge.x), Y(gauge.y), radius, 0, TAU);
        context.stroke();

        context.strokeStyle = gauge.r > 10 ? "#fff" : "#7fe0ff";
        context.lineWidth = Math.max(1.4, s * 1.8);
        const startAngle = -Math.PI / 2 + time * gauge.speed * 0.3;
        context.beginPath();
        context.arc(X(gauge.x), Y(gauge.y), radius, startAngle, startAngle + value * TAU);
        context.stroke();

        context.fillStyle = "#cfefff";
        context.beginPath();
        context.arc(X(gauge.x), Y(gauge.y), Math.max(1, s * 1.4), 0, TAU);
        context.fill();
        context.globalAlpha = 1;
      });
    }
  }

  /* ------------------------------------------------------------------------
     Sizing and render loop
     ------------------------------------------------------------------------ */

  function resize() {
    width = glCanvas.clientWidth || window.innerWidth;
    height = glCanvas.clientHeight || window.innerHeight;
    if (!width || !height) return;

    pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height, false);
    composer.setPixelRatio(pixelRatio);
    composer.setSize(width, height);

    const aspect = width / height;
    const base = Math.tan(THREE.MathUtils.degToRad(15));
    camera.aspect = aspect;
    camera.fov = THREE.MathUtils.radToDeg(
      2 * Math.atan(aspect < 16 / 9 ? (base * (16 / 9)) / aspect : base)
    );
    camera.updateProjectionMatrix();

    if (hudCanvas && context) {
      hudCanvas.width = width * pixelRatio;
      hudCanvas.height = height * pixelRatio;
      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    }

    discs.forEach((disc) => {
      disc.material.uniforms.uK.value = (height / 720) * pixelRatio;
    });

    if (active && reduced) renderFrame(0, true);
  }

  function markFirstFrame() {
    if (firstFrameSeen) return;
    firstFrameSeen = true;
    if (typeof options.onFirstFrame === "function") options.onFirstFrame();
  }

  function renderFrame(delta = 0, updateControls = true) {
    if (rendering) return;
    rendering = true;

    try {
      const rate = sm(0.3, 5, elapsed) * (1 + 1.6 * (1 - sm(6, 12, elapsed)));
      rotation += rate * delta;

      if (homing) {
        camera.position.lerp(HOME_POS, 0.09);
        controls.target.lerp(HOME_TGT, 0.09);
        if (camera.position.distanceTo(HOME_POS) < 0.03 && controls.target.length() < 0.03) {
          homing = false;
        }
      }

      if (updateControls) controls.update();

      const highlightPosition =
        elapsed > 13.5 ? (((elapsed - 13.5) % 7) / 7) * 9.5 - 1.8 : -9;

      discs.forEach((disc, index) => {
        const spec = DISCS[index];
        const settle = ease(clamp((elapsed - 3 - 0.12 * index) / 6.5));
        disc.points.position.set(0, 0, spec.z * settle);

        const uniforms = disc.material.uniforms;
        uniforms.uRot.value = rotation;
        uniforms.uTime.value = elapsed;
        uniforms.uAppear.value = clamp((elapsed - spec.t0) / 2.6);
        uniforms.uHeat.value = 1 - sm(6.2 + 0.55 * index, 9.2 + 0.55 * index, elapsed);
        uniforms.uBoost.value =
          (1 + 0.7 * Math.exp(-Math.pow((index - highlightPosition) * 1.2, 2))) *
          lerp(0.3, 1, settle);
      });

      bloom.strength = 0.6 + 0.3 * (1 - sm(6, 12, elapsed));

      composer.render();
      drawOverlay(elapsed);
      markFirstFrame();
    } finally {
      rendering = false;
    }
  }

  function loop(now) {
    if (!active) return;
    rafId = window.requestAnimationFrame(loop);

    const delta = Math.min(0.1, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;
    elapsed += delta;
    renderFrame(delta, true);
  }

  function start() {
    if (active) return;
    active = true;
    resize();
    controls.enableDamping = !reduced;

    if (reduced) {
      renderFrame(0, true);
      return;
    }

    lastTime = window.performance.now();
    rafId = window.requestAnimationFrame(loop);
  }

  function stop() {
    active = false;
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  function reset() {
    elapsed = reduced ? STILL_TIME : 0;
    rotation = 0;
    homing = false;
    if (active) renderFrame(0, true);
  }

  function setReducedMotion(value) {
    if (reduced === value) return;
    reduced = value;
    controls.enableDamping = !reduced;

    if (!active) return;

    if (reduced) {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      renderFrame(0, true);
    } else if (!rafId) {
      lastTime = window.performance.now();
      rafId = window.requestAnimationFrame(loop);
    }
  }

  controls.addEventListener("change", () => {
    if (active && reduced) renderFrame(0, false);
  });

  window.addEventListener("resize", resize, { passive: true });

  resize();
  renderFrame(0, true);

  return { start, stop, reset, setReducedMotion };
}
