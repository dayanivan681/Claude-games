"""Bomblast · forest kit (world 1).

Sculpts the forest's props as signed-distance fields (numpy), meshes them at high resolution, and lets Blender
(bpy, headless: `pip install bpy scikit-image scipy pillow`) decimate, unwrap and bake them: colour with
ambient occlusion, and tangent normals. Everything is generated here; no external assets.

  python3 forest_kit.py preview out.png name [name...]   quick Cycles render of the high-poly sculpts
  python3 forest_kit.py bake name [name...]              low-poly + textures into $FOREST_CACHE (one process each)
  python3 forest_kit.py pack                             atlas + geometry into ../models/ (what the game loads)
  python3 forest_kit.py names

Game space: x right, y up, z toward the camera; one unit per tile, floor at y = 0.
"""
import base64, json, math, os, sys
import numpy as np
from scipy.ndimage import map_coordinates
from scipy.spatial import cKDTree

F = np.float32
HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.environ.get('FOREST_CACHE', os.path.join(HERE, '.cache'))
OUT = os.path.join(HERE, '..', 'models')
FLOOR = -0.045          # props reach a little under the turf

# ---------------------------------------------------------------- maths, noise, distance functions
_lat, _trees = {}, {}


def noise(x, y, z, f, seed=0):
    k = seed % 89
    if k not in _lat:
        _lat[k] = np.random.default_rng(1000 + k).uniform(-1, 1, (24, 24, 24)).astype(F)
    c = np.stack([np.ravel(x) * f + seed * 1.7, np.ravel(y) * f + seed * 0.9, np.ravel(z) * f + seed * 2.3])
    n = map_coordinates(_lat[k], c, order=3, mode='grid-wrap', prefilter=False)
    return np.clip(n * 2.4, -1, 1).reshape(np.shape(x)).astype(F)


def fbm(x, y, z, f, seed=0, octs=3):
    a, amp, s = 0, 0.5, 0
    for o in range(octs):
        a = a + amp * noise(x, y, z, f, seed + o * 7); s += amp; amp *= 0.5; f *= 2.03
    return a / s


def cells(x, y, z, size, seed=0):
    """Distance to the nearest and second nearest jittered point (cellular noise), in units of `size`."""
    k = (round(size, 4), seed)
    if k not in _trees:
        n = int(2.6 / size) + 1
        g = np.stack(np.meshgrid(*[np.arange(n)] * 3, indexing='ij'), -1).reshape(-1, 3)
        _trees[k] = cKDTree((g + np.random.default_rng(seed).uniform(0, 1, g.shape)) * size - 1.3)
    d, _ = _trees[k].query(np.stack([np.ravel(x), np.ravel(y), np.ravel(z)], -1), k=2, workers=1)
    return (d[:, 0] / size).reshape(np.shape(x)).astype(F), (d[:, 1] / size).reshape(np.shape(x)).astype(F)


