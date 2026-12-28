// FPS Arcanes — déplacements nerveux façon Quake / Ultrakill, dans une place de village médiévale.
// Les collisions sont des boîtes (ce fichier) ; l'apparence (décor, personnages, sons) vient de medieval.js.
import * as THREE from './vendor/three.module.min.js';
// habillage médiéval chargé à part (import dynamique) : s'il échoue, le jeu marche quand même avec les boîtes
let Med = { ready: {}, CLASSES: [], loadSounds: async () => {}, playSound: () => false };

// ?embed=1 : intégré dans une partie Arcanes (munitions données par les questions, échanges avec la page parente)
const EMBED = new URLSearchParams(location.search).has('embed');
const toParent = msg => { if (EMBED) window.parent.postMessage({ arcanesFps: true, ...msg }, location.origin); };
const PVP = EMBED && new URLSearchParams(location.search).get('mode') === 'pvp';   // chacun pour soi entre élèves
// &spectate=1 : vue du prof, caméra « régie e-sport » (aucun joueur local)
const MAP = window.FpsMaps.get(new URLSearchParams(location.search).get('map'));   // carte choisie par le prof (maps.js)
const SPEC = PVP && new URLSearchParams(location.search).has('spectate');
let embedPaused = EMBED;     // en partie : pause tant que la page parente ne donne pas le départ

// ------------------------------------------------------------------ réglages du jeu
const P = {
  gravity: 27,
  jump: 10.5,           // saut (≈ 2 m de haut)
  doubleJump: 9,        // second saut en l'air
  groundSpeed: 10,      // vitesse max au sol (m/s)
  groundAccel: 12,
  friction: 7,
  airSpeed: 10,         // contrôle en l'air à la Ultrakill : on peut se diriger (gauche / droite) en sautant
  airAccel: 6,          //   … sans perdre l'élan d'un dash ou d'une glissade
  dashSpeed: 22,
  dashTime: 0.16,
  dashCharges: 3,
  dashRecharge: 1.1,    // s par charge
  slideSpeed: 17,       // glissade (C maintenu au sol), vitesse constante
  slideEye: 0.8,        // hauteur de la caméra en glissade
  slamSpeed: 38,        // piqué au sol (C en l'air)
  slamBounce: 1.7,      // saut juste après un piqué = rebond plus haut
  wallJumps: 3,         // sauts contre un mur avant de retoucher le sol
  coyote: 0.1,          // on peut encore sauter 0,1 s après avoir quitté le bord
  jumpBuffer: 0.12,     // un appui juste avant d'atterrir compte
  radius: 0.4,
  height: 1.8,
  eye: 1.6,
  stepUp: 0.55,
  punchRange: 2.8,
  punchRate: 0.45,
};

const WEAPONS = [
  { name: 'Arbalète', rate: 0.32, dmg: 40, kick: 0.035, color: 0xffe2a8 },        // tir instantané (carreaux)
  { name: 'Bâton de feu', rate: 0.85, dmg: 95, splash: 3.6, speed: 30, kick: 0.06, color: 0xf97316 },
  { name: 'AWP', rate: 1.2, dmg: 1000, kick: 0.09, color: 0xffd9a0 },   // arme bonus, 5 balles
  { name: 'Karambit', rate: 0.45, kick: 0, color: 0xffffff },   // corps à corps, sans munitions
];
// AWP : sa place est dans maps.js, le reste comme SNIPER dans server.js
const SNIPER = { x: MAP.sniper[0], y: MAP.sniper[1], z: MAP.sniper[2], ammo: 5, respawn: 30000, fov: 22, spread: 0.09 };
let sniperAmmo = 0, sniperHere = true, sniperBackAt = 0, pickupAskedAt = 0;
let ads = 0, aiming = false;     // ads : 0 = à la hanche, 1 = œil dans la lunette

const settings = { sens: 1, keyTurn: 2.2, fov: 90, quality: 0.75, aim: 'hold' };
try { Object.assign(settings, JSON.parse(localStorage.getItem('arcanes-fps') || '{}')); } catch (e) { /* rien */ }

// ------------------------------------------------------------------ rendu
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9cc3e4);     // ciel de fin d'après-midi
scene.fog = new THREE.Fog(0xc9d8e6, 40, 110);
const camera = new THREE.PerspectiveCamera(settings.fov, 1, 0.05, 200);
scene.add(camera);

function applyQuality() {
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2) * settings.quality);
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.fov = settings.fov;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', applyQuality);
applyQuality();

const hemi = new THREE.HemisphereLight(0xfff1dc, 0x5b4a3a, 1.5);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffe7c2, 1.9);
sun.position.set(20, 40, 12);
scene.add(sun);
// certaines cartes ont leur propre ciel (maps.js)
if (MAP.ciel) {
  const c = MAP.ciel;
  scene.background.setHex(c.fond); scene.fog = new THREE.Fog(c.brume, c.pres, c.loin);
  sun.color.setHex(c.soleil); sun.intensity = c.force; sun.position.set(...c.pos);
  hemi.color.setHex(c.haut); hemi.groundColor.setHex(c.bas); hemi.intensity = c.ambiance;
}

// texture en damier (sensation de vitesse au sol)
function checker(c1, c2, n = 8) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const g = cv.getContext('2d');
  const s = 128 / n;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    g.fillStyle = (x + y) % 2 ? c1 : c2;
    g.fillRect(x * s, y * s, s, s);
  }
  g.strokeStyle = 'rgba(0,0,0,0.25)';
  g.lineWidth = 2;
  g.strokeRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.NearestFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ------------------------------------------------------------------ niveau (boîtes)
const boxes = [];   // { min: Vector3, max: Vector3 } pour les collisions
const mats = {
  wall: new THREE.MeshLambertMaterial({ color: 0x6d5bd0 }),
  stone: new THREE.MeshLambertMaterial({ color: 0x8b8fa8 }),
  wood: new THREE.MeshLambertMaterial({ color: 0xb7793d }),
  pad: new THREE.MeshBasicMaterial({ color: 0x67e8f9 }),
};

let levelFloor = null;
const levelParts = [];   // pour l'habillage médiéval
function addBox(part) {
  const { x, y, z, w, h, d, kind } = part;
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mats[kind]);
  mesh.position.set(x, y + h / 2, z);
  mesh.visible = part.skin !== 'none';
  scene.add(mesh);
  levelParts.push({ ...part, mesh });
  boxes.push({ min: new THREE.Vector3(x - w / 2, y, z - d / 2), max: new THREE.Vector3(x + w / 2, y + h, z + d / 2), bounce: part.bounce || 0 });
}

const ARENA = MAP.arena;   // demi-taille de l'arène
(function buildLevel() {
  const floorTex = checker('#3b2f6b', '#46397d', 2);
  floorTex.repeat.set(ARENA, ARENA);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(ARENA * 2, ARENA * 2), new THREE.MeshLambertMaterial({ map: floorTex }));
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);
  levelFloor = floor;
  const ground = (z0, z1, top) => boxes.push({ min: new THREE.Vector3(-ARENA - 5, -5, z0), max: new THREE.Vector3(ARENA + 5, top, z1) });
  const eau = MAP.water;
  if (eau) { ground(-ARENA - 5, -eau.z, 0); ground(eau.z, ARENA + 5, 0); ground(-eau.z, eau.z, eau.bed); }   // deux rives et le lit
  else ground(-ARENA - 5, ARENA + 5, 0);
  for (const p of MAP.parts) addBox(p);
  // murs invisibles au-dessus de l'enceinte : impossible d'en sortir en enchaînant les sauts muraux
  // (`ghost` : les tirs et la caméra passent au travers)
  for (const [x, z, w, d] of [[0, -ARENA - 0.5, ARENA * 2 + 2, 1], [0, ARENA + 0.5, ARENA * 2 + 2, 1], [-ARENA - 0.5, 0, 1, ARENA * 2], [ARENA + 0.5, 0, 1, ARENA * 2]]) {
    boxes.push({ min: new THREE.Vector3(x - w / 2, MAP.edge, z - d / 2), max: new THREE.Vector3(x + w / 2, 200, z + d / 2), ghost: true });
  }
})();

// ------------------------------------------------------------------ joueur
const player = {
  pos: new THREE.Vector3(...MAP.start), vel: new THREE.Vector3(), yaw: 0, pitch: 0,
  onGround: false, hp: 100, lastHurt: 0, dash: P.dashCharges, dashT: 0, dashDir: new THREE.Vector3(),
  weapon: 0, cooldown: 0, alive: true, bob: 0, kick: 0, slamming: false, fovKick: 0,
  airJumps: 1, wallJumps: P.wallJumps, lastGround: 0, jumpQueued: -1, slamLanded: -1,
  sliding: false, slideDir: new THREE.Vector3(), eyeH: P.eye, punchCd: 0,
};
const keys = {};
let locked = false, started = false, mouseDown = false;

function aabbHit(px, py, pz) {
  const r = P.radius;
  for (const b of boxes) {
    if (px + r > b.min.x && px - r < b.max.x && pz + r > b.min.z && pz - r < b.max.z && py + P.height > b.min.y && py < b.max.y) return b;
  }
  return null;
}

// déplacement axe par axe avec marche d'escalier
function moveAxis(axis, amount) {
  if (!amount) return false;
  const p = player.pos;
  const steps = Math.max(1, Math.ceil(Math.abs(amount) / 0.2));
  const delta = amount / steps;
  for (let i = 0; i < steps; i++) {
    p[axis] += delta;
    const b = aabbHit(p.x, p.y, p.z);
    if (!b) continue;
    if (axis !== 'y') {
      const rise = b.max.y - p.y;
      if (player.onGround && rise > 0 && rise <= P.stepUp && !aabbHit(p.x, b.max.y + 0.01, p.z)) {
        p.y = b.max.y + 0.001;
        continue;
      }
      p[axis] -= delta;
      return true;
    }
    if (delta < 0) { p.y = b.max.y; } else { p.y = b.min.y - P.height - 0.001; }
    return true;
  }
  return false;
}

function accelerate(wish, wishSpeed, accel, dt) {
  const cur = player.vel.x * wish.x + player.vel.z * wish.z;
  const add = wishSpeed - cur;
  if (add <= 0) return;
  const a = Math.min(accel * dt * wishSpeed, add);
  player.vel.x += a * wish.x;
  player.vel.z += a * wish.z;
}

const fwd = new THREE.Vector3(), right = new THREE.Vector3(), wish = new THREE.Vector3();
// (pas Ctrl : Ctrl+W fermerait l'onglet du navigateur)
const crouchHeld = () => keys.KeyC;

// normale du mur touché (pour le saut contre un mur), ou null
function wallNormal() {
  const p = player.pos;
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    if (aabbHit(p.x + dx * 0.25, p.y + 0.3, p.z + dz * 0.25)) return new THREE.Vector3(-dx, 0, -dz);
  }
  return null;
}

function tryJump(now) {
  const p = player;
  const t = now / 1000;
  const grounded = p.onGround || t - p.lastGround < P.coyote;
  if (grounded) {
    const bounce = t - p.slamLanded < 0.3;
    p.vel.y = P.jump * (bounce ? P.slamBounce : 1);
    if (p.sliding) {                       // slide-jump : on garde toute la vitesse de la glissade
      p.sliding = false;
      const sp = Math.max(P.slideSpeed, Math.hypot(p.vel.x, p.vel.z));
      p.vel.x = p.slideDir.x * sp; p.vel.z = p.slideDir.z * sp;
      p.vel.y = P.jump * 0.85;
      addStyle(0, 'GLISSADE-SAUT');
    }
    if (bounce) { addStyle(0, 'REBOND'); burst(p.pos.clone(), 0xc4b5fd, 12, 6); }
    p.onGround = false; p.lastGround = -1;
    sfx('jump');
    return true;
  }
  const wn = wallNormal();
  if (wn && p.wallJumps > 0) {
    p.wallJumps--;
    p.vel.x = wn.x * 7 + wish.x * 2; p.vel.z = wn.z * 7 + wish.z * 2;
    p.vel.y = P.jump * 0.9;
    p.slamming = false;
    burst(p.pos.clone().add(new THREE.Vector3(-wn.x * 0.4, 1, -wn.z * 0.4)), 0xe9d5ff, 8, 4);
    sfx('jump');
    return true;
  }
  if (p.airJumps > 0) {
    p.airJumps--;
    p.vel.y = P.doubleJump;
    // le double saut ne donne pas d'élan : on garde au plus la vitesse de course, dans la direction voulue
    const h = Math.hypot(p.vel.x, p.vel.z), keep = Math.min(h, P.groundSpeed);
    if (wish.lengthSq()) { p.vel.x = wish.x * keep; p.vel.z = wish.z * keep; }
    else if (h > keep) { p.vel.x *= keep / h; p.vel.z *= keep / h; }
    p.slamming = false;
    ring(p.pos.clone(), 1.2, 0x67e8f9);
    sfx('dash');
    return true;
  }
  return false;
}

// carte avec une rivière : les pieds sont-ils sous la surface ?
const inWater = pos => !!MAP.water && Math.abs(pos.z) < MAP.water.z && pos.y < MAP.water.level;
let wetAt = 0, wasWet = false;
function updateWater(now) {
  if (!MAP.water) return;
  const p = player, wet = inWater(p.pos), speed = Math.hypot(p.vel.x, p.vel.z);
  if ((wet && !wasWet) || (wet && speed > 3 && now > wetAt)) {
    wetAt = now + 260;
    const at = new THREE.Vector3(p.pos.x, MAP.water.level + 0.03, p.pos.z);
    ring(at, wasWet ? 0.9 : 1.8, 0xe6f3ee);
    burst(at, 0xd9ede9, wasWet ? 4 : 12, wasWet ? 2.5 : 5);
    fireSound('eau', wasWet ? 0.35 : 0.8);
  }
  wasWet = wet;
}
// hauteur du sol pour les brigands (rive, lit de la rivière, passerelle)
function groundAt(x, z) {
  let y = -5;
  for (const b of boxes) if (b.max.y <= 0.3 && b.max.y > y && x > b.min.x && x < b.max.x && z > b.min.z && z < b.max.z) y = b.max.y;
  return y;
}
function updatePlayer(dt, now) {
  const p = player;
  const t = now / 1000;
  // visée au clavier (élèves sans souris)
  const turn = settings.keyTurn * dt * (1 - ads * 0.72);
  if (keys.ArrowLeft) p.yaw += turn;
  if (keys.ArrowRight) p.yaw -= turn;
  if (keys.ArrowUp) p.pitch = Math.min(1.5, p.pitch + turn * 0.8);
  if (keys.ArrowDown) p.pitch = Math.max(-1.5, p.pitch - turn * 0.8);

  fwd.set(-Math.sin(p.yaw), 0, -Math.cos(p.yaw));
  right.set(-fwd.z, 0, fwd.x);
  wish.set(0, 0, 0);
  if (keys.KeyW) wish.add(fwd);
  if (keys.KeyS) wish.sub(fwd);
  if (keys.KeyD) wish.add(right);
  if (keys.KeyA) wish.sub(right);
  if (wish.lengthSq()) wish.normalize();

  // saut : un appui = un saut (mémorisé un court instant avant l'atterrissage)
  if (p.jumpQueued >= 0 && t - p.jumpQueued <= P.jumpBuffer && p.dashT <= 0) {
    if (tryJump(now)) p.jumpQueued = -1;
  }

  // glissade : C / Ctrl maintenu au sol
  if (p.onGround && crouchHeld() && p.dashT <= 0) {
    if (!p.sliding) {
      p.sliding = true;
      const h = Math.hypot(p.vel.x, p.vel.z);
      if (wish.lengthSq()) p.slideDir.copy(wish);
      else if (h > 1) p.slideDir.set(p.vel.x / h, 0, p.vel.z / h);
      else p.slideDir.copy(fwd);
      sfx('slide');
    }
  } else if (p.sliding && (!crouchHeld() || p.dashT > 0)) p.sliding = false;

  p.dash = Math.min(P.dashCharges, p.dash + dt / P.dashRecharge);
  if (p.dashT > 0) {
    p.dashT -= dt;
    p.vel.x = p.dashDir.x * P.dashSpeed;
    p.vel.z = p.dashDir.z * P.dashSpeed;
    p.vel.y = 0;
    if (p.dashT <= 0) { p.vel.x *= 0.6; p.vel.z *= 0.6; }
  } else if (p.sliding && p.onGround) {
    p.vel.x = p.slideDir.x * P.slideSpeed;
    p.vel.z = p.slideDir.z * P.slideSpeed;
    if (Math.random() < dt * 40) {
      puff(p.pos.clone().addScaledVector(p.slideDir, 0.5).add(new THREE.Vector3(0, 0.05, 0)), 0xfde68a, 0.25);
    }
  } else if (p.onGround) {
    const sp = Math.hypot(p.vel.x, p.vel.z);
    if (sp > 0) {
      const drop = Math.max(sp, 2) * P.friction * dt;
      const k = Math.max(0, sp - drop) / sp;
      p.vel.x *= k; p.vel.z *= k;
    }
    accelerate(wish, P.groundSpeed * (inWater(p.pos) ? 0.68 : 1), P.groundAccel, dt);     // dans l'eau, on court moins vite
  } else {
    accelerate(wish, P.airSpeed, P.airAccel, dt);
    p.vel.y -= P.gravity * dt;
    if (p.slamming) { p.vel.y = -P.slamSpeed; p.vel.x *= 0.9; p.vel.z *= 0.9; }
  }

  const wasGround = p.onGround;
  moveAxis('x', p.vel.x * dt);
  moveAxis('z', p.vel.z * dt);
  p.onGround = false;
  if (moveAxis('y', p.vel.y * dt)) {
    if (p.vel.y < 0) {
      if (p.slamming) {
        p.slamming = false; p.slamLanded = t;
        shake(0.5); burst(p.pos.clone(), 0xc4b5fd, 26, 9); slamWave();
      }
      p.onGround = true;
      if (!wasGround && p.vel.y < -12) shake(Math.min(0.35, -p.vel.y / 80));
    }
    p.vel.y = 0;
  } else {
    p.onGround = !!aabbHit(p.pos.x, p.pos.y - 0.04, p.pos.z) && p.vel.y <= 0;
    if (p.onGround) p.vel.y = 0;
  }
  if (p.onGround) { p.lastGround = t; p.airJumps = 1; p.wallJumps = P.wallJumps; }
  // grand tambour : renvoie en l'air
  const under = p.onGround && aabbHit(p.pos.x, p.pos.y - 0.04, p.pos.z);
  if (under && under.bounce) {
    p.vel.y = under.bounce; p.onGround = false; p.lastGround = -1; p.sliding = false; p.slamming = false;
    ring(p.pos.clone(), 1.6, 0xf0e2c0); fireSound('boom', 0.35); addStyle(0, 'TAMBOUR');
  }
  updateWater(now);
  if (p.pos.y < -10) { p.pos.set(...MAP.start); p.vel.set(0, 0, 0); }

  // régénération lente
  if (p.alive && now - p.lastHurt > 3000) p.hp = Math.min(100, p.hp + 10 * dt);

  // caméra
  const speed = Math.hypot(p.vel.x, p.vel.z);
  if (p.onGround && !p.sliding && speed > 1) p.bob += dt * speed * 1.4;
  const bobY = p.onGround && !p.sliding ? Math.sin(p.bob) * 0.04 * Math.min(1, speed / 10) : 0;
  p.eyeH += ((p.sliding ? P.slideEye : P.eye) - p.eyeH) * Math.min(1, dt * 14);
  p.kick *= Math.exp(-dt * 14);
  const fovTarget = p.dashT > 0 ? 12 : p.sliding ? 8 : Math.min(12, Math.max(0, speed - 10) * 0.8);
  p.fovKick += (fovTarget - p.fovKick) * Math.min(1, dt * 8);
  camera.fov = (settings.fov + p.fovKick) * (1 - ads) + SNIPER.fov * ads;
  camera.updateProjectionMatrix();
  // filet de sécurité : jamais hors de l'enceinte
  const lim = ARENA - P.radius;
  if (Math.abs(p.pos.x) > lim) { p.pos.x = Math.sign(p.pos.x) * lim; p.vel.x = 0; }
  if (Math.abs(p.pos.z) > lim) { p.pos.z = Math.sign(p.pos.z) * lim; p.vel.z = 0; }
  if (p.pos.y < -3) { p.pos.set(...MAP.start); p.vel.set(0, 0, 0); }
  camera.position.set(p.pos.x, p.pos.y + p.eyeH + bobY, p.pos.z);
  camera.rotation.set(0, 0, 0);
  camera.rotateY(p.yaw);
  camera.rotateX(p.pitch + p.kick);
  if (p.sliding) camera.rotateZ(0.04);
  swingRoll *= Math.exp(-dt * 12);
  if (Math.abs(swingRoll) > 0.001) camera.rotateZ(swingRoll);
  if (shakeAmt > 0.001) {
    camera.position.x += (Math.random() - 0.5) * shakeAmt * 0.3;
    camera.position.y += (Math.random() - 0.5) * shakeAmt * 0.3;
    shakeAmt *= Math.exp(-dt * 10);
  }
}

