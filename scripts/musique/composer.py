#!/usr/bin/env python3
"""Musiques originales d'Arcanes : la partition est écrite ici, le script joue les instruments et fait le mixage.

Usage : python3 composer.py <dossier des sons> <dossier de sortie> [morceau]
Les sons d'instruments (un fichier <instrument>.js par instrument de SONS) viennent de FluidR3_GM (CC BY 3.0) :
  https://raw.githubusercontent.com/gleitz/midi-js-soundfonts/gh-pages/FluidR3_GM/<instrument>-mp3.js
Il faut numpy, scipy et ffmpeg.

Notation : « a4:1.5 b4:.5 r:1 » = la4 pendant 1,5 temps, si4 un demi-temps, silence d'un temps. « | » = barre de
mesure (vérifiée). Accords : liste de noms, un par mesure.
"""
import base64, json, re, subprocess, sys
import numpy as np
from scipy.signal import butter, fftconvolve, sosfilt

SR = 44100
rng = np.random.default_rng(1477)
SONS, SORTIE = sys.argv[1], sys.argv[2]
NOTES = {'c': 0, 'd': 2, 'e': 4, 'f': 5, 'g': 7, 'a': 9, 'b': 11}


def midi(n):
    m = re.fullmatch(r'([a-g])([#b]?)(\d)', n)
    return 12 * (int(m[3]) + 1) + NOTES[m[1]] + {'': 0, '#': 1, 'b': -1}[m[2]]


# ------------------------------------------------------------------ instruments
class Instrument:
    def __init__(self, nom):
        txt = open(f'{SONS}/{nom}.js').read()
        self.b64 = dict(re.findall(r'"([A-G]b?\d)":\s*"data:audio/mp3;base64,([^"]+)"', txt))
        self.cache = {}

    def note(self, m):
        if m not in self.cache:
            nom = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'][m % 12] + str(m // 12 - 1)
            raw = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', '-', '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'],
                                 input=base64.b64decode(self.b64[nom]), capture_output=True, check=True).stdout
            a = np.frombuffer(raw, np.float32).astype(np.float64)
            pic = np.abs(a).max() or 1
            debut = np.argmax(np.abs(a) > pic * 0.02)          # silence ajouté par le mp3
            a = a[max(0, debut - 60):]
            corps = a[:int(SR * 1.2)]
            self.cache[m] = a / (np.sqrt(np.mean(corps ** 2)) * 6 + pic * 0.25)
        return self.cache[m]


INSTR = {}
def instrument(nom):
    return INSTR.setdefault(nom, Instrument(nom))


def tambourin(force=1.0, long=False):
    """petites cymbalettes : bruit aigu et quelques partiels métalliques"""
    n = int(SR * (0.35 if long else 0.13))
    t = np.arange(n) / SR
    b = sosfilt(butter(3, 6000, 'high', fs=SR, output='sos'), rng.standard_normal(n))
    m = sum(np.sin(2 * np.pi * f * t + rng.random() * 6) for f in (6350, 7420, 8810, 10240))
    return force * (0.16 * b + 0.05 * m) * np.exp(-t * (12 if long else 38)) * np.minimum(1, t / 0.002)


def tambour(force=1.0, hz=78, dur=0.5):
    """tambour sur cadre : peau grave dont la note descend, plus le coup de la mailloche"""
    n = int(SR * dur); t = np.arange(n) / SR
    ph = 2 * np.pi * np.cumsum(hz * (1 + 0.7 * np.exp(-t * 32))) / SR
    peau = np.sin(ph) * np.exp(-t * 8) + 0.4 * np.sin(ph * 1.59) * np.exp(-t * 14)
    coup = sosfilt(butter(2, [150, 1800], 'band', fs=SR, output='sos'), rng.standard_normal(n)) * np.exp(-t * 60)
    return force * (0.75 * peau + 0.7 * coup)