def sstep(a, b, t):
    t = np.clip((t - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b * (1 - h) + a * h - k * h * (1 - h)


def smax(a, b, k):
    return -smin(-a, -b, k)


def box(x, y, z, c, b, r=0.0):
    qx, qy, qz = np.abs(x - c[0]) - b[0] + r, np.abs(y - c[1]) - b[1] + r, np.abs(z - c[2]) - b[2] + r
    return np.sqrt(np.maximum(qx, 0) ** 2 + np.maximum(qy, 0) ** 2 + np.maximum(qz, 0) ** 2) + np.minimum(np.maximum(qx, np.maximum(qy, qz)), 0) - r


def ball(x, y, z, c, r):
    return np.sqrt((x - c[0]) ** 2 + (y - c[1]) ** 2 + (z - c[2]) ** 2) - r


def ellip(x, y, z, c, r):
    a, b, e = (x - c[0]) / r[0], (y - c[1]) / r[1], (z - c[2]) / r[2]
    k0 = np.sqrt(a * a + b * b + e * e)
    k1 = np.sqrt((a / r[0]) ** 2 + (b / r[1]) ** 2 + (e / r[2]) ** 2)
    return k0 * (k0 - 1) / np.maximum(k1, 1e-6)


def cone(x, y, z, a, b, ra, rb):
    """Capsule from a (radius ra) to b (radius rb)."""
    ab = [b[i] - a[i] for i in range(3)]
    L = sum(v * v for v in ab)
    t = np.clip(((x - a[0]) * ab[0] + (y - a[1]) * ab[1] + (z - a[2]) * ab[2]) / L, 0, 1)
    return np.sqrt((x - a[0] - ab[0] * t) ** 2 + (y - a[1] - ab[1] * t) ** 2 + (z - a[2] - ab[2] * t) ** 2) - (ra + (rb - ra) * t)


def torus(x, y, z, c, R, r, axis=1):
    p = [x - c[0], y - c[1], z - c[2]]
    h = p.pop(axis)
    return np.hypot(np.hypot(p[0], p[1]) - R, h) - r


def seg2(u, v, a, b):
    ex, ey = b[0] - a[0], b[1] - a[1]
    t = np.clip(((u - a[0]) * ex + (v - a[1]) * ey) / (ex * ex + ey * ey), 0, 1)
    return np.hypot(u - a[0] - ex * t, v - a[1] - ey * t)


def vesica(u, v, half, wid):
    """Leaf shape: pointed at u = ±half, `wid` wide in the middle."""
    R = (half * half + wid * wid) / (2 * wid)
    return np.hypot(u, np.abs(v) + R - wid) - R


def poly2(u, v, pts):
    d = (u - pts[0][0]) ** 2 + (v - pts[0][1]) ** 2
    s = np.ones_like(d)
    n = len(pts)
    for i in range(n):
        (x1, y1), (x0, y0) = pts[i], pts[i - 1]
        ex, ey, wx, wy = x0 - x1, y0 - y1, u - x1, v - y1
        t = np.clip((wx * ex + wy * ey) / (ex * ex + ey * ey), 0, 1)
        d = np.minimum(d, (wx - ex * t) ** 2 + (wy - ey * t) ** 2)
        c1, c2, c3 = v >= y1, v < y0, ex * wy > ey * wx
        s = np.where((c1 & c2 & c3) | (~c1 & ~c2 & ~c3), -s, s)
    return s * np.sqrt(d)


def frame(p, c, fwd, up):
    """Local coordinates (along fwd, sideways, along the normal) of points around c."""
    f = np.array(fwd, F); f /= np.linalg.norm(f)
    s = np.cross(f, np.array(up, F)); s /= np.linalg.norm(s)
    n = np.cross(s, f)
    q = [p[i] - c[i] for i in range(3)]
    return [q[0] * a[0] + q[1] * a[1] + q[2] * a[2] for a in (f, s, n)]


def leaf(x, y, z, c, fwd, up, half, wid, th, curl=0.3):
    u, s, n = frame((x, y, z), c, fwd, up)
    n = n + curl * (u * u + 2 * s * s) - 0.35 * np.abs(s) * curl * 2
    return smax(vesica(u, s, half, wid), np.abs(n) - th, 0.006), np.abs(s)


# ---------------------------------------------------------------- colour helpers (sRGB, 0..1)
def hexc(s):
    return np.array([int(s[i:i + 2], 16) for i in (1, 3, 5)], F) / 255


def ramp(t, *stops):
    t = np.clip(t, 0, 1)
    ps = [p for p, _ in stops]; cs = np.array([hexc(c) for _, c in stops])
    return np.stack([np.interp(t, ps, cs[:, i]) for i in range(3)], -1).astype(F)


def mix(a, b, t):
    if isinstance(a, str): a = hexc(a)
    if isinstance(b, str): b = hexc(b)
    t = np.clip(np.asarray(t, F), 0, 1)[..., None]
    return a * (1 - t) + b * t


def occlude(c, ao, tint=(0.34, 0.40, 0.46), k=1.0):
    a = np.clip(ao, 0, 1)[..., None] ** k
    return c * (np.array(tint, F) * (1 - a) + a)


# ---------------------------------------------------------------- shared surface treatments
def scoops(rng, c, b, n, depth, radius):
    """Chips knocked off the edges of a block: spheres that bite into its rim."""
    out = []
    for _ in range(n):
        ax = rng.integers(3); s = rng.choice([-1.0, 1.0], 3); t = rng.uniform(-1, 1)
        p = np.array([t * b[i] if i == ax else s[i] * b[i] for i in range(3)])
        nn = np.array([rng.uniform(-.4, .4) if i == ax else s[i] for i in range(3)]) + rng.normal(0, .22, 3)
        nn /= np.linalg.norm(nn)
        R = rng.uniform(*radius)
        out.append((np.array(c) + p + nn * (R - rng.uniform(*depth)), R))
    return out


def chip(d, x, y, z, sc, k=0.007):
    for c, R in sc:
        d = smax(d, R - np.sqrt((x - c[0]) ** 2 + (y - c[1]) ** 2 + (z - c[2]) ** 2), k)
    return d


def rough(x, y, z, seed, a=1.0):
    return a * (0.011 * noise(x, y, z, 3.1, seed) + 0.005 * noise(x, y, z, 8.3, seed + 3) + 0.0016 * noise(x, y, z, 24, seed + 5))


def cracks(x, y, z, seed, f=1.7, w=0.035):
    n = noise(x + 0.05 * noise(x, y, z, 7, seed + 1), y, z, f, seed)
    gate = sstep(0.1, 0.45, noise(x, y, z, 1.3, seed + 11))
    return (1 - sstep(0, w, np.abs(n))) * gate


def moss_cover(x, y, z, top, blobs, seed, drip=2.6):
    """0..1 how mossy a point is: patches on top that hang down the sides."""
    cov = np.full(np.shape(x), -1.0, F)
    for bx, bz, r in blobs:
        cov = np.maximum(cov, 1 - np.hypot(x - bx, z - bz) / r)
    cov = cov + 0.42 * noise(x, y * 0.4, z, 5.2, seed) + 0.16 * noise(x, y, z, 13, seed + 2)
    down = np.maximum(0, top - y)
    return np.clip((cov - down * drip * (1 - 0.6 * np.clip(noise(x, y * 0.15, z, 8.5, seed + 4), -1, 1))) / 0.28, 0, 1)


def moss_relief(x, y, z, seed, size=0.043):
    a, _ = cells(x, y, z, size, seed + 60)
    b, _ = cells(x, y, z, size * 0.45, seed + 61)
    return np.clip(1.15 - a, 0, 1) * 0.75 + np.clip(1.1 - b, 0, 1) * 0.25


def moss_color(p, seed):
    r = moss_relief(p['x'], p['y'], p['z'], seed)
    t = 0.02 + 0.80 * r + 0.24 * noise(p['x'], p['y'], p['z'], 3.4, seed) + 0.14 * p['ny']
    c = ramp(t, (0, '#28481a'), (0.35, '#436f22'), (0.68, '#6b972f'), (1, '#9dbd48'))
    return occlude(c, p['ao'], (0.30, 0.42, 0.34))


def stone_color(p, seed, tone=0.0, warm=0.0):
    x, y, z = p['x'], p['y'], p['z']
    t = 0.5 + tone + 0.30 * fbm(x, y, z, 2.6, seed + 20) + 0.10 * noise(x, y, z, 19, seed + 21)
    c = ramp(t, (0, '#7c8079'), (0.45, '#a3a297'), (0.8, '#c4bfae'), (1, '#d8d2c0'))
    c = mix(c, '#7d9391', 0.34 * sstep(0.1, 0.8, noise(x, y, z, 1.7, seed + 22)))
    c = mix(c, '#c9a77c', np.clip(warm + 0.30 * sstep(0.2, 0.9, noise(x, y, z, 2.1, seed + 23)), 0, 1))
    c = mix(c, '#efe9d8', 0.75 * p['edge'] ** 1.2)
    c = mix(c, '#474a43', 0.62 * p['cav'])
    c = mix(c, '#5f6a40', 0.45 * (1 - sstep(0.0, 0.16, y)) * (0.6 + 0.4 * noise(x, y, z, 9, seed)))
    return occlude(c, p['ao'])


# ---------------------------------------------------------------- the props
ASSETS = {}


def asset(name, lo, hi, tris, h=0.007, px=512, sheet='s', squash=0.62, blur=0.9):
    def reg(fn):
        ASSETS[name] = dict(make=fn, lo=lo, hi=hi, h=h, tris=tris, px=px, sheet=sheet, squash=squash, blur=blur)
        return fn
    return reg


def make_pillar(seed, glyph, blobs, extras=None):
    """Carved standing block: plinth, recessed sides, a worn slab on top with a sunken forest sign."""
    rng = np.random.default_rng(seed)
    top = 0.625
    sc = scoops(rng, (0, 0.53, 0), (0.445, 0.09, 0.445), 15, (0.02, 0.055), (0.07, 0.2)) \
        + scoops(rng, (0, 0.07, 0), (0.45, 0.075, 0.45), 9, (0.02, 0.045), (0.07, 0.16))

    def sign(x, z):
        if glyph == 'leaf':
            u, v = (x - z) * 0.7071, (x + z) * 0.7071
            g = vesica(u + 0.02, v, 0.27, 0.135)
            veins = np.abs(v) - 0.008
            for k in (-0.11, 0.0, 0.11):
                for s in (-1, 1):
                    veins = np.minimum(veins, seg2(u, v * s, (k, 0), (k + 0.075, 0.12)) - 0.0065)
            return smax(g, -veins, 0.006)
        if glyph == 'spiral':
            rho, th = np.hypot(x, z), np.arctan2(z, x)
            b = 0.088
            a = rho - b * th / (2 * np.pi)
            g = np.abs(a - b * np.round(a / b)) - 0.021
            return smax(smax(g, rho - 0.235, 0.01), 0.025 - rho, 0.01)
        g = seg2(x, z, (0.015, 0.02), (0.07, 0.235)) - 0.018         # clover: three leaves and a stem
        for k in range(3):
            an = -math.pi / 2 + k * 2 * math.pi / 3
            cx, cz = math.cos(an) * 0.118, math.sin(an) * 0.118 - 0.015
            lobe = np.minimum(np.hypot(x - cx - math.sin(an) * 0.038, z - cz + math.cos(an) * 0.038), np.hypot(x - cx + math.sin(an) * 0.038, z - cz - math.cos(an) * 0.038)) - 0.068
            lobe = smax(lobe, -(seg2(x, z, (cx * .4, cz * .4), (cx * 1.45, cz * 1.45)) - 0.006), 0.005)
            g = np.minimum(g, lobe)
        return g

    def base(x, y, z):
        d = box(x, y, z, (0, 0.05, 0), (0.455, 0.105, 0.455), 0.035)
        d = smin(d, box(x, y, z, (0, 0.30, 0), (0.405, 0.24, 0.405), 0.045), 0.02)
        d = smin(d, box(x, y, z, (0, 0.525, 0), (0.45, 0.1, 0.45), 0.04), 0.018)
        for a, b in ((x, z), (z, x)):       # a sunken panel with a raised lozenge on each side
            pn = np.maximum(np.abs(a) - 0.25, np.abs(y - 0.29) - 0.105)
            loz = np.abs(a) * 0.8 + np.abs(y - 0.29) * 1.25 - 0.085
            d = smax(d, -np.maximum(smax(pn, -loz, 0.01), 0.382 - np.abs(b)), 0.008)
        ring = np.abs(np.maximum(np.abs(x), np.abs(z)) + 0.06 * np.maximum(0, np.minimum(np.abs(x), np.abs(z)) - 0.27) - 0.335) - 0.012
        d = smax(d, -np.maximum(ring, top - 0.020 - y), 0.006)
        d = smax(d, -np.maximum(sign(x, z), top - 0.030 - y), 0.007)
        d = chip(d, x, y, z, sc)
        return d + rough(x, y, z, seed) + 0.017 * cracks(x, y, z, seed + 30)

    def moss_t(x, y, z):
        return moss_cover(x, y, z, top, blobs, seed + 40)

    def sdf(x, y, z):
        d = base(x, y, z)
        near = d < 0.08
        t = np.zeros_like(d); r = np.zeros_like(d)
        t[near] = moss_t(x[near], y[near], z[near]); r[near] = moss_relief(x[near], y[near], z[near], seed)
        d = d - t * (0.008 + 0.024 * r)
        return np.minimum(d, extras(x, y, z)[0]) if extras else d

    def color(p):
        x, y, z = p['x'], p['y'], p['z']
        c = stone_color(p, seed)
        c = mix(c, moss_color(p, seed), sstep(0.12, 0.4, moss_t(x, y, z)))
        if extras:
            e, ec = extras(x, y, z, p)
            c = np.where((e < base(x, y, z) - 0.002)[..., None], ec, c)
        return c
    return sdf, color


def toadstools(spec, cap, spots, stem='#f3e6cb'):
    """A few small mushrooms; spec: (x, y, z, height, cap radius, lean x, lean z)."""
    def f(x, y, z, p=None):
        d = np.full(np.shape(x), 9.0, F); part = np.zeros(np.shape(x), F); hi = np.zeros(np.shape(x), F)
        for bx, by, bz, hh, r, lx, lz in spec:
            tx, ty, tz = bx + lx, by + hh, bz + lz
            st = cone(x, y, z, (bx, by, bz), (tx, ty, tz), r * 0.34, r * 0.24)
            cp = ellip(x, y, z, (tx, ty, tz), (r, r * 0.72, r))
            cp = smax(cp, -ellip(x, y, z, (tx, ty - r * 0.42, tz), (r * 0.86, r * 0.5, r * 0.86)), 0.006)
            m = np.minimum(st, cp)
            part = np.where(m < d, (cp < st).astype(F), part); hi = np.where(m < d, (y - ty) / r, hi); d = np.minimum(d, m)
        if p is None:
            return d, None
        a, _ = cells(x, y, z, 0.05, 77)
        c = mix(ramp(0.35 + 0.7 * hi, (0, cap[0]), (0.6, cap[1]), (1, cap[2])), spots, (1 - sstep(0.26, 0.34, a)) * (hi > 0.12))
        c = mix(hexc(stem) * np.ones(c.shape, F), c, part * (hi > -0.02))
        return d, occlude(c, p['ao'], (0.55, 0.42, 0.42))
    return f


@asset('pillarA', (-0.52, -0.06, -0.52), (0.52, 0.72, 0.52), 1000, sheet='d')
def _():
    return make_pillar(3, 'leaf', [(-0.40, 0.36, 0.30), (0.42, -0.42, 0.26)])


@asset('pillarB', (-0.52, -0.06, -0.52), (0.52, 0.82, 0.52), 1250)
def _():
    m = toadstools([(0.27, 0.62, 0.27, 0.135, 0.082, 0.015, 0.01), (0.385, 0.60, 0.17, 0.095, 0.055, 0.02, 0), (0.16, 0.61, 0.365, 0.085, 0.048, -0.015, 0.01)], ('#c9702c', '#ee9c42', '#ffc873'), '#fff3d4')
    return make_pillar(8, 'spiral', [(0.40, 0.30, 0.42), (-0.10, -0.44, 0.34)], m)


@asset('pillarC', (-0.52, -0.06, -0.52), (0.52, 0.72, 0.52), 1000)
def _():
    return make_pillar(14, 'clover', [(-0.30, -0.42, 0.44), (0.46, 0.10, 0.30), (-0.44, 0.30, 0.16)])


# ---- firewood: the breakable block -------------------------------------------------------------------------
def bark_log(x, y, z, r, L, seed, bend=0.0):
    """One log along z. Returns distance, 1 where the cut wood shows, radius and bark relief (for the colours)."""
    x = x - bend * z * z
    rad = np.hypot(x, y); ca, sa = x / (rad + 1e-5), y / (rad + 1e-5)
    rr = r * (1 + 0.045 * noise(ca * 0.8 + seed, sa * 0.8, z * 1.4, 1.0, seed + 5))
    rg = noise(ca * 1.0 + seed * 0.37, sa * 1.0, z * 0.55, 3.3, seed) + 0.35 * noise(ca, sa, z * 0.8, 8.0, seed + 1)
    ridge = sstep(0.02, 0.42, np.abs(rg))
    bark = smax(rad - rr - 0.015 * (ridge - 0.55), np.abs(z) - (L - 0.020), 0.012)
    end = L - 0.0022 * (0.5 + 0.5 * np.sin(rad * 210)) - 0.02 * (1 - sstep(0, 0.012, np.abs(sa * math.cos(seed) - ca * math.sin(seed)) * rad)) * (ca * math.cos(seed) + sa * math.sin(seed) > 0) * (rad < r * 0.7)
    core = smax(rad - (rr - 0.024), np.abs(z) - end, 0.008)
    return np.minimum(bark, core), (core < bark), rad / r, ridge


def make_logs(seed, spec, hull, moss_at, sprig=None):
    """A stack of logs (spec: x, y, z, r, half length, seed) tied with two turns of rope."""
    knots = [(-0.215, 0.7), (0.215, -0.4)]

    def rope(x, y, z):
        dh = poly2(x, y, hull) - 0.150
        s = np.arctan2(y - 0.26, x) * 0.36
        best = np.full(np.shape(x), 9.0, F); tw = np.zeros(np.shape(x), F)
        for z0, tilt in knots:
            for off in (-0.019, 0.019):
                a, b = dh - 0.010, z - z0 - off - 0.02 * np.sin(s * 3 + tilt)
                ph = np.arctan2(b, a)
                strand = np.cos(2 * ph + s * 115)
                d = np.hypot(a, b) - 0.0185 - 0.0035 * strand
                tw = np.where(d < best, strand, tw); best = np.minimum(best, d)
        return best, tw

    def parts(x, y, z):
        best = np.full(np.shape(x), 9.0, F); info = [np.zeros(np.shape(x), F) for _ in range(4)]
        for i, (cx, cy, cz, r, L, sd) in enumerate(spec):
            d, cut, rad, ridge = bark_log(x - cx, y - cy, z - cz, r, L, sd, 0.03 * math.sin(sd * 2.7))
            w = d < best
            for a, v in zip(info, (cut, rad, ridge, np.full(np.shape(x), i, F))): a[w] = v[w]
            best = np.minimum(best, d)
        return best, info

    def moss_t(x, y, z):
        return moss_cover(x, y, z, 0.56, moss_at, seed, 3.0) * (y > 0.2)

    def sdf(x, y, z):
        d, _ = parts(x, y, z)
        near = d < 0.06
        t = np.zeros_like(d); t[near] = moss_t(x[near], y[near], z[near]) * (0.010 + 0.022 * moss_relief(x[near], y[near], z[near], seed))
        d = np.minimum(d - t, rope(x, y, z)[0])
        return np.minimum(d, sprig(x, y, z)[0]) if sprig else d
    if sprig: sdf.thin = lambda x, y, z: sprig(x, y, z)[0]

    def color(p):
        x, y, z = p['x'], p['y'], p['z']
        d, (cut, rad, ridge, idx) = parts(x, y, z)
        tone = np.sin(idx * 2.4 + seed) * 0.10
        n = noise(x, y, z * 0.4, 9, seed)
        bark = ramp(ridge * 0.72 + 0.16 + tone + 0.13 * n + 0.25 * p['edge'], (0, '#4a2511'), (0.35, '#8a4a22'), (0.7, '#bd6f36'), (1, '#e39a58'))
        ring = 0.5 + 0.5 * np.sin(rad * 32 + 1.2 * noise(x, y, z, 7, seed + 2))
        wood = ramp(0.25 + 0.5 * ring + tone, (0, '#d8954b'), (0.5, '#f0bd74'), (1, '#ffe0a8'))
        wood = mix(wood, '#b56d30', 0.75 * (1 - sstep(0.0, 0.16, rad)) + 0.55 * sstep(0.74, 0.86, rad))
        c = np.where(cut[..., None] > 0.5, wood, bark)
        c = mix(c, '#3a1c0c', 0.5 * p['cav'] * (1 - 0.6 * cut))
        c = occlude(c, p['ao'], (0.36, 0.26, 0.26))
        c = mix(c, moss_color(p, seed), sstep(0.2, 0.5, moss_t(x, y, z)) * (cut < 0.5))
        rd, tw = rope(x, y, z)
        rc = occlude(ramp(0.5 + 0.5 * tw, (0, '#a8814a'), (0.45, '#e0bd7c'), (1, '#fbe6b2')), p['ao'], (0.45, 0.36, 0.3))
        c = np.where((rd < d + 0.001)[..., None], rc, c)
        if sprig:
            e, ec = sprig(x, y, z, p)
            c = np.where((e < np.minimum(d, rd) - 0.002)[..., None], ec, c)
        return c
    return sdf, color


def twig(base, leaves, stem='#6d4a26'):
    """A small shoot with a few leaves. leaves: (centre, forward, half length, half width)."""
    def f(x, y, z, p=None):
        d = np.full(np.shape(x), 9.0, F); cw = np.zeros(np.shape(x), F); isleaf = np.zeros(np.shape(x), F)
        for a, b in base:
            m = cone(x, y, z, a, b, 0.012, 0.009); d = np.minimum(d, m)
        for c, fw, hl, w in leaves:
            m, s = leaf(x, y, z, c, fw, (0, 1, 0.12), hl, w, 0.0085)
            b = m < d; cw[b] = (s[b] if np.ndim(s) else s) / w; isleaf[b] = 1; d = np.minimum(d, m)
        if p is None: return d, None
        lc = mix(ramp(0.35 + cw * 0.6 + 0.2 * p['ny'], (0, '#8cc63a'), (0.5, '#6eb02c'), (1, '#9fd44a')), '#d8ef8c', 1 - sstep(0.03, 0.10, cw))
        return d, occlude(mix(hexc(stem) * np.ones(lc.shape, F), lc, isleaf), p['ao'], (0.4, 0.5, 0.36))
    return f


HULL = [(-0.3, 0.15), (0.3, 0.15), (0.15, 0.412), (-0.15, 0.412)]


@asset('logsA', (-0.52, -0.06, -0.52), (0.52, 0.72, 0.52), 1000, sheet='d', blur=1.7)
def _():
    s = twig([((0.20, 0.55, 0.05), (0.25, 0.63, 0.02))], [((0.33, 0.655, 0.0), (1, 0.25, -0.1), 0.085, 0.04), ((0.235, 0.67, -0.075), (-0.1, 0.35, -1), 0.075, 0.036), ((0.20, 0.655, 0.10), (-0.35, 0.3, 1), 0.065, 0.032)])
    return make_logs(5, [(-0.30, 0.15, 0.00, 0.150, 0.445, 2), (0.0, 0.147, 0.01, 0.147, 0.425, 5), (0.30, 0.15, -0.01, 0.150, 0.44, 9), (-0.15, 0.410, 0.015, 0.152, 0.44, 12), (0.15, 0.408, -0.01, 0.148, 0.42, 17)], HULL, [(-0.22, -0.34, 0.24)], s)


@asset('logsB', (-0.52, -0.06, -0.52), (0.52, 0.72, 0.52), 1000, sheet='d', blur=1.7)
def _():
    return make_logs(11, [(-0.30, 0.15, 0.01, 0.148, 0.42, 21), (0.0, 0.15, -0.01, 0.150, 0.445, 26), (0.30, 0.147, 0.0, 0.147, 0.43, 31), (-0.15, 0.408, -0.01, 0.147, 0.425, 34), (0.15, 0.412, 0.01, 0.152, 0.445, 39)], HULL, [(0.26, 0.24, 0.22), (-0.3, 0.1, 0.12)])


@asset('logChunk', (-0.2, -0.2, -0.46), (0.2, 0.2, 0.46), 170, h=0.006, px=256, sheet='d', squash=1.0, blur=1.8)
def _():
    """One loose log: what a broken stack throws around."""
    def sdf(x, y, z): return bark_log(x, y, z, 0.15, 0.42, 45)[0]

    def color(p):
        d, cut, rad, ridge = bark_log(p['x'], p['y'], p['z'], 0.15, 0.42, 45)
        bark = ramp(ridge * 0.75 + 0.18, (0, '#4a2511'), (0.35, '#8a4a22'), (0.7, '#bd6f36'), (1, '#e39a58'))
        wood = ramp(0.25 + 0.5 * (0.5 + 0.5 * np.sin(rad * 32)), (0, '#d8954b'), (0.5, '#f0bd74'), (1, '#ffe0a8'))
        wood = mix(wood, '#b56d30', 0.6 * (1 - sstep(0.0, 0.16, rad)) + 0.55 * sstep(0.74, 0.86, rad))
        return np.where(cut[..., None], wood, bark)
    sdf.floating = True
    return sdf, color


# ---- unbreakable obstacles ---------------------------------------------------------------------------------
@asset('mushroom', (-0.52, -0.06, -0.52), (0.52, 0.86, 0.52), 1300, blur=1.4)
def _():
    """Giant toadstools: a wide teal-to-violet cap and two youngsters on a mossy mound."""
    spec = [(0.03, 0.02, -0.03, 0.50, 0.405, 0.0, 0.0), (-0.30, 0.02, 0.27, 0.235, 0.165, -0.02, 0.02), (0.31, 0.02, 0.31, 0.165, 0.125, 0.02, 0.02)]

    def caps(x, y, z):
        best = np.full(np.shape(x), 9.0, F); info = [np.zeros(np.shape(x), F) for _ in range(4)]   # part (0 stem, 1 cap, 2 gills), height, radial, spot
        for i, (bx, by, bz, hh, r, lx, lz) in enumerate(spec):
            tx, ty, tz = bx + lx, by + hh, bz + lz
            dx, dy, dz = x - tx, y - ty, z - tz
            rho, th = np.hypot(dx, dz), np.arctan2(dz, dx)
            st = cone(x, y, z, (bx, 0, bz), (tx, ty, tz), r * 0.36, r * 0.21)
            st = smin(st, ellip(x, y, z, (bx, 0.02, bz), (r * 0.48, r * 0.36, r * 0.48)), 0.05) + 0.004 * np.sin(np.arctan2(z - bz, x - bx) * 11)
            st = np.minimum(st, torus(x, y, z, (tx, ty - r * 0.34, tz), r * 0.25, r * 0.055))          # skirt
            wob = 1 + 0.035 * np.sin(th * 3 + i) + 0.02 * np.sin(th * 7 + 2 * i)
            dome = ellip(x, y, z, (tx, ty - r * 0.05, tz), (r * wob.mean() if np.ndim(wob) == 0 else r, r * 0.62, r)) - 0.02 * r * np.sin(th * 5 + i)
            under = ellip(x, y, z, (tx, ty - r * 0.40, tz), (r * 0.93, r * 0.52, r * 0.93))
            gill = 0.012 * r / 0.4 * np.sin(th * 34) * sstep(0.2, 0.5, rho / r)
            cap = smax(dome, -(under + gill), 0.022)
            sp = np.zeros(np.shape(x), F)
            for k in range(11 if i == 0 else 6):                                                          # raised warts, spiralling out from the top
                a = k * 2.39996 + i; q = r * 0.90 * math.sqrt((k + 0.35) / (11.5 if i == 0 else 6.5)); yy = ty - r * 0.05 + r * 0.62 * math.sqrt(max(0.0, 1 - (q / r) ** 2))
                w = ellip(x, y, z, (tx + math.cos(a) * q, yy - r * 0.02, tz + math.sin(a) * q), tuple(np.array((0.16, 0.085, 0.16)) * r * (1.15 - 0.5 * q / r) * (0.8 + 0.4 * ((k * 7) % 5) / 4))) + 0.006 * noise(x, y, z, 16, 3)
                sp = np.where(w < cap, 1, sp); cap = smin(cap, w, 0.012)
            m = np.minimum(st, cap); w = m < best
            part = np.where(cap < st, np.where(under < dome * 0 + 0.028, 2, 1), 0)
            for a, v in zip(info, (part, dy / r, rho / r, sp)): a[w] = np.asarray(v, F)[w]
            best = np.minimum(best, m)
        return best, info

    def mound(x, y, z):
        return ellip(x, y, z, (0, -0.02, 0.02), (0.47, 0.085, 0.45)) - 0.02 * moss_relief(x, y, z, 5) + 0.012 * noise(x, y, z, 5, 3)

    def sdf(x, y, z):
        return np.minimum(caps(x, y, z)[0], mound(x, y, z))

    def color(p):
        x, y, z = p['x'], p['y'], p['z']
        d, (part, hi, rad, sp) = caps(x, y, z)
        cap = ramp(0.12 + 0.88 * np.clip(rad, 0, 1) + 0.07 * noise(x, y, z, 6, 2), (0, '#7be3d6'), (0.35, '#35b9c4'), (0.68, '#3f73d6'), (1, '#6a45c9'))
        cap = mix(cap, '#b9a4ff', 0.6 * sstep(0.93, 1.0, rad))
        cap = mix(cap, '#fdf6dc', sp)
        gills = ramp(0.5 + 0.5 * np.sin(np.arctan2(z, x) * 34), (0, '#9d86c9'), (1, '#efe0ff'))
        stem = ramp(0.6 + 0.4 * noise(x, y * 0.3, z, 14, 4), (0, '#d9c3a8'), (1, '#fdf0d8'))
        c = np.where(part[..., None] == 1, cap, np.where(part[..., None] == 2, gills, stem))
        c = occlude(c, p['ao'], (0.42, 0.40, 0.58))
        return np.where((mound(x, y, z) < d)[..., None], moss_color(p, 5), c)
    return sdf, color


def crag(x, y, z, c, r, seed, squash=(1, 0.8, 1), n=22, k=0.022):
    """A chunky rock: a ball cut by many planes."""
    rng = np.random.default_rng(seed)
    px, py, pz = (x - c[0]) / squash[0], (y - c[1]) / squash[1], (z - c[2]) / squash[2]
    d = np.sqrt(px * px + py * py + pz * pz) - r * 1.12
    for i in range(n):
        a, h = i * 2.39996 + rng.uniform(-.3, .3), 1 - (2 * i + 1) / n * 1.0 + rng.uniform(-.12, .12)
        h = max(-0.95, min(0.98, h)); s = math.sqrt(1 - h * h)
        d = smax(d, px * math.cos(a) * s + py * h + pz * math.sin(a) * s - r * rng.uniform(0.80, 0.98), k)
    return d * min(squash)


@asset('boulder', (-0.52, -0.06, -0.52), (0.52, 0.66, 0.52), 900)
def _():
    rocks = [((-0.04, 0.20, -0.06), 0.40, 3, (1, 0.86, 0.98)), ((0.28, 0.08, 0.24), 0.21, 7, (1, 0.8, 1)), ((-0.30, 0.05, 0.30), 0.15, 9, (1.1, 0.8, 1))]

    def base(x, y, z):
        d = np.full(np.shape(x), 9.0, F)
        for c, r, s, q in rocks: d = np.minimum(d, crag(x, y, z, c, r, s, q))
        return d + rough(x, y, z, 6, 0.9) + 0.02 * cracks(x, y, z, 9, 1.6, 0.05)

    def mt(x, y, z): return moss_cover(x, y, z, 0.50, [(-0.18, -0.15, 0.40), (0.30, 0.26, 0.12)], 12, 1.5)

    def sdf(x, y, z):
        d = base(x, y, z); near = d < 0.07; t = np.zeros_like(d)
        t[near] = mt(x[near], y[near], z[near]) * (0.008 + 0.024 * moss_relief(x[near], y[near], z[near], 12))
        return d - t

    def color(p):
        return mix(stone_color(p, 6, -0.02, 0.05), moss_color(p, 12), sstep(0.12, 0.4, mt(p['x'], p['y'], p['z'])))
    return sdf, color


# ---- the border wall ---------------------------------------------------------------------------------------
def make_wall(seed, lower, upper, blobs, cx=0.0):
    """One tile of dry-stone wall along x. Courses: rows of (x0, x1, z0, z1) blocks."""
    rng = np.random.default_rng(seed)
    stones = []
    for course, y0, y1 in ((lower, -0.04, 0.335), (upper, 0.335, 0.635)):
        for x0, x1, z0, z1 in course:
            dy = rng.uniform(-0.022, 0.028) if y0 > 0 else 0
            c = np.array([(x0 + x1) / 2, (y0 + y1) / 2 + dy / 2, (z0 + z1) / 2]); b = np.array([(x1 - x0) / 2 - 0.011, (y1 - y0) / 2 + dy / 2 - 0.008, (z1 - z0) / 2 - 0.011])
            stones.append((c, b, rng.uniform(-0.045, 0.045), rng.uniform(0.028, 0.05), scoops(rng, (0, 0, 0), b, 7, (0.012, 0.045), (0.06, 0.2)), rng.integers(1, 80), rng.uniform(-0.2, 0.2), rng.uniform(-0.1, 0.22), rng.uniform(-0.05, 0.05), rng.uniform(-0.05, 0.05)))

    def base(x, y, z):
        best = np.full(np.shape(x), 9.0, F); idx = np.zeros(np.shape(x), np.int32)
        for i, (c, b, a, r, sc, sd, _, _, tx, tz) in enumerate(stones):
            px, py, pz = x - c[0], y - c[1], z - c[2]
            py = py + px * tx + pz * tz                                                  # a slightly tilted top
            px, pz = px * math.cos(a) + pz * math.sin(a), pz * math.cos(a) - px * math.sin(a)
            d = box(px, py, pz, (0, 0, 0), b, r)
            near = d < 0.09
            if near.any():
                q = chip(d[near], px[near], py[near], pz[near], sc)
                d[near] = q + rough(px[near], py[near], pz[near], int(sd), 0.9) + 0.012 * cracks(px[near], py[near], pz[near], int(sd) + 3, 2.2, 0.05)
            w = d < best; idx[w] = i; best = np.minimum(best, d)
        core = box(x, y, z, (0, 0.25, 0), (0.475, 0.315, 0.40), 0.02)                    # packed earth between the stones
        w = core < best; idx[w] = -1
        return np.minimum(best, core), idx

    def mt(x, y, z): return moss_cover(x, y, z, 0.63, blobs, seed + 40, 2.2)

    def sdf(x, y, z):
        d, _ = base(x, y, z); near = d < 0.07; t = np.zeros_like(d)
        t[near] = mt(x[near], y[near], z[near]) * (0.008 + 0.024 * moss_relief(x[near], y[near], z[near], seed))
        return d - t

    def color(p):
        x, y, z = p['x'], p['y'], p['z']
        _, idx = base(x, y, z)
        tone = np.array([s[6] for s in stones] + [0], F)[idx]; warm = np.array([s[7] for s in stones] + [0], F)[idx]
        c = stone_color(p, seed, tone, warm)
        c = np.where((idx < 0)[..., None], occlude(ramp(0.5 + 0.5 * noise(x, y, z, 14, 3), (0, '#3b3a22'), (1, '#5e6a30')), p['ao']), c)
        return mix(c, moss_color(p, seed), sstep(0.12, 0.4, mt(x, y, z)))
    return sdf, color


WALLBOX = ((-0.53, -0.06, -0.50), (0.53, 0.74, 0.50))


@asset('wallA', *WALLBOX, 1000, h=0.0075)
def _():
    return make_wall(2, [(-0.5, 0.08, 0.02, 0.46), (0.08, 0.5, 0.05, 0.45), (-0.5, -0.1, -0.45, 0.03), (-0.1, 0.5, -0.46, 0.04)], [(-0.5, -0.12, -0.02, 0.45), (-0.12, 0.5, 0.06, 0.46), (-0.5, 0.14, -0.45, -0.02), (0.14, 0.5, -0.45, 0.06)], [(-0.34, -0.30, 0.30), (0.30, 0.42, 0.20)])


@asset('wallB', *WALLBOX, 1000, h=0.0075)
def _():
    return make_wall(6, [(-0.5, -0.05, 0.0, 0.46), (-0.05, 0.5, 0.02, 0.45), (-0.5, 0.2, -0.45, 0.02), (0.2, 0.5, -0.46, 0.02)], [(-0.5, 0.22, -0.10, 0.455), (0.22, 0.5, -0.02, 0.45), (-0.5, -0.02, -0.45, -0.10), (-0.02, 0.5, -0.46, -0.06)], [(0.36, 0.10, 0.34), (-0.2, 0.5, 0.18)])


@asset('wallC', *WALLBOX, 1000, h=0.0075)
def _():
    return make_wall(9, [(-0.5, -0.2, 0.0, 0.45), (-0.2, 0.22, 0.02, 0.46), (0.22, 0.5, 0.0, 0.45), (-0.5, 0.05, -0.46, 0.02), (0.05, 0.5, -0.45, 0.02)], [(-0.5, 0.0, -0.45, 0.455), (0.0, 0.5, 0.02, 0.46), (0.0, 0.5, -0.45, 0.02)], [(0.05, -0.42, 0.36), (-0.45, 0.38, 0.14)])


@asset('wallD', *WALLBOX, 1000, h=0.0075)
def _():
    return make_wall(17, [(-0.5, 0.0, 0.02, 0.45), (0.0, 0.5, 0.0, 0.46), (-0.5, 0.1, -0.45, 0.02), (0.1, 0.5, -0.45, 0.0)], [(-0.5, -0.22, 0.0, 0.45), (-0.22, 0.2, -0.02, 0.46), (0.2, 0.5, 0.04, 0.45), (-0.5, 0.06, -0.46, -0.01), (0.06, 0.5, -0.45, 0.02)], [(-0.42, 0.05, 0.30), (0.42, -0.36, 0.26), (0.1, 0.46, 0.14)])


# ---- corner guardian: a mossy stone owl --------------------------------------------------------------------
@asset('owl', (-0.56, -0.06, -0.56), (0.56, 1.46, 0.60), 1900, h=0.0085, px=1024, blur=1.2)
def _():
    rng = np.random.default_rng(4)
    sc = scoops(rng, (0, 0.10, 0), (0.49, 0.13, 0.49), 12, (0.02, 0.05), (0.08, 0.2))

    def body(x, y, z):
        ax = np.abs(x)
        d = chip(box(x, y, z, (0, 0.07, 0), (0.49, 0.15, 0.49), 0.04), x, y, z, sc)
        b = ellip(x, y, z, (0, 0.60, -0.02), (0.37, 0.50, 0.34))
        b = smin(b, ellip(x, y, z, (0, 0.93, 0.0), (0.355, 0.30, 0.33)), 0.10)
        b = smax(b, -(y - 0.16), 0.03)
        # ear tufts and the heavy brow that joins them
        u = cone(ax, y, z, (0.20, 1.10, 0.06), (0.335, 1.36, 0.0), 0.085, 0.022); b = smin(b, u, 0.05)
        b = smin(b, cone(ax, y, z, (0.02, 0.985, 0.335), (0.30, 1.13, 0.19), 0.036, 0.05), 0.028)
        # face discs, eyes, beak
        disc = np.sqrt((ax - 0.145) ** 2 + (y - 0.90) ** 2)
        b = smax(b, -np.maximum(disc - 0.125, 0.245 - z), 0.02)
        b = np.minimum(b, torus(ax, y, z, (0.145, 0.90, 0.262), 0.108, 0.024, 2))
        b = np.minimum(b, ball(ax, y, z, (0.145, 0.90, 0.238), 0.078))
        b = smin(b, cone(ax, y, z, (0, 0.875, 0.315), (0, 0.765, 0.362), 0.048, 0.016), 0.02)
        # folded wings
        w = ellip(ax, y, z, (0.335, 0.55, 0.0), (0.10, 0.34, 0.25)); b = smin(b, w, 0.02)
        for k in range(4):
            b = smax(b, -np.maximum(np.abs(y - 0.30 - 0.1 * k - 0.35 * z) - 0.011, 0.375 - ax), 0.012)
        # chest feathers: rows of scallops
        for r in range(4):
            yy = 0.66 - r * 0.115; off = 0.0 if r % 2 else 0.065
            cx = np.round((x - off) / 0.13) * 0.13 + off
            sca = np.abs(np.hypot((x - cx) * 1.0, np.minimum(y - yy, 0) * 1.1) - 0.056) - 0.0085
            sca = np.maximum(np.maximum(sca, y - yy), np.abs(x) - 0.245 + r * 0.012)
            b = smax(b, -np.maximum(sca, 0.10 - z), 0.008)
        for s in (-1, 1):                                                                 # feet
            for t in (-0.05, 0.0, 0.05): b = smin(b, ellip(x, y, z, (s * 0.15 + t, 0.235, 0.32), (0.032, 0.042, 0.085)), 0.012)
        return np.minimum(d, b + rough(x, y, z, 21, 0.75) + 0.014 * cracks(x, y, z, 25, 1.5, 0.045))

    def mt(x, y, z):
        a = moss_cover(x, y, z, 1.20, [(-0.08, -0.10, 0.20)], 31, 3.4) * (z < 0.20)
        b = moss_cover(x, y, z, 0.22, [(-0.48, 0.42, 0.22), (0.48, 0.05, 0.24)], 33, 2.8)
        c = moss_cover(x, y, z, 0.74, [(0.42, -0.10, 0.11)], 35, 2.6) * (y > 0.35)
        return np.maximum(a, np.maximum(b, c))

    shoot = twig([((0.02, 1.20, -0.04), (0.03, 1.31, -0.04))], [((0.12, 1.355, -0.03), (1, 0.45, 0.1), 0.095, 0.045), ((-0.05, 1.35, -0.05), (-1, 0.5, -0.1), 0.085, 0.042)])

    def sdf(x, y, z):
        d = body(x, y, z); near = d < 0.07; t = np.zeros_like(d)
        t[near] = mt(x[near], y[near], z[near]) * (0.012 + 0.032 * moss_relief(x[near], y[near], z[near], 31))
        return np.minimum(d - t, shoot(x, y, z)[0])
    sdf.thin = lambda x, y, z: shoot(x, y, z)[0]

    def color(p):
        x, y, z = p['x'], p['y'], p['z']
        c = stone_color(p, 21, 0.06, 0.04)
        eye = ball(np.abs(x), y, z, (0.145, 0.90, 0.238), 0.078) < 0.012
        c = np.where(eye[..., None], mix(np.ones(c.shape, F) * hexc('#ffb93a'), '#fff2b0', sstep(0.0, 1.0, p['nz'])), c)
        c = mix(c, moss_color(p, 31), sstep(0.12, 0.4, mt(x, y, z)))
        e, ec = shoot(x, y, z, p)
        return np.where((e < body(x, y, z) - 0.002)[..., None], ec, c)
    return sdf, color


# ---- scenery outside the arena -----------------------------------------------------------------------------
def old_bark(x, y, z, p, seed, ridge, dark=('#3c2616', '#6b4a2c', '#97704a', '#bd9468')):
    c = ramp(0.15 + 0.72 * ridge + 0.15 * noise(x, y, z, 6, seed) + 0.25 * p['edge'], (0, dark[0]), (0.4, dark[1]), (0.75, dark[2]), (1, dark[3]))
    return occlude(mix(c, '#25170c', 0.45 * p['cav']), p['ao'], (0.32, 0.30, 0.34))


@asset('trunk', (-0.62, -0.10, -0.62), (0.62, 1.90, 0.62), 900, h=0.0115, px=512, squash=0.8, blur=1.2)
def _():
    pts = [((0, -0.05, 0), 0.20), ((0.03, 0.40, 0.02), 0.145), ((-0.03, 0.85, -0.01), 0.125), ((0.02, 1.30, 0.0), 0.11)]
    limbs = [((-0.02, 0.98, 0), (-0.34, 1.52, 0.10), 0.075, 0.04), ((0.01, 1.12, 0), (0.36, 1.62, -0.12), 0.075, 0.038), ((0.02, 1.25, 0), (0.06, 1.80, 0.06), 0.09, 0.04), ((0.0, 0.78, 0.02), (0.18, 1.02, 0.30), 0.045, 0.025)]
    roots = [(math.cos(a) * r, math.sin(a) * r) for a, r in ((0.3, 0.52), (1.45, 0.46), (2.5, 0.54), (3.7, 0.47), (5.0, 0.52))]

    def smooth(x, y, z):
        d = np.full(np.shape(x), 9.0, F)
        for (a, ra), (b, rb) in zip(pts, pts[1:]): d = smin(d, cone(x, y, z, a, b, ra, rb), 0.05)
        for rx, rz in roots: d = smin(d, cone(x, y, z, (rx * 0.18, 0.20, rz * 0.18), (rx, -0.055, rz), 0.10, 0.035), 0.09)
        for a, b, ra, rb in limbs: d = smin(d, cone(x, y, z, a, b, ra, rb), 0.06)
        return d

    def rid(x, y, z):
        a = np.arctan2(z, x)
        n = noise(np.cos(a) * 0.9, y * 0.35 + 0.12 * np.hypot(x, z), np.sin(a) * 0.9, 3.6, 3) + 0.4 * noise(x, y * 0.35, z, 11, 4)
        return sstep(0.02, 0.45, np.abs(n))

    def mt(x, y, z):
        return np.clip((0.26 - y + 0.42 * noise(x, y, z, 3.4, 8) - 0.34 * z / (np.hypot(x, z) + 0.05)) / 0.25, 0, 1)

    def sdf(x, y, z):
        d = smooth(x, y, z); near = np.abs(d) < 0.1; o = np.zeros_like(d)
        X, Y, Z = x[near], y[near], z[near]; t = mt(X, Y, Z)
        o[near] = (1 - t) * -0.026 * (rid(X, Y, Z) - 0.5) - t * 0.03 * moss_relief(X, Y, Z, 8, 0.07)
        return d + o

    def color(p):
        x, y, z = p['x'], p['y'], p['z']
        return mix(old_bark(x, y, z, p, 3, rid(x, y, z)), moss_color(p, 8), sstep(0.3, 0.6, mt(x, y, z)))
    return sdf, color


@asset('fallen', (-1.12, -0.08, -0.45), (1.16, 0.74, 0.50), 1000, h=0.0095, px=512, blur=1.3)
def _():
    """A hollow, mossy fallen trunk with shelf fungi."""
    shelves = [(-0.42, 0.27, 0.23, 0.12), (-0.30, 0.17, 0.27, 0.09), (0.18, 0.30, 0.22, 0.13), (0.33, 0.20, 0.27, 0.095), (0.05, 0.17, 0.28, 0.08)]

    def wood(x, y, z):
        yy, zz = y - 0.22 - 0.03 * np.sin(x * 2.2), z - 0.04 * np.sin(x * 1.7 + 1)
        rad = np.hypot(yy, zz); ca, sa = yy / (rad + 1e-5), zz / (rad + 1e-5)
        rr = 0.255 - 0.035 * x + 0.012 * noise(ca, x * 1.2, sa, 1.6, 4)
        ridge = sstep(0.02, 0.42, np.abs(noise(ca, x * 0.45, sa, 3.6, 6) + 0.35 * noise(ca, x, sa, 8, 7)))
        jag = 0.05 * noise(ca * 1.5, 0 * x, sa * 1.5, 3, 9)
        d = smax(rad - rr - 0.022 * (ridge - 0.5), np.abs(x) - 0.96 - jag, 0.02)
        d = smax(d, -np.maximum(rad - rr + 0.065, 0.62 - x), 0.015)
        d = smin(d, cone(x, y, z, (-0.38, 0.38, -0.03), (-0.55, 0.66, -0.08), 0.075, 0.05), 0.04)
        inner = (rad < rr - 0.035) & (np.abs(x) > 0.55)
        return d, ridge, inner, rad

    def fungi(x, y, z):
        d = np.full(np.shape(x), 9.0, F)
        for cx, cy, cz, r in shelves: d = np.minimum(d, smax(ellip(x, y, z, (cx, cy, cz), (r, r * 0.36, r * 0.9)), -(y - cy + r * 0.10), 0.012))
        return d

    def mt(x, y, z): return moss_cover(x, y, z, 0.47, [(-0.72, -0.1, 0.42), (0.52, 0.0, 0.46), (0.0, -0.15, 0.25)], 15, 1.9)

    def sdf(x, y, z):
        d = wood(x, y, z)[0]; near = d < 0.07; t = np.zeros_like(d)
        t[near] = mt(x[near], y[near], z[near]) * (0.012 + 0.034 * moss_relief(x[near], y[near], z[near], 15, 0.06))
        return np.minimum(d - t, fungi(x, y, z))

    def color(p):
        x, y, z = p['x'], p['y'], p['z']
        d, ridge, inner, rad = wood(x, y, z)
        c = old_bark(x, y, z, p, 5, ridge)
        c = np.where(inner[..., None], occlude(ramp(0.5 + 0.5 * np.sin(rad * 120), (0, '#b98a52'), (1, '#dfb678')), p['ao'] ** 1.5, (0.2, 0.14, 0.12)), c)
        c = mix(c, moss_color(p, 15), sstep(0.15, 0.45, mt(x, y, z)))
        f = occlude(ramp(np.clip((z - 0.2) * 5.5, 0, 1), (0, '#8f5a30'), (0.5, '#d29a5c'), (0.8, '#f1cf98'), (1, '#fff3d6')), p['ao'], (0.5, 0.36, 0.3))
        return np.where((fungi(x, y, z) < d - 0.002)[..., None], f, c)
    return sdf, color


@asset('lantern', (-0.26, -0.06, -0.24), (0.56, 1.50, 0.24), 800, h=0.0072, px=512, squash=0.9, blur=0.6)
def _():
    """A crooked wooden post with a hanging lantern (its glass is drawn by the game, see the `lamp` anchor)."""
    LX, LY = 0.33, 0.98

    def wood(x, y, z):
        d = cone(x, y, z, (0, -0.05, 0), (-0.03, 0.62, 0.01), 0.066, 0.054)
        d = smin(d, cone(x, y, z, (-0.03, 0.62, 0.01), (0.02, 1.34, 0), 0.054, 0.046), 0.02)
        d = smin(d, cone(x, y, z, (0.0, 1.20, 0), (0.24, 1.34, 0), 0.04, 0.032), 0.02)
        d = smin(d, cone(x, y, z, (0.24, 1.34, 0), (0.42, 1.31, 0), 0.032, 0.026), 0.02)
        return d - 0.006 * (sstep(0.05, 0.4, np.abs(noise(x, y * 0.3, z, 14, 3))) - 0.5)

    def stones(x, y, z):
        d = np.full(np.shape(x), 9.0, F)
        for i, (a, r, q) in enumerate(((0.4, 0.095, 0.10), (1.9, 0.085, 0.11), (3.3, 0.10, 0.10), (4.8, 0.09, 0.11))):
            d = np.minimum(d, crag(x, y, z, (math.cos(a) * q, 0.03, math.sin(a) * q), r, i + 40, (1, 0.75, 1), 14, 0.012))
        return d + rough(x, y, z, 8, 0.5)

    def iron(x, y, z):
        px, pz = x - LX, z
        m = np.maximum(np.abs(px), np.abs(pz))
        d = cone(x, y, z, (LX, LY + 0.17, 0), (LX, 1.31, 0), 0.009, 0.009)
        roof = np.maximum(m - 0.145 + (y - LY - 0.10) * 1.25, LY + 0.10 - y); roof = smax(roof * 0.65, y - LY - 0.20, 0.01)
        d = np.minimum(d, roof)
        d = np.minimum(d, box(x, y, z, (LX, LY - 0.135, 0), (0.105, 0.018, 0.105), 0.006))
        for sx in (-1, 1):
            for sz in (-1, 1): d = np.minimum(d, cone(x, y, z, (LX + sx * 0.085, LY - 0.13, sz * 0.085), (LX + sx * 0.085, LY + 0.11, sz * 0.085), 0.0125, 0.0125))
        return d

    def sdf(x, y, z): return np.minimum(np.minimum(wood(x, y, z), stones(x, y, z)), iron(x, y, z))

    def color(p):
        x, y, z = p['x'], p['y'], p['z']
        w, s, i = wood(x, y, z), stones(x, y, z), iron(x, y, z)
        c = old_bark(x, y, z, p, 6, sstep(0.05, 0.4, np.abs(noise(x, y * 0.3, z, 14, 3))), ('#4a2f1b', '#7b5230', '#a8774a', '#cf9e6a'))
        c = np.where((s < w)[..., None], stone_color(p, 8), c)
        ic = occlude(ramp(0.35 + 0.5 * p['edge'] + 0.2 * noise(x, y, z, 16, 2), (0, '#2a2f38'), (1, '#6d7a86')), p['ao'], (0.5, 0.5, 0.55))
        return np.where((i < np.minimum(w, s))[..., None], ic, c)
    return sdf, color


@asset('rocks', (-0.42, -0.08, -0.42), (0.42, 0.42, 0.42), 420, h=0.007, px=256)
def _():
    spec = [((-0.08, 0.08, -0.04), 0.22, 51, (1.1, 0.8, 1)), ((0.18, 0.04, 0.12), 0.13, 53, (1, 0.8, 1)), ((-0.05, 0.02, 0.24), 0.085, 55, (1, 0.8, 1))]

    def base(x, y, z):
        d = np.full(np.shape(x), 9.0, F)
        for c, r, s, q in spec: d = np.minimum(d, crag(x, y, z, c, r, s, q, 16, 0.016))
        return d + rough(x, y, z, 17, 0.6)

    def mt(x, y, z): return moss_cover(x, y, z, 0.25, [(-0.14, -0.10, 0.24)], 18, 2.2)

    def sdf(x, y, z):
        return base(x, y, z) - mt(x, y, z) * (0.008 + 0.022 * moss_relief(x, y, z, 18))

    def color(p): return mix(stone_color(p, 17), moss_color(p, 18), sstep(0.12, 0.4, mt(p['x'], p['y'], p['z'])))
    return sdf, color


# ---------------------------------------------------------------- meshing
def sculpt(name, low=False):
    """High-poly mesh with vertex colours; with `low`, also a mesh of the blurred field: the shape without its micro relief,
    which decimates cleanly."""
    a = ASSETS[name]; sdf0, color = a['make'](); h = a['h']; lo = np.array(a['lo'], np.float64); hi = np.array(a['hi'], np.float64)
    cut = not getattr(sdf0, 'floating', False); a['loose'] = not cut

    def sdf(x, y, z):
        d = sdf0(x, y, z)
        return np.maximum(d, FLOOR - y) if cut else d
    n = [int(math.ceil((hi[i] - lo[i]) / h / 4)) * 4 + 1 for i in range(3)]
    ax = [(lo[i] + h * np.arange(n[i])).astype(F) for i in range(3)]
    X = np.meshgrid(*[v[::4] for v in ax], indexing='ij')
    dc = sdf(*[v.ravel() for v in X]).reshape(X[0].shape)
    g = np.meshgrid(*[np.arange(m, dtype=F) / 4 for m in n], indexing='ij')
    d = map_coordinates(dc, [v.ravel() for v in g], order=1).reshape(n).astype(F)
    idx = np.nonzero(np.abs(d) < h * 4 * 1.5 + 0.012)
    vals = np.empty(len(idx[0]), F)
    for i in range(0, len(vals), 400000):
        s = slice(i, i + 400000); vals[s] = sdf(ax[0][idx[0][s]], ax[1][idx[1][s]], ax[2][idx[2][s]])
    d[idx] = vals
    for i in range(3):                                                                    # closed at the borders
        for e in (0, -1):
            sl = [slice(None)] * 3; sl[i] = e; d[tuple(sl)] = np.maximum(d[tuple(sl)], h * 0.5)
    from skimage.measure import marching_cubes
    if low:
        from scipy.ndimage import gaussian_filter
        q = gaussian_filter(np.clip(d, -6 * h, 6 * h), a['blur'])
        if hasattr(sdf0, 'thin'):                                                         # leaves would melt away: keep them as they are
            t = np.full(d.shape, 9.0, F); t[idx] = sdf0.thin(ax[0][idx[0]], ax[1][idx[1]], ax[2][idx[2]]); q = np.minimum(q, t)
        for i in range(3):
            for e in (0, -1):
                sl = [slice(None)] * 3; sl[i] = e; q[tuple(sl)] = np.maximum(q[tuple(sl)], h * 0.5)
        lv, lf, _, _ = marching_cubes(q, 0.0, spacing=(h, h, h)); lv = lv.astype(F) + lo.astype(F)
    v, f, _, _ = marching_cubes(d, 0.0, spacing=(h, h, h)); v = v.astype(F) + lo.astype(F)

    def at(p):
        return map_coordinates(d, ((p - lo) / h).T, order=1, mode='nearest')
    e = h * 1.2
    nn = np.stack([at(v + np.eye(3)[i] * e) - at(v - np.eye(3)[i] * e) for i in range(3)], -1)
    nn /= np.linalg.norm(nn, axis=1, keepdims=True) + 1e-9
    fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    flip = np.sum(fn * nn[f[:, 0]]) < 0
    if flip: f = f[:, ::-1]
    v, f, nn = shells(v, f, nn)
    if low: lv, lf, _ = shells(lv, lf[:, ::-1] if flip else lf, lv)
    occ, tot, w = 0, 0, 1.0
    for s in (0.018, 0.04, 0.08, 0.15, 0.26):
        q = v + nn * s; dq = at(q)
        if cut: dq = np.minimum(dq, np.maximum(q[:, 1], 0) + 0.25 * s)                     # the ground closes in at the foot
        occ = occ + w * np.clip(1 - dq / s, 0, 1); tot += w; w *= 0.86
    ao = np.clip(1 - 1.25 * occ / tot, 0, 1)
    edge = np.clip(np.maximum(1 + at(v - nn * 0.022) / 0.022, 0.8 * (1 + at(v - nn * 0.05) / 0.05)) * 1.25 - 0.12, 0, 1)
    cav = np.clip(1 - at(v + nn * 0.02) / 0.02, 0, 1)
    p = dict(x=v[:, 0], y=v[:, 1], z=v[:, 2], nx=nn[:, 0], ny=nn[:, 1], nz=nn[:, 2], ao=ao, edge=edge, cav=cav)
    out = v, f.astype(np.int32), np.clip(color(p), 0, 1).astype(F)
    return (*out, lv, lf.astype(np.int32)) if low else out


def shells(v, f, nn, least=0.045):
    """Drop what nobody can see: crumbs smaller than `least` and the walls of sealed inner voids."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]]])
    n, lab = connected_components(coo_matrix((np.ones(len(e), np.int8), (e[:, 0], e[:, 1])), shape=(len(v),) * 2), directed=False)
    fl = lab[f[:, 0]]
    vol = np.bincount(fl, np.einsum('ij,ij->i', v[f[:, 0]], np.cross(v[f[:, 1]], v[f[:, 2]])).astype(np.float64), n)
    size = np.zeros(n)
    for i in range(3):
        lo, hi = np.full(n, 9.0), np.full(n, -9.0); np.minimum.at(lo, lab, v[:, i]); np.maximum.at(hi, lab, v[:, i]); size = np.maximum(size, hi - lo)
    keep = (vol > 0) & (size > least)
    kv = keep[lab]; new = np.cumsum(kv) - 1
    return v[kv], new[f[keep[fl]]].astype(np.int32), nn[kv]


# ---------------------------------------------------------------- Blender: decimate, unwrap, bake
def to_bl(v):
    return np.stack([v[:, 0], -v[:, 2], v[:, 1]], -1)


def from_bl(v):
    return np.stack([v[:, 0], v[:, 2], -v[:, 1]], -1)


def bl_object(name, v, f, col=None, finish=None):
    import bpy
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(v)); me.vertices.foreach_set('co', to_bl(v).astype(F).ravel())
    me.loops.add(len(f) * 3); me.loops.foreach_set('vertex_index', f.ravel())
    me.polygons.add(len(f)); me.polygons.foreach_set('loop_start', np.arange(0, len(f) * 3, 3, dtype=np.int32))
    me.update(); me.validate()
    for layer, c in (('Col', col), ('Msk', finish)):
        if c is None or c.shape[1] < 3: continue
        at = me.color_attributes.new(layer, 'FLOAT_COLOR', 'POINT')
        at.data.foreach_set('color', np.concatenate([c[:, :3], np.ones((len(c), 1), F)], 1).astype(F).ravel())
    me.shade_smooth()
    ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob)
    return ob


def emit_material(vertex=True, image=None, layer='Col'):
    import bpy
    m = bpy.data.materials.new('m'); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial'); em = nt.nodes.new('ShaderNodeEmission'); nt.links.new(em.outputs[0], out.inputs[0])
    if vertex:
        a = nt.nodes.new('ShaderNodeVertexColor'); a.layer_name = layer; nt.links.new(a.outputs[0], em.inputs[0])
    if image:
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = image; nt.nodes.active = t
    return m


def bake(name):
    """Colours of six columns carry a finish as well (glow, roughness, metal): it is baked into a third texture."""
    import bpy
    a = ASSETS[name]; os.makedirs(CACHE, exist_ok=True)
    v, f, col, lv, lf = sculpt(name, True); finish = col[:, 3:] if col.shape[1] > 3 else None
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = 4; sc.cycles.device = 'CPU'
    hi = bl_object('high', v, f, col, finish); hi.data.materials.append(emit_material())
    low = bl_object('low', lv, lf)
    md = low.modifiers.new('d', 'DECIMATE'); md.ratio = a['tris'] / len(lf)
    dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(low.evaluated_get(dg)); low.modifiers.clear(); low.data = me
    # drop the underside: nobody ever sees it
    import bmesh
    bm = bmesh.new(); bm.from_mesh(me)
    if not a['loose']:
        bmesh.ops.delete(bm, geom=[q for q in bm.faces if q.normal.z < -0.6 and q.calc_center_median().z < FLOOR + 0.02], context='FACES')
    bmesh.ops.triangulate(bm, faces=bm.faces); bm.to_mesh(me); bm.free(); me.shade_smooth()
    # unwrap a slightly flattened copy, so the faces seen from above get more texels than the sides
    co = np.empty(len(me.vertices) * 3, F); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    sq = co.copy(); sq[:, 2] *= a['squash']; me.vertices.foreach_set('co', sq.ravel()); me.update()
    bpy.context.view_layer.objects.active = low; low.select_set(True); hi.select_set(False)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=0.012, area_weight=0.6, correct_aspect=False, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    me = low.data; me.vertices.foreach_set('co', co.ravel()); me.update()
    res = a['px'] * 2
    img = bpy.data.images.new('bake', res, res, alpha=False, float_buffer=True); img.colorspace_settings.name = 'Non-Color'
    low.data.materials.clear(); low.data.materials.append(emit_material(False, img))
    hi.select_set(True); low.select_set(True); bpy.context.view_layer.objects.active = low
    from PIL import Image
    for tag, kind, layer in (('c', 'EMIT', 'Col'), ('m', 'EMIT', 'Msk'), ('n', 'NORMAL', 'Col')):
        if tag == 'm' and finish is None: continue
        hi.data.materials.clear(); hi.data.materials.append(emit_material(layer=layer))
        bpy.ops.object.bake(type=kind, use_selected_to_active=True, cage_extrusion=0.03, max_ray_distance=0.09, margin=20, use_clear=True)
        px = np.empty(res * res * 4, F); img.pixels.foreach_get(px)
        px = np.clip(px.reshape(res, res, 4)[::-1, :, :3], 0, 1)
        Image.fromarray((px * 255 + 0.5).astype(np.uint8)).resize((a['px'], a['px']), Image.LANCZOS).save(os.path.join(CACHE, f'{name}_{tag}.png'))
    nl = len(me.loops); vi = np.empty(nl, np.int32); me.loops.foreach_get('vertex_index', vi)
    uv = np.empty(nl * 2, F); me.uv_layers.active.data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    nr = np.empty(len(me.vertices) * 3, F); me.vertices.foreach_get('normal', nr); nr = nr.reshape(-1, 3)
    key = np.concatenate([vi[:, None], np.round(uv * 65535).astype(np.int64)], 1)
    uq, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    np.savez(os.path.join(CACHE, name + '.npz'), pos=from_bl(co)[vi[first]], nrm=from_bl(nr)[vi[first]], uv=uv[first], idx=inv.reshape(-1).astype(np.uint16))
    print(f'{name}: high {len(f)} tris → low {nl // 3} tris, {len(uq)} verts')


# ---------------------------------------------------------------- pack: atlases + geometry module
SHEETS = {'s': 2048, 'd': 1024}      # static scenery (board only) · props the per-frame layer also draws


def bleed(im):
    """Spread the baked colours into the empty gaps, so mipmaps never pull black into the edges."""
    from PIL import Image
    from scipy.ndimage import binary_erosion, uniform_filter
    a = np.asarray(im, F); m = binary_erosion(a.sum(-1) > 0, iterations=2).astype(F); out = a * m[..., None]; have = m.copy()
    for r in (9, 33, 129, 513):
        w = uniform_filter(m, r); b = np.stack([uniform_filter(a[..., i] * m, r) for i in range(3)], -1) / np.maximum(w, 1e-5)[..., None]
        new = (have == 0) & (w > 1e-4); out[new] = b[new]; have[new] = 1
    return Image.fromarray(np.clip(out + 0.5, 0, 255).astype(np.uint8))


def pack(kit='forest', squeeze=None, quality=86):
    """squeeze: packs a mesh into bytes that compress well (enemy_kit.py); without it, plain arrays."""
    from PIL import Image
    os.makedirs(OUT, exist_ok=True)
    objs, blob = {}, bytearray()
    for sh, size in SHEETS.items():
        names = sorted([n for n in ASSETS if ASSETS[n]['sheet'] == sh], key=lambda n: -ASSETS[n]['px'])
        C, N, M = Image.new('RGB', (size, size), (0, 0, 0)), Image.new('RGB', (size, size), (128, 128, 255)), Image.new('RGB', (size, size), (0, 220, 0)); shiny = False
        unit = 256; w = size // unit; used = np.zeros((w, w), bool)
        for n in names:
            k = ASSETS[n]['px'] // unit
            cy, cx = next((j, i) for j in range(w - k + 1) for i in range(w - k + 1) if not used[j:j + k, i:i + k].any())
            used[cy:cy + k, cx:cx + k] = True
            C.paste(Image.open(os.path.join(CACHE, n + '_c.png')), (cx * unit, cy * unit)); N.paste(Image.open(os.path.join(CACHE, n + '_n.png')), (cx * unit, cy * unit))
            if os.path.exists(os.path.join(CACHE, n + '_m.png')): M.paste(Image.open(os.path.join(CACHE, n + '_m.png')), (cx * unit, cy * unit)); shiny = True
            g = np.load(os.path.join(CACHE, n + '.npz')); s = ASSETS[n]['px'] / size
            uv = np.stack([cx * unit / size + g['uv'][:, 0] * s, 1 - (cy * unit + ASSETS[n]['px']) / size + g['uv'][:, 1] * s], -1)
            lo, hi = g['pos'].min(0), g['pos'].max(0)
            if squeeze:
                data, v = squeeze(g['pos'], uv, g['idx'].reshape(-1, 3), g['nrm'])
                objs[n] = dict(sheet=sh, v=v, i=len(g['idx']), at=len(blob), lo=[round(float(t), 5) for t in lo], hi=[round(float(t), 5) for t in hi]); blob += data; continue
            q = np.round((g['pos'] - lo) / (hi - lo) * 65535).astype('<u2'); nr = np.round(g['nrm'] * 127).astype('i1')
            while len(blob) % 4: blob.append(0)
            objs[n] = dict(sheet=sh, v=len(q), i=len(g['idx']), at=len(blob), lo=[round(float(t), 5) for t in lo], hi=[round(float(t), 5) for t in hi])
            blob += q.tobytes() + np.round(uv * 65535).astype('<u2').tobytes() + g['idx'].astype('<u2').tobytes() + nr.tobytes()
        if sh == 's': N = N.resize((size // 2, size // 2), Image.LANCZOS)              # scenery is seen from further away
        bleed(C).save(os.path.join(OUT, f'{kit}-{sh}-color.webp'), quality=quality, method=6); N.save(os.path.join(OUT, f'{kit}-{sh}-normal.webp'), quality=86, method=6)
        if shiny: M.resize((size // 2, size // 2), Image.LANCZOS).save(os.path.join(OUT, f'{kit}-{sh}-finish.webp'), quality=88, method=6)      # glow, roughness, metal
    with open(os.path.join(OUT, f'{kit}-kit.js'), 'w') as fh:
        fh.write(f'// Generated by tools/{kit}_kit.py: the {kit} props\' geometry ({"packed by squeeze(), unpacked by js/kit3d.js" if squeeze else "positions u16, uvs u16, indices u16, normals i8"}). Do not edit.\n')
        fh.write('export const OBJS = ' + json.dumps(objs, separators=(',', ':')) + ';\nexport const DATA = \'' + base64.b64encode(bytes(blob)).decode() + '\';\n')
    for fn in sorted(n for n in os.listdir(OUT) if n.startswith(kit)): print(fn, os.path.getsize(os.path.join(OUT, fn)) // 1024, 'KB')


# ---------------------------------------------------------------- preview render
def preview(out, names, elev=54, res=(1500, 560), ground=(0.10, 0.22, 0.05), turn=0, far=1.0):
    import bpy
    from mathutils import Vector
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = 24; sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = res; sc.view_settings.view_transform = 'Standard'
    x = 0
    for n in names:
        v, f, col = sculpt(n); print(n, len(f)); w = ASSETS[n]['hi'][0] - ASSETS[n]['lo'][0]
        ob = bl_object(n, v, f, col, col[:, 3:]); ob.location.x = x + w / 2; ob.rotation_euler.z = math.radians(turn); x += w + 0.12
        m = bpy.data.materials.new('p'); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = 0.75
        a = m.node_tree.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'Col'; gm = m.node_tree.nodes.new('ShaderNodeGamma'); gm.inputs[1].default_value = 2.2
        m.node_tree.links.new(a.outputs[0], gm.inputs[0]); m.node_tree.links.new(gm.outputs[0], b.inputs['Base Color']); ob.data.materials.append(m)
        if col.shape[1] > 3:
            nt = m.node_tree; k = nt.nodes.new('ShaderNodeVertexColor'); k.layer_name = 'Msk'; sp = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(k.outputs[0], sp.inputs[0]); nt.links.new(sp.outputs[1], b.inputs['Roughness']); nt.links.new(sp.outputs[2], b.inputs['Metallic'])
            mu = nt.nodes.new('ShaderNodeMath'); mu.operation = 'MULTIPLY'; mu.inputs[1].default_value = 2.2; nt.links.new(sp.outputs[0], mu.inputs[0]); nt.links.new(mu.outputs[0], b.inputs['Emission Strength']); nt.links.new(gm.outputs[0], b.inputs['Emission Color'])
    bpy.ops.mesh.primitive_plane_add(size=40); g = bpy.context.object; m = bpy.data.materials.new('g'); m.use_nodes = True; m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (*ground, 1); g.data.materials.append(m)
    s = bpy.data.lights.new('s', 'SUN'); s.energy = 3.6; s.color = (1, 0.86, 0.68); s.angle = 0.05; so = bpy.data.objects.new('s', s); so.rotation_euler = Vector((0.42, 0.18, -0.80)).to_track_quat('-Z', 'Y').to_euler(); bpy.context.collection.objects.link(so)
    wd = bpy.data.worlds.new('w'); wd.use_nodes = True; wd.node_tree.nodes['Background'].inputs[0].default_value = (0.62, 0.72, 0.85, 1); wd.node_tree.nodes['Background'].inputs[1].default_value = 0.75; sc.world = wd
    cam = bpy.data.cameras.new('c'); cam.lens = 85; co = bpy.data.objects.new('c', cam); bpy.context.collection.objects.link(co); sc.camera = co
    e = math.radians(elev); mid = Vector(((x - 0.12) / 2, 0, 0.3)); dist = far * max((x - 0.12) / 0.424 * 1.12, 2.7 * res[0] / res[1])
    co.location = mid + Vector((0, -math.cos(e), math.sin(e))) * dist; co.rotation_euler = (mid - co.location).to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = out; bpy.ops.render.render(write_still=True)


if __name__ == '__main__':
    cmd, args = (sys.argv[1] if len(sys.argv) > 1 else 'names'), sys.argv[2:]
    if cmd == 'names': print(' '.join(ASSETS))
    elif cmd == 'preview': preview(args[0], args[1:])
    elif cmd == 'bake':
        for n in args: bake(n)
    elif cmd == 'pack': pack()
