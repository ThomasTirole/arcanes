// Danses et gestes (roue des emotes, touche B). Tout est calculé ici, image par image : aucune animation
// achetée ou recopiée. Une danse = une petite fonction qui dit, à chaque temps b de la musique, où sont le
// bassin, le buste, les mains et les pieds ; le « danseur » en déduit les angles des bras et des jambes.
//
// Repères : le personnage regarde +z, sa gauche est +x. Unités du modèle (≈ 0,75 m).
//   hip [x,y,z] déplacement du bassin · hipR / torso / head [tangage, lacet, roulis] en radians
//   hl / hr  main gauche / droite depuis le milieu des épaules : [vers l'extérieur, haut, avant]
//   el / er  direction où pointe le coude (mêmes axes) · fl / fr déplacement du pied [x,y,z] (x > 0 = sa gauche)
//   pl / pr  pointe du pied vers le bas (rad) · y saut · spin tour complet · ox / oz pas sur place
import * as THREE from './vendor/three.module.min.js';

const TAU = Math.PI * 2;
const S = x => Math.sin(x * TAU), C = x => Math.cos(x * TAU);
const fr = x => x - Math.floor(x);
const bump = x => Math.abs(Math.sin(x * Math.PI));            // rebond : 0 sur le temps, 1 entre deux
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const ease = x => { x = clamp(x); return x * x * (3 - 2 * x); };
const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
const HIPS = [0.4, -0.66, 0.06];                              // main sur la hanche

