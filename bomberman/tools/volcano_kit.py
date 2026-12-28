"""Bomblast · volcano kit (world 4).

Sculpts the props of the dragon's forge with the forest's workshop (forest_kit.py: signed-distance fields → Blender
decimates, unwraps and bakes) and the melting clay of clay.py. Here every colour carries its finish as well (glow,
roughness, metal), baked into a third texture: lava shines, obsidian and gold gleam. No external assets.

  python3 volcano_kit.py preview out.png name [name...]   quick Cycles render of the high-poly sculpts
  python3 volcano_kit.py bake name [name...]              low-poly + textures into $VOLCANO_CACHE (one process each)
  python3 volcano_kit.py pack                             atlas + geometry into ../models/ (what the game loads)
  python3 volcano_kit.py names

Game space: x right, y up, z toward the camera; one unit per tile, floor at y = 0.
"""
import math, os, sys
import numpy as np
import forest_kit as fk
from forest_kit import (F, asset, ball, box, cells, chip, cone, cracks, crag, ellip, fbm, frame, hexc, mix, noise, occlude, poly2, ramp, rough,
                        scoops, seg2, smax, smin, sstep, torus, vesica)
from clay import Clay, along, curve, path, rnd

HERE = os.path.dirname(os.path.abspath(__file__))
fk.ASSETS.clear(); ASSETS = fk.ASSETS
fk.CACHE = CACHE = os.environ.get('VOLCANO_CACHE', os.path.join(HERE, '.cache', 'volcano'))
OUT = fk.OUT
DUSK = (0.44, 0.31, 0.38)          # what a shadowed crease tends to under a smoky sky


# ---------------------------------------------------------------- materials: colour + finish (glow, roughness, metal)
def mat(c, rough=0.86, metal=0.0, glow=0.0):
    o = np.empty((len(c), 6), F); o[:, :3] = c; o[:, 3] = glow; o[:, 4] = rough; o[:, 5] = metal
    return o


def pick(c, where, other):
    return np.where(where[..., None], other, c)


def lava(t):
    """Molten rock, from the dull red of its skin to the pale yellow of its heart."""
    return ramp(t, (0, '#4a0d06'), (0.25, '#b5230a'), (0.55, '#ff5e10'), (0.82, '#ffa628'), (1, '#ffe07a'))


def molten(t):
    t = np.clip(t, 0, 1); return mat(lava(t), 0.7, 0.0, 0.25 + 0.75 * t)


def tuff(p, seed, tone=0.0):
    """Pale stone pressed out of old ash, with darker and lighter fragments set in it."""
    x, y, z = p['x'], p['y'], p['z']
    t = 0.54 + tone + 0.26 * fbm(x, y, z, 2.5, seed + 20) + 0.07 * noise(x, y, z, 21, seed + 21)
    c = ramp(t, (0, '#8a7468'), (0.42, '#b3a093'), (0.76, '#d3c5b7'), (1, '#e9dfd1'))
    a, _ = cells(x, y, z, 0.060, seed + 26); k = noise(x, y, z, 8.5, seed + 27); spot = 1 - sstep(0.20, 0.33, a)
    c = mix(c, '#7e6259', 0.62 * spot * (k > 0.12)); c = mix(c, '#f6ecdf', 0.55 * spot * (k < -0.12))
    c = mix(c, '#c08a62', 0.30 * sstep(0.15, 0.85, noise(x, y, z, 1.8, seed + 23)))
    c = mix(c, '#fbf2e4', 0.78 * p['edge'] ** 1.2); c = mix(c, '#5a453e', 0.60 * p['cav'])
    return mat(occlude(c, p['ao'], DUSK), 0.88)


def basalt(p, seed, tone=0.0, rust=0.42, ends=False):
    """Lava gone cold: near black, pocked, rusty in patches, grey where it is worn."""
    x, y, z = p['x'], p['y'], p['z']
    t = 0.42 + tone + 0.26 * fbm(x, y, z, 2.9, seed + 20) + 0.08 * noise(x, y, z, 19, seed + 21)
    c = ramp(t, (0, '#231d25'), (0.42, '#433a42'), (0.78, '#6a5e64'), (1, '#94867f'))
    c = mix(c, '#8a4731', rust * sstep(0.1, 0.8, noise(x, y, z, 1.9, seed + 22)) * (1 - sstep(0.34, 0.41, np.abs(x)) if ends else 1))
    b, _ = cells(x, y, z, 0.052, seed + 26); c = mix(c, '#17121a', 0.55 * (1 - sstep(0.16, 0.30, b)) * (noise(x, y, z, 3.1, seed + 28) > -0.1))
    c = mix(c, '#b7a69b', 0.74 * p['edge'] ** 1.25); c = mix(c, '#110d13', 0.60 * p['cav'])
    return mat(occlude(c, p['ao'], DUSK), 0.80)


def obsidian(p, seed=0, tone=0.0):
    """Volcanic glass: black with a violet depth, bright on its broken edges."""
    x, y, z = p['x'], p['y'], p['z']
    t = 0.30 + tone + 0.22 * noise(x, y, z, 4.2, seed) + 0.22 * p['ny'] + 0.10 * np.sin(18 * (y + 0.4 * noise(x, y, z, 2.6, seed + 1)))
    c = ramp(t, (0, '#0d0a14'), (0.45, '#251d35'), (0.8, '#4b3c66'), (1, '#7f6ba2')); c = mix(c, '#cdbbe8', 0.72 * p['edge'] ** 1.3)
    return mat(occlude(c, p['ao'], (0.4, 0.34, 0.5)), 0.16)


def metal(p, dark, mid, light, seed=0, rough_=0.38, worn=0.7):
    x, y, z = p['x'], p['y'], p['z']; t = 0.46 + 0.22 * noise(x, y, z, 6, seed) + 0.10 * noise(x, y, z, 24, seed + 1) + 0.18 * p['ny']
    c = mix(mix(ramp(t, (0, dark), (0.5, mid), (1, light)), light, worn * p['edge']), dark, 0.65 * p['cav'])
    return mat(occlude(c, p['ao'], DUSK), rough_ + 0.12 * noise(x, y, z, 9, seed + 2), 1.0)


def bronze(p, seed=0): return metal(p, '#5a2f14', '#b9752f', '#ffd08a', seed)
def gold(p, seed=0): return metal(p, '#8f4d08', '#ffae22', '#fff0a0', seed, 0.30)
def iron(p, seed=0): return metal(p, '#2b2f3a', '#626b7a', '#c4cedb', seed, 0.42)


def bone(p, seed=0):
    x, y, z = p['x'], p['y'], p['z']; t = 0.62 + 0.22 * noise(x, y, z, 3.4, seed) + 0.10 * noise(x, y, z, 15, seed + 1) + 0.12 * p['ny'] - 0.32 * p['cav']
    c = ramp(t, (0, '#7d5a3e'), (0.4, '#cfae84'), (0.75, '#f0dfbc'), (1, '#fffaeb')); c = mix(c, '#fffdf4', 0.6 * p['edge'])
    return mat(occlude(mix(c, '#4a3026', 0.5 * cracks(x, y, z, seed + 7, 2.2, 0.05)), p['ao'], (0.50, 0.32, 0.28)), 0.62)


def six(x, z):
    """Hexagon distance (apothem): flat sides toward ±x."""
    a, b = np.abs(x), np.abs(z); return np.maximum(a, a * 0.5 + b * 0.8660)