function doDash() {
  const p = player;
  if (p.dash < 1 || p.dashT > 0 || !p.alive) return;
  p.dash -= 1;
  p.dashT = P.dashTime;
  p.sliding = false;
  if (wish.lengthSq()) p.dashDir.copy(wish); else p.dashDir.copy(fwd);
  p.slamming = false;
  sfx('dash');
}

// ------------------------------------------------------------------ arbalète (dessinée par le code)
// Fût en bois, arc en acier, corde qui claque vers l'avant au tir puis se retend pendant le rechargement,
// carreau qui glisse sur le rail. Les tirs sont instantanés (le serveur juge sur le moment) : le carreau qu'on
// voit voler n'est qu'un effet, et il reste planté dans les murs quelques secondes.
const BOLT_WOOD = new THREE.MeshLambertMaterial({ color: 0x9a6a3a });
const BOLT_IRON = new THREE.MeshLambertMaterial({ color: 0x6b7178 });
const BOLT_FLETCH = new THREE.MeshLambertMaterial({ color: 0xe9dcc0, side: THREE.DoubleSide });
const BOLT_FWD = new THREE.Vector3(0, 0, -1);
function makeBolt(len = 0.5) {
  // carreau couché selon -z, pointe vers l'avant
  const b = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, len, 5), BOLT_WOOD);
  shaft.rotation.x = Math.PI / 2; b.add(shaft);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.08, 4), BOLT_IRON);
  tip.rotation.x = -Math.PI / 2; tip.position.z = -len / 2 - 0.03; b.add(tip);
  for (const r of [0, Math.PI / 2]) {
    const f = new THREE.Mesh(new THREE.PlaneGeometry(0.065, 0.1), BOLT_FLETCH);
    f.rotation.order = 'ZXY'; f.rotation.set(Math.PI / 2, 0, r); f.position.z = len / 2 - 0.05; b.add(f);
  }
  return b;
}
const crossbow = (() => {
  const g = new THREE.Group();
  const wood = new THREE.MeshLambertMaterial({ color: 0x7c4a22 });
  const dark = new THREE.MeshLambertMaterial({ color: 0x3f2614 });
  const iron = new THREE.MeshLambertMaterial({ color: 0x8b9198 });
  const steel = new THREE.MeshLambertMaterial({ color: 0x4b5058 });
  const box = (w, h, d, m, x, y, z, rx = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.rotation.x = rx; g.add(o); return o; };
  box(0.07, 0.065, 0.62, wood, 0, 0, -0.1);                 // fût
  box(0.075, 0.13, 0.2, dark, 0, -0.045, 0.27, -0.18);      // crosse
  box(0.03, 0.012, 0.48, iron, 0, 0.038, -0.14);            // rail
  box(0.02, 0.06, 0.035, steel, 0, -0.06, 0.06, 0.4);       // détente
  box(0.09, 0.03, 0.05, steel, 0, 0.03, 0.03);              // noix (accroche la corde)
  // arc : portion de tore couchée, bombée vers l'avant
  const R = 0.34, ARC = Math.PI * 0.62;
  const prodGeo = new THREE.TorusGeometry(R, 0.024, 6, 18, ARC);
  prodGeo.rotateZ(Math.PI / 2 - ARC / 2); prodGeo.rotateX(-Math.PI / 2);
  const prod = new THREE.Mesh(prodGeo, steel);
  const apexZ = -0.42;
  prod.position.set(0, 0.025, apexZ + R);
  g.add(prod);
  const tipA = Math.PI / 2 - ARC / 2;
  const tipX = Math.cos(tipA) * R, tipZ = apexZ + R - Math.sin(tipA) * R;
  for (const sx of [-1, 1]) {                               // embouts de l'arc
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.05, 0.035), iron);
    cap.position.set(sx * tipX, 0.025, tipZ); g.add(cap);
  }
  const stirrup = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.008, 5, 12), iron);
  stirrup.position.set(0, 0.0, apexZ - 0.05); g.add(stirrup);
  // corde : deux segments, le milieu recule quand on arme
  const strGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-tipX, 0.025, tipZ), new THREE.Vector3(0, 0.04, tipZ), new THREE.Vector3(tipX, 0.025, tipZ)]);
  const string = new THREE.Line(strGeo, new THREE.LineBasicMaterial({ color: 0xefe3c6 }));
  g.add(string);
  const bolt = makeBolt(0.36);
  bolt.position.set(0, 0.058, -0.2);
  g.add(bolt);
  g.scale.setScalar(0.82);
  g.position.set(-0.02, 0.05, 0.04);
  g.rotation.set(0.04, 0.08, 0);
  return { g, string, bolt, tipZ, nockZ: 0.04, draw: 1, prod };
})();
// armé = 1 (corde tirée jusqu'à la noix, carreau en place) ; 0 = juste après le tir
function updateCrossbow(dt, loaded) {
  const cb = crossbow;
  const w = WEAPONS[0];
  const target = player.weapon === 0 ? 1 - Math.max(0, player.cooldown) / w.rate : 1;
  cb.draw = target < cb.draw ? target : cb.draw + (target - cb.draw) * Math.min(1, dt * 20);
  const k = cb.draw * cb.draw * (3 - 2 * cb.draw);               // lissé
  const pos = cb.string.geometry.attributes.position;
  // relâchée : la corde dépasse un peu vers l'avant puis revient (petite vibration)
  const snap = cb.draw < 0.25 ? Math.sin(cb.draw * 40) * 0.02 * (1 - cb.draw * 4) : 0;
  pos.setZ(1, cb.tipZ + (cb.nockZ - cb.tipZ) * k - snap);
  pos.needsUpdate = true;
  cb.prod.scale.set(1 - k * 0.06, 1, 1 + k * 0.04);              // l'arc se tend
  cb.bolt.visible = loaded && cb.draw > 0.55;
  cb.bolt.position.z = -0.2 + (1 - Math.min(1, (cb.draw - 0.55) / 0.3)) * 0.12;
}

// carreaux en vol (effet) et plantés dans les murs
const flyingBolts = [], stuckBolts = [];
function boltShot(from, to, stick) {
  const dir = to.clone().sub(from);
  const dist = dir.length();
  if (dist < 0.3) return;
  dir.divideScalar(dist);
  const b = makeBolt();
  b.position.copy(from);
  b.quaternion.setFromUnitVectors(BOLT_FWD, dir);
  scene.add(b);
  flyingBolts.push({ b, from: from.clone(), dir, dist, t: 0, stick });
  // traînée très légère
  tracer(from, to, 0xf3e3bd);
}
function updateBolts(dt, now) {
  for (let i = flyingBolts.length - 1; i >= 0; i--) {
    const f = flyingBolts[i];
    f.t += dt * 140;                                   // 140 m/s : à peine visible, mais lisible
    if (f.t >= f.dist) {
      flyingBolts.splice(i, 1);
      if (f.stick) {
        // planté : seule la pointe entre dans le mur (8 cm), le reste du carreau dépasse
        f.b.position.copy(f.from).addScaledVector(f.dir, f.dist - 0.21);
        stuckBolts.push({ b: f.b, until: now + 8000 });
        if (stuckBolts.length > 24) scene.remove(stuckBolts.shift().b);
      } else scene.remove(f.b);
      continue;
    }
    f.b.position.copy(f.from).addScaledVector(f.dir, f.t);
  }
  while (stuckBolts.length && stuckBolts[0].until < now) scene.remove(stuckBolts.shift().b);
}

// ------------------------------------------------------------------ fusil de secours (dessiné par le code), si awp.glb ne charge pas
// Long canon octogonal, fût en noyer cerclé de laiton, crosse courbe, lunette d'astronome et mèche allumée.
function makeArquebus() {
  const g = new THREE.Group();
  const L = c => new THREE.MeshLambertMaterial({ color: c });
  const walnut = L(0x5b3318), brass = L(0xc79a45), steel = L(0x565c63), leather = L(0x7a2718);
  const add = (geo, m, x, y, z, rx = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.x = rx; g.add(o); return o; };
  const cyl = (r1, r2, len, seg, m, x, y, z) => add(new THREE.CylinderGeometry(r1, r2, len, seg), m, x, y, z, Math.PI / 2);
  cyl(0.03, 0.022, 0.95, 8, steel, 0, 0.02, -0.5);          // canon (plus large à la gueule)
  cyl(0.044, 0.032, 0.09, 8, brass, 0, 0.02, -0.99);        // gueule évasée
  add(new THREE.BoxGeometry(0.06, 0.06, 0.75), walnut, 0, -0.03, -0.32);
  for (const z of [-0.62, -0.42, -0.2]) add(new THREE.BoxGeometry(0.072, 0.09, 0.03), brass, 0, -0.012, z);
  add(new THREE.BoxGeometry(0.06, 0.09, 0.2), walnut, 0, -0.06, 0.12, -0.35);
  add(new THREE.BoxGeometry(0.065, 0.15, 0.16), walnut, 0, -0.12, 0.27, -0.2);
  add(new THREE.BoxGeometry(0.068, 0.155, 0.025), brass, 0, -0.135, 0.355, -0.2);
  add(new THREE.TorusGeometry(0.032, 0.006, 5, 12), brass, 0, -0.09, 0.03).rotation.y = Math.PI / 2;
  // lunette à tirage, gainée de cuir
  cyl(0.034, 0.034, 0.2, 12, leather, 0, 0.115, -0.13);
  cyl(0.027, 0.027, 0.16, 12, brass, 0, 0.115, 0.03);
  cyl(0.04, 0.04, 0.025, 12, brass, 0, 0.115, -0.235);
  cyl(0.033, 0.033, 0.02, 12, brass, 0, 0.115, 0.11);
  for (const z of [-0.19, -0.03]) add(new THREE.BoxGeometry(0.02, 0.06, 0.02), brass, 0, 0.07, z);
  // serpentin et mèche rougeoyante
  add(new THREE.BoxGeometry(0.012, 0.07, 0.014), steel, 0.04, 0.05, 0.02, 0.5);
  add(new THREE.SphereGeometry(0.011, 6, 5), new THREE.MeshBasicMaterial({ color: 0xff6a1a }), 0.04, 0.085, 0.0);
  return g;
}

// ------------------------------------------------------------------ arme (modèle à l'écran)
const gun = new THREE.Group();
camera.add(gun);
gun.position.set(0.32, -0.3, -0.55);
const gunMat = new THREE.MeshLambertMaterial({ color: 0x3f3a5a });
const gunAccent = new THREE.MeshLambertMaterial({ color: 0xfde68a });
const gunParts = [new THREE.Group(), new THREE.Group(), new THREE.Group(), new THREE.Group()];
{
  gunParts[0].add(crossbow.g);
  const g1 = gunParts[1];
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.7, 10), new THREE.MeshLambertMaterial({ color: 0x4b5563 })); tube.rotation.x = Math.PI / 2; tube.position.z = -0.15; g1.add(tube);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.025, 6, 12), new THREE.MeshLambertMaterial({ color: 0xf97316 })); ring.position.z = -0.48; g1.add(ring);
  const grip1 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.2, 0.1), gunMat); grip1.position.set(0, -0.16, 0.05); g1.add(grip1);
}
gunParts[1].scale.setScalar(0.62);
gunParts[2].add(makeArquebus());
gun.add(...gunParts);
const flash = new THREE.PointLight(0xffd27a, 0, 8);
flash.position.set(0, 0.02, -0.6);
gun.add(flash);
let gunRecoil = 0, swapAnim = 0;

// bras gauche pour le coup de poing
const arm = new THREE.Group();
{
  const skin = new THREE.MeshLambertMaterial({ color: 0xf5d0b0 });
  const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.13, 0.4), new THREE.MeshLambertMaterial({ color: 0x6d28d9 }));
  sleeve.position.z = 0.15; arm.add(sleeve);
  const fist = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.15, 0.17), skin); fist.position.z = -0.1; arm.add(fist);
}
camera.add(arm);
let punchAnim = 0, swordMode = false, swingRoll = 0, slashShown = false;
// arc de coupe : un croissant lumineux qui balaie l'écran pendant le coup d'épée
const slashArc = new THREE.Group();
for (const [inner, outer, op] of [[0.8, 0.98, 0.22], [0.92, 0.97, 0.75]]) {
  const m = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 40, 1, Math.PI * 0.1, Math.PI * 0.75),
    new THREE.MeshBasicMaterial({ color: 0xf3f8ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, side: THREE.DoubleSide }));
  m.userData.op = op;
  m.renderOrder = 20;
  slashArc.add(m);
}
slashArc.position.set(-0.12, -0.18, -1.05);
slashArc.rotation.set(0, 0, 0.45);   // de en haut à droite vers en bas à gauche, comme la lame
slashArc.scale.set(1.15, 0.42, 1);      // ellipse aplatie : une entaille en diagonale
const FORWARD = new THREE.Vector3(0, 0, -1), SWORD_DIR = new THREE.Vector3();
const SWORD_UP = new THREE.Vector3(0.15, 0.95, -0.3).normalize();     // lame levée
const SWORD_END = new THREE.Vector3(-0.95, -0.15, -0.35).normalize(); // lame couchée vers la gauche
slashArc.visible = false;
camera.add(slashArc);

// met un modèle à la bonne taille, son grand axe pointé vers l'avant (-z)
function fitModel(obj, length) {
  const box = new THREE.Box3().setFromObject(obj);
  const size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
  obj.position.sub(c);
  const holder = new THREE.Group();
  const axis = size.x > size.y && size.x > size.z ? 'x' : size.y > size.z ? 'y' : 'z';
  const inner = new THREE.Group();
  inner.add(obj);
  if (axis === 'x') inner.rotation.y = Math.PI / 2;
  if (axis === 'y') inner.rotation.x = -Math.PI / 2;
  inner.scale.setScalar(length / Math.max(size.x, size.y, size.z));
  holder.add(inner);
  return holder;
}