# ------------------------------------------------------------------ table de mixage
class Morceau:
    # voix / fond : réglages de niveau par instrument (mélodie / accompagnement) ; perc : percussions
    def __init__(self, bpm, mesure, mesures, queue=3.0, voix=None, fond=None, perc=1.0):
        self.voix, self.fond, self.perc = voix or {}, fond or {}, perc
        self.bpm, self.mesure, self.t = bpm, mesure, 60 / bpm
        self.n = int((mesures * mesure * self.t + queue) * SR)
        self.sec = np.zeros((2, self.n)); self.rev = np.zeros((2, self.n))

    def pose(self, son, temps, gain, pan=0.0, rev=0.25, flou=0.006, note=False):
        if not note: gain *= self.perc
        i = int((temps * self.t + abs(rng.normal(0, flou))) * SR)
        son = son[:max(0, self.n - i)]
        g = np.array([[np.cos((pan + 1) * np.pi / 4)], [np.sin((pan + 1) * np.pi / 4)]]) * gain
        self.sec[:, i:i + len(son)] += g * son
        self.rev[:, i:i + len(son)] += g * son * rev

    def joue(self, instr, m, temps, duree, gain, pan=0.0, rev=0.25, relache=0.12, attaque=0.0, flou=0.006, chant=False):
        a = instrument(instr).note(m)
        gain *= (self.voix if chant else self.fond).get(instr, 1)
        L = min(len(a), int((duree * self.t + relache) * SR))
        a = a[:L].copy()
        r = min(L, int(relache * SR)); a[L - r:] *= np.cos(np.linspace(0, np.pi / 2, r)) ** 2
        if attaque:
            k = min(L, int(attaque * SR)); a[:k] *= np.linspace(0, 1, k)
        self.pose(a, temps, gain * (1 + rng.normal(0, 0.05)), pan, rev, flou, True)

    def chant(self, instr, texte, debut, gain, octave=0, lie=0.96, **k):
        """joue une ligne écrite en notes ; renvoie sa longueur en temps"""
        p = 0
        for i, mes in enumerate(texte.split('|')):
            d0 = p
            for mot in mes.split():
                n, d = mot.split(':'); d = float(d)
                if n != 'r':
                    accent = 1.12 if abs(p - d0) < 1e-6 else 1.0
                    self.joue(instr, midi(n) + 12 * octave, debut + p, d * lie, gain * accent, chant=True, **k)
                p += d
            assert abs(p - d0 - self.mesure) < 1e-6, f'mesure {i + 1} : {p - d0} temps au lieu de {self.mesure} ({mes})'
        return p

    def rendu(self, nom, taille=1.9, humide=0.55, lufs=-16):
        n = int(SR * taille); t = np.arange(n) / SR
        out = self.sec.copy()
        for c in (0, 1):                                       # salle de pierre : bruit qui s'éteint, aigus d'abord
            ir = rng.standard_normal(n) * np.exp(-t * 6.9 / taille)
            sourd = sosfilt(butter(1, 2200, fs=SR, output='sos'), ir)
            ir = ir * np.exp(-t * 7) * 0.5 + sourd
            ir[:int(0.012 * SR)] = 0
            out[c] += humide * fftconvolve(self.rev[c], ir / np.sqrt(np.sum(ir ** 2)))[:self.n]
        out = sosfilt(butter(2, 35, 'high', fs=SR, output='sos'), out, axis=1)
        out /= np.percentile(np.abs(out), 99.9) * 1.15
        out = np.tanh(out)
        f = int(1.2 * SR); out[:, -f:] *= np.linspace(1, 0, f)
        out = np.concatenate([np.zeros((2, int(0.05 * SR))), out], axis=1)
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-',
                        '-af', f'loudnorm=I={lufs}:TP=-1.5:LRA=11', '-ar', str(SR), '-b:a', '128k', f'{SORTIE}/{nom}.mp3'],
                       input=out.T.astype(np.float32).tobytes(), check=True)
        print(f'{nom} : {self.n / SR:.0f} s')


ACC = {   # basse, puis notes de l'accord (position serrée autour du do4)
    'Dm': ('d2', 'a3 d4 f4'), 'D': ('d2', 'a3 d4 f#4'), 'G': ('g2', 'g3 b3 d4'), 'Gm': ('g2', 'g3 bb3 d4'), 'C': ('c3', 'g3 c4 e4'),
    'Am': ('a2', 'a3 c4 e4'), 'A': ('a2', 'a3 c#4 e4'), 'F': ('f2', 'a3 c4 f4'), 'Bb': ('bb2', 'bb3 d4 f4'), 'Bm': ('b2', 'b3 d4 f#4'), 'Em': ('e2', 'g3 b3 e4'),
}
basse = lambda a: midi(ACC[a][0])
corde = lambda a: [midi(x) for x in ACC[a][1].split()]


