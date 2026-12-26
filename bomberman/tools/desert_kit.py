"""Bomblast · desert kit (world 2).

Sculpts the desert's props with the forest's workshop (forest_kit.py: signed-distance fields → Blender decimates,
unwraps and bakes). Everything is generated here; no external assets.

  python3 desert_kit.py preview out.png name [name...]   quick Cycles render of the high-poly sculpts
  python3 desert_kit.py bake name [name...]              low-poly + textures into $DESERT_CACHE (one process each)
  python3 desert_kit.py pack                             atlas + geometry into ../models/ (what the game loads)
  python3 desert_kit.py names

Game space: x right, y up, z toward the camera; one unit per tile, floor at y = 0.
"""
import base64, json, math, os, sys
import numpy as np
import forest_kit as fk
from forest_kit import (F, asset, ball, bleed, box, cells, chip, cone, cracks, crag, ellip, fbm, frame, hexc, mix, noise, occlude, poly2, ramp, rough,
                        scoops, seg2, smax, smin, sstep, torus, vesica)

HERE = os.path.dirname(os.path.abspath(__file__))
fk.ASSETS.clear(); ASSETS = fk.ASSETS
fk.CACHE = CACHE = os.environ.get('DESERT_CACHE', os.path.join(HERE, '.cache', 'desert'))
OUT = fk.OUT
WARM = (0.50, 0.34, 0.29)          # what a shadowed crease in the sandstone tends to


# ---------------------------------------------------------------- materials (colours painted on the sculpts)
def sandstone(p, seed, tone=0.0, bed=0.05, dusty=1.0):
    """Warm layered stone: pale worn edges, rust patches, sand clinging to the foot."""
    x, y, z = p['x'], p['y'], p['z']
    t = 0.52 + tone + 0.26 * fbm(x, y, z, 2.4, seed + 20) + 0.08 * noise(x, y, z, 19, seed + 21) + bed * np.sin(y * 52 + 2.5 * noise(x, y, z, 2.0, seed + 24))
    c = ramp(t, (0, '#a9743f'), (0.4, '#d6a566'), (0.75, '#edcd97'), (1, '#fae8c4'))
    c = mix(c, '#cc7d50', 0.34 * sstep(0.15, 0.9, noise(x, y, z, 1.7, seed + 22)))
    c = mix(c, '#fff4dc', 0.75 * p['edge'] ** 1.2)
    c = mix(c, '#7d4d2b', 0.62 * p['cav'])
    c = mix(c, '#e6b873', dusty * 0.55 * (1 - sstep(0.0, 0.17, y)))
    return occlude(c, p['ao'], WARM)


def glaze(p, seed, dark='#0b5f6c', mid='#1c9f9d', light='#7fe6d3', size=0.07):
    """Old faience: glassy blue-green with a fine crackle."""
    x, y, z = p['x'], p['y'], p['z']
    a, b = cells(x, y, z, size, seed)
    c = ramp(0.42 + 0.34 * noise(x, y, z, 5, seed) + 0.55 * p['edge'], (0, dark), (0.5, mid), (1, light))
    c = mix(c, dark, 0.55 * (1 - sstep(0.0, 0.10, b - a)))
    return occlude(c, p['ao'], (0.25, 0.36, 0.42))


def gold(p, seed):
    c = ramp(0.40 + 0.55 * p['edge'] + 0.22 * p['ny'] + 0.14 * noise(p['x'], p['y'], p['z'], 9, seed), (0, '#8a5312'), (0.5, '#e0a02c'), (1, '#ffe596'))
    return occlude(mix(c, '#6d3d10', 0.5 * p['cav']), p['ao'], (0.52, 0.32, 0.18))


def timber(p, grain, tone=0.0):
    """Sun-dried planks."""
    c = ramp(0.40 + 0.34 * grain + tone + 0.35 * p['edge'], (0, '#4a2712'), (0.4, '#8f5429'), (0.72, '#bf7f45'), (1, '#e9b67c'))
    return occlude(mix(c, '#331a0b', 0.55 * p['cav']), p['ao'], (0.40, 0.27, 0.24))


def strands(x, z, seed):
    """Loose straw seen from above: 0 in the gaps, 1 on a stalk."""
    s = np.full(np.shape(x), -1.0, F)
    for k, a in enumerate((0.35, 1.45, 2.55, 0.95)):
        u, v = x * math.cos(a) + z * math.sin(a), z * math.cos(a) - x * math.sin(a)
        s = np.maximum(s, noise(u * 24, v * 2.6, 0 * u + k, 1.0, seed + k * 5) - 0.10 * k)
    return np.clip(s, 0, 1)


def straw_color(p, seed):
    s = strands(p['x'], p['z'], seed)
    return occlude(ramp(0.12 + 0.95 * s, (0, '#8a5a1c'), (0.45, '#d9a840'), (1, '#ffeaa6')), p['ao'], (0.48, 0.33, 0.20))


def pick(c, where, other):
    return np.where(np.asarray(where)[..., None], other, c)


# ---------------------------------------------------------------- posts of the arena
POST_Y = [-0.2, 0.072, 0.096, 0.425, 0.440, 0.452, 0.466, 0.478, 0.500, 0.522, 0.542, 0.556, 0.70]
POST_W = [0.458, 0.458, 0.432, 0.386, 0.404, 0.408, 0.402, 0.384, 0.394, 0.416, 0.446, 0.456, 0.456]


def square(x, z, w, r):
    a, b = np.abs(x) - w + r, np.abs(z) - w + r
    return np.hypot(np.maximum(a, 0), np.maximum(b, 0)) + np.minimum(np.maximum(a, b), 0) - r


def make_post(seed, sign, inlay=1.0):
    """A temple post: battered sides with a reeded panel, a roll and a flaring cornice; a glazed seal on top.
    sign(x, z) → (distance to the raised emblem, distance to its gilded part)."""
    rng = np.random.default_rng(seed); top = 0.62
    sc = scoops(rng, (0, 0.575, 0), (0.455, 0.045, 0.455), 13, (0.016, 0.046), (0.06, 0.17)) + scoops(rng, (0, 0.03, 0), (0.455, 0.045, 0.455), 7, (0.015, 0.04), (0.06, 0.15))
    R = 0.318

    def base(x, y, z):
        w = np.interp(y, POST_Y, POST_W).astype(F)
        d = smax(square(x, z, w, 0.035) * 0.86, y - top, 0.022)
        for a, b in ((x, z), (z, x)):                                                       # reeded panels with a lozenge
            wall = np.interp(y, POST_Y, POST_W) - np.abs(b)
            reeds = np.abs((a / 0.092 + 0.5) % 1 - 0.5) * 0.092 - 0.030
            pn = smax(np.maximum(np.abs(a) - 0.265, np.abs(y - 0.265) - 0.118), reeds, 0.008)
            loz = np.abs(a) * 0.92 + np.abs(y - 0.265) * 1.1 - 0.098
            d = smax(d, -np.maximum(smax(pn, -loz, 0.008), wall - 0.020), 0.007)
        rho = np.hypot(x, z)
        em, _ = sign(x, z)
        d = smax(d, -np.maximum(smax(rho - R, -em, 0.008), top - 0.026 - y), 0.006)          # sunken seal, raised emblem
        d = smax(d, -np.maximum(np.abs(square(x, z, 0.402, 0.05)) - 0.009, top - 0.014 - y), 0.006)
        d = chip(d, x, y, z, sc)
        return d + rough(x, y, z, seed, 0.8) + 0.015 * cracks(x, y, z, seed + 30)

    def color(p):
        x, y, z = p['x'], p['y'], p['z']
        c = sandstone(p, seed)
        rho = np.hypot(x, z); em, au = sign(x, z)
        worn = sstep(-0.15, 0.35, noise(x, y, z, 3.6, seed + 50) + 0.45 * inlay)
        up = (y > top - 0.05) & (p['ny'] > 0.25)
        c = np.where((y > top - 0.05)[..., None] & (rho < R + 0.02)[..., None], mix(c, glaze(p, seed), worn * sstep(0.003, 0.011, em) * sstep(0.009, 0.017, top - y)), c)
        c = np.where(up[..., None], mix(c, gold(p, seed), (1 - sstep(-0.004, 0.004, au)) * sstep(-0.35, 0.2, noise(x, y, z, 5, seed + 52) + 0.35)), c)
        for a, b in ((x, z), (z, x)):
            loz = np.abs(a) * 0.92 + np.abs(y - 0.265) * 1.1 - 0.084
            c = np.where(((loz < 0) & (np.abs(b) > 0.37))[..., None], mix(c, glaze(p, seed), 0.9 * worn), c)
        return c
    return base, color


def sun_sign(x, z):
    rho, th = np.hypot(x, z), np.arctan2(z, x)
    k = th * 14 / (2 * np.pi); i = np.round(k); off = np.abs(k - i) * 2 * np.pi / 14 * rho
    L = np.where(np.mod(i, 2) == 0, 0.283, 0.222)
    ray = np.maximum(off - 0.034 * np.clip((L - rho) / (L - 0.105), 0, 1), np.maximum(0.122 - rho, rho - L))
    disc = rho - 0.098
    return np.minimum(disc, ray), disc


def scarab_sign(x, z):
    ax = np.abs(x)
    wing = ellip2(ax, z, (0.0, 0.055), (0.118, 0.158)); chest = ellip2(ax, z, (0, -0.088), (0.100, 0.056)); head = ellip2(ax, z, (0, -0.150), (0.056, 0.040))
    legs = np.full(x.shape, 9.0, F)
    for a, b, c in (((0.085, -0.09), (0.178, -0.135), (0.150, -0.225)), ((0.105, 0.03), (0.205, 0.015), (0.232, 0.075)), ((0.095, 0.12), (0.178, 0.150), (0.170, 0.232))):
        legs = np.minimum(legs, np.minimum(seg2(ax, z, a, b), seg2(ax, z, b, c)) - 0.0135)
    body = np.minimum(np.minimum(wing, chest), head)
    body = smax(body, -np.maximum(ax - 0.0055, -0.028 - z), 0.004)                          # wing cases part down the middle
    body = smax(body, -(np.abs(z + 0.036 + 0.9 * x * x) - 0.0065), 0.004)
    orb = np.hypot(x, z + 0.236) - 0.050
    return np.minimum(np.minimum(body, legs), orb), orb


def ellip2(u, v, c, r):
    a, b = (u - c[0]) / r[0], (v - c[1]) / r[1]
    k0 = np.sqrt(a * a + b * b); k1 = np.sqrt((a / r[0]) ** 2 + (b / r[1]) ** 2)
    return k0 * (k0 - 1) / np.maximum(k1, 1e-6)


def lotus_sign(x, z):
    d = np.full(x.shape, 9.0, F); base = (0.0, 0.115)
    for i, (an, half, wid) in enumerate(((-78, 0.105, 0.036), (78, 0.105, 0.036), (-50, 0.140, 0.046), (50, 0.140, 0.046), (-25, 0.158, 0.048), (25, 0.158, 0.048), (0, 0.172, 0.052))):
        a = math.radians(an); dx, dz = math.sin(a), -math.cos(a)
        u, v = (x - base[0]) * dx + (z - base[1]) * dz - half, (x - base[0]) * -dz + (z - base[1]) * dx
        pet = vesica(u, v, half, wid)
        d = np.minimum(smax(d, 0.008 - pet, 0.003), pet)
    core = np.hypot(x, (z - 0.118) * 1.25) - 0.046
    d = np.minimum(d, np.minimum(core, seg2(x, z, (0, 0.13), (0, 0.262)) - 0.013))
    for s in (-1, 1):
        d = np.minimum(d, seg2(x, z, (0, 0.215), (s * 0.115, 0.170)) - 0.010)
        d = np.minimum(d, vesica((x - s * 0.150) * s * 0.80 - (z - 0.152) * 0.60, (x - s * 0.150) * s * 0.60 + (z - 0.152) * 0.80, 0.055, 0.025))
    return d, core