// armes médiévales : bâton du clerc (boule de feu), épée du guerrier
// AWP (Sketchfab, canon vers +z) : même place que le fusil de secours, gueule en (0, 0.02, -1.03)
function awpModel(src) {
  const m = src.clone();
  m.scale.setScalar(1.35 / 137.6);
  m.rotation.y = Math.PI;
  m.position.set(0, -0.13, 0);
  return m;
}
// karambit : tout tourne autour de l'anneau du manche (l'index y passe)
const knifeHold = new THREE.Group(), knifeSpin = new THREE.Group();
knifeHold.add(knifeSpin);
gunParts[3].add(knifeHold);
let knifeReady = false, knifeDraw = 0, knifeSwing = 0, knifeSide = 1, knifeInspect = 0;
function setArms(arms) {
  gunParts[2].clear(); gunParts[2].add(awpModel(arms.awp));
  const prop = sniperProp.children[0];
  prop.clear(); prop.add(awpModel(arms.awp));
  const k = arms.knife; k.position.set(-0.32, -0.185, 0);
  const s = new THREE.Group(); s.add(k); s.scale.setScalar(0.36);
  knifeSpin.add(s);
  knifeReady = true;
  updateAmmoHud();
}
const ease = x => x * x * (3 - 2 * x), clamp01 = x => Math.max(0, Math.min(1, x));
const INSPECT_S = 3;
// F relance l'inspection quand on veut, autant de fois qu'on veut (fondu depuis la position en cours) :
// couteau déjà levé → on repart directement sur les tours
function inspectKnife() {
  if (player.weapon !== 3) return;
  const up = knifeInspect > INSPECT_S * 0.12 && knifeInspect < INSPECT_S * 0.88;
  knifeFrom = { p: knifeHold.position.clone(), q: knifeHold.quaternion.clone(), spin: knifeSpin.rotation.z };
  knifeBlend = 1; knifeSwing = 0; knifeDraw = 0;
  knifeInspect = INSPECT_S * (up ? 0.88 : 1);
  fireSound('swish', 0.35);
}
let knifeFrom = null, knifeBlend = 0;
let quickKnife = 0;      // coup de couteau rapide (clic droit) : le karambit remplace un instant l'arme tenue
function updateKnife(dt) {
  if (player.weapon !== 3 && quickKnife <= 0) return;
  knifeDraw = Math.max(0, knifeDraw - dt / 0.6);
  knifeSwing = Math.max(0, knifeSwing - dt / 0.3);
  knifeInspect = Math.max(0, knifeInspect - dt);
  let x = 0.06, y = 0.02, z = 0.02, rx = 0.25, ry = -0.75, rz = 0.15, spin = 0;
  // sortie : deux tours autour de l'index
  if (knifeDraw > 0) spin = -(1 - ease(1 - knifeDraw)) * Math.PI * 4;
  if (knifeSwing > 0) {
    // entaille en travers de l'écran, une fois dans chaque sens
    const t = 1 - knifeSwing, a = Math.sin(clamp01(t * 1.15) * Math.PI), k = ease(clamp01(t / 0.6));
    x += a * -0.12 + knifeSide * (0.5 - k) * a * 0.75; y += a * 0.16; z -= a * 0.3;
    rz += knifeSide * (k - 0.5) * a * 2.2; ry += knifeSide * a * 0.4;
  } else if (knifeInspect > 0) {
    // inspection : on lève le couteau, on montre les deux faces, puis il tourne vite autour de l'index
    const t = 1 - knifeInspect / INSPECT_S;
    const up = ease(clamp01(t / 0.12)) * ease(clamp01((1 - t) / 0.12));
    x -= up * 0.24; y += up * 0.24; z += up * 0.05;
    rx += up * (-0.15 + Math.sin(t * 14) * 0.08); ry += up * 0.75;
    ry += Math.PI * 2 * ease(clamp01((t - 0.18) / 0.3));
    spin -= Math.PI * 10 * ease(clamp01((t - 0.5) / 0.38));
  }
  knifeHold.position.set(x, y, z);
  knifeHold.rotation.set(rx, ry, rz);
  if (knifeBlend > 0 && knifeFrom) {
    knifeBlend = Math.max(0, knifeBlend - dt / 0.12);
    knifeHold.position.lerp(knifeFrom.p, knifeBlend);
    knifeHold.quaternion.slerp(knifeFrom.q, knifeBlend);
    const turn = Math.PI * 2, d = knifeFrom.spin - spin;
    spin += (d - turn * Math.round(d / turn)) * knifeBlend;      // au plus court
  }
  knifeSpin.rotation.z = spin;
}
function medievalWeapons() {
  // l'emplacement 0 (arbalète) garde son modèle dessiné par le code
  const looks = [null, ['Cleric', 'Cleric_Staff', 1.15]];
  looks.forEach((look, i) => {
    if (!look) return;
    const [cls, node, len] = look;
    const m = Med.weaponModel(cls, node);
    if (!m) return;
    const staff = fitModel(m, len);
    staff.rotation.set(0.12, 0.05, -0.12);
    staff.position.set(0.02, -0.1, -0.2);
    gunParts[i].children.forEach(c => { c.visible = false; });
    gunParts[i].scale.setScalar(1);
    gunParts[i].add(staff);
  });
  const sword = Med.weaponModel('Warrior', 'Warrior_Sword');
  if (sword) {
    arm.children.forEach(c => { c.visible = false; });
    const s = fitModel(sword, 1.1);
    s.position.z = -0.42;     // la poignée dans la main, la lame vers l'avant
    arm.add(s);
    swordMode = true;
  }
  flash.position.set(0, 0.05, -0.85);
}

// corps à corps : karambit (clic droit, F, ou clic gauche s'il est en main), pare les projectiles.
// L'épée ne sert plus que de secours, si le modèle du karambit n'a pas chargé.
function punch(now) {
  const knife = knifeReady;
  const p = player;
  if (!p.alive || p.punchCd > 0) return;
  p.punchCd = P.punchRate;
  if (knife) { knifeSwing = 1; knifeSide = -knifeSide; knifeInspect = 0; knifeDraw = 0; knifeBlend = 0; if (p.weapon !== 3) { quickKnife = 0.3; aiming = false; } }
  else { punchAnim = 1; slashShown = false; sfx('punch'); }
  fireSound('swish');
  const origin = camera.getWorldPosition(new THREE.Vector3());
  const dir = aimDir();
  let hitSomething = false;
  // parade : renvoie les projectiles ennemis proches dans la direction visée
  for (const sh of enemyShots) {
    if (sh.player) continue;
    const to = sh.mesh.position.clone().sub(origin);
    const d = to.length();
    if (d < P.punchRange + 0.8 && to.normalize().dot(dir) > 0.5) {
      sh.player = true;
      sh.vel.copy(dir).multiplyScalar(38);
      sh.born = now;
      sh.mesh.material = new THREE.MeshBasicMaterial({ color: 0xfde047 });
      sh.mesh.scale.setScalar(1.6);
      p.hp = Math.min(100, p.hp + 20);
      banner('PARADE !', '#fde047', 700);
      addStyle(150, 'PARADE');
      hitStop(0.08);
      sfx('parry');
      hitSomething = true;
    }
  }
  for (const e of enemies) {
    if (!e.alive) continue;
    const c = e.mesh.position.clone().add(e.center);
    const to = c.clone().sub(origin);
    const d = to.length();
    if (d < P.punchRange + e.r && to.normalize().dot(dir) > 0.55) {
      e.kb = (e.kb || new THREE.Vector3()).copy(dir).setY(0).normalize().multiplyScalar(14);
      damageEnemy(e, 45, c.clone().addScaledVector(dir, -e.r), false, knife ? 'karambit' : 'épée');
      burst(c.clone().addScaledVector(dir, -e.r), 0xfff3c4, 10, 7);
      hitSomething = true;
    }
  }
  if (PVP) {
    const t = remoteInFront(origin, dir, P.punchRange + 0.5, 0.55);
    protectedUntil = 0;
    if (t) { toParent({ t: 'punch', id: t.id }); burst(t.center(), 0xe5e7eb, 6, 5); hitSomething = true; }
  }
  if (hitSomething) { shake(0.22); p.kick -= 0.03; hitStop(0.05); sfx('hit'); }
}

let stopUntil = 0;
function hitStop(sec) { stopUntil = performance.now() + sec * 1000; }

var ammoReady = false;   // var : connu avant la déclaration de ammo plus bas
// Q : dernière arme tenue (karambit et AWP compris), comme sur CS ; si on ne l'a plus, celle d'avant
let recent = [1];
const hasWeapon = i => (i === 2 ? sniperAmmo > 0 : i === 3 ? knifeReady : true);
function lastWeapon() {
  const w = [...recent, 0, 1].find(i => i !== player.weapon && hasWeapon(i));
  if (w != null) selectWeapon(w);
}
function selectWeapon(i) {
  if (i === player.weapon || !hasWeapon(i)) return;
  recent = [player.weapon, ...recent.filter(w => w !== player.weapon && w !== i)];
  knifeSwing = 0; knifeInspect = 0; quickKnife = 0; knifeBlend = 0;
  if (i === 3) { knifeDraw = 1; fireSound('swish', 0.6); }
  aiming = false;
  player.weapon = i;
  swapAnim = 1;
  document.getElementById('weaponName').textContent = WEAPONS[i].name;
  document.querySelectorAll('#weapons div[data-w]').forEach(d => d.classList.toggle('on', Number(d.dataset.w) === i));
  if (ammoReady) updateAmmoHud();
}
selectWeapon(0); player.weapon = 0; swapAnim = 0; recent = [1];
document.querySelectorAll('#weapons div[data-w]').forEach(d => d.classList.toggle('on', Number(d.dataset.w) === 0));

function updateGun(dt) {
  if (quickKnife > 0) {
    quickKnife -= dt;
    if (quickKnife <= 0) swapAnim = Math.max(swapAnim, 0.3);     // l'arme tenue remonte
  }
  gunParts.forEach((g, i) => { g.visible = i === (quickKnife > 0 ? 3 : player.weapon); });
  gunRecoil *= Math.exp(-dt * 12);
  swapAnim = Math.max(0, swapAnim - dt * 5);
  const speed = Math.hypot(player.vel.x, player.vel.z);
  const sway = player.onGround ? Math.sin(player.bob) * 0.012 * Math.min(1, speed / 9) : 0;
  gun.position.set(0.34 + sway, -0.32 - swapAnim * 0.4 - (swordMode ? punchAnim * 0.3 : 0) + Math.abs(sway) * 0.5, -0.55 + gunRecoil * 0.18);   // le bâton s'abaisse pendant le coup d'épée
  gun.rotation.x = gunRecoil * 0.6;
  flash.intensity *= Math.exp(-dt * 30);
  updateCrossbow(dt, !EMBED || ammo[0] > 0);
  updateAds(dt);
  updateKnife(dt);
  player.punchCd = Math.max(0, player.punchCd - dt);
  punchAnim = Math.max(0, punchAnim - dt * (swordMode ? 3.6 : 4));
  const ext = Math.sin(Math.min(1, (1 - punchAnim) * 1.6) * Math.PI);
  arm.visible = punchAnim > 0;
  if (swordMode) {
    // coup d'épée : petite prise d'élan (15 %), puis taille rapide de droite à gauche, vers le bas
    if (window.__swing != null) punchAnim = 1 - window.__swing;   // outil de test (?debug)
    const t = 1 - punchAnim;
    const wind = Math.min(1, t / 0.15);
    const k = t < 0.15 ? 0 : 1 - Math.pow(1 - Math.min(1, (t - 0.15) / 0.45), 3);
    // la main va de en haut à droite à en bas à gauche ; la lame passe de « levée » à « couchée vers la gauche »
    arm.position.set(0.42 + wind * 0.06 - k * 0.78, -0.3 + wind * 0.06 - k * 0.2, -0.5 - Math.sin(k * Math.PI) * 0.15);
    SWORD_DIR.copy(SWORD_UP).lerp(SWORD_END, k).normalize();
    arm.quaternion.setFromUnitVectors(FORWARD, SWORD_DIR);
    // arc lumineux pendant la taille
    if (t > 0.15 && !slashShown) { slashShown = true; swingRoll = 0.035; }
    const a = t < 0.15 ? 0 : Math.max(0, 1 - (t - 0.15) / 0.4);
    slashArc.visible = a > 0;
    slashArc.children.forEach(m => { m.material.opacity = m.userData.op * a * Math.min(1, k * 3); });
  } else arm.position.set(-0.28 + ext * 0.12, -0.3 + ext * 0.08, -0.45 - ext * 0.35);
  if (punchAnim <= 0) slashArc.visible = false;
}

// ------------------------------------------------------------------ tirs
const raycaster = new THREE.Raycaster();
const rockets = [];
const enemyShots = [];
const tmpV = new THREE.Vector3();

function aimDir() { return new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion); }

// rayon contre les boîtes du niveau (distance au premier mur)
function rayBoxes(origin, dir, maxD) {
  let best = maxD;
  for (const b of boxes) {
    if (b.ghost) continue;
    let tmin = 0, tmax = best;
    let ok = true;
    for (const a of ['x', 'y', 'z']) {
      if (Math.abs(dir[a]) < 1e-8) { if (origin[a] < b.min[a] || origin[a] > b.max[a]) { ok = false; break; } continue; }
      let t1 = (b.min[a] - origin[a]) / dir[a], t2 = (b.max[a] - origin[a]) / dir[a];
      if (t1 > t2) [t1, t2] = [t2, t1];
      tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
      if (tmin > tmax) { ok = false; break; }
    }
    if (ok && tmin < best) best = tmin;
  }
  return best;
}

// munitions (seulement en partie : elles viennent des bonnes réponses)
const ammo = [0, 0];
ammoReady = true;
let emptySent = false;
function updateAmmoHud() {
  document.querySelectorAll('#weapons div[data-w]').forEach(d => {
    const i = Number(d.dataset.w);
    if (i === 2) {
      d.classList.toggle('hidden', sniperAmmo <= 0);
      d.innerHTML = `<kbd>3</kbd> ${WEAPONS[2].name}` + (player.weapon !== 2 ? ` · ${sniperAmmo}` : '');
      return;
    }
    if (i === 3) { d.classList.toggle('hidden', !knifeReady); d.innerHTML = `<kbd>4</kbd> ${WEAPONS[3].name}`; return; }
    d.innerHTML = `<kbd>${i + 1}</kbd> ${WEAPONS[i].name}` + (EMBED && i !== player.weapon ? ` · ${ammo[i]}` : '');
  });
  // gros chiffre : munitions de l'arme en main (rien en entraînement libre : munitions illimitées)
  const big = document.getElementById('ammoBig');
  const left = player.weapon === 3 ? null : player.weapon === 2 ? sniperAmmo : EMBED ? ammo[player.weapon] : null;
  big.textContent = left === null ? '' : String(left);
  big.classList.toggle('empty', left !== null && left <= 0);
}
function fire(now) {
  const p = player;
  if (!p.alive || p.cooldown > 0 || swapAnim > 0.3 || quickKnife > 0) return;
  if (p.weapon === 2) { fireSniper(); return; }
  if (p.weapon === 3) { punch(now); return; }
  if (EMBED) {
    if (ammo[p.weapon] <= 0) {
      const other = 1 - p.weapon;
      if (ammo[other] > 0) selectWeapon(other);
      else if (!emptySent) { emptySent = true; toParent({ t: 'empty' }); }
      return;
    }
    ammo[p.weapon]--;
    updateAmmoHud();
    toParent({ t: 'ammoLeft', ammo: ammo.slice() });
    if (ammo[0] <= 0 && ammo[1] <= 0 && !emptySent) { emptySent = true; setTimeout(() => toParent({ t: 'empty' }), 600); }
  }
  const w = WEAPONS[p.weapon];
  p.cooldown = w.rate;
  p.kick += w.kick;
  gunRecoil = 1;
  flash.intensity = 4;
  flash.color.setHex(w.color);
  const origin = camera.getWorldPosition(new THREE.Vector3());
  const dir = aimDir();
  const muzzle = gun.localToWorld(new THREE.Vector3(0, swordMode ? 0.05 : 0.02, swordMode ? -0.8 : (p.weapon ? -0.55 : -0.35)));
  if (p.weapon === 0) {
    fireSound('twang');
    crossbow.draw = 0;
    const { wallD, hit, rhit, hitD } = traceShot(origin, dir);
    const end = origin.clone().addScaledVector(dir, hitD);
    boltShot(gun.localToWorld(new THREE.Vector3(0, 0.05, -0.45)), end, !rhit && !hit && wallD < 120);
    if (PVP) protectedUntil = 0;
  if (PVP) toParent({ t: 'shoot', hit: rhit ? rhit.id : 0, head: rhit ? rhit.head : false, e: [end.x, end.y, end.z].map(v => +v.toFixed(2)) });
    if (rhit) {
      burst(end, rhit.head ? 0xfde047 : 0xe5e7eb, rhit.head ? 10 : 6, 5);
    } else if (hit) {
      damageEnemy(hit.e, hit.head ? w.dmg * 2 : w.dmg, end, hit.head);
    } else if (wallD < 120) { burst(end, 0xb08a5a, 6, 3); sfx('wood'); }
  } else {
    fireSound('whoosh');
    const fb = makeFireball(muzzle);
    const k = ++rocketSeq;
    rockets.push({ mesh: fb.g, fb, vel: dir.clone().multiplyScalar(w.speed), born: now, trail: 0, k });
    fxSprite('glow', muzzle, { color: 0xffc070, toColor: 0xff5a1a, size: 1.2, grow: 0.8, life: 0.15 });
    if (PVP) { protectedUntil = 0; toParent({ t: 'rocket', k, o: [muzzle.x, muzzle.y, muzzle.z].map(v => +v.toFixed(2)), d: [dir.x, dir.y, dir.z].map(v => +v.toFixed(3)) }); }
  }
}
let rocketSeq = 0;

// premier obstacle sur la ligne de tir : mur, brigand ou autre joueur
function traceShot(origin, dir) {
  const wallD = rayBoxes(origin, dir, 120);
  let hit = null, hitD = wallD;
  for (const e of enemies) {
    if (!e.alive) continue;
    tmpV.copy(e.mesh.position).add(e.center);
    const t = tmpV.clone().sub(origin).dot(dir);
    if (t < 0 || t > hitD) continue;
    const closest = origin.clone().addScaledVector(dir, t);
    const headHit = closest.distanceTo(e.headPos()) < e.headR;
    if (closest.distanceTo(tmpV) < e.r || headHit) { hit = { e, head: headHit }; hitD = t; }
  }
  const rhit = PVP ? rayRemote(origin, dir, hitD) : null;
  if (rhit) hitD = rhit.d;
  return { wallD, hit, rhit, hitD };
}

