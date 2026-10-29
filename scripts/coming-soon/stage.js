// The film prosophic.com shows while the app is coming (the owner, 24 October 2026): about nineteen seconds of theatre
// in 3D that plays by itself and stays on its last scene. Darkness; a spotlight on a bare stage; the stage lights come
// up on a forest at sunrise; thunder, and a gust that turns falling leaves into old newspaper; the scraps whirl into a
// vortex; a beat of stillness, then they burst; out of the light rises an iPhone 11, which turns to show the logo on its
// screen, glides to one side, and "Coming Soon to iOS and Android" comes up beside it. No controls of any kind. The
// music (sound.js) comes in at the first touch, click or key, since browsers allow no sound before that.
//
// Bundled with the parts of Three.js it uses by scripts/coming-soon.mjs. `?at=12.9` shows one moment, held (for
// checking it); a device that asks for less motion is shown the last scene, still.
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

import { soundtrack } from "./sound.js";

/** When each thing happens, in seconds from the start. */
export const MOMENTS = {
  rumble: 1.0,
  spotlight: 1.8,
  lights: [3.0, 3.6, 4.2, 4.8],
  thunder: 6.5,
  gust: 7.0,
  vortex: 9.5,
  freeze: 12.45,
  boom: 12.8,
  rise: 13.6,
  hit: 14.2,
  face: 16.0,
  shimmer: 16.6,
  glide: 17.0,
  text: 17.6,
  badges: 18.1,
  settled: 18.6,
};
const M = MOMENTS;
/** A moment long after everything has settled: the last scene. */
const LAST = 40;
const CENTRE = new THREE.Vector3(0, 2.4, 0);

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (x) => {
  x = clamp01(x);
  return x * x * (3 - 2 * x);
};
const ramp = (t, a, b) => smooth((t - a) / (b - a));
const mix = (a, b, k) => a + (b - a) * k;
const rand = (a, b) => a + Math.random() * (b - a);
const later = (ms) => new Promise((done) => setTimeout(done, ms));

// (the end of every shader: the renderer's tone mapping and colour space)
const FINISH = "#include <tonemapping_fragment>\n#include <colorspace_fragment>";

