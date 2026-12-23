// Habillage médiéval du FPS : décor, personnages, armes et sons.
// Les collisions et la jouabilité restent dans game.js (boîtes) : ce fichier ne fait que l'apparence.
// Si le chargement échoue (réseau lent, vieux navigateur), le jeu garde ses boîtes colorées.
// Modèles : Quaternius (Medieval Village MegaKit, RPG Characters), sons : Kenney — tous en CC0.
import * as THREE from './vendor/three.module.min.js';
import { GLTFLoader } from './vendor/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from './vendor/jsm/utils/BufferGeometryUtils.js';
import * as SkeletonUtils from './vendor/jsm/utils/SkeletonUtils.js';
import { Danseur } from './danses.js';
export { EMOTES, PAR_PAGE, Air, vignettes } from './danses.js';

const BASE = './assets/';
export const CLASSES = ['Warrior', 'Wizard', 'Rogue', 'Ranger', 'Cleric', 'Monk'];
const CHAR_HEIGHT = 1.95;          // taille visée (la boîte de touche de game.js reste la même)

const gltfLoader = new GLTFLoader();
const texLoader = new THREE.TextureLoader();
let village = null;
const chars = {};
const textures = {};
export const ready = { level: false, chars: false };

// ------------------------------------------------------------------ matériaux
// Lambert (sans reflets) : bien plus léger pour les PC de l'école que les matériaux PBR d'origine
const lamCache = new Map();
function lambert(m) {
  if (Array.isArray(m)) return m.map(lambert);
  if (m.isMeshBasicMaterial) return m;     // personnages : couleurs déjà « peintes » (matériau sans ombrage)
  if (lamCache.has(m.uuid)) return lamCache.get(m.uuid);
  const alpha = m.transparent || m.alphaTest > 0 || (m.map && /Vine|Leaf/i.test(m.name || ''));
  const l = new THREE.MeshLambertMaterial({
    map: m.map || null, color: m.map ? 0xffffff : m.color, name: m.name,
    alphaTest: alpha ? 0.5 : 0, side: alpha ? THREE.DoubleSide : THREE.FrontSide,
  });
  lamCache.set(m.uuid, l);
  return l;
}

function tex(name) {
  if (!textures[name]) {
    const t = texLoader.load(`${BASE}textures/${name}.webp`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    textures[name] = new THREE.MeshLambertMaterial({ map: t, name });
  }
  return textures[name];
}

// ------------------------------------------------------------------ chargement
export async function loadLevelAssets() {
  village = await gltfLoader.loadAsync(`${BASE}models/village.glb`);
  ready.level = true;
}

// armes venues de Sketchfab (licences dans assets/) : fusil AWP et karambit
export async function loadArms() {
  const [awp, knife] = await Promise.all(['awp', 'karambit'].map(n => gltfLoader.loadAsync(`${BASE}models/${n}.glb`)));
  for (const g of [awp.scene, knife.scene]) g.traverse(o => {
    if (!o.isMesh) return;
    if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals();
    o.material = lambert(o.material);
    o.frustumCulled = false;
  });
  return { awp: awp.scene, knife: knife.scene };
}

export async function loadCharacters() {
  await Promise.all(CLASSES.map(async c => {
    const g = await gltfLoader.loadAsync(`${BASE}models/${c}.glb`);
    g.scene.traverse(o => { if (o.isMesh) { o.material = lambert(o.material); o.frustumCulled = false; } });
    const box = new THREE.Box3().setFromObject(g.scene);
    chars[c] = { scene: g.scene, clips: g.animations, scale: CHAR_HEIGHT / Math.max(0.5, box.max.y - box.min.y) };
  }));
  ready.chars = true;
}

function piece(name) {
  const s = village.scenes.find(x => x.name === name);
  if (!s) throw new Error('pièce absente : ' + name);
  return s.clone();
}

// ------------------------------------------------------------------ fusion du décor statique
// Tout le décor finit en une poignée de maillages (un par matériau) : peu d'appels de dessin.
class Batch {
  constructor() { this.groups = new Map(); }
  addObject(obj) {
    obj.updateMatrixWorld(true);
    obj.traverse(o => {
      if (!o.isMesh) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      const geo = o.geometry;
      if (Array.isArray(o.material) && geo.groups.length) {
        for (const gr of geo.groups) this.push(lambert(mats[gr.materialIndex]), sub(geo, gr), o.matrixWorld);
      } else this.push(lambert(mats[0]), geo, o.matrixWorld);
    });
  }
  push(mat, geo, matrix) {
    const g = clean(geo).applyMatrix4(matrix);
    if (!this.groups.has(mat)) this.groups.set(mat, []);
    this.groups.get(mat).push(g);
  }
  build(scene) {
    const out = [];
    for (const [mat, list] of this.groups) {
      const merged = mergeGeometries(list, false);
      if (!merged) continue;
      const m = new THREE.Mesh(merged, mat);
      m.matrixAutoUpdate = false;
      scene.add(m);
      out.push(m);
    }
    return out;
  }
}
// garde seulement position / normale / uv, toujours sans index (pour pouvoir tout fusionner)
function clean(geo) {
  let g = geo.index ? geo.toNonIndexed() : geo.clone();
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  if (!g.attributes.normal) g.computeVertexNormals();
  g.clearGroups();
  return g;
}
function sub(geo, gr) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  const out = new THREE.BufferGeometry();
  for (const k of Object.keys(g.attributes)) {
    const a = g.attributes[k];
    out.setAttribute(k, new THREE.BufferAttribute(a.array.slice(gr.start * a.itemSize, (gr.start + gr.count) * a.itemSize), a.itemSize));
  }
  return out;
}