// ------------------------------------------------------------------ arquebuse : tir, visée, ramassage
// Précise dès que la visée est à moitié levée : le « quickscope » (viser et tirer aussitôt) marche.
function fireSniper() {
  if (sniperAmmo <= 0) return;
  const p = player;
  const scoped = ads > 0.5;
  const origin = camera.getWorldPosition(new THREE.Vector3());
  const dir = aimDir();
  if (!scoped) dir.add(new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(SNIPER.spread * 2)).normalize();
  sniperAmmo--;
  p.cooldown = WEAPONS[2].rate;
  p.kick += WEAPONS[2].kick;
  gunRecoil = 1.6;
  flash.intensity = 6; flash.color.setHex(WEAPONS[2].color);
  shake(0.18);
  fireSound('arquebus');
  if (sniperAmmo > 0) setTimeout(() => { if (player.weapon === 2) fireSound('bolt'); }, 480);   // culasse
  const { wallD, hit, rhit, hitD } = traceShot(origin, dir);
  const end = origin.clone().addScaledVector(dir, hitD);
  const muzzle = gun.localToWorld(new THREE.Vector3(0, 0.02, -1));
  tracer(muzzle, end, 0xffe6b8);
  if (!scoped) puff(muzzle, 0xd8d2c4, 0.5);
  if (PVP) {
    protectedUntil = 0;
    toParent({ t: 'snipe', hit: rhit ? rhit.id : 0, head: !!(rhit && rhit.head), e: [end.x, end.y, end.z].map(v => +v.toFixed(2)) });
    if (rhit) burst(end, 0xfde047, 12, 6);
  }
  if (hit) damageEnemy(hit.e, WEAPONS[2].dmg, end, hit.head, 'arquebuse');
  else if (!rhit && wallD < 120) { burst(end, 0xb08a5a, 12, 5); sfx('wood'); }
  if (!PVP && sniperAmmo <= 0) sniperBackAt = performance.now() + SNIPER.respawn;
  updateAmmoHud();
  // vide : on repasse à l'arbalète une fois le recul passé
  if (sniperAmmo <= 0) setTimeout(() => { if (sniperAmmo <= 0 && player.weapon === 2) lastWeapon(); }, 500);
}
function setSniperAmmo(n) {
  const got = n > 0 && sniperAmmo <= 0;
  sniperAmmo = n;
  if (got) { banner('AWP !', '#e3c98f', 1500); sfx('parry'); selectWeapon(2); }
  else if (n <= 0 && player.weapon === 2) { setTimeout(() => { if (sniperAmmo <= 0 && player.weapon === 2) lastWeapon(); }, 500); }
  updateAmmoHud();
}
// le fusil posé au centre : tourne lentement, avec un halo doré au sol
const sniperProp = new THREE.Group();
{
  const m = makeArquebus(); m.scale.setScalar(1.3); m.position.set(0, 0.9, 0.4); m.rotation.x = 0.25;
  const halo = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.75, 28), new THREE.MeshBasicMaterial({ color: 0xe3b25a, transparent: true, opacity: 0.8, side: THREE.DoubleSide }));
  halo.rotation.x = -Math.PI / 2; halo.position.y = 0.03;
  sniperProp.add(m, halo);
  sniperProp.position.set(SNIPER.x, SNIPER.y, SNIPER.z);
  scene.add(sniperProp);
}
function updateSniperProp(now) {
  if (!PVP && !sniperHere && sniperBackAt && now > sniperBackAt) { sniperHere = true; sniperBackAt = 0; }
  sniperProp.visible = sniperHere;
  sniperProp.children[0].position.y = 0.9 + Math.sin(now / 500) * 0.08;
  sniperProp.rotation.y = now / 1400;
}
function trySniperPickup(now) {
  if (!sniperHere || sniperAmmo > 0 || player.pos.distanceTo(sniperProp.position) > 1.5) return;
  if (PVP) { if (now - pickupAskedAt > 400) { pickupAskedAt = now; toParent({ t: 'pickup' }); } }
  else { sniperHere = false; setSniperAmmo(SNIPER.ammo); }
}
function updateAds(dt) {
  const want = aiming && player.weapon === 2 && player.alive && swapAnim < 0.3 && !(player.cooldown > 0.9) ? 1 : 0;
  ads = want ? Math.min(1, ads + dt / 0.16) : Math.max(0, ads - dt / 0.12);
  document.getElementById('scope').style.opacity = ads > 0.75 ? 1 : 0;
  document.getElementById('crosshair').style.opacity = player.weapon === 2 ? 0 : 1;
  gunParts[2].visible = player.weapon === 2 && ads <= 0.75 && quickKnife <= 0;
}

// couronne d'or au-dessus du premier du classement
const CROWN_MAT = new THREE.MeshLambertMaterial({ color: 0xf0c040, emissive: 0x6b4a08, side: THREE.DoubleSide });
function makeCrown() {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.18, 0.1, 14, 1, true), CROWN_MAT));
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const t = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.15, 4), CROWN_MAT);
    t.position.set(Math.cos(a) * 0.19, 0.11, Math.sin(a) * 0.19); g.add(t);
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 5), new THREE.MeshLambertMaterial({ color: i % 2 ? 0xb3261e : 0x2f5fb3 }));
    b.position.set(Math.cos(a) * 0.2, 0, Math.sin(a) * 0.2); g.add(b);
  }
  return g;
}

function explode(pos, radius, dmg, rocket) {
  fireBoom(pos, radius);
  const d = player.pos.clone().add(new THREE.Vector3(0, 0.9, 0)).distanceTo(pos);
  // rocket jump : poussée + petits dégâts pour soi
  if (d < radius) {
    const push = player.pos.clone().add(new THREE.Vector3(0, 0.9, 0)).sub(pos).normalize();
    const f = (1 - d / radius) * 15;
    player.vel.addScaledVector(push, f);
    if (push.y > 0.3) player.vel.y = Math.max(player.vel.y, f * 0.9);
    player.onGround = false;
    if (!PVP) hurtPlayer(Math.round((1 - d / radius) * 12), false);
  }
  if (PVP && rocket) {
    // le serveur vérifie et applique les dégâts
    const hits = [];
    for (const r of remotes.values()) {
      if (!r.visible) continue;
      const de = r.center().distanceTo(pos);
      if (de < radius + 0.5) hits.push({ id: r.id, dmg: Math.round(dmg * (1 - Math.min(1, de / (radius + 0.5)) * 0.6)) });
    }
    if (hits.length) hitMarker(false);
    toParent({ t: 'boom', k: rocket.k, p: [pos.x, pos.y, pos.z].map(v => +v.toFixed(2)), hits });
  }
  for (const e of enemies) {
    if (!e.alive) continue;
    const de = e.mesh.position.clone().add(e.center).distanceTo(pos);
    if (de < radius + e.r) damageEnemy(e, dmg * (1 - Math.min(1, de / (radius + e.r)) * 0.6), null, false);
  }
}

function updateRockets(dt, now) {
  for (let i = rockets.length - 1; i >= 0; i--) {
    const r = rockets[i];
    const step = r.vel.clone().multiplyScalar(dt);
    const len = step.length();
    const dir = step.clone().divideScalar(len || 1);
    const wallD = rayBoxes(r.mesh.position, dir, len);
    let hitEnemy = false;
    for (const e of enemies) {
      if (e.alive && r.mesh.position.distanceTo(e.mesh.position.clone().add(e.center)) < e.r + 0.3) { hitEnemy = true; break; }
    }
    if (PVP && !r.remote) for (const o of remotes.values()) {
      if (o.visible && r.mesh.position.distanceTo(o.center()) < 0.8) { hitEnemy = true; break; }
    }
    if (r.remote && (wallD < len || now - r.born > 4000)) {
      // roquette d'un autre joueur : l'explosion visible arrive avec le message du serveur
      disposeFireball(r); rockets.splice(i, 1);
      continue;
    }
    if (!r.remote && (wallD < len || hitEnemy || now - r.born > 4000)) {
      r.mesh.position.addScaledVector(dir, Math.min(wallD, len));
      explode(r.mesh.position.clone(), WEAPONS[1].splash, WEAPONS[1].dmg, r);
      disposeFireball(r);
      rockets.splice(i, 1);
      continue;
    }
    r.mesh.position.add(step);
    fireballTrail(r, dt, now);
  }
}

// ------------------------------------------------------------------ ennemis
const enemies = [];
const dying = [];
const robotMats = {
  body: new THREE.MeshLambertMaterial({ color: 0x9ca3af }),
  eye: new THREE.MeshBasicMaterial({ color: 0xf87171 }),
  drone: new THREE.MeshLambertMaterial({ color: 0x60a5fa }),
};

let enemyCount = 0;
function makeRobot(x, z, flying) {
  const g = new THREE.Group();
  let ch = null;
  const mat = new THREE.MeshLambertMaterial({ color: flying ? 0x60a5fa : 0x9ca3af });
  if (flying) {
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55, 0), mat); g.add(core);
    for (const s of [-1, 1]) { const wing = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.06, 0.3), mat); wing.position.x = s * 0.7; g.add(wing); }
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), robotMats.eye); eye.position.set(0, 0, -0.5); g.add(eye);
  } else if (Med.ready.chars) {
    // brigand : un personnage du pack, dans des tons sombres
    ch = Med.createCharacter(['Rogue', 'Warrior', 'Monk'][enemyCount++ % 3]);
    ch.play('Run', 0);
    g.add(ch.root);
  } else {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.1, 0.6), mat); body.position.y = 0.95; g.add(body);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.45, 0.5), mat); head.position.y = 1.75; g.add(head);
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.1, 0.05), robotMats.eye); eye.position.set(0, 1.78, -0.26); g.add(eye);
    for (const s of [-1, 1]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.45, 0.25), mat); leg.position.set(s * 0.22, 0.22, 0); g.add(leg); }
  }
  g.position.set(x, flying ? 3.5 + Math.random() * 2 : 0, z);
  scene.add(g);
  const e = {
    mesh: g, mat, flying, ch, hp: flying ? 60 : 100, alive: true, r: flying ? 0.7 : 0.6,
    center: new THREE.Vector3(0, flying ? 0 : 1, 0), headR: flying ? 0.25 : 0.32,
    nextShot: performance.now() + 1500 + Math.random() * 2000, flashT: 0, vel: new THREE.Vector3(),
    headPos() { return flying ? g.position.clone() : g.position.clone().add(new THREE.Vector3(0, 1.75, 0)); },
  };
  enemies.push(e);
  burst(g.position.clone().add(e.center), 0xa78bfa, 16, 5);
}

let wave = 0, score = 0, waveTimer = 0;
function startWave() {
  wave++;
  document.getElementById('wave').textContent = wave;
  banner(`Vague ${wave}`);
  const n = 3 + wave * 2;
  for (let i = 0; i < n; i++) {
    const [x, z] = MAP.robots[i % MAP.robots.length];
    setTimeout(() => makeRobot(x + (Math.random() - 0.5) * 3, z + (Math.random() - 0.5) * 3, wave >= 2 && i % 3 === 2), i * 350);
  }
}

function damageEnemy(e, dmg, at, head, how) {
  if (!e.alive) return;
  e.hp -= dmg;
  e.flashT = 0.08;
  hitMarker(e.hp <= 0);
  if (e.hp > 0) addXp(head ? 20 : 10, head ? 'TÊTE' : 'TOUCHÉ');
  if (at) burst(at, head ? 0xfde047 : 0xe5e7eb, head ? 10 : 6, 5);
  if (e.hp <= 0) {
    e.alive = false;
    score++;
    // style à la Ultrakill : variété et prise de risque rapportent plus
    const close = e.mesh.position.distanceTo(player.pos) < 6;
    addStyle(100, 'ÉTOURDI');
    if (head) addStyle(60, 'TÊTE');
    if (!player.onGround) addStyle(60, 'EN L\'AIR');
    if (how === 'épée') addStyle(80, 'ÉPÉE');
    if (how === 'karambit') addStyle(80, 'KARAMBIT');
    if (how === 'arquebuse' && ads < 1) addStyle(80, ads > 0.5 ? 'VISÉE ÉCLAIR' : 'SANS VISER');
    if (how === 'parade') addStyle(120, 'RENVOI');
    if (how === 'piqué') addStyle(80, 'PIQUÉ');
    if (close) { player.hp = Math.min(100, player.hp + 10); addStyle(30, 'AU CONTACT'); }
    toParent({ t: 'kill', head: !!head, air: !player.onGround, how: how || '' });
    document.getElementById('score').textContent = score;
    const c = e.mesh.position.clone().add(e.center);
    burst(c, e.flying ? 0x60a5fa : 0x9ca3af, 22, 8, true);
    burst(c, 0xfde047, 10, 6);
    sfx('kill');
    if (e.ch) {
      // le brigand s'effondre puis disparaît
      e.ch.flash(false);
      e.ch.once('Death');
      dying.push({ e, until: performance.now() + 1400 });
    } else scene.remove(e.mesh);
  }
}

function updateEnemies(dt, now) {
  const target = player.pos.clone().add(new THREE.Vector3(0, 1.2, 0));
  for (const e of enemies) {
    if (!e.alive) continue;
    const pos = e.mesh.position;
    const to = target.clone().sub(pos.clone().add(e.center));
    const dist = to.length();
    e.mesh.rotation.y = Math.atan2(-to.x, -to.z);
    if (e.flying) {
      // tourne autour du joueur à distance
      const desired = target.clone().add(new THREE.Vector3(Math.sin(now / 1500 + e.r * 10) * 9, 3 + Math.sin(now / 900) * 1.5, Math.cos(now / 1500 + e.r * 10) * 9));
      e.vel.lerp(desired.sub(pos).multiplyScalar(0.8), Math.min(1, dt * 2));
      pos.addScaledVector(e.vel, dt);
      pos.y = Math.max(1.5, Math.min(Math.max(7, player.pos.y + 5), pos.y));
    } else if (e.kb && e.kb.lengthSq() > 0.5) {
      const nx = pos.x + e.kb.x * dt, nz = pos.z + e.kb.z * dt;
      if (!blocked(nx, pos.z, pos.y)) pos.x = nx;
      if (!blocked(pos.x, nz, pos.y)) pos.z = nz;
      e.kb.multiplyScalar(Math.exp(-dt * 6));
    } else if (dist > 4) {
      const dir = new THREE.Vector3(to.x, 0, to.z).normalize();
      const sp = 3.6 + wave * 0.15;
      const nx = pos.x + dir.x * sp * dt, nz = pos.z + dir.z * sp * dt;
      // contourne grossièrement les obstacles
      if (!blocked(nx, pos.z, pos.y)) pos.x = nx; else if (!blocked(pos.x, pos.z + Math.sign(dir.z || 1) * sp * dt, pos.y)) pos.z += Math.sign(dir.z || 1) * sp * dt;
      if (!blocked(pos.x, nz, pos.y)) pos.z = nz; else if (!blocked(pos.x + Math.sign(dir.x || 1) * sp * dt, pos.z, pos.y)) pos.x += Math.sign(dir.x || 1) * sp * dt;
      e.mesh.children.forEach((c, i) => { if (i >= 3) c.position.z = Math.sin(now / 120 + i * Math.PI) * 0.15; });
    }
    if (MAP.water && !e.flying) pos.y += (groundAt(pos.x, pos.z) - pos.y) * Math.min(1, dt * 10);
    if (e.flashT > 0) { e.flashT -= dt; e.mat.emissive.setHex(0xffffff); } else e.mat.emissive.setHex(0x000000);
    if (e.ch) {
      e.ch.flash(e.flashT > 0);
      e.ch.update(dt);
      e.ch.play(dist > 4 || (e.kb && e.kb.lengthSq() > 0.5) ? 'Run' : 'Idle_Attacking');
    }
    // tir
    if (now > e.nextShot && dist < 40 && player.alive) {
      const from = e.headPos();
      const d = target.clone().sub(from).normalize();
      if (rayBoxes(from, d, dist) >= dist - 0.5) {
        const m = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), new THREE.MeshBasicMaterial({ color: 0xf472b6 }));
        m.position.copy(from);
        scene.add(m);
        enemyShots.push({ mesh: m, vel: d.multiplyScalar(13 + wave * 0.5), born: now });
        if (e.ch) e.ch.once('Punch', 'Idle_Attacking');
      }
      e.nextShot = now + (e.flying ? 1800 : 2400) + Math.random() * 1200;
    }
  }
  for (let i = enemies.length - 1; i >= 0; i--) if (!enemies[i].alive) enemies.splice(i, 1);
  for (let i = dying.length - 1; i >= 0; i--) {
    const d = dying[i];
    d.e.ch.update(dt);
    if (now > d.until) { scene.remove(d.e.mesh); d.e.ch.dispose(); dying.splice(i, 1); }
  }
  if (!enemies.length && started && player.alive) {
    waveTimer += dt;
    if (waveTimer > 2.5) { waveTimer = 0; startWave(); }
  }
}

function blocked(x, z, y = 0) {
  for (const b of boxes) {
    if (b.max.y <= 0.3) continue;
    if (x + 0.5 > b.min.x && x - 0.5 < b.max.x && z + 0.5 > b.min.z && z - 0.5 < b.max.z && b.min.y < y + 1.8) return true;
  }
  return false;
}

function updateEnemyShots(dt, now) {
  const body = player.pos.clone().add(new THREE.Vector3(0, 0.9, 0));
  for (let i = enemyShots.length - 1; i >= 0; i--) {
    const s = enemyShots[i];
    const step = s.vel.clone().multiplyScalar(dt);
    const len = step.length();
    const wallD = rayBoxes(s.mesh.position, step.clone().divideScalar(len || 1), len);
    s.mesh.position.add(step);
    let dead = wallD < len || now - s.born > 5000;
    if (s.player) {
      for (const e of enemies) {
        if (e.alive && s.mesh.position.distanceTo(e.mesh.position.clone().add(e.center)) < e.r + 0.4) {
          damageEnemy(e, 150, s.mesh.position.clone(), false, 'parade'); dead = true; break;
        }
      }
    } else if (!dead && player.alive && s.mesh.position.distanceTo(body) < 0.9) { hurtPlayer(12, true); dead = true; }
    if (dead) { burst(s.mesh.position.clone(), 0xf472b6, 6, 4); scene.remove(s.mesh); s.mesh.geometry.dispose(); enemyShots.splice(i, 1); }
  }
}

// onde de choc du piqué au sol
function slamWave() {
  ring(player.pos.clone(), 4.5, 0xc4b5fd);
  if (PVP) {
    for (const r of remotes.values()) if (r.visible && r.pos.distanceTo(player.pos) < 4.5) toParent({ t: 'punch', id: r.id, slam: true });
  }
  for (const e of enemies) {
    if (!e.alive) continue;
    const d = e.mesh.position.distanceTo(player.pos);
    if (d < 4.5) damageEnemy(e, 45, null, false, 'piqué');
  }
}

function hurtPlayer(n, fromEnemy) {
  if (!player.alive || n <= 0) return;
  player.hp -= n;
  player.lastHurt = performance.now();
  document.getElementById('damage').style.boxShadow = `inset 0 0 160px rgba(220,38,38,${fromEnemy ? 0.7 : 0.35})`;
  setTimeout(() => { document.getElementById('damage').style.boxShadow = 'inset 0 0 160px rgba(220,38,38,0)'; }, 120);
  shake(fromEnemy ? 0.25 : 0.1);
  if (player.hp <= 0) {
    player.hp = 0;
    player.alive = false;
    banner(EMBED ? 'Étourdi !' : 'Étourdi ! R pour recommencer', '#f87171', EMBED ? 1500 : 999999);
    sfx('down');
    toParent({ t: 'down' });
  }
}

function restart() {
  sniperAmmo = 0; aiming = false; ads = 0; sniperBackAt = 0;
  if (!PVP) sniperHere = true;
  if (player.weapon === 2) selectWeapon(0);
  updateAmmoHud();
  for (const e of [...enemies, ...dying.map(d => d.e)]) scene.remove(e.mesh);
  enemies.length = 0; dying.length = 0;
  for (const s of enemyShots) scene.remove(s.mesh);
  for (const r of rockets) disposeFireball(r);
  enemyShots.length = 0; rockets.length = 0;
  Object.assign(player, { hp: 100, alive: true, dash: P.dashCharges, slamming: false, sliding: false, airJumps: 1, wallJumps: P.wallJumps });
  style = 0; styleFeed.length = 0;
  player.pos.set(...MAP.start); player.vel.set(0, 0, 0); player.yaw = 0; player.pitch = 0;
  if (PVP && lastSpawn) { player.pos.set(lastSpawn.x, lastSpawn.y + 0.5, lastSpawn.z); player.yaw = lastSpawn.yaw || 0; }
  wave = 0; score = 0; waveTimer = 0;
  document.getElementById('score').textContent = '0';
  hideBanner();
  if (!PVP) startWave();
}