const DANSES = [
  { id: 'gigue', name: 'La gigue du meunier', bpm: 128, vue: 1.5, air: [0, 2, 4, 2, 4, 5, 4, 2, 0, 2, 4, 7, 5, 4, 2, 0],
    pose(b, p) {
      const k = Math.floor(b) % 2, f = fr(b), up = bump(b), turn = fr(b / 8);
      p.y = up * 0.16;
      const kick = Math.sin(f * Math.PI);
      const foot = [k ? 0.22 * kick : -0.22 * kick, 0.42 * kick, 0.62 * kick];
      if (k) { p.fr = foot; p.pr = 0.5 * kick; p.pl = 0.3 * up; } else { p.fl = foot; p.pl = 0.5 * kick; p.pr = 0.3 * up; }
      p.hl = HIPS; p.hr = HIPS;
      p.torso = [-0.05, k ? 0.15 * kick : -0.15 * kick, 0];
      p.head = [0, 0, (k ? 1 : -1) * 0.12];
      if (turn > 0.75) {                                     // deux temps de tour, bras en couronne
        const q = ease((turn - 0.75) * 4);
        p.spin = q * TAU;
        const h = Math.sin(q * Math.PI);
        p.hl = mix(HIPS, [0.58, 0.72, 0.1], h); p.hr = mix(HIPS, [0.58, 0.72, 0.1], h);
      }
    } },
  { id: 'moulin', name: 'Le moulin', bpm: 112, vue: 0.55, air: [0, 0, 4, 4, 3, 2, 0, -1, 0, 0, 5, 5, 4, 3, 2, 0],
    pose(b, p) {
      const a = b / 4, c = C(a), s = S(a), R = 0.78;
      const front = 0.12 + 0.5 * Math.max(0, -c);
      p.hl = [0.32 + R * c, R * s, front]; p.hr = [0.32 + R * c, -R * s, front];
      p.el = [0.4, -0.2, -1]; p.er = [0.4, -0.2, -1];
      const w = S(b / 4);
      p.hip = [0.16 * w, -0.05 - 0.07 * bump(b), 0]; p.hipR = [0, 0, -0.06 * w];
      p.torso = [0, 0, -0.18 * w]; p.head = [0, 0, 0.15 * w];
      if (w > 0) p.fr = [0, 0.16 * w * bump(b), 0]; else p.fl = [0, -0.16 * w * bump(b), 0];
      p.fl = [p.fl[0] + 0.1, p.fl[1], 0]; p.fr = [p.fr[0] - 0.1, p.fr[1], 0];
    } },
  { id: 'poulette', name: 'La poulette', bpm: 124, vue: 0.5, air: [4, 4, 4, 2, 4, 4, 4, 2, 5, 4, 2, 4, 0, 0, 0, 0],
    pose(b, p) {
      const flap = S(b * 2), peck = Math.pow(bump(b + 0.5), 3), k = Math.floor(b) % 2, f = Math.sin(fr(b) * Math.PI);
      p.hl = [0.42, -0.3, 0.2]; p.hr = [0.42, -0.3, 0.2];
      p.el = [1, 0.35 + 0.8 * flap, -0.2]; p.er = [1, 0.35 + 0.8 * flap, -0.2];
      p.hip = [0, -0.18 - 0.04 * f, -0.12]; p.hipR = [0.25, 0, 0];
      p.torso = [0.25 + 0.12 * peck, 0, 0]; p.head = [-0.55 + 0.6 * peck, 0.35 * S(b / 8), 0];
      const step = [0, 0.4 * f, 0.18 * f];
      if (k) { p.fr = step; p.pr = 0.7 * f; } else { p.fl = step; p.pl = 0.7 * f; }
      p.spin = 0.5 * S(b / 16);
    } },
  { id: 'forgeron', name: 'Le forgeron', bpm: 104, vue: 0.05, air: [0, null, 4, null, 3, 2, 0, null, 0, null, 5, null, 4, 2, 0, null],
    pose(b, p) {
      const bar = Math.floor(b / 4) % 2, q = b % 4, f = fr(b);
      // la main monte doucement et tombe d'un coup, juste sur le temps
      const down = f < 0.12 ? 1 : 1 - Math.sin(clamp((f - 0.12) / 0.88) * Math.PI * 0.92);
      const top = [0.52, 0.72, 0], low = [0.02, -0.38, 0.62];
      let ham = mix(top, low, clamp(down)), hold = [0.12, -0.4, 0.55];
      const hit = f < 0.25 ? 1 - f * 4 : 0;
      p.hip = [0, -0.16 - 0.08 * hit, -0.05]; p.torso = [0.2 + 0.18 * clamp(down), 0, 0];
      p.fl = [0.14, 0, 0.12]; p.fr = [-0.14, 0, -0.12];
      if (q >= 3) {                                          // quatrième temps : les deux poings en l'air
        const u = Math.sin(clamp(q - 3) * Math.PI);
        ham = mix(ham, [0.5, 0.75, 0.05], u); hold = mix(hold, [0.5, 0.75, 0.05], u);
        p.y = 0.2 * u; p.torso = [0.2 - 0.3 * u, 0, 0]; p.head = [-0.25 * u, 0, 0];
      }
      if (bar) { p.hl = ham; p.hr = hold; p.torso[1] = -0.2; } else { p.hr = ham; p.hl = hold; p.torso[1] = 0.2; }
    } },
  { id: 'faux', name: 'La fenaison', bpm: 96, vue: 0.1, air: [0, 2, 3, 4, 3, 2, 0, -1, 0, 2, 3, 5, 4, 2, 0, 0],
    pose(b, p) {
      const w = Math.sin(S(b / 4) * 1.45);                   // grand balayage, qui ralentit aux extrémités
      p.torso = [0.28, 0.75 * w, -0.1 * w]; p.hipR = [0, 0.35 * w, 0];
      p.hl = [0.05 + 0.25 * w, -0.3, 0.62]; p.hr = [0.05 - 0.25 * w, -0.42, 0.55];
      p.hip = [0.22 * w, -0.2 + 0.1 * Math.abs(w), 0];
      p.fl = [0.26, w < -0.5 ? 0.12 * (-w - 0.5) * 2 : 0, 0]; p.fr = [-0.26, w > 0.5 ? 0.12 * (w - 0.5) * 2 : 0, 0];
      p.head = [0.05, -0.35 * w, 0];
      p.oz = 0.15 * S(b / 8);
    } },
  { id: 'pressoir', name: 'Le pressoir', bpm: 132, vue: 0.5, air: [0, 4, 2, 4, 0, 4, 2, 4, 5, 4, 3, 2, 3, 2, 1, 0],
    pose(b, p) {
      const k = Math.floor(b) % 2, f = Math.sin(fr(b) * Math.PI);
      const step = [0, 0.62 * f, 0.3 * f];
      if (k) { p.fr = step; p.pr = 0.6 * f; } else { p.fl = step; p.pl = 0.6 * f; }
      p.hip = [(k ? 0.1 : -0.1) * f, -0.1 + 0.08 * f, 0]; p.torso = [0.1, 0, (k ? -0.14 : 0.14) * f];
      const sh = 0.12 * S(b * 2);
      p.hl = [0.62, 0.55 + sh, 0.1]; p.hr = [0.62, 0.55 - sh, 0.1];
      p.el = [1, -0.8, 0]; p.er = [1, -0.8, 0];
      p.head = [0.12 * f, 0, (k ? 0.12 : -0.12) * f]; p.spin = b * TAU / 16;
    } },
  { id: 'dragon', name: 'La vague du dragon', bpm: 100, vue: 0.4, air: [0, null, 1, null, 3, null, 4, 3, 1, null, 0, null, -1, null, 0, null],
    pose(b, p) {
      // l'onde part de la main droite, traverse les épaules et sort par la main gauche
      const w = i => S(b / 2 - i * 0.16);
      p.hr = [1.02, 0.06 + 0.34 * w(0), 0.05];
      p.er = [0, 1.2 * w(1), -0.35]; p.el = [0, 1.2 * w(4), -0.35];
      p.hl = [1.02, 0.06 + 0.34 * w(5), 0.05];
      p.torso = [0.08 * w(3), 0, 0.2 * w(2.5)]; p.hip = [0.14 * w(3.5), -0.14 - 0.08 * w(3), 0]; p.hipR = [0, 0, -0.12 * w(3)];
      p.head = [0, 0, -0.22 * w(2.5)];
      p.fl = [0.16, 0, 0]; p.fr = [-0.16, 0, 0];
    } },
  { id: 'toupie', name: 'La toupie', bpm: 120, vue: 7, air: [0, 1, 2, 3, 4, 5, 6, 7, 7, 6, 5, 4, 4, null, 0, null],
    pose(b, p) {
      const q = b % 8;
      if (q < 1.5) {                                         // élan
        const u = ease(q / 1.5);
        p.torso = [0.1, -0.7 * u, 0]; p.hip = [0, -0.25 * u, 0]; p.spin = -0.5 * u;
        p.hl = mix(HIPS, [0.1, -0.1, 0.55], u); p.hr = mix(HIPS, [0.85, -0.1, -0.1], u);
        p.fl = [0.1, 0, 0]; p.fr = [-0.1, 0, 0];
      } else if (q < 5.5) {                                  // trois tours sur un pied, bras qui montent
        const u = (q - 1.5) / 4, e = u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) * (1 - u);
        p.spin = -0.5 + (TAU * 3 + 0.5) * e;
        const up = ease(u * 1.4);
        p.hl = mix([0.95, 0, 0], [0.52, 0.74, 0.05], up); p.hr = p.hl;
        p.fr = [0.1, 0.5, 0.12]; p.pr = 0.8; p.y = 0.05; p.pl = 0.35;
      } else {                                               // et voilà !
        const u = ease((q - 5.5) / 0.4), d = 0.03 * S(b);
        p.hl = [0.85, 0.42 + d, 0.2]; p.hr = [0.85, 0.42 - d, 0.2];
        p.hip = [0, -0.32 * u, 0.05]; p.torso = [-0.12, 0, 0]; p.head = [-0.15, 0, 0];
        p.fl = [0.1, 0, 0.5 * u]; p.fr = [-0.1, 0, -0.4 * u]; p.pr = 0.5 * u;
      }
    } },
  { id: 'tabouret', name: 'Le tabouret', bpm: 126, vue: 0.5, air: [0, 0, 2, 0, 3, 3, 2, 0, 4, 4, 3, 2, 3, 2, 0, 0],
    pose(b, p) {
      const k = Math.floor(b) % 2, f = Math.sin(fr(b) * Math.PI);
      p.hip = [0, -0.58, -0.12]; p.y = 0.1 * f; p.torso = [0.22, 0, 0]; p.head = [-0.15, 0, 0.1 * S(b / 2)];
      p.hl = [-0.12, -0.22, 0.42]; p.hr = [-0.12, -0.32, 0.36]; p.el = [1, 0, 0.3]; p.er = [1, 0, 0.3];
      const out = [0.05, 0.22 * f, 0.15 + 0.85 * f];
      if (k) { p.fr = [-out[0], out[1], out[2]]; p.pr = -0.4 * f; p.pl = 0.5; } else { p.fl = out; p.pl = -0.4 * f; p.pr = 0.5; }
    } },
  { id: 'carillon', name: 'Le carillon', bpm: 108, vue: 0.1, air: [7, null, 4, null, 5, null, 2, null, 4, null, 0, null, 2, null, 0, null], cloche: true,
    pose(b, p) {
      // la corde descend (on tire de tout son poids) puis remonte et nous soulève
      const f = fr(b / 2), pull = f < 0.45 ? ease(f / 0.45) : 1 - ease((f - 0.45) / 0.55);
      const u = 0.82 - 1.2 * pull;
      p.hl = [0.05, u, 0.42]; p.hr = [0.05, u - 0.14, 0.42];
      p.hip = [0, -0.4 * pull, -0.12 * pull]; p.torso = [0.4 * pull - 0.08, 0, 0]; p.head = [-0.45 + 0.55 * pull, 0, 0];
      const fly = Math.pow(1 - pull, 4);
      p.y = 0.32 * fly; p.pl = 0.6 * fly; p.pr = 0.6 * fly;
      p.fl = [0.06, 0, -0.12 * fly]; p.fr = [-0.06, 0, -0.2 * fly];
    } },
  { id: 'valse', name: 'La valse du roi', bpm: 138, vue: 1, air: [0, null, 4, null, 4, null, 2, null, 5, null, 5, null, 1, null, 4, null, 4, null, 0, null, 3, null, 2, null], trois: true,
    pose(b, p) {
      const m = fr(b / 3), k = Math.floor(b / 3) % 2, rise = Math.sin(m * Math.PI);
      p.hl = [0.72, 0.18, 0.4]; p.hr = [0.26, -0.18, 0.62]; p.el = [0.8, -0.6, -0.4]; p.er = [1, 0.1, 0];
      p.hip = [0.1 * S(b / 6), -0.12 + 0.12 * rise, 0]; p.torso = [-0.1, 0.1, 0.1 * S(b / 6)]; p.head = [-0.1, 0.3, 0.1];
      p.spin = -b * TAU / 6; p.ox = 0.45 * C(b / 12); p.oz = 0.45 * S(b / 12);
      const s1 = Math.sin(clamp(m * 2) * Math.PI), s2 = Math.sin(clamp(m * 2 - 1) * Math.PI);
      const a = [0, 0.1 * s1, 0.22 * s1], c = [0, 0.1 * s2, -0.18 * s2];
      if (k) { p.fl = a; p.fr = c; } else { p.fr = a; p.fl = c; }
      p.pl = 0.4 * rise; p.pr = 0.4 * rise;
    } },
  { id: 'armure', name: 'L\'armure rouillée', bpm: 116, vue: 2.6, air: [0, null, 0, 6, null, 0, 3, null, 0, null, 0, 5, null, 4, 3, null], metal: true,
    pose(b, p) {
      // des positions toutes raides ; on passe de l'une à l'autre d'un coup sec, avec un petit tremblement
      const T = [
        { hl: [0.45, -0.3, 0.45], hr: [0.45, -0.3, 0.45], t: [0, 0, 0], h: [0, 0, 0] },
        { hl: [0.45, 0.3, 0.45], hr: [0.45, -0.6, 0.35], t: [0, 0.35, 0], h: [0, -0.6, 0] },
        { hl: [0.45, -0.6, 0.35], hr: [0.45, 0.3, 0.45], t: [0, -0.35, 0], h: [0, 0.6, 0] },
        { hl: [0.95, 0, 0], hr: [0.95, 0, 0], t: [0.3, 0, 0], h: [0.3, 0, 0] },
        { hl: [0.75, 0.45, 0], hr: [0.75, -0.45, 0], t: [0, 0, 0.22], h: [0, 0, -0.3] },
        { hl: [0.75, -0.45, 0], hr: [0.75, 0.45, 0], t: [0, 0, -0.22], h: [0, 0, 0.3] },
        { hl: [0.38, -0.75, 0.1], hr: [0.38, -0.75, 0.1], t: [0.75, 0, 0], h: [0.3, 0, 0] },
        { hl: [0.72, 0.5, 0.2], hr: [0.72, 0.5, 0.2], t: [-0.1, 0, 0], h: [-0.2, 0, 0] },
      ];
      const n = Math.floor(b), A = T[(n + 7) % 8], B = T[n % 8], f = fr(b);
      const k = ease(f / 0.22) , j = f < 0.4 ? Math.sin(f * 90) * 0.035 * (1 - f / 0.4) : 0;
      p.hl = mix(A.hl, B.hl, k); p.hr = mix(A.hr, B.hr, k); p.hl[1] += j; p.hr[1] -= j;
      p.el = [1, 0.1, -0.2]; p.er = [1, 0.1, -0.2];
      p.torso = mix(A.t, B.t, k); p.head = mix(A.h, B.h, k); p.torso[2] += j;
      p.hip = [0, -0.06 + j, 0]; p.spin = (Math.floor(n / 8) + (n % 8 === 7 ? k : 0)) * Math.PI / 2;
      const lift = n % 2 ? Math.sin(clamp(f / 0.3) * Math.PI) * 0.18 : 0;
      if (n % 4 === 1) p.fl = [0, lift, 0]; else p.fr = [0, lift, 0];
    } },
  { id: 'jongle', name: 'Le jongleur', bpm: 112, vue: 0.4, air: [4, 2, 0, 2, 4, 2, 0, 2, 5, 3, 1, 3, 4, null, 0, null], pommes: 3,
    pose(b, p) {
      const w = S(b / 2);
      p.hl = [0.34, -0.36 + 0.12 * w, 0.45]; p.hr = [0.34, -0.36 - 0.12 * w, 0.45];
      p.head = [-0.35, 0.12 * w, 0]; p.hip = [0.05 * S(b / 4), -0.08 - 0.05 * bump(b), 0]; p.torso = [-0.05, 0, 0.04 * w];
      p.fl = [0.06, 0, 0]; p.fr = [-0.06, 0, 0.1];
    } },
  { id: 'reverence', name: 'La révérence', bpm: 90, vue: 3, air: null,
    pose(b, p) {
      const q = b % 8, u = ease(q / 1.6) * (1 - ease((q - 4) / 1.4));
      const open = Math.sin(clamp(q / 1.6) * Math.PI) + 0.6 * Math.sin(clamp((q - 4.6) / 2.4) * Math.PI);
      p.hr = mix(mix([0.44, -0.74, 0.08], [0.95, 0.2, 0.25], open), [0.02, -0.38, 0.34], u);
      p.hl = mix([0.44, -0.74, 0.08], [0.8, 0.0, -0.45], u);
      p.torso = [0.85 * u, 0, 0]; p.head = [0.35 * u, 0, 0]; p.hip = [0, -0.26 * u, -0.22 * u]; p.hipR = [0.15 * u, 0, 0];
      p.fr = [0.05 * u, 0, 0.32 * u]; p.pr = -0.3 * u; p.fl = [0.05 * u, 0, -0.28 * u];
    } },
  { id: 'bravo', name: 'Bravo !', bpm: 120, vue: 0.02, air: null, claque: true,
    pose(b, p) {
      const q = b % 8, hi = ease((q - 4) / 0.6) * (1 - ease((q - 7.4) / 0.6));
      const o = 0.03 + 0.28 * bump(b * 2);
      p.hl = mix([o, -0.12, 0.55], [o + 0.05, 0.72, 0.18], hi); p.hr = p.hl;
      p.y = hi * 0.14 * bump(b); p.hip = [0, -0.05 - 0.05 * bump(b), 0]; p.torso = [0.08 - 0.15 * hi, 0, 0.06 * S(b / 4)];
      p.head = [-0.1 * hi, 0, 0.12 * S(b / 4)]; p.pl = p.pr = 0.4 * hi * bump(b);
    } },
  { id: 'salut', name: 'Ohé, par ici !', bpm: 104, vue: 0.25, air: null,
    pose(b, p) {
      const w = S(b);
      p.hr = [0.52 + 0.26 * w, 0.74, 0.12]; p.er = [1, -0.4, 0]; p.hl = HIPS;
      p.hip = [-0.08, -0.03 - 0.04 * bump(b), 0]; p.torso = [0, 0, 0.08 + 0.05 * w]; p.head = [-0.08, -0.15, 0.1 * w];
      p.y = 0.07 * Math.max(0, S(b / 2)) * bump(b * 2); p.fl = [0.08, 0, 0];
    } },
];
export const EMOTES = DANSES.map(({ id, name }) => ({ id, name }));
export const PAR_PAGE = 8;