async function main() {
  const root = document.documentElement;
  const canvas = document.querySelector("canvas.stage");
  const params = new URLSearchParams(location.search);
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const fixed = params.has("at") ? Number(params.get("at")) || 0 : calm ? LAST : null;

  // ---- how much this device can draw: fewer of everything on a small or slow one
  const cores = navigator.hardwareConcurrency || 4;
  const memory = navigator.deviceMemory || 8;
  let tier = cores <= 4 || memory <= 4 ? 0 : Math.min(innerWidth, innerHeight) < 600 ? 1 : 2;
  if (params.has("tier")) tier = Math.max(0, Math.min(2, Number(params.get("tier")) || 0));
  const Q = [
    { dpr: 1, sheets: 220, trees: 80, dust: 160, embers: 110, mist: 8, land: 90, shadows: false, aa: false },
    { dpr: 1.5, sheets: 380, trees: 120, dust: 300, embers: 180, mist: 12, land: 130, shadows: false, aa: true },
    { dpr: 2, sheets: 640, trees: 170, dust: 520, embers: 280, mist: 16, land: 160, shadows: true, aa: true },
  ][tier];

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: Q.aa, powerPreference: "high-performance" });
  } catch {
    // (no 3D on this device: the last scene's words, with the logo in place of the phone)
    root.classList.add("flat", "show-text", "show-badges", "show-foot");
    return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, Q.dpr));
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.9;
  renderer.shadowMap.enabled = Q.shadows;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000000);
  scene.fog = new THREE.FogExp2(0x000000, 0.011);
  // (the lens: 38 degrees high on a wide screen; a tall, narrow one sees at least as wide as a square one would, so that
  // a phone is not shown a sliver of the stage)
  const fieldOfView = (aspect) => Math.max(38, (2 * Math.atan(Math.tan((38 * Math.PI) / 360) / aspect) * 180) / Math.PI);
  const camera = new THREE.PerspectiveCamera(fieldOfView(innerWidth / innerHeight), innerWidth / innerHeight, 0.05, 700);

  // ---- pictures made here: a soft glow, a wisp of fog
  function painted(w, h, paint) {
    const sheet = document.createElement("canvas");
    sheet.width = w;
    sheet.height = h;
    paint(sheet.getContext("2d"), w, h);
    const texture = new THREE.CanvasTexture(sheet);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }
  const glow = painted(128, 128, (g) => {
    const light = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    light.addColorStop(0, "rgba(255,255,255,1)");
    light.addColorStop(0.3, "rgba(255,255,255,0.45)");
    light.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = light;
    g.fillRect(0, 0, 128, 128);
  });
  const wisp = painted(256, 256, (g) => {
    for (let i = 0; i < 28; i++) {
      const x = rand(50, 206);
      const y = rand(80, 176);
      const r = rand(28, 70);
      const blob = g.createRadialGradient(x, y, 0, x, y, r);
      blob.addColorStop(0, "rgba(255,255,255,0.2)");
      blob.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = blob;
      g.fillRect(0, 0, 256, 256);
    }
  });
  const additive = (map, colour) => new THREE.SpriteMaterial({ map, color: colour, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });

  // ---- the stage, and the land around it
  const floor = new THREE.Mesh(new THREE.CircleGeometry(7.5, 72), new THREE.MeshStandardMaterial({ color: 0x0d0c0b, roughness: 0.38, metalness: 0.2 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0.012;
  floor.receiveShadow = true;
  scene.add(floor);

  const ground = (x, z) => {
    const r = Math.hypot(x, z);
    const behind = z < 0 ? 1 : 0.6;
    return smooth((r - 8) / 14) * behind * (1.5 + Math.sin(x * 0.11) * 1.1 + Math.sin(z * 0.15 + 1.3) * 0.9 + Math.sin((x - z) * 0.05) * 1.5) + Math.max(0, -z - 20) * 0.08;
  };
  const landShape = new THREE.PlaneGeometry(240, 240, Q.land, Q.land);
  landShape.rotateX(-Math.PI / 2);
  const lp = landShape.attributes.position;
  for (let i = 0; i < lp.count; i++) lp.setY(i, ground(lp.getX(i), lp.getZ(i)));
  landShape.computeVertexNormals();
  const land = new THREE.Mesh(landShape, new THREE.MeshStandardMaterial({ color: 0x2c4627, roughness: 1 }));
  land.receiveShadow = Q.shadows;
  scene.add(land);

  // (hills far off: flat ridges, coloured by the haze of the morning)
  const ridges = [
    [-75, 12, 2, [0.12, 0.17, 0.13]],
    [-115, 20, 4, [0.3, 0.25, 0.27]],
  ].map(([z, height, base, haze]) => {
    const outline = new THREE.Shape();
    outline.moveTo(-280, -20);
    for (let x = -280; x <= 280; x += 6) outline.lineTo(x, base + height * (0.55 + 0.25 * Math.sin(x * 0.021 + z) + 0.2 * Math.sin(x * 0.057 + z * 2)));
    outline.lineTo(280, -20);
    const mesh = new THREE.Mesh(new THREE.ShapeGeometry(outline), new THREE.MeshBasicMaterial({ color: 0x000000 }));
    mesh.position.z = z;
    scene.add(mesh);
    return { mesh, haze };
  });

  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(400, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { uDawn: { value: 0 } },
      vertexShader: "varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `
        uniform float uDawn; varying vec3 vDir;
        void main() {
          float h = vDir.y;
          vec3 horizon = vec3(1.0, 0.5, 0.2);
          vec3 col = mix(horizon, vec3(0.42, 0.2, 0.22), smoothstep(0.0, 0.16, h));
          col = mix(col, vec3(0.02, 0.035, 0.09), smoothstep(0.12, 0.55, h));
          col = mix(col, horizon * 0.45, smoothstep(0.0, -0.1, h));
          float d = max(dot(normalize(vDir), normalize(vec3(0.0, 0.04, -1.0))), 0.0);
          col += vec3(1.0, 0.7, 0.4) * (pow(d, 300.0) * 3.0 + pow(d, 24.0) * 0.35 + pow(d, 4.0) * 0.08);
          gl_FragColor = vec4(col * uDawn, 1.0);
          ${FINISH}
        }`,
    }),
  );
  sky.renderOrder = -1;
  scene.add(sky);

  // ---- the trees: firs and broadleaves, all round the stage but for the view across it from the front
  const firCone = new THREE.ConeGeometry(0.62, 2.4, 7).translate(0, 1.55, 0);
  const firTrunk = new THREE.CylinderGeometry(0.08, 0.12, 0.5, 5).translate(0, 0.25, 0);
  const crown = new THREE.IcosahedronGeometry(0.95, 1).scale(0.95, 1.08, 0.95).translate(0, 2.05, 0);
  const trunk = new THREE.CylinderGeometry(0.1, 0.15, 1.4, 5).translate(0, 0.7, 0);
  const foliage = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92 });
  const bark = new THREE.MeshStandardMaterial({ color: 0x3a2a1c, roughness: 1 });
  const trees = [];
  while (trees.length < Q.trees) {
    const r = rand(8.5, 36);
    const a = rand(0, Math.PI * 2);
    const x = Math.sin(a) * r;
    const z = Math.cos(a) * r;
    if (Math.abs(a - Math.PI * 2 * Math.round(a / (Math.PI * 2))) < 0.75 && r < 22) continue;
    trees.push({ x, z, y: ground(x, z), size: rand(0.75, 1.35) * (r > 20 ? 1.3 : 1), turn: rand(0, 6.28), fir: Math.random() < 0.58, phase: rand(0, 6.28) });
  }
  const firs = trees.filter((tree) => tree.fir);
  const broad = trees.filter((tree) => !tree.fir);
  const groves = [
    [new THREE.InstancedMesh(firCone, foliage, firs.length), firs, true],
    [new THREE.InstancedMesh(firTrunk, bark, firs.length), firs, false],
    [new THREE.InstancedMesh(crown, foliage, broad.length), broad, true],
    [new THREE.InstancedMesh(trunk, bark, broad.length), broad, false],
  ];
  const tint = new THREE.Color();
  for (const [mesh, list, green] of groves) {
    if (green) list.forEach((_, i) => mesh.setColorAt(i, tint.setHSL(rand(0.24, 0.33), rand(0.35, 0.55), rand(0.12, 0.22))));
    scene.add(mesh);
  }
  const tree = new THREE.Object3D();
  tree.rotation.order = "ZYX";
  function placeTrees(lean) {
    for (const [mesh, list] of groves) {
      list.forEach((one, i) => {
        tree.position.set(one.x, one.y, one.z);
        tree.rotation.set(0, one.turn, lean(one));
        tree.scale.setScalar(one.size);
        tree.updateMatrix();
        mesh.setMatrixAt(i, tree.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
  placeTrees(() => 0);
  let swaying = false;

  const mists = [];
  for (let i = 0; i < Q.mist; i++) {
    const sprite = new THREE.Sprite(additive(wisp, 0xffd9b0));
    const r = rand(10, 30);
    const a = rand(Math.PI * 0.55, Math.PI * 1.45);
    sprite.position.set(Math.sin(a) * r, rand(0.6, 2.8) + ground(Math.sin(a) * r, Math.cos(a) * r) * 0.6, Math.cos(a) * r);
    sprite.scale.set(rand(12, 20), rand(3.5, 6), 1);
    mists.push({ sprite, x: sprite.position.x, drift: rand(0.2, 0.6), phase: rand(0, 6) });
    scene.add(sprite);
  }

  // ---- the lights: spotlights with their beams seen in the air, the morning, the gold of the vortex
  const beamShader = {
    vertexShader: `
      varying vec3 vNormal; varying vec3 vView; varying vec3 vWorld;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        vec4 view = viewMatrix * world;
        vView = view.xyz;
        vNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: `
      uniform vec3 uColor; uniform float uPower; uniform vec3 uApex; uniform float uLength;
      varying vec3 vNormal; varying vec3 vView; varying vec3 vWorld;
      void main() {
        float along = clamp(distance(vWorld, uApex) / uLength, 0.0, 1.0);
        float face = abs(dot(normalize(vNormal), normalize(-vView)));
        float a = uPower * pow(face, 2.2) * (1.0 - along) * smoothstep(0.0, 0.06, along);
        gl_FragColor = vec4(uColor * a, 1.0);
        ${FINISH}
      }`,
  };
  const down = new THREE.Vector3(0, -1, 0);
  function spotlight(colour, from, to, angle, penumbra) {
    const light = new THREE.SpotLight(colour, 0, 0, angle, penumbra, 0);
    light.position.copy(from);
    light.target.position.copy(to);
    scene.add(light, light.target);
    const length = from.distanceTo(to) * 1.15;
    const shape = new THREE.ConeGeometry(Math.tan(angle) * length * 0.9, length, 48, 1, true).translate(0, -length / 2, 0);
    const material = new THREE.ShaderMaterial({
      ...beamShader,
      uniforms: { uColor: { value: new THREE.Color(colour) }, uPower: { value: 0 }, uApex: { value: from.clone() }, uLength: { value: length } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: false,
    });
    const beam = new THREE.Mesh(shape, material);
    beam.position.copy(from);
    const aim = (target) => {
      light.target.position.copy(target);
      beam.quaternion.setFromUnitVectors(down, target.clone().sub(from).normalize());
    };
    aim(to);
    scene.add(beam);
    return { light, beam, material, aim };
  }
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const main = spotlight(0xfff0d8, V(0, 11, 2.2), V(0, 0, 0), 0.3, 0.45);
  main.light.castShadow = Q.shadows;
  main.light.shadow.mapSize.set(1024, 1024);
  main.light.shadow.bias = -0.0004;
  const stageLights = [
    spotlight(0xffb36a, V(-9, 9, 5), V(-6, 1, -9), 0.42, 0.7),
    spotlight(0xffc98f, V(9, 9, 5), V(6, 1, -9), 0.42, 0.7),
    spotlight(0xff9f5a, V(-5, 10, -2), V(-12, 2, -18), 0.45, 0.7),
    spotlight(0xffd2a0, V(5, 10, -2), V(12, 2, -18), 0.45, 0.7),
  ];
  const beams = [spotlight(0xffd9a8, V(-5, 10, -4.5), V(1.4, 0, -3.2), 0.09, 0.5), spotlight(0xffe6c4, V(5, 10, -4.5), V(-1.4, 0, -3.2), 0.09, 0.5)];
  const key = spotlight(0xffe2b4, V(-2.8, 5.5, 5), V(0, 1.45, 0), 0.32, 0.75);
  const rim = spotlight(0xbcd2ff, V(2.6, 3.6, -3.6), V(0, 1.45, 0), 0.35, 0.8);
  const hemi = new THREE.HemisphereLight(0xffcf9e, 0x1a2414, 0);
  const sun = new THREE.DirectionalLight(0xffa860, 0);
  sun.position.set(0, 7, -60);
  const gold = new THREE.PointLight(0xffb84d, 0, 16, 1.6);
  gold.position.copy(CENTRE);
  scene.add(hemi, sun, gold, new THREE.AmbientLight(0xffffff, 0.02));
  const heart = new THREE.Sprite(additive(glow, 0xffc874));
  const burst = new THREE.Sprite(additive(glow, 0xffe2b0));
  burst.position.copy(CENTRE);
  scene.add(heart, burst);

  // ---- dust in the spotlight, fog along the floor, embers
  const pointShader = (body, colour) => ({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
    vertexShader: `
      uniform float uTime; uniform float uScale; uniform float uDt; attribute float aPhase; varying float vAlpha;
      void main() {
        ${body}
        vec4 view = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * view;
        gl_PointSize = uScale * size / -view.z;
      }`,
    fragmentShader: `
      uniform sampler2D uMap; uniform float uPower; varying float vAlpha;
      void main() {
        float a = texture2D(uMap, gl_PointCoord).a * vAlpha * uPower;
        gl_FragColor = vec4(${colour} * a, 1.0);
        ${FINISH}
      }`,
  });
  const scale = () => renderer.getPixelRatio() * innerHeight * 0.5;
  function cloudOf(count, fill, body, colour) {
    const shape = new THREE.BufferGeometry();
    const position = new Float32Array(count * 3);
    const phase = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      position.set(fill(), i * 3);
      phase[i] = rand(0, 100);
    }
    shape.setAttribute("position", new THREE.BufferAttribute(position, 3));
    shape.setAttribute("aPhase", new THREE.BufferAttribute(phase, 1));
    const material = new THREE.ShaderMaterial({ ...pointShader(body, colour), uniforms: { uTime: { value: 0 }, uScale: { value: scale() }, uDt: { value: -1 }, uPower: { value: 0 }, uMap: { value: glow } } });
    const points = new THREE.Points(shape, material);
    points.frustumCulled = false;
    scene.add(points);
    return material;
  }
  const dust = cloudOf(
    Q.dust,
    () => {
      const r = Math.sqrt(Math.random()) * 1.7;
      const a = rand(0, 6.28);
      return [Math.cos(a) * r, rand(0, 8), Math.sin(a) * r + 0.3];
    },
    `vec3 p = position;
     p.y = mod(p.y + uTime * (0.05 + fract(aPhase) * 0.06), 8.0);
     p.x += sin(uTime * 0.31 + aPhase) * 0.12;
     p.z += cos(uTime * 0.27 + aPhase * 1.3) * 0.12;
     float size = 0.022;
     vAlpha = (1.0 - p.y / 9.0) * (0.45 + 0.55 * sin(uTime * 1.7 + aPhase * 7.0));`,
    "vec3(1.0, 0.93, 0.82)",
  );
  const sparks = cloudOf(
    Q.embers,
    () => {
      const v = new THREE.Vector3(rand(-1, 1), rand(-0.6, 1), rand(-1, 1)).normalize();
      return [v.x, v.y, v.z];
    },
    `float dt = max(uDt, 0.0);
     float speed = 4.0 + fract(aPhase * 1.7) * 9.0;
     vec3 p = vec3(0.0, 2.4, 0.0) + position * speed * (1.0 - exp(-1.5 * dt)) / 1.5;
     p += vec3(sin(dt * 0.7 + aPhase) * 0.35, -0.32 * dt, cos(dt * 0.6 + aPhase) * 0.35);
     float life = 4.0 + fract(aPhase) * 4.0;
     float size = 0.05 + 0.03 * fract(aPhase * 3.1);
     vAlpha = step(0.0, uDt) * (1.0 - smoothstep(life * 0.5, life, dt)) * (0.6 + 0.4 * sin(dt * 9.0 + aPhase * 5.0));`,
    "vec3(1.0, 0.6, 0.2)",
  );
  const embers = cloudOf(
    Math.round(Q.embers * 0.6),
    () => [rand(-7, 7), rand(0, 7), rand(-5, 3)],
    `vec3 p = position;
     p.y = 0.2 + mod(p.y - uTime * (0.18 + fract(aPhase) * 0.2), 7.0);
     p.x += sin(uTime * 0.5 + aPhase) * 0.4;
     p.z += cos(uTime * 0.4 + aPhase) * 0.3;
     float size = 0.045 + 0.025 * fract(aPhase * 2.3);
     vAlpha = (0.5 + 0.5 * sin(uTime * 3.0 + aPhase * 11.0)) * smoothstep(0.2, 1.2, p.y);`,
    "vec3(1.0, 0.62, 0.24)",
  );
  const floorFog = [];
  for (let i = 0; i < (tier ? 7 : 4); i++) {
    const sprite = new THREE.Sprite(additive(wisp, 0xfff1dd));
    sprite.position.set(rand(-2.4, 2.4), 0.35, rand(-2, 2));
    sprite.scale.set(rand(5, 7.5), rand(1.4, 2.2), 1);
    floorFog.push({ sprite, x: sprite.position.x, drift: rand(0.15, 0.4), phase: rand(0, 6) });
    scene.add(sprite);
  }

  // ---- the leaves and the newspaper they become: one sheet of pictures, drawn here
  await Promise.race([document.fonts && document.fonts.load ? document.fonts.load("800 30px Fraunces") : Promise.resolve(), later(1500)]).catch(() => {});
  const EDITIONS = ["Morning Edition", "Late Edition", "Extra", "Local News", "Special Report", "City Desk", "The Herald", "Weather", "Letters", "Sunday Edition", "Final Edition", "Evening News"];
  const atlas = painted(1024, 1024, (g) => {
    const C = 256;
    [["#a8c94f", "#5f8f2e"], ["#e2bd45", "#b07d2a"], ["#d98a3a", "#9c4f22"], ["#8fbf4a", "#4d7d2c"]].forEach(([light, dark], i) => {
      g.save();
      g.translate(i * C + C / 2, C / 2);
      g.rotate(-0.6);
      const fill = g.createLinearGradient(0, -100, 0, 100);
      fill.addColorStop(0, light);
      fill.addColorStop(1, dark);
      g.fillStyle = fill;
      g.beginPath();
      g.moveTo(0, -104);
      g.bezierCurveTo(70, -60, 66, 60, 0, 108);
      g.bezierCurveTo(-66, 60, -70, -60, 0, -104);
      g.fill();
      g.strokeStyle = "rgba(255,250,220,0.45)";
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(0, -96);
      g.lineTo(0, 120);
      g.stroke();
      g.lineWidth = 1.5;
      for (let k = -3; k <= 3; k++) {
        if (!k) continue;
        g.beginPath();
        g.moveTo(0, k * 22);
        g.quadraticCurveTo(Math.sign(k) * 24, k * 22 - 18, Math.sign(k) * 44, k * 22 - 30);
        g.stroke();
      }
      g.restore();
    });
    EDITIONS.forEach((words, j) => {
      const cell = 4 + j;
      const x0 = (cell % 4) * C;
      const y0 = Math.floor(cell / 4) * C;
      const edge = (ax, ay, bx, by, steps) => {
        for (let s = 1; s <= steps; s++) g.lineTo(ax + ((bx - ax) * s) / steps + rand(-5, 5), ay + ((by - ay) * s) / steps + rand(-5, 5));
      };
      g.save();
      g.beginPath();
      g.moveTo(x0 + 16, y0 + 44);
      edge(x0 + 16, y0 + 44, x0 + 240, y0 + 40, 9);
      edge(x0 + 240, y0 + 40, x0 + 238, y0 + 214, 7);
      edge(x0 + 238, y0 + 214, x0 + 18, y0 + 218, 9);
      edge(x0 + 18, y0 + 218, x0 + 16, y0 + 44, 7);
      const paper = g.createLinearGradient(x0, y0 + 40, x0 + C, y0 + 218);
      paper.addColorStop(0, "#efe5cc");
      paper.addColorStop(1, j % 2 ? "#d9c99f" : "#e3d5b0");
      g.fillStyle = paper;
      g.fill();
      g.clip();
      g.fillStyle = "rgba(60,50,38,0.62)";
      g.font = "800 30px Fraunces, Georgia, serif";
      g.textBaseline = "alphabetic";
      g.fillText(words, x0 + 28, y0 + 84, 200);
      g.fillStyle = "rgba(60,50,38,0.4)";
      g.fillRect(x0 + 28, y0 + 96, 200, 2);
      g.fillStyle = "rgba(70,60,46,0.24)";
      for (let col = 0; col < 3; col++) {
        for (let row = 0; row < 8; row++) {
          if (col === 2 && j % 3 === 0 && row < 4) continue;
          g.fillRect(x0 + 28 + col * 68, y0 + 110 + row * 12, 60 - (row === 7 ? 22 : 0), 4);
        }
      }
      if (j % 3 === 0) {
        g.fillStyle = "rgba(70,60,46,0.18)";
        g.fillRect(x0 + 164, y0 + 110, 60, 44);
      }
      const stain = g.createRadialGradient(x0 + rand(60, 200), y0 + rand(90, 190), 0, x0 + 128, y0 + 128, 140);
      stain.addColorStop(0, "rgba(120,90,40,0.12)");
      stain.addColorStop(1, "rgba(120,90,40,0)");
      g.fillStyle = stain;
      g.fillRect(x0, y0, C, C);
      g.restore();
    });
  });
  atlas.anisotropy = 4;
  const N = Q.sheets;
  const sheetShape = new THREE.PlaneGeometry(1, 1);
  const leafCells = new Float32Array(N * 4);
  const paperCells = new Float32Array(N * 4);
  const isPaper = new Float32Array(N);
  const cell = (k) => [(k % 4) / 4, 1 - (Math.floor(k / 4) + 1) / 4, 0.25, 0.25];
  for (let i = 0; i < N; i++) {
    leafCells.set(cell(i % 4), i * 4);
    paperCells.set(cell(4 + (i % 12)), i * 4);
  }
  sheetShape.setAttribute("aLeaf", new THREE.InstancedBufferAttribute(leafCells, 4));
  sheetShape.setAttribute("aPaper", new THREE.InstancedBufferAttribute(paperCells, 4));
  const paperFlag = new THREE.InstancedBufferAttribute(isPaper, 1);
  paperFlag.setUsage(THREE.DynamicDrawUsage);
  sheetShape.setAttribute("aIsPaper", paperFlag);
  const sheetMaterial = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    fog: false,
    uniforms: { uAtlas: { value: atlas }, uLight: { value: new THREE.Color(0, 0, 0) }, uGold: { value: 0 }, uGoldAt: { value: CENTRE.clone() }, uKeyDir: { value: new THREE.Vector3(0.3, 0.8, 0.5).normalize() } },
    vertexShader: `
      attribute vec4 aLeaf; attribute vec4 aPaper; attribute float aIsPaper;
      uniform vec3 uKeyDir;
      varying vec2 vUv; varying float vLight; varying vec3 vWorld;
      void main() {
        vec4 rect = mix(aLeaf, aPaper, aIsPaper);
        vUv = rect.xy + uv * rect.zw;
        mat4 m = modelMatrix * instanceMatrix;
        vec4 world = m * vec4(position, 1.0);
        vWorld = world.xyz;
        vec3 n = normalize(mat3(m) * vec3(0.0, 0.0, 1.0));
        vLight = 0.4 + 0.6 * abs(dot(n, uKeyDir));
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: `
      uniform sampler2D uAtlas; uniform vec3 uLight; uniform float uGold; uniform vec3 uGoldAt;
      varying vec2 vUv; varying float vLight; varying vec3 vWorld;
      void main() {
        vec4 c = texture2D(uAtlas, vUv);
        if (c.a < 0.45) discard;
        float d = distance(vWorld, uGoldAt);
        vec3 lit = uLight * vLight + vec3(1.0, 0.68, 0.28) * uGold / (1.0 + d * d * 0.35);
        gl_FragColor = vec4(c.rgb * lit, 1.0);
        ${FINISH}
      }`,
  });
  const sheets = new THREE.InstancedMesh(sheetShape, sheetMaterial, N);
  sheets.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  sheets.frustumCulled = false;
  scene.add(sheets);
  const flight = [];
  for (let i = 0; i < N; i++) {
    const origin = V(rand(-14, 14), rand(2, 6.5), rand(-15, -4));
    const velocity = V(rand(-4.5, 4.5), rand(0.4, 4), 10).sub(origin).normalize().multiplyScalar(rand(3.6, 6.8));
    velocity.x += 1.2;
    const start = M.gust + rand(-0.15, 1.7);
    flight.push({
      origin,
      velocity,
      start,
      turn: start + rand(0.35, 0.8),
      size: rand(0.17, 0.26),
      spin: [rand(-3, 3), rand(-3, 3), rand(-3, 3)],
      flutter: rand(3, 6),
      phase: rand(0, 6.28),
      height: 0.1 + Math.random() ** 1.35 * 5.6,
      angle: rand(0, 6.28),
      wide: rand(0.82, 1.18),
      join: M.vortex - 0.4 + rand(0, 1.0),
      fling: rand(7, 16),
      jitter: V(rand(-0.35, 0.35), rand(-0.2, 0.45), rand(-0.35, 0.35)),
    });
  }
  const sheet = new THREE.Object3D();
  const free = new THREE.Vector3();
  const slot = new THREE.Vector3();
  const away = new THREE.Vector3();
  function inVortex(p, t, target) {
    const k = ramp(t, M.vortex, M.freeze);
    const h = p.height * (0.85 + 0.2 * k);
    const radius = (0.32 + 0.4 * h) * p.wide * (1 - 0.12 * k);
    const dt = t - M.vortex;
    const a = p.angle + (3.3 - 0.3 * h) * (dt + (0.35 * dt * dt) / 3);
    target.set(Math.sin(a) * radius, h + 0.12 * Math.sin(t * 2.6 + p.angle), Math.cos(a) * radius);
    return a;
  }
  function placeSheets(t) {
    const tm = t >= M.freeze && t < M.boom ? M.freeze : t;   // (the beat of stillness: everything held)
    let changed = false;
    for (let i = 0; i < N; i++) {
      const p = flight[i];
      let size = p.size;
      if (tm < p.start || tm > M.boom + 3) {
        sheet.position.set(0, -50, 0);
        size = 0;
      } else if (tm < M.boom) {
        const dt = tm - p.start;
        free.copy(p.origin).addScaledVector(p.velocity, dt);
        free.y += Math.sin(dt * 2.2 + p.phase) * 0.25 - 0.18 * dt * dt;
        let rx = p.phase + p.spin[0] * dt;
        let ry = p.spin[1] * dt;
        let rz = p.spin[2] * dt + Math.sin(dt * p.flutter) * 0.6;
        // (a leaf folds into a scrap of newspaper: squeezed to nothing, and back as paper)
        const fold = ramp(tm, p.turn - 0.16, p.turn + 0.16);
        const paper = tm >= p.turn ? 1 : 0;
        if (isPaper[i] !== paper) {
          isPaper[i] = paper;
          changed = true;
        }
        const k = smooth((tm - p.join) / 1.1);
        if (k > 0) {
          const a = inVortex(p, tm, slot);
          free.lerp(slot, k);
          rx = mix(rx, Math.sin(tm * p.flutter + p.phase) * 0.8, k);
          ry = mix(ry, a + Math.PI / 2, k);
          rz = mix(rz, 0.35 * Math.sin(tm * 1.7 + p.angle), k);
        }
        sheet.position.copy(free);
        sheet.rotation.set(rx, ry, rz);
        sheet.scale.set(size * Math.max(0.02, Math.abs(Math.cos(fold * Math.PI))), size * 0.82, size);
        sheet.updateMatrix();
        sheets.setMatrixAt(i, sheet.matrix);
        continue;
      } else {
        // the burst (all of it newspaper by now)
        if (isPaper[i] !== 1) {
          isPaper[i] = 1;
          changed = true;
        }
        const dt = tm - M.boom;
        inVortex(p, M.freeze, slot);
        away.copy(slot).sub(CENTRE).add(p.jitter).normalize();
        sheet.position.copy(slot).addScaledVector(away, (p.fling * (1 - Math.exp(-2.4 * dt))) / 2.4);
        sheet.position.y -= 0.45 * dt * dt;
        sheet.rotation.set(p.phase + dt * p.spin[0] * 4, dt * p.spin[1] * 4, dt * p.spin[2] * 4);
        size *= 1 - ramp(dt, 0.5, 2.4);
      }
      sheet.scale.set(size, size * 0.82, size);
      sheet.updateMatrix();
      sheets.setMatrixAt(i, sheet.matrix);
    }
    sheets.instanceMatrix.needsUpdate = true;
    if (changed) paperFlag.needsUpdate = true;
  }

  const ring = (opacity) => {
    const mesh = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 96), new THREE.MeshBasicMaterial({ color: 0xffd08a, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    mesh.position.copy(CENTRE);
    scene.add(mesh);
    return mesh;
  };
  const shock = [ring(0), ring(0)];

  // ---- the phone: an iPhone 11 (75.7 by 150.9 by 8.3 mm; here 1 = 10 cm), white, its glass and aluminium lit by the
  // stage. (Apple's logo is not on its back: it is theirs.)
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  const rounded = (w, h, r) => {
    const s = new THREE.Shape();
    const x = -w / 2;
    const y = -h / 2;
    s.moveTo(x + r, y);
    s.lineTo(x + w - r, y);
    s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false);
    s.lineTo(x + w, y + h - r);
    s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false);
    s.lineTo(x + r, y + h);
    s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false);
    s.lineTo(x, y + r);
    s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false);
    return s;
  };
  const panel = (w, h, r) => {
    const shape = new THREE.ShapeGeometry(rounded(w, h, r), 28);
    const pos = shape.attributes.position;
    const uv = shape.attributes.uv;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / w + 0.5, pos.getY(i) / h + 0.5);
    return shape;
  };
  const glass = (colour, roughness, extra = {}) => new THREE.MeshPhysicalMaterial({ color: colour, metalness: 0, roughness, clearcoat: 1, clearcoatRoughness: 0.03, envMap: room, envMapIntensity: 0.6, ...extra });
  const aluminium = new THREE.MeshPhysicalMaterial({ color: 0xc9c9cd, metalness: 1, roughness: 0.3, envMap: room, envMapIntensity: 0.6 });
  const W = 0.757;
  const H = 1.509;
  const D = 0.083;
  const bevel = 0.02;
  const lip = 0.033;
  const inW = W - 2 * bevel;
  const inH = H - 2 * bevel;
  const inR = 0.11 - bevel;
  const phone = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.ExtrudeGeometry(rounded(inW, inH, inR), { depth: D - 2 * lip, bevelEnabled: true, bevelThickness: lip, bevelSize: bevel, bevelSegments: 10, curveSegments: 28 }).translate(0, 0, -(D - 2 * lip) / 2),
    aluminium,
  );
  body.castShadow = Q.shadows;
  phone.add(body);
  const front = new THREE.Mesh(panel(inW - 0.002, inH - 0.002, inR - 0.001), glass(0x020203, 0.06, { envMapIntensity: 0.12 }));
  front.position.z = D / 2 + 0.0006;
  const back = new THREE.Mesh(panel(inW - 0.002, inH - 0.002, inR - 0.001), glass(0xd6d5d1, 0.18, { envMapIntensity: 0.35 }));
  back.position.z = -D / 2 - 0.0006;
  back.rotation.y = Math.PI;
  phone.add(front, back);
  // the screen: off, then the logo alone on a dark ground, under the notch
  const screenW = inW - 0.088;
  const screenH = inH - 0.088;
  const display = document.createElement("canvas");
  display.width = 512;
  display.height = Math.round((512 * screenH) / screenW);
  const shown = new THREE.CanvasTexture(display);
  shown.colorSpace = THREE.SRGBColorSpace;
  shown.anisotropy = 4;
  const paintScreen = (logo) => {
    const g = display.getContext("2d");
    const w = display.width;
    const h = display.height;
    const ground = g.createRadialGradient(w / 2, h * 0.47, 0, w / 2, h * 0.47, h * 0.62);
    ground.addColorStop(0, "#0f2418");
    ground.addColorStop(1, "#040705");
    g.fillStyle = ground;
    g.fillRect(0, 0, w, h);
    if (logo) {
      const halo = g.createRadialGradient(w / 2, h * 0.47, 0, w / 2, h * 0.47, w * 0.42);
      halo.addColorStop(0, "rgba(40,200,120,0.28)");
      halo.addColorStop(1, "rgba(40,200,120,0)");
      g.fillStyle = halo;
      g.fillRect(0, 0, w, h);
      const s = w * 0.42;
      g.drawImage(logo, (w - s) / 2, h * 0.47 - s / 2, s, s);
    }
    // (the notch: the camera and speaker at the top of an iPhone 11's screen)
    const nw = w * 0.5;
    const nh = h * 0.035;
    const r = nh * 0.55;
    const x = (w - nw) / 2;
    g.fillStyle = "#000";
    g.beginPath();
    g.moveTo(x - r, 0);
    g.quadraticCurveTo(x, 0, x, r);
    g.lineTo(x, nh - r);
    g.quadraticCurveTo(x, nh, x + r, nh);
    g.lineTo(x + nw - r, nh);
    g.quadraticCurveTo(x + nw, nh, x + nw, nh - r);
    g.lineTo(x + nw, r);
    g.quadraticCurveTo(x + nw, 0, x + nw + r, 0);
    g.closePath();
    g.fill();
    shown.needsUpdate = true;
  };
  paintScreen(null);
  const logo = new Image();
  logo.src = "/logo-512.png";
  logo.decode().then(() => paintScreen(logo), () => {});
  const displayMaterial = glass(0x000000, 0.05, { emissive: 0xffffff, emissiveMap: shown, emissiveIntensity: 0, envMapIntensity: 0.1 });
  const screen = new THREE.Mesh(panel(screenW, screenH, inR - 0.04), displayMaterial);
  screen.position.z = D / 2 + 0.0012;
  const shimmer = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
    uniforms: { uSweep: { value: -1 }, uPower: { value: 0 } },
    vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `
      uniform float uSweep; uniform float uPower; varying vec2 vUv;
      void main() {
        float d = (vUv.x * 0.7 + vUv.y * 0.6) - uSweep * 1.3;
        gl_FragColor = vec4(vec3(1.0, 0.97, 0.9) * exp(-d * d * 60.0) * uPower, 1.0);
        ${FINISH}
      }`,
  });
  const shine = new THREE.Mesh(screen.geometry, shimmer);
  shine.position.z = D / 2 + 0.0018;
  phone.add(screen, shine);
  // the camera on the back: a square of frosted glass, two lenses down one side, the flash and microphone beside them
  const square = 0.29;
  const mx = inW / 2 - 0.04 - square / 2;
  const my = inH / 2 - 0.04 - square / 2;
  const bump = new THREE.Mesh(
    new THREE.ExtrudeGeometry(rounded(square - 0.01, square - 0.01, 0.06), { depth: 0.006, bevelEnabled: true, bevelThickness: 0.005, bevelSize: 0.005, bevelSegments: 4, curveSegments: 16 }).translate(0, 0, 0.005),
    new THREE.MeshPhysicalMaterial({ color: 0xe9e8e4, roughness: 0.55, envMap: room, envMapIntensity: 0.5 }),
  );
  bump.position.set(mx, my, -D / 2 - 0.0006);
  bump.rotation.y = Math.PI;
  phone.add(bump);
  const onBack = -D / 2 - 0.0166;
  const disc = (radius, depth, material, x, y, z) => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, depth, 40), material);
    mesh.rotation.x = Math.PI / 2;
    mesh.position.set(x, y, z);
    phone.add(mesh);
  };
  const ringMetal = new THREE.MeshPhysicalMaterial({ color: 0xcfd0d4, metalness: 1, roughness: 0.25, envMap: room });
  const lens = glass(0x06070b, 0.04, { iridescence: 0.6, iridescenceIOR: 1.6, envMapIntensity: 0.9 });
  for (const dy of [0.068, -0.068]) {
    disc(0.058, 0.012, ringMetal, mx + 0.068, my + dy, onBack - 0.004);
    disc(0.045, 0.004, lens, mx + 0.068, my + dy, onBack - 0.0105);
    disc(0.018, 0.002, glass(0x101830, 0.02), mx + 0.068, my + dy, onBack - 0.0128);
  }
  disc(0.019, 0.003, new THREE.MeshPhysicalMaterial({ color: 0xfff1d2, roughness: 0.35, emissive: 0x332b18 }), mx - 0.07, my + 0.07, onBack - 0.001);
  disc(0.006, 0.003, new THREE.MeshBasicMaterial({ color: 0x111111 }), mx - 0.07, my - 0.01, onBack - 0.001);
  // the buttons along the sides
  const button = (length, x, y) => {
    const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.0085, length, 4, 12), aluminium);
    mesh.position.set(x, y, 0);
    mesh.scale.z = 1.6;
    phone.add(mesh);
  };
  button(0.13, W / 2 - 0.004, 0.2);
  button(0.028, -W / 2 + 0.004, 0.44);
  button(0.062, -W / 2 + 0.004, 0.33);
  button(0.062, -W / 2 + 0.004, 0.22);
  phone.traverse((part) => {
    if (part.isMesh) part.castShadow = Q.shadows;
  });
  phone.visible = false;
  scene.add(phone);

  // ---- where the phone ends: left of the words, or above them on a narrow screen
  let last = null;
  function lastScene() {
    const aspect = innerWidth / innerHeight;
    const narrow = aspect < 0.78;
    root.classList.toggle("narrow", narrow);
    // (far enough back that the phone takes this share of the screen's height)
    const share = narrow ? 0.34 : aspect < 1.2 ? 0.42 : 0.5;
    const dist = H / share / (2 * Math.tan((fieldOfView(aspect) * Math.PI) / 360));
    const look = new THREE.PerspectiveCamera(fieldOfView(aspect), aspect, 0.05, 100);
    look.position.set(0, 1.45, dist);
    look.lookAt(0, 1.45, 0);
    look.updateMatrixWorld();
    const ray = V(narrow ? 0 : -0.46, narrow ? 0.36 : 0.01, 0.5).unproject(look).sub(look.position).normalize();
    const spot = look.position.clone().addScaledVector(ray, -look.position.z / ray.z);
    return { dist, spot, scale: 1, yaw: narrow ? 0.18 : 0.36 };
  }
  last = lastScene();

  // ---- the camera's path
  function orbit(t) {
    if (t < M.vortex) return 0;
    if (t < M.freeze) return 2.4 * smooth((t - M.vortex) / (M.freeze - M.vortex));
    if (t < M.boom) return 2.4;
    return mix(2.4, Math.PI * 2, smooth((t - M.boom) / (15.6 - M.boom)));
  }
  function placeCamera(t) {
    let x = 0;
    let y;
    let z;
    let ly;
    let lz = 0;
    if (t < M.thunder) {
      const k = ramp(t, 0.5, M.thunder);
      const up = ramp(t, M.lights[0], M.thunder);
      y = mix(1.35, 2.0, k);
      z = mix(11.5, 9.0, k);
      ly = mix(1.1, 2.3, up);
      lz = mix(0, -6, up);
    } else if (t < M.vortex) {
      const k = ramp(t, M.thunder, M.vortex);
      y = mix(2.0, 2.5, k);
      z = mix(9.0, 7.2, k);
      ly = mix(2.3, 2.6, k);
      lz = mix(-6, 0, k);
    } else if (t < 15.6) {
      const a = orbit(t);
      const k1 = ramp(t, M.vortex, M.freeze);
      const k2 = ramp(t, M.boom, 15.6);
      const r = mix(mix(7.2, 6.0, k1), 4.6, k2);
      y = mix(mix(2.5, 3.1, k1), 1.6, k2);
      x = Math.sin(a) * r;
      z = Math.cos(a) * r;
      ly = mix(2.6, 1.45, k2);
    } else {
      const k = ramp(t, 15.6, 18.4);
      y = mix(1.6, 1.45, k);
      z = mix(4.6, last.dist, k);
      ly = 1.45;
    }
    const shake = 0.035 * ramp(t, M.thunder, M.thunder + 0.2) * (1 - ramp(t, M.thunder + 1.2, M.thunder + 2.5)) + (t > M.boom ? 0.09 * Math.exp(-(t - M.boom) * 3) : 0);
    camera.position.set(x + Math.sin(t * 37) * shake, y + Math.sin(t * 29 + 1) * shake, z);
    camera.lookAt(0, ly, lz);
  }
  const still = calm || fixed !== null;
  function placePhone(t) {
    if (t < M.rise) {
      phone.visible = false;
      return;
    }
    phone.visible = true;
    const up = ramp(t, M.rise, 15.0);
    const turned = ramp(t, 14.7, M.face);
    const glide = ramp(t, M.glide, 18.3);
    const hover = still ? 0 : ramp(t, 18.0, 19.2);
    phone.position.set(mix(0, last.spot.x, glide), mix(mix(0.55, 1.45, up), last.spot.y, glide) + 0.035 * Math.sin((t - 18) * 1.3) * hover, mix(0, last.spot.z, glide));
    phone.rotation.set(0.03 * Math.sin(t * 1.1) * hover - 0.04 * (1 - up), orbit(t) + Math.PI * (1 - turned) - 0.9 * (1 - up) + last.yaw * glide, 0.02 * Math.sin(t * 0.9) * hover);
    phone.scale.setScalar(mix(0.8, 1, up) * mix(1, last.scale, glide));
  }

  // ---- the light, moment by moment
  const fogColour = new THREE.Color();
  function light(t) {
    const night = ramp(t, M.boom + 0.1, M.boom + 1.6);   // (the forest goes dark after the burst: a black stage)
    const dawn = ramp(t, 3.2, 7.5) * (1 - night);
    const thunder = t > M.thunder ? 0.25 * Math.exp(-(t - M.thunder) * 3) : 0;
    sky.material.uniforms.uDawn.value = dawn + thunder * (1 - night);
    fogColour.setRGB(0.5 * dawn, 0.33 * dawn, 0.22 * dawn);
    scene.fog.color.copy(fogColour);
    for (const { mesh, haze } of ridges) mesh.material.color.setRGB(haze[0] * dawn, haze[1] * dawn, haze[2] * dawn);
    hemi.intensity = 0.6 * ramp(t, 4.0, 7.0) * (1 - night);
    sun.intensity = 1.2 * ramp(t, 4.2, 7.5) * (1 - night);
    for (const { sprite, x, drift, phase } of mists) {
      sprite.material.opacity = 0.18 * ramp(t, 3.6, 6.5) * (1 - night);
      sprite.position.x = x + Math.sin(t * 0.1 * drift + phase) * 2;
    }
    // the spotlight: slams on, holds through the storm, then lights the phone
    let power = t < M.spotlight ? 0 : 1 + 0.25 * Math.exp(-(t - M.spotlight) * 6);
    power *= 1 - 0.4 * ramp(t, M.vortex, M.vortex + 1) * (1 - ramp(t, M.boom, M.rise));
    main.light.intensity = 2.2 * power;
    main.material.uniforms.uPower.value = 0.2 * power * (1 - 0.4 * ramp(t, M.rise, M.hit));
    main.aim(V(phone.visible ? phone.position.x : 0, 0, phone.visible ? phone.position.z : 0));
    dust.uniforms.uPower.value = 0.6 * power;
    for (const { sprite, x, drift, phase } of floorFog) {
      sprite.material.opacity = 0.15 * power;
      sprite.position.x = x + Math.sin(t * 0.2 * drift + phase) * 0.8;
    }
    stageLights.forEach((one, i) => {
      const on = ramp(t, M.lights[i], M.lights[i] + 0.8);
      const level = on * (1 - night);
      one.light.intensity = 1.4 * level;
      one.material.uniforms.uPower.value = 0.07 * level;
    });
    // (the last scene's beams: two narrow ones crossing in the dark behind the phone, swaying a little)
    beams.forEach((one, i) => {
      const lit = ramp(t, M.rise, M.text);
      const swing = still ? 0 : Math.sin(t * 0.35 + i * 2.1) * 0.5;
      one.aim(V((i ? -1.4 : 1.4) + swing, 0, -3.2));
      one.light.intensity = 0.5 * lit;
      one.material.uniforms.uPower.value = 0.3 * lit;
    });
    const lit = ramp(t, M.rise, M.hit + 0.4);
    key.light.intensity = 1.6 * lit;
    key.material.uniforms.uPower.value = 0.05 * lit;
    rim.light.intensity = 1.6 * ramp(t, M.rise + 0.4, M.hit + 1);
    rim.material.uniforms.uPower.value = 0.03 * ramp(t, M.rise + 0.4, M.hit + 1);
    if (phone.visible) {
      key.aim(phone.position);
      rim.aim(phone.position);
    }
    // the gold at the heart of the vortex, the burst, and the light the phone rises out of
    const tm = t >= M.freeze && t < M.boom ? M.freeze : t;
    const pulse = Math.pow(0.5 + 0.5 * Math.sin(2 * Math.PI * 1.15 * tm), 4);
    const whirl = ramp(tm, M.vortex - 0.3, M.vortex + 0.8) * (t < M.boom ? 1 : 0);
    const blast = t >= M.boom ? Math.exp(-(t - M.boom) * 4) : 0;
    const rising = ramp(t, M.rise - 0.2, M.rise + 0.3) * (1 - ramp(t, M.hit, M.hit + 1));
    gold.position.copy(t < M.rise ? CENTRE : V(0, 1.2, 0.4));
    gold.intensity = whirl * (1.2 + 4.5 * pulse) + 12 * blast + 2 * rising;
    sheetMaterial.uniforms.uGold.value = gold.intensity * 0.18;
    sheetMaterial.uniforms.uGoldAt.value.copy(gold.position);
    const day = 0.2 + 0.55 * ramp(t, 4, 7);
    sheetMaterial.uniforms.uLight.value.setRGB(day, day * 0.88, day * 0.75);
    heart.position.copy(t < M.rise ? CENTRE : V(0, 1.0, 0));
    heart.material.opacity = whirl * (0.18 + 0.32 * pulse) + 0.7 * rising;
    heart.scale.setScalar(t < M.rise ? 2 + pulse : 3.5);
    burst.material.opacity = 0.85 * blast;
    burst.scale.setScalar(2 + 22 * (1 - blast));
    shock.forEach((one, i) => {
      const dt = t - M.boom - i * 0.12;
      const k = clamp01(dt / (1 + i * 0.4));
      one.visible = dt > 0 && k < 1;
      one.scale.setScalar(0.2 + 16 * (1 - (1 - k) ** 3));
      one.material.opacity = 0.9 * (1 - k);
      one.quaternion.copy(camera.quaternion);
    });
    sparks.uniforms.uDt.value = t - M.boom;
    sparks.uniforms.uPower.value = t >= M.boom ? 1 : 0;
    embers.uniforms.uPower.value = 0.8 * ramp(t, M.boom + 0.8, M.boom + 3);
    for (const material of [dust, sparks, embers]) material.uniforms.uTime.value = t;
    // the screen comes on, and a shimmer crosses it
    displayMaterial.emissiveIntensity = ramp(t, M.face, M.face + 0.6);
    shimmer.uniforms.uSweep.value = mix(-0.2, 1.3, clamp01((t - M.shimmer) / 0.9));
    shimmer.uniforms.uPower.value = t > M.shimmer && t < M.shimmer + 0.9 ? 0.55 : 0;
  }

  function sway(t) {
    const gust = ramp(t, M.gust - 0.3, M.gust + 0.5) * (1 - ramp(t, M.vortex + 0.5, M.vortex + 2));
    if (gust > 0.001) {
      placeTrees((one) => -(0.07 + 0.05 * Math.sin(t * 3.1 + one.phase)) * gust * (one.fir ? 0.8 : 1));
      swaying = true;
    } else if (swaying) {
      placeTrees(() => 0);
      swaying = false;
    }
  }

  // ---- the page around it: the words, the badges, the footer, the one flash of the burst
  const flash = document.querySelector(".flash");
  function page(t) {
    root.classList.toggle("show-text", t >= M.text);
    root.classList.toggle("show-badges", t >= M.badges);
    root.classList.toggle("show-foot", t >= M.settled);
    const dt = t - M.boom;
    flash.style.opacity = dt < 0 || dt > 1.4 ? "0" : String(0.55 * (dt < 0.06 ? dt / 0.06 : Math.exp(-(dt - 0.06) * 5)));
  }

  // ---- the clock, and the sound with it
  let startedAt = null;
  let hiddenAt = null;
  const clock = () => (fixed !== null ? fixed : startedAt === null ? 0 : (performance.now() - startedAt) / 1000);
  const sound = soundtrack(M);
  const touches = ["pointerdown", "pointerup", "touchend", "keydown", "click"];
  const unlock = () => {
    if (sound.start(clock())) touches.forEach((name) => removeEventListener(name, unlock));
  };
  if (params.get("at") === null) touches.forEach((name) => addEventListener(name, unlock, { passive: true }));
  document.addEventListener("visibilitychange", () => {
    if (fixed !== null || startedAt === null) return;
    if (document.hidden) {
      hiddenAt = performance.now();
      sound.pause();
    } else if (hiddenAt !== null) {
      startedAt += performance.now() - hiddenAt;
      hiddenAt = null;
      sound.resume();
    }
  });

  function resize() {
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    camera.fov = fieldOfView(camera.aspect);
    camera.updateProjectionMatrix();
    last = lastScene();
    for (const material of [dust, sparks, embers]) material.uniforms.uScale.value = scale();
    if (fixed !== null) draw();
  }
  addEventListener("resize", resize);

  function draw() {
    const t = clock();
    placeCamera(t);
    placePhone(t);
    light(t);
    sway(t);
    placeSheets(t);
    page(t);
    renderer.render(scene, camera);
  }
  // (a device that cannot keep up gets a lighter picture: fewer pixels and fewer scraps)
  const frames = [];
  let previous = 0;
  function frame(now) {
    draw();
    if (frames.length < 90) {
      if (previous) frames.push(now - previous);
      previous = now;
      if (frames.length === 90) {
        const median = [...frames].sort((a, b) => a - b)[45];
        if (median > 30 && renderer.getPixelRatio() > 1) {
          renderer.setPixelRatio(1);
          sheets.count = Math.floor(N * 0.6);
          main.light.castShadow = false;
          resize();
        }
      }
    }
    requestAnimationFrame(frame);
  }

  startedAt = performance.now();
  root.classList.add("playing");
  if (fixed === null) {
    if (sound.allowed()) unlock();
    requestAnimationFrame(frame);
  } else {
    draw();
    // (the moment shown again once the logo has been drawn on the screen)
    logo.decode().then(() => setTimeout(draw, 50), () => {});
  }
}

main();