// ------------------------------------------------------------------ boule de feu
// Tout est dessiné à la main (pas d'asset) : un cœur brillant, un halo additif, une lumière qui éclaire le
// décor, une traînée de flammes et de fumée ; à l'impact, flash, boules de feu qui gonflent, fumée,
// braises, onde de choc et trace noire au sol.
function glowTexture(stops) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [at, col] of stops) grd.addColorStop(at, col);
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const FX_TEX = {
  glow: glowTexture([[0, 'rgba(255,255,255,1)'], [0.25, 'rgba(255,230,160,.9)'], [0.6, 'rgba(255,140,40,.35)'], [1, 'rgba(255,80,0,0)']]),
  flame: glowTexture([[0, 'rgba(255,255,255,1)'], [0.35, 'rgba(255,255,255,.6)'], [1, 'rgba(255,255,255,0)']]),
  smoke: glowTexture([[0, 'rgba(255,255,255,.55)'], [0.6, 'rgba(255,255,255,.2)'], [1, 'rgba(255,255,255,0)']]),
};
const fxSprites = [];
const fxMatPool = [];
function fxSprite(kind, pos, o) {
  const additive = kind !== 'smoke';
  const mat = fxMatPool.pop() || new THREE.SpriteMaterial({ transparent: true, depthWrite: false });
  mat.map = FX_TEX[kind === 'smoke' ? 'smoke' : kind === 'glow' ? 'glow' : 'flame'];
  mat.blending = additive ? THREE.AdditiveBlending : THREE.NormalBlending;
  mat.color.setHex(o.color);
  mat.opacity = o.opacity ?? 1;
  mat.rotation = Math.random() * Math.PI * 2;
  mat.needsUpdate = true;
  const sp = new THREE.Sprite(mat);
  sp.position.copy(pos);
  sp.scale.setScalar(o.size);
  sp.renderOrder = additive ? 3 : 2;
  scene.add(sp);
  fxSprites.push({ sp, mat, t: 0, life: o.life, size: o.size, grow: o.grow || 0, vel: o.vel || new THREE.Vector3(), rise: o.rise || 0,
    c0: new THREE.Color(o.color), c1: new THREE.Color(o.toColor ?? o.color), op: o.opacity ?? 1, spin: (Math.random() - 0.5) * 2 });
}
function updateFx(dt) {
  for (let i = fxSprites.length - 1; i >= 0; i--) {
    const f = fxSprites[i];
    f.t += dt / f.life;
    if (f.t >= 1) { scene.remove(f.sp); fxMatPool.push(f.mat); fxSprites.splice(i, 1); continue; }
    f.vel.y += f.rise * dt;
    f.vel.multiplyScalar(Math.exp(-dt * 2.2));
    f.sp.position.addScaledVector(f.vel, dt);
    f.sp.scale.setScalar(f.size * (1 + f.grow * f.t));
    f.mat.color.copy(f.c0).lerp(f.c1, f.t);
    f.mat.opacity = f.op * (1 - f.t) * (f.t < 0.08 ? f.t / 0.08 : 1);
    f.mat.rotation += f.spin * dt;
  }
  for (let i = fireLights.length - 1; i >= 0; i--) {
    const l = fireLights[i];
    l.t += dt / l.life;
    if (l.t >= 1) { freeLight(l.light); fireLights.splice(i, 1); continue; }
    l.light.intensity = l.power * (1 - l.t) * (1 - l.t);
  }
  for (let i = scorches.length - 1; i >= 0; i--) {
    const s2 = scorches[i];
    s2.t += dt / 8;
    if (s2.t >= 1) { scene.remove(s2.mesh); s2.mesh.material.dispose(); scorches.splice(i, 1); continue; }
    s2.mesh.material.opacity = 0.55 * Math.min(1, (1 - s2.t) * 3);
  }
}
const fireLights = [], scorches = [];
// lumières réservées une fois pour toutes : en ajouter / retirer en cours de jeu ferait recompiler les
// matériaux (saccades). Une lumière libre a une intensité nulle.
const LIGHT_POOL = Array.from({ length: 4 }, () => {
  const l = new THREE.PointLight(0xff8a2a, 0, 9, 1.6);
  l.userData.busy = false;
  scene.add(l);
  return l;
});
function takeLight() {
  const l = LIGHT_POOL.find(x => !x.userData.busy);
  if (l) l.userData.busy = true;
  return l || null;
}
function freeLight(l) { if (l) { l.intensity = 0; l.userData.busy = false; } }
const scorchGeo = new THREE.CircleGeometry(1, 24);
const scorchTex = glowTexture([[0, 'rgba(20,12,8,1)'], [0.55, 'rgba(30,18,10,.8)'], [1, 'rgba(30,18,10,0)']]);

function makeFireball(pos) {
  const g = new THREE.Group();
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.36, 16, 12), new THREE.MeshBasicMaterial({ color: 0xfff4d0 }));
  g.add(core);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: FX_TEX.glow, color: 0xff9a3c, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
  halo.scale.setScalar(2.6);
  g.add(halo);
  // langues de feu qui tournent autour du cœur
  const tongues = [];
  for (let i = 0; i < 4; i++) {
    const t = new THREE.Sprite(new THREE.SpriteMaterial({ map: FX_TEX.flame, color: i % 2 ? 0xff7a1a : 0xffb347, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.9 }));
    t.scale.setScalar(1.1);
    g.add(t);
    tongues.push(t);
  }
  const light = takeLight();
  if (light) { light.distance = 9; light.position.copy(pos); }
  g.position.copy(pos);
  scene.add(g);
  return { g, halo, light, core, tongues };
}
function disposeFireball(r) {
  scene.remove(r.mesh);
  freeLight(r.fb.light);
  r.fb.core.geometry.dispose(); r.fb.core.material.dispose(); r.fb.halo.material.dispose();
  r.fb.tongues.forEach(t => t.material.dispose());
}
// flammes et fumée derrière la boule pendant le vol
function fireballTrail(r, dt, now) {
  const p = r.mesh.position;
  const flick = 1 + Math.sin(now / 35 + r.k) * 0.12 + (Math.random() - 0.5) * 0.15;
  r.fb.halo.scale.setScalar(2.6 * flick);
  r.fb.tongues.forEach((t, i) => {
    const a = now / 90 + i * Math.PI / 2;
    t.position.set(Math.cos(a) * 0.22, Math.sin(a * 1.3) * 0.22, Math.sin(a) * 0.22);
    t.scale.setScalar(0.9 + Math.random() * 0.5);
    t.material.rotation = a;
  });
  if (r.fb.light) { r.fb.light.intensity = 5 + Math.random() * 2; r.fb.light.position.copy(p); }
  r.trail += dt;
  while (r.trail > 0.012) {
    r.trail -= 0.012;
    const back = r.vel.clone().normalize().multiplyScalar(-0.15 - Math.random() * 0.2);
    const jitter = new THREE.Vector3((Math.random() - 0.5) * 0.18, (Math.random() - 0.5) * 0.18, (Math.random() - 0.5) * 0.18);
    fxSprite('flame', p.clone().add(back).add(jitter), { color: 0xffd27a, toColor: 0xb3260a, size: 0.95 + Math.random() * 0.4, grow: -0.6, life: 0.3 + Math.random() * 0.12, vel: back.multiplyScalar(2), rise: 2 });
    if (Math.random() < 0.35) fxSprite('smoke', p.clone().add(jitter), { color: 0x3b302a, toColor: 0x6b625a, size: 0.6, grow: 2.4, life: 0.8 + Math.random() * 0.4, opacity: 0.45, rise: 1.2 });
  }
}
// explosion de la boule de feu (vue par tout le monde)
function fireBoom(pos, radius) {
  const flash = takeLight();
  if (flash) {
    flash.distance = radius * 6;
    flash.position.copy(pos).add(new THREE.Vector3(0, 0.5, 0));
    fireLights.push({ light: flash, t: 0, life: 0.6, power: 30 });
  }
  fxSprite('glow', pos, { color: 0xffffff, toColor: 0xff8a2a, size: radius * 1.2, grow: 1.4, life: 0.25 });
  for (let i = 0; i < 16; i++) {
    const v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5).normalize().multiplyScalar(radius * (1.2 + Math.random() * 1.6));
    fxSprite('flame', pos, { color: 0xffe08a, toColor: 0xa11d06, size: 1.1 + Math.random() * 0.9, grow: 1.1, life: 0.45 + Math.random() * 0.35, vel: v, rise: 3 });
  }
  for (let i = 0; i < 10; i++) {
    const v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.6 + 0.3, Math.random() - 0.5).multiplyScalar(radius * 1.2);
    fxSprite('smoke', pos.clone().add(new THREE.Vector3(0, 0.3, 0)), { color: 0x2c241f, toColor: 0x6d655d, size: 1.4 + Math.random(), grow: 1.8, life: 1.4 + Math.random() * 0.8, vel: v, rise: 1.5, opacity: 0.7 });
  }
  burst(pos, 0xffb347, 22, 13);      // braises
  burst(pos, 0xfff1c1, 10, 8);
  ring(pos, radius * 1.3, 0xff9a3c);
  // trace noire au sol
  if (pos.y < 1.2) {
    const m = new THREE.Mesh(scorchGeo, new THREE.MeshBasicMaterial({ map: scorchTex, transparent: true, depthWrite: false, opacity: 0.55 }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(pos.x, 0.02 + Math.random() * 0.01, pos.z);
    m.scale.setScalar(radius * 0.7);
    scene.add(m);
    scorches.push({ mesh: m, t: 0 });
    if (scorches.length > 12) { const o = scorches.shift(); scene.remove(o.mesh); o.mesh.material.dispose(); }
  }
  const d = player.pos.clone().add(new THREE.Vector3(0, 0.9, 0)).distanceTo(pos);
  fireSound('boom', Math.max(0.15, 1 - d / 45));
  shake(Math.max(0, 0.7 - d / 25));
}

// sons de feu : bruit filtré (souffle) plutôt qu'un simple bip
let noiseBuf = null;
function fireSound(kind, vol = 1) {
  if (SPEC) return;   // régie du prof : sans son
  try {
    if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
    const t = audio.currentTime;
    if (!noiseBuf) {
      noiseBuf = audio.createBuffer(1, audio.sampleRate * 1.5, audio.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const src = audio.createBufferSource(); src.buffer = noiseBuf;
    const f = audio.createBiquadFilter(), g = audio.createGain();
    src.connect(f); f.connect(g); g.connect(audio.destination);
    if (kind === 'eau') {
      // éclaboussure : bruit filtré qui descend
      f.type = 'bandpass'; f.Q.value = 0.7;
      f.frequency.setValueAtTime(1500 + Math.random() * 500, t); f.frequency.exponentialRampToValueAtTime(420, t + 0.24);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.28 * vol, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0008, t + 0.3);
      src.start(t, Math.random()); src.stop(t + 0.32);
    } else if (kind === 'tick') {
      // toucher : petit claquement métallique double, très court
      f.type = 'highpass'; f.frequency.value = 5000;
      g.gain.setValueAtTime(0.22 * vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.03);
      src.start(t, Math.random()); src.stop(t + 0.04);
      for (const [d, fr] of [[0, 1750], [0.045, 2350]]) {
        const o = audio.createOscillator(), og = audio.createGain();
        o.type = 'square'; o.frequency.value = fr;
        og.gain.setValueAtTime(0.0001, t + d); og.gain.linearRampToValueAtTime(0.07 * vol, t + d + 0.003); og.gain.exponentialRampToValueAtTime(0.0005, t + d + 0.05);
        o.connect(og); og.connect(audio.destination); o.start(t + d); o.stop(t + d + 0.06);
      }
    } else if (kind === 'bolt') {
      // culasse : deux déclics de métal, ouvrir puis refermer
      f.type = 'bandpass'; f.Q.value = 5; f.frequency.setValueAtTime(2100, t); f.frequency.setValueAtTime(1500, t + 0.2);
      g.gain.setValueAtTime(0.0001, t);
      for (const d of [0, 0.07, 0.22, 0.3]) { g.gain.setValueAtTime(0.5 * vol, t + d); g.gain.exponentialRampToValueAtTime(0.0005, t + d + 0.045); }
      src.start(t, Math.random() * 0.5); src.stop(t + 0.4);
    } else if (kind === 'arquebus') {
      // poudre noire : claquement, coup grave, puis longue traîne
      f.type = 'lowpass';
      f.frequency.setValueAtTime(9000, t); f.frequency.exponentialRampToValueAtTime(260, t + 0.9);
      g.gain.setValueAtTime(0.8 * vol, t); g.gain.exponentialRampToValueAtTime(0.14 * vol, t + 0.14); g.gain.exponentialRampToValueAtTime(0.001, t + 1.2);
      src.start(t); src.stop(t + 1.25);
      const o = audio.createOscillator(), og = audio.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.25);
      og.gain.setValueAtTime(0.7 * vol, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      o.connect(og); og.connect(audio.destination); o.start(t); o.stop(t + 0.4);
    } else if (kind === 'twang') {
      // claquement sec de la corde + vibration grave
      f.type = 'bandpass'; f.Q.value = 2;
      f.frequency.setValueAtTime(3200, t); f.frequency.exponentialRampToValueAtTime(900, t + 0.06);
      g.gain.setValueAtTime(0.35 * vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
      src.start(t, Math.random()); src.stop(t + 0.1);
      const o = audio.createOscillator(), og = audio.createGain();
      o.type = 'triangle'; o.frequency.setValueAtTime(190, t); o.frequency.exponentialRampToValueAtTime(120, t + 0.2);
      og.gain.setValueAtTime(0.22 * vol, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      o.connect(og); og.connect(audio.destination); o.start(t); o.stop(t + 0.25);
    } else if (kind === 'swish') {
      f.type = 'bandpass'; f.Q.value = 1.4;
      f.frequency.setValueAtTime(2600, t + 0.04); f.frequency.exponentialRampToValueAtTime(700, t + 0.2);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25 * vol, t + 0.07); g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      src.start(t, Math.random()); src.stop(t + 0.25);
    } else if (kind === 'whoosh') {
      f.type = 'bandpass'; f.Q.value = 0.8;
      f.frequency.setValueAtTime(400, t); f.frequency.exponentialRampToValueAtTime(1800, t + 0.35);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.22 * vol, t + 0.05); g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
      src.start(t); src.stop(t + 0.5);
    } else {
      f.type = 'lowpass';
      f.frequency.setValueAtTime(2400, t); f.frequency.exponentialRampToValueAtTime(140, t + 1.1);
      g.gain.setValueAtTime(0.7 * vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 1.2);
      src.start(t); src.stop(t + 1.25);
      // coup sourd
      const o = audio.createOscillator(), og = audio.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(35, t + 0.4);
      og.gain.setValueAtTime(0.6 * vol, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
      o.connect(og); og.connect(audio.destination); o.start(t); o.stop(t + 0.5);
    }
  } catch (e) { /* son indisponible */ }
}

// ------------------------------------------------------------------ effets
const particles = [];
const partGeo = new THREE.BoxGeometry(0.12, 0.12, 0.12);
const matCache = new Map();
function partMat(color) {
  if (!matCache.has(color)) matCache.set(color, new THREE.MeshBasicMaterial({ color, transparent: true }));
  return matCache.get(color);
}
function burst(pos, color, n, speed, chunky) {
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(partGeo, partMat(color));
    m.position.copy(pos);
    const s = chunky ? 1.5 + Math.random() * 2 : 0.5 + Math.random();
    m.scale.setScalar(s);
    scene.add(m);
    particles.push({
      mesh: m, vel: new THREE.Vector3((Math.random() - 0.5), Math.random() * 0.8 + 0.1, (Math.random() - 0.5)).normalize().multiplyScalar(speed * (0.4 + Math.random() * 0.6)),
      life: 0.5 + Math.random() * 0.5, grav: chunky ? 18 : 8, spin: (Math.random() - 0.5) * 12,
    });
  }
}
function puff(pos, color, life) {
  const m = new THREE.Mesh(partGeo, partMat(color));
  m.position.copy(pos);
  m.scale.setScalar(1.6);
  scene.add(m);
  particles.push({ mesh: m, vel: new THREE.Vector3(0, 0.4, 0), life, grav: -1, spin: 3 });
}
const rings = [];
function ring(pos, radius, color) {
  const m = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 32), new THREE.MeshBasicMaterial({ color, transparent: true, side: THREE.DoubleSide }));
  m.position.copy(pos); m.position.y += 0.1;
  m.rotation.x = -Math.PI / 2;
  scene.add(m);
  rings.push({ mesh: m, radius, t: 0 });
}
const tracers = [];
function tracer(a, b, color) {
  const geo = new THREE.BufferGeometry().setFromPoints([a, b]);
  const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color, transparent: true }));
  scene.add(line);
  tracers.push({ line, t: 0 });
}
function updateEffects(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const q = particles[i];
    q.life -= dt;
    if (q.life <= 0) { scene.remove(q.mesh); particles.splice(i, 1); continue; }
    q.vel.y -= q.grav * dt;
    q.mesh.position.addScaledVector(q.vel, dt);
    if (q.mesh.position.y < 0.05) { q.mesh.position.y = 0.05; q.vel.multiplyScalar(0.5); q.vel.y = Math.abs(q.vel.y) * 0.4; }
    q.mesh.rotation.x += q.spin * dt; q.mesh.rotation.y += q.spin * dt;
    q.mesh.scale.multiplyScalar(Math.exp(-dt * 1.5));
  }
  for (let i = rings.length - 1; i >= 0; i--) {
    const r = rings[i];
    r.t += dt * 2.5;
    if (r.t >= 1) { scene.remove(r.mesh); r.mesh.geometry.dispose(); r.mesh.material.dispose(); rings.splice(i, 1); continue; }
    r.mesh.scale.setScalar(r.radius * (0.2 + r.t));
    r.mesh.material.opacity = 1 - r.t;
  }
  for (let i = tracers.length - 1; i >= 0; i--) {
    const t = tracers[i];
    t.t += dt * 8;
    if (t.t >= 1) { scene.remove(t.line); t.line.geometry.dispose(); t.line.material.dispose(); tracers.splice(i, 1); continue; }
    t.line.material.opacity = 1 - t.t;
  }
}
let shakeAmt = 0;
function shake(a) { shakeAmt = Math.max(shakeAmt, a); }