# ------------------------------------------------------------------ 1. L'aube sur le village (attente)
def aube():
    A = ('a4:1.5 b4:.5 c5:1 | b4:2 g4:1 | a4:1 f4:1 d4:1 | e4:3 | f4:1 g4:1 a4:1 | g4:1.5 e4:.5 c4:1 | g4:1 b4:1 d5:1 | a4:3',
         'Dm G Dm Am F C G Dm')
    A2 = ('a4:1.5 b4:.5 c5:1 | b4:2 g4:1 | a4:1 f4:1 d4:1 | e4:3 | f4:1 g4:1 a4:1 | c5:1.5 b4:.5 g4:1 | b4:1 g4:1 e4:1 | d4:3',
          'Dm G Dm Am F C G Dm')
    B = ('c5:1.5 d5:.5 c5:1 | g4:2 c5:1 | d5:1 f5:1 e5:1 | c5:3 | a4:1 c5:1 f5:1 | d5:1.5 b4:.5 g4:1 | a4:1 c5:1 b4:1 | a4:3',
         'F C Dm Am F G Am Am')
    m = Morceau(84, 3, 64, 4, {'recorder': 1.3, 'fiddle': 2.1, 'cello': 1.5}, {'acoustic_guitar_nylon': 0.75})
    def luth(acc, b0, fort=1.0, harpe=False):
        for i, a in enumerate(acc):
            t, c, b = b0 + i * 3, corde(a), basse(a)
            m.joue('acoustic_guitar_nylon', b, t, 3, 0.5 * fort, -0.25, 0.3, 0.4)
            motif = [c[0], c[1], c[2], c[1], c[2]] if i % 2 else [c[0], c[2], c[1], c[2], c[1]]
            for k, n in enumerate(motif):
                m.joue('acoustic_guitar_nylon', n, t + 0.5 + k * 0.5, 1.6, (0.34 if k % 2 else 0.4) * fort, -0.2, 0.3, 0.4)
            if harpe:
                for k, n in enumerate([c[0] + 12, c[1] + 12, c[2] + 12]):
                    m.joue('orchestral_harp', n, t + k * 0.12, 2.8, 0.2, 0.4, 0.5, 0.6)
    def nappe(acc, b0, g):
        for i, a in enumerate(acc):
            for n in [basse(a) + 12] + corde(a):
                m.joue('string_ensemble_1', n, b0 + i * 3, 3, g, 0.15, 0.6, 0.7, 0.35)
    t = 0
    luth('Dm Am Dm Am'.split(), t, 0.85); t += 12
    for bloc, voix, h, cordes in [(A, 'fl', 0, 0), (A2, 'fl', 1, 0.05), (B, 'fl', 0, 0.07), (A2, 'fl+vc', 1, 0.08), (A, 'luth', 1, 0), (B, 'vl', 0, 0.09), (A2, 'tous', 1, 0.09)]:
        acc = bloc[1].split()
        luth(acc, t, 0.7 if voix == 'tous' else 0.85, bool(h))
        if cordes: nappe(acc, t, cordes)
        if 'fl' in voix or voix == 'tous': m.chant('recorder', bloc[0], t, 0.42, 1, pan=0.12, rev=0.6, relache=0.16, attaque=0.03)
        if 'vc' in voix or voix == 'tous': m.chant('cello', bloc[0], t, 0.2, -1, pan=-0.35, rev=0.5, relache=0.25, attaque=0.06)
        if voix == 'vl': m.chant('fiddle', bloc[0], t, 0.26, 0, pan=0.2, rev=0.6, relache=0.2, attaque=0.05)
        if voix == 'luth': m.chant('acoustic_guitar_nylon', bloc[0], t, 0.75, 0, pan=0.1, rev=0.35, relache=0.5)
        t += 24
    luth('Dm Am Dm Dm'.split(), t, 0.7, True)
    m.rendu('aube-sur-le-village', 2.4, 0.6, -18)