POST = ((-0.52, -0.06, -0.52), (0.52, 0.72, 0.52))


@asset('pillarA', *POST, 1000, sheet='d')
def _():
    return make_post(3, sun_sign)


@asset('pillarB', *POST, 1000)
def _():
    return make_post(9, scarab_sign)


@asset('pillarC', *POST, 1000)
def _():
    return make_post(16, lotus_sign)


# ---------------------------------------------------------------- pottery
def profile(pts, n=26):
    """A smooth outline through (radius, height) points."""
    from scipy.interpolate import PchipInterpolator
    p = np.array(pts, float); t = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p, axis=0).T))]); u = np.linspace(0, t[-1], n)
    return list(zip(PchipInterpolator(t, p[:, 0])(u), PchipInterpolator(t, p[:, 1])(u)))


# outline of the outside (from foot to lip), then the hollow mouth back to the axis
INNER = {'a': ([0.76, 0.80, 0.90, 1.0], [0.30, 0.30, 0.32, 0.44]), 'b': ([0.72, 0.78, 0.92, 1.0], [0.52, 0.52, 0.54, 0.66]), 'f': ([0.76, 0.80, 0.92, 1.0], [0.22, 0.22, 0.24, 0.36])}   # radius of the mouth by height
AMPHORA = profile([(0.42, 0), (0.62, 0.10), (0.98, 0.36), (1.0, 0.50), (0.80, 0.70), (0.47, 0.83), (0.42, 0.90), (0.56, 0.97), (0.58, 1.0)]) + [(0.44, 1.0), (0.32, 0.90), (0.30, 0.80), (0, 0.78)]
BOWL = profile([(0.50, 0), (0.80, 0.14), (1.0, 0.42), (0.96, 0.66), (0.74, 0.84), (0.66, 0.90), (0.80, 0.98), (0.80, 1.0)]) + [(0.66, 1.0), (0.54, 0.92), (0.52, 0.78), (0, 0.74)]
FLASK = profile([(0.50, 0), (0.86, 0.12), (1.0, 0.30), (0.88, 0.48), (0.46, 0.64), (0.34, 0.74), (0.34, 0.88), (0.52, 0.98), (0.52, 1.0)]) + [(0.36, 1.0), (0.24, 0.92), (0.22, 0.80), (0, 0.78)]


def pot(x, y, z, c, r, h, shape):
    """Distance to a pot standing at c; also how far up (0..1) and out (0..1) each point is."""
    rho = np.hypot(x - c[0], z - c[2]); v = y - c[1]
    pts = [(0.0, 0.0)] + [(a * r, b * h) for a, b in shape]
    return poly2(rho, v, pts) - 0.004, v / h, rho / r


CLAY = ((0, '#7e2f18'), (0.35, '#b34d2a'), (0.7, '#d9763f'), (1, '#f7ab6c'))


def pot_color(p, c, v, out, style, seed, shape=None):
    """Hand-painted earthenware. Styles: 0 terracotta with a cream zigzag, 1 blue-green glaze, 2 cream slip with rust waves, 3 dark clay with dots."""
    x, y, z = p['x'], p['y'], p['z']
    th = np.arctan2(z - c[2], x - c[0]); n = noise(x, y, z, 7, seed)
    turn = 0.03 * np.sin(v * 150)                                                                  # the potter's fingers
    clay = ramp(0.46 + 0.20 * n + turn + 0.35 * p['edge'] - 0.25 * p['cav'], *CLAY)
    line = lambda at, w: 1 - sstep(w * 0.55, w, np.abs(v - at))
    zig = lambda at, amp, k, w: 1 - sstep(w * 0.55, w, np.abs(v - at - amp * (2 * np.abs((th * k / (2 * np.pi)) % 1 - 0.5) * 2 - 1)))
    cream, blue, ink = '#fbe9c2', '#1b9a9c', '#4a1f16'
    if style == 0:
        q = mix(clay, cream, (np.abs(v - 0.47) < 0.13) * 0.95); q = mix(q, '#b5422a', zig(0.47, 0.062, 11, 0.034)); q = mix(q, blue, np.maximum(line(0.335, 0.030), line(0.605, 0.030)))
    elif style == 1:
        q = glaze(p, seed, size=0.10); q = mix(q, '#f0bf55', np.maximum(line(0.60, 0.028), line(0.31, 0.022))); q = mix(q, cream, zig(0.455, 0.05, 9, 0.028))
        q = mix(q, clay, sstep(0.0, 0.05, 0.16 + 0.05 * noise(th, 0 * v, 0 * v, 1.6, seed) - v))              # bare clay below the dripping glaze
    elif style == 2:
        q = ramp(0.55 + 0.25 * n + turn + 0.3 * p['edge'], (0, '#c79a63'), (0.5, '#efd5a2'), (1, '#fff3d6')); q = mix(q, '#b8482c', np.maximum(zig(0.52, 0.035, 14, 0.026), zig(0.40, 0.035, 14, 0.026))); q = mix(q, ink, np.maximum(line(0.62, 0.02), line(0.30, 0.02)))
    else:
        q = ramp(0.45 + 0.2 * n + turn + 0.4 * p['edge'], (0, '#33233f'), (0.5, '#5a4270'), (1, '#a78bbd')); dots = np.hypot(((th * 10 / (2 * np.pi)) % 1 - 0.5) * 0.62, v - 0.46)
        q = mix(q, '#f3c55e', np.maximum(1 - sstep(0.055, 0.075, dots), np.maximum(line(0.31, 0.024), line(0.61, 0.024))))
    vs, rs = INNER['b' if shape is BOWL else 'f' if shape is FLASK else 'a']
    inside = (v > 0.70) * (1 - sstep(0.03, 0.06, out - np.interp(v, vs, rs))) * (1 - 0.8 * sstep(0.90, 0.99, v))
    q = mix(q, '#2a120c', inside)                                                                   # the dark inside
    return occlude(q, p['ao'], (0.44, 0.26, 0.26))


# ---------------------------------------------------------------- merchants' crates: the breakable block
def weathered(x, y, z, axis, seed):
    """Wood grain along an axis: 0 in the grooves, 1 on the ridges."""
    q = [x * 9, y * 9, z * 9]; q[axis] = q[axis] * 0.10
    return sstep(0.02, 0.50, np.abs(noise(q[0], q[1], q[2], 1.6, seed) + 0.5 * noise(q[0], q[1], q[2], 3.7, seed + 2)))


def make_crate(seed, load, load_color):
    """Rough boards nailed round four stout corners, packed with straw and goods."""
    rng = np.random.default_rng(seed); boards = []
    for side in range(4):
        for y0, y1 in ((0.022, 0.158), (0.190, 0.326)):
            boards.append((side, (y0 + y1) / 2 + rng.uniform(-0.008, 0.008), (y1 - y0) / 2, rng.uniform(-0.030, 0.030), rng.uniform(-0.16, 0.16), int(rng.integers(1, 80))))
    H = [rng.uniform(0.37, 0.405) for _ in range(4)]

    def wood(x, y, z):
        best = np.full(np.shape(x), 9.0, F); grain = np.zeros(np.shape(x), F); tone = np.zeros(np.shape(x), F); nail = np.zeros(np.shape(x), bool)
        for side, yc, hh, tilt, tn, sd in boards:
            a, b = (x, z) if side < 2 else (z, x); s = 1 if side % 2 == 0 else -1
            yy = y - yc - tilt * a; bb = b * s - 0.414
            d = box(a, yy, bb, (0, 0, 0), (0.425, hh, 0.021), 0.010)
            near = d < 0.06; g = np.zeros_like(d)
            if near.any(): g[near] = weathered(x[near], y[near], z[near], 0 if side < 2 else 2, sd); d[near] -= 0.006 * (g[near] - 0.55)
            w = d < best; best = np.minimum(best, d); grain[w] = g[w]; tone[w] = tn; nail[w] = False
        for i, (sx, sz) in enumerate(((-1, -1), (1, -1), (-1, 1), (1, 1))):
            px, pz = x - sx * 0.412, z - sz * 0.412
            d = box(px, y, pz, (0, (H[i] - 0.05) / 2, 0), (0.041, (H[i] + 0.05) / 2, 0.041), 0.012)
            near = d < 0.06; g = np.zeros_like(d)
            if near.any(): g[near] = weathered(x[near], y[near], z[near], 1, seed + i); d[near] -= 0.005 * (g[near] - 0.55)
            w = d < best; best = np.minimum(best, d); grain[w] = g[w]; tone[w] = 0.10; nail[w] = False
            for yy in (0.09, 0.258):
                for d in (ball(px, y, pz, (0.0, yy, sz * 0.040), 0.0150), ball(px, y, pz, (sx * 0.040, yy, 0.0), 0.0150)):
                    w = d < best; best = np.minimum(best, d); nail[w] = True
        return best, grain, tone, nail

    def straw(x, y, z):
        h = 0.262 + 0.032 * noise(x, 0 * y, z, 3.4, seed) + 0.026 * strands(x, z, seed)
        return smax((y - h) * 0.8, np.maximum(np.abs(x), np.abs(z)) - 0.405, 0.01)

    def sdf(x, y, z):
        return np.minimum(np.minimum(wood(x, y, z)[0], straw(x, y, z)), load(x, y, z)[0])

    def color(p):
        x, y, z = p['x'], p['y'], p['z']
        w, g, tn, nail = wood(x, y, z); st = straw(x, y, z); ld = load(x, y, z)
        c = pick(timber(p, g, tn), nail, occlude(ramp(0.4 + 0.5 * p['ny'] + 0.4 * p['edge'], (0, '#2b2320'), (1, '#8d7a68')), p['ao'], (0.4, 0.3, 0.3)))
        c = pick(c, st < w, straw_color(p, seed))
        return pick(c, ld[0] < np.minimum(w, st), load_color(p, ld))
    return sdf, color


def pots_load(seed, spec):
    """spec: (x, y, z, radius, height, outline, style)"""
    def load(x, y, z):
        best = np.full(np.shape(x), 9.0, F); idx = np.zeros(np.shape(x), np.int32); v = np.zeros(np.shape(x), F); o = np.zeros(np.shape(x), F)
        for i, (cx, cy, cz, r, h, shape, _) in enumerate(spec):
            d, vi, oi = pot(x, y, z, (cx, cy, cz), r, h, shape)
            w = d < best; best = np.minimum(best, d); idx[w] = i; v[w] = vi[w]; o[w] = oi[w]
        return best, idx, v, o

    def color(p, ld):
        _, idx, v, o = ld; c = np.zeros((*idx.shape, 3), F)
        for i, (cx, cy, cz, r, h, shape, style) in enumerate(spec):
            c = pick(c, idx == i, pot_color(p, (cx, cy, cz), v, o, style, seed + i * 5, shape))
        return c
    return load, color


@asset('crateA', (-0.52, -0.06, -0.52), (0.52, 0.80, 0.52), 1250, sheet='d', blur=1.1)
def _():
    return make_crate(5, *pots_load(7, [(-0.175, 0.06, -0.165, 0.212, 0.62, AMPHORA, 0), (0.215, 0.10, -0.185, 0.170, 0.50, FLASK, 1), (0.180, 0.10, 0.195, 0.196, 0.36, BOWL, 2), (-0.205, 0.12, 0.215, 0.158, 0.34, AMPHORA, 3)]))