// petits sons synthétisés (aucun fichier à télécharger)
let audio = null;
const SAMPLE = { punch: ['sword', 0.6], hit: ['hit', 0.45], kill: ['kill', 0.35], parry: ['parry', 0.5], jump: ['jump', 0.35],
  dash: ['dash', 0.45], slide: ['slide', 0.4], down: ['down', 0.6], step: ['step', 0.18], land: ['land', 0.3], wood: ['wood', 0.35] };
let soundsLoading = false;
function sfx(kind) {
  if (SPEC) return;   // régie du prof : sans son
  try {
    if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
    if (!soundsLoading && Med.loadLevelAssets) { soundsLoading = true; Med.loadSounds(audio).catch(() => {}); }
    if (SAMPLE[kind] && Med.playSound(audio, SAMPLE[kind][0], SAMPLE[kind][1])) return;
    const t = audio.currentTime;
    const o = audio.createOscillator(), g = audio.createGain();
    o.connect(g); g.connect(audio.destination);
    const S = {
      shot: ['square', 520, 120, 0.12, 0.12], rocket: ['sawtooth', 160, 60, 0.25, 0.12], boom: ['sawtooth', 90, 30, 0.45, 0.2],
      jump: ['sine', 300, 520, 0.08, 0.05], dash: ['triangle', 700, 300, 0.12, 0.08], kill: ['square', 880, 1320, 0.12, 0.08],
      hit: ['square', 1200, 1200, 0.03, 0.04], down: ['sawtooth', 300, 60, 0.6, 0.15],
      slide: ['triangle', 220, 120, 0.2, 0.06], punch: ['square', 180, 80, 0.08, 0.1], parry: ['triangle', 1400, 2400, 0.2, 0.12],
    }[kind];
    if (!S) return;
    o.type = S[0];
    o.frequency.setValueAtTime(S[1], t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, S[2]), t + S[3]);
    g.gain.setValueAtTime(S[4], t);
    g.gain.exponentialRampToValueAtTime(0.001, t + S[3]);
    o.start(t); o.stop(t + S[3] + 0.02);
  } catch (e) { /* son indisponible */ }
}

// ------------------------------------------------------------------ interface
let bannerTimer = 0;
function banner(text, color = '#fde68a', ms = 1500) {
  const b = document.getElementById('banner');
  b.textContent = text; b.style.color = color; b.style.opacity = 1;
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(hideBanner, ms);
}
function hideBanner() { document.getElementById('banner').style.opacity = 0; }
let hitTimer = 0;
function hitMarker(kill) {
  const h = document.getElementById('hitmark');
  h.classList.toggle('kill', kill);
  // relance l'animation (croix qui claque) même si la précédente n'est pas finie
  h.classList.remove('pop'); void h.offsetWidth; h.classList.add('pop');
  sfx(kill ? 'kill' : 'hit');
  fireSound('tick', kill ? 1 : 0.7);
}

// points qui s'affichent près du viseur : les gains rapprochés s'additionnent
let xpSum = 0, xpTimer = 0;
function addXp(points, label) {
  xpSum += points;
  const box = document.getElementById('xp'), sum = document.getElementById('xpSum');
  sum.textContent = '+' + xpSum;
  sum.classList.remove('pop'); void sum.offsetWidth; sum.classList.add('pop');
  box.style.opacity = 1;
  const line = document.createElement('div');
  line.textContent = `${label} +${points}`;
  const list = document.getElementById('xpLines');
  list.append(line);
  while (list.children.length > 4) list.firstChild.remove();
  clearTimeout(xpTimer);
  xpTimer = setTimeout(() => { box.style.opacity = 0; xpSum = 0; setTimeout(() => { if (!xpSum) list.replaceChildren(); }, 300); }, 1500);
}

// compteur de style (inspiré d'Ultrakill)
const RANKS = [
  { min: 0, letter: 'D', name: 'Destructeur', color: '#60a5fa' },
  { min: 250, letter: 'C', name: 'Chaotique', color: '#4ade80' },
  { min: 550, letter: 'B', name: 'Brutal', color: '#facc15' },
  { min: 900, letter: 'A', name: 'Anarchique', color: '#fb923c' },
  { min: 1400, letter: 'S', name: 'Suprême', color: '#f87171' },
];
let style = 0;
const styleFeed = [];
function addStyle(points, label) {
  if (points > 0) addXp(points, label);
  style = Math.min(2000, style + points);
  styleFeed.unshift({ label, t: performance.now() });
  styleFeed.length = Math.min(styleFeed.length, 5);
}
function updateStyle(dt) {
  style = Math.max(0, style - (60 + style * 0.08) * dt);
  const box = document.getElementById('style');
  if (style < 40) { box.style.opacity = 0; return; }
  box.style.opacity = 1;
  let r = RANKS[0];
  for (const k of RANKS) if (style >= k.min) r = k;
  const next = RANKS[RANKS.indexOf(r) + 1];
  const frac = next ? (style - r.min) / (next.min - r.min) : 1;
  document.getElementById('styleLetter').textContent = r.letter;
  document.getElementById('styleLetter').style.color = r.color;
  document.getElementById('styleName').textContent = r.name;
  document.getElementById('styleBar').style.width = `${frac * 100}%`;
  document.getElementById('styleBar').style.background = r.color;
  const now = performance.now();
  document.getElementById('styleFeed').innerHTML = '';
  for (const f of styleFeed) {
    if (now - f.t > 2500) continue;
    const d = document.createElement('div');
    d.textContent = '+ ' + f.label;
    d.style.opacity = String(1 - (now - f.t) / 2500);
    document.getElementById('styleFeed').append(d);
  }
}

const hpBar = document.getElementById('hpBar'), hpText = document.getElementById('hpText'), hpBox = document.getElementById('bottomLeft');
const dashBars = [...document.querySelectorAll('#dash i')];
const speedEl = document.getElementById('speed'), fpsEl = document.getElementById('fps');
let fpsFrames = 0, fpsTime = 0;
function updateHud(dt) {
  if (PVP) {
    const prot = performance.now() < protectedUntil;
    const el = document.getElementById('protect');
    if (el.classList.contains('hidden') === prot) el.classList.toggle('hidden', !prot);
  }
  hpBar.style.width = `${player.hp}%`;
  const low = player.hp <= 25 && player.alive;
  if (hpBox.classList.contains('low') !== low) hpBox.classList.toggle('low', low);
  hpText.textContent = Math.ceil(player.hp);
  dashBars.forEach((b, i) => { b.style.width = `${Math.max(0, Math.min(1, player.dash - i)) * 100}%`; });
  speedEl.textContent = Math.hypot(player.vel.x, player.vel.z).toFixed(1);
  fpsFrames++; fpsTime += dt;
  if (fpsTime >= 0.5) { fpsEl.textContent = `${Math.round(fpsFrames / fpsTime)} img/s`; fpsFrames = 0; fpsTime = 0; }
}

// ------------------------------------------------------------------ contrôles
const canvas = renderer.domElement;
const menu = document.getElementById('menu');
const FORMAT = { sens: v => v.toFixed(1), keyTurn: v => v.toFixed(1), fov: v => `${v}°` };
for (const id of ['sens', 'keyTurn', 'fov', 'quality']) {
  const input = document.getElementById(id);
  input.value = settings[id];
  const out = document.getElementById(id + 'Val');
  if (out) out.textContent = FORMAT[id](Number(input.value));
  input.addEventListener('input', () => {
    settings[id] = Number(input.value);
    if (out) out.textContent = FORMAT[id](settings[id]);
    try { localStorage.setItem('arcanes-fps', JSON.stringify(settings)); } catch (e) { /* rien */ }
    applyQuality();
  });
}

{
  const sel = document.getElementById('aim');
  sel.value = settings.aim;
  sel.addEventListener('change', () => {
    settings.aim = sel.value; aiming = false;
    try { localStorage.setItem('arcanes-fps', JSON.stringify(settings)); } catch (e) { /* rien */ }
  });
}

// titre du menu ; à l'entraînement libre (hors partie), la carte se choisit ici
document.getElementById('mapName').textContent = MAP.name;
{
  const sel = document.getElementById('map');
  sel.closest('label').classList.toggle('hidden', EMBED);
  for (const id of window.FpsMaps.ids) sel.append(new Option(window.FpsMaps.get(id).name, id, false, id === MAP.id));
  sel.addEventListener('change', () => { const q = new URLSearchParams(location.search); q.set('map', sel.value); location.search = q; });
}

function requestLock() { try { canvas.requestPointerLock(); } catch (e) { /* rien */ } }
document.getElementById('play').addEventListener('click', () => {
  if (EMBED && embedPaused) return;
  menu.classList.add('hidden');
  if (!started) { started = true; restart(); }
  requestLock();
  // sans pointer lock (navigateur qui refuse), on joue quand même au clavier
  setTimeout(() => { if (!locked) document.getElementById('menuHint').textContent = 'Souris non capturée : clique dans le jeu, ou joue au clavier (flèches + F).'; }, 400);
});
canvas.addEventListener('click', () => { if (started && !locked && menu.classList.contains('hidden')) requestLock(); });
// Souris libérée (Échap, Alt+Tab, notification…) : le jeu continue, un simple clic la reprend.
// Les réglages ne s'ouvrent que si on les demande (bouton ou 2e Échap).
const relock = document.getElementById('relock');
function showRelock(on) { relock.classList.toggle('hidden', !on); }
document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === canvas;
  if (locked) { showRelock(false); return; }
  mouseDown = false;
  if (started && menu.classList.contains('hidden') && !embedPaused) showRelock(true);
});
relock.addEventListener('click', e => {
  if (e.target.closest('#relockMenu')) {
    showRelock(false);
    menu.classList.remove('hidden');
    document.getElementById('play').textContent = 'Reprendre';
  } else { showRelock(false); requestLock(); }
});
document.addEventListener('mousemove', e => {
  if (wheelOpen) {
    if (locked) {
      wheelV.x += e.movementX; wheelV.y += e.movementY;
      const r = Math.hypot(wheelV.x, wheelV.y);
      if (r > 110) { wheelV.x *= 110 / r; wheelV.y *= 110 / r; }
      wheelPoint(wheelV.x, wheelV.y);
    } else wheelPoint(e.clientX - window.innerWidth / 2, e.clientY - window.innerHeight / 2);
    return;
  }
  if (!locked) return;
  const k = 0.0022 * settings.sens * (1 - ads * 0.72);      // visée plus fine dans la lunette
  player.yaw -= e.movementX * k;
  player.pitch = Math.max(-1.5, Math.min(1.5, player.pitch - e.movementY * k));
});
document.addEventListener('mousedown', e => {
  if (wheelOpen) { closeWheel(e.button === 0); return; }
  if (emote && locked) { stopEmote(); return; }
  if (locked && e.button === 0) mouseDown = true; if (locked && e.button === 2) { if (player.weapon === 2) aimKey(true); else punch(performance.now()); } });
// visée : maintenue (par défaut) ou à bascule, au choix dans les réglages
function aimKey(down) {
  if (settings.aim === 'toggle') { if (down) aiming = !aiming; } else aiming = down;
}
document.addEventListener('mouseup', e => { if (e.button === 0) mouseDown = false; if (e.button === 2) aimKey(false); });
document.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('wheel', e => { if (wheelOpen) turnPage(e.deltaY < 0 ? -1 : 1); else if (locked) nextWeapon(); });
// molette : arme suivante
function nextWeapon() {
  const list = [0, 1];
  if (sniperAmmo > 0) list.push(2);
  if (knifeReady) list.push(3);
  selectWeapon(list[(list.indexOf(player.weapon) + 1) % list.length]);
}
const paused = () => !menu.classList.contains('hidden') || embedPaused;
document.addEventListener('keydown', e => {
  if (paused()) {
    if (e.code === 'Escape' && started) { menu.classList.add('hidden'); requestLock(); }
    return;
  }
  if (e.code === 'KeyB' && !e.repeat) { if (wheelOpen) closeWheel(false); else openWheel(); return; }
  if (wheelOpen && !e.repeat && wheelKey(e.code)) { e.preventDefault(); return; }
  if (emote && /^(Digit[1-4]|Numpad[1-4]|Key[FQVR]|Enter|NumpadEnter)$/.test(e.code)) { stopEmote(); if (!e.code.startsWith('Digit')) return; }
  keys[e.code] = true;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter'].includes(e.code)) e.preventDefault();
  if (e.code === 'Space' && !e.repeat) player.jumpQueued = performance.now() / 1000;
  if (e.code === 'KeyF' && !e.repeat) { if (player.weapon === 3) inspectKnife(); else punch(performance.now()); }
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') doDash();
  if (e.code === 'Digit1' || e.code === 'Numpad1') selectWeapon(0);
  if (e.code === 'Digit2' || e.code === 'Numpad2') selectWeapon(1);
  if (e.code === 'Digit3' || e.code === 'Numpad3') selectWeapon(2);
  if (e.code === 'Digit4' || e.code === 'Numpad4') selectWeapon(3);
  if (e.code === 'KeyV' && !e.repeat) aimKey(true);
  if (e.code === 'KeyQ' && !e.repeat) lastWeapon();
  if (e.code === 'KeyC' && !e.repeat && !player.onGround && player.alive && player.dashT <= 0) player.slamming = true;
  if (e.code === 'KeyR' && !player.alive && !EMBED) restart();
  if (e.code === 'KeyR' && EMBED && player.alive) toParent({ t: 'reload' });
  if (e.code === 'Escape' && !locked && started) { showRelock(false); menu.classList.remove('hidden'); document.getElementById('play').textContent = 'Reprendre'; }
});
document.addEventListener('keyup', e => {
  // B maintenu : la case visée part au relâchement ; appui bref : la roue reste ouverte, un clic choisit
  if (e.code === 'KeyB' && wheelOpen && (wheelSel >= 0 || performance.now() - wheelAt > 350)) closeWheel(true);
  keys[e.code] = false; if (e.code === 'KeyV') aimKey(false); });
window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; mouseDown = false; aiming = false; });

// ------------------------------------------------------------------ danses et gestes (touche B : roue)
// Pendant une danse on se voit de dos puis on tourne autour de soi à la souris ; bouger, sauter ou cliquer arrête.
let emote = null, emoteK = 0, avatar = null, wheelOpen = false, wheelSel = -1, wheelPage = 0, wheelAt = 0, thumbs = null;
const wheelV = { x: 0, y: 0 };
const wheelEl = document.getElementById('wheel');
const airs = new Map();        // musiques en cours : id du joueur (ou 'moi') → Air
const myClass = () => (Med.CLASSES ? Med.CLASSES[(PVP ? myId : 3) % Med.CLASSES.length] : 'Ranger');

