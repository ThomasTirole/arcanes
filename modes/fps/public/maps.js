// Cartes du FPS : une seule description, lue par le serveur (apparitions, AWP), par le jeu (collisions, décor)
// et par la mini-carte du prof. Une carte = des boîtes { x, y, z, w, h, d, kind } (y = bas de la boîte).
//   kind   : wall / stone / wood / pad (couleur de secours et habillage)
//   skin   : habillage précis (voir dressLevel dans medieval.js) ; 'none' = collision seule, invisible
//   bounce : vitesse donnée vers le haut quand on marche dessus (grands tambours)
// Pour ajouter une carte : une fonction de plus, une ligne dans CARTES, et son habillage dans medieval.js.
(function (root) {
  'use strict';

  function atelier() {
    const parts = [];
    const box = (x, y, z, w, h, d, kind = 'stone', extra = {}) => { parts.push({ x, y, z, w, h, d, kind, ...extra }); };
    // escalier : (x, z) = bord du palier à atteindre ; il descend en s'éloignant dans la direction (dx, dz)
    const stairs = (x, z, dx, dz, n, stepH, stepD, width, y = 0, extra = {}) => {
      for (let i = 0; i < n; i++) {
        const cx = x + dx * (i * stepD + stepD / 2), cz = z + dz * (i * stepD + stepD / 2);
        box(cx, y, cz, dx ? stepD : width, (n - i) * stepH, dz ? stepD : width, 'stone', { skin: 'marche', ...extra });
      }
    };
    return { parts, box, stairs };
  }

  // ---------------------------------------------------------------- la place du village
  function place() {
    const { parts, box, stairs } = atelier();
    const A = 30, H = 8;
    box(0, 0, -A - 0.5, A * 2 + 2, H, 1, 'wall', { bord: true });
    box(0, 0, A + 0.5, A * 2 + 2, H, 1, 'wall', { bord: true });
    box(-A - 0.5, 0, 0, 1, H, A * 2, 'wall', { bord: true });
    box(A + 0.5, 0, 0, 1, H, A * 2, 'wall', { bord: true });
    // plateforme centrale + escaliers
    box(0, 0, 0, 10, 2.4, 10);
    stairs(-5, -1.5, -1, 0, 6, 0.4, 0.9, 3);
    stairs(5, 1.5, 1, 0, 6, 0.4, 0.9, 3);
    box(0, 2.4, 0, 2, 0.12, 2, 'pad');
    // piliers et caisses
    for (const [x, z] of [[-14, -14], [14, -14], [-14, 14], [14, 14]]) box(x, 0, z, 2.2, 7, 2.2, 'wall');
    for (const [x, z, s] of [[-8, -20, 1.6], [-6.5, -20, 1.2], [9, 19, 1.6], [20, -6, 1.6], [-21, 7, 1.6], [-20, 8.6, 1.1], [22, 10, 1.2]]) box(x, 0, z, s, s, s, 'wood');
    // tours de guet des coins
    box(-22, 0, -22, 6, 3.6, 6);
    stairs(-22, -19, 0, 1, 9, 0.4, 0.8, 2.4);
    box(22, 0, 22, 6, 3.6, 6);
    stairs(22, 19, 0, -1, 9, 0.4, 0.8, 2.4);
    // murets de couverture
    box(0, 0, -16, 8, 1.3, 0.8);
    box(0, 0, 16, 8, 1.3, 0.8);
    box(-16, 0, 0, 0.8, 1.3, 8);
    box(16, 0, 0, 0.8, 1.3, 8);
    return {
      name: 'La place du village', arena: A, edge: H, parts,
      start: [0, 2.5, 10], sniper: [0, 2.4, -3], camera: [24, 14],
      // points d'apparition dégagés (pas collés aux tours des coins)
      spawns: [[26, 0, -26], [-26, 0, 26], [0, 0, -26], [0, 0, 26], [-26, 0, 0], [26, 0, 0],
        [-12, 0, -27], [12, 0, 27], [-27, 0, -10], [27, 0, 10], [-24, 0, 18], [24, 0, -18]],
      robots: [[-26, -14], [26, -26], [-26, 26], [26, 14], [0, -27], [0, 27], [-27, 0], [27, 0]],
    };
  }

  // ---------------------------------------------------------------- la citadelle
  // Quatre étages : la cour (0), le premier étage du donjon et le chemin de ronde (4 m, reliés par deux ponts),
  // les tours d'angle (7,2 m) et le beffroi (8,4 m), où attend l'AWP.
  function citadelle() {
    const { parts, box, stairs } = atelier();
    const A = 24, R = 3.4, RH = 4, IN = A - R;      // R : largeur du chemin de ronde, IN : sa face côté cour
    // la même chose sur les quatre côtés : quart de tour k autour du centre
    const turn = (k, x, z) => { for (let i = 0; i < k; i++) [x, z] = [-z, x]; return [x, z]; };
    const box4 = (x, y, z, w, h, d, kind, extra) => {
      for (let k = 0; k < 4; k++) { const [a, b] = turn(k, x, z); box(a, y, b, k % 2 ? d : w, h, k % 2 ? w : d, kind, extra); }
    };
    const stairs4 = (x, z, dx, dz, ...rest) => {
      for (let k = 0; k < 4; k++) { const [a, b] = turn(k, x, z), [c, e] = turn(k, dx, dz); stairs(a, b, c, e, ...rest); }
    };

    // enceinte et chemin de ronde
    box(0, 0, -A - 0.5, A * 2 + 2, RH + 1.1, 1, 'wall', { bord: true });
    box(0, 0, A + 0.5, A * 2 + 2, RH + 1.1, 1, 'wall', { bord: true });
    box(-A - 0.5, 0, 0, 1, RH + 1.1, A * 2, 'wall', { bord: true });
    box(A + 0.5, 0, 0, 1, RH + 1.1, A * 2, 'wall', { bord: true });
    box(0, 0, -(A - R / 2), A * 2, RH, R, 'stone', { skin: 'rempart' });
    box(0, 0, A - R / 2, A * 2, RH, R, 'stone', { skin: 'rempart' });
    box(-(A - R / 2), 0, 0, R, RH, IN * 2, 'stone', { skin: 'rempart' });
    box(A - R / 2, 0, 0, R, RH, IN * 2, 'stone', { skin: 'rempart' });
    stairs4(4, -(IN - 1), 1, 0, 10, 0.4, 0.7, 2);    // de la cour au chemin de ronde

    // tours d'angle : deux hautes et ouvertes, deux basses et couvertes
    const T = A - 3;
    for (const s of [-1, 1]) {
      box(s * T, 0, s * T, 6, 7.2, 6, 'stone', { skin: 'tour' });
      stairs(s * (T - 3), s * (A - 0.85), -s, 0, 8, 0.4, 0.6, 1.7, RH);
      stairs(s * (A - 0.85), s * (T - 3), 0, -s, 8, 0.4, 0.6, 1.7, RH);
      const x = s * T, z = -s * T;
      box(x, 0, z, 6, RH, 6, 'stone', { skin: 'tour' });
      for (const [a, b] of [[-2.7, -2.7], [2.7, -2.7], [-2.7, 2.7], [2.7, 2.7]]) box(x + a, RH, z + b, 0.5, 2.9, 0.5, 'wood', { skin: 'poteau' });
      box(x, 6.9, z, 6.4, 0.35, 6.4, 'wood', { skin: 'poteau', toit: 6.8 });
      for (const [y, w] of [[7.25, 5], [8.6, 3], [10, 1.4]]) box(x, y, z, w, 1.4, w, 'stone', { skin: 'none' });
    }

    // donjon : quatre massifs (on passe dessous en croix), premier étage, puis le beffroi
    box4(-4, 0, -4, 4, 3.4, 4, 'stone', { skin: 'mur' });
    box(0, 3.4, 0, 12, 0.6, 12, 'stone', { skin: 'dalle' });
    stairs(-4, -6, 0, -1, 10, 0.4, 0.7, 3);
    stairs(4, 6, 0, 1, 10, 0.4, 0.7, 3);
    box(0, RH, 0, 6, 4.4, 6, 'stone', { skin: 'beffroi' });
    stairs(3.8, -3, 0, 1, 11, 0.4, 0.55, 1.6, RH);
    stairs(-3.8, 3, 0, -1, 11, 0.4, 0.55, 1.6, RH);
    const TOP = RH + 4.4;
    box4(-2.7, TOP, -2.7, 0.6, 3, 0.6, 'wood', { skin: 'poteau' });
    for (const s of [-1, 1]) box(0, TOP, s * 2.85, 4.8, 0.8, 0.3, 'stone', { skin: 'mur' });
    box(0, TOP + 3, 0, 6.8, 0.35, 6.8, 'wood', { skin: 'poteau', toit: 7.2 });
    for (const [y, w] of [[3.35, 5.2], [4.8, 3.2], [6.2, 1.4]]) box(0, TOP + y, 0, w, 1.4, w, 'stone', { skin: 'none' });

    // deux ponts de bois entre le donjon et le chemin de ronde
    for (const s of [-1, 1]) {
      box(s * (6 + IN) / 2, RH - 0.3, 0, IN - 6, 0.3, 2.4, 'wood', { skin: 'pont' });
      for (const z of [-0.95, 0.95]) box(s * 13.5, 0, z, 0.35, RH - 0.3, 0.35, 'wood', { skin: 'poteau' });
    }

    // la cour : étals sur lesquels grimper, caisses, murets, grands tambours qui renvoient en l'air
    box4(-11.5, 0, -16.2, 3, 2, 3, 'wood', { skin: 'etal' });
    box4(-9.4, 0, -16.2, 1.1, 1.1, 1.1, 'wood');
    box4(8.5, 0, -14.6, 1.6, 1.6, 1.6, 'wood');
    box4(15.5, 0, -6, 0.8, 1.3, 5, 'stone', { skin: 'mur' });
    box4(12.5, 0, -12.5, 1.9, 0.5, 1.9, 'pad', { skin: 'tambour', bounce: 17 });

    return {
      name: 'La citadelle', arena: A, edge: RH + 1.1, parts, style: 'citadelle',
      start: [0, 0.5, 15], sniper: [0, TOP, 0], camera: [22.5, 15],
      spawns: [[16, 0, -16], [-16, 0, 16], [16, 0, 16], [-16, 0, -14], [0, 0, -16.5], [0, 0, 16.5], [17.5, 0, 3], [-17.5, 0, -3],
        [0, RH, -22.3], [0, RH, 22.3], [21, RH, -21], [-21, RH, 21]],
      robots: [[16, -16], [-16, 16], [16, 16], [-16, -16], [0, -16.5], [0, 16.5], [16.5, 3], [-16.5, -3]],
    };
  }

  const CARTES = { place, citadelle };
  const cache = {};
  const FpsMaps = {
    ids: Object.keys(CARTES),
    get(id) {
      const k = Object.prototype.hasOwnProperty.call(CARTES, id) ? id : 'place';
      if (!cache[k]) cache[k] = { id: k, ...CARTES[k]() };
      return cache[k];
    },
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = FpsMaps;
  else root.FpsMaps = FpsMaps;
})(typeof window !== 'undefined' ? window : globalThis);