# ------------------------------------------------------------------ 2. La charge du pont (partie)
def charge():
    A = ('d5:1.5 e5:.5 f5:1 d5:1 | a5:2 g5:1 f5:1 | f5:1.5 d5:.5 bb4:1 d5:1 | e5:2 c5:2 | d5:1.5 e5:.5 f5:1 g5:1 | a5:2 c6:1 a5:1 | g5:1 e5:1 c5:1 e5:1 | d5:4',
         'Dm Dm Bb C Dm F C Dm')
    B = ('c5:3 a4:1 | g4:2 c5:2 | bb4:2 d5:2 | a4:4 | bb4:1 d5:1 f5:2 | a5:2 f5:2 | e5:2 g5:2 | e5:2 c#5:2',
         'F C Gm Dm Bb F C A')
    m = Morceau(138, 4, 72, 3, {'fiddle': 2.2, 'french_horn': 1.6, 'trumpet': 2.1, 'recorder': 1.8}, {'dulcimer': 0.7, 'taiko_drum': 0.8}, 0.75)
    def percu(b0, mesures, f=1.0, roule=True):
        for i in range(mesures):
            t = b0 + i * 4
            for p, g, hz in [(0, 1, 62), (1.5, .55, 84), (2, .8, 70), (3, .5, 84), (3.5, .6, 84)]:
                m.pose(tambour(g * f * 0.62, hz), t + p, 1, -0.1, 0.35)
            m.joue('taiko_drum', midi('d2'), t, 2, 0.55 * f, 0.1, 0.4)
            for k in range(8): m.pose(tambourin((0.75 if k % 4 == 2 else 0.32) * f), t + k / 2, 1, 0.45, 0.2)
            if roule and i % 4 == 3:
                for k in range(8): m.pose(tambour((0.25 + k * 0.06) * f, 96, 0.25), t + 2 + k / 4, 1, 0.25, 0.3)
    def ostinato(acc, b0, f=1.0):
        for i, a in enumerate(acc):
            c = corde(a); r = c[0] if a not in ('Dm', 'D') else c[1]
            motif = [c[0], c[1], c[2], c[1], c[0] + 12, c[2], c[1], c[2]]
            for k, n in enumerate(motif): m.joue('dulcimer', n, b0 + i * 4 + k / 2, 0.8, (0.34 if k % 4 else 0.46) * f, 0.35 if k % 2 else -0.35, 0.25, 0.2)
            for p in (0, 1.5, 2, 3, 3.5): m.joue('cello', basse(a), b0 + i * 4 + p, 0.42, 0.4 * f, -0.2, 0.25, 0.08)
    def cuivres(acc, b0, g=0.1):
        for i, a in enumerate(acc):
            for n in corde(a): m.joue('french_horn', n, b0 + i * 4, 3.8, g, -0.3, 0.5, 0.25, 0.05)
    t = 0
    percu(t, 4, 0.8); t += 16
    percu(t, 4, 0.8, False); ostinato('Dm Dm Bb C'.split(), t); t += 16
    for bloc, voix in [(A, 'vl'), (A, 'vl fl'), (B, 'cor'), (A, 'tous'), (None, ''), (B, 'cor ch'), (A, 'tp'), (A, 'tous')]:
        if bloc is None:
            percu(t, 4, 1.05); m.joue('tubular_bells', midi('d4'), t, 8, 0.5, 0, 0.6, 1.5); m.joue('tubular_bells', midi('a3'), t + 8, 8, 0.45, 0, 0.6, 1.5)
            t += 16; continue
        acc = bloc[1].split(); percu(t, 8, 0.85 if bloc is B else 1); ostinato(acc, t, 0.8)
        v = voix.split(); T = 'tous' in v
        if 'vl' in v or T: m.chant('fiddle', bloc[0], t, 0.36, 0, pan=0.15, rev=0.35, relache=0.08, attaque=0.02)
        if 'fl' in v or T: m.chant('recorder', bloc[0], t, 0.24, 1, pan=0.4, rev=0.4, relache=0.08)
        if 'cor' in v or T: m.chant('french_horn', bloc[0], t, 0.4 if 'cor' in v else 0.24, 0 if 'cor' in v else -1, pan=-0.2, rev=0.5, relache=0.15, attaque=0.02)
        if 'tp' in v or T: m.chant('trumpet', bloc[0], t, 0.3 if 'tp' in v else 0.14, 0, pan=-0.05, rev=0.45, relache=0.1)
        if 'ch' in v or T:
            for i, a in enumerate(acc):
                for n in corde(a): m.joue('choir_aahs', n, t + i * 4, 4, 0.1, 0.1, 0.7, 0.4, 0.15)
        if v != ['vl']: cuivres(acc, t, 0.07)
        t += 32
    percu(t, 3, 1, False); ostinato('Dm Bb C'.split(), t)
    for n in ('d2', 'd3', 'a3', 'd4', 'f4', 'd5'): m.joue('french_horn' if n[1] in '34' else 'cello', midi(n), t + 12, 4, 0.3, 0, 0.6, 0.6)
    m.joue('taiko_drum', midi('d2'), t + 12, 4, 0.9, 0, 0.6); m.pose(tambour(0.9, 58, 1.0), t + 12, 1, 0, 0.6)
    m.rendu('charge-du-pont', 1.6, 0.45, -16)