SPICES = (('#7a2c06', '#d8740f', '#ffb52e', '#ffe07a'), ('#5c0d0a', '#b3211a', '#e2432b', '#ff8a5c'), ('#0d4a52', '#168a8c', '#35bdb0', '#a8f0dc'), ('#5a2a4a', '#a8436f', '#dc6b93', '#ffb3c4'))


@asset('crateB', (-0.52, -0.06, -0.52), (0.52, 0.72, 0.52), 1150, sheet='d', blur=1.1)
def _():
    """Four sacks of spice, heaped to a point."""
    sacks = [(-0.195, -0.190, 0.196, 0.445, 0.615), (0.200, -0.200, 0.190, 0.425, 0.590), (0.190, 0.195, 0.198, 0.400, 0.560), (-0.205, 0.200, 0.188, 0.385, 0.545)]

    def load(x, y, z):
        best = np.full(np.shape(x), 9.0, F); idx = np.zeros(np.shape(x), np.int32); part = np.zeros(np.shape(x), np.int32)
        for i, (cx, cz, r, rim, top) in enumerate(sacks):
            rho, th = np.hypot(x - cx, z - cz), np.arctan2(z - cz, x - cx)
            fold = 0.007 * np.sin(th * 7 + i) + 0.0025 * np.sin(th * 15 + 2 * i)
            bag = smax(ellip(x, y, z, (cx, rim * 0.55, cz), (r, rim * 0.62, r)), y - rim, 0.02) + fold * 0.8
            lip = np.hypot(rho - r * 0.80 - fold, y - rim - 0.006 * np.sin(th * 5 + i)) - 0.034
            bag = smin(bag, lip, 0.014)
            hs = top - rim + 0.02; sl = math.hypot(hs, r * 0.80)
            heap = ((y - top) * r * 0.80 + rho * hs) / sl + 0.010 * noise(x, y, z, 5, i + 3) + 0.0035 * noise(x, y, z, 19, i)
            heap = smax(smax(heap, rho - r * 0.79, 0.01), 0.2 - y, 0.01) + 0.006
            for k, d in enumerate((bag, heap)):
                w = d < best; best = np.minimum(best, d); idx[w] = i; part[w] = k
        sp = cone(x, y, z, (0.215, 0.520, 0.175), (0.395, 0.660, 0.330), 0.017, 0.021)                  # a wooden scoop left in the third
        w = sp < best; best = np.minimum(best, sp); part[w] = 2
        return best, idx, part

    def color(p, ld):
        x, y, z = p['x'], p['y'], p['z']; _, idx, part = ld
        weave = 0.55 + 0.16 * np.sin((x + z * 0.35) * 260) * np.sin(y * 270) + 0.25 * noise(x, y, z, 9, 4)
        c = occlude(ramp(0.25 + 0.55 * weave + 0.3 * p['edge'], (0, '#8a6334'), (0.5, '#c9a064'), (1, '#f3dba6')), p['ao'], (0.45, 0.32, 0.25))
        for i, cols in enumerate(SPICES):
            t = 0.50 + 0.20 * noise(x, y, z, 14, i + 40) + 0.22 * p['ny'] - 0.10 + 0.35 * p['edge']
            c = pick(c, (part == 1) & (idx == i), occlude(ramp(t, *zip((0, 0.38, 0.72, 1), cols)), p['ao'], (0.55, 0.36, 0.36)))
        return pick(c, part == 2, timber(p, weathered(x, y, z, 0, 9), 0.15))
    return make_crate(12, load, color)


@asset('plank', (-0.10, -0.06, -0.30), (0.10, 0.06, 0.30), 60, h=0.0045, px=256, sheet='d', squash=1.0, blur=1.2)
def _():
    """A snapped board: what a broken crate throws around."""
    def sdf(x, y, z):
        jag = 0.035 * noise(x, 0 * y, 0 * z, 14, 3) + 0.02 * noise(x, y, 0 * z, 31, 5)
        d = box(x, y, z, (0, 0, -0.02), (0.068, 0.020, 0.27), 0.009)
        return smax(d, z - 0.20 - jag, 0.004) - 0.005 * (weathered(x, y, z, 2, 11) - 0.55)

    def color(p):
        c = timber(p, weathered(p['x'], p['y'], p['z'], 2, 11), 0.10)
        return mix(c, '#f3cd92', sstep(0.17, 0.21, p['z']))
    sdf.floating = True
    return sdf, color


@asset('shard', (-0.17, -0.10, -0.17), (0.17, 0.10, 0.17), 70, h=0.0045, px=256, sheet='d', squash=1.0, blur=1.0)
def _():
    """A curved bit of painted pot."""
    def sdf(x, y, z):
        sh = np.abs(np.sqrt(x * x + (y + 0.205) ** 2 + z * z) - 0.232) - 0.0135
        return smax(sh, poly2(x + 0.01 * noise(x, y, z, 12, 3), z, [(-0.125, -0.06), (-0.02, -0.135), (0.125, -0.085), (0.105, 0.055), (0.02, 0.125), (-0.075, 0.095)]), 0.004)

    def color(p):
        x, y, z = p['x'], p['y'], p['z']
        c = ramp(0.5 + 0.2 * noise(x, y, z, 9, 4) + 0.4 * p['edge'], *CLAY); out = p['ny'] > 0.25
        band = z * 0.9 + x * 0.35
        q = mix(c, '#fbe9c2', (np.abs(band) < 0.052) * 1.0); q = mix(q, '#b5422a', 1 - sstep(0.008, 0.014, np.abs(band - 0.026 * (4 * np.abs((x * 12) % 1 - 0.5) - 1)))); q = mix(q, '#1b9a9c', 1 - sstep(0.008, 0.013, np.abs(np.abs(band) - 0.064)))
        return pick(c, out, q)
    sdf.floating = True
    return sdf, color


# ---------------------------------------------------------------- the ramparts
def sand_color(p):
    x, y, z = p['x'], p['y'], p['z']
    return occlude(ramp(0.52 + 0.28 * noise(x, y, z, 6, 5) + 0.05 * np.sin((x + z * 0.6) * 90 + 3 * noise(x, y, z, 5, 9)), (0, '#cf9a55'), (0.5, '#e6b873'), (1, '#f6d9a0')), p['ao'], WARM)


def heaps(x, y, z, spec):
    """Blown sand: (x, y, z, radii)."""
    d = np.full(np.shape(x), 9.0, F)
    for cx, cy, cz, rx, ry, rz in spec: d = np.minimum(d, ellip(x, y, z, (cx, cy, cz), (rx, ry, rz)))
    return d