function startEmote(i) {
  if (!Med.ready || !Med.ready.chars || !player.alive || !started) return;
  if (avatar && avatar.cls !== myClass()) { scene.remove(avatar.root); avatar.dispose(); avatar = null; }
  if (!avatar) { avatar = Med.createCharacter(myClass()); scene.add(avatar.root); }
  if (airs.has('moi')) { airs.get('moi').stop(); airs.delete('moi'); }
  aiming = false; ads = 0; mouseDown = false;
  // le personnage se tourne vers la caméra, qui reste derrière notre regard d'avant
  const yaw = emote ? emote.yaw : player.yaw + Math.PI;
  emote = { i, yaw };
  if (avatar.danseur.cur === i) avatar.emote(-1);
  avatar.emote(i);
  sfx('dash');
  if (PVP) { lastPosSent = 0; sendPos(performance.now()); toParent({ t: 'emote', id: i }); }
}
function stopEmote() {
  if (!emote) return;
  emote = null;
  if (PVP) toParent({ t: 'emote', id: -1 });
}
function playAir(key, i, vol) {
  if (!audio || SPEC) return;
  let a = airs.get(key);
  if (a && (i < 0 || a.i !== i)) { a.stop(); airs.delete(key); a = null; }
  if (i < 0 || vol <= 0.01) { if (a) { a.stop(); airs.delete(key); } return; }
  if (!a) { a = new Med.Air(audio, i); a.i = i; airs.set(key, a); }
  a.update(vol);
}
const headTmp = new THREE.Vector3(), shiftTmp = new THREE.Vector3();
function updateEmote(now, dt) {
  const p = player;
  if (emote && (wish.lengthSq() || !p.onGround || p.dashT > 0 || p.sliding || !p.alive)) stopEmote();
  emoteK = emote ? Math.min(1, emoteK + dt / 0.28) : Math.max(0, emoteK - dt / 0.16);
  playAir('moi', emote ? emote.i : -1, 1);
  if (!avatar) return;
  avatar.root.visible = emoteK > 0.3;
  document.getElementById('crosshair').style.visibility = emoteK > 0.05 ? 'hidden' : '';
  if (emoteK <= 0) { if (avatar.danseur.cur >= 0) avatar.emote(-1); gun.visible = true; return; }
  gun.visible = false; arm.visible = false;
  avatar.root.position.copy(p.pos);
  if (emote) avatar.root.rotation.y = emote.yaw;
  avatar.update(dt);
  // premier du classement : on voit aussi sa propre couronne
  const lead = !document.getElementById('lead').classList.contains('hidden');
  if (lead && !avatar.crown) { avatar.crown = makeCrown(); avatar.root.add(avatar.crown); }
  if (avatar.crown) {
    avatar.crown.visible = lead;
    avatar.danseur.headShift(shiftTmp);
    // la tête est mesurée dans le modèle, tourné d'un demi-tour par rapport à root
    avatar.crown.position.set(-shiftTmp.x * 0.75, 2 + shiftTmp.y * 0.75, -shiftTmp.z * 0.75);
    avatar.crown.rotation.y = now / 1200;
  }
  // caméra : 3,6 m en arrière du regard, plus près s'il y a un mur
  headTmp.set(p.pos.x, p.pos.y + 1.25, p.pos.z);
  const pitch = Math.max(-1.1, Math.min(0.35, p.pitch - 0.12));
  const back = shiftTmp.set(Math.sin(p.yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(p.yaw) * Math.cos(pitch));
  const dist = Math.max(0.9, Math.min(3.6, rayBoxes(headTmp, back, 4) - 0.3));
  const k = emoteK * emoteK * (3 - 2 * emoteK);
  headTmp.addScaledVector(back, dist);
  if (headTmp.y < p.pos.y + 0.25) headTmp.y = p.pos.y + 0.25;
  const lim = ARENA - 0.4;      // jamais derrière le parapet
  headTmp.x = Math.max(-lim, Math.min(lim, headTmp.x)); headTmp.z = Math.max(-lim, Math.min(lim, headTmp.z));
  camera.position.lerp(headTmp, k);
  camera.rotation.set(0, 0, 0); camera.rotateY(p.yaw); camera.rotateX(p.pitch + (pitch - p.pitch) * k);
}

// la roue : 8 cases par page, dessinée une fois par page
function drawWheel() {
  const n = Med.PAR_PAGE, pages = Math.ceil(Med.EMOTES.length / n);
  const pt = (r, a) => `${(r * Math.sin(a)).toFixed(1)} ${(-r * Math.cos(a)).toFixed(1)}`;
  const step = Math.PI * 2 / n;
  let svg = '';
  for (let i = 0; i < n; i++) {
    const a0 = (i - 0.5) * step, a1 = (i + 0.5) * step, e = Med.EMOTES[wheelPage * n + i];
    svg += `<path data-i="${i}" d="M${pt(98, a0)} L${pt(248, a0)} A248 248 0 0 1 ${pt(248, a1)} L${pt(98, a1)} A98 98 0 0 0 ${pt(98, a0)}Z"/>`;
    if (!e) continue;
    const x = 176 * Math.sin(i * step), y = -176 * Math.cos(i * step);
    svg += `<image href="${thumbs[wheelPage * n + i]}" x="${x - 72}" y="${y - 72}" width="144" height="144"/>`;
    svg += `<text class="n" x="${(232 * Math.sin(i * step)).toFixed(1)}" y="${(-232 * Math.cos(i * step) + 5).toFixed(1)}">${i + 1}</text>`;
  }
  svg += '<circle r="254" class="f"/><circle r="92" class="f"/>';
  wheelEl.querySelector('svg').innerHTML = svg;
  wheelEl.querySelector('.p').textContent = `Page ${wheelPage + 1} / ${pages} · Q ou molette`;
  selectSlot(-1);
}
function selectSlot(i) {
  wheelSel = i;
  wheelEl.querySelectorAll('path').forEach(p => p.classList.toggle('on', Number(p.dataset.i) === i));
  const e = i >= 0 && Med.EMOTES[wheelPage * Med.PAR_PAGE + i];
  wheelEl.querySelector('b').textContent = e ? e.name : 'Choisis une danse';
}
function turnPage(d = 1) {
  const pages = Math.ceil(Med.EMOTES.length / Med.PAR_PAGE);
  wheelPage = (wheelPage + d + pages) % pages; wheelV.x = wheelV.y = 0;
  drawWheel();
}
function openWheel() {
  if (wheelOpen || !Med.ready || !Med.ready.chars || !player.alive || !started) return;
  if (!thumbs) thumbs = Med.vignettes(renderer, () => Med.createCharacter(myClass()));
  wheelOpen = true; wheelAt = performance.now(); wheelV.x = wheelV.y = 0; mouseDown = false; aiming = false;
  drawWheel();
  wheelEl.classList.remove('hidden');
}
function closeWheel(play) {
  if (!wheelOpen) return;
  wheelOpen = false; wheelEl.classList.add('hidden');
  const i = wheelPage * Med.PAR_PAGE + wheelSel;
  if (play && wheelSel >= 0 && Med.EMOTES[i]) startEmote(i);
}
function wheelPoint(x, y) {
  const r = Math.hypot(x, y);
  selectSlot(r < 34 ? -1 : Math.round((Math.atan2(x, -y) / (Math.PI * 2)) * Med.PAR_PAGE + Med.PAR_PAGE) % Med.PAR_PAGE);
}
// touches pendant que la roue est ouverte ; renvoie true si la touche est pour elle
function wheelKey(code) {
  const digit = /^(Digit|Numpad)([1-8])$/.exec(code);
  if (digit) { selectSlot(Number(digit[2]) - 1); closeWheel(true); return true; }
  if (code === 'KeyQ') { turnPage(); return true; }
  if (code === 'Enter' || code === 'NumpadEnter') { closeWheel(true); return true; }
  if (code === 'ArrowRight' || code === 'ArrowDown') { selectSlot((wheelSel + 1) % Med.PAR_PAGE); return true; }
  if (code === 'ArrowLeft' || code === 'ArrowUp') { selectSlot((wheelSel + Med.PAR_PAGE - (wheelSel < 0 ? 0 : 1)) % Med.PAR_PAGE); return true; }
  return false;
}

// ------------------------------------------------------------------ PvP : les autres joueurs
// Le serveur envoie la position de tout le monde ~15 fois par seconde ; on affiche les autres
// avec 110 ms de retard pour interpoler en douceur. Chacun annonce ses touches, le serveur tranche.
const remotes = new Map();   // id → avatar
let roster = new Map(), myId = 0, lastPosSent = 0;
const INTERP_MS = 110;

// pseudo au-dessus de la tête : caché par les murs pour les élèves (pas de « vision à travers les murs »),
// visible partout dans la régie du prof
function nameSprite(text, color) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.font = 'bold 34px system-ui, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 7; g.strokeStyle = 'rgba(0,0,0,.75)'; g.strokeText(text, 128, 32);
  g.fillStyle = color; g.fillText(text, 128, 32);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: SPEC, depthWrite: false, transparent: true }));
  sp.scale.set(2.8, 0.7, 1);
  sp.renderOrder = 10;
  return sp;
}

function makeRemote(id) {
  const info = roster.get(id) || { name: '?', color: '#a78bfa' };
  const color = new THREE.Color(info.color);
  const mat = new THREE.MeshLambertMaterial({ color, transparent: true, opacity: 1 });
  const dark = new THREE.MeshLambertMaterial({ color: color.clone().multiplyScalar(0.55), transparent: true, opacity: 1 });
  const g = new THREE.Group();
  let ch = null;
  if (Med.ready.chars) {
    // personnage du pack (classe choisie par l'identifiant) + anneau à la couleur du joueur
    ch = Med.createCharacter(Med.CLASSES[id % Med.CLASSES.length]);
    g.add(ch.root);
    const ringM = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.62, 24), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, side: THREE.DoubleSide }));
    ringM.rotation.x = -Math.PI / 2; ringM.position.y = 0.04; g.add(ringM);
    const label = nameSprite(info.name, info.color); label.position.y = 2.35; g.add(label);
    scene.add(g);
    const r = {
      id, g, ch, label, buf: [], visible: false, pos: new THREE.Vector3(), yaw: 0, pitch: 0, flashT: 0, speed: 0, dead: false,
      center() { return this.pos.clone().add(new THREE.Vector3(0, 0.9, 0)); },
      headPos() { return this.pos.clone().add(new THREE.Vector3(0, 1.6, 0)); },
    };
    g.visible = false;
    remotes.set(id, r);
    return r;
  }
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.42, 1.0, 10), mat); body.position.y = 0.85; g.add(body);
  const legs = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.4, 0.3), dark); legs.position.y = 0.2; g.add(legs);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 10), mat); head.position.y = 1.6; g.add(head);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.12), new THREE.MeshBasicMaterial({ color: 0x111827 }));
  visor.position.set(0, 1.64, -0.24); g.add(visor);
  const gunM = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.6), new THREE.MeshLambertMaterial({ color: 0x3f3a5a }));
  gunM.position.set(0.38, 1.15, -0.35); g.add(gunM);
  const label = nameSprite(info.name, info.color); label.position.y = 2.3; g.add(label);
  scene.add(g);
  const r = {
    id, g, body, head, label, mats: [mat, dark], buf: [], visible: false, pos: new THREE.Vector3(), yaw: 0, pitch: 0, flashT: 0,
    center() { return this.pos.clone().add(new THREE.Vector3(0, 0.9, 0)); },
    headPos() { return this.pos.clone().add(new THREE.Vector3(0, 1.6, 0)); },
  };
  g.visible = false;
  remotes.set(id, r);
  return r;
}

function removeRemote(r) {
  playAir(r.id, -1, 0);
  scene.remove(r.g);
  if (r.ch) r.ch.dispose();
  r.g.traverse(o => { if (o.geometry) o.geometry.dispose(); });
  remotes.delete(r.id);
}

// angle le plus court entre deux lacets
const lerpAngle = (a, b, k) => a + (Math.atan2(Math.sin(b - a), Math.cos(b - a))) * k;

function updateRemotes(now, dt) {
  const t = performance.now() - INTERP_MS;
  for (const r of remotes.values()) {
    const b = r.buf;
    while (b.length > 2 && b[1].t <= t) b.shift();
    if (!b.length) continue;
    let s;
    if (b.length > 1 && b[0].t <= t && b[1].t > t) {
      const k = (t - b[0].t) / (b[1].t - b[0].t);
      s = { x: b[0].x + (b[1].x - b[0].x) * k, y: b[0].y + (b[1].y - b[0].y) * k, z: b[0].z + (b[1].z - b[0].z) * k,
        w: lerpAngle(b[0].w, b[1].w, k), p: (b[0].p || 0) + ((b[1].p || 0) - (b[0].p || 0)) * k, sl: b[1].sl, v: b[1].v, h: b[1].h };
    } else s = b[b.length - 1];
    const moved = Math.hypot(s.x - r.pos.x, s.z - r.pos.z);
    r.speed += ((dt > 0 ? moved / dt : 0) - r.speed) * Math.min(1, dt * 8);
    r.pos.set(s.x, s.y, s.z); r.yaw = s.w; r.pitch = s.p || 0; r.hp = s.h;
    r.g.position.copy(r.pos);
    r.g.rotation.y = r.yaw;
    // invulnérable juste après la réapparition : clignote
    const op = s.v ? (Math.sin(now / 60) > 0 ? 0.35 : 0.8) : 1;
    if (r.ch) {
      if (s.h <= 0) { if (!r.dead) { r.dead = true; r.ch.once('Death'); } }
      else {
        if (r.dead) { r.dead = false; r.ch.play('Idle', 0); }
        r.ch.emote(r.em == null ? -1 : r.em);
        r.ch.play(s.sl ? 'Roll' : r.speed > 1.5 ? 'Run' : 'Idle');
      }
      r.ch.opacity(op);
      r.ch.flash(r.flashT > 0);
      r.ch.update(dt);
    } else {
      r.body.scale.y = s.sl ? 0.6 : 1;
      r.head.position.y = s.sl ? 1.15 : 1.6;
      r.mats.forEach(m => { m.opacity = op; m.emissive && m.emissive.setHex(r.flashT > 0 ? 0xffffff : 0x000000); });
    }
    r.flashT = Math.max(0, r.flashT - dt);
    if (r.lead && !r.crown) { r.crown = makeCrown(); r.g.add(r.crown); }
    if (r.crown) {
      r.crown.visible = r.lead && s.h > 0;
      r.crown.position.y = (s.sl ? 1.5 : 2.0) + Math.sin(now / 400) * 0.03;
      r.crown.rotation.y = now / 1200;
      if (r.ch) { r.ch.danseur.headShift(shiftTmp); r.crown.position.x = -shiftTmp.x * 0.75; r.crown.position.y += shiftTmp.y * 0.75; r.crown.position.z = -shiftTmp.z * 0.75; }
    }
    playAir(r.id, r.visible && r.ch && !embedPaused ? r.ch.danseur.cur : -1, Math.max(0, 1 - r.pos.distanceTo(player.pos) / 22) * 0.8);
    r.g.visible = r.visible && !(SPEC && director.hide === r.id);
    // régie : pas d'étiquette sur le joueur filmé de près (son nom est déjà dans le bandeau)
    if (SPEC) r.label.visible = !(director.target === r.id && director.shot !== 'orbit');
  }
}

function onState(ps) {
  const seen = new Set();
  const t = performance.now();
  for (const s of ps) {
    if (s.i === myId) { document.getElementById('lead').classList.toggle('hidden', !s.c); continue; }
    seen.add(s.i);
    const r = remotes.get(s.i) || makeRemote(s.i);
    if (!r.visible) r.buf.length = 0;   // réapparition : pas d'interpolation depuis l'ancienne place
    r.visible = true;
    r.lead = !!s.c; r.em = s.h > 0 && s.e ? s.e - 1 : -1;
    r.buf.push({ t, x: s.x, y: s.y, z: s.z, w: s.w, p: s.t || 0, sl: s.sl, v: s.v, h: s.h });
    if (r.buf.length > 12) r.buf.shift();
  }
  // les joueurs absents du message sont en train de répondre aux questions : on les cache
  for (const r of remotes.values()) if (!seen.has(r.id)) { r.visible = false; r.g.visible = false; }
  document.getElementById('wave').textContent = String(seen.size + (!SPEC && player.alive && started && !embedPaused ? 1 : 0));
}

// rayon contre les avatars : corps (cylindre approché par segment) + tête
function rayRemote(origin, dir, maxD) {
  let best = null;
  const seg = (a, b, rad) => {
    // distance minimale entre le rayon et le segment [a,b]
    let bestT = null;
    for (let i = 0; i <= 6; i++) {
      const pt = a.clone().lerp(b, i / 6);
      const tt = pt.clone().sub(origin).dot(dir);
      if (tt < 0 || tt > maxD) continue;
      if (origin.clone().addScaledVector(dir, tt).distanceTo(pt) < rad && (bestT === null || tt < bestT)) bestT = tt;
    }
    return bestT;
  };
  for (const r of remotes.values()) {
    if (!r.visible) continue;
    const hp = r.headPos();
    const th = hp.clone().sub(origin).dot(dir);
    const headHit = th > 0 && th < maxD && origin.clone().addScaledVector(dir, th).distanceTo(hp) < 0.34;
    const tb = seg(r.pos.clone().setY(r.pos.y + 0.2), r.pos.clone().setY(r.pos.y + 1.3), 0.45);
    const d = headHit ? th : tb;
    if (d !== null && d !== undefined && (!best || d < best.d)) best = { id: r.id, head: headHit, d };
  }
  return best;
}

function remoteInFront(origin, dir, range, cos) {
  let best = null, bestD = Infinity;
  for (const r of remotes.values()) {
    if (!r.visible) continue;
    const to = r.center().sub(origin);
    const d = to.length();
    if (d < range && to.normalize().dot(dir) > cos && d < bestD) { best = r; bestD = d; }
  }
  return best;
}

function sendPos(now) {
  if (!player.alive || now - lastPosSent < 50) return;
  lastPosSent = now;
  toParent({ t: 'pos', x: +player.pos.x.toFixed(2), y: +player.pos.y.toFixed(2), z: +player.pos.z.toFixed(2),
    yaw: +(emote ? emote.yaw : player.yaw).toFixed(3), pitch: +player.pitch.toFixed(2), sl: player.sliding ? 1 : 0 });
}

function remoteRocket(m) {
  const fb = makeFireball(new THREE.Vector3().fromArray(m.o));
  rockets.push({ mesh: fb.g, fb, vel: new THREE.Vector3().fromArray(m.d).normalize().multiplyScalar(WEAPONS[1].speed), born: performance.now(), trail: 0, k: m.k, owner: m.id, remote: true });
  fireSound('whoosh', Math.max(0.2, 1 - player.pos.distanceTo(fb.g.position) / 40));
}

function remoteBoom(m) {
  const i = rockets.findIndex(r => r.remote && r.owner === m.id && r.k === m.k);
  if (i >= 0) { disposeFireball(rockets[i]); rockets.splice(i, 1); }
  fireBoom(new THREE.Vector3().fromArray(m.p), WEAPONS[1].splash);
}

function onPvpMessage(m) {
  if (m.t === 'roster') {
    myId = m.me;
    roster = new Map(m.players.map(p => [p.id, p]));
    for (const r of [...remotes.values()]) if (!roster.has(r.id)) removeRemote(r);
  } else if (m.t === 'state') {
    onState(m.ps);
  } else if (m.t === 'shot') {
    bumpActivity(m.id, 1);
    if (m.id === myId) return;
    const r = remotes.get(m.id);
    if (r && r.ch) r.ch.attack();
    if (r && r.visible && m.e) {
      const from = r.headPos().add(new THREE.Vector3(0.3, -0.4, 0));
      if (m.k === 's') {
        tracer(from, new THREE.Vector3().fromArray(m.e), 0xffe6b8);
        fireSound('arquebus', Math.max(0.25, 1 - r.pos.distanceTo(player.pos) / 70));
        return;
      }
      boltShot(from, new THREE.Vector3().fromArray(m.e), false);
      if (r.pos.distanceTo(player.pos) < 40) fireSound('twang', Math.max(0.2, 1 - r.pos.distanceTo(player.pos) / 40));
    }
  } else if (m.t === 'sniper') {
    sniperHere = m.available;
  } else if (m.t === 'sniperAmmo') {
    setSniperAmmo(m.ammo);
  } else if (m.t === 'rocket') {
    bumpActivity(m.id, 1.5);
    if (m.id !== myId) remoteRocket(m);
  } else if (m.t === 'boom') {
    if (m.id !== myId) remoteBoom(m);
  } else if (m.t === 'hit') {
    // touché : le serveur donne les points de vie restants
    player.hp = m.hp;
    player.lastHurt = performance.now();
    closeWheel(false); stopEmote();
    document.getElementById('damage').style.boxShadow = 'inset 0 0 160px rgba(220,38,38,0.7)';
    setTimeout(() => { document.getElementById('damage').style.boxShadow = 'inset 0 0 160px rgba(220,38,38,0)'; }, 120);
    shake(0.25);
    if (m.push) { player.vel.add(new THREE.Vector3().fromArray(m.push)); player.onGround = false; }
    if (m.hp <= 0 && player.alive) {
      player.alive = false;
      banner(m.by ? `Étourdi par ${m.by} !` : 'Étourdi !', '#f87171', 1800);
      sfx('down');
    }
  } else if (m.t === 'hitconfirm') {
    hitMarker(m.stun);
    if (!m.stun) addXp(10, 'TOUCHÉ');
    const r = remotes.get(m.id);
    if (r) r.flashT = 0.08;
    if (m.stun) {
      addStyle(150, 'ÉTOURDI');
      if (!player.onGround) addStyle(60, 'EN L\'AIR');
      sfx('kill');
      if (r) { burst(r.center(), 0xfde047, 16, 7); burst(r.center(), new THREE.Color(roster.get(r.id) ? roster.get(r.id).color : '#ffffff').getHex(), 20, 8, true); }
    }
  } else if (m.t === 'scored') {
    score = m.stuns;
    document.getElementById('score').textContent = score;
    banner(`${m.victim} étourdi !`, '#fde047', 1200);
  }
}