// ------------------------------------------------------------------ le danseur : positions → angles des os
const V = () => new THREE.Vector3();
const _m = new THREE.Matrix4(), _e = new THREE.Euler(), _x = V(), _z = V();
const euler = ([x, y, z]) => new THREE.Quaternion().setFromEuler(_e.set(x, y, z, 'YXZ'));
// orientation d'un os d'axe y = dir, dont l'articulation plie autour de h
function basis(dir, h) {
  _x.copy(h); _z.crossVectors(_x, dir).normalize(); _x.crossVectors(dir, _z).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(_m.makeBasis(_x, dir, _z));
}
const POMME = [0xb3261e, 0xd99a2b, 0x6f8f2f];

export class Danseur {
  constructor(model) {
    const B = this.b = {};
    model.traverse(o => { if (o.isBone || o.name === 'Root') B[o.name.replace(/[._]/g, '')] = o; });
    this.ok = ['Root', 'Body', 'Hips', 'Abdomen', 'Torso', 'Neck', 'Head', 'ShoulderL', 'UpperArmL', 'LowerArmL', 'FistL', 'ShoulderR',
      'UpperArmR', 'LowerArmR', 'FistR', 'UpperLegL', 'LowerLegL', 'UpperLegR', 'LowerLegR', 'FootL', 'FootR'].every(n => B[n]);
    this.rest = new Map(Object.values(B).map(o => [o, { p: o.position.clone(), q: o.quaternion.clone() }]));
    this.arme = B.WeaponR || null;
    this.cur = -1;
    if (!this.ok) return;
    // pose de repos dans le repère de Root
    const G = this.g = {};
    const put = (n, parent) => {
      const o = B[n], a = G[parent];
      G[n] = a ? { p: o.position.clone().applyQuaternion(a.q).add(a.p), q: a.q.clone().multiply(o.quaternion) } : { p: o.position.clone(), q: o.quaternion.clone() };
    };
    put('Body'); put('Hips', 'Body'); put('Abdomen', 'Hips'); put('Torso', 'Abdomen'); put('Neck', 'Torso'); put('Head', 'Neck');
    for (const s of ['L', 'R']) {
      put('Shoulder' + s, 'Torso'); put('UpperArm' + s, 'Shoulder' + s); put('LowerArm' + s, 'UpperArm' + s); put('Fist' + s, 'LowerArm' + s);
      put('UpperLeg' + s, 'Body'); put('LowerLeg' + s, 'UpperLeg' + s); put('Foot' + s);
    }
    this.limb = {};
    for (const s of ['L', 'R']) {
      this.limb['bras' + s] = this.measure('UpperArm' + s, 'LowerArm' + s, 'Fist' + s);
      this.limb['jambe' + s] = this.measure('UpperLeg' + s, 'LowerLeg' + s, 'Foot' + s);
    }
  }
  measure(a, b, c) {
    const G = this.g, u = G[b].p.clone().sub(G[a].p), l = G[c].p.clone().sub(G[b].p);
    const L1 = u.length(), L2 = l.length(); u.normalize(); l.normalize();
    const h = V().crossVectors(u, l).normalize();
    // rotation qui ramène l'os de sa pose de repos à l'axe (dir, pli)
    return { L1, L2, up: basis(u, h).invert().multiply(G[a].q), lo: basis(l, h).invert().multiply(G[b].q) };
  }
  // deux os (bras ou jambe) depuis l'articulation `from` jusqu'à `to`, pliés du côté `pole`
  reach(limb, parentQ, upBone, loBone, from, to, pole) {
    const { L1, L2, up, lo } = limb;
    const n = to.clone().sub(from); let d = n.length() || 1e-3; n.divideScalar(d);
    d = clamp(d, Math.abs(L1 - L2) + 0.05, L1 + L2 - 0.004);
    const side = pole.clone().addScaledVector(n, -pole.dot(n));
    if (side.lengthSq() < 1e-6) side.set(0, 0, 1).addScaledVector(n, -n.z);
    side.normalize();
    const ca = clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1), sa = Math.sqrt(1 - ca * ca);
    const u = n.clone().multiplyScalar(ca).addScaledVector(side, sa).normalize();
    const l = n.clone().multiplyScalar(d).addScaledVector(u, -L1).normalize();
    const h = V().crossVectors(side, n).normalize();
    const qu = basis(u, h).multiply(up), ql = basis(l, h).multiply(lo);
    upBone.quaternion.copy(parentQ).invert().multiply(qu);
    loBone.quaternion.copy(qu).invert().multiply(ql);
  }
  start(i) {
    this.stopProps();
    this.cur = i; this.t = 0; this.fade = 0;
    this.from = new Map([...this.rest.keys()].map(o => [o, { p: o.position.clone(), q: o.quaternion.clone() }]));
    if (this.arme) this.arme.visible = false;
    const D = DANSES[i];
    if (D.pommes) {
      this.props = [];
      for (let k = 0; k < D.pommes; k++) {
        const m = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), new THREE.MeshLambertMaterial({ color: POMME[k % 3] }));
        this.b.Root.add(m); this.props.push(m);
      }
    }
  }
  stopProps() {
    for (const m of this.props || []) { m.removeFromParent(); m.geometry.dispose(); m.material.dispose(); }
    this.props = null;
  }
  stop() {
    this.stopProps();
    for (const [o, r] of this.rest) { o.position.copy(r.p); o.quaternion.copy(r.q); }
    if (this.arme) this.arme.visible = true;
    this.cur = -1;
  }
  update(dt) { this.t += dt; this.fade = Math.min(1, this.fade + dt / 0.22); this.pose(this.cur, this.t * DANSES[this.cur].bpm / 60); }

  pose(i, b) {
    const D = DANSES[i], B = this.b, G = this.g, R = this.rest;
    const p = { hip: [0, 0, 0], hipR: [0, 0, 0], torso: [0, 0, 0], head: [0, 0, 0], hl: [0.44, -0.74, 0.08], hr: [0.44, -0.74, 0.08],
      el: [0.7, -0.5, -0.8], er: [0.7, -0.5, -0.8], fl: [0, 0, 0], fr: [0, 0, 0], pl: 0, pr: 0, y: 0, spin: 0, ox: 0, oz: 0 };
    D.pose(b, p);
    B.Root.quaternion.copy(euler([0, p.spin, 0]));
    B.Root.position.copy(R.get(B.Root).p); B.Root.position.x += p.ox; B.Root.position.y += p.y * 1.35; B.Root.position.z += p.oz;
    // bassin et colonne
    const pos = R.get(B.Body).p.clone().add(new THREE.Vector3(...p.hip));
    const Q = euler(p.hipR).multiply(G.Body.q);
    B.Body.position.copy(pos); B.Body.quaternion.copy(Q);
    const bodyP = pos.clone(), bodyQ = Q.clone();
    const go = (n, rot) => {
      const r = R.get(B[n]), g = G[n].q;
      pos.add(r.p.clone().applyQuaternion(Q));
      const local = r.q.clone();
      if (rot) local.multiply(g.clone().invert()).multiply(rot).multiply(g);   // rotation donnée dans les axes du personnage
      B[n].quaternion.copy(local); Q.multiply(local);
    };
    const half = euler(p.torso.map(v => v / 2)), hh = euler(p.head.map(v => v / 2));
    go('Hips'); go('Abdomen', half); go('Torso', half);
    const chestP = pos.clone(), chestQ = Q.clone();
    go('Neck', hh); go('Head', hh);
    // bras : cibles données depuis le milieu des épaules, dans les axes du buste
    const axes = chestQ.clone().multiply(G.Torso.q.clone().invert());
    const joint = {}, shQ = {};
    for (const s of ['L', 'R']) {
      const sh = R.get(B['Shoulder' + s]);
      shQ[s] = chestQ.clone().multiply(sh.q);
      B['Shoulder' + s].quaternion.copy(sh.q);
      joint[s] = sh.p.clone().applyQuaternion(chestQ).add(chestP).add(R.get(B['UpperArm' + s]).p.clone().applyQuaternion(shQ[s]));
    }
    const mid = joint.L.clone().add(joint.R).multiplyScalar(0.5);
    const mains = this.mains = {};
    for (const [s, sg, h, e] of [['L', 1, p.hl, p.el], ['R', -1, p.hr, p.er]]) {
      const to = new THREE.Vector3(sg * h[0], h[1], h[2]).applyQuaternion(axes).add(mid);
      mains[s] = to;
      this.reach(this.limb['bras' + s], shQ[s], B['UpperArm' + s], B['LowerArm' + s], joint[s], to, new THREE.Vector3(sg * e[0], e[1], e[2]).applyQuaternion(axes));
      B['Fist' + s].quaternion.copy(R.get(B['Fist' + s]).q);
    }
    // jambes : les pieds sont des os à part, posés au sol
    for (const [s, f, tip] of [['L', p.fl, p.pl], ['R', p.fr, p.pr]]) {
      const foot = B['Foot' + s], r = R.get(foot);
      foot.position.copy(r.p).add(new THREE.Vector3(f[0], f[1] + 0.12 * Math.max(0, tip), f[2]));
      foot.quaternion.copy(euler([tip, 0, 0])).multiply(r.q);
      const from = R.get(B['UpperLeg' + s]).p.clone().applyQuaternion(bodyQ).add(bodyP);
      this.reach(this.limb['jambe' + s], bodyQ, B['UpperLeg' + s], B['LowerLeg' + s], from, foot.position, new THREE.Vector3(s === 'L' ? 0.25 : -0.25, 0, 1));
    }
    // fondu depuis la position qu'on avait en commençant
    if (this.fade < 1 && this.from) {
      const k = ease(this.fade);
      for (const [o, a] of this.from) { o.quaternion.slerpQuaternions(a.q, o.quaternion.clone(), k); o.position.lerpVectors(a.p, o.position.clone(), k); }
    }
    // pommes : chacune passe d'une main à l'autre en cloche
    if (this.props) this.props.forEach((m, k) => {
      const u = b / 2 + k / 3, leg = Math.floor(u * 2) % 2, f = fr(u * 2);
      const a = leg ? mains.R : mains.L, c = leg ? mains.L : mains.R;
      m.position.lerpVectors(a, c, f); m.position.y += 0.12 + 4 * 1.15 * f * (1 - f); m.position.z += 0.05 + 0.3 * f * (1 - f);
    });
  }
  // décalage de la tête par rapport au repos (pour la couronne)
  headShift(out) {
    const B = this.b; out.set(0, 0, 0);
    if (this.cur < 0) return out;
    B.Head.updateWorldMatrix(true, false); B.Root.parent.updateWorldMatrix(false, false);
    return out.setFromMatrixPosition(B.Head.matrixWorld).applyMatrix4(_m.copy(B.Root.parent.matrixWorld).invert()).sub(G0(this));
  }
}
const G0 = d => d.g.Head.p;