def make_rampart(seed, lower, cope, merlon=1.0, sand=(), notch=None):
    """One tile of temple wall along x; its outer side is -z: dressed blocks, a painted frieze, a coping with a glazed
    inlay, and on the outer edge a parapet with a stepped merlon."""
    rng = np.random.default_rng(seed); stones = []
    def add(kind, x0, x1, y0, y1, z0, z1, r, nchips, gap=0.009):
        c = np.array([(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2]); b = np.array([(x1 - x0) / 2 - gap, (y1 - y0) / 2 - gap * 0.6, (z1 - z0) / 2])
        stones.append((kind, c, b, r, scoops(rng, (0, 0, 0), b, nchips, (0.010, 0.036), (0.05, 0.17)), int(rng.integers(1, 80)), rng.uniform(-0.12, 0.14)))
    for x0, x1 in lower: add(0, x0, x1, -0.05, 0.272, -0.440, 0.440, 0.022, 8)
    for x0, x1 in cope: add(1, x0, x1, 0.408, 0.628 + rng.uniform(-0.008, 0.012), -0.472, 0.472, 0.030, 9)
    add(2, -0.5, 0.5, 0.60, 0.735, -0.462, -0.300, 0.020, 7, 0.006)
    if merlon:
        for hw, y1 in ((0.285, 0.828), (0.190, 0.918), (0.098, 1.008)): add(2, -hw * merlon, hw * merlon, 0.68, 0.68 + (y1 - 0.68) * (0.6 + 0.4 * merlon), -0.452, -0.310, 0.018, 4, 0.0)

    def base(x, y, z):
        best = np.full(np.shape(x), 9.0, F); idx = np.zeros(np.shape(x), np.int32)
        for i, (kind, c, b, r, sc, sd, _) in enumerate(stones):
            px, py, pz = x - c[0], y - c[1], z - c[2]; d = box(px, py, pz, (0, 0, 0), b, r); near = d < 0.08
            if near.any():
                X, Y, Z = px[near], py[near], pz[near]; q = d[near]
                if kind == 1:                                                              # a line cut round the coping, a lozenge let into it
                    q = smax(q, -np.maximum(np.abs(np.maximum(np.abs(X) - b[0], np.abs(Z) - b[2]) + 0.062) - 0.0075, b[1] - 0.012 - Y), 0.005)
                    q = smax(q, -np.maximum(np.abs(X) + np.abs(Z) * 1.0 - 0.092, b[1] - 0.013 - Y), 0.005)
                q = chip(q, X, Y, Z, sc)
                d[near] = q + rough(X, Y, Z, sd, 0.75) + 0.012 * cracks(X, Y, Z, sd + 3, 2.0, 0.045)
            w = d < best; idx[w] = i; best = np.minimum(best, d)
        # the frieze: a recessed band with raised teeth
        k = np.abs((x * 4) % 1 - 0.5) * 2; tooth = (y - 0.282) / 0.118 - k
        fr = box(x, y, z, (0, 0.34, 0), (0.5, 0.10, 0.418), 0.008); fr = np.minimum(fr, smax(box(x, y, z, (0, 0.34, 0), (0.5, 0.10, 0.434), 0.006), tooth * 0.055, 0.008)) + rough(x, y, z, seed + 9, 0.5)
        w = fr < best; idx[w] = -1; best = np.minimum(best, fr)
        core = box(x, y, z, (0, 0.24, 0), (0.488, 0.30, 0.400), 0.01); w = core < best; idx[w] = -2; best = np.minimum(best, core)
        if notch is not None:
            cx, cz, r = notch; bite = r - np.sqrt((x - cx) ** 2 + ((y - 0.68) * 1.25) ** 2 + (z - cz) ** 2) + 0.03 * noise(x, y, z, 6, seed)
            idx[bite > best] = np.where(idx[bite > best] == -1, -1, -3); best = smax(best, bite, 0.008)
        return best, idx

    def sdf(x, y, z):
        d = base(x, y, z)[0]
        return smin(d, heaps(x, y, z, sand), 0.035) if sand else d

    def color(p):
        x, y, z = p['x'], p['y'], p['z']; _, idx = base(x, y, z)
        tone = np.array([s[6] for s in stones] + [0, 0, 0], F)[idx]; kind = np.array([s[0] for s in stones] + [0, 0, 0], np.int32)[idx]
        c = sandstone(p, seed, tone)
        loc = np.array([s[1] for s in stones] + [[9, 9, 9]] * 3, F)[idx]
        loz = np.abs(x - loc[..., 0]) + np.abs(z - loc[..., 2]) - 0.084
        c = pick(c, (kind == 1) & (idx >= 0) & (p['ny'] > 0.5) & (loz < 0), mix(c, glaze(p, seed, size=0.05), 0.95 * sstep(-0.55, -0.15, noise(x, y, z, 2.4, seed + 60))))
        k = np.abs((x * 4) % 1 - 0.5) * 2; tooth = (y - 0.282) / 0.118 - k
        paint = mix(np.ones(c.shape, F) * hexc('#1f9a98'), '#cf5b3a', 1 - sstep(-0.10, 0.02, tooth)) * (0.95 + 0.20 * noise(x, y, z, 6, seed)[..., None] + 0.3 * p['edge'][..., None])
        c = pick(c, idx == -1, mix(c, occlude(np.clip(paint, 0, 1), 0.35 + 0.65 * p['ao'], WARM), 0.88 * sstep(-0.55, 0.05, noise(x, y, z, 3.2, seed + 61) + 0.1)))
        c = pick(c, idx == -2, occlude(ramp(0.5 + 0.5 * noise(x, y, z, 14, 3), (0, '#6e4526'), (1, '#a9713c')), p['ao'], WARM))
        if notch is not None:                                                              # inside the bite: rows of mud brick
            row = np.floor((y + 0.02) / 0.075); u = (x + 0.09 * (row % 2)) / 0.18
            jo = np.minimum(np.abs((u % 1) - 0.5) * 0.18, np.abs(((y + 0.02) / 0.075) % 1 - 0.5) * 0.075)
            br = ramp(0.5 + 0.3 * np.sin(np.floor(u) * 5 + row * 3) + 0.2 * noise(x, y, z, 11, 8), (0, '#8f5229'), (0.5, '#bd7c44'), (1, '#dfa566'))
            c = pick(c, idx == -3, occlude(mix(br, '#e9c48c', sstep(0.028, 0.034, jo) * 0.9), p['ao'], WARM))
        if sand:
            c = mix(c, sand_color(p), 1 - sstep(0.004, 0.030, heaps(x, y, z, sand)))
        return c
    return sdf, color


WALLBOX = ((-0.53, -0.06, -0.52), (0.53, 1.06, 0.52))


@asset('wallA', *WALLBOX, 1150, h=0.0078)
def _():
    return make_rampart(2, [(-0.5, -0.02), (-0.02, 0.5)], [(-0.5, 0.5)], sand=[(0.22, 0.60, -0.26, 0.30, 0.080, 0.17)])


@asset('wallB', *WALLBOX, 1150, h=0.0078)
def _():
    return make_rampart(7, [(-0.5, -0.2), (-0.2, 0.24), (0.24, 0.5)], [(-0.5, 0.08), (0.08, 0.5)], sand=[(-0.40, 0.60, -0.27, 0.26, 0.070, 0.13)])


@asset('wallC', *WALLBOX, 1150, h=0.0078)
def _():
    return make_rampart(11, [(-0.5, 0.12), (0.12, 0.5)], [(-0.5, 0.5)], merlon=0.72, notch=(0.40, 0.42, 0.24), sand=[(0.30, 0.44, 0.34, 0.19, 0.045, 0.14)])


@asset('wallD', *WALLBOX, 1150, h=0.0078)
def _():
    return make_rampart(19, [(-0.5, -0.14), (-0.14, 0.5)], [(-0.5, -0.06), (-0.06, 0.5)], sand=[(0.02, 0.60, -0.24, 0.42, 0.105, 0.20)])


# ---------------------------------------------------------------- the guardian: a sitting fennec
@asset('fennec', (-0.56, -0.06, -0.56), (0.56, 1.50, 0.58), 1900, h=0.0085, px=512, blur=1.1)
def _():
    rng = np.random.default_rng(6)
    sc = scoops(rng, (0, 0.10, 0), (0.49, 0.12, 0.49), 11, (0.02, 0.045), (0.07, 0.18))
    tail = [((0.04, 0.32, -0.33), 0.060), ((0.26, 0.31, -0.30), 0.088), ((0.385, 0.30, -0.08), 0.100), ((0.375, 0.295, 0.14), 0.088), ((0.285, 0.275, 0.305), 0.030)]

    def tail_d(x, y, z):
        d = np.full(np.shape(x), 9.0, F)
        for (a, ra), (b, rb) in zip(tail, tail[1:]): d = smin(d, cone(x, y, z, a, b, ra, rb), 0.03)
        return d

    def fox(x, y, z):
        ax = np.abs(x)
        b = cone(x, y, z, (0, 0.43, -0.15), (0, 0.69, 0.00), 0.215, 0.160)
        b = smin(b, ellip(x, y, z, (0, 0.61, 0.085), (0.140, 0.190, 0.120)), 0.05)                       # chest
        b = smin(b, ellip(ax, y, z, (0.185, 0.365, -0.05), (0.115, 0.170, 0.205)), 0.03)                  # haunches
        b = smin(b, ellip(ax, y, z, (0.205, 0.250, 0.130), (0.060, 0.050, 0.130)), 0.025)
        b = smin(b, cone(ax, y, z, (0.082, 0.600, 0.115), (0.090, 0.270, 0.225), 0.068, 0.050), 0.025)    # forelegs and paws
        b = smin(b, ellip(ax, y, z, (0.092, 0.250, 0.275), (0.060, 0.048, 0.085)), 0.02)
        for t in (-0.022, 0.022): b = smax(b, -(np.hypot(ax - 0.092 - t, y - 0.262) - 0.0075 + 9 * (z < 0.30)), 0.008)
        b = smin(b, cone(x, y, z, (0, 0.70, 0.02), (0, 0.87, 0.07), 0.120, 0.112), 0.04)                  # neck
        h = ellip(x, y, z, (0, 0.945, 0.085), (0.190, 0.150, 0.165))
        h = smin(h, ellip(ax, y, z, (0.128, 0.895, 0.110), (0.088, 0.070, 0.085)), 0.04)                  # cheeks
        h = smin(h, cone(x, y, z, (0, 0.905, 0.185), (0, 0.872, 0.335), 0.076, 0.036), 0.035)            # muzzle
        h = smin(h, ball(x, y, z, (0, 0.888, 0.362), 0.027), 0.006)
        h = smin(h, cone(ax, y, z, (0.040, 1.000, 0.225), (0.135, 1.030, 0.165), 0.020, 0.024), 0.02)     # brow
        h = smax(h, -(np.abs(y - 0.852 + 0.35 * (z - 0.30)) - 0.006 + 9 * (z < 0.235)), 0.008)            # mouth
        h = smax(h, -(np.sqrt(((ax - 0.092) / 1.45) ** 2 + (y - 0.955 - 0.22 * (ax - 0.092)) ** 2 + 0.25 * (z - 0.245) ** 2) - 0.033), 0.010)   # eye sockets
        b = smin(b, h, 0.03)
        return smin(b, tail_d(x, y, z), 0.015)

    def ears(x, y, z):
        """Two great shells. Returns the distance and 1 inside the hollow."""
        ax = np.abs(x); c = (0.205, 1.215, 0.045)
        u, s, n = frame((ax, y, z), c, (0.40, 1.0, -0.06), (0.10, 0.02, 1.0))
        n = n + 1.1 * s * s + 0.25 * u * u; wid = 0.112 * (1 - 0.18 * np.clip(u / 0.25, -1, 1))
        out = vesica(u, s * 0.112 / wid, 0.270, 0.112); d = smax(out, np.abs(n) - 0.030, 0.014)
        hollow = np.maximum(vesica(u - 0.005, s * 0.082 / wid * 1.12, 0.225, 0.082), 0.004 - n)
        return smax(d, -hollow, 0.010), hollow < 0.006

    def collar(x, y, z):
        dy = y - 0.768 + 0.30 * (z - 0.05)
        t = np.hypot(np.hypot(x, z - 0.045) - 0.140, dy) - 0.027
        return np.minimum(t, ellip(x, y, z, (0, 0.690, 0.205), (0.042, 0.048, 0.022))), dy

    def stand(x, y, z): return chip(box(x, y, z, (0, 0.07, 0), (0.49, 0.15, 0.49), 0.028), x, y, z, sc)

    def body(x, y, z):
        d = np.minimum(fox(x, y, z), 9); d = smin(d, ears(x, y, z)[0], 0.028)
        band = np.abs(np.maximum(np.abs(x), np.abs(z)) - 0.49) + 0 * y
        st = smax(stand(x, y, z), -np.maximum(np.abs(np.maximum(np.abs(x), np.abs(z)) - 0.425) - 0.010, 0.205 - y), 0.006)
        return np.minimum(st, d) + rough(x, y, z, 21, 1.0) + 0.0028 * noise(x, y, z, 15, 8) + 0.016 * cracks(x, y, z, 27, 1.5, 0.045), st, d, band

    def sdf(x, y, z): return np.minimum(body(x, y, z)[0], collar(x, y, z)[0])

    def color(p):
        x, y, z = p['x'], p['y'], p['z']; ax = np.abs(x)
        c = sandstone(p, 21, 0.02, bed=0.08)
        c = mix(c, '#b8673c', 0.55 * ears(x, y, z)[1] * sstep(-0.3, 0.3, noise(x, y, z, 4, 3) + 0.4))
        tip = (1 - sstep(0.02, 0.10, np.sqrt((x - 0.285) ** 2 + (y - 0.275) ** 2 + (z - 0.305) ** 2) - 0.03)) * (y > 0.225)
        c = mix(c, '#7c4a2a', 0.75 * tip)
        eye = np.sqrt(((ax - 0.092) / 1.45) ** 2 + (y - 0.955 - 0.22 * (ax - 0.092)) ** 2) - 0.045
        c = mix(c, '#5a3322', 0.75 * (1 - sstep(0.0, 0.012, eye)) * (z > 0.19) * (y > 0.88))                # kohl round the eyes
        nose = np.sqrt(x * x + (y - 0.888) ** 2 + (z - 0.362) ** 2); c = mix(c, '#4a2a20', 1 - sstep(0.030, 0.038, nose))
        mark = np.maximum(ax * 1.5 + np.abs(y - 1.045) - 0.036, 0.13 - z); c = mix(c, glaze(p, 5), 1 - sstep(-0.006, 0.008, mark))
        d, dy = collar(x, y, z); th = np.arctan2(z - 0.045, x)
        cc = np.where((np.abs(((th * 12 / math.pi) % 1) - 0.5) < 0.30)[..., None] & (np.abs(dy) < 0.018)[..., None], glaze(p, 5), gold(p, 5))
        return pick(c, d < body(x, y, z)[0] + 0.001, cc)
    return sdf, color


# ---------------------------------------------------------------- unbreakable obstacles
def layered(x, y, z, c, r, seed, beds, squash=(1, 0.9, 1)):
    """An angular boulder whose beds have worn back unevenly. beds: (top of the bed, how far it stands out)."""
    tilt = 0.06 * math.sin(seed); yy = y + tilt * (x - c[0]) + 0.012 * noise(x, y, z, 2.6, seed)
    d = crag(x, y, z, c, r, seed, squash, 16, 0.014); out = np.zeros(np.shape(x), F); bed = np.zeros(np.shape(x), F); prev = -9.0
    for i, (top, o) in enumerate(beds):
        w = (yy >= prev) & (yy < top); bed[w] = i; near = np.minimum(yy - prev, top - yy); out[w] = (o - 0.030 * (1 - sstep(0.0, 0.020, near)))[w]; prev = top
    split = np.abs(noise(x, 0.25 * y + 0.37 * bed, z, 4.2, seed + 7)); out = out - 0.022 * (1 - sstep(0.0, 0.05, split))      # upright joints, different in each bed
    return d - out * r / 0.42, bed


BEDS = (('#9c4a2b', '#c96d41', '#eda06b'), ('#b98a55', '#e6c18a', '#fff0cf'), ('#a65e2c', '#d58e4b', '#f6c587'), ('#7f3d2a', '#b35a3c', '#dd8d62'))


def beds_color(p, bed, seed):
    x, y, z = p['x'], p['y'], p['z']; t = 0.5 + 0.30 * fbm(x, y, z, 3.0, seed) + 0.16 * np.sin(y * 95 + 3 * noise(x, y, z, 3, seed + 2)) + 0.25 * p['edge']
    c = np.zeros((*x.shape, 3), F)
    for i, cols in enumerate(BEDS): c = pick(c, (bed.astype(int) % 4) == i, ramp(t, *zip((0, 0.5, 1), cols)))
    c = mix(c, '#fff0d4', 0.55 * p['edge'] ** 1.3); c = mix(c, '#6a3420', 0.65 * p['cav'])
    c = mix(c, '#eac07f', 0.55 * sstep(0.55, 0.95, p['ny']) * sstep(-0.2, 0.4, noise(x, y, z, 4, seed + 9)))       # sand lying on the ledges
    return occlude(c, p['ao'], WARM)


@asset('strata', (-0.52, -0.06, -0.52), (0.52, 0.72, 0.52), 1000)
def _():
    big = [(0.115, 0.030), (0.200, -0.030), (0.330, 0.028), (0.395, -0.034), (0.500, 0.012), (9, -0.010)]
    small = [(0.070, 0.016), (0.120, -0.020), (9, 0.014)]

    def rock(x, y, z):
        a, ba = layered(x, y, z, (-0.045, 0.200, -0.055), 0.392, 5, big); b, bb = layered(x, y, z, (0.305, 0.075, 0.290), 0.175, 9, small, (1, 0.85, 1))
        e, be = layered(x, y, z, (-0.330, 0.045, 0.320), 0.125, 14, small, (1.1, 0.85, 1))
        d = np.minimum(np.minimum(a, b), e)
        return d + rough(x, y, z, 6, 0.8) + 0.012 * cracks(x, y, z, 9, 1.8, 0.05), np.where(d == a, ba, np.where(d == b, bb + 1, be + 2))
    return (lambda x, y, z: rock(x, y, z)[0]), (lambda p: beds_color(p, rock(p['x'], p['y'], p['z'])[1], 6))


def ribbed(x, y, z, c, r, h, n, twist=0.0, dome=0.5):
    """A cactus stem standing at c (radius r, height h, n ribs): distance, rib crest 0..1, spine clusters 0..1."""
    rho, th = np.hypot(x - c[0], z - c[2]), np.arctan2(z - c[2], x - c[0]) + twist
    cr = 0.5 + 0.5 * np.cos(th * n); yy = y - c[1]; dm = r * dome * 2
    d = np.where(yy > h - dm, ellip(x, yy, z, (c[0], h - dm, c[2]), (r, dm, r)), rho - r * (1 - 0.10 * np.clip((0.10 - yy) / 0.10, 0, 1)))
    s = np.where(yy > h - dm, h - dm + np.arctan2((yy - h + dm) / max(dm, 1e-6), rho / r) * (r + dm) / 2, yy)
    k = ((th * n / (2 * np.pi) + 0.5) % 1 - 0.5) * 2 * np.pi / n * np.maximum(rho, 0.02); q = ((s / 0.062) % 1 - 0.5) * 0.062
    spine = 1 - sstep(0.006, 0.017, np.hypot(k, q))
    return d + 0.17 * r * (1 - cr) ** 1.0 * sstep(0.0, 0.35, rho / r) - 0.006 * spine, cr, spine


def bloom(x, y, z, c, r, up=(0, 1, 0), n=7):
    """An open flower: distance and how far out along the petals."""
    u = np.array(up, F); u /= np.linalg.norm(u); a = np.cross(u, (0.31, 0.2, 0.93)); a /= np.linalg.norm(a); b = np.cross(u, a)
    q = [x - c[0], y - c[1], z - c[2]]; X, Y, Z = (sum(q[i] * v[i] for i in range(3)) for v in (a, u, b))
    rho, th = np.hypot(X, Z), np.arctan2(Z, X); d = np.full(np.shape(x), 9.0, F)
    for ring, (nn, rr, tilt, off) in enumerate(((n, r, 0.55, 0.0), (n - 1, r * 0.72, 1.0, 0.4))):
        k = ((th * nn / (2 * np.pi) + off) % 1 - 0.5) * 2 * np.pi / nn; pu, pv = rho * np.cos(k), rho * np.sin(k)
        sh = Y - tilt * pu * (0.35 + pu / rr * 0.45); d = np.minimum(d, smax(vesica(pu - rr * 0.55, pv, rr * 0.52, rr * 0.27), np.abs(sh) - 0.0085, 0.006))
    eye = ball(X, Y, Z, (0, r * 0.16, 0), r * 0.24)
    return np.minimum(d, eye), rho / r, eye < d


GREEN = ((0, '#1d5a39'), (0.45, '#3c8f46'), (0.8, '#7cc158'), (1, '#c4e67e'))


@asset('cactus', (-0.52, -0.06, -0.52), (0.52, 0.80, 0.52), 1350, blur=0.9)
def _():
    """A fat barrel cactus in flower, with two young ones, on a bump of sand."""
    stems = [((-0.03, 0.02, -0.05), 0.288, 0.535, 13, 0.0, 0.50), ((0.315, 0.02, 0.235), 0.132, 0.250, 9, 0.4, 0.5), ((-0.315, 0.02, 0.275), 0.088, 0.330, 7, 0.2, 0.45)]
    flowers = [((-0.03 + 0.105 * math.cos(a), 0.545, -0.05 + 0.105 * math.sin(a)), 0.092, (math.cos(a) * 0.75, 1, math.sin(a) * 0.75)) for a in (0.5, 1.75, 3.0, 4.25, 5.5)]
    flowers += [((-0.315, 0.352, 0.275), 0.080, (0.1, 1, 0.3)), ((0.315, 0.270, 0.235), 0.066, (0.3, 1, 0.5))]
    mound = [(0, -0.03, 0.03, 0.47, 0.105, 0.45)]; stones = [((0.12, 0.05, 0.38), 0.065, 31), ((-0.10, 0.05, 0.40), 0.045, 33), ((0.42, 0.03, -0.05), 0.055, 35)]

    def green(x, y, z):
        best = np.full(np.shape(x), 9.0, F); cr = np.zeros(np.shape(x), F); sp = np.zeros(np.shape(x), F)
        for c, r, h, n, tw, dm in stems:
            d, a, s = ribbed(x, y, z, c, r, h, n, tw, dm); w = d < best; best = np.minimum(best, d); cr[w] = a[w]; sp[w] = s[w]
        return best, cr, sp

    def petals(x, y, z):
        best = np.full(np.shape(x), 9.0, F); out = np.zeros(np.shape(x), F); eye = np.zeros(np.shape(x), bool)
        for c, r, u in flowers:
            d, o, e = bloom(x, y, z, c, r, u); w = d < best; best = np.minimum(best, d); out[w] = o[w]; eye[w] = e[w]
        return best, out, eye

    def ground(x, y, z):
        d = heaps(x, y, z, mound) + 0.010 * noise(x, y, z, 5, 3); s = np.full(np.shape(x), 9.0, F)
        for c, r, sd in stones: s = np.minimum(s, crag(x, y, z, c, r, sd, (1, 0.75, 1), 12, 0.010))
        return d, s

    def sdf(x, y, z):
        g, s = ground(x, y, z)
        return np.minimum(np.minimum(np.minimum(green(x, y, z)[0], petals(x, y, z)[0]), g), s)
    sdf.thin = lambda x, y, z: petals(x, y, z)[0]

    def color(p):
        x, y, z = p['x'], p['y'], p['z']; d, cr, sp = green(x, y, z); f, out, eye = petals(x, y, z); g, s = ground(x, y, z)
        c = ramp(0.06 + 0.66 * cr + 0.16 * noise(x, y, z, 5, 2) + 0.10 * p['ny'], *GREEN); c = mix(c, '#fff3c4', sp * 0.95)
        c = occlude(c, p['ao'], (0.24, 0.40, 0.38))
        c = pick(c, g < d, sand_color(p)); c = pick(c, s < np.minimum(d, g), sandstone(p, 40, -0.1))
        pet = ramp(out, (0, '#ffe27a'), (0.32, '#ff9a5e'), (0.6, '#f0427f'), (1, '#ff8fb4')); pet = pick(pet, eye, ramp(0.6 + 0.4 * noise(x, y, z, 40, 3), (0, '#f0a020'), (1, '#fff0a0')))
        return pick(c, f < np.minimum(np.minimum(d, g), s), occlude(pet, p['ao'], (0.62, 0.38, 0.45)))
    return sdf, color


@asset('saguaro', (-0.46, -0.08, -0.24), (0.46, 1.52, 0.24), 700, h=0.0085, px=256, squash=0.9, blur=0.9)
def _():
    """The tall one with raised arms."""
    def limb(x, y, z, pts, r, n, k):
        best = np.full(np.shape(x), 9.0, F); s0 = 0.0; cr = np.zeros(np.shape(x), F); s = np.zeros(np.shape(x), F)
        for a, b in zip(pts, pts[1:]):
            a, b = np.array(a, F), np.array(b, F); L = float(np.linalg.norm(b - a)); f = (b - a) / L; t = np.clip((x - a[0]) * f[0] + (y - a[1]) * f[1] + (z - a[2]) * f[2], 0, L)
            q = [x - a[0] - f[0] * t, y - a[1] - f[1] * t, z - a[2] - f[2] * t]; side = np.cross(f, (0, 0, 1)); side /= np.linalg.norm(side); d = np.sqrt(q[0] ** 2 + q[1] ** 2 + q[2] ** 2) - r
            th = np.arctan2(q[2], q[0] * side[0] + q[1] * side[1]); w = d < best; cr[w] = (0.5 + 0.5 * np.cos(th * n))[w]; s[w] = (s0 + t)[w]; best = smin(best, d, k); s0 += L
        return best, cr, s
    parts = [([(0, -0.06, 0), (0.01, 0.70, 0), (0, 1.36, 0)], 0.122, 12), ([(0.06, 0.52, 0), (0.25, 0.53, 0), (0.315, 0.60, 0), (0.325, 1.02, 0)], 0.078, 9), ([(-0.06, 0.74, 0), (-0.23, 0.75, 0), (-0.295, 0.81, 0), (-0.305, 1.12, 0)], 0.072, 9)]

    def all_(x, y, z):
        best = np.full(np.shape(x), 9.0, F); cr = np.zeros(np.shape(x), F); s = np.zeros(np.shape(x), F)
        for pts, r, n in parts:
            d, a, b = limb(x, y, z, pts, r, n, 0.03); d = d + 0.17 * r * (1 - a); w = d < best; cr[w] = a[w]; s[w] = b[w]; best = smin(best, d, 0.02)
        return best, cr, s
    fl = [((0.0, 1.475, 0.0), 0.062, (0, 1, 0.2)), ((0.325, 1.095, 0.0), 0.050, (0.3, 1, 0.2)), ((-0.04, 1.455, 0.075), 0.045, (-0.2, 1, 0.8))]

    def petals(x, y, z):
        best = np.full(np.shape(x), 9.0, F); out = np.zeros(np.shape(x), F)
        for c, r, u in fl: d, o, _ = bloom(x, y, z, c, r, u, 6); w = d < best; best = np.minimum(best, d); out[w] = o[w]
        return best, out

    def sdf(x, y, z): return np.minimum(all_(x, y, z)[0], petals(x, y, z)[0])

    def color(p):
        x, y, z = p['x'], p['y'], p['z']; d, cr, s = all_(x, y, z); f, out = petals(x, y, z)
        c = ramp(0.04 + 0.68 * cr + 0.16 * noise(x, y, z, 4, 2) + 0.10 * p['ny'], *GREEN); c = mix(c, '#fff3c4', 0.8 * sstep(0.80, 0.97, cr) * (np.abs((s / 0.085) % 1 - 0.5) < 0.20))
        c = mix(occlude(c, p['ao'], (0.24, 0.40, 0.38)), '#8f7a44', 0.6 * (1 - sstep(0.0, 0.14, y)))
        return pick(c, f < d, ramp(out, (0, '#ffd75e'), (0.5, '#fff2da'), (1, '#ffffff')))
    return sdf, color


@asset('rocks', (-0.42, -0.08, -0.42), (0.42, 0.42, 0.42), 420, h=0.007, px=256)
def _():
    beds = [(0.062, 0.020), (0.110, -0.026), (0.185, 0.022), (9, -0.012)]; spec = [((-0.08, 0.075, -0.04), 0.225, 51), ((0.19, 0.040, 0.13), 0.130, 53), ((-0.03, 0.022, 0.27), 0.088, 55)]

    def rock(x, y, z):
        best = np.full(np.shape(x), 9.0, F); bed = np.zeros(np.shape(x), F)
        for i, (c, r, s) in enumerate(spec): d, b = layered(x, y, z, c, r, s, beds, (1, 0.8, 1)); w = d < best; bed[w] = b[w] + i; best = np.minimum(best, d)
        return best + rough(x, y, z, 17, 0.6), bed

    def color(p): return beds_color(p, rock(p['x'], p['y'], p['z'])[1], 17)
    return (lambda x, y, z: rock(x, y, z)[0]), color


@asset('jar', (-0.30, -0.06, -0.30), (0.30, 0.72, 0.30), 420, h=0.0065, px=256, blur=0.8)
def _():
    c, r, h = (0, -0.01, 0), 0.215, 0.66

    def ears(x, y, z):
        ax = np.abs(x); return np.minimum(cone(ax, y, z, (0.095, 0.575, 0), (0.185, 0.545, 0), 0.018, 0.019), cone(ax, y, z, (0.185, 0.545, 0), (0.190, 0.425, 0), 0.019, 0.022))

    def sdf(x, y, z): return smin(pot(x, y, z, c, r, h, AMPHORA)[0], ears(x, y, z), 0.012)

    def color(p):
        x, y, z = p['x'], p['y'], p['z']; d, v, o = pot(x, y, z, c, r, h, AMPHORA)
        return mix(pot_color(p, c, v, np.minimum(o, 1.2), 0, 7, AMPHORA), '#e6b873', 0.5 * (1 - sstep(0.0, 0.08, y)))
    return sdf, color


# ---------------------------------------------------------------- around the arena: the camel, the ruins, the oasis
FUR = ((0, '#7a4a26'), (0.35, '#b57c42'), (0.7, '#dba967'), (1, '#f6d7a0'))


@asset('camel', (-0.92, -0.06, -0.50), (1.40, 1.30, 0.50), 1900, h=0.0105, px=512, squash=0.9, blur=0.9)
def _():
    """A dromedary dozing under its saddle rug, facing +x."""
    def trunk(x, y, z):
        d = ellip(x, y, z, (-0.02, 0.36, 0), (0.62, 0.285, 0.315))
        return smin(d, ellip(x, y, z, (-0.06, 0.64, 0), (0.235, 0.235, 0.185)), 0.14)

    def beast(x, y, z):
        az = np.abs(z); d = trunk(x, y, z)
        neck = [((0.44, 0.40, 0.0), 0.205), ((0.74, 0.40, 0.01), 0.140), ((0.92, 0.62, 0.02), 0.108), ((0.955, 0.90, 0.03), 0.096)]
        for (a, ra), (b, rb) in zip(neck, neck[1:]): d = smin(d, cone(x, y, z, a, b, ra, rb), 0.07)
        h = ellip(x, y, z, (1.045, 0.985, 0.035), (0.170, 0.112, 0.100))
        h = smin(h, ellip(x, y, z, (1.205, 0.945, 0.045), (0.112, 0.080, 0.080)), 0.045)
        h = smin(h, ellip(x, np.abs(y - 0.925) , z, (1.268, 0.020, 0.048), (0.052, 0.036, 0.066)), 0.012)       # lips
        hz = np.abs(z - 0.035)
        h = smin(h, ellip(x, y, hz, (1.075, 1.022, 0.074), (0.055, 0.036, 0.030)), 0.012)                      # heavy eyelids
        h = np.minimum(h, smax(ellip(x, y, hz, (0.955, 1.105, 0.105), (0.030, 0.070, 0.036)), -ellip(x, y, hz, (0.985, 1.110, 0.112), (0.022, 0.052, 0.022)), 0.008))
        h = smin(h, ellip(x, y, z, (0.965, 1.090, 0.030), (0.085, 0.060, 0.070)) + 0.010 * noise(x, y, z, 16, 5), 0.02)   # woolly crown
        h = smax(h, -(np.sqrt((x - 1.293) ** 2 + (y - 0.968) ** 2 + 0.6 * (hz - 0.034) ** 2) - 0.013), 0.006)     # nostrils
        d = smin(d, h, 0.04)
        for a, b, ra, rb, k in (((0.36, 0.25, 0.20), (0.66, 0.075, 0.265), 0.105, 0.070, 0.06), ((0.66, 0.050, 0.270), (0.36, 0.030, 0.320), 0.066, 0.052, 0.02), ((-0.24, 0.060, 0.330), (-0.60, 0.035, 0.345), 0.068, 0.054, 0.02)):
            d = smin(d, cone(x, y, az, a, b, ra, rb), k)
        d = smin(d, ellip(x, y, az, (-0.40, 0.215, 0.215), (0.265, 0.200, 0.135)), 0.04)
        for cx, cz in ((0.335, 0.325), (-0.625, 0.350)): d = smin(d, ellip(x, y, az, (cx, 0.020, cz), (0.075, 0.042, 0.060)), 0.012)
        t = smin(cone(x, y, z, (-0.60, 0.44, 0), (-0.75, 0.22, 0.03), 0.040, 0.026), ellip(x, y, z, (-0.775, 0.150, 0.035), (0.042, 0.085, 0.042)) + 0.008 * noise(x, y, z, 18, 3), 0.02)
        return smin(d, t, 0.03)

    def rug(x, y, z):
        """Rug, its fringe, and the rolled bolsters of the saddle: distance and part (0 cloth, 1 fringe, 2 bolster, 3 halter)."""
        hem = 0.215 + 0.012 * np.sin(x * 23); q = trunk(x, y, z)
        cloth = smax(smax(np.abs(q - 0.020) - 0.014, np.abs(x + 0.045) - 0.300, 0.012), hem - y, 0.010)
        u = (x * 17) % 1 - 0.5; fr = smax(np.abs(q - 0.022) - 0.013, np.hypot(u / 17 * 1.15, np.maximum(0, np.abs(y - hem + 0.025) - 0.028)) - 0.019, 0.006)
        fr = np.maximum(fr, np.abs(x + 0.045) - 0.300)
        bo = np.minimum(cone(x, y, z, (-0.305, 0.655, -0.135), (-0.305, 0.655, 0.135), 0.058, 0.058), cone(x, y, z, (0.200, 0.690, -0.120), (0.200, 0.690, 0.120), 0.055, 0.055)) - 0.004 * np.cos(z * 90)
        ha = np.maximum(np.abs(beastless(x, y, z)) - 0.012, np.minimum(np.abs(x - 1.150 + 0.25 * (y - 0.95)) - 0.014, np.maximum(np.abs(y - 0.975 - 0.12 * (x - 1.05)) - 0.012, np.abs(x - 1.03) - 0.13)))
        best = cloth; part = np.zeros(np.shape(x), np.int32)
        for i, d in ((1, fr), (2, bo), (3, ha)): w = d < best; part[w] = i; best = np.minimum(best, d)
        return best, part

    def beastless(x, y, z):       # just the head: the halter hugs it
        h = ellip(x, y, z, (1.045, 0.985, 0.035), (0.170, 0.112, 0.100))
        return smin(h, ellip(x, y, z, (1.205, 0.945, 0.045), (0.112, 0.080, 0.080)), 0.045)

    def sdf(x, y, z):
        return np.minimum(beast(x, y, z) + 0.004 * noise(x, y * 0.6, z, 9, 7) + 0.002 * noise(x, y, z, 27, 8), rug(x, y, z)[0])

    def color(p):
        x, y, z = p['x'], p['y'], p['z']; hz = np.abs(z - 0.035)
        t = 0.52 + 0.20 * fbm(x, y, z, 3.5, 4) + 0.12 * noise(x * 0.5, y * 2, z, 14, 5) + 0.20 * p['edge'] + 0.18 * p['ny'] - 0.22 * (1 - sstep(0.02, 0.22, y))
        c = ramp(t, *FUR); c = mix(c, '#6d3f20', 0.55 * p['cav'])
        c = mix(c, '#8a5429', 0.65 * (1 - sstep(0.055, 0.085, np.sqrt((x - 0.965) ** 2 + (y - 1.105) ** 2 + (z - 0.03) ** 2))) + 0.7 * (1 - sstep(0.0, 0.05, np.sqrt((x + 0.775) ** 2 + (y - 0.13) ** 2) - 0.045)))
        c = mix(c, '#f0cfa0', 0.5 * sstep(1.17, 1.27, x))
        lid = np.sqrt(((x - 1.080) / 1.7) ** 2 + (y - 1.003 + 0.9 * (x - 1.08) ** 2 * 6) ** 2); c = mix(c, '#3a2114', 0.95 * (1 - sstep(0.004, 0.011, np.abs(y - 0.998 - 5.5 * (x - 1.080) ** 2))) * (np.abs(x - 1.080) < 0.046) * (hz > 0.06))
        c = mix(c, '#4a2a1a', (1 - sstep(0.010, 0.018, np.sqrt((x - 1.297) ** 2 + (y - 0.968) ** 2 + 0.6 * (hz - 0.034) ** 2))))
        c = mix(c, '#5a3520', 0.8 * (1 - sstep(0.004, 0.010, np.abs(y - 0.925))) * (x > 1.21))
        c = occlude(c, p['ao'], (0.46, 0.32, 0.28))
        d, part = rug(x, y, z); u = x + 0.045; s = np.hypot(z, y - 0.3) * np.sign(z + 1e-6)
        run = np.abs(z) + np.maximum(0, 0.60 - y) * 1.0                                                        # along the cloth, from the ridge down
        zz = np.abs(((u * 7) % 1) - 0.5) * 2; band = lambda a, w: (np.abs(run - a) < w)
        q = np.ones(c.shape, F) * hexc('#b3293a')
        q = pick(q, band(0.115, 0.034), hexc('#f3d9a4') * np.ones(c.shape, F)); q = pick(q, np.abs(run - 0.115) < 0.030 * zz, hexc('#1f6f86') * np.ones(c.shape, F))
        q = pick(q, band(0.300, 0.050), hexc('#273a72') * np.ones(c.shape, F)); q = pick(q, np.abs(run - 0.300) < 0.040 * (1 - zz), hexc('#f0b13e') * np.ones(c.shape, F))
        q = pick(q, band(0.415, 0.022) | (np.abs(np.abs(u) - 0.272) < 0.014), hexc('#f0b13e') * np.ones(c.shape, F))
        q = q * (0.90 + 0.10 * np.sin(run * 420) + 0.22 * p['edge'] + 0.06 * noise(x, y, z, 12, 3))[..., None]
        q = pick(q, part == 1, hexc('#f0b13e') * (0.75 + 0.3 * np.cos(((x * 17) % 1 - 0.5) * 6))[..., None])
        q = pick(q, part == 2, np.where((np.abs((z * 11) % 1 - 0.5) < 0.22)[..., None], hexc('#f3d9a4'), hexc('#1b8f94')) * (0.85 + 0.3 * p['edge'])[..., None])
        q = pick(q, part == 3, hexc('#b3293a') * np.ones(c.shape, F))
        return pick(c, d < beast(x, y, z) + 0.003, occlude(np.clip(q, 0, 1), p['ao'], (0.40, 0.26, 0.30)))
    return sdf, color


@asset('colossus', (-1.16, -0.06, -0.80), (1.16, 1.62, 0.98), 1900, h=0.0135, px=512, squash=0.9, blur=1.0)
def _():
    """What is left of a giant: the head of an ancient robot king (its helmet still has the stub of a fuse), up to the chin in sand."""
    tl, bk = math.radians(-11), math.radians(-9)

    def pose(x, y, z):
        y0 = y - 0.10; X, Y = x * math.cos(tl) + y0 * math.sin(tl), y0 * math.cos(tl) - x * math.sin(tl)
        return X, Y * math.cos(bk) + z * math.sin(bk), z * math.cos(bk) - Y * math.sin(bk)

    def parts(x, y, z):
        X, Y, Z = pose(x, y, z); ax = np.abs(X)
        head = np.sqrt((np.maximum(ax - 0.30, 0) / 0.30) ** 2 + (np.maximum(np.abs(Y - 0.55) - 0.26, 0) / 0.30) ** 2 + (np.maximum(np.abs(Z) - 0.24, 0) / 0.30) ** 2) * 0.30 - 0.30
        face = box(X, Y, Z, (0, 0.50, 0.50), (0.425, 0.235, 0.12), 0.10)                                       # the visor, sunk into the helmet
        hd = smax(head, -face, 0.022)
        rim = smax(np.abs(box(X, Y, Z, (0, 0.50, 0.40), (0.455, 0.265, 0.30), 0.12)) - 0.030, np.abs(Z - 0.500) - 0.045, 0.014); hd = smin(hd, rim, 0.010)
        eye = box(ax, Y, Z, (0.165, 0.505, 0.385), (0.058, 0.118, 0.040), 0.050)
        # the striped cloth: over the crown, and a stiff lappet down each side
        crown = smax(np.abs(head - 0.036) - 0.036, 0.800 - Y, 0.016)
        slope = 0.60 + 0.30 * np.clip((0.95 - Y) / 0.95, 0, 1); lap = np.maximum(np.maximum(ax - slope, 0.44 - ax), np.maximum(Y - 0.98 + 0.45 * np.maximum(0, ax - 0.45), -Y - 0.2)) * 0.9
        lap = smax(lap, np.abs(Z - 0.06) - 0.185 + 0.10 * np.clip((ax - 0.55) / 0.4, 0, 1), 0.03); cl = np.minimum(crown, lap)
        k = np.where(crown < lap, ax * 7.2 + 0.5, Y * 7.6) % 1; cl = cl + 0.014 * (1 - sstep(0.0, 0.13, np.minimum(k, 1 - k)))
        band = smax(np.abs(head - 0.050) - 0.036, np.abs(Y - 0.790) - 0.050, 0.012); band = np.maximum(band, 0.10 - Z)
        gem = np.minimum(ellip(X, Y, Z, (0, 0.800, 0.585), (0.105, 0.105, 0.050)), 9)
        fuse = np.minimum(cone(X, Y, Z, (0, 1.10, 0), (0, 1.215, 0), 0.165, 0.150), torus(X, Y, Z, (0, 1.205, 0), 0.135, 0.032)); fuse = np.minimum(fuse, cone(X, Y, Z, (0.0, 1.20, 0), (0.055, 1.42, 0.02), 0.046, 0.036) - 0.006 * np.cos(Y * 95 + 3 * np.arctan2(Z, X)))
        return hd, eye, cl, band, gem, fuse, (X, Y, Z), np.where(crown < lap, np.floor(ax * 7.2 + 0.5), np.floor(Y * 7.6)) % 2

    def solid(x, y, z):
        hd, eye, cl, band, gem, fuse, q, _ = parts(x, y, z)
        d = np.minimum(np.minimum(np.minimum(hd, cl), np.minimum(band, gem)), np.minimum(fuse, eye))
        bite = 0.24 - np.sqrt((q[0] + 0.88) ** 2 + (q[1] - 0.52) ** 2 + (q[2] - 0.1) ** 2) + 0.05 * noise(x, y, z, 4, 3)                 # a corner of the cloth is gone
        return smax(d, bite, 0.012) + rough(x, y, z, 31, 1.3) + 0.026 * cracks(x, y, z, 34, 1.15, 0.035)

    def color(p):
        x, y, z = p['x'], p['y'], p['z']; hd, eye, cl, band, gem, fuse, (X, Y, Z), k = parts(x, y, z); c = sandstone(p, 31, 0.0, bed=0.07, dusty=0.4)
        near = lambda d: d < np.minimum.reduce([hd, eye, cl, band, gem, fuse]) + 0.004; worn = sstep(-0.45, 0.05, noise(x, y, z, 2.6, 40) + 0.15)
        c = pick(c, near(cl), mix(c, np.where((k < 1)[..., None], glaze(p, 3), gold(p, 3)), 0.74 * worn))
        visor = (np.abs(X) < 0.44) & (np.abs(Y - 0.50) < 0.25) & (Z > 0.33) & (Z < 0.47); c = pick(c, visor & near(hd), mix(c, '#4c3230', 0.72))
        c = pick(c, near(eye), glaze(p, 7, '#118a90', '#4fe0d2', '#d6fff2', 0.09)); c = pick(c, near(band), mix(c, gold(p, 5), 0.85 * worn)); c = pick(c, near(gem), mix(c, ramp(0.5 + 0.5 * p['ny'] + 0.2 * noise(x, y, z, 6, 2), (0, '#7d1f1c'), (0.6, '#d6452f'), (1, '#ff9a6a')), 0.9))
        c = pick(c, near(fuse), mix(c, sandstone(p, 33, -0.18), 0.8))
        return c
    return solid, color


def reeds(x, z, r, n=8, depth=0.10):
    """A shaft like a bundle of stems."""
    rho, th = np.hypot(x, z), np.arctan2(z, x); k = ((th * n / (2 * np.pi)) % 1 - 0.5) * 2
    return rho - r * (1 - depth * k * k * 1.6)


@asset('column', (-0.36, -0.06, -0.36), (0.36, 1.62, 0.36), 800, h=0.0095, px=512, squash=0.9)
def _():
    rng = np.random.default_rng(8); sc = scoops(rng, (0, 0.05, 0), (0.33, 0.08, 0.33), 7, (0.02, 0.05), (0.07, 0.18))

    def shape(x, y, z):
        r = 0.205 - 0.022 * np.clip(y, 0, 1.5); sh = reeds(x, z, r) * 0.95
        sh = smax(sh, y - 1.40 - 0.15 * noise(x, 0 * y, z, 3.4, 5) - 0.22 * x, 0.015)                         # snapped across
        sh = np.minimum(sh, smax(np.hypot(x, z) - r_at(1.0) + 0.004, np.abs(y - 1.005) - 0.066, 0.01))
        for yy in (0.955, 1.005, 1.055): sh = smin(sh, torus(x, y, z, (0, yy, 0), r_at(yy), 0.026), 0.008)
        ft = chip(box(x, y, z, (0, 0.03, 0), (0.33, 0.085, 0.33), 0.022), x, y, z, sc); ft = smin(ft, torus(x, y, z, (0, 0.145, 0), 0.205, 0.045), 0.012)
        return np.minimum(sh, ft) + rough(x, y, z, 12, 0.9) + 0.014 * cracks(x, y, z, 21, 1.4, 0.040)

    def r_at(y): return 0.200 - 0.022 * y

    def color(p):
        x, y, z = p['x'], p['y'], p['z']; c = sandstone(p, 12, 0.02); worn = sstep(-0.25, 0.30, noise(x, y, z, 3.0, 9)); rho = np.hypot(x, z)
        ring = (np.abs(y - 1.005) < 0.078) & (rho > 0.165); k = np.floor((y - 0.93) / 0.05) % 2
        c = pick(c, ring, mix(c, np.where((k < 1)[..., None], glaze(p, 4), hexc('#c85a38') * np.ones(c.shape, F)), 0.70 * worn))
        petal = np.abs(((np.arctan2(z, x) * 8 / (2 * np.pi)) % 1) - 0.5) * 2; c = pick(c, (y > 0.17) & (y < 0.17 + 0.20 * (1 - petal ** 2)) & (rho > 0.15), mix(c, occlude(hexc('#23918f') * np.ones(c.shape, F), p['ao'], WARM), 0.55 * worn))
        return c
    return shape, color


@asset('capital', (-0.40, -0.06, -0.40), (0.40, 0.62, 0.40), 560, h=0.0085, px=256, blur=0.9)
def _():
    """The lotus head of a column."""
    prof = profile([(0.185, -0.08), (0.185, 0.02), (0.200, 0.12), (0.245, 0.27), (0.330, 0.40), (0.350, 0.43)], 18)

    def shape(x, y, z):
        rho, th = np.hypot(x, z), np.arctan2(z, x); bell = poly2(rho, y, [(0, -0.08)] + prof + [(0.0, 0.43)])
        k = ((th * 8 / (2 * np.pi)) % 1 - 0.5) * 2; k2 = ((th * 8 / (2 * np.pi) + 0.5) % 1 - 0.5) * 2
        big = np.abs(k) - np.sqrt(np.clip(1 - np.clip((y - 0.05) / 0.36, 0, 1) ** 2, 0, 1)); sm = np.abs(k2) - 0.7 * np.sqrt(np.clip(1 - np.clip((y - 0.05) / 0.25, 0, 1) ** 2, 0, 1))
        lift = sstep(0.03, 0.06, y) * (1 - sstep(0.36, 0.40, y)); bell = bell - 0.016 * sstep(0.12, -0.04, big) * lift - 0.012 * sstep(0.12, -0.04, sm) * lift
        ab = box(x, y, z, (0, 0.485, 0), (0.255, 0.065, 0.255), 0.018)
        for yy in (0.0, 0.040): bell = smin(bell, torus(x, y, z, (0, yy, 0), 0.186, 0.022), 0.006)
        return np.minimum(bell, ab) + rough(x, y, z, 14, 0.8) + 0.014 * cracks(x, y, z, 18, 1.8, 0.045), big, sm

    def color(p):
        x, y, z = p['x'], p['y'], p['z']; _, big, sm = shape(x, y, z); c = sandstone(p, 14, 0.02, dusty=0); worn = sstep(-0.35, 0.2, noise(x, y, z, 3.2, 9) + 0.1); on = (y > 0.055) & (y < 0.415) & (p['ny'] < 0.5)
        c = pick(c, on & (big < 0), mix(c, glaze(p, 4), 0.75 * worn)); c = pick(c, on & (sm < 0), mix(c, occlude(hexc('#d0603c') * np.ones(c.shape, F), p['ao'], WARM), 0.75 * worn))
        return c
    return (lambda x, y, z: shape(x, y, z)[0]), color


@asset('obelisk', (-0.42, -0.06, -0.42), (0.42, 2.62, 0.42), 520, h=0.0125, px=512, squash=0.9)
def _():
    """Four sides of picture writing: sun, bomb, flame, water, robot, crescent."""
    rng = np.random.default_rng(9); sc = scoops(rng, (0, 0.05, 0), (0.39, 0.095, 0.39), 7, (0.015, 0.035), (0.06, 0.13)) + scoops(rng, (0, 1.2, 0), (0.24, 1.0, 0.24), 7, (0.015, 0.03), (0.08, 0.2))

    def glyph(k, u, v):
        rho = np.hypot(u, v)
        if k == 0:
            th = np.arctan2(v, u); return np.minimum(rho - 0.042, np.maximum(np.abs(((th * 8 / (2 * np.pi)) % 1) - 0.5) * 2 * np.pi / 8 * rho - 0.012, np.maximum(0.060 - rho, rho - 0.092)))
        if k == 1: return np.minimum(np.hypot(u, v + 0.018) - 0.062, np.minimum(box2(u - 0.034, v - 0.048, 0.018, 0.018), seg2(u, v, (0.040, 0.062), (0.080, 0.090)) - 0.009))
        if k == 2: return np.maximum(vesica(v, u + 0.022 * np.sin(v * 26), 0.092, 0.046), 0.013 - np.hypot(u, v + 0.030))
        if k == 3: return np.minimum.reduce([np.abs(v - o - 0.016 * np.sin(u * 62)) - 0.010 for o in (-0.045, 0.0, 0.045)] ) + np.maximum(0, np.abs(u) - 0.090) * 9
        if k == 4: return np.minimum(np.maximum(box2(u, v, 0.082, 0.066), -np.minimum(box2(np.abs(u) - 0.030, v, 0.012, 0.030), 9)), box2(u, v - 0.082, 0.020, 0.016))
        return np.maximum(rho - 0.078, 0.066 - np.hypot(u - 0.034, v - 0.014))
    ORDER = [[0, 1, 3, 4, 2, 5], [4, 2, 5, 0, 1, 3], [1, 5, 0, 3, 4, 2], [3, 0, 2, 1, 5, 4]]

    def shape(x, y, z):
        w = 0.262 - 0.036 * np.clip(y, 0, 2.12); d = square(x, z, w, 0.016); tip = (np.maximum(np.abs(x), np.abs(z)) - 0.185 + (y - 2.12) * 0.50) * 0.89; d = np.where(y > 2.12, tip, d)
        signs = np.full(np.shape(x), 9.0, F)
        for i, (a, b) in enumerate(((x, z), (-x, -z), (-z, x), (z, -x))):
            on = b > np.abs(a) * 0.98; g = np.full(np.shape(x), 9.0, F)
            for j, k in enumerate(ORDER[i]): g = np.minimum(g, glyph(k, a, y - 1.86 + j * 0.262))
            fr = np.abs(np.abs(a) - (w - 0.045)) - 0.006; fr = np.maximum(fr, np.abs(y - 1.22) - 0.80); signs = np.where(on, np.minimum(g, fr), signs)
        d = np.where(y < 2.12, smax(d, -np.maximum(signs, w - 0.020 - np.maximum(np.abs(x), np.abs(z))), 0.006), d)
        st = np.minimum(box(x, y, z, (0, 0.05, 0), (0.395, 0.095, 0.395), 0.022), box(x, y, z, (0, 0.20, 0), (0.325, 0.075, 0.325), 0.020))
        return chip(np.minimum(d, st), x, y, z, sc) + rough(x, y, z, 17, 0.8) + 0.018 * cracks(x, y, z, 19, 1.2, 0.04), signs

    def color(p):
        x, y, z = p['x'], p['y'], p['z']; _, g = shape(x, y, z); c = sandstone(p, 17, 0.0)
        c = pick(c, (g < 0.004) & (y > 0.30) & (y < 2.05), mix(c, glaze(p, 6, size=0.05), 0.80 * sstep(-0.45, 0.1, noise(x, y, z, 2.6, 5) + 0.1)))
        return mix(c, gold(p, 8), sstep(2.12, 2.15, y) * 0.95)
    return (lambda x, y, z: shape(x, y, z)[0]), color


def box2(u, v, a, b):
    p, q = np.abs(u) - a, np.abs(v) - b
    return np.hypot(np.maximum(p, 0), np.maximum(q, 0)) + np.minimum(np.maximum(p, q), 0)


@asset('brazier', (-0.34, -0.06, -0.34), (0.34, 0.86, 0.34), 900, h=0.0072, px=512, squash=0.9, blur=0.8)
def _():
    """A bronze fire bowl on a little temple post (the flames are drawn by the game)."""
    bowl = [(0, 0.555), (0.075, 0.560)] + profile([(0.105, 0.575), (0.215, 0.625), (0.272, 0.710), (0.280, 0.775)], 10) + [(0.300, 0.790), (0.296, 0.812), (0.252, 0.808), (0.235, 0.745), (0.17, 0.700), (0, 0.690)]

    def post(x, y, z):
        w = np.interp(y, [-0.1, 0.075, 0.095, 0.40, 0.415, 0.44, 0.455, 0.505, 0.60], [0.235, 0.235, 0.192, 0.142, 0.160, 0.160, 0.140, 0.182, 0.182]).astype(F); d = smax(square(x, z, w, 0.02) * 0.85, y - 0.560, 0.014)
        for a, b in ((x, z), (z, x)): d = smax(d, -np.maximum(np.maximum(np.abs(a) - 0.092 + 0.10 * y, np.abs(y - 0.245) - 0.110), np.interp(y, [0.09, 0.40], [0.192, 0.142]) - 0.014 - np.abs(b)), 0.006)
        return d + rough(x, y, z, 22, 0.6) + 0.012 * cracks(x, y, z, 24, 2.2, 0.05)

    def metal(x, y, z):
        rho, th = np.hypot(x, z), np.arctan2(z, x); d = poly2(rho, y, bowl) - 0.003; k = ((th * 8 / (2 * np.pi)) % 1 - 0.5) * 2 * np.pi / 8
        d = np.minimum(d, np.sqrt((rho * np.sin(k)) ** 2 + (rho * np.cos(k) - 0.268) ** 2 + (y - 0.690) ** 2) - 0.026)               # studs
        for s in (-1, 1): d = np.minimum(d, torus(x, y, z, (s * 0.292, 0.745, 0), 0.050, 0.012, 2))                                       # rings
        return d

    def coals(x, y, z):
        a, _ = cells(x, y, z, 0.085, 5); return smax(ellip(x, y, z, (0, 0.715, 0), (0.232, 0.062, 0.232)) + 0.026 * np.clip(a - 0.35, 0, 1), 0.70 - y, 0.01), a

    def sdf(x, y, z): return np.minimum(np.minimum(post(x, y, z), metal(x, y, z)), coals(x, y, z)[0])

    def color(p):
        x, y, z = p['x'], p['y'], p['z']; a, m = post(x, y, z), metal(x, y, z); e, q = coals(x, y, z); c = sandstone(p, 22)
        for u, v in ((x, z), (z, x)): c = pick(c, (np.abs(u) < 0.085 - 0.10 * y) & (np.abs(y - 0.245) < 0.112) & (np.abs(v) > 0.10) & (p['cav'] < 0.75), mix(c, glaze(p, 9, size=0.05), 0.70 * sstep(-0.5, 0.0, noise(x, y, z, 3, 6))))
        br = ramp(0.34 + 0.55 * p['edge'] + 0.18 * p['ny'] + 0.16 * noise(x, y, z, 8, 3), (0, '#4f2a12'), (0.45, '#a8672a'), (0.8, '#e0a24a'), (1, '#ffe2a0')); br = mix(br, '#2f8f80', 0.55 * sstep(0.35, 0.8, noise(x, y, z, 4.5, 11)) * (1 - p['edge']))
        c = pick(c, m < a, occlude(mix(br, '#2c160a', 0.5 * p['cav']), p['ao'], (0.42, 0.28, 0.24)))
        return pick(c, e < np.minimum(a, m), ramp(1.15 - 1.5 * q + 0.2 * noise(x, y, z, 12, 2), (0, '#ffb03a'), (0.35, '#e0481a'), (0.7, '#54170d'), (1, '#1f0f0c')))
    return sdf, color


@asset('palm', (-0.32, -0.10, -0.32), (0.86, 2.28, 0.32), 620, h=0.0115, px=256, squash=1.0, blur=0.8)
def _():
    """A leaning palm trunk (its crown is leaves, grown by the game from the top: see PALM in desert3d.js)."""
    P = lambda t: np.array((0.50 * t * t, -0.08 + 2.24 * t, 0.03 * math.sin(t * 5))); pts = [P(i / 16) for i in range(17)]

    def bark(x, y, z):
        best = np.full(np.shape(x), 9.0, F); s = np.zeros(np.shape(x), F); a = np.zeros(np.shape(x), F); L0 = 0.0
        for i, (p0, p1) in enumerate(zip(pts, pts[1:])):
            ab = p1 - p0; L = float(np.linalg.norm(ab)); f = ab / L; t = np.clip((x - p0[0]) * f[0] + (y - p0[1]) * f[1] + (z - p0[2]) * f[2], 0, L); q = [x - p0[0] - f[0] * t, y - p0[1] - f[1] * t, z - p0[2] - f[2] * t]
            d = np.sqrt(q[0] ** 2 + q[1] ** 2 + q[2] ** 2); w = d < best; best[w] = d[w]; s[w] = (L0 + t)[w]; a[w] = np.arctan2(q[2], q[0] * f[1] - q[1] * f[0])[w]; L0 += L
        u = s / L0; r = 0.092 - 0.026 * u + 0.075 * np.exp(-u * 13) + 0.030 * sstep(0.90, 1.0, u); saw = (s * 10.5 + 0.10 * np.sin(a * 3 + np.floor(s * 10.5) * 2.1)) % 1
        return best - r - 0.024 * saw * (1 - 0.35 * (np.abs(np.sin(a * 4 + np.floor(s * 10.5) * 0.9)) < 0.25)), saw, u

    def color(p):
        x, y, z = p['x'], p['y'], p['z']; _, saw, u = bark(x, y, z)
        c = ramp(0.10 + 0.72 * saw + 0.18 * noise(x, y, z, 7, 3) + 0.25 * p['edge'], (0, '#50301a'), (0.45, '#96683c'), (0.8, '#c99a62'), (1, '#edc890')); c = mix(c, '#7d8a3c', 0.35 * sstep(0.86, 1.0, u))
        return occlude(mix(c, '#2f1a0e', 0.4 * p['cav']), p['ao'], (0.40, 0.29, 0.26))
    return (lambda x, y, z: bark(x, y, z)[0]), color


# ---------------------------------------------------------------- pack: atlases + geometry module
def pack():
    """Like the forest's, under its own names: s (2048, normals at half size) for the scenery, d (1024) for what the per-frame layer draws too."""
    from enemy_kit import squeeze
    fk.pack('desert', squeeze, 80)


if __name__ == '__main__':
    cmd, args = (sys.argv[1] if len(sys.argv) > 1 else 'names'), sys.argv[2:]
    if cmd == 'names': print(' '.join(ASSETS))
    elif cmd == 'preview': fk.preview(args[0], args[1:], ground=(0.72, 0.46, 0.22), turn=float(os.environ.get('TURN', 0)), far=float(os.environ.get('FAR', 1)), elev=float(os.environ.get('ELEV', 54)))
    elif cmd == 'bake':
        for n in args: fk.bake(n)
    elif cmd == 'pack': pack()