def pipes(x, y, z, pitch, high, seed, z0=0.0, jit=0.10, wrap=0, r=0.012, tilt=0.22):
    """Basalt columns side by side. high(i, j): the top of each. Returns the distance and a number 0..1 per column."""
    s = pitch * 0.8660; d = np.full(np.shape(x), 9.0, F); tone = np.zeros(np.shape(x), F); j0 = np.round((z - z0) / s)
    for dj in (-1, 0, 1):
        j = j0 + dj; off = 0.5 * np.mod(j, 2); i0 = np.round(x / pitch - off)
        for di in (-1, 0, 1):
            i = i0 + di; I = np.mod(i, wrap) if wrap else i; k = np.where((I == wrap // 2) & (np.mod(j, 2) == 0), 0, seed) if wrap else seed; a, b = rnd(I, j, k), rnd(I, j, k + 1); h = high(I if wrap else i, j)
            u, v = x - (i + off) * pitch - (a - 0.5) * jit * pitch, z - z0 - j * s - (b - 0.5) * jit * pitch
            side = six(u, v) - pitch * (0.485 - 0.030 * b) + 0.006 * np.abs(np.sin((y + a) * (11 + 5 * b)))          # joints across it
            q = smax(side, (y - h - tilt * (u * (a - 0.5) + v * (b - 0.5))) * 0.98, r); k = q < d; d = np.where(k, q, d); tone = np.where(k, a, tone)
    return d.astype(F), tone.astype(F)


def figure(build, tone=0.08, edge=0.5, thin=None):
    """A prop modelled in clay (clay.py): build(q) melts its coloured pieces together, finish included."""
    def sdf(x, y, z): return build(Clay(dict(x=x, y=y, z=z))).d
    if thin: sdf.thin = thin

    def color(p):
        o = build(Clay(p)).c; g = o[:, 3:4]; x, y, z = p['x'], p['y'], p['z']; c = o[:, :3]
        q = c * (1 + tone * noise(x, y, z, 4.5, 31) + tone * 0.6 * noise(x, y, z, 17, 33))[:, None]
        q = mix(q, np.clip(q * 1.35 + 0.07, 0, 1), edge * p['edge'] ** 1.2) * (1 - 0.42 * p['cav'])[:, None]; q = occlude(q, p['ao'], DUSK)
        o = o.copy(); o[:, :3] = q * (1 - g) + c * g; return o
    return sdf, color


# ---------------------------------------------------------------- the breakable blocks: crust that is still molten inside
BLOCK = ((-0.50, -0.06, -0.50), (0.50, 0.72, 0.50))


def make_crust(seed, extra):
    """A block of lava that has set on the outside: plates of brown crust, fire in the gaps. extra: what shows in it."""
    rng = np.random.default_rng(seed); c, b = (0, 0.265, 0), (0.455, 0.318, 0.455); sc = scoops(rng, c, b, 12, (0.02, 0.055), (0.08, 0.20))

    def gap(x, y, z):
        n = 0.030; q = (x + n * noise(x, y, z, 4.2, seed + 1), y + n * noise(x, y, z, 4.2, seed + 2), z + n * noise(x, y, z, 4.2, seed + 3))
        a, e = cells(*q, 0.300, seed + 4); return e - a                                             # 0 in a gap, up to 1 in the middle of a plate

    def plain(x, y, z): return chip(box(x, y, z, c, b, 0.075), x, y, z, sc, 0.016)

    def crust(x, y, z):
        d = np.array(plain(x, y, z)); m = np.abs(d) < 0.10
        if m.any():
            X, Y, Z = x[m], y[m], z[m]; g = gap(X, Y, Z)
            pit, _ = cells(X, Y, Z, 0.058, seed + 9)
            d[m] += 0.046 * (1 - sstep(0.01, 0.17, g)) - 0.010 * sstep(0.2, 0.7, g) + 0.014 * noise(X, Y, Z, 3.0, seed + 6) + 0.007 * noise(X, Y, Z, 11, seed + 7) + 0.0035 * noise(X, Y, Z, 27, seed + 5) + 0.005 * np.sin(46 * (Y + 0.35 * noise(X, Y, Z, 2.4, seed + 8))) + 0.010 * (1 - sstep(0.12, 0.30, pit)) * (noise(X, Y, Z, 3.3, seed + 13) > 0.0)
        return d
    cut, put = extra(seed)

    def sdf(x, y, z):
        d = crust(x, y, z)
        if cut: d = smax(d, -cut(x, y, z), 0.012)
        return np.minimum(d, put(x, y, z)[0])

    def color(p):
        x, y, z = p['x'], p['y'], p['z']; g = gap(x, y, z)
        t = 0.44 + 0.30 * fbm(x, y, z, 2.8, seed + 10) + 0.10 * noise(x, y, z, 17, seed + 11) + 0.14 * p['ny']
        q = ramp(t, (0, '#3a201a'), (0.38, '#653b2e'), (0.72, '#8e5a45'), (1, '#b98569')); q = mix(q, '#dca988', 0.80 * p['edge'] ** 1.2); q = mix(q, '#2a120c', 0.40 * p['cav'])
        q = occlude(q, p['ao'], (0.50, 0.26, 0.24)); near = (1 - sstep(0.05, 0.19, g)); q = mix(q, '#c23c14', 0.34 * near)
        heat = (1 - sstep(0.022, 0.100, g)); hot = np.clip(0.62 + 0.50 * noise(x, y, z, 2.3, seed + 12), 0.18, 1); o = mat(q, 0.84, 0, 0.05 * near)
        o = o * (1 - heat[:, None]) + molten(heat * hot + 0.05) * heat[:, None]
        if cut: o = put.rim(p, cut(x, y, z), o)
        d, k = put(x, y, z, p); return pick(o, d < crust(x, y, z) - (0 if cut is None else -9 * (cut(x, y, z) < 0.012)) + 0.002, k)
    return sdf, color


def geode(seed):
    """A hollow lined with crystals, seen from above."""
    rng = np.random.default_rng(seed + 90); C, R = (0.045, 0.600, 0.050), (0.255, 0.225, 0.245); P = []
    for i in range(15):
        a, e = i * 2.39996, 0.16 + 0.80 * math.sqrt((i + 0.5) / 15); v = np.array([math.cos(a) * e, -math.sqrt(max(0, 1 - e * e)), math.sin(a) * e]); base = np.array(C) + v * np.array(R) * 1.02
        to = np.array(C) + np.array([0, 0.24, 0]) - base; to = to / np.linalg.norm(to) + rng.normal(0, 0.10, 3); P.append((base, to, rng.uniform(0.13, 0.215) * (1.15 - 0.45 * e), rng.uniform(0.040, 0.058)))

    def cut(x, y, z): return ellip(x, y, z, C, R)

    def put(x, y, z, p=None):
        d = np.full(np.shape(x), 9.0, F); up = np.zeros(np.shape(x), F)
        for base, to, L, r in P:
            u, s, n = frame((x, y, z), base, to, (0.13, 0.05, 1.0)); h = six(s, n); q = np.maximum(np.maximum(h - r, h * 0.86 + (u - L) * 0.56), -u - 0.03); k = q < d; d = np.where(k, q, d); up = np.where(k, u / L, up)
        if p is None: return d, None
        c = ramp(np.clip(0.02 + 0.85 * up + 0.10 * noise(x, y, z, 7, seed), 0, 1), (0, '#3a1470'), (0.35, '#8a35d0'), (0.7, '#d17bff'), (1, '#fbe0ff')); c = mix(c, '#ffffff', 0.85 * p['edge'] ** 1.2)
        return d, mat(occlude(c, p['ao'], (0.55, 0.32, 0.62)), 0.14, 0, 0.16 + 0.10 * np.clip(up, 0, 1))

    def rim(p, h, o):   # agate: bands of colour round the hollow
        x, y, z = p['x'], p['y'], p['z']; t = np.clip(h / 0.085 + 0.10 * noise(x, y, z, 6, seed + 5), 0, 1.3); q = ramp(t, (0, '#7a2fc0'), (0.14, '#f3dcff'), (0.30, '#b45ae6'), (0.46, '#ffe9d8'), (0.62, '#e08a5a'), (0.80, '#fff0e0'), (1, '#a8644a'))
        q = mix(q, '#ffffff', 0.5 * p['edge']); w = (1 - sstep(0.95, 1.08, t)) * (y > 0.42); return o * (1 - w[:, None]) + mat(occlude(q, p['ao'], DUSK), 0.30) * w[:, None]
    put.rim = rim; return cut, put


def nuggets(seed):
    """Gold that came up with the lava: lumps of it that stick out of the crust."""
    rng = np.random.default_rng(seed + 60); L = [(-0.16, 0.560, 0.13, 0.135), (0.02, 0.590, 0.05, 0.090), (-0.05, 0.560, 0.24, 0.080), (0.27, 0.560, -0.20, 0.105), (0.18, 0.585, -0.27, 0.068), (-0.30, 0.565, -0.26, 0.072),
        (0.10, 0.30, 0.440, 0.085), (0.00, 0.22, 0.445, 0.056), (-0.30, 0.40, 0.430, 0.060), (0.440, 0.32, 0.12, 0.080), (0.440, 0.20, -0.14, 0.058), (-0.440, 0.28, -0.05, 0.078), (-0.10, 0.30, -0.440, 0.082), (0.24, 0.20, -0.440, 0.056)]

    def put(x, y, z, p=None):
        d = np.full(np.shape(x), 9.0, F)
        for i, (a, b, c, r) in enumerate(L):
            m = np.abs(ball(x, y, z, (a, b, c), r)) < 0.12
            if m.any(): X, Y, Z = x[m], y[m], z[m]; q = crag(X, Y, Z, (a, b - 0.2 * r, c), r * 1.16, seed + i, (1.08, 0.95, 1.0), 15, 0.18 * r) + 0.05 * r * noise(X, Y, Z, 1.6 / r, seed + i + 3); d[m] = np.minimum(d[m], q)
        return d, None if p is None else gold(p, seed)
    return None, put


@asset('crustA', *BLOCK, 760, sheet='d', blur=1.0)
def _(): return make_crust(3, geode)


@asset('crustB', *BLOCK, 760, sheet='d', blur=1.0)
def _(): return make_crust(12, nuggets)


# ---------------------------------------------------------------- unbreakable posts: pale tuff held by obsidian claws
POST = ((-0.54, -0.06, -0.54), (0.54, 0.76, 0.54))
POST_Y = [-0.2, 0.080, 0.110, 0.150, 0.420, 0.465, 0.490, 0.590, 0.70]
POST_W = [0.462, 0.460, 0.425, 0.388, 0.388, 0.410, 0.450, 0.446, 0.446]
TALON = [(0.545, 0.09, 0, 0.030), (0.600, 0.30, 0, 0.044), (0.648, 0.475, 0, 0.044), (0.622, 0.592, 0, 0.040), (0.545, 0.640, 0, 0.027), (0.440, 0.630, 0, 0.007)]


def square(x, z, w, r):
    a, b = np.abs(x) - w + r, np.abs(z) - w + r
    return np.hypot(np.maximum(a, 0), np.maximum(b, 0)) + np.minimum(np.maximum(a, b), 0) - r


def make_post(seed, sign):
    """sign(x, z): distance to the lines cut into its top and filled with obsidian."""
    rng = np.random.default_rng(seed); top = 0.615
    sc = scoops(rng, (0, 0.55, 0), (0.448, 0.062, 0.448), 10, (0.014, 0.036), (0.06, 0.16)) + scoops(rng, (0, 0.03, 0), (0.458, 0.055, 0.458), 8, (0.015, 0.04), (0.06, 0.15))

    def scales(a, y):   # rows of rounded scales, each lapping over the row below: how high they stand, 0..1
        v = (y - 0.115) / 0.092; h = np.zeros(np.shape(a), F)
        for dr in (0, 1):
            row = np.floor(v) + dr; u = a / 0.128 + 0.5 * np.mod(row, 2); e = np.hypot((u - np.round(u)) * 1.02, (v - row - 0.55) * 0.62 * (v - row < 0.55) + (v - row - 0.55) * 0.9 * (v - row >= 0.55)); h = np.maximum(h, np.clip(1 - e / 0.60, 0, 1) ** 0.5 * (1 - 0.35 * dr))
        return h

    def talons(x, y, z):
        ax, az = np.abs(x), np.abs(z); return path((ax + az) * 0.70711, y, (ax - az) * 0.70711 * 1.15, TALON, 0.02) * 0.93

    def cut(x, z): return np.minimum(np.maximum(sign(x, z), np.hypot(x, z) - 0.335), np.abs(np.hypot(x, z) - 0.362) - 0.0115)

    def base(x, y, z):
        d = np.array(smax(square(x, z, np.interp(y, POST_Y, POST_W).astype(F), 0.045) * 0.88, y - top, 0.030)); near = np.abs(d) < 0.08
        if near.any():
            X, Y, Z = x[near], y[near], z[near]; a = np.where(np.abs(X) > np.abs(Z), Z, X); on = sstep(0.135, 0.165, Y) * (1 - sstep(0.420, 0.450, Y)) * (np.maximum(np.abs(X), np.abs(Z)) > 0.33)
            q = d[near] - 0.024 * scales(a, Y) * on; q = smax(q, -np.maximum(cut(X, Z), top - 0.016 - Y), 0.005); d[near] = chip(q, X, Y, Z, sc) + rough(X, Y, Z, seed, 0.7) + 0.010 * cracks(X, Y, Z, seed + 30)
        return d

    def sdf(x, y, z): return np.minimum(base(x, y, z), talons(x, y, z))
    sdf.thin = talons

    def color(p):
        x, y, z = p['x'], p['y'], p['z']; o = tuff(p, seed); a = np.where(np.abs(x) > np.abs(z), z, x); on = sstep(0.135, 0.165, y) * (1 - sstep(0.420, 0.450, y)) * (np.abs(p['ny']) < 0.8)
        o[:, :3] = mix(o[:, :3], '#6b5048', 0.55 * on * (1 - sstep(0.15, 0.55, scales(a, y)))); w = ((y > top - 0.05) & (p['ny'] > 0.2)) * (1 - sstep(-0.003, 0.004, cut(x, z)))
        o = o * (1 - w[:, None]) + obsidian(p, seed) * w[:, None]; return pick(o, talons(x, y, z) < base(x, y, z), obsidian(p, seed + 3, 0.05))
    return sdf, color


FLAME = [(0, -.275), (.10, -.262), (.172, -.215), (.212, -.135), (.214, -.045), (.190, .035), (.196, .095), (.232, .165), (.165, .125), (.128, .062), (.112, .020), (.098, .100), (.062, .185), (.052, .235), (.070, .305), (-.010, .255), (-.062, .180), (-.082, .110),
         (-.086, .050), (-.112, .092), (-.118, .130), (-.108, .180), (-.168, .128), (-.205, .050), (-.222, -.040), (-.214, -.130), (-.172, -.212), (-.10, -.262)]
SPARK = [(0, -.225), (.062, -.200), (.098, -.140), (.092, -.075), (.052, -.010), (.034, .040), (.044, .095), (-.012, .050), (-.062, -.015), (-.096, -.080), (-.098, -.145), (-.062, -.200)]


def flame_sign(x, z):
    """A flame with a smaller one inside it."""
    a, b = poly2(x, -z, FLAME), poly2(x, -z, SPARK); return np.minimum(smax(a, -b, 0.004), b + 0.026)


def eye_sign(x, z):
    """The dragon's eye."""
    e = vesica(x, z * 1.0, 0.285, 0.165); lid = np.abs(e) - 0.017; pupil = vesica(z, x, 0.135, 0.040); d = np.minimum(lid, np.minimum(pupil, np.abs(np.hypot(x, z) - 0.118) - 0.012))
    for a in (-0.62, 0.0, 0.62): d = np.minimum(d, seg2(x, np.abs(z), (math.sin(a) * 0.205, math.cos(a) * 0.205 + 0.012), (math.sin(a) * 0.285, math.cos(a) * 0.285 + 0.004)) - 0.013)
    return d


def claw_sign(x, z):
    """Three slashes over a mountain."""
    d = np.full(np.shape(x), 9.0, F)
    for k in (-1, 0, 1): u = x - k * 0.115 + 0.30 * (z + 0.03) * 0.55; v = z + 0.045 + 0.02 * abs(k); d = np.minimum(d, vesica(v, u - 0.5 * v * v, 0.215 - 0.02 * abs(k), 0.032))
    ax = np.abs(x); return np.minimum(d, np.minimum(seg2(ax, z, (0.0, 0.215), (0.085, 0.275)) - 0.014, seg2(ax, z, (0.085, 0.275), (0.185, 0.275)) - 0.012))


@asset('pillarA', *POST, 1150, sheet='d')
def _(): return make_post(4, flame_sign)


@asset('pillarB', *POST, 1150)
def _(): return make_post(9, eye_sign)


@asset('pillarC', *POST, 1150)
def _(): return make_post(15, claw_sign)


# ---------------------------------------------------------------- what flies when a block breaks
@asset('chunk', (-0.26, -0.24, -0.26), (0.26, 0.24, 0.26), 100, h=0.0065, px=256, sheet='d', squash=1.0, blur=1.0)
def _():
    rng = np.random.default_rng(5); cut = [(rng.normal(0, 1, 3), rng.uniform(0.150, 0.195)) for _ in range(15)]; cut = [(v / np.linalg.norm(v), r) for v, r in cut]

    def sdf(x, y, z):
        d = box(x, y, z, (0, 0, 0), (0.20, 0.17, 0.19), 0.02)
        for v, r in cut: d = smax(d, x * v[0] + y * v[1] + z * v[2] - r, 0.014)
        return d + 0.010 * noise(x, y, z, 7, 3) + 0.022 * cracks(x, y, z, 14, 4.2, 0.13)
    sdf.floating = True

    def color(p):
        x, y, z = p['x'], p['y'], p['z']; t = 0.42 + 0.28 * noise(x, y, z, 5, 4) + 0.18 * p['ny']; q = mix(ramp(t, (0, '#4e2a20'), (0.45, '#85503c'), (1, '#c48c6c')), '#eab795', 0.7 * p['edge']); w = cracks(x, y, z, 14, 4.2, 0.16)
        hot = np.maximum(w, sstep(0.05, 0.13, -(x * 0.5 + z * 0.8) - 0.03 + 0.05 * noise(x, y, z, 8, 9))); return mat(q, 0.84) * (1 - hot[:, None]) + molten(0.25 + 0.75 * hot) * hot[:, None]                      # one side of it was still soft
    return sdf, color


@asset('splinter', (-0.10, -0.08, -0.22), (0.10, 0.08, 0.22), 36, h=0.0045, px=256, sheet='d', squash=1.0, blur=0.8)
def _():
    def sdf(x, y, z):
        w = 0.072 * (1 - np.clip(np.abs(z) / 0.20, 0, 1)) ** 0.7
        return smax(smax(np.abs(x) - w, np.abs(y + 0.25 * x) - w * 0.62, 0.006), np.abs(z) - 0.20, 0.01)
    sdf.floating = True

    def color(p):
        x, y, z = p['x'], p['y'], p['z']; h = np.clip(0.5 - z / 0.30 + 0.25 * noise(x, y, z, 8, 6), 0, 1); q = mix(ramp(0.4 + 0.4 * noise(x, y, z, 9, 2), (0, '#4e2a20'), (1, '#a56c52')), '#eab795', 0.6 * p['edge']); return mat(q, 0.8) * (1 - h[:, None]) + molten(0.2 + 0.7 * h) * h[:, None]
    return sdf, color


@asset('gem', (-0.24, -0.22, -0.24), (0.24, 0.22, 0.24), 70, h=0.006, px=256, sheet='d', squash=1.0, blur=0.5)
def _():
    """The crystal at the heart of a geode."""
    def sdf(x, y, z): h = six(x, z); return np.maximum(np.maximum(h - 0.115, h * 0.80 + (y - 0.205) * 0.60), np.maximum(h * 0.80 - (y + 0.180) * 0.60, -9))
    sdf.floating = True

    def color(p):
        x, y, z = p['x'], p['y'], p['z']; t = 0.42 + 1.6 * y + 0.18 * noise(x, y, z, 7, 3) + 0.2 * p['nx']; return mat(mix(ramp(t, (0, '#4a1a8c'), (0.4, '#9a3fe0'), (0.75, '#d98aff'), (1, '#fbe6ff')), '#ffffff', 0.9 * p['edge'] ** 1.2), 0.10, 0, 0.22)
    return sdf, color


@asset('nugget', (-0.24, -0.20, -0.24), (0.24, 0.20, 0.24), 120, h=0.006, px=256, sheet='d', squash=1.0, blur=0.9)
def _():
    def sdf(x, y, z):
        d = np.full(np.shape(x), 9.0, F)
        for c, r, k in (((-0.035, -0.02, 0.02), 0.142, 3), ((0.095, 0.015, -0.05), 0.092, 5), ((0.060, -0.03, 0.100), 0.076, 8)): d = smin(d, crag(x, y, z, c, r, k, (1.05, 0.92, 1), 15, 0.022), 0.012)
        return d + 0.006 * noise(x, y, z, 15, 4)
    sdf.floating = True
    return sdf, lambda p: gold(p, 4)


# ---------------------------------------------------------------- the rampart: basalt columns
WALLBOX = ((-0.53, -0.06, -0.55), (0.53, 1.12, 0.55))
ROWS = {-2: 0.52, -1: 0.68, 0: 0.71, 1: 0.55}   # how high the columns that straddle two tiles stand, row by row


def make_wall(seed, tall=(), extra=None):
    """A tile of rampart, four rows of columns that any other tile continues. tall: columns (i, j, height) that stand out;
    extra(x, y, z, p): (distance, colour) of what is fixed to it."""
    T = {(i % 4, j): h for i, j, h in tall}

    def high(i, j):
        h = np.interp(j, [-2, -1, 0, 1], [0.52, 0.68, 0.71, 0.55]) + 0.13 * (rnd(i, j, seed + 5) - 0.5) * ~((np.mod(j, 2) == 0) & (i == 2))
        for (a, b), v in T.items(): h = np.where((i == a) & (j == b), v, h)
        return np.where((j < -2) | (j > 1), -9.0, h)

    def stones(x, y, z): return pipes(x, y, z, 0.25, high, seed, 0.10825, 0.05, 4)

    def sdf(x, y, z):
        d = np.array(stones(x, y, z)[0]); m = np.abs(d) < 0.08
        if m.any(): X, Y, Z = x[m], y[m], z[m]; d[m] += rough(X, Y, Z, seed, 0.55) + 0.010 * cracks(X, Y, Z, seed + 30, 2.4)
        d = np.minimum(d, box(x, y, z, (0, 0.17, 0), (0.56, 0.24, 0.40), 0.01)); return np.minimum(d, extra(x, y, z)[0]) if extra else d

    def color(p):
        x, y, z = p['x'], p['y'], p['z']; d, tone = stones(x, y, z); o = basalt(p, seed, 0.22 * (tone - 0.5) + 0.05, ends=True)
        deep = sstep(0.010, 0.045, d) * sstep(-0.05, 0.35, noise(x, 0.6 * y, z, 1.7, seed + 40)) * (y < 0.46); o = o * (1 - deep[:, None]) + molten(0.75 * deep + 0.1 * noise(x, y, z, 7, 3)) * deep[:, None]   # embers in the joints
        if extra: e, c = extra(x, y, z, p); o = pick(o, e < d + 0.002, c)
        return o
    return sdf, color


def gong(x, y, z, p=None):
    """A bronze disc on both faces, with a dragon's eye beaten into it."""
    u, v, n = x, y - 0.300, np.abs(z) - 0.470; r = np.hypot(u, v); dome = n - 0.045 * (1 - (r / 0.25) ** 2) * (r < 0.25); e = vesica(u, v, 0.158, 0.092)
    a = np.arctan2(v, u); k = np.round(a / (math.pi / 5)) * math.pi / 5; stud = np.sqrt((u - np.cos(k) * 0.186) ** 2 + (v - np.sin(k) * 0.186) ** 2 + (n - 0.022) ** 2) - 0.015
    d = np.minimum(smax(r - 0.215, np.abs(dome) - 0.022, 0.012), np.minimum(np.hypot(r - 0.215, n) - 0.025, stud)); d = np.minimum(d, np.minimum(np.maximum(np.abs(e) - 0.013, np.abs(dome) - 0.040), ellip(u, v, n, (0, 0, 0.030), (0.150, 0.072, 0.040))))
    if p is None: return d, None
    o = pick(bronze(p, 5), np.abs(e) < 0.015, gold(p, 6)); o = pick(o, e < -0.013, molten(0.80 - 0.45 * np.clip(np.hypot(u, v * 1.6) / 0.15, 0, 1) + 0.10 * noise(x, y, z, 14, 3))); return d, pick(o, vesica(v, u, 0.074, 0.022) < 0, mat(hexc('#1a0a08')[None, :].repeat(len(x), 0), 0.3))


def lintel(x, y, z, p=None):
    """A block of tuff set into the columns, with three obsidian blades on it."""
    b = box(x, y, z, (0, 0.30, 0), (0.300, 0.225, 0.480), 0.035); b = b + rough(x, y, z, 7, 0.8); face = np.abs(z) > 0.40; g = flame_sign(x * 1.42, -(y - 0.300) * 1.42) / 1.42; b = smax(b, -np.maximum(g, 0.462 - np.abs(z)), 0.005)
    k = np.full(np.shape(x), 9.0, F)
    for cx, cz, h, r, l in ((0.0, 0.0, 0.98, 0.088, 0.04), (-0.175, 0.05, 0.80, 0.070, -0.12), (0.18, -0.03, 0.76, 0.066, 0.14)):
        u = x - cx - l * (y - 0.5); w = np.interp(y, [0.40, 0.56, h], [r * 0.85, r, 0.0]); k = np.minimum(k, np.maximum(np.abs(u) + np.abs(z - cz) * 0.72 - w, 0.40 - y) * 0.72)
    d = np.minimum(b, k)
    if p is None: return d, None
    o = tuff(p, 7); w = (1 - sstep(-0.003, 0.004, g)) * face; o = o * (1 - w[:, None]) + obsidian(p, 3) * w[:, None]; return d, pick(o, k < b, obsidian(p, 2, 0.12))


def straps(x, y, z, p=None):
    """Two iron bands round the columns, and the fangs of something large for merlons."""
    q = np.abs(z) - 0.462 + 0.018 * np.cos(x * 8 * math.pi); d = np.full(np.shape(x), 9.0, F)
    for y0 in (0.155, 0.405): d = np.minimum(d, smax(np.abs(q) - 0.020, np.abs(y - y0) - 0.036, 0.008)); d = np.minimum(d, np.sqrt((np.abs((x / 0.25 + 0.5) % 1 - 0.5) * 0.25) ** 2 + (y - y0) ** 2 + (q - 0.022) ** 2) - 0.022)
    f = np.full(np.shape(x), 9.0, F)
    for cx, s, h in ((-0.215, 1, 1.0), (0.225, -1, 0.92)): f = np.minimum(f, path(x - cx, y, z, [(0, 0.50, 0.0, 0.098), (-0.012 * s, 0.68, 0.01, 0.084), (0.015 * s, 0.86 * h, -0.02, 0.052), (0.075 * s, 1.04 * h, -0.075, 0.008)], 0.03)); f = np.minimum(f, np.hypot(np.hypot(x - cx, z - 0.004) - 0.092, y - 0.700) - 0.022)
    a = np.minimum(d, f)
    if p is None: return a, None
    o = pick(iron(p, 3), f < d, bone(p, 6)); ring = np.abs(y - 0.700) < 0.024; return a, pick(o, (f < d) & ring & (np.minimum(np.hypot(x + 0.215, z), np.hypot(x - 0.225, z)) > 0.080), bronze(p, 8))


@asset('wallA', *WALLBOX, 1250, h=0.0078)
def _(): return make_wall(2, [(0, 0, 0.94), (3, -1, 0.86), (1, 1, 0.40)])


@asset('wallB', *WALLBOX, 1350, h=0.0078)
def _(): return make_wall(5, [(3, 0, 0.88)], gong)


@asset('wallC', *WALLBOX, 1250, h=0.0078)
def _(): return make_wall(8, [], lintel)


@asset('wallD', *WALLBOX, 1400, h=0.0078)
def _(): return make_wall(12, [], straps)


# ---------------------------------------------------------------- the guardian
@asset('drake', (-0.60, -0.06, -0.58), (0.60, 1.58, 0.62), 2100, h=0.0088, px=512, blur=1.0)
def _():
    """A young dragon of black stone that sits up and holds a bowl of fire."""
    HORN = [(0.082, 1.225, 0.045, 0.050), (0.165, 1.330, -0.050, 0.042), (0.232, 1.430, -0.115, 0.028), (0.250, 1.525, -0.105, 0.008)]
    TAIL = curve([(0.0, 0.26, -0.32, 0.120), (0.22, 0.21, -0.40, 0.095), (0.40, 0.20, -0.24, 0.074), (0.455, 0.20, 0.04, 0.056), (0.41, 0.205, 0.28, 0.040), (0.27, 0.215, 0.43, 0.026)], 14)

    def thin(x, y, z): return path(np.abs(x), y, z, HORN, 0.015)

    def build(q):
        x, y, z = q.x, q.y, q.z; ax = np.abs(x); sc, _ = cells(x, y, z, 0.062, 12); skin = ramp(0.40 + 0.30 * noise(x, y, z, 3.2, 3) + 0.20 * (1 - sstep(0.15, 0.55, sc)) + 0.18 * (y - 0.6), (0, '#2b2432'), (0.45, '#51465a'), (0.8, '#7d6f86'), (1, '#a899ae')); K = dict(rough=0.42)
        q.add(smax(six(x, z) - 0.475, np.abs(y - 0.045) - 0.105, 0.022) + rough(x, y, z, 5, 0.7), '#c3b3a5', rough=0.88)
        q.add(ellip(x, y, z, (0, 0.40, -0.17), (0.235, 0.285, 0.225)), skin, 0.012, **K); q.add(cone(x, y, z, (0, 0.42, -0.13), (0, 0.83, 0.0), 0.225, 0.155), skin, 0.06, **K)
        q.add(ellip(ax, y, z, (0.245, 0.30, -0.06), (0.115, 0.175, 0.210)), skin, 0.045, **K); q.add(ellip(ax, y, z, (0.265, 0.185, 0.155), (0.080, 0.050, 0.120)), skin, 0.025, **K)
        for t in (-0.045, 0.0, 0.045): q.add(cone(ax, y, z, (0.265 + t, 0.185, 0.250), (0.265 + t * 1.3, 0.160, 0.325), 0.028, 0.008), '#efe2c8', 0.006, rough=0.4)
        q.push(-0.004 * sstep(0.35, 0.75, sc))                                                                                                                         # its skin is a mosaic of scales
        belly = ellip(x, y, z, (0, 0.585, 0.085), (0.135, 0.245, 0.120)); q.add(belly + 0.010 * np.abs(np.sin(y * 42)), '#c98a52', 0.012, rough=0.5)                    # plates of its belly
        q.add(path(x, y, z, [(0, 0.80, -0.01, 0.150), (0, 0.96, 0.0, 0.118), (0, 1.08, 0.05, 0.108)], 0.04), skin, 0.05, **K)
        q.add(ellip(x, y, z, (0, 1.150, 0.095), (0.150, 0.118, 0.165)), skin, 0.03, **K); q.add(ellip(x, y, z, (0, 1.095, 0.270), (0.102, 0.070, 0.130)), skin, 0.04, **K); q.add(ellip(ax, y, z, (0.050, 1.125, 0.375), (0.040, 0.034, 0.036)), skin, 0.02, **K)
        q.add(ellip(ax, y, z, (0.150, 1.070, 0.080), (0.055, 0.050, 0.095)), skin, 0.025, **K); q.cut(np.maximum(np.abs(y - 1.058 - 0.35 * (ax - 0.05) ** 2 * 9) - 0.007, 0.13 - z), '#1a1018', 0.006); q.cut(ellip(ax, y, z, (0.048, 1.135, 0.405), (0.014, 0.013, 0.018)), '#1a1018', 0.006)
        for zz in (0.24, 0.30, 0.35): q.add(cone(ax, y, z, (0.088 - (zz - 0.24) * 0.25, 1.060, zz), (0.090 - (zz - 0.24) * 0.25, 1.015, zz + 0.005), 0.013, 0.003), '#fff3d8', 0.003, rough=0.35)
        q.add(ellip(ax, y, z, (0.092, 1.185, 0.185), (0.044, 0.030, 0.040)), '#ffb52a', 0.004, rough=0.2, glow=0.9); q.tint((ellip(ax, y, z, (0.104, 1.192, 0.216), (0.008, 0.034, 0.024)) < 0.002) * 1.0, '#3a0a04', glow=0.0)
        q.add(cone(ax, y, z, (0.040, 1.215, 0.205), (0.155, 1.245, 0.120), 0.024, 0.030), skin, 0.012, **K)                                                             # brows
        q.add(thin(x, y, z) + 0.0045 * np.sin(y * 95) * np.clip((1.52 - y) / 0.2, 0, 1), ramp((y - 1.2) / 0.33, (0, '#7a6048'), (0.5, '#d9c39a'), (1, '#fff6e0')), 0.012, rough=0.5)
        for i in range(9): t = i / 8; a = (0, 1.250 - 0.86 * t, -0.055 - 0.32 * t ** 0.7 - 0.05 * math.sin(t * 3)); q.add(cone(x * 1.6, y, z, a, (0, a[1] + 0.055, a[2] - 0.085), 0.040, 0.004), '#ff8a3a', 0.008, rough=0.5, glow=0.18)     # the crest
        q.add(path(x, y, z, TAIL, 0.005), skin, 0.03, **K); u, s, n = frame((x, y, z), (0.275, 0.215, 0.425), (-0.95, 0.10, 0.32), (0, 1, 0.1)); q.add(np.maximum(vesica(u - 0.075, s, 0.105, 0.050), np.abs(n) - 0.020), '#ff8a3a', 0.008, glow=0.18)
        # wings, half open behind it
        u, t = (ax - 0.15) * 0.68 - (z + 0.10) * 0.733, (ax - 0.15) * 0.733 + (z + 0.10) * 0.68; t = t + 0.10 * np.sin(np.clip(u, 0, 0.6) * 5.2); TIPS = [(0.600, 0.985), (0.560, 0.600), (0.395, 0.400), (0.185, 0.345)]; WRIST = (0.285, 1.235)
        web = poly2(u, y, [(0.0, 0.84), WRIST, TIPS[0], (0.500, 0.780), TIPS[1], (0.450, 0.570), TIPS[2], (0.275, 0.480), TIPS[3], (0.05, 0.50)]); q.add(smax(web, np.abs(t) - 0.017, 0.010), ramp(0.35 + 0.35 * noise(u, y, t, 6, 5) + 0.55 * np.clip((y - 0.4) / 0.8, 0, 1), (0, '#4a1c1c'), (0.5, '#983a28'), (1, '#e0703a')), 0.008, rough=0.55)
        for e in TIPS: q.add(cone(u, y, t, (*WRIST, 0.006), (*e, 0.004), 0.027, 0.012), skin, 0.010, **K)
        q.add(cone(u, y, t, (0.0, 0.80, 0.0), (*WRIST, 0.0), 0.055, 0.032), skin, 0.016, **K); q.add(cone(u, y, t, (0.285, 1.23, 0.0), (0.245, 1.345, 0.02), 0.028, 0.004), '#efe2c8', 0.008, rough=0.4)
        # the bowl, and the hands that hold it
        r = np.hypot(x, z - 0.375); bowl = smax(ellip(x, y, z, (0, 0.560, 0.375), (0.205, 0.165, 0.205)), y - 0.560, 0.010); q.add(bowl, '#c8812f', 0.004, rough=0.32, metal=1.0); q.add(np.hypot(r - 0.200, y - 0.560) - 0.021, '#ffd07a', 0.004, rough=0.28, metal=1.0); q.cut(ellip(x, y, z, (0, 0.590, 0.375), (0.170, 0.075, 0.170)), None, 0.006)
        q.add(ellip(x, y, z, (0, 0.522, 0.375), (0.170, 0.045, 0.170)) + 0.022 * noise(x, y, z, 17, 6), lava(0.55 + 0.45 * noise(x, y, z, 14, 8)), 0.004, rough=0.8, glow=0.95)
        q.add(path(ax, y, z, [(0.165, 0.80, 0.02, 0.075), (0.275, 0.62, 0.14, 0.056), (0.225, 0.50, 0.30, 0.045)], 0.02), skin, 0.03, **K); q.add(ellip(ax, y, z, (0.205, 0.485, 0.345), (0.052, 0.045, 0.060)), skin, 0.015, **K)
        for t in (0.0, 0.055, 0.110): q.add(cone(ax, y, z, (0.215 - t * 0.5, 0.500 - t * 0.35, 0.355 + t), (0.190 - t * 0.55, 0.565 - t * 0.5, 0.375 + t * 1.15), 0.020, 0.009), '#efe2c8', 0.006, rough=0.4)
        return q
    return figure(build, 0.07, 0.55, thin)


# ---------------------------------------------------------------- unbreakable obstacles
@asset('boulder', (-0.52, -0.06, -0.52), (0.52, 0.86, 0.52), 1050)
def _():
    """A stump of basalt columns, snapped off at different heights, with glass at its foot."""
    H = {(0, 0): 0.74, (1, 0): 0.60, (-1, 0): 0.50, (0, 1): 0.46, (-1, 1): 0.36, (0, -1): 0.66, (-1, -1): 0.62, (1, 1): 0.22, (1, -1): 0.40}

    def high(i, j):
        h = np.full(np.shape(i), -9.0, F)
        for (a, b), v in H.items(): h = np.where((i == a) & (j == b), v, h)
        return h
    G = [((0.34, -0.05, 0.22), (0.35, 1, 0.25), 0.34, 0.070), ((0.24, -0.05, 0.35), (0.10, 1, 0.45), 0.24, 0.055), ((-0.33, -0.05, 0.34), (-0.40, 1, 0.35), 0.27, 0.060), ((0.40, -0.05, 0.04), (0.6, 1, 0.0), 0.20, 0.050)]

    def rock(x, y, z): d, t = pipes(x - 0.02 * y, y, z + 0.05 * y, 0.292, high, 31, 0.02, 0.10, 0, 0.016, 0.5); return d, t

    def glass(x, y, z):
        d = np.full(np.shape(x), 9.0, F)
        for c, to, L, r in G: u, s, n = frame((x, y, z), c, to, (0.13, 0.05, 1.0)); w = r * np.clip(1 - u / L, 0, 1) ** 0.75; d = np.minimum(d, np.maximum(np.abs(s) + np.abs(n) * 0.6 - w, -u) * 0.8)
        return d

    def sdf(x, y, z):
        d = np.array(rock(x, y, z)[0]); m = np.abs(d) < 0.08
        if m.any(): X, Y, Z = x[m], y[m], z[m]; d[m] += rough(X, Y, Z, 6, 1.0) + 0.016 * cracks(X, Y, Z, 9, 2.0, 0.05)
        return np.minimum(d, glass(x, y, z))

    def color(p):
        x, y, z = p['x'], p['y'], p['z']; d, t = rock(x, y, z); o = basalt(p, 6, 0.24 * (t - 0.5) + 0.06, 0.55); return pick(o, glass(x, y, z) < d, obsidian(p, 9, 0.10))
    return sdf, color


@asset('anvil', (-0.54, -0.06, -0.46), (0.56, 0.92, 0.46), 1150)
def _():
    """The smith's anvil on its drum of stone, the hammer left on top."""
    def build(q):
        x, y, z = q.x, q.y, q.z; az = np.abs(z); st = smax(six(x, z) - 0.395, y - 0.255, 0.030) + rough(x, y, z, 8, 0.9) + 0.012 * cracks(x, y, z, 3, 2.2); q.add(st, ramp(0.45 + 0.3 * fbm(x, y, z, 3, 4), (0, '#a08c80'), (0.5, '#c3b3a5'), (1, '#e6dacb')), rough=0.88)
        q.add(np.abs(np.maximum(six(x, z) - 0.395, -9)) * 0 + smax(np.abs(six(x, z) - 0.398) - 0.016, np.abs(y - 0.150) - 0.032, 0.006), '#5b4a48', 0.003, rough=0.45, metal=1.0)
        steel = ramp(0.45 + 0.25 * noise(x, y, z, 6, 2) + 0.35 * (y - 0.5), (0, '#3d4352'), (0.5, '#717c8f'), (1, '#c9d3e2')); K = dict(rough=0.34, metal=1.0)
        foot = smax(np.abs(x) - 0.265 + 0.10 * np.clip((y - 0.26) / 0.10, 0, 1), np.maximum(az - 0.185 + 0.05 * np.clip((y - 0.26) / 0.10, 0, 1), np.abs(y - 0.305) - 0.055), 0.020); waist = smax(np.abs(x) - np.interp(y, [0.33, 0.42, 0.52, 0.56], [0.17, 0.125, 0.165, 0.23]), np.maximum(az - np.interp(y, [0.33, 0.42, 0.52], [0.135, 0.095, 0.130]), np.abs(y - 0.45) - 0.12), 0.015)
        body = box(x, y, z, (-0.045, 0.595, 0), (0.255, 0.075, 0.150), 0.016); horn = cone(x, (y - 0.625) * 1.35, z, (0.18, 0, 0), (0.500, 0.045, 0), 0.105, 0.012); heel = smax(box(x, y, z, (-0.360, 0.625, 0), (0.110, 0.045, 0.145), 0.012), (-x - 0.44) * 0.8 + (0.60 - y), 0.01)
        q.add(foot, steel, 0.004, **K); q.add(waist, steel, 0.03, **K); q.add(body, steel, 0.02, **K); q.add(horn, steel, 0.016, **K); q.add(heel, steel, 0.012, **K); q.tint((y > 0.655) * 0.75, '#d9e2ee'); q.cut(np.maximum(np.maximum(np.abs(x + 0.355) - 0.026, az - 0.026), 0.60 - y), '#23262f', 0.004)
        c, s = math.cos(0.5), math.sin(0.5); u, w = (x + 0.05) * c + (z - 0.02) * s, (z - 0.02) * c - (x + 0.05) * s; q.add(cone(u, y, w, (-0.10, 0.752, 0), (0.44, 0.700, 0), 0.026, 0.030), ramp(0.4 + 0.4 * np.sin(u * 30 + 6 * noise(x, y, z, 5, 3)), (0, '#7a4a28'), (1, '#c58a50')), 0.003, rough=0.6)      # the hammer
        q.add(smax(box(u, y, w, (-0.115, 0.765, 0), (0.070, 0.088, 0.165), 0.018), np.abs(w) * 0.55 + np.abs(y - 0.765) - 0.155, 0.01), '#4a3f4a', 0.004, rough=0.36, metal=1.0); q.add(np.maximum(np.abs(np.abs(w) - 0.125) - 0.013, box(u, y, w, (-0.115, 0.765, 0), (0.077, 0.095, 0.17), 0.018)), '#e6a93e', 0.002, rough=0.3, metal=1.0)
        return q
    return figure(build, 0.05, 0.75)


# ---------------------------------------------------------------- the land
@asset('columns', (-0.98, -0.10, -0.92), (0.98, 2.06, 0.92), 1150, h=0.0130, px=512, squash=0.9, blur=0.8)
def _():
    """An outcrop of basalt columns, highest in the middle."""
    def high(i, j):
        off = 0.5 * np.mod(j, 2); r = np.hypot((i + off) * 0.33 + 0.03, j * 0.286 + 0.10); a = rnd(i, j, 51); h = 1.98 - 1.55 * np.clip(r / 0.86, 0, 1.2) ** 1.5 + 0.55 * (a - 0.5) * (r > 0.1); return np.where(r > 0.86, -9.0, np.maximum(h, 0.16))

    def rock(x, y, z): return pipes(x, y, z, 0.33, high, 51, 0.0, 0.10, 0, 0.016, 0.35)

    def sdf(x, y, z):
        d = np.array(rock(x, y, z)[0]); m = np.abs(d) < 0.09
        if m.any(): X, Y, Z = x[m], y[m], z[m]; d[m] += rough(X, Y, Z, 26, 1.2) + 0.020 * cracks(X, Y, Z, 19, 1.5, 0.05)
        return d

    def color(p):
        x, y, z = p['x'], p['y'], p['z']; d, t = rock(x, y, z); o = basalt(p, 26, 0.26 * (t - 0.5) + 0.08, 0.6); hot = sstep(0.02, 0.07, d) * sstep(0.0, 0.4, noise(x, y * 0.5, z, 1.3, 5)) * (1 - sstep(0.25, 0.75, y)); return o * (1 - hot[:, None]) + molten(0.7 * hot) * hot[:, None]
    return sdf, color


@asset('rocks', (-0.44, -0.08, -0.44), (0.44, 0.46, 0.44), 420, h=0.007, px=256)
def _():
    rocks = [((-0.10, 0.06, -0.04), 0.23, 5, (1, 0.9, 1)), ((0.18, 0.02, 0.08), 0.15, 8, (1, 0.8, 1)), ((-0.02, 0.0, 0.24), 0.10, 9, (1.1, 0.8, 1))]

    def sdf(x, y, z):
        d = np.full(np.shape(x), 9.0, F)
        for c, r, s, q in rocks: d = np.minimum(d, crag(x, y, z, c, r, s, q, 14, 0.010))
        return d + rough(x, y, z, 16, 1.0) + 0.012 * cracks(x, y, z, 6, 2.4, 0.06)
    return sdf, lambda p: basalt(p, 16, 0.06, 0.8)


@asset('shards', (-0.46, -0.08, -0.40), (0.46, 0.98, 0.40), 330, h=0.0075, px=256, squash=0.95, blur=0.6)
def _():
    """Blades of obsidian."""
    P = [((0.02, 0.0), (0.05, 1.0, 0.02), 0.92, 0.120), ((-0.16, 0.06), (-0.42, 1.0, 0.10), 0.62, 0.092), ((0.19, 0.03), (0.50, 1.0, 0.16), 0.56, 0.088), ((0.05, 0.17), (0.12, 1.0, 0.70), 0.46, 0.076), ((-0.04, -0.14), (-0.10, 1.0, -0.55), 0.55, 0.080), ((0.27, -0.10), (0.75, 1.0, -0.30), 0.34, 0.058), ((-0.27, -0.05), (-0.85, 1.0, -0.20), 0.36, 0.060)]

    def sdf(x, y, z):
        d = np.full(np.shape(x), 9.0, F)
        for i, ((cx, cz), ax, L, r) in enumerate(P): u, s, n = frame((x, y, z), (cx, -0.08, cz), ax, (0.13 + 0.3 * math.sin(i), 0.05, 1.0)); w = r * np.clip(1.06 - u / L, 0, 1) ** 0.7; d = np.minimum(d, np.maximum(np.maximum(np.abs(s) * 0.75 + np.abs(n) * 0.95 - w, np.abs(n) - w * 0.7), -u) * 0.85)
        return d
    return sdf, lambda p: obsidian(p, 8, 0.10)


@asset('ribs', (-0.92, -0.10, -0.24), (0.92, 1.42, 0.24), 420, h=0.0105, px=256, squash=0.9, blur=0.6)
def _():
    """One link of a great backbone, with its two ribs."""
    R = curve([(0.06, 1.06, 0.0, 0.080), (0.36, 1.14, 0.0, 0.070), (0.66, 0.96, 0.01, 0.066), (0.80, 0.62, 0.02, 0.058), (0.76, 0.26, 0.03, 0.048), (0.60, -0.08, 0.04, 0.034)], 14)

    def sdf(x, y, z):
        ax = np.abs(x); d = path(ax, y, z * 0.85, R, 0.004) + 0.006 * noise(x, y, z, 3.4, 8); v = smax(np.hypot(x, y - 1.02) - 0.135 - 0.03 * np.abs(z) / 0.2, np.abs(z) - 0.185, 0.03); v = smin(v, cone(x * 1.5, y, z, (0, 1.10, 0.0), (0, 1.36, -0.09), 0.080, 0.022), 0.04)
        return smin(d, v, 0.05) + 0.010 * noise(x, y, z, 5, 3)
    sdf.thin = lambda x, y, z: path(np.abs(x), y, z * 0.85, R, 0.004)
    return sdf, lambda p: bone(p, 4)


@asset('skull', (-1.06, -0.12, -1.16), (1.06, 1.12, 1.14), 1800, h=0.0135, px=512, squash=0.92, blur=0.8)
def _():
    """What is left of the last dragon but one. It faces the camera."""
    HORN = curve([(0.24, 0.66, -0.42, 0.115), (0.46, 0.86, -0.62, 0.100), (0.74, 0.92, -0.82, 0.076), (0.94, 0.80, -1.00, 0.046), (0.99, 0.62, -1.08, 0.008)], 12)

    def thin(x, y, z): return path(np.abs(x), y, z, HORN, 0.004)

    def build(q):
        x, y, z = q.x, q.y, q.z; ax = np.abs(x); w = ramp(0.60 + 0.26 * noise(x, y, z, 2.6, 3) + 0.12 * noise(x, y, z, 12, 4), (0, '#a07e58'), (0.4, '#dcc39a'), (0.75, '#f4e7c8'), (1, '#fffaec')); K = dict(rough=0.6)
        q.add(ellip(x, y, z, (0, 0.42, -0.34), (0.37, 0.30, 0.36)), w, **K); q.add(cone(x, y * 1.15, z, (0, 0.40, -0.02), (0, 0.26, 0.74), 0.265, 0.150), w, 0.10, **K); q.add(ellip(ax, y, z, (0.105, 0.265, 0.80), (0.120, 0.100, 0.130)), w, 0.05, **K)
        q.add(cone(ax, y, z, (0.200, 0.505, 0.20), (0.345, 0.535, -0.28), 0.052, 0.092), w, 0.10, **K); q.add(cone(ax, y * 1.4, z, (0.330, 0.840, -0.02), (0.395, 0.800, -0.30), 0.030, 0.050), w, 0.05, **K); q.add(path(ax, y, z, [(0.215, 0.20, 0.34, 0.060), (0.370, 0.21, -0.02, 0.066), (0.400, 0.30, -0.40, 0.075)], 0.03), w, 0.05, **K)
        q.cut(ellip(ax, y, z, (0.285, 0.400, -0.005), (0.130, 0.110, 0.175)), '#2c1510', 0.020); q.cut(ellip(ax, y, z, (0.300, 0.420, -0.42), (0.120, 0.085, 0.120)), '#3a2018', 0.020); q.cut(ellip(ax, y, z, (0.082, 0.365, 0.800), (0.046, 0.060, 0.085)), '#2c1510', 0.014)
        q.tint(sstep(0.10, -0.02, ellip(ax, y, z, (0.285, 0.390, -0.02), (0.085, 0.070, 0.110))) * 1.0, '#ff6a18', glow=0.75)                                                                      # an ember where its eye was
        for i in range(5): zz = 0.08 + i * 0.145; q.add(cone(x * 1.3, y, z, (0, 0.52 - i * 0.050, zz), (0, 0.645 - i * 0.056, zz - 0.055), 0.052 - 0.005 * i, 0.010), w, 0.03, **K)
        q.add(smax(np.hypot(ax - 0.05, (y - 0.10) * 1.2) - 0.20, np.abs(z - 0.36) - 0.50, 0.04), w, 0.04, **K)
        for i in range(7): zz = 0.14 + i * 0.112; r = np.interp(zz, [0.1, 0.5, 0.8, 0.92], [0.262, 0.205, 0.185, 0.120]); L = (0.15, 0.11, 0.16, 0.10, 0.13, 0.21, 0.13)[i]; q.add(cone(ax, y, z, (r, 0.17, zz), (r + 0.035, 0.17 - L, zz + 0.035), 0.040, 0.006), '#fffdf0', 0.008, rough=0.35)
        for a, b in (((0.38, 0.36, -0.52), (0.60, 0.42, -0.74)), ((0.36, 0.22, -0.46), (0.54, 0.20, -0.66))): q.add(cone(ax, y, z, a, b, 0.066, 0.010), w, 0.03, **K)                                 # spikes of the jaw
        t = along(ax, y, z, [h[:3] for h in HORN]); q.add(thin(x, y, z) + 0.010 * np.sin(t * 95) * np.clip(1.15 - t, 0, 1), ramp(t, (0, '#5a4034'), (0.6, '#8f6f55'), (1, '#e8d2a8')), 0.02, rough=0.5); q.push(-0.012 * cracks(x, y, z, 9, 1.6, 0.04)); return q
    return figure(build, 0.07, 0.6, thin)


@asset('nest', (-1.10, -0.10, -1.02), (1.10, 1.02, 1.02), 1700, h=0.0125, px=512, squash=0.8, blur=0.8)
def _():
    """Three eggs in a ring of glass, bones and burnt wood."""
    rng = np.random.default_rng(6); S = []
    for i in range(64):
        a = i * 2.39996 + rng.uniform(-.2, .2); r = rng.uniform(0.62, 0.84); y = rng.uniform(0.02, 0.30); b = a + rng.choice([-1, 1]) * rng.uniform(1.0, 1.7); L = rng.uniform(0.30, 0.46); lift = rng.uniform(-0.05, 0.22); c = np.array([math.cos(a) * r, y, math.sin(a) * r]); v = np.array([math.cos(b), lift, math.sin(b)]) * L
        S.append((c - v * 0.5, c + v * 0.5, rng.uniform(0.030, 0.058), i % 4))
    EGG = [((-0.24, 0.40, 0.10), (0.265, 0.365, 0.265), 0.10, ('#7a1020', '#d8323a', '#ff9a6a')), ((0.27, 0.37, 0.16), (0.245, 0.335, 0.245), -0.16, ('#0e4a56', '#1f9aa0', '#8ff0dc')), ((0.02, 0.42, -0.25), (0.255, 0.355, 0.255), 0.05, ('#8a5a10', '#e6a52c', '#ffeaa0'))]

    def sticks(x, y, z):
        d = np.full(np.shape(x), 9.0, F); k = np.zeros(np.shape(x), F)
        for a, b, r, m in S: q = cone(x, y, z, a, b, r, r * 0.55) + (0.006 * np.sin((x + y + z) * 60) if m == 1 else 0); w = q < d; d = np.where(w, q, d); k = np.where(w, m, k)
        return d, k

    def egg(x, y, z, i):
        (cx, cy, cz), (a, b, c), lean, _ = EGG[i]; X, Z = x - cx - lean * (y - cy), z - cz; q = ellip(X, y, Z, (0, cy, 0), (a, b, c)); v = (y - cy) / b; an = np.arctan2(Z, X); row = np.floor((v + 1) * 5.5); n = np.maximum(5, np.round(16 * np.sqrt(np.maximum(0.05, 1 - (row / 5.5 - 0.92) ** 2))))
        u = an / (2 * math.pi) * n + 0.5 * np.mod(row, 2); fu, fv = np.abs(u - np.round(u)), (v + 1) * 5.5 - row; s = np.clip(1.05 - np.hypot(fu * 1.75, fv - 0.15), 0, 1); return q - 0.026 * s * (np.abs(q) < 0.1), s, v

    def bed(x, y, z): r = np.hypot(x, z); return smax(ellip(x, y, z, (0, -0.02, 0), (0.86, 0.24, 0.80)) + 0.03 * noise(x, y, z, 5, 3), r - 0.9, 0.02)

    def sdf(x, y, z):
        d = np.minimum(bed(x, y, z), sticks(x, y, z)[0])
        for i in range(3): d = np.minimum(d, egg(x, y, z, i)[0])
        return d

    def color(p):
        x, y, z = p['x'], p['y'], p['z']; d, k = sticks(x, y, z); wood = mat(occlude(mix(ramp(0.4 + 0.4 * noise(x, y, z, 9, 5), (0, '#2a1c1a'), (1, '#6a4a3a')), '#b08a68', 0.6 * p['edge']), p['ao'], DUSK), 0.8); o = pick(pick(wood, k == 0, obsidian(p, 4, 0.12)), k == 2, bone(p, 5)); e = bed(x, y, z)
        ash = basalt(p, 3, -0.02, 0.2); hot = sstep(0.1, 0.5, noise(x, y, z, 5, 9)) * (np.hypot(x, z) < 0.6); o = pick(o, e < d, ash * (1 - 0.8 * hot[:, None]) + molten(0.7 * hot) * 0.8 * hot[:, None]); best = np.minimum(d, e)
        for i in range(3):
            q, s, v = egg(x, y, z, i); cs = EGG[i][3]; c = mix(ramp(0.15 + 0.60 * s + 0.25 * v + 0.12 * noise(x, y, z, 4, i), (0, cs[0]), (0.5, cs[1]), (1, cs[2])), cs[2], 0.6 * p['edge']); c = occlude(c, p['ao'], DUSK); o = pick(o, q < best, mat(c, 0.22, 0.25, 0.10 + 0.55 * (1 - sstep(0.0, 0.22, s)) * (v < 0.2))); best = np.minimum(best, q)
        return o
    return sdf, color


# ---------------------------------------------------------------- the forge
@asset('forge', (-1.34, -0.06, -1.10), (1.34, 2.30, 1.30), 2500, h=0.0148, px=512, squash=0.95, blur=0.9)
def _():
    """The furnace: a dragon's head built of stone, fire in its mouth, chimney behind."""
    HORN = curve([(0.62, 1.30, 0.10, 0.150), (0.92, 1.52, -0.02, 0.125), (1.12, 1.80, -0.10, 0.085), (1.12, 2.12, -0.06, 0.012)], 12)

    def thin(x, y, z): return path(np.abs(x), y, z, HORN, 0.005)

    def bricks(x, y, z, a, w=0.27, h=0.145):   # mortar lines on a wall; a: position along it
        r = np.floor(y / h); u = a / w + 0.5 * np.mod(r, 2); e = np.minimum(np.abs(u - np.round(u)) * w, np.abs(y / h - np.round(y / h)) * h); return 1 - sstep(0.004, 0.018, np.abs(np.minimum(0.5 * w - np.abs(u - np.floor(u) - 0.5) * w, 0.5 * h - np.abs(y / h - r - 0.5) * h))), rnd(np.floor(u), r, 7)

    def build(q):
        x, y, z = q.x, q.y, q.z; ax = np.abs(x); a = np.arctan2(x, z + 0.1); R = np.interp(y, [0, 0.12, 0.7, 1.35, 1.6], [1.0, 0.98, 0.93, 0.70, 0.45]); r = np.hypot(x, (z + 0.10) * 1.06); m, k = bricks(x, y, z, a * 0.92); red = ramp(0.25 + 0.55 * k + 0.12 * noise(x, y, z, 7, 3), (0, '#5a3a36'), (0.5, '#8d5f50'), (1, '#c0917a'))
        q.add(smax((r - R) * 0.86, y - 1.50, 0.14) + 0.016 * m + rough(x, y, z, 8, 1.2), red, rough=0.86); q.tint(m * 0.8, '#3a2826')
        q.add(smax(r - 1.10, np.abs(y - 0.03) - 0.11, 0.03) + rough(x, y, z, 9, 1.0), '#b9a698', 0.01, rough=0.88)
        # brow, eyes, muzzle
        u, s, n = frame((ax, y, z), (0.40, 1.21, 0.63), (0.60, 0.30, -0.46), (0.25, 0.55, 0.80)); q.add(smax(box(u, s, n, (0, 0, 0), (0.44, 0.125 + 0.03 * np.clip(u / 0.4, -1, 1), 0.120), 0.035), np.abs(s) + np.abs(n) - 0.200, 0.02) + rough(x, y, z, 4, 2.0) + 0.016 * cracks(x, y, z, 14, 2.0, 0.05), ramp(0.45 + 0.35 * noise(x, y, z, 4, 6), (0, '#3f343c'), (1, '#6d5d66')), 0.012, rough=0.6); q.add(ellip(ax, y, z, (0.36, 0.985, 0.76), (0.165, 0.100, 0.120)), lava(0.75 + 0.2 * noise(x, y, z, 6, 2)), 0.012, rough=0.3, glow=1.0); q.tint((ellip(ax, y, z, (0.33, 0.985, 0.87), (0.030, 0.095, 0.08)) < 0) * 1.0, '#2a0a06', glow=0.0)
        arch = np.where(y > 0.42, np.hypot(x / 1.30, y - 0.42), np.abs(x) / 1.30) - 0.36; q.add(smax(np.abs(arch) - 0.095, np.abs(z - 0.80) - 0.26, 0.04) + rough(x, y, z, 5, 1.0), '#54474e', 0.04, rough=0.6); q.add(ellip(ax, y, z, (0.15, 0.875, 1.05), (0.105, 0.085, 0.110)), '#54474e', 0.05, rough=0.6); q.cut(ellip(ax, y, z, (0.150, 0.885, 1.15), (0.038, 0.034, 0.05)), '#1c1016', 0.01)
        q.cut(np.maximum(arch + 0.075, 0.30 - z), '#ff7a1a', 0.02, glow=0.55); fire = (arch < -0.02) & (z < 0.62) & (z > 0.05); q.tint(fire * 1.0, lava(0.95 - 0.55 * np.clip(y / 0.8, 0, 1) + 0.25 * noise(x, y, z, 5, 9)), glow=1.0)
        q.add(smax(np.maximum(arch + 0.05, np.abs(z - 0.45) - 0.36), y - 0.13 - 0.05 * noise(x, y, z, 9, 4), 0.02), lava(0.70 + 0.35 * noise(x, y, z, 8, 5)), 0.02, rough=0.7, glow=1.0)
        for tx, L in ((0.10, 0.17), (0.235, 0.21), (0.365, 0.26)): q.add(cone(ax, y, z, (tx, 0.42 + math.sqrt(max(0.0, 0.40 ** 2 - (tx / 1.30) ** 2)) - 0.02, 0.98), (tx * 0.97, 0.42 + math.sqrt(max(0.0, 0.40 ** 2 - (tx / 1.30) ** 2)) - 0.02 - L, 1.03), 0.056, 0.008), '#fff0d0', 0.006, rough=0.4)
        for tx, L in ((0.17, 0.14), (0.31, 0.18)): q.add(cone(ax, y, z, (tx, 0.05, 1.02), (tx, 0.05 + L, 1.05), 0.052, 0.008), '#fff0d0', 0.006, rough=0.4)
        t = along(ax, y, z, [h[:3] for h in HORN]); q.add(thin(x, y, z) + 0.012 * np.sin(t * 70) * np.clip(1.15 - t, 0, 1), ramp(t, (0, '#7a6048'), (0.5, '#d9c39a'), (1, '#fff6e0')), 0.03, rough=0.5)
        # chimney, with an iron collar
        c = np.hypot(x, z + 0.42); q.add(smax(np.abs(c - 0.30 + 0.05 * (y - 1.3)) - 0.085, np.abs(y - 1.72) - 0.52, 0.03) + 0.010 * bricks(x, y, z, np.arctan2(x, z + 0.42) * 0.3, 0.16, 0.12)[0], ramp(0.3 + 0.5 * bricks(x, y, z, np.arctan2(x, z + 0.42) * 0.3, 0.16, 0.12)[1], (0, '#5a3a36'), (1, '#a87866')), 0.02, rough=0.86); q.add(smax(np.abs(c - 0.345) - 0.03, np.abs(y - 2.12) - 0.055, 0.012), '#4a4a58', 0.004, rough=0.4, metal=1.0); q.tint(sstep(1.95, 2.3, y) * (c < 0.24), '#1a1114')
        # bellows at its side
        u, v, w = x - 1.08, y - 0.36, z - 0.18; t = np.clip((w + 0.42) / 0.90, 0, 1); wd = 0.06 + 0.22 * np.sin(math.pi * (0.10 + 0.72 * t)); body = smax(np.abs(u) - wd, np.maximum(np.abs(v) - 0.03 - 0.20 * t, np.abs(w) - 0.42), 0.03) + 0.016 * np.abs(np.sin(v * 60)) * (t > 0.1); q.add(body, ramp(0.5 + 0.5 * np.sin(v * 60), (0, '#5a2a1c'), (1, '#b5683c')), 0.004, rough=0.7)
        for s in (-1, 1): q.add(smax(np.abs(u) - wd - 0.022, np.maximum(np.abs(v - s * (0.03 + 0.20 * t)) - 0.022, np.abs(w) - 0.44), 0.008), '#a86f40', 0.003, rough=0.6)
        q.add(cone(x, y, z, (1.08, 0.36, -0.22), (0.86, 0.34, -0.30), 0.045, 0.035), '#4a4a58', 0.01, rough=0.4, metal=1.0); return q
    return figure(build, 0.06, 0.55, thin)


@asset('hoard', (-1.10, -0.10, -0.95), (1.10, 1.24, 0.95), 1700, h=0.0125, px=512, squash=0.85, blur=0.7)
def _():
    """The treasure: a heap of coins with a chest, a crown, a cup and somebody's sword in it."""
    from scipy.spatial import cKDTree
    rng = np.random.default_rng(8); C = []
    for (ex, ey, ez), (ra, rb, rc), n in (((-0.10, -0.06, -0.05), (0.94, 0.56, 0.78), 430), ((0.48, -0.06, 0.22), (0.52, 0.30, 0.52), 150)):
        for i in range(n):
            h = 1 - (i + 0.5) / n * 0.98; a = i * 2.39996 + rng.uniform(-.25, .25); k = math.sqrt(max(0, 1 - h * h)); c = np.array([ex + ra * k * math.cos(a), ey + rb * h, ez + rc * k * math.sin(a)]); v = np.array([k * math.cos(a) / ra, h / rb, k * math.sin(a) / rc]); v = v / np.linalg.norm(v) + rng.normal(0, 0.36, 3); C.append((*c, *(v / np.linalg.norm(v)), rng.uniform(0.060, 0.074), rng.random()))
    C = np.array(C); tree = cKDTree(C[:, :3])

    def coins(x, y, z):   # each point only looks at the coins next to it
        d = np.full(np.shape(x), 9.0, F); tone = np.zeros(np.shape(x), F); m = np.abs(pile(x, y, z)) < 0.12
        if m.any():
            P = np.stack([x[m], y[m], z[m]], -1); _, I = tree.query(P, k=7, workers=1); b = np.full(len(P), 9.0); t = np.zeros(len(P))
            for j in range(7): q = C[I[:, j]]; v = P - q[:, :3]; h = (v * q[:, 3:6]).sum(-1); r = np.sqrt(np.maximum(0, (v * v).sum(-1) - h * h)); e = np.maximum(r - q[:, 6], np.abs(h) - 0.0125 - 0.005 * (r > q[:, 6] * 0.76)); k = e < b; b = np.where(k, e, b); t = np.where(k, q[:, 7], t)
            d[m] = b; tone[m] = t
        return d, tone

    def pile(x, y, z): return smin(ellip(x, y, z, (-0.10, -0.06, -0.05), (0.92, 0.545, 0.76)), ellip(x, y, z, (0.48, -0.06, 0.22), (0.50, 0.285, 0.50)), 0.06)

    def rods(x, y, z): return cone(x, y, z, (-0.42, 0.30, 0.10), (-0.62, 1.16, -0.06), 0.03, 0.03)

    def build(q):
        x, y, z = q.x, q.y, q.z; a, b = cells(x + 0.02 * noise(x, y, z, 5, 4), y * 1.6, z, 0.105, 5); e, tone = coins(x, y, z); g = pick(ramp(0.45 + 0.5 * tone + 0.15 * noise(x, y, z, 3.4, 6), (0, '#a8620c'), (0.5, '#ffb02a'), (1, '#fff0a0')), tone > 0.94, hexc('#d6e0ec')); G = dict(rough=0.29, metal=1.0); q.add(pile(x, y, z) + 0.022, '#9a5a10', **G); q.add(e, g, 0.002, **G); g = ramp(0.85 - 0.9 * np.clip(a - 0.40, 0, 0.5), (0, '#a8620c'), (0.5, '#ffb02a'), (1, '#fff0a0'))
        # the chest, half buried, its lid thrown back
        c, s = math.cos(0.45), math.sin(0.45); u, w = (x - 0.18) * c - (z + 0.28) * s, (z + 0.28) * c + (x - 0.18) * s; v = y - 0.50; wood = ramp(0.45 + 0.4 * noise(x * 0.4, y * 3, z, 6, 3), (0, '#4a261a'), (1, '#94572f')); ch = smax(np.abs(u) - 0.34, np.maximum(np.abs(w) - 0.22, np.abs(v) - 0.20), 0.015); q.add(ch, wood, 0.004, rough=0.7)
        lid = smax(np.hypot(w + 0.22, (v - 0.42) * 1.0) - 0.235, np.maximum(np.abs(u) - 0.345, w + 0.17), 0.012); q.add(lid, wood, 0.004, rough=0.7); bands = np.abs(np.abs(u) - 0.225) - 0.030; q.add(np.maximum(np.minimum(ch, lid) - 0.014, bands), '#c8812f', 0.002, rough=0.35, metal=1.0); q.add(np.maximum(ellip(u, v, w, (0, 0.17, 0.0), (0.30, 0.13, 0.185)) - 0.02 + 0.06 * np.minimum(a, 0.6), -9), g, 0.006, **G)
        # sword, cup, crown
        p0, p1 = np.array((-0.42, 0.30, 0.10)), np.array((-0.62, 1.16, -0.06)); L, S, N = frame((x, y, z), p0, p1 - p0, (0.25, 0, 1)); q.add(np.maximum(np.maximum(np.abs(S) * 0.75 + np.abs(N) * 1.4 - 0.052, L - 0.62), -L), '#cfd9e8', 0.002, rough=0.18, metal=1.0); q.add(smax(np.abs(L - 0.62) - 0.024, np.maximum(np.abs(S) - 0.165, np.abs(N) - 0.030), 0.012), '#f0b02e', 0.003, **G); q.add(np.maximum(np.hypot(S, N) - 0.028, np.abs(L - 0.73) - 0.10) + 0.004 * np.sin(L * 120), '#7a2030', 0.003, rough=0.6); q.add(ball(L, S, N, (0.855, 0, 0), 0.046), '#ff3a4a', 0.003, rough=0.1, glow=0.25)
        r = np.hypot(x - 0.62, z - 0.36); cup = np.interp(y, [0.18, 0.22, 0.25, 0.36, 0.42, 0.56], [0.12, 0.11, 0.030, 0.030, 0.10, 0.145]); k = smax(r - cup, np.abs(y - 0.37) - 0.19, 0.01) * 0.8; q.add(smax(k, -np.maximum(r - cup + 0.022, 0.44 - y), 0.004), '#f6bd3e', 0.004, **G)
        r = np.hypot(x + 0.36, z - 0.52); an = np.arctan2(z - 0.52, x + 0.36); top = 0.36 + 0.090 * np.abs(((an / (2 * math.pi) * 7) % 1) * 2 - 1) ** 1.2; q.add(smax(np.abs(r - 0.172 - 0.12 * (y - 0.25)) - 0.017, np.maximum(y - top, 0.18 - y), 0.006), '#ffc845', 0.003, **G); q.add(np.hypot(r - 0.176, y - 0.225) - 0.022, '#ffe08a', 0.003, **G)
        kk = np.round(an / (2 * math.pi) * 7) / 7 * 2 * math.pi; q.add(np.sqrt((x + 0.36 - np.cos(kk) * 0.198) ** 2 + (z - 0.52 - np.sin(kk) * 0.198) ** 2 + (y - 0.275) ** 2) - 0.027, '#ff2f4a', 0.002, rough=0.1, glow=0.2)
        for (gx, gy, gz), gr, gc in (((-0.02, 0.435, 0.42), 0.075, '#2ad0a0'), ((0.86, 0.14, 0.44), 0.070, '#ff3050'), ((0.32, 0.20, 0.72), 0.062, '#5a8aff'), ((-0.74, 0.28, 0.30), 0.068, '#5a8aff'), ((-0.10, 0.23, 0.72), 0.050, '#ff3050')): h = np.abs(x - gx) + np.abs(z - gz); q.add(np.maximum(np.maximum(np.abs(x - gx), np.abs(z - gz)) * 0.72 + h * 0.36 - gr, np.maximum(np.abs(x - gx), np.abs(z - gz)) * 0.6 + np.abs(y - gy) * 0.9 - gr * 0.8) * 0.8, gc, 0.002, rough=0.08, glow=0.18)
        return q
    return figure(build, 0.05, 0.75, rods)


@asset('brazier', (-0.38, -0.06, -0.38), (0.38, 1.16, 0.38), 640, h=0.0085, px=256, squash=0.95, blur=0.7)
def _():
    """A bronze fire bowl held up by three claws."""
    LEG = [(0.27, 0.0, 0, 0.038), (0.20, 0.10, 0, 0.034), (0.115, 0.40, 0, 0.032), (0.135, 0.62, 0, 0.034), (0.255, 0.82, 0, 0.032), (0.300, 0.96, 0, 0.028), (0.262, 1.10, 0, 0.006)]

    def legs(x, y, z):
        d = np.full(np.shape(x), 9.0, F)
        for i in range(3): a = i * 2.0944 + math.pi / 2; u, v = x * math.cos(a) + z * math.sin(a), z * math.cos(a) - x * math.sin(a); d = np.minimum(d, path(u, y, v, LEG, 0.02))
        return d

    def build(q):
        x, y, z = q.x, q.y, q.z; r = np.hypot(x, z); q.add(smax(six(x, z) - 0.335, np.abs(y - 0.0) - 0.055, 0.018) + rough(x, y, z, 4, 0.7), '#b9a698', rough=0.88); q.add(legs(x, y, z), ramp(0.35 + 0.4 * noise(x, y, z, 7, 3) + 0.3 * (y - 0.4), (0, '#241c2e'), (0.6, '#4d4060'), (1, '#8a78a4')), 0.008, rough=0.2)
        q.add(smax(ellip(x, y, z, (0, 0.900, 0), (0.272, 0.235, 0.272)), y - 0.900, 0.012), '#b9752f', 0.006, rough=0.35, metal=1.0); q.add(np.hypot(r - 0.268, y - 0.900) - 0.026, '#ffd08a', 0.004, rough=0.28, metal=1.0); q.add(np.hypot(np.hypot(x, z) - 0.135, y - 0.44) - 0.022, '#b9752f', 0.006, rough=0.35, metal=1.0); q.cut(ellip(x, y, z, (0, 0.950, 0), (0.232, 0.120, 0.232)), None, 0.008)
        q.add(ellip(x, y, z, (0, 0.850, 0), (0.232, 0.060, 0.232)) + 0.030 * noise(x, y, z, 13, 6), lava(0.55 + 0.5 * noise(x, y, z, 11, 8)), 0.004, rough=0.8, glow=0.95); return q
    return figure(build, 0.06, 0.6, legs)


@asset('crucible', (-0.42, -0.06, -0.42), (0.42, 0.74, 0.42), 420, h=0.0075, px=256, squash=0.95, blur=0.8)
def _():
    """An iron pot of molten metal."""
    def build(q):
        x, y, z = q.x, q.y, q.z; r = np.hypot(x, z); q.add(smax(ellip(x, y, z, (0, 0.30, 0), (0.335, 0.330, 0.335)), y - 0.520, 0.014) + 0.006 * noise(x, y, z, 9, 3), ramp(0.4 + 0.3 * noise(x, y, z, 6, 4) + 0.4 * (y - 0.3), (0, '#2a2832'), (0.6, '#565666'), (1, '#9a9cae')), rough=0.45, metal=1.0)
        q.add(np.hypot(r - 0.262, y - 0.525) - 0.036, '#7d8092', 0.010, rough=0.4, metal=1.0); q.cut(np.maximum(r - 0.228, 0.42 - y), None, 0.01); q.add(np.maximum(r - 0.236, np.abs(y - 0.455) - 0.03), lava(0.82 + 0.25 * noise(x, y, z, 6, 7)), 0.002, rough=0.25, glow=1.0)
        q.add(np.hypot(np.hypot(np.abs(x) - 0.345, y - 0.42) - 0.060, z) - 0.018, '#b9752f', 0.004, rough=0.35, metal=1.0)
        for i in range(3): a = i * 2.0944 + 0.5; q.add(cone(x, y, z, (math.cos(a) * 0.20, 0.10, math.sin(a) * 0.20), (math.cos(a) * 0.27, -0.05, math.sin(a) * 0.27), 0.045, 0.040), '#565666', 0.01, rough=0.45, metal=1.0)
        return q
    return figure(build, 0.05, 0.6)


@asset('snag', (-0.76, -0.10, -0.62), (0.76, 1.96, 0.62), 560, h=0.0115, px=256, squash=0.9, blur=0.7)
def _():
    """What the fire left of a tree: still glowing in its cracks."""
    T = curve([(0.0, -0.10, 0.0, 0.170), (0.02, 0.22, 0.02, 0.120), (-0.05, 0.62, 0.0, 0.100), (0.04, 1.00, -0.03, 0.080), (-0.03, 1.40, 0.0, 0.052), (0.05, 1.86, 0.03, 0.012)], 12)
    B = [curve(c, 6) for c in ([(-0.04, 0.70, 0.0, 0.062), (-0.30, 0.90, 0.10, 0.044), (-0.44, 1.22, 0.06, 0.028), (-0.66, 1.42, 0.12, 0.006)], [(0.02, 0.92, -0.02, 0.058), (0.26, 1.06, -0.10, 0.042), (0.44, 1.36, -0.08, 0.026), (0.50, 1.66, -0.16, 0.006)], [(-0.02, 1.22, 0.0, 0.042), (-0.16, 1.40, -0.16, 0.028), (-0.18, 1.66, -0.30, 0.006)],
        [(0.0, 0.50, 0.02, 0.050), (0.14, 0.62, 0.22, 0.034), (0.20, 0.86, 0.40, 0.006)], [(-0.36, 1.02, 0.09, 0.032), (-0.56, 1.02, 0.24, 0.006)], [(0.36, 1.20, -0.09, 0.030), (0.62, 1.26, 0.02, 0.006)])]
    R = [[(0, 0.06, 0, 0.09), (math.cos(a) * 0.24, -0.01, math.sin(a) * 0.24, 0.055), (math.cos(a + .3) * 0.42, -0.07, math.sin(a + .3) * 0.42, 0.018)] for a in (0.4, 1.7, 2.9, 4.1, 5.3)]

    def thin(x, y, z):
        d = path(x, y, z, B[0], 0.02)
        for b in B[1:]: d = np.minimum(d, path(x, y, z, b, 0.02))
        return np.minimum(d, path(x, y, z, T, 0.02))

    def sdf(x, y, z):
        d = thin(x, y, z)
        for r in R: d = smin(d, path(x, y, z, r, 0.03), 0.05)
        m = np.abs(d) < 0.08
        if m.any(): X, Y, Z = x[m], y[m], z[m]; d = np.array(d); d[m] += 0.010 * np.sin(np.arctan2(Z, X) * 7 + 5 * noise(X, Y, Z, 2.2, 3)) * (Y < 1.2) + 0.018 * cracks(X, Y * 0.45, Z, 5, 4.2, 0.09) * (Y < 1.3)
        return d
    sdf.thin = thin

    def color(p):
        x, y, z = p['x'], p['y'], p['z']; t = 0.40 + 0.3 * noise(x, y * 0.4, z, 7, 3) + 0.15 * p['ny']; c = mix(ramp(t, (0, '#1d1618'), (0.5, '#3d3032'), (1, '#6a5652')), '#a08a7c', 0.6 * p['edge']); w = cracks(x, y * 0.45, z, 5, 4.2, 0.11) * (y < 1.3) * sstep(-0.35, 0.15, noise(x, y, z, 1.4, 9)); return mat(occlude(c, p['ao'], DUSK), 0.8) * (1 - w[:, None]) + molten(0.75 * w) * w[:, None]
    return sdf, color


@asset('vent', (-0.94, -0.10, -0.94), (0.94, 0.92, 0.94), 760, h=0.0125, px=256, squash=0.85, blur=0.8)
def _():
    """A hill of slag that spits lava: runnels of it down the sides."""
    RUN = [(0.5, 0.95), (1.75, 0.62), (2.9, 0.80), (4.35, 1.0), (5.5, 0.55)]

    def run(x, y, z):   # 1 in the middle of a runnel
        a, r = np.arctan2(z, x), np.hypot(x, z); w = np.zeros(np.shape(x), F)
        for t, far in RUN: b = t + 0.22 * np.sin(r * 9 + t * 5); e = np.abs((a - b + math.pi) % (2 * math.pi) - math.pi) * np.maximum(r, 0.12); w = np.maximum(w, (1 - sstep(0.030, 0.072, e)) * (1 - sstep(far * 0.80, far * 0.86, r)))
        return w

    def sdf(x, y, z):
        r, a = np.hypot(x, z), np.arctan2(z, x); R = np.interp(y, [-0.10, 0.02, 0.22, 0.50, 0.74, 0.80], [0.98, 0.84, 0.60, 0.40, 0.285, 0.27]) + 0.045 * np.sin(a * 5 + 3 * noise(x, y, z, 1.6, 3)) * (1 - 0.6 * np.clip(y / 0.8, 0, 1)); d = smax((r - R) * 0.72, y - 0.76 - 0.05 * np.sin(a * 3 + 1), 0.05); m = np.abs(d) < 0.10
        if m.any(): X, Y, Z = x[m], y[m], z[m]; d = np.array(d); d[m] += 0.030 * noise(X, Y, Z, 4.5, 6) + 0.014 * noise(X, Y, Z, 12, 7) + 0.022 * run(X, Y, Z)
        return smax(d, -np.maximum(r - 0.185 - 0.10 * np.clip((y - 0.5) / 0.3, 0, 1), 0.58 - y), 0.03)

    def color(p):
        x, y, z = p['x'], p['y'], p['z']; r = np.hypot(x, z); o = basalt(p, 13, 0.0, 0.9); w = np.maximum(run(x, y, z), (r < 0.21) & (y < 0.66)); glow = (1 - sstep(0.24, 0.36, r)) * 0.6 * (y > 0.6); w = np.maximum(w, glow * 0.5); return o * (1 - w[:, None]) + molten(w * (0.95 - 0.55 * np.clip(r / 0.9, 0, 1)) + 0.15 * noise(x, y, z, 9, 3)) * w[:, None]
    return sdf, color


# ---------------------------------------------------------------- pack: atlases + geometry module
def pack():
    """Like the snow's: s (2048, normals and finish at half size) for the scenery, d (1024) for what the per-frame layer draws too."""
    from clay import squeeze
    fk.pack('volcano', squeeze, 82)


if __name__ == '__main__':
    cmd, args = (sys.argv[1] if len(sys.argv) > 1 else 'names'), sys.argv[2:]
    if cmd == 'names': print(' '.join(ASSETS))
    elif cmd == 'preview': fk.preview(args[0], args[1:], ground=(0.10, 0.07, 0.07), turn=float(os.environ.get('TURN', 0)), far=float(os.environ.get('FAR', 1)), elev=float(os.environ.get('ELEV', 54)))
    elif cmd == 'bake':
        for n in args: fk.bake(n)
    elif cmd == 'pack': pack()