// ------------------------------------------------------------------ petites musiques (flûte et tambourin, faites maison)
const GAMME = [0, 2, 3, 5, 7, 9, 10];                         // mode de ré
const freq = n => 293.66 * Math.pow(2, (GAMME[((n % 7) + 7) % 7] + 12 * Math.floor(n / 7)) / 12);
let bruit = null;
function tap(ctx, out, t, v, hz = 1800, len = 0.07) {
  if (!bruit) {
    bruit = ctx.createBuffer(1, ctx.sampleRate * 0.2, ctx.sampleRate);
    const d = bruit.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = bruit; f.type = 'bandpass'; f.frequency.value = hz; f.Q.value = 0.8;
  g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0008, t + len);
  s.connect(f); f.connect(g); g.connect(out); s.start(t); s.stop(t + len + 0.02);
}
function note(ctx, out, t, hz, len, v, type) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.value = hz;
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0008, t + len);
  o.connect(g); g.connect(out); o.start(t); o.stop(t + len + 0.03);
}
export class Air {
  constructor(ctx, i) {
    this.ctx = ctx; this.D = DANSES[i]; this.step = 0; this.t0 = ctx.currentTime + 0.05;
    this.out = ctx.createGain(); this.out.gain.value = 0; this.out.connect(ctx.destination);
  }
  // à appeler à chaque image ; vol : 0 à 1 (distance)
  update(vol) {
    const { ctx, D, out } = this, half = 30 / D.bpm;
    out.gain.setTargetAtTime(vol * 0.32, ctx.currentTime, 0.06);
    if (this.t0 + this.step * half < ctx.currentTime - 0.5) this.step = Math.ceil((ctx.currentTime - this.t0) / half);   // onglet resté en arrière-plan
    for (let t; (t = this.t0 + this.step * half) < ctx.currentTime + 0.12; this.step++) {
      const n = this.step, on = n % 2 === 0;
      if (D.claque) { tap(ctx, out, t, 0.5, 1500, 0.06); continue; }
      if (!D.air) continue;
      if (D.trois ? n % 6 === 0 : n % 4 === 0) { note(ctx, out, t, 92, 0.2, 0.5, 'sine'); tap(ctx, out, t, 0.25, 500); } else if (on) tap(ctx, out, t, 0.22, 3200, 0.05);
      const a = D.air[n % D.air.length];
      if (a == null) continue;
      if (D.cloche) { note(ctx, out, t, freq(a), 1.1, 0.3, 'sine'); note(ctx, out, t, freq(a) * 2.76, 0.5, 0.08, 'sine'); }
      else if (D.metal) { note(ctx, out, t, freq(a - 7), 0.12, 0.2, 'square'); tap(ctx, out, t, 0.12, 4200, 0.05); }
      else { note(ctx, out, t, freq(a + 7), half * 1.5, 0.26, 'triangle'); note(ctx, out, t, freq(a), half * 1.2, 0.1, 'sine'); }
    }
  }
  stop() { const o = this.out; o.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04); setTimeout(() => o.disconnect(), 400); }
}