// boîte texturée, la texture se répète tous les `tile` mètres
function texturedBox(w, h, d, tile) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let i = 0; i < uv.count; i++) {
    const [a, b] = dims[Math.floor(i / 4)];
    uv.setXY(i, uv.getX(i) * a / tile, uv.getY(i) * b / tile);
  }
  return g;
}

// ------------------------------------------------------------------ le village
// parts : les boîtes du niveau { x, y, z, w, h, d, kind, mesh } (y = bas de la boîte)
export function dressLevel(scene, parts, floor, ARENA, style) {
  if (style === 'citadelle') return dressCitadelle(scene, parts, floor, ARENA);
  const batch = new Batch();
  const put = (name, x, y, z, ry = 0, s = 1) => {
    const o = piece(name);
    o.position.set(x, y, z); o.rotation.y = ry; o.scale.setScalar(s);
    batch.addObject(o);
    return o;
  };
  const boxAt = (p, texName, tile) => batch.push(tex(texName), texturedBox(p.w, p.h, p.d, tile),
    new THREE.Matrix4().makeTranslation(p.x, p.y + p.h / 2, p.z));

  // sol pavé
  floor.material = tex('brick').clone();
  floor.material.map = floor.material.map.clone();
  floor.material.map.repeat.set(ARENA, ARENA);

  let crate = 0;
  for (const p of parts) {
    const hide = () => { p.mesh.visible = false; };
    if (p.kind === 'wall' && (Math.abs(p.x) >= ARENA || Math.abs(p.z) >= ARENA)) {
      // derrière les fenêtres des façades : intérieur sombre
      p.mesh.material = new THREE.MeshBasicMaterial({ color: 0x2a1d14 });
      continue;
    }
    if (p.kind === 'pad') continue;
    if (p.kind === 'wood') {
      // caisses de la place
      hide();
      put('Prop_Crate', p.x, p.y, p.z, (crate++ % 4) * Math.PI / 2, p.w / 1.08);
      continue;
    }
    hide();
    if (p.h >= 6) {
      // piliers → petites tours avec toit pointu
      boxAt(p, 'unevenbrick', 2);
      put('Roof_Tower_RoundTiles', p.x, p.y + p.h, p.z, 0, (p.w + 0.6) / 5.66);
    } else if (p.w >= 8 && p.d >= 8) {
      boxAt(p, 'rocktrim', 2.5);            // estrade centrale
    } else if (p.h >= 3.5 && p.w >= 5) {
      boxAt(p, 'plaster', 2);               // tours de guet des coins
    } else if (p.h <= 1.4 && Math.max(p.w, p.d) >= 6) {
      boxAt(p, 'unevenbrick', 1.6);         // murets
    } else {
      boxAt(p, p.h > 1.6 ? 'woodtrim' : 'rocktrim', 1.2);   // marches
    }
  }

  // façades des maisons tout autour de la place
  const styles = [
    { wall: 'Wall_UnevenBrick', ground: ['Door_Round', 'Window_Wide_Round', 'Straight', 'Window_Thin_Round'], up: ['Window_Wide_Round', 'Straight', 'Window_Thin_Round', 'Window_Wide_Round'] },
    { wall: 'Wall_Plaster', ground: ['Window_Wide_Round', 'Door_Round', 'Window_Thin_Round', 'WoodGrid'], up: ['WoodGrid', 'Window_Wide_Round', 'Window_Wide_Round', 'Straight'] },
  ];
  const H = 3.12;
  const F = ARENA - 0.12;                  // façades un peu devant le mur sombre (pas de scintillement)
  const sides = [
    { ry: 0, pos: t => [t, -F] },
    { ry: Math.PI, pos: t => [-t, F] },
    { ry: Math.PI / 2, pos: t => [-F, -t] },
    { ry: -Math.PI / 2, pos: t => [F, t] },
  ];
  sides.forEach((side, si) => {
    const n = ARENA;                       // pièces de 2 m : 2 * ARENA / 2
    for (let i = 0; i < n; i++) {
      const t = -ARENA + 1 + i * 2;
      const house = Math.floor((i + si) / 4);
      const st = styles[(house + si) % 2];
      const k = (i + si) % 4;
      const [x, z] = side.pos(t);
      for (let row = 0; row < 3; row++) {
        const kind = row === 0 ? st.ground[k] : st.up[(k + row) % 4];
        put(`${st.wall}_${kind}`, x, row * H, z, side.ry);
      }
      // poutres d'angle entre deux maisons
      if (k === 0) {
        const [bx, bz] = side.pos(t - 1);
        for (let row = 0; row < 3; row++) put('Corner_Exterior_Wood', bx, row * H, bz, side.ry);
      }
    }
    // toits : une rangée de pans de toiture derrière les façades
    for (let i = 0; i < n / 4; i++) {
      const t = -ARENA + 4 + i * 8;
      const [x, z] = side.pos(t);
      const back = [Math.sin(side.ry), Math.cos(side.ry)];   // vers l'extérieur
      put('Roof_RoundTiles_8x8', x - back[0] * 4.2, 3 * H - 0.4, z - back[1] * 4.2, side.ry + Math.PI / 2, 1);
    }
  });

  // coins de la place : piliers de pierre pour boucher la jonction des façades
  for (const [cx, cz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    batch.push(tex('unevenbrick'), texturedBox(1.4, 3 * H, 1.4, 2), new THREE.Matrix4().makeTranslation(cx * (ARENA + 0.1), 1.5 * H, cz * (ARENA + 0.1)));
  }
  // charrettes près des coins (elles ont leur boîte de collision dans game.js)
  return batch.build(scene);
}

// ------------------------------------------------------------------ la citadelle
// Cour de château : maisons adossées sous le chemin de ronde, donjon au milieu, toits de la ville tout autour.
const CLOTH = {};
function cloth(color) {
  if (!CLOTH[color]) CLOTH[color] = new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide });
  return CLOTH[color];
}
// bannière en queue d'aronde, bordée d'or, dans le plan xy
function bannerGeo(w, h, z = 0) {
  const g = new THREE.BufferGeometry();
  const x = w / 2, b = -h, n = -h + w * 0.45;
  g.setAttribute('position', new THREE.Float32BufferAttribute([-x, 0, z, 0, n, z, x, 0, z, -x, 0, z, -x, b, z, 0, n, z, x, 0, z, 0, n, z, x, b, z], 3));
  g.computeVertexNormals();
  return g;
}
function dressCitadelle(scene, parts, floor, ARENA) {
  const batch = new Batch();
  const at = (x, y, z, ry = 0) => new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z);
  const put = (name, x, y, z, ry = 0, s = 1) => {
    const o = piece(name);
    o.position.set(x, y, z); o.rotation.y = ry; o.scale.setScalar(s);
    batch.addObject(o);
  };
  const box = (t, x, y, z, w, h, d, tile = 2) => batch.push(typeof t === 'string' ? tex(t) : t, texturedBox(w, h, d, tile), at(x, y + h / 2, z));
  const dark = new THREE.MeshBasicMaterial({ color: 0x2a1d14 });
  const banner = (x, y, z, ry, color, w = 1.1, h = 2.4) => {
    batch.push(cloth(0xd9a63a), bannerGeo(w, h), at(x, y, z, ry));
    batch.push(cloth(color), bannerGeo(w * 0.8, h * 0.9), at(x + Math.sin(ry) * 0.03, y - 0.05, z + Math.cos(ry) * 0.03, ry));
    box(BOIS, x, y - 0.03, z, Math.abs(Math.cos(ry)) * (w + 0.2) + 0.08, 0.08, Math.abs(Math.sin(ry)) * (w + 0.2) + 0.08, 1);
  };
  const RED = 0x8f2314, BLUE = 0x1e3c6e, BOIS = cloth(0x5f3c20), PLANCHES = [0x8a5f37, 0x7c5430, 0x946a40].map(cloth);
  // plancher : des planches de trois teintes, en travers du sens de la marche
  const planks = (x, y, z, w, h, d) => {
    const alongX = w >= d, L = alongX ? w : d, n = Math.max(1, Math.round(L / 0.42)), s = L / n;
    for (let i = 0; i < n; i++) {
      const o = -L / 2 + (i + 0.5) * s, m = PLANCHES[(i * 7 + (i >> 1)) % 3];
      box(m, x + (alongX ? o : 0), y, z + (alongX ? 0 : o), alongX ? s - 0.03 : w, h, alongX ? d : s - 0.03);
    }
  };

  floor.material = tex('brick').clone();
  floor.material.map = floor.material.map.clone();
  floor.material.map.repeat.set(ARENA, ARENA);

  let crate = 0;
  for (const p of parts) {
    if (p.bord) { p.mesh.visible = false; continue; }
    p.mesh.visible = false;
    const { x, y, z, w, h, d } = p;
    if (p.skin === 'none') continue;
    if (p.skin === 'rempart') {
      box(dark, x, y, z, w, 3.12, d);
      box('unevenbrick', x, 3.12, z, w + 0.3 * (w < d ? 1 : 0), h - 3.12, d + 0.3 * (w < d ? 0 : 1));
      box('rocktrim', x, h - 0.02, z, w, 0.03, d, 2);
    } else if (p.skin === 'tour') {
      box('unevenbrick', x, y, z, w, h, d, 2);
      box('rocktrim', x, h - 0.3, z, w + 0.24, 0.31, d + 0.24, 1.5);
      if (h < 6) box('rocktrim', x, h - 0.02, z, w + 0.3, 0.07, d + 0.3, 2);   // un peu plus haut que le chemin de ronde (pas de scintillement)
    } else if (p.skin === 'mur') {
      box('unevenbrick', x, y, z, w, h, d, 1.8);
    } else if (p.skin === 'dalle') {
      box('rocktrim', x, y, z, w + 0.2, h, d + 0.2, 2.2);
    } else if (p.skin === 'marche') {
      box('rocktrim', x, y, z, w, h, d, 1.4);
    } else if (p.skin === 'beffroi') {
      box(dark, x, y, z, w - 0.3, 3.1, d - 0.3);
      box('rocktrim', x, y + 3.12, z, w, h - 3.12, d, 2);
      const F = 3 - 0.02;
      ['Window_Wide_Round', 'Door_Round', 'Window_Wide_Round'].forEach((k, i) => {
        const t = -2 + i * 2;
        put(`Wall_Plaster_${k}`, x + t, y, z + F, 0); put(`Wall_Plaster_${k}`, x - t, y, z - F, Math.PI);
        put('Wall_Plaster_WoodGrid', x + F, y, z - t, Math.PI / 2); put('Wall_Plaster_WoodGrid', x - F, y, z + t, -Math.PI / 2);
      });
      for (const [a, b] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) box(BOIS, x + a, y, z + b, 0.28, h, 0.28, 1);
    } else if (p.skin === 'poteau') {
      box(BOIS, x, y, z, w, h, d, 1);
      if (p.toit) put('Roof_Tower_RoundTiles', x, y + h, z, 0, p.toit / 5.66);
    } else if (p.skin === 'pont') {
      planks(x, y + 0.02, z, w, h - 0.02, d);
      for (const s of [-1, 1]) box(BOIS, x, y - 0.18, z + s * (d / 2 - 0.15), w, 0.2, 0.22, 1);
    } else if (p.skin === 'etal') {
      // échoppe : plateau de bois, tissu rayé sur le devant
      box(PLANCHES[1], x, y, z, w - 0.3, h - 0.2, d - 0.3);
      planks(x, h - 0.14, z, w, 0.14, d);
      for (let i = 0; i < 6; i++) for (const s of [-1, 1]) {
        const c = cloth(i % 2 ? 0xe7d6ae : crate % 2 ? BLUE : RED), o = -w / 2 + (i + 0.5) * w / 6;
        batch.push(c, new THREE.PlaneGeometry(w / 6, 0.55), at(x + o, h - 0.4, z + s * (d / 2 + 0.01)));
        batch.push(c, new THREE.PlaneGeometry(d / 6, 0.55), at(x + s * (w / 2 + 0.01), h - 0.4, z + o, Math.PI / 2));
      }
      crate++;
    } else if (p.skin === 'tambour') {
      // grand tambour couché : fût rouge, cercles de bois, peau claire
      const r = w / 2 + 0.08;
      batch.push(cloth(RED), new THREE.CylinderGeometry(r - 0.06, r - 0.06, h - 0.1, 20), at(x, y + h / 2 - 0.03, z));
      for (const v of [0.05, h - 0.09]) batch.push(tex('woodtrim'), new THREE.CylinderGeometry(r, r, 0.12, 20, 1, false), at(x, y + v, z));
      batch.push(cloth(0xf0e2c0), new THREE.CircleGeometry(r - 0.1, 24).rotateX(-Math.PI / 2), at(x, y + h - 0.02, z));
      for (let i = 0; i < 10; i++) {
        const a = i / 10 * Math.PI * 2;
        batch.push(cloth(0xf0e2c0), new THREE.BoxGeometry(0.035, h - 0.1, 0.035), at(x + Math.cos(a) * (r - 0.04), y + h / 2, z + Math.sin(a) * (r - 0.04)));
      }
    } else if (p.kind === 'wood') put('Prop_Crate', x, y, z, (crate++ % 4) * Math.PI / 2, w / 1.08);
    else box('unevenbrick', x, y, z, w, h, d, 1.6);
  }

  // façades des maisons sous le chemin de ronde, parapet crénelé au-dessus
  const IN = ARENA - 3.4, F = IN - 0.08, kinds = ['Window_Wide_Round', 'Door_Round', 'Window_Thin_Round', 'WoodGrid', 'Window_Wide_Round'];
  [[0, t => [t, -F]], [-Math.PI / 2, t => [F, t]], [Math.PI, t => [-t, F]], [Math.PI / 2, t => [-F, -t]]].forEach(([ry, pos], side) => {
    const out = [-Math.sin(ry), -Math.cos(ry)];
    for (let i = 0; i < 18; i++) {
      const t = -17 + i * 2, [x, z] = pos(t), house = Math.floor((i + side) / 3);
      const k = kinds[(i * 2 + side + house) % 5];
      const wall = house % 2 ? 'Wall_Plaster' : 'Wall_UnevenBrick';
      put(`${wall}_${wall === 'Wall_UnevenBrick' && k === 'WoodGrid' ? 'Straight' : k}`, x, 0, z, ry);
      if ((i + side) % 3 === 0) put('Corner_Exterior_Wood', pos(t - 1)[0], 0, pos(t - 1)[1], ry);
    }
    // parapet : muret puis un merlon sur deux
    const L = ARENA * 2, along = Math.abs(out[0]) < 0.5;
    const cx = out[0] * (ARENA + 0.3), cz = out[1] * (ARENA + 0.3);
    box('unevenbrick', cx, 0, cz, along ? L + 1.2 : 0.6, 4.95, along ? 0.6 : L + 1.2, 2);
    box('rocktrim', cx, 4.95, cz, along ? L + 1.3 : 0.7, 0.12, along ? 0.7 : L + 1.3, 1.5);
    for (let t = -ARENA + 0.8; t <= ARENA - 0.6; t += 2.2) box('unevenbrick', cx + (along ? t : 0), 5.07, cz + (along ? 0 : t), along ? 1.2 : 0.55, 0.75, along ? 0.55 : 1.2, 1.4);
    // bannières au-dessus de la cour
    for (const t of [-13.5, 13.5]) { const [x, z] = pos(t); banner(x - out[0] * 0.2, 3.95, z - out[1] * 0.2, ry, (side + (t > 0)) % 2 ? RED : BLUE); }
  });
  // bannières du donjon et drapeaux des deux tours hautes
  for (const s of [-1, 1]) {
    for (const a of [-1, 1]) banner(a * 4.6 * s, 3.3, s * 6.15, s > 0 ? 0 : Math.PI, a > 0 ? RED : BLUE, 1.2, 2.2);
    banner(s * 6.15, 3.3, 4.2, s > 0 ? Math.PI / 2 : -Math.PI / 2, RED, 1.2, 2.2);
    banner(s * 6.15, 3.3, -4.2, s > 0 ? Math.PI / 2 : -Math.PI / 2, BLUE, 1.2, 2.2);
    const fx = s * (ARENA - 0.4), fz = s * (ARENA - 0.4);
    box(BOIS, fx, 7.2, fz, 0.14, 4.2, 0.14, 1);
    batch.push(cloth(s > 0 ? RED : BLUE), new THREE.PlaneGeometry(1.9, 1.1), at(fx - 0.7, 10.7, fz - 0.7, Math.PI / 4));
  }

  // la ville autour, en contrebas : on la voit par-dessus les créneaux
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshLambertMaterial({ color: 0x7d8a55 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.4;
  scene.add(ground);
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 30; i++) {
    const a = i / 30 * Math.PI * 2 + rnd() * 0.12, far = i % 2 ? 41 : 54, r = far + rnd() * 5;
    // rayon pris sur un carré, pour rester derrière les remparts dans les coins
    const q = 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
    const x = Math.cos(a) * r * Math.min(q, 1.25), z = Math.sin(a) * r * Math.min(q, 1.25), h = 2 + rnd() * 2.6, ry = Math.floor(rnd() * 4) * Math.PI / 2;
    box(i % 3 ? 'plaster' : 'unevenbrick', x, -0.4, z, 7, h + 0.8, 7, 2.4);
    if (i % 7 === 3) { box('unevenbrick', x, h, z, 4, 5, 4, 2); put('Roof_Tower_RoundTiles', x, h + 5, z, 0, 0.85); }
    put('Roof_RoundTiles_8x8', x, h, z, ry, 0.95);
  }
  return batch.build(scene);
}