# ------------------------------------------------------------------ 3. La foire aux tambours (partie)
def foire():
    # gigue à 6/8 : l'unité est la croche, six par mesure
    A = ('d5:1 g5:1 g5:1 b5:1 a5:1 g5:1 | a5:2 f5:1 c5:2 f5:1 | g5:1 b5:1 a5:1 g5:1 f5:1 e5:1 | d5:3 d5:2 c5:1 | b4:1 d5:1 d5:1 g5:1 d5:1 d5:1 | e5:1 g5:1 g5:1 c6:1 g5:1 e5:1 | f5:1 e5:1 f5:1 a5:1 g5:1 f5:1 | g5:3 g5:3',
         'G F G Dm G C F G')
    B = ('e5:2 g5:1 c6:2 g5:1 | d5:2 g5:1 b5:2 g5:1 | c5:1 f5:1 a5:1 a5:1 g5:1 f5:1 | g5:1 d5:1 b4:1 d5:3 | e5:2 g5:1 c6:2 b5:1 | a5:1 b5:1 g5:1 d5:3 | f5:1 a5:1 f5:1 e5:1 f5:1 a5:1 | g5:2 d5:1 g5:3',
         'C G F G C G F G')
    m = Morceau(116 * 3, 6, 94, 2.5, {'recorder': 1.8, 'fiddle': 2.0, 'bagpipe': 2.4, 'dulcimer': 0.95}, {'acoustic_guitar_nylon': 0.55}, 0.75)
    def rythme(b0, mesures, f=1.0):
        for i in range(mesures):
            t = b0 + i * 6
            for p, g, hz in [(0, 1, 74), (2, .4, 104), (3, .75, 84), (5, .45, 104)]: m.pose(tambour(g * f * 0.5, hz, 0.35), t + p, 1, -0.15, 0.3)
            for p in range(6): m.pose(tambourin((0.8 if p == 3 else 0.5 if p == 0 else 0.26) * f, p == 3 and i % 4 == 3), t + p, 1, 0.4, 0.2)
    def pompe(acc, b0, f=1.0):
        for i, a in enumerate(acc):
            t, c, b = b0 + i * 6, corde(a), basse(a)
            m.joue('acoustic_guitar_nylon', b, t, 3, 0.6 * f, -0.3, 0.2, 0.15)
            m.joue('acoustic_guitar_nylon', b + 7, t + 3, 2.5, 0.45 * f, -0.3, 0.2, 0.15)
            for p in (2, 5):
                for k, n in enumerate(c): m.joue('acoustic_guitar_nylon', n, t + p + k * 0.05, 1, 0.3 * f, -0.2, 0.2, 0.08)
    def bourdon(b0, mesures, g=0.09):
        for i in range(0, mesures, 2):
            for n in ('g2', 'g3', 'd4'): m.joue('bagpipe', midi(n), b0 + i * 6, 12, g, 0.1, 0.3, 0.12, 0.05)
    t = 0
    rythme(0, 4, 0.9); bourdon(12, 2); t = 24
    for bloc, voix in [(A, 'fl'), (A, 'fl lu'), (B, 'fl'), (B, 'fl lu'), (A, 'vl'), (A, 'vl fl'), (B, 'vl'), (B, 'vl fl'), (A, 'co'), (B, 'co vl'), (A, 'co vl fl lu')]:
        acc, v = bloc[1].split(), voix.split()
        rythme(t, 8, 0.8 if v == ['fl'] else 1); pompe(acc, t)
        if 'fl' in v: m.chant('recorder', bloc[0], t, 0.4 if v[0] == 'fl' else 0.22, 1, lie=0.8, pan=0.2, rev=0.35, relache=0.06)
        if 'lu' in v: m.chant('dulcimer', bloc[0], t, 0.34, 0, pan=-0.35, rev=0.25, relache=0.2)
        if 'vl' in v: m.chant('fiddle', bloc[0], t, 0.34, 0, lie=0.86, pan=0.05, rev=0.3, relache=0.06)
        if 'co' in v: m.chant('bagpipe', bloc[0], t, 0.2, 0, lie=0.98, pan=0.1, rev=0.35, relache=0.03); bourdon(t, 8, 0.05)
        t += 48
    rythme(t, 1)
    for n in ('g2', 'd3', 'g3', 'b3', 'd4', 'g4'): m.joue('acoustic_guitar_nylon', midi(n), t + 6, 6, 0.5, 0, 0.4, 0.8)
    m.joue('recorder', midi('g6'), t + 6, 3, 0.35, 0.2, 0.4); m.joue('fiddle', midi('g5'), t + 6, 3, 0.35, 0, 0.4)
    m.pose(tambour(0.8, 68, 0.8), t + 6, 1, 0, 0.5); m.pose(tambourin(1, True), t + 6, 1, 0.4, 0.4)
    m.rendu('foire-aux-tambours', 1.3, 0.4, -16)


