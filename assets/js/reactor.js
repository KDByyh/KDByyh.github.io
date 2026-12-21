import * as THREE from "./vendor/three.module.min.js";

/*
 * A small, self-contained arc reactor built with Three.js.
 * Everything (geometry, glow sprites, particles) is procedural, so the pure
 * mode does not download any extra images, fonts, or shaders.
 */

const TAU = Math.PI * 2;
const EXTENT = 4.72;

const COLORS = {
  white: 0xf2ffff,
  ice: 0xa9f8ff,
  cyan: 0x5cebf6,
  cyanSoft: 0x39c6d6,
  teal: 0x228f9f,
  tealSoft: 0x176c79,
  dark: 0x041d21,
  darkSoft: 0x031519,
  structure: 0x062a30,
};

function seededRandom(seed) {
  let value = seed >>> 0;
  return () => {
    value += 0x6d2b79f5;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createGlowTexture() {
  const size = 256;
  const textureCanvas = document.createElement("canvas");
  textureCanvas.width = size;
  textureCanvas.height = size;

  const context = textureCanvas.getContext("2d");
  const gradient = context.createRadialGradient(
    size / 2,
    size / 2,
    0,
    size / 2,
    size / 2,
    size / 2
  );

  gradient.addColorStop(0, "rgba(255,255,255,1)");
  gradient.addColorStop(0.16, "rgba(255,255,255,0.94)");
  gradient.addColorStop(0.32, "rgba(255,255,255,0.58)");
  gradient.addColorStop(0.58, "rgba(255,255,255,0.17)");
  gradient.addColorStop(0.82, "rgba(255,255,255,0.035)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");

  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(textureCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  return texture;
}

function additiveMaterial(color, opacity = 1) {
  return new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
}

function solidMaterial(color, opacity = 1) {
  return new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthWrite: true,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
}

export function createReactor(canvas, options = {}) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: "high-performance",
  });

  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 120);
  const root = new THREE.Group();
  scene.add(root);

  const glowTexture = createGlowTexture();
  const spinners = [];
  const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

  let reduced = Boolean(options.reducedMotion ?? reducedMotionQuery.matches);
  let active = false;
  let rafId = 0;
  let lastTime = 0;
  let elapsed = 0;
  let firstFrameSeen = false;

  let pointerTargetX = 0;
  let pointerTargetY = 0;
  let pointerX = 0;
  let pointerY = 0;

  let pulseStart = -1;
  const pulse = new THREE.Mesh(
    new THREE.RingGeometry(0.94, 1, 160, 1),
    additiveMaterial(0xc9fdff, 0)
  );
  pulse.position.z = 0.34;
  pulse.material.depthTest = false;
  pulse.renderOrder = 9;
  pulse.visible = false;
  root.add(pulse);

  /* ----------------------------------------------------------------------
     Shared glow sprites
     ---------------------------------------------------------------------- */

  function addGlowSprite({ color, opacity, scale, x = 0, y = 0, z = 0, order = 0 }) {
    const material = new THREE.SpriteMaterial({
      map: glowTexture,
      color,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
    });
    const sprite = new THREE.Sprite(material);
    sprite.position.set(x, y, z);
    sprite.scale.set(scale, scale, 1);
    sprite.renderOrder = order;
    root.add(sprite);
    return sprite;
  }

  const auraOuter = addGlowSprite({
    color: 0x075b6a,
    opacity: 0.5,
    scale: 16.5,
    z: -2.6,
    order: -30,
  });

  const auraInner = addGlowSprite({
    color: 0x0e8798,
    opacity: 0.38,
    scale: 10.5,
    z: -1.7,
    order: -29,
  });

  const halo = addGlowSprite({
    color: 0x4fdbe9,
    opacity: 0.22,
    scale: 7.5,
    z: -0.35,
    order: -8,
  });

  const coreHalo = addGlowSprite({
    color: 0x6ceef8,
    opacity: 0.62,
    scale: 4.2,
    z: 0.7,
    order: 10,
  });

  const coreHot = addGlowSprite({
    color: 0xeaffff,
    opacity: 0.92,
    scale: 1.8,
    z: 0.8,
    order: 11,
  });

  /* ----------------------------------------------------------------------
     Geometry helpers
     ---------------------------------------------------------------------- */

  function arcMesh({ inner, outer, start = 0, length = TAU, z = 0, material, smooth = 160 }) {
    const thetaSegments = Math.max(3, Math.ceil((smooth * length) / TAU));
    const mesh = new THREE.Mesh(
      new THREE.RingGeometry(inner, outer, thetaSegments, 1, start, length),
      material
    );
    mesh.position.z = z;
    return mesh;
  }

  function barMesh({ length, thickness, radius, angle, z = 0, material, depth = 0.09 }) {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(length, thickness, depth),
      material
    );
    mesh.position.set(Math.cos(angle) * radius, Math.sin(angle) * radius, z);
    mesh.rotation.z = angle;
    return mesh;
  }

  function addSpinner(group, speed) {
    spinners.push({ object: group, speed });
    return group;
  }

  /* ----------------------------------------------------------------------
     Materials
     ---------------------------------------------------------------------- */

  const materials = {
    white: additiveMaterial(COLORS.white, 0.96),
    ice: additiveMaterial(COLORS.ice, 0.86),
    cyan: additiveMaterial(COLORS.cyan, 0.68),
    cyanSoft: additiveMaterial(COLORS.cyanSoft, 0.5),
    teal: additiveMaterial(COLORS.teal, 0.34),
    tealSoft: additiveMaterial(COLORS.tealSoft, 0.2),
    dark: solidMaterial(COLORS.dark, 0.82),
    darkSoft: solidMaterial(COLORS.darkSoft, 0.62),
    structure: solidMaterial(COLORS.structure, 0.95),
  };

  /* ----------------------------------------------------------------------
     Core
     ---------------------------------------------------------------------- */

  const coreGroup = addSpinner(new THREE.Group(), 0.018);
  coreGroup.position.z = 0.5;
  root.add(coreGroup);

  const coreTriangle = new THREE.Mesh(
    new THREE.CircleGeometry(0.96, 3),
    additiveMaterial(0xd9ffff, 0.35)
  );
  coreTriangle.rotation.z = Math.PI / 2;
  coreGroup.add(coreTriangle);

  const coreEdge = new THREE.Mesh(
    new THREE.RingGeometry(1.05, 1.2, 3, 1),
    materials.white
  );
  coreEdge.rotation.z = Math.PI / 2;
  coreEdge.position.z = 0.02;
  coreGroup.add(coreEdge);

  coreGroup.add(
    arcMesh({
      inner: 0.7,
      outer: 0.75,
      z: 0.03,
      material: materials.ice,
      smooth: 96,
    })
  );

  const coreDisc = new THREE.Mesh(
    new THREE.CircleGeometry(0.67, 64),
    additiveMaterial(0x8ff7ff, 0.16)
  );
  coreDisc.position.z = 0.01;
  coreGroup.add(coreDisc);

  for (let index = 0; index < 6; index += 1) {
    coreGroup.add(
      barMesh({
        length: 0.18,
        thickness: 0.024,
        radius: 1.32,
        angle: (index / 6) * TAU,
        z: 0.035,
        material: materials.cyanSoft,
      })
    );
  }

  /* ----------------------------------------------------------------------
     Inner reaction chamber
     ---------------------------------------------------------------------- */

  const innerGroup = addSpinner(new THREE.Group(), 0.068);
  innerGroup.position.z = 0.25;
  root.add(innerGroup);

  innerGroup.add(
    arcMesh({
      inner: 1.32,
      outer: 2.02,
      z: -0.1,
      material: materials.dark,
      smooth: 180,
    })
  );

  for (let index = 0; index < 3; index += 1) {
    const sectorAngle = (index / 3) * TAU;
    const arcStart = sectorAngle + THREE.MathUtils.degToRad(20);
    const arcLength = THREE.MathUtils.degToRad(80);

    innerGroup.add(
      arcMesh({
        inner: 1.49,
        outer: 1.91,
        start: arcStart,
        length: arcLength,
        z: 0.02,
        material: materials.ice,
        smooth: 120,
      })
    );

    innerGroup.add(
      arcMesh({
        inner: 1.96,
        outer: 2.005,
        start: arcStart,
        length: arcLength,
        z: 0.055,
        material: materials.cyan,
        smooth: 120,
      })
    );

    innerGroup.add(
      barMesh({
        length: 0.7,
        thickness: 0.05,
        radius: 1.67,
        angle: sectorAngle,
        z: 0.02,
        material: materials.structure,
        depth: 0.12,
      })
    );
  }

  for (let index = 0; index < 6; index += 1) {
    const angle = (index / 6) * TAU + Math.PI / 6;
    innerGroup.add(
      barMesh({
        length: 0.16,
        thickness: 0.022,
        radius: 2.02,
        angle,
        z: 0.07,
        material: materials.cyan,
      })
    );
  }

  innerGroup.add(
    arcMesh({
      inner: 2.055,
      outer: 2.085,
      z: 0.035,
      material: materials.cyanSoft,
      smooth: 160,
    })
  );

  /* ----------------------------------------------------------------------
     Middle coil ring
     ---------------------------------------------------------------------- */

  const middleGroup = addSpinner(new THREE.Group(), -0.042);
  middleGroup.position.z = 0.08;
  root.add(middleGroup);

  middleGroup.add(
    arcMesh({
      inner: 2.12,
      outer: 2.86,
      z: -0.13,
      material: materials.darkSoft,
      smooth: 180,
    })
  );

  middleGroup.add(
    arcMesh({
      inner: 2.095,
      outer: 2.13,
      z: 0.01,
      material: materials.cyanSoft,
      smooth: 160,
    })
  );

  middleGroup.add(
    arcMesh({
      inner: 2.845,
      outer: 2.885,
      z: 0.02,
      material: materials.cyan,
      smooth: 160,
    })
  );

  for (let index = 0; index < 6; index += 1) {
    const center = (index / 6) * TAU + Math.PI / 6;
    const coilLength = THREE.MathUtils.degToRad(38);

    middleGroup.add(
      arcMesh({
        inner: 2.3,
        outer: 2.66,
        start: center - coilLength / 2,
        length: coilLength,
        z: 0.03,
        material: index % 2 === 0 ? materials.cyan : materials.cyanSoft,
        smooth: 100,
      })
    );

    middleGroup.add(
      arcMesh({
        inner: 2.7,
        outer: 2.75,
        start: center - coilLength / 2,
        length: coilLength,
        z: 0.045,
        material: index % 2 === 0 ? materials.cyanSoft : materials.teal,
        smooth: 100,
      })
    );

    const node = new THREE.Mesh(
      new THREE.CircleGeometry(0.052, 24),
      materials.white
    );
    node.position.set(
      Math.cos(center) * 2.48,
      Math.sin(center) * 2.48,
      0.06
    );
    middleGroup.add(node);
  }

  /* ----------------------------------------------------------------------
     Outer segmented ring
     ---------------------------------------------------------------------- */

  const outerGroup = addSpinner(new THREE.Group(), 0.026);
  outerGroup.position.z = -0.22;
  root.add(outerGroup);

  outerGroup.add(
    arcMesh({
      inner: 3.06,
      outer: 3.52,
      z: -0.14,
      material: materials.darkSoft,
      smooth: 200,
    })
  );

  for (let index = 0; index < 12; index += 1) {
    const center = (index / 12) * TAU;
    const segmentLength = THREE.MathUtils.degToRad(21);
    const isMain = index % 2 === 0;

    outerGroup.add(
      arcMesh({
        inner: 3.16,
        outer: isMain ? 3.36 : 3.32,
        start: center - segmentLength / 2,
        length: segmentLength,
        z: 0,
        material: isMain ? materials.cyan : materials.cyanSoft,
        smooth: 96,
      })
    );

    outerGroup.add(
      barMesh({
        length: 0.34,
        thickness: 0.018,
        radius: 3.31,
        angle: center + Math.PI / 12,
        z: -0.015,
        material: materials.teal,
      })
    );
  }

  outerGroup.add(
    arcMesh({
      inner: 3.04,
      outer: 3.075,
      z: 0.04,
      material: materials.cyanSoft,
      smooth: 200,
    })
  );

  outerGroup.add(
    arcMesh({
      inner: 3.5,
      outer: 3.53,
      z: -0.02,
      material: materials.teal,
      smooth: 200,
    })
  );

  for (let index = 0; index < 24; index += 1) {
    const angle = (index / 24) * TAU;
    outerGroup.add(
      barMesh({
        length: 0.09,
        thickness: 0.016,
        radius: 3.58,
        angle,
        z: 0,
        material: index % 2 === 0 ? materials.cyanSoft : materials.teal,
      })
    );
  }

  /* ----------------------------------------------------------------------
     Far depth layer
     ---------------------------------------------------------------------- */

  const farGroup = addSpinner(new THREE.Group(), -0.012);
  farGroup.position.z = -0.58;
  root.add(farGroup);

  for (let index = 0; index < 3; index += 1) {
    const center = (index / 3) * TAU + Math.PI / 3;
    const arcLength = THREE.MathUtils.degToRad(68);
    farGroup.add(
      arcMesh({
        inner: 3.74,
        outer: 3.84,
        start: center - arcLength / 2,
        length: arcLength,
        z: 0,
        material: materials.cyanSoft,
        smooth: 120,
      })
    );
  }

  for (let index = 0; index < 12; index += 1) {
    farGroup.add(
      barMesh({
        length: 0.46,
        thickness: 0.012,
        radius: 3.78,
        angle: (index / 12) * TAU + Math.PI / 12,
        z: -0.08,
        material: materials.teal,
      })
    );
  }

  farGroup.add(
    arcMesh({
      inner: 4.04,
      outer: 4.065,
      z: -0.08,
      material: materials.teal,
      smooth: 220,
    })
  );

  farGroup.add(
    arcMesh({
      inner: 4.26,
      outer: 4.285,
      length: TAU,
      z: -0.12,
      material: materials.tealSoft,
      smooth: 6,
    })
  );

  /* ----------------------------------------------------------------------
     Dust and distant particles
     ---------------------------------------------------------------------- */

  function createParticleField({ count, minRadius, maxRadius, minZ, maxZ, size, opacity, seed }) {
    const random = seededRandom(seed);
    const positions = new Float32Array(count * 3);

    for (let index = 0; index < count; index += 1) {
      const angle = random() * TAU;
      const radius = minRadius + random() * (maxRadius - minRadius);
      const flattening = 0.82 + random() * 0.3;

      positions[index * 3] = Math.cos(angle) * radius;
      positions[index * 3 + 1] = Math.sin(angle) * radius * flattening;
      positions[index * 3 + 2] = minZ + random() * (maxZ - minZ);
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));

    const points = new THREE.Points(
      geometry,
      new THREE.PointsMaterial({
        map: glowTexture,
        color: 0xbdf8ff,
        size,
        sizeAttenuation: true,
        transparent: true,
        opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        alphaTest: 0.02,
        toneMapped: false,
      })
    );

    root.add(points);
    return points;
  }

  const dust = createParticleField({
    count: 170,
    minRadius: 2.9,
    maxRadius: 5.5,
    minZ: -2.2,
    maxZ: 2.2,
    size: 0.045,
    opacity: 0.48,
    seed: 1701,
  });

  const stars = createParticleField({
    count: 300,
    minRadius: 5.8,
    maxRadius: 11,
    minZ: -4.8,
    maxZ: 3.2,
    size: 0.075,
    opacity: 0.42,
    seed: 2702,
  });

  /* ----------------------------------------------------------------------
     Pointer interaction
     ---------------------------------------------------------------------- */

  function onPointerMove(event) {
    if (!active) return;
    pointerTargetX = Math.max(-1, Math.min(1, (event.clientX / window.innerWidth) * 2 - 1));
    pointerTargetY = Math.max(-1, Math.min(1, (event.clientY / window.innerHeight) * 2 - 1));
  }

  function resetPointer() {
    pointerTargetX = 0;
    pointerTargetY = 0;
  }

  function onPointerDown(event) {
    if (!active || event.target !== canvas) return;
    if (event.button !== undefined && event.button !== 0) return;
    pulseStart = elapsed;
    pulse.visible = true;
  }

  function onPointerUp(event) {
    if (event.pointerType === "touch") resetPointer();
  }

  window.addEventListener("pointermove", onPointerMove, { passive: true });
  window.addEventListener("pointerdown", onPointerDown, { passive: true });
  window.addEventListener("pointerup", onPointerUp, { passive: true });
  window.addEventListener("blur", resetPointer);
  document.addEventListener("mouseleave", resetPointer);

  /* ----------------------------------------------------------------------
     Layout and rendering
     ---------------------------------------------------------------------- */

  function resizeCanvas() {
    const width = canvas.clientWidth || window.innerWidth;
    const height = canvas.clientHeight || window.innerHeight;
    if (!width || !height) return;

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);

    const aspect = width / height;
    camera.aspect = aspect;
    camera.position.z = EXTENT / (Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * Math.min(1, aspect));
    camera.position.x = 0;
    camera.position.y = 0;
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();

    if (!active || reduced) renderFrame();
  }

  function renderFrame() {
    renderer.render(scene, camera);

    if (!firstFrameSeen) {
      firstFrameSeen = true;
      if (typeof options.onFirstFrame === "function") options.onFirstFrame();
    }
  }

  function update(dt) {
    const smoothing = 1 - Math.exp(-dt * 3.4);
    pointerX += (pointerTargetX - pointerX) * smoothing;
    pointerY += (pointerTargetY - pointerY) * smoothing;

    root.rotation.x = -pointerY * 0.17;
    root.rotation.y = -pointerX * 0.25;

    for (const spinner of spinners) {
      spinner.object.rotation.z += spinner.speed * dt;
    }

    dust.rotation.z += dt * 0.007;
    stars.rotation.z -= dt * 0.004;

    const breath = 1 + Math.sin(elapsed * 1.55) * 0.045;
    coreHalo.scale.setScalar(4.2 * breath);
    coreHot.scale.setScalar(1.8 * (0.98 + Math.sin(elapsed * 2.1 + 0.7) * 0.035));
    auraInner.material.opacity = 0.38 + Math.sin(elapsed * 0.9) * 0.035;
    auraOuter.material.opacity = 0.5 + Math.sin(elapsed * 0.7 + 1.2) * 0.04;
    halo.material.opacity = 0.22 + Math.sin(elapsed * 1.1 + 2.2) * 0.025;

    if (pulseStart >= 0) {
      const progress = (elapsed - pulseStart) / 1.2;
      if (progress >= 1) {
        pulseStart = -1;
        pulse.visible = false;
        pulse.material.opacity = 0;
      } else {
        const eased = 1 - Math.pow(1 - progress, 3);
        pulse.scale.setScalar(1 + eased * 4.6);
        pulse.material.opacity = 0.48 * Math.pow(1 - progress, 2);
      }
    }
  }

  function loop(now) {
    if (!active) return;
    rafId = window.requestAnimationFrame(loop);

    const delta = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;
    elapsed += delta;

    update(delta);
    renderFrame();
  }

  function start() {
    if (active) return;
    active = true;
    resizeCanvas();
    resetPointer();

    if (reduced) {
      renderFrame();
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
    elapsed = 0;
    pointerX = 0;
    pointerY = 0;
    pointerTargetX = 0;
    pointerTargetY = 0;
    pulseStart = -1;
    pulse.visible = false;
    root.rotation.x = 0;
    root.rotation.y = 0;

    for (const spinner of spinners) spinner.object.rotation.z = 0;

    if (active && reduced) renderFrame();
  }

  function setReducedMotion(value) {
    if (reduced === value) return;
    reduced = value;

    if (!active) return;

    if (value) {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      renderFrame();
    } else if (!rafId) {
      lastTime = window.performance.now();
      rafId = window.requestAnimationFrame(loop);
    }
  }

  window.addEventListener("resize", resizeCanvas, { passive: true });

  /* First frame ------------------------------------------------------------ */

  resizeCanvas();
  renderFrame();

  return {
    start,
    stop,
    reset,
    setReducedMotion,
    get active() {
      return active;
    },
  };
}
