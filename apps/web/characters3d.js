/* AgentHQ 3D character renderer.
 *
 * Converts the flat 2D agent sprites into real Three.js 3D characters with
 * their own behaviour animations (idle, walk, sit, type, coffee, meet).
 *
 * Each agent is a real 3D model assembled from the agent's own look (skin,
 * hair, outfit, accessories) or loaded from a supplied GLB/GLTF file. Frames
 * are rendered off-screen and handed back to the isometric canvas renderer,
 * so the existing game view keeps working while the cast becomes fully 3D.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const W = 168, H = 210;

const canvas = document.createElement('canvas');
canvas.width = W;
canvas.height = H;

let renderer = null;
let scene = null;
let camera = null;
let ready = false;

const NOOP = { ready: false, frame: () => null, preload: () => {} };
window.AHQ3D = NOOP;

function hex(color, fallback) {
  try { return new THREE.Color(color || fallback); } catch (e) { return new THREE.Color(fallback); }
}

function mat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color: hex(color, '#888888'),
    roughness: opts.roughness ?? 0.82,
    metalness: opts.metalness ?? 0.06,
    flatShading: false
  });
}

function box(w, h, d, color, opts) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color, opts));
  m.castShadow = true;
  return m;
}

const sphereGeo = new THREE.SphereGeometry(1, 20, 16);
function ball(r, color) {
  const m = new THREE.Mesh(sphereGeo, mat(color));
  m.scale.setScalar(r);
  m.castShadow = true;
  return m;
}

// ---------------------------------------------------------------- skeleton
function buildCharacter(ag) {
  const cast = (window.AHQCast && ag.look && window.AHQCast.get(ag.look)) || null;
  const decl = cast || {};

  const skin = ag.skinColor || decl.skinColor || '#f6cdb0';
  const hair = ag.hairColor || decl.hairColor || '#3b2f2f';
  const shirt = ag.primaryColor || decl.primaryColor || '#3b82f6';
  const trim = ag.secondaryColor || decl.secondaryColor || '#f8fafc';
  const style = ag.hairStyle || decl.hairStyle || 'short';
  const accessory = ag.accessory || decl.eyewear || 'none';
  const pants = '#39415c';
  const shoe = '#23273a';

  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  // torso
  const torso = box(0.56, 0.68, 0.30, shirt);
  torso.position.y = 1.12;
  body.add(torso);

  // shirt trim / collar detail
  const stripe = box(0.16, 0.46, 0.012, trim);
  stripe.position.set(0, 1.12, 0.155);
  body.add(stripe);
  const collar = box(0.34, 0.10, 0.32, trim);
  collar.position.set(0, 1.44, 0);
  body.add(collar);

  // neck
  const neck = box(0.16, 0.12, 0.16, skin);
  neck.position.y = 1.51;
  body.add(neck);

  // head
  const head = new THREE.Group();
  head.position.y = 1.70;
  body.add(head);

  const skull = ball(0.235, skin);
  skull.scale.set(0.225, 0.25, 0.225);
  head.add(skull);

  // ears
  [-1, 1].forEach((s) => {
    const ear = ball(0.05, skin);
    ear.position.set(s * 0.225, 0.0, 0);
    head.add(ear);
  });

  // eyes
  [-1, 1].forEach((s) => {
    const eye = ball(0.032, '#20242f');
    eye.position.set(s * 0.085, 0.045, 0.20);
    head.add(eye);
  });

  // hair variants
  const hairMat = mat(hair);
  const hairCap = (rx, ry, rz, y, z) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.62), hairMat);
    m.scale.set(rx, ry, rz);
    m.position.set(0, y, z);
    m.castShadow = true;
    head.add(m);
    return m;
  };

  const st = String(style || 'short');
  if (st === 'bald' || st === 'buzz') {
    hairCap(0.232, 0.13, 0.232, 0.045, 0.01);
  } else if (st === 'long' || st === 'hime' || st === 'locs' || st === 'braid' || st === 'sidebraid' || st === 'pigtails' || st === 'ponytail' || st === 'bun' || st === 'manbun' || st === 'puffs' || st === 'afro') {
    hairCap(0.252, 0.28, 0.252, 0.02, -0.01);
    const back = box(0.42, 0.42, 0.16, hair);
    back.position.set(0, -0.16, -0.19);
    head.add(back);
    if (st === 'bun' || st === 'manbun') {
      const bun = ball(0.10, hair);
      bun.position.set(0, 0.24, -0.16);
      head.add(bun);
    }
    if (st === 'afro' || st === 'puffs') {
      const puff = ball(0.17, hair);
      puff.position.set(0, 0.16, -0.02);
      head.add(puff);
    }
    if (st === 'pigtails') {
      [-1, 1].forEach((s) => { const t = ball(0.10, hair); t.position.set(s * 0.23, -0.05, -0.12); head.add(t); });
    }
  } else if (st === 'hijab' || st === 'turban' || st === 'headscarf' || st === 'songkok') {
    const wrap = mat(st === 'headscarf' ? shirt : hair, { roughness: 0.9 });
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), wrap);
    m.scale.set(0.275, 0.30, 0.275);
    m.position.set(0, 0.01, -0.01);
    m.castShadow = true;
    head.add(m);
    const drape = box(0.44, 0.34, 0.20, st === 'headscarf' ? shirt : hair);
    drape.position.set(0, -0.20, -0.13);
    head.add(drape);
  } else if (st === 'mohawk') {
    hairCap(0.23, 0.14, 0.23, 0.05, 0.01);
    const crest = box(0.10, 0.10, 0.34, hair);
    crest.position.set(0, 0.21, 0);
    head.add(crest);
  } else if (st === 'cornrows' || st === 'undercut' || st === 'side' || st === 'curtains' || st === 'shag' || st === 'waves' || st === 'pixie' || st === 'flattop' || st === 'ring') {
    hairCap(0.238, 0.17, 0.238, 0.05, 0.0);
  } else {
    hairCap(0.242, 0.20, 0.242, 0.045, 0.0);
  }

  // facial hair
  if (decl.facial === 'beard' || decl.facial === 'goatee' || decl.facial === 'moustache' || decl.facial === 'stubble') {
    const fm = mat(shadeHex(hair, 0.85));
    if (decl.facial !== 'moustache') {
      const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.24, 18, 12, 0, Math.PI * 2, Math.PI * 0.62, Math.PI * 0.38), fm);
      jaw.position.set(0, 0.0, 0.0);
      jaw.scale.set(1, 1.02, 1);
      head.add(jaw);
    }
    if (decl.facial === 'moustache' || decl.facial === 'goatee') {
      const mus = box(0.14, 0.03, 0.04, shadeHex(hair, 0.8));
      mus.position.set(0, -0.06, 0.215);
      head.add(mus);
    }
  }

  // eyewear / accessories
  if (accessory === 'glasses' || decl.eyewear === 'round' || decl.eyewear === 'square') {
    const gm = new THREE.MeshStandardMaterial({ color: 0x1b2130, roughness: 0.4, metalness: 0.3 });
    [-1, 1].forEach((s) => {
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.012, 8, 18), gm);
      rim.position.set(s * 0.085, 0.045, 0.215);
      head.add(rim);
    });
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.012, 0.012), gm);
    bridge.position.set(0, 0.045, 0.218);
    head.add(bridge);
  }
  if (accessory === 'headset') {
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.245, 0.014, 8, 24, Math.PI), mat('#111827', { metalness: 0.4, roughness: 0.5 }));
    band.rotation.z = Math.PI;
    band.position.y = 0.02;
    head.add(band);
    [-1, 1].forEach((s) => {
      const cup = box(0.07, 0.12, 0.10, '#111827', { metalness: 0.3 });
      cup.position.set(s * 0.245, -0.02, 0);
      head.add(cup);
    });
    const mic = box(0.02, 0.02, 0.16, '#111827');
    mic.position.set(0.20, -0.10, 0.14);
    head.add(mic);
  }
  if (accessory === 'cap') {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), mat(shadeHex(shirt, 0.85)));
    cap.scale.set(0.255, 0.17, 0.255);
    cap.position.set(0, 0.10, 0);
    head.add(cap);
    const brim = box(0.30, 0.03, 0.20, shadeHex(shirt, 0.7));
    brim.position.set(0, 0.10, 0.20);
    head.add(brim);
  }

  // arms (pivot at shoulder)
  function makeArm(x) {
    const shoulder = new THREE.Group();
    shoulder.position.set(x, 1.40, 0);
    body.add(shoulder);
    const sleeve = box(0.16, 0.30, 0.17, shadeHex(shirt, 0.94));
    sleeve.position.y = -0.14;
    shoulder.add(sleeve);
    const forearm = box(0.13, 0.30, 0.14, skin);
    forearm.position.y = -0.42;
    shoulder.add(forearm);
    const hand = ball(0.075, skin);
    hand.scale.set(0.075, 0.08, 0.075);
    hand.position.y = -0.60;
    shoulder.add(hand);
    return shoulder;
  }
  const armL = makeArm(-0.36);
  const armR = makeArm(0.36);

  // legs (pivot at hip)
  function makeLeg(x) {
    const hip = new THREE.Group();
    hip.position.set(x, 0.80, 0);
    body.add(hip);
    const thigh = box(0.20, 0.40, 0.21, pants);
    thigh.position.y = -0.20;
    hip.add(thigh);
    const shin = box(0.18, 0.38, 0.19, shadeHex(pants, 0.9));
    shin.position.y = -0.58;
    hip.add(shin);
    const foot = box(0.21, 0.09, 0.33, shoe);
    foot.position.set(0, -0.77, 0.06);
    hip.add(foot);
    return hip;
  }
  const legL = makeLeg(-0.14);
  const legR = makeLeg(0.14);

  root.userData.parts = { body, head, armL, armR, legL, legR, torso };
  root.userData.seed = hashString(ag.id || ag.name || 'agent') % 1000;
  return root;
}

function shadeHex(color, f) {
  try {
    const c = new THREE.Color(color || '#888888');
    c.multiplyScalar(f);
    return '#' + c.getHexString();
  } catch (e) { return color || '#888888'; }
}

function hashString(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return Math.abs(h);
}

// ---------------------------------------------------------------- behaviour
// Every character has its own behaviour driven by pose + a per-agent seed.
function applyPose(p, pose, t, seed) {
  const sin = Math.sin, cos = Math.cos;

  // neutral standing pose
  p.body.position.set(0, 0, 0);
  p.body.rotation.set(0, 0, 0);
  p.head.rotation.set(0, 0, 0);
  p.armL.rotation.set(0.06, 0, 0.09);
  p.armR.rotation.set(0.06, 0, -0.09);
  p.legL.rotation.set(0, 0, 0);
  p.legR.rotation.set(0, 0, 0);

  if (pose === 'walk') {
    const ph = t * 9 + seed;
    const s = sin(ph);
    const c = cos(ph);
    p.legL.rotation.x = s * 0.62;
    p.legR.rotation.x = -s * 0.62;
    p.armL.rotation.x = -s * 0.55;
    p.armR.rotation.x = s * 0.55;
    p.body.position.y = Math.abs(c) * 0.035;
    p.body.rotation.z = s * 0.022;
    p.head.rotation.z = -s * 0.015;
  } else if (pose === 'sit' || pose === 'type') {
    p.legL.rotation.x = -1.45;
    p.legR.rotation.x = -1.45;
    p.body.position.y = -0.30;
    p.body.rotation.x = 0.06;
    if (pose === 'type') {
      const tap = sin(t * 15 + seed) * 0.18;
      p.armL.rotation.set(-0.72 + tap, 0, 0.16);
      p.armR.rotation.set(-0.72 - tap, 0, -0.16);
      p.head.rotation.x = 0.12;
    } else {
      p.armL.rotation.set(-0.28, 0, 0.14);
      p.armR.rotation.set(-0.28, 0, -0.14);
    }
  } else if (pose === 'coffee') {
    const sip = Math.max(0, sin(t * 2.4 + seed));
    p.armR.rotation.set(-1.6 - sip * 0.5, 0, -0.42);
    p.head.rotation.x = -0.06 - sip * 0.08;
    p.body.rotation.z = -0.02;
    p.armL.rotation.set(0.05, 0, 0.12);
  } else if (pose === 'meet') {
    const wave = Math.max(0, sin(t * 3.6 + seed));
    p.armL.rotation.set(-2.2, 0, 0.85 - wave * 0.55);
    p.head.rotation.y = 0.14;
    p.body.rotation.z = 0.02;
  } else {
    // idle: breathing, tiny sway and head turn
    const breath = sin(t * 2.0 + seed);
    p.body.position.y = breath * 0.009;
    p.body.rotation.z = sin(t * 0.85 + seed) * 0.012;
    p.armL.rotation.set(0.06 + breath * 0.035, 0, 0.095);
    p.armR.rotation.set(0.06 - breath * 0.035, 0, -0.095);
    p.head.rotation.y = sin(t * 0.55 + seed) * 0.10;
    p.head.rotation.x = sin(t * 0.9 + seed) * 0.03;
  }
}

// ---------------------------------------------------------------- runtime
const modelCache = new Map();   // ag.id -> THREE.Group
const gltfCache = new Map();    // url -> Promise<THREE.Group>
const frameCache = new Map();   // key -> canvas
const gltfLoader = new GLTFLoader();

function getModel(ag) {
  let m = modelCache.get(ag.id);
  if (m) return m;

  // A real supplied GLB/GLTF sprite wins over the procedural body.
  if (ag.sprite && /\.(glb|gltf)(\?.*)?$/i.test(String(ag.sprite))) {
    const raw = String(ag.sprite).trim();
    const url = /^(?:https?:)?\/\//i.test(raw) || raw.startsWith('/') || /^asset\//i.test(raw)
      ? raw
      : 'asset/agents/' + raw;
    if (!gltfCache.has(url)) {
      gltfCache.set(url, new Promise((resolve) => {
        gltfLoader.load(url, (gltf) => {
          const root = new THREE.Group();
          const obj = gltf.scene;
          const bb = new THREE.Box3().setFromObject(obj);
          const size = new THREE.Vector3();
          bb.getSize(size);
          const targetH = 1.9;
          const s = size.y > 0.0001 ? targetH / size.y : 1;
          obj.scale.setScalar(s);
          const bb2 = new THREE.Box3().setFromObject(obj);
          obj.position.y -= bb2.min.y;
          root.add(obj);

          // If the GLB has embedded animation clips (e.g. Mixamo rig), set up a mixer
          const animations = gltf.animations || [];
          if (animations.length > 0) {
            const mixer = new THREE.AnimationMixer(obj);
            const clip = animations[0]; // pick first clip (idle/walk)
            const action = mixer.clipAction(clip);
            action.play();
            root.userData.mixer = mixer;
          }

          resolve(root);
        }, undefined, () => resolve(null));
      }));
    }
    gltfCache.get(url).then((g) => { if (g) modelCache.set(ag.id, g); }).catch(() => {});
    // build procedural fallback until the GLB resolves
    const fallback = buildCharacter(ag);
    modelCache.set(ag.id, fallback);
    return fallback;
  }

  m = buildCharacter(ag);
  modelCache.set(ag.id, m);
  return m;
}

function frame(ag, look) {
  if (!ready || !ag) return null;
  const pose = (look && look.pose) || 'idle';
  const front = look ? look.front !== false : true;
  const flip = look ? !!look.flip : false;
  const now = (look && look.now) || performance.now();

  const bucket = Math.floor(now / 105);
  const key = `${ag.id}|${pose}|${front ? 1 : 0}|${flip ? 1 : 0}|${bucket}`;
  const cached = frameCache.get(key);
  if (cached) return cached;

  const model = getModel(ag);
  // always face the viewer; front/back flips the model, side view adds a turn
  const baseYaw = front ? 0 : Math.PI;
  const sideYaw = flip ? -0.55 : 0.55;
  model.rotation.y = baseYaw + sideYaw * (pose === 'walk' ? 1 : 0.55);

  const parts = model.userData.parts;
  if (parts) {
    applyPose(parts, pose, bucket * 0.105, model.userData.seed || 0);
  } else if (model.userData.mixer) {
    // Advance built-in animation mixer based on elapsed time / pose
    const mixer = model.userData.mixer;
    const dt = pose === 'walk' ? 0.035 : (pose === 'type' ? 0.02 : 0.012);
    mixer.update(dt);
    if (pose === 'walk') {
      model.position.y = Math.abs(Math.sin(now * 0.015)) * 0.04;
      model.rotation.z = Math.sin(now * 0.015) * 0.03;
    } else {
      model.position.y = 0;
      model.rotation.z = 0;
    }
  }

  scene.add(model);
  renderer.render(scene, camera);
  scene.remove(model);

  const out = document.createElement('canvas');
  out.width = W;
  out.height = H;
  const oc = out.getContext('2d');
  oc.drawImage(renderer.domElement, 0, 0);

  if (frameCache.size > 720) frameCache.clear();
  frameCache.set(key, out);
  return out;
}

function preload(agents) {
  (agents || []).forEach((ag) => {
    try { getModel(ag); } catch (e) { /* keep fallback */ }
  });
}

function init() {
  renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);

  scene = new THREE.Scene();

  camera = new THREE.PerspectiveCamera(25, W / H, 0.1, 60);
  camera.position.set(2.55, 2.35, 4.55);
  camera.lookAt(0, 1.02, 0);

  const hemi = new THREE.HemisphereLight(0xffffff, 0x33405c, 1.35);
  scene.add(hemi);

  const key = new THREE.DirectionalLight(0xfff3e0, 2.1);
  key.position.set(-2.4, 4.2, 3.4);
  scene.add(key);

  const rim = new THREE.DirectionalLight(0x9ec7ff, 1.1);
  rim.position.set(3.2, 2.4, -2.8);
  scene.add(rim);

  const fill = new THREE.DirectionalLight(0xffffff, 0.55);
  fill.position.set(2.0, 1.4, 4.0);
  scene.add(fill);

  ready = true;
  window.AHQ3D = { ready: true, frame, preload, getModel };
  window.dispatchEvent(new CustomEvent('ahq3d-ready'));
}

try {
  init();
} catch (e) {
  console.warn('[AHQ3D] 3D character renderer unavailable, keeping 2D sprites.', e);
  window.AHQ3D = NOOP;
}