# ------------------------------------------------------------------ 4. Le triomphe (podium)
def triomphe():
    A = ('a4:.75 a4:.25 d5:1 d5:.75 a4:.25 d5:1 | f#5:2 d5:1 a4:1 | b4:.75 b4:.25 d5:1 g5:1 d5:1 | e5:3 a4:1 | f#5:1.5 g5:.5 a5:1 f#5:1 | d5:1.5 e5:.5 f#5:1 d5:1 | g5:1 f#5:1 e5:1 c#5:1 | d5:4',
         'D D G A D Bm A D')
    m = Morceau(104, 4, 18, 4, {'trumpet': 1.25}, {'cello': 0.65}, 0.75)
    t = 0
    for tour in (0, 1):
        acc = A[1].split()
        m.chant('trumpet', A[0], t, 0.42, 0, pan=0.15, rev=0.5, relache=0.12, lie=0.9)
        for i, a in enumerate(acc):
            b = t + i * 4
            for n in corde(a): m.joue('french_horn', n, b, 3.8, 0.13, -0.3, 0.55, 0.25, 0.02)
            m.joue('cello', basse(a), b, 3.9, 0.35, -0.1, 0.4, 0.2)
            for p, g in [(0, 1), (2, .7), (3, .5), (3.5, .5)]: m.pose(tambour(g * 0.6, 60), b + p, 1, 0, 0.5)
            m.pose(tambourin(0.6, True), b + 2, 1, 0.4, 0.4)
            if tour:
                for n in corde(a): m.joue('string_ensemble_1', n + 12, b, 4, 0.1, 0.2, 0.6, 0.4, 0.05); m.joue('choir_aahs', n, b, 4, 0.12, 0, 0.7, 0.4, 0.08)
                m.joue('tubular_bells', basse(a) + 24, b, 4, 0.3, 0.3, 0.6, 1)
        if tour: m.chant('trumpet', A[0], t, 0.2, -1, pan=-0.2, rev=0.5, relache=0.12, lie=0.9)
        t += 32
    for k in range(16): m.pose(tambour(0.15 + k * 0.03, 84, 0.25), t - 2 + k / 8, 1, 0.1, 0.4)
    for n in ('d2', 'd3', 'a3', 'd4', 'f#4', 'a4', 'd5'): m.joue('trumpet' if n in ('a4', 'd5', 'f#4') else 'french_horn' if n in ('a3', 'd4') else 'cello', midi(n), t, 7, 0.28, 0, 0.6, 1.2)
    m.joue('taiko_drum', midi('d2'), t, 4, 1, 0, 0.7); m.joue('tubular_bells', midi('d5'), t, 8, 0.4, 0.2, 0.7, 2)
    m.rendu('triomphe', 2.2, 0.5, -16)


MORCEAUX = {'aube': aube, 'charge': charge, 'foire': foire, 'triomphe': triomphe}
for nom in ([sys.argv[3]] if len(sys.argv) > 3 else MORCEAUX):
    MORCEAUX[nom]()