// ------------------------------------------------------------------ régie e-sport (vue du prof, &spectate=1)
// Mode automatique : plans qui s'enchaînent comme une retransmission (vue d'ensemble qui tourne autour de
// l'arène, puis un joueur suivi en 3e personne, puis à travers ses yeux…), en choisissant le joueur le plus
// actif. Mode manuel : le prof choisit un joueur (clic dans la vue, sur la carte ou sur son nom) et la vue.
const director = {
  mode: 'auto', view: '3p', target: null, shot: 'orbit', shotEnd: 0, step: 0, hide: null,
  orbitA: Math.random() * 6.28, focus: new THREE.Vector3(0, 1.5, 0), look: new THREE.Vector3(0, 1.5, 0),
  activity: new Map(), lastTarget: null, lostSince: 0, sent: '',
};
// plans du mode automatique : [type, durée en secondes, nouveau joueur ?]
const AUTO_SHOTS = [['orbit', 9], ['3p', 8, true], ['1p', 6], ['3p', 6], ['orbit', 8], ['3p', 8, true], ['1p', 7]];

function bumpActivity(id, n) { if (id != null) director.activity.set(id, (director.activity.get(id) || 0) + n); }

function specVisible() { return [...remotes.values()].filter(r => r.visible); }

// joueur le plus actif (tirs, étourdissements récents), sans reprendre le même si possible
function pickTarget() {
  const list = specVisible();
  if (!list.length) return null;
  let best = null, bestS = -Infinity;
  for (const r of list) {
    let sc = (director.activity.get(r.id) || 0) + Math.random() * 1.5;
    if (r.id === director.lastTarget && list.length > 1) sc -= 100;
    if (r.hp <= 0) sc -= 5;
    if (sc > bestS) { bestS = sc; best = r; }
  }
  return best.id;
}

// coupe franche entre deux plans, avec un bref fondu au noir
function specCut() {
  const f = document.getElementById('specFade');
  f.style.transition = 'none'; f.style.opacity = '1';
  requestAnimationFrame(() => { f.style.transition = 'opacity .45s'; f.style.opacity = '0'; });
  director.snap = true;
}

function nextAutoShot(now) {
  const [shot, len, fresh] = AUTO_SHOTS[director.step % AUTO_SHOTS.length];
  director.step++;
  if (shot !== 'orbit') {
    let id = director.target;
    if (fresh || id == null || !remotes.get(id) || !remotes.get(id).visible) id = pickTarget();
    if (id == null) { if (director.shot !== 'orbit') specCut(); director.shot = 'orbit'; director.shotEnd = now + 4000; return; }
    if (id !== director.target) director.lastTarget = director.target;
    director.target = id;
  }
  director.shot = shot;
  director.shotEnd = now + len * 1000;
  specCut();
}

function specCommand(m) {
  if (m.mode === 'auto') {
    director.mode = 'auto'; director.step = 0; director.shotEnd = 0;
  } else if (m.mode === 'follow' && remotes.has(m.id)) {
    director.mode = 'follow'; director.target = m.id;
    if (m.view) director.view = m.view;
    director.shot = director.view; specCut();
  } else if (m.view) {
    director.view = m.view;
    if (director.mode === 'follow') { director.shot = m.view; specCut(); }
  }
}

const tmpCam = new THREE.Vector3(), tmpLook = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
function updateDirector(now, dt) {
  // l'activité retombe avec le temps (environ 8 s)
  for (const [id, a] of director.activity) director.activity.set(id, a * Math.exp(-dt / 8));
  const r = director.target != null ? remotes.get(director.target) : null;
  const here = r && r.visible;
  if (director.mode === 'auto') {
    if (now > director.shotEnd) nextAutoShot(now);
    // joueur suivi parti répondre aux questions : on coupe vite vers un autre plan
    if (director.shot !== 'orbit' && !here) {
      if (!director.lostSince) director.lostSince = now;
      else if (now - director.lostSince > 700) { director.lostSince = 0; director.target = null; nextAutoShot(now); }
    } else director.lostSince = 0;
  } else {
    director.shot = here ? director.view : 'orbit';    // en manuel, vue d'ensemble tant qu'il répond
  }
  // un joueur qui danse se regarde de l'extérieur, de face
  const dancing = here && r.ch && r.ch.danseur.cur >= 0;
  const shot = dancing && director.shot === '1p' ? '3p' : director.shot;
  const snap = director.snap;
  const k = snap ? 1 : 1 - Math.exp(-dt * (shot === '3p' ? 8 : 5));
  director.snap = false;
  director.hide = null;

  if (shot === '1p' && here) {
    // à travers ses yeux : position et regard du joueur (déjà lissés par l'interpolation)
    director.hide = r.id;
    camera.position.set(r.pos.x, r.pos.y + (r.buf.length && r.buf[r.buf.length - 1].sl ? 0.9 : P.eye), r.pos.z);
    camera.rotation.set(0, 0, 0);
    camera.rotateY(r.yaw);
    camera.rotateX(r.pitch);
  } else if (shot === '3p' && here) {
    // derrière l'épaule, à 4 m ; on se rapproche si un mur est entre la caméra et le joueur
    const head = r.headPos();
    const back = new THREE.Vector3(Math.sin(r.yaw), 0, Math.cos(r.yaw));
    const side = new THREE.Vector3(Math.cos(r.yaw), 0, -Math.sin(r.yaw));
    const want = tmpCam.copy(head).addScaledVector(back, dancing ? -3.6 : 4).addScaledVector(side, 0.7).add(new THREE.Vector3(0, 0.9 - r.pitch * 1.5, 0));
    const dir = want.clone().sub(head); const dist = dir.length(); dir.divideScalar(dist);
    const wall = rayBoxes(head, dir, dist);
    if (wall < dist) want.copy(head).addScaledVector(dir, Math.max(0.6, wall - 0.3));
    camera.position.lerp(want, k);
    const fwd = new THREE.Vector3(-Math.sin(r.yaw), 0, -Math.cos(r.yaw));
    tmpLook.copy(head).addScaledVector(fwd, 6 * Math.cos(r.pitch)).add(new THREE.Vector3(0, Math.sin(r.pitch) * 6, 0));
    if (dancing) tmpLook.copy(r.pos).setY(r.pos.y + 1);
    director.look.lerp(tmpLook, k);
    camera.lookAt(director.look);
  } else {
    // vue d'ensemble : tourne autour de l'arène en visant le cœur de l'action
    director.orbitA += dt * 0.11;
    const vis = specVisible();
    const c = new THREE.Vector3(0, 1.5, 0);
    if (vis.length) { for (const o of vis) c.add(o.pos.clone().multiplyScalar(0.5 / vis.length)); }
    director.focus.lerp(c, snap ? 1 : 1 - Math.exp(-dt * 1.5));
    const a = director.orbitA;
    const [cr, ch] = MAP.camera;
    tmpCam.set(Math.sin(a) * cr, ch - 4 + Math.sin(a * 1.7) * 2.5, Math.cos(a) * cr);
    camera.position.lerp(tmpCam, k);
    camera.lookAt(director.focus);
  }
  updateSpecCaption(r, here, shot);
}

const SHOT_LABEL = { '3p': '3e personne', '1p': '1re personne', orbit: 'Vue d\'ensemble' };
function updateSpecCaption(r, here, shot) {
  const info = r && roster.get(r.id);
  const who = here && shot !== 'orbit' && info ? info.name : '';
  const waiting = director.mode === 'follow' && !here && info ? `${info.name} répond aux questions…` : '';
  const key = [director.mode, shot, who, waiting].join('|');
  const cap = document.getElementById('specCaption');
  if (key !== director.sent) {
    director.sent = key;
    cap.querySelector('.mode').textContent = director.mode === 'auto' ? 'Caméra auto' : 'Caméra libre';
    cap.querySelector('.who').textContent = who || waiting || SHOT_LABEL.orbit;
    cap.querySelector('.who').style.color = who && info ? info.color : '';
    cap.querySelector('.view').textContent = who ? SHOT_LABEL[shot] : '';
    toParent({ t: 'specInfo', mode: director.mode, shot, view: director.view, target: who ? r.id : null });
  }
  const bar = cap.querySelector('.hp');
  bar.classList.toggle('hidden', !who);
  if (who) {
    const hp = Math.max(0, r.hp || 0);
    bar.firstChild.style.width = hp + '%';
    bar.firstChild.style.background = hp > 50 ? '#3f8f3a' : hp > 25 ? '#b0832a' : '#8f2314';
  }
}

if (SPEC) {
  // pas de joueur local : ni interface de jeu, ni arme à l'écran, ni souris capturée
  for (const id of ['hud', 'menu', 'relock', 'damage']) document.getElementById(id).classList.add('hidden');
  gun.visible = false; arm.visible = false; slashArc.visible = false;
  const cap = document.createElement('div');
  cap.id = 'specCaption';
  cap.innerHTML = '<span class="mode"></span><b class="who"></b><span class="view"></span><div class="hp hidden"><i></i></div>';
  const fade = document.createElement('div');
  fade.id = 'specFade';
  document.body.append(cap, fade);
  // clic sur un joueur dans la vue : on le suit (le plus proche du clic à l'écran : ils bougent vite)
  canvas.addEventListener('click', ev => {
    let best = null, bestD = 70;
    for (const r of remotes.values()) {
      if (!r.g.visible) continue;
      const v = r.center().project(camera);
      if (v.z > 1) continue;                                    // derrière la caméra
      const d = Math.hypot((v.x + 1) / 2 * innerWidth - ev.clientX, (1 - v.y) / 2 * innerHeight - ev.clientY);
      if (d < bestD) { bestD = d; best = r; }
    }
    if (best) specCommand({ mode: 'follow', id: best.id });
  });
  canvas.style.cursor = 'pointer';
  window.__regie = { director, camera, remotes };   // outils de test (captures)
}

// ------------------------------------------------------------------ intégration dans une partie Arcanes
let lastSpawn = null, protectedUntil = 0;
function revive(spawn) {
  closeWheel(false); stopEmote();
  aiming = false; ads = 0;
  if (!PVP && sniperAmmo > 0) { setSniperAmmo(0); sniperBackAt = performance.now() + 5000; }
  if (spawn) lastSpawn = spawn;
  for (const sh of enemyShots) scene.remove(sh.mesh);
  enemyShots.length = 0;
  Object.assign(player, { hp: 100, alive: true, slamming: false, sliding: false, lastHurt: 0 });
  if (spawn) { player.pos.set(spawn.x, spawn.y + 0.5, spawn.z); player.yaw = spawn.yaw || 0; player.pitch = 0; }
  else player.pos.set(...MAP.start);
  player.vel.set(0, 0, 0);
  // les robots trop proches reculent un peu
  for (const e of enemies) if (e.mesh.position.distanceTo(player.pos) < 8) e.mesh.position.add(e.mesh.position.clone().sub(player.pos).setY(0).normalize().multiplyScalar(8));
  hideBanner();
}
if (EMBED) {
  document.getElementById('menuText').textContent = PVP
    ? 'Chacun pour soi : réponds aux questions pour recharger ton arbalète et ton bâton de feu, puis étourdis les autres joueurs !'
    : 'Réponds aux questions pour recharger ton arbalète et ton bâton de feu, puis étourdis un maximum de brigands !';
  if (PVP) {
    document.querySelector('#topRight .lbl').textContent = 'En jeu';
    document.querySelectorAll('#topRight .lbl')[1].textContent = 'Joueurs étourdis';
    document.getElementById('wave').textContent = '1';
  }
  document.getElementById('play').textContent = 'Jouer';
  document.getElementById('topLeft').lastChild.textContent = ' · Arcanes';
  document.getElementById('topLeft').style.top = '110px';   // laisse la place à l'horloge de la partie
  updateAmmoHud();
  window.addEventListener('message', ev => {
    if (ev.origin !== location.origin || !ev.data || !ev.data.arcanesFps) return;
    const m = ev.data;
    if (m.t === 'pause') {
      embedPaused = true;
      closeWheel(false); stopEmote();
      for (const k of [...airs.keys()]) playAir(k, -1, 0);
      showRelock(false);
      for (const k in keys) keys[k] = false;
      mouseDown = false; aiming = false;
      if (document.pointerLockElement) document.exitPointerLock();
    } else if (m.t === 'resume') {
      embedPaused = false;
      if (PVP) protectedUntil = performance.now() + 4000;
      if (!started) {
        // tout premier départ : menu complet (commandes, sensibilité)
        started = true; restart();
        menu.classList.remove('hidden');
        document.getElementById('play').textContent = 'Jouer';
        document.getElementById('menuHint').textContent = 'Clique sur Jouer (ou appuie sur Entrée) pour entrer dans l\'arène.';
      } else if (!locked) {
        // après une série de questions : simple bandeau, un clic (ou Entrée) suffit pour reprendre la souris
        menu.classList.add('hidden');
        showRelock(true);
      }
    } else if (m.t === 'ammo') {
      ammo[0] = m.ammo[0]; ammo[1] = m.ammo[1];
      if (ammo[0] > 0 || ammo[1] > 0) emptySent = false;
      updateAmmoHud();
    } else if (m.t === 'revive') {
      revive(m.spawn);
    } else if (SPEC && m.t === 'spec') {
      specCommand(m);
    } else if (SPEC && m.t === 'stun') {
      bumpActivity(m.ai, 6);
    } else if (PVP) {
      onPvpMessage(m);
    } else if (m.t === 'reset') {
      started = false; embedPaused = true; score = 0; style = 0;
    }
  });
  // Entrée dans le menu = reprendre (pratique au clavier)
  document.addEventListener('keydown', e => {
    if ((e.code === 'Enter' || e.code === 'NumpadEnter') && !relock.classList.contains('hidden') && !embedPaused && !e.repeat) {
      showRelock(false); requestLock(); return;
    }
    if ((e.code === 'Enter' || e.code === 'NumpadEnter') && !menu.classList.contains('hidden') && started && !embedPaused) {
      document.getElementById('play').click();
    }
  });
  if (PVP) {
    // réglages ouverts juste après le retour dans l'arène : le serveur nous rend invisible
    let guardOn = false;
    new MutationObserver(() => {
      const open = !menu.classList.contains('hidden') && started && !embedPaused;
      if (open !== guardOn) { guardOn = open; toParent({ t: 'guard', on: open }); }
    }).observe(menu, { attributes: true, attributeFilter: ['class'] });
  }
  toParent({ t: 'ready' });
}

// ------------------------------------------------------------------ boucle
let last = performance.now(), stepT = 0;

// ------------------------------------------------------------------ chargement des assets médiévaux
// (le jeu est jouable tout de suite avec les boîtes ; le décor arrive dès qu'il est chargé)
import('./medieval.js').then(mod => {
  Med = mod;
  if (audio && !soundsLoading) { soundsLoading = true; Med.loadSounds(audio).catch(() => {}); }
  Med.loadLevelAssets()
    .then(() => { Med.dressLevel(scene, levelParts, levelFloor, ARENA, MAP.style, MAP); })
    .catch(e => console.warn('Décor médiéval indisponible', e));
  Med.loadArms().then(setArms).catch(e => console.warn('Armes indisponibles', e));
  Med.loadCharacters()
    .then(() => {
      medievalWeapons();
      if (PVP) for (const r of [...remotes.values()]) removeRemote(r);   // recréés avec les personnages
    })
    .catch(e => console.warn('Personnages indisponibles', e));
}).catch(e => {
  console.warn('Habillage médiéval indisponible', e);
  // rapport au serveur avec les fichiers importés par medieval.js (pour trouver lequel renvoie du HTML)
  if (window.ArcanesErreurs) window.ArcanesErreurs.report('Habillage médiéval : ' + (e && e.message), {
    stack: e && e.stack,
    files: ['./medieval.js', './vendor/three.module.min.js', './vendor/jsm/loaders/GLTFLoader.js', './vendor/jsm/utils/BufferGeometryUtils.js', './vendor/jsm/utils/SkeletonUtils.js']
      .map(f => new URL(f, location.href).href),
  });
});
function loop(now) {
  const dt = Math.min(0.033, (now - last) / 1000);
  last = now;
  if (started && !paused() && now < stopUntil) {
    // arrêt sur image d'une fraction de seconde (parade)
  } else if (started && !paused()) {
    player.cooldown = Math.max(0, player.cooldown - dt);
    updateStyle(dt);
    if (player.alive) {
      updatePlayer(dt, now);
      trySniperPickup(now);
      // bruits de pas
      const sp = Math.hypot(player.vel.x, player.vel.z);
      if (player.onGround && !player.sliding && sp > 3) {
        stepT -= dt * sp;
        if (stepT <= 0) { stepT = 3.2; sfx('step'); }
      } else stepT = 0.5;
      if (!emote && !wheelOpen && (mouseDown || keys.Enter || keys.NumpadEnter)) fire(now);
    }
    updateGun(dt);
    updateEmote(now, dt);
    updateRockets(dt, now);
    if (!PVP) {
      updateEnemies(dt, now);
      updateEnemyShots(dt, now);
    } else sendPos(now);
    updateEffects(dt);
    updateBolts(dt, now);
    updateFx(dt);
    updateHud(dt);
  } else if (SPEC) {
    updateDirector(now, dt);
    updateRockets(dt, now);
    updateEffects(dt);
    updateBolts(dt, now);
    updateFx(dt);
  } else if (!started) {
    // menu : la caméra tourne lentement au-dessus de l'arène
    camera.position.set(Math.sin(now / 6000) * MAP.camera[0], MAP.camera[1], Math.cos(now / 6000) * MAP.camera[0]);
    camera.lookAt(0, 2, 0);
  }
  if (PVP) updateRemotes(now, dt);
  updateSniperProp(now);
  renderer.render(scene, camera);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// outils de test (captures automatiques) : ?debug
if (new URLSearchParams(location.search).has('debug')) window.__fps = { player, scene, camera, enemies, remotes: () => remotes, get Med() { return Med; }, fire: () => fire(performance.now()), punch: () => punch(performance.now()), rockets, director, spec: specCommand, crossbow, select: selectWeapon, inspect: inspectKnife, knife: (t, s) => { knifeInspect = t; knifeSwing = s; }, aim: aimKey, give: setSniperAmmo, sniperProp, onPvpMessage, MAP, startEmote, stopEmote, openWheel, closeWheel, selectSlot, turnPage, get avatar() { return avatar; }, get emote() { return emote; }, get ads() { return ads; }, get sniperAmmo() { return sniperAmmo; }, get weapon() { return player.weapon; }, dbg: () => ({ alive: player.alive, started, stop: stopUntil - performance.now(), menu: !menu.classList.contains('hidden'), embedPaused }) };