// ------------------------------------------------------------------ personnages
const ATTACK = { Warrior: 'Sword_Attack', Wizard: 'Staff_Attack', Rogue: 'Punch', Ranger: 'Punch', Cleric: 'Staff_Attack', Monk: 'Punch' };

export function createCharacter(cls) {
  const c = chars[cls] || chars[CLASSES[0]];
  const model = SkeletonUtils.clone(c.scene);
  model.scale.setScalar(c.scale);
  model.rotation.y = Math.PI;              // le modèle regarde +z, le jeu vise -z
  const root = new THREE.Group();
  root.add(model);
  const danseur = new Danseur(model);      // danses et gestes (retient la pose de repos)
  const mixer = new THREE.AnimationMixer(model);
  const actions = {};
  for (const clip of c.clips) actions[clip.name] = mixer.clipAction(clip);
  let current = null;
  const flashMats = [];
  model.traverse(o => {
    if (o.isMesh) {
      o.material = o.material.clone();
      flashMats.push(o.material);
    }
  });
  const ch = {
    root, mixer, cls, danseur,
    // danse n° i (danses.js), ou -1 pour revenir aux animations normales
    emote(i) {
      if (!danseur.ok || i === danseur.cur) return;
      if (i >= 0) {
        if (danseur.cur >= 0) danseur.stop();
        danseur.start(i);              // part de la position actuelle (fondu)
        mixer.stopAllAction(); current = null;
      } else { danseur.stop(); ch.play('Idle', 0); }
    },
    play(name, fade = 0.15) {
      if (danseur.cur >= 0) return;
      const a = actions[name] || actions.Idle;
      if (!a || a === current) return;
      a.reset().setLoop(THREE.LoopRepeat, Infinity).fadeIn(fade).play();
      if (current) current.fadeOut(fade);
      current = a;
    },
    once(name, after = 'Idle') {
      if (danseur.cur >= 0) ch.emote(-1);
      const a = actions[name] || actions[ATTACK[cls]];
      if (!a) return;
      a.reset().setLoop(THREE.LoopOnce, 1);
      a.clampWhenFinished = name === 'Death';
      a.fadeIn(0.05).play();
      if (current && current !== a) current.fadeOut(0.05);
      current = a;
      if (name !== 'Death') {
        const back = () => { mixer.removeEventListener('finished', back); current = null; ch.play(after, 0.1); };
        mixer.addEventListener('finished', back);
      }
    },
    attack() { ch.once(ATTACK[cls]); },
    flash(on) { for (const m of flashMats) m.color.setHex(on ? 0xff9a9a : 0xffffff); },
    opacity(v) { for (const m of flashMats) { m.transparent = v < 1; m.opacity = v; } },
    update(dt) { if (danseur.cur >= 0) danseur.update(dt); else mixer.update(dt); },
    dispose() { danseur.stopProps(); root.traverse(o => { if (o.isMesh) o.material.dispose(); }); },
  };
  ch.play('Idle', 0);
  return ch;
}