// ------------------------------------------------------------------ vignettes de la roue : la vraie pose, photographiée
export function vignettes(renderer, makeCharacter, size = 160) {
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0xb09a80, 2.4));
  const cam = new THREE.PerspectiveCamera(29, 1, 0.1, 20);
  cam.position.set(0.9, 1.25, -4.1); cam.lookAt(0, 1.0, 0);
  const rt = new THREE.WebGLRenderTarget(size, size, { samples: 4 });
  const ch = makeCharacter(); scene.add(ch.root);
  const px = new Uint8Array(size * size * 4), out = [];
  const old = renderer.getRenderTarget(), col = renderer.getClearColor(new THREE.Color()), al = renderer.getClearAlpha();
  const lin = new Uint8ClampedArray(256).map((_, i) => 255 * (i / 255 <= 0.0031308 ? 12.92 * i / 255 : 1.055 * Math.pow(i / 255, 1 / 2.4) - 0.055));
  renderer.setClearColor(0x000000, 0);
  DANSES.forEach((D, i) => {
    ch.emote(i); ch.danseur.fade = 1; ch.danseur.pose(i, D.vue);
    renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, cam);
    renderer.readRenderTargetPixels(rt, 0, 0, size, size, px);
    const c = document.createElement('canvas'); c.width = c.height = size;
    const g = c.getContext('2d'), im = g.createImageData(size, size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const a = ((size - 1 - y) * size + x) * 4, o = (y * size + x) * 4;
      for (let k = 0; k < 3; k++) im.data[o + k] = lin[px[a + k]];
      im.data[o + 3] = px[a + 3];
    }
    g.putImageData(im, 0, 0);
    out.push(c.toDataURL());
  });
  renderer.setRenderTarget(old); renderer.setClearColor(col, al);
  ch.emote(-1); ch.dispose(); rt.dispose();
  return out;
}