// arme seule tirée d'un personnage, pour la vue à la première personne
export function weaponModel(cls, nodeName) {
  const c = chars[cls];
  if (!c) return null;
  const src = c.scene.getObjectByName(nodeName);
  if (!src) return null;
  const m = src.clone();
  m.position.set(0, 0, 0); m.rotation.set(0, 0, 0); m.scale.setScalar(1);
  m.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); o.material.depthTest = true; } });
  return m;
}

// ------------------------------------------------------------------ sons
const SOUNDS = {
  sword: ['knifeSlice', 'knifeSlice2'], hit: ['impactPunch_medium_000', 'impactPunch_medium_001', 'impactPunch_medium_002'],
  kill: ['impactBell_heavy_000', 'impactBell_heavy_001'], parry: ['impactMetal_heavy_000', 'impactMetal_heavy_001'],
  jump: ['cloth1', 'cloth2'], dash: ['clothBelt', 'clothBelt2'], slide: ['cloth3'], down: ['impactSoft_heavy_000'],
  land: ['impactSoft_medium_000', 'impactSoft_medium_001'], step: ['footstep_concrete_000', 'footstep_concrete_001', 'footstep_concrete_002', 'footstep_concrete_003', 'footstep_concrete_004'],
  wood: ['impactWood_medium_000', 'impactWood_medium_001'],
};
const buffers = {};
export async function loadSounds(ctx) {
  const names = [...new Set(Object.values(SOUNDS).flat())];
  await Promise.all(names.map(async n => {
    try {
      const r = await fetch(`${BASE}sounds/${n}.ogg`);
      buffers[n] = await ctx.decodeAudioData(await r.arrayBuffer());
    } catch (e) { /* son manquant : on garde le son synthétisé */ }
  }));
}
export function hasSound(kind) { return !!(SOUNDS[kind] && SOUNDS[kind].some(n => buffers[n])); }
export function playSound(ctx, kind, volume = 0.5, rate = 1) {
  const list = (SOUNDS[kind] || []).filter(n => buffers[n]);
  if (!list.length) return false;
  const src = ctx.createBufferSource();
  src.buffer = buffers[list[Math.floor(Math.random() * list.length)]];
  src.playbackRate.value = rate * (0.94 + Math.random() * 0.12);
  const g = ctx.createGain();
  g.gain.value = volume;
  src.connect(g); g.connect(ctx.destination);
  src.start();
  return true;
}
