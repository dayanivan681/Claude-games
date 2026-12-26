"""Bomblast · snow kit (world 3).

Sculpts the props of the frozen north with the forest's workshop (forest_kit.py: signed-distance fields → Blender
decimates, unwraps and bakes) and the melting clay of clay.py. Everything is generated here; no external assets.

  python3 snow_kit.py preview out.png name [name...]   quick Cycles render of the high-poly sculpts
  python3 snow_kit.py bake name [name...]              low-poly + textures into $SNOW_CACHE (one process each)
  python3 snow_kit.py pack                             atlas + geometry into ../models/ (what the game loads)
  python3 snow_kit.py names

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
fk.CACHE = CACHE = os.environ.get('SNOW_CACHE', os.path.join(HERE, '.cache', 'snow'))
OUT = fk.OUT
COLD = (0.40, 0.50, 0.70)          # what a shadowed crease tends to under a blue sky
EYE = 54 * math.pi / 180           # how high the game's camera looks from: what is frozen in the ice is drawn for it


# ---------------------------------------------------------------- materials (colours painted on the sculpts)
def pick(c, where, other):
    return np.where(where[..., None], other, c)


def snow_color(p, seed=0):
    """Fresh snow: white where the light reaches it, blue in its folds."""
    x, y, z = p['x'], p['y'], p['z']
    t = 0.72 + 0.13 * noise(x, y, z, 4.5, seed) + 0.05 * noise(x, y, z, 21, seed + 1) + 0.16 * p['ny'] - 0.30 * p['cav']
    return occlude(ramp(t, (0, '#86acdb'), (0.45, '#c6dcf4'), (0.78, '#eff6ff'), (1, '#ffffff')), p['ao'], (0.50, 0.65, 0.90))


def slate(p, seed, tone=0.0):
    """Dark northern stone in thin beds, pale on its worn edges, with rust-coloured lichen."""
    x, y, z = p['x'], p['y'], p['z']
    t = 0.46 + tone + 0.28 * fbm(x, y, z, 2.7, seed + 20) + 0.09 * noise(x, y, z, 18, seed + 21) + 0.05 * np.sin(y * 74 + 3 * noise(x, y, z, 2.2, seed + 24))
    c = ramp(t, (0, '#333b4b'), (0.42, '#535f72'), (0.78, '#78869a'), (1, '#9aa8b9'))
    c = mix(c, '#6d6f86', 0.35 * sstep(0.1, 0.8, noise(x, y, z, 1.8, seed + 22)))
    spot, _ = cells(x, y, z, 0.075, seed + 26)
    c = mix(c, '#c8894a', 0.75 * sstep(0.35, 0.75, noise(x, y, z, 2.6, seed + 23)) * (1 - sstep(0.28, 0.46, spot + 0.12 * noise(x, y, z, 30, seed))))
    c = mix(c, '#d3dfea', 0.78 * p['edge'] ** 1.25)
    c = mix(c, '#1f2635', 0.60 * p['cav'])
    return occlude(c, p['ao'], COLD)


def grain(x, y, z, axis, seed):
    """Wood grain along an axis: 0 in the grooves, 1 on the ridges."""
    q = [x * 9, y * 9, z * 9]; q[axis] = q[axis] * 0.10
    return sstep(0.02, 0.50, np.abs(noise(q[0], q[1], q[2], 1.6, seed) + 0.5 * noise(q[0], q[1], q[2], 3.7, seed + 2)))


def timber(p, g, tone=0.0):
    """Tarred pine: warm where it is worn, nearly black in its cracks."""
    x, y, z = p['x'], p['y'], p['z']
    t = 0.20 + tone + 0.52 * g + 0.12 * noise(x, y, z, 5, 71)
    c = ramp(t, (0, '#3a2118'), (0.4, '#6f4227'), (0.75, '#a46a3c'), (1, '#cf9a62'))
    c = mix(c, '#e9c593', 0.70 * p['edge'] ** 1.3)
    return occlude(mix(c, '#1f120e', 0.55 * p['cav']), p['ao'], COLD)


def frost(p, seed):
    """Clear blue ice let into the stone: it glows a little (the game brightens whatever is this blue)."""
    x, y, z = p['x'], p['y'], p['z']
    t = 0.45 + 0.30 * noise(x, y, z, 6, seed) + 0.5 * p['edge'] - 0.3 * p['cav']
    return ramp(t, (0, '#1b8fd0'), (0.45, '#4fc6f2'), (0.8, '#a4ecff'), (1, '#e9fcff'))


def snowed(base, th, seed, lo=0.30, hi=0.75, gate=None, ragged=0.35, e=0.012):
    """Snow settles on whatever faces up (judged over a span of 2e). Returns the snowed shape and how much covers a point, 0..1."""

    def cover(x, y, z, d=None):
        up = (base(x, y + e, z) - base(x, y - e, z)) / (2 * e)
        c = sstep(lo, hi, up + ragged * noise(x, y * 0.4, z, 5.4, seed) * 0.6 + 0.10 * noise(x, y, z, 13, seed + 3))
        return c if gate is None else c * gate(x, y, z)

    def sdf(x, y, z):
        d = np.array(base(x, y, z)); near = np.abs(d) < th * 1.6 + 0.03
        if near.any(): d[near] -= th * pillow(cover(x[near], y[near], z[near]))
        return d
    return sdf, cover


def pillow(t):
    t = np.clip(t, 0, 1); return np.sqrt(np.maximum(0, 1 - (1 - t) ** 2))


def drift(top, blobs, seed, th=0.06, hang=0.11):
    """A drape of snow on a flat top: blobs (x, z, rx, rz) that run together; tongues of it hang over the rim. How thick it is."""
    def amount(x, y, z):
        c = np.full(np.shape(x), -9.0, F)
        for bx, bz, rx, rz in blobs: c = smax(c, 1 - np.sqrt(((x - bx) / rx) ** 2 + ((z - bz) / rz) ** 2), 0.18)
        c = c + 0.26 * noise(x, 0 * y, z, 4.6, seed) + 0.08 * noise(x, 0 * y, z, 14, seed + 2)
        tongue = np.maximum(hang * (0.62 + 0.75 * noise(x, 0 * y, z, 7.0, seed + 4)), 0.014)
        return (th * (1 + 0.22 * noise(x, 0 * y, z, 6, seed + 6)) * pillow((c - 0.65 * np.maximum(0, top - y) / tongue) / 0.34)).astype(F)
    return amount


def under(plain, snow, near=0.10):
    """The skin of the snow that lies on a plain shape (without the chips and carvings it covers)."""
    def skin(x, y, z):
        d = plain(x, y, z); a = np.zeros_like(d); m = np.abs(d) < near
        if m.any(): a[m] = snow(x[m], y[m], z[m])
        return np.where(a > 0.004, d - a, 9.0).astype(F)
    return skin


def figure(build, tone=0.10, edge=0.55, thin=None):
    """A prop modelled in clay (clay.py): build(q) melts its coloured pieces together. thin: distance to its twigs and rods."""
    def sdf(x, y, z): return build(Clay(dict(x=x, y=y, z=z))).d
    if thin: sdf.thin = thin

    def color(p):
        c = build(Clay(p)).c[:, :3]; x, y, z = p['x'], p['y'], p['z']
        c = c * (1 + tone * noise(x, y, z, 4.5, 31) + tone * 0.6 * noise(x, y, z, 17, 33))[:, None]
        c = mix(c, np.clip(c * 1.35 + 0.07, 0, 1), edge * p['edge'] ** 1.2); c = c * (1 - 0.42 * p['cav'])[:, None]
        return occlude(c, p['ao'], COLD)
    return sdf, color


def snowy(made, th, seed, lo=0.30, hi=0.75, gate=None, ragged=0.35, e=0.012):
    """The same prop after a snowfall."""
    base, paint = made; sdf, cover = snowed(base, th, seed, lo, hi, gate, ragged, e)
    if hasattr(base, 'thin'): sdf.thin = base.thin

    def color(p): return mix(paint(p), snow_color(p, seed), sstep(0.18, 0.42, cover(p['x'], p['y'], p['z'])))
    return sdf, color


def icicles(x, y, z, spec):
    """(x, y, z, length, radius): hanging points of ice."""
    d = np.full(np.shape(x), 9.0, F)
    for cx, cy, cz, L, r in spec: d = np.minimum(d, cone(x, y, z, (cx, cy, cz), (cx + 0.06 * L, cy - L, cz), r, r * 0.16))
    return d


def ice_color(p, top, L):
    t = np.clip((top - p['y']) / L, 0, 1)
    return mix(ramp(0.35 + 0.5 * t + 0.4 * p['edge'], (0, '#6fc0ea'), (0.5, '#a9e3fa'), (1, '#eefcff')), '#3d9bd2', 0.35 * p['cav'])


# ---------------------------------------------------------------- the ice blocks: seen through, with something frozen inside
def look_into(p, inside, solid, far=0.95, steps=34, seed=0, spread=0.0032, eye=EYE, clear=1.0):
    """What the game's camera sees through the ice at each point of its surface: the ray bends as it goes in, meets what
    is frozen there and turns bluer with every step. solid(x, y, z): the block; inside(x, y, z): (distance, colour);
    eye: how high the camera stands; clear: how much of its blue the ice lays over what is inside."""
    n = np.stack([p['nx'], p['ny'], p['nz']], -1); v = np.array([0, -math.sin(eye), -math.cos(eye)], F); eta = 1 / 1.31
    ci = np.clip(-(n @ v), 0.03, 1); r = eta * v + (eta * ci - np.sqrt(1 - eta * eta * (1 - ci * ci)))[:, None] * n
    r /= np.linalg.norm(r, axis=1, keepdims=True); o = np.stack([p['x'], p['y'], p['z']], -1)
    a = np.cross(n, np.array([0.37, 0.21, 0.91], F)); a /= np.linalg.norm(a, axis=1, keepdims=True); b = np.cross(n, a); out = 0
    for i, (s, t) in enumerate(((-1, -0.35), (0.35, -1), (1, 0.35), (-0.35, 1))): out = out + ray(o + (a * s + b * t) * spread, r, inside, solid, far, steps, seed, (i + 0.5) / 4, clear)
    return out / 4


def ray(o, r, inside, solid, far, steps, seed, phase, clear):
    N = len(o); step = far / steps; alive = np.ones(N, bool); L = np.full(N, far, F); hit = np.zeros(N, bool); obj = np.zeros((N, 3), F); white = np.zeros(N, F)
    for i in range(steps):
        t = (i + phase) * step; k = np.nonzero(alive)[0]
        if not len(k): break
        x, y, z = (o[k] + r[k] * t).T; out = solid(x, y, z) > 0.004 if i > 1 else np.zeros(len(k), bool)
        L[k[out]] = t; alive[k[out]] = False
        d, col = inside(x, y, z); got = (d < 0) & ~out
        if got.any():
            e = 0.012; g = np.stack([inside(x[got] + e * a, y[got] + e * b, z[got] + e * c)[0] - d[got] for a, b, c in ((1, 0, 0), (0, 1, 0), (0, 0, 1))], -1); g /= np.linalg.norm(g, axis=1, keepdims=True) + 1e-9
            j = k[got]; obj[j] = col[got] * (0.80 + 0.34 * np.clip(g @ np.array([-0.35, 0.80, 0.48], F), -0.5, 1))[:, None]; hit[j] = True; L[j] = t; alive[j] = False
        # flaws: sheets of old cracks and strings of bubbles catch the light
        w = np.clip(1 - np.abs(noise(x, y * 0.7, z, 2.1, seed + 3) + 0.25 * noise(x, y, z, 7, seed + 5)) / 0.045, 0, 1) * sstep(-0.1, 0.35, noise(x, y, z, 1.5, seed + 9))
        b, _ = cells(x, y * 0.45, z, 0.085, seed + 7); w = w * 0.62 + 1.3 * (1 - sstep(0.08, 0.15, b)) * (rnd(np.floor(x * 7), np.floor(z * 7), seed) > 0.62)
        white[k] += np.where(got | out, 0, w) * math.exp(-1.7 * t) * step * 9
    haze = (1 - np.exp(-1.5 * clear * L))[:, None]; near = obj * np.exp(-np.array((1.05, 0.35, 0.10), F) * clear * L[:, None]) + np.array((0.10, 0.42, 0.62), F) * 0.42 * haze
    tr = np.exp(-np.array((4.4, 1.25, 0.62), F) * L[:, None]); deep = np.array((0.80, 0.95, 1.0), F) * tr + np.array((0.045, 0.32, 0.60), F) * (1 - tr) * 1.12 + np.array((0.08, 0.36, 0.52), F) * ((1 - tr) * np.exp(-1.6 * L)[:, None])
    c = np.where(hit[:, None], near, deep); return c + (0.95 - c) * np.clip(white * np.where(hit, 0.6, 1), 0, 0.8)[:, None]


def make_ice(seed, inside, snow):
    """A block sawn out of the lake: rounded by the thaw, chipped, a little snow left on it."""
    rng = np.random.default_rng(seed); c, b = (0, 0.265, 0), (0.452, 0.315, 0.452)
    sc = scoops(rng, c, b, 11, (0.012, 0.034), (0.05, 0.16))

    def solid(x, y, z): return box(x, y, z, c, (0.445, 0.31, 0.445), 0.05)

    def plain(x, y, z): return box(x, y, z, c, b, 0.055)
    skin = under(plain, drift(0.575, snow, seed + 50, 0.052, 0.10))

    def sdf(x, y, z):
        d = np.array(plain(x, y, z)); near = np.abs(d) < 0.09
        if near.any():
            X, Y, Z = x[near], y[near], z[near]; q = chip(d[near], X, Y, Z, sc, 0.012)
            q = q + 0.010 * noise(X, Y, Z, 2.6, seed) + 0.0035 * noise(X, Y, Z, 8, seed + 1)
            side = np.maximum(np.abs(X), np.abs(Z)) > np.abs(Y - c[1]) * 1.35                       # the saw's marks down its sides
            d[near] = q + side * 0.0022 * np.sin(Y * 88 + 5 * noise(X, Y, Z, 3, seed + 2))
        return smin(d, skin(x, y, z), 0.010)

    def color(p):
        x, y, z = p['x'], p['y'], p['z']
        c = look_into(p, inside, solid, seed=seed)
        c = mix(c, '#f2fcff', 0.85 * np.clip(p['edge'] ** 1.3, 0, 1))                                 # the thawed edges are white
        side = np.abs(p['ny']) < 0.5; rime = sstep(0.15, 0.8, noise(x, y, z, 3.1, seed + 40) + 0.35 * noise(x, y, z, 11, seed + 41)) * (0.2 + 0.8 * side); c = mix(c, '#dcf3fd', 0.50 * rime)
        c = mix(c, '#2f86c4', 0.30 * p['cav'])
        a = np.clip(p['ao'], 0, 1)[..., None]; c = c * (np.array((0.52, 0.72, 0.92), F) * (1 - a) + a)
        return mix(c, snow_color(p, seed), 1 - sstep(0.000, 0.012, skin(x, y, z)))
    return sdf, color


NV = np.array([0, 0.893, 0.449]); UPV = np.array([0, 0.449, -0.893])       # facing the bent ray; up in that plane


def flat(x, y, z, c, turn=0.0):
    """Coordinates of a picture that faces the camera through the ice: across, up, toward it."""
    a = x - c[0]; b = (y - c[1]) * UPV[1] + (z - c[2]) * UPV[2]; n = (y - c[1]) * NV[1] + (z - c[2]) * NV[2]
    s, k = math.sin(turn), math.cos(turn); return a * k + b * s, b * k - a * s, n


def fish(u, v, n, s=1.0):
    """A plump char seen from its side, swimming to the left: (distance, colour)."""
    u, v, n = u / s, v / s, n / s
    bend = 0.05 * np.sin(u * 5 + 0.6); v = v - bend * 0.6
    body = ellip(u, v, n, (-0.03, 0, 0), (0.225, 0.112, 0.070)); body = smin(body, ellip(u, v, n, (0.13, 0, 0), (0.13, 0.055, 0.040)), 0.05)
    tail = smax(poly2(u, v, [(0.20, 0.0), (0.345, 0.125), (0.300, 0.0), (0.345, -0.125)]) - 0.012, np.abs(n) - 0.018, 0.01)
    fin = smax(poly2(u, v, [(-0.10, 0.085), (0.02, 0.185), (0.075, 0.165), (0.085, 0.060)]) - 0.008, np.abs(n) - 0.014, 0.01)
    low = smax(poly2(u, v, [(-0.04, -0.085), (0.05, -0.170), (0.085, -0.150), (0.065, -0.055)]) - 0.008, np.abs(n) - 0.014, 0.01)
    side = ellip(u, v, n, (0.0, -0.022, 0.066), (0.060, 0.030, 0.020))
    d = smin(smin(body, smin(tail, np.minimum(fin, low), 0.01), 0.02), side, 0.008)
    t = np.clip((v + 0.10) / 0.20, 0, 1); c = ramp(t, (0, '#fff0d0'), (0.30, '#ffd08a'), (0.52, '#ff8a2c'), (1, '#e8430f'))
    fins = np.minimum(np.minimum(tail, fin), np.minimum(low, side)) < body + 0.004
    c = pick(c, fins, ramp(0.5 + 0.5 * np.sin((u * 0.6 + v) * 120), (0, '#d8380f'), (1, '#ff9a3a')))
    sc = np.abs(np.sin(u * 62 + np.floor(v * 30) * 1.57)) ; c = mix(c, '#fff3d6', 0.20 * (sc > 0.86) * ~fins)
    spots, _ = cells(u, v, 0 * u, 0.062, 5); c = mix(c, '#fff6e2', 0.85 * (spots < 0.23) * (t > 0.45) * (u > -0.13) * ~fins)
    gill = np.abs(np.hypot(u + 0.215, v * 0.9) - 0.095); c = mix(c, '#a92c08', 0.8 * (gill < 0.008) * (u > -0.215) * (np.abs(v) < 0.07))
    e = np.hypot(u + 0.178, v - 0.022); c = pick(c, e < 0.032, np.broadcast_to(hexc('#ffffff'), c.shape)); c = pick(c, e < 0.021, np.broadcast_to(hexc('#141020'), c.shape)); c = pick(c, np.hypot(u + 0.184, v - 0.030) < 0.008, np.broadcast_to(hexc('#ffffff'), c.shape))
    c = mix(c, '#7a2408', (np.abs(v + 0.030 + 0.3 * (u + 0.24)) < 0.006) * (u < -0.205) * 1.0)
    return d * s, c


SPRIG = [((-0.32, -0.14), (0.32, 0.14))] + [((-0.32 + 0.64 * t, -0.14 + 0.28 * t), (-0.32 + 0.64 * t + 0.20 * (1 - 0.38 * t) * math.cos(a + 0.41), -0.14 + 0.28 * t + 0.20 * (1 - 0.38 * t) * math.sin(a + 0.41)))
          for t, a in [(0.04, 0.95), (0.10, -0.85), (0.27, 0.95), (0.33, -0.90), (0.50, 0.90), (0.56, -0.90), (0.73, 0.85), (0.78, -0.85)]] + [((0.20, 0.0875), (0.385, 0.168))]
BERRIES = [(-0.070, 0.050, 0.064), (0.050, 0.085, 0.060), (0.005, -0.045, 0.062), (0.185, -0.045, 0.050), (-0.215, -0.030, 0.050)]


def sprig(u, v, n):
    """A sprig of fir with red berries."""
    d = np.full(np.shape(u), 9.0, F); w = np.zeros(np.shape(u), F)
    for i, (a, b) in enumerate(SPRIG):
        ex, ey = b[0] - a[0], b[1] - a[1]; L = math.hypot(ex, ey); s = ((u - a[0]) * ex + (v - a[1]) * ey) / L; t = np.abs((u - a[0]) * -ey + (v - a[1]) * ex) / L
        if i: comb = np.abs((s * 30 - t * 24) % 1 - 0.5) * 2; q = vesica(s - L * 0.52, t, L * 0.56, 0.050) + 0.014 * (1 - comb) * (t > 0.010)
        else: q = np.maximum(t - 0.014, np.maximum(-s, s - L)); comb = 0 * s
        q = np.maximum(q, np.abs(n + 0.02 * (i % 3)) - 0.022); k = q < d; d = np.minimum(d, q); w[k] = np.where(t < 0.007, 0.12, 0.30 + 0.62 * comb)[k] if i else 0
    c = ramp(w, (0, '#7a4c28'), (0.12, '#1f6a3a'), (0.55, '#3aa052'), (1, '#9fe070'))
    for bu, bv, r in BERRIES:
        q = ball(u, v, n, (bu, bv, 0.035), r); k = q < d; d = np.minimum(d, q); e = np.hypot(u - bu + r * 0.35, v - bv - r * 0.35)
        c = pick(c, k, mix(ramp(0.55 + (v - bv) / r * 0.45, (0, '#a30d1d'), (0.5, '#f02236'), (1, '#ff7a62')), '#ffffff', 0.95 * (1 - sstep(r * 0.16, r * 0.32, e))))
    return d, c


BLOCK = ((-0.50, -0.06, -0.50), (0.50, 0.68, 0.50))


@asset('iceA', *BLOCK, 420, sheet='d')
def _():
    def inside(x, y, z): u, v, n = flat(x, y, z, (0.02, 0.33, 0.05), 0.22); return fish(u, v, n, 1.10)
    return make_ice(3, inside, [(-0.36, -0.36, 0.30, 0.22), (0.30, -0.42, 0.26, 0.15), (-0.43, -0.12, 0.14, 0.24)])


@asset('iceB', *BLOCK, 420, sheet='d')
def _():
    def inside(x, y, z): u, v, n = flat(x, y, z, (0.0, 0.33, 0.05), -0.12); return sprig(u, v, n)
    return make_ice(11, inside, [(0.34, -0.36, 0.30, 0.22), (0.42, -0.10, 0.14, 0.24), (-0.42, 0.38, 0.17, 0.17)])


# ---------------------------------------------------------------- unbreakable posts: slate, with a sign of ice let into the top
POST_Y = [-0.2, 0.085, 0.120, 0.300, 0.445, 0.470, 0.490, 0.580, 0.70]
POST_W = [0.462, 0.458, 0.418, 0.398, 0.392, 0.410, 0.448, 0.446, 0.446]


def square(x, z, w, r):
    a, b = np.abs(x) - w + r, np.abs(z) - w + r
    return np.hypot(np.maximum(a, 0), np.maximum(b, 0)) + np.minimum(np.maximum(a, b), 0) - r


def make_post(seed, sign, snow, ice):
    """sign(x, z): distance to the lines cut into its top and filled with ice; snow: drifts on it; ice: icicles."""
    rng = np.random.default_rng(seed); top = 0.615
    sc = scoops(rng, (0, 0.55, 0), (0.448, 0.062, 0.448), 12, (0.014, 0.040), (0.06, 0.17)) + scoops(rng, (0, 0.03, 0), (0.458, 0.055, 0.458), 7, (0.015, 0.04), (0.06, 0.15))

    def plain(x, y, z): return smax(square(x, z, np.interp(y, POST_Y, POST_W).astype(F), 0.045) * 0.88, y - top, 0.030)
    skin = under(plain, drift(top - 0.03, snow, seed + 50, 0.062, 0.12))

    def base(x, y, z):
        d = np.array(plain(x, y, z))
        for a, b in ((x, z), (z, x)):                                                       # a band of knitted lozenges round the shaft
            wall = np.interp(y, POST_Y, POST_W) - np.abs(b); q = np.abs((a / 0.205 + 0.5) % 1 - 0.5) * 0.205
            loz = np.abs(q * 1.0 + np.abs(y - 0.290) * 0.78 - 0.072) - 0.0125; dot = np.hypot(q, y - 0.290) - 0.017
            d = smax(d, -np.maximum(np.maximum(np.minimum(loz, dot), np.abs(a) - 0.325), wall - 0.016), 0.006)
        d = smax(d, -np.maximum(np.maximum(sign(x, z), np.hypot(x, z) - 0.345), top - 0.020 - y), 0.006)
        d = smax(d, -np.maximum(np.abs(np.hypot(x, z) - 0.372) - 0.010, top - 0.014 - y), 0.006)
        near = np.abs(d) < 0.08
        if near.any():
            X, Y, Z = x[near], y[near], z[near]
            d[near] = chip(d[near], X, Y, Z, sc) + rough(X, Y, Z, seed, 0.8) + 0.013 * cracks(X, Y, Z, seed + 30)
        return d

    def sdf(x, y, z): return np.minimum(smin(base(x, y, z), skin(x, y, z), 0.010), icicles(x, y, z, ice))
    sdf.thin = lambda x, y, z: icicles(x, y, z, ice)

    def color(p):
        x, y, z = p['x'], p['y'], p['z']; c = slate(p, seed)
        up = (y > top - 0.05) & (p['ny'] > 0.2)
        cut = np.minimum(np.maximum(sign(x, z), np.hypot(x, z) - 0.345), np.abs(np.hypot(x, z) - 0.372) - 0.010)
        c = pick(c, up, mix(c, frost(p, seed), 1 - sstep(-0.003, 0.005, cut)))
        for a, b in ((x, z), (z, x)):
            q = np.abs((a / 0.205 + 0.5) % 1 - 0.5) * 0.205; m = np.minimum(np.abs(q + np.abs(y - 0.290) * 0.78 - 0.072) - 0.0125, np.hypot(q, y - 0.290) - 0.017)
            c = pick(c, (np.abs(b) > 0.375) & (np.abs(a) < 0.328) & (np.abs(y - 0.29) < 0.12), mix(c, frost(p, seed), 0.92 * (1 - sstep(-0.002, 0.005, m))))
        c = pick(c, icicles(x, y, z, ice) < base(x, y, z), ice_color(p, 0.50, 0.17))
        return mix(c, snow_color(p, seed), 1 - sstep(0.000, 0.012, skin(x, y, z)))
    return sdf, color


def flake_sign(x, z):
    a = np.arctan2(z, x); r = np.hypot(x, z); k = np.abs((a / (math.pi / 3) + 0.5) % 1 - 0.5) * (math.pi / 3); u, v = r * np.cos(k), r * np.sin(k)
    d = seg2(u, v, (0.05, 0), (0.30, 0)) - 0.021
    for at, L in ((0.135, 0.075), (0.215, 0.095)): d = np.minimum(d, seg2(u, v, (at, 0), (at + L * 0.62, L * 0.78)) - 0.017)
    return np.minimum(d, np.abs(r - 0.058) - 0.015)


def fir_sign(x, z):
    ax = np.abs(x); d = seg2(ax, z, (0, -0.27), (0, 0.27)) - 0.020
    for z0, w in ((-0.235, 0.10), (-0.130, 0.165), (-0.015, 0.225), (0.110, 0.265)): d = np.minimum(d, seg2(ax, z, (0, z0), (w, z0 + w * 0.66)) - 0.019)
    return np.minimum(d, np.minimum(np.hypot(ax - 0.235, z + 0.13) - 0.024, np.hypot(ax - 0.165, z + 0.225) - 0.017))


def stag_sign(x, z):
    ax = np.abs(x); d = poly2(ax, z, [(-0.02, 0.265), (0.036, 0.250), (0.070, 0.115), (0.080, 0.040), (0.050, 0.005), (-0.02, 0.0)]) - 0.004
    d = np.maximum(d, -(np.hypot(ax - 0.040, z - 0.085) - 0.014))
    d = np.minimum(d, seg2(ax, z, (0.082, 0.045), (0.150, 0.075)) - 0.018)
    for a, b in (((0.040, 0.0), (0.110, -0.090)), ((0.110, -0.090), (0.235, -0.130)), ((0.235, -0.130), (0.285, -0.055)), ((0.110, -0.090), (0.100, -0.205)), ((0.185, -0.115), (0.205, -0.225)), ((0.100, -0.205), (0.060, -0.270))): d = np.minimum(d, seg2(ax, z, a, b) - 0.0165)
    return d


POST = ((-0.54, -0.06, -0.54), (0.54, 0.76, 0.54))


@asset('pillarA', *POST, 1050, sheet='d')
def _():
    return make_post(4, flake_sign, [(-0.38, -0.38, 0.30, 0.20), (-0.44, -0.16, 0.13, 0.28), (0.43, -0.42, 0.17, 0.15), (0.45, 0.30, 0.10, 0.16)],
                     [(-0.27, 0.500, 0.437, 0.15, 0.024), (-0.19, 0.500, 0.437, 0.09, 0.019), (0.31, 0.500, 0.437, 0.12, 0.022), (0.437, 0.500, 0.10, 0.13, 0.022), (-0.437, 0.500, 0.20, 0.11, 0.021)])


@asset('pillarB', *POST, 1050)
def _():
    return make_post(9, fir_sign, [(0.40, -0.36, 0.24, 0.27), (0.12, -0.45, 0.26, 0.10), (-0.43, 0.41, 0.16, 0.18)],
                     [(-0.05, 0.500, 0.437, 0.11, 0.021), (0.04, 0.500, 0.437, 0.16, 0.025), (0.13, 0.500, 0.437, 0.08, 0.018), (0.437, 0.500, -0.18, 0.12, 0.021), (-0.437, 0.500, -0.05, 0.14, 0.023)])


@asset('pillarC', *POST, 1050)
def _():
    return make_post(15, stag_sign, [(-0.42, 0.30, 0.17, 0.32), (-0.30, 0.45, 0.24, 0.11), (0.36, -0.44, 0.26, 0.13), (0.45, -0.30, 0.11, 0.22)],
                     [(0.18, 0.500, 0.437, 0.14, 0.023), (0.26, 0.500, 0.437, 0.10, 0.020), (-0.33, 0.500, 0.437, 0.09, 0.019), (0.437, 0.500, 0.24, 0.10, 0.020), (-0.437, 0.500, 0.02, 0.12, 0.022)])


# ---------------------------------------------------------------- what flies when a block breaks
@asset('chunk', (-0.26, -0.24, -0.26), (0.26, 0.24, 0.26), 90, h=0.0065, px=256, sheet='d', squash=1.0, blur=1.0)
def _():
    rng = np.random.default_rng(5); cut = [(rng.normal(0, 1, 3), rng.uniform(0.13, 0.19)) for _ in range(11)]; cut = [(v / np.linalg.norm(v), r) for v, r in cut]

    def sdf(x, y, z):
        d = box(x, y, z, (0, 0, 0), (0.20, 0.17, 0.19), 0.02)
        for v, r in cut: d = smax(d, x * v[0] + y * v[1] + z * v[2] - r, 0.012)
        return d + 0.006 * noise(x, y, z, 7, 3)
    sdf.floating = True

    def color(p):
        x, y, z = p['x'], p['y'], p['z']; t = 0.38 + 0.28 * noise(x, y, z, 5, 4) + 0.2 * p['ny']
        c = ramp(t, (0, '#1c86cc'), (0.45, '#45b8f0'), (1, '#a9e6fd')); c = mix(c, '#ffffff', 0.55 * cracks(x, y, z, 8, 2.4, 0.12))
        return mix(c, '#f0fbff', 0.85 * p['edge'] ** 1.2)
    return sdf, color


@asset('splinter', (-0.10, -0.08, -0.22), (0.10, 0.08, 0.22), 36, h=0.0045, px=256, sheet='d', squash=1.0, blur=0.8)
def _():
    def sdf(x, y, z):
        w = 0.070 * (1 - np.clip(np.abs(z) / 0.20, 0, 1)) ** 0.7
        return smax(smax(np.abs(x) - w, np.abs(y + 0.25 * x) - w * 0.62, 0.006), np.abs(z) - 0.20, 0.01)
    sdf.floating = True

    def color(p):
        t = 0.55 + 0.4 * noise(p['x'], p['y'], p['z'], 9, 6) + 0.3 * p['ny']; return mix(ramp(t, (0, '#3fa8e2'), (0.5, '#93dcfb'), (1, '#e4f8ff')), '#ffffff', 0.8 * p['edge'])
    return sdf, color


def loose(fn, s, turn=None):
    """Something that was frozen in a block, now free of it. It lies on its side: u along x, v along -z, n up."""
    def sdf(x, y, z): return fn(x / s, -z / s, y / s)[0] * s
    sdf.floating = True

    def color(p): return occlude(fn(p['x'] / s, -p['z'] / s, p['y'] / s)[1], p['ao'], COLD, 0.6)
    return sdf, color


@asset('fish', (-0.32, -0.12, -0.26), (0.42, 0.12, 0.26), 260, h=0.0055, px=256, sheet='d', squash=1.0, blur=0.7)
def _(): return loose(fish, 1.1)


@asset('berries', (-0.46, -0.09, -0.34), (0.46, 0.15, 0.34), 300, h=0.0055, px=256, sheet='d', squash=1.0, blur=0.6)
def _(): return loose(sprig, 1.0)


# ---------------------------------------------------------------- the rampart round the arena
WALLBOX = ((-0.53, -0.06, -0.55), (0.53, 1.12, 0.55))


def shield(u, v, n, R, style):
    """A round shield of painted planks with an iron rim and boss: (distance, colour)."""
    r = np.hypot(u, v); a = np.arctan2(v, u); t = np.clip(r / R, 0, 1.2); dome = n - 0.035 * (1 - t * t)
    wood = smax(r - R, np.abs(dome) - 0.022, 0.012); rim = np.hypot(r - R + 0.004, n) - 0.024; boss = ellip(u, v, n, (0, 0, 0.038), (R * 0.27, R * 0.27, 0.058)); collar = np.hypot(r - R * 0.29, n - 0.056) - 0.012
    k = (np.round(a / (math.pi / 4)) * math.pi / 4); stud = np.sqrt((u - np.cos(k) * R * 0.985) ** 2 + (v - np.sin(k) * R * 0.985) ** 2 + (n - 0.016) ** 2) - 0.017
    d = np.minimum(np.minimum(wood, rim), np.minimum(np.minimum(boss, collar), stud))
    soft = 0.010 / np.maximum(r, 0.02)                                                    # half a texel of blur between two colours, as an angle
    if style == 'cross': on = sstep(-soft, soft, np.cos(2 * a) / 2); A, B = '#c9333f', '#f3e6cd'
    elif style == 'swirl': on = sstep(-soft, soft, np.sin(a * 6 + 6.9 * t) / 6); A, B = '#1f5fa6', '#f4c14a'
    else: k8 = sstep(-soft, soft, np.cos(4 * a) / 4); ring = sstep(0.64, 0.69, t); on = k8 * (1 - ring) + (1 - k8) * ring; A, B = '#8f97a0', '#f6f2e8'
    plank = np.abs((u / (R * 0.36) + 0.5) % 1 - 0.5) * R * 0.36
    c = mix(B, A, on) * (0.93 + 0.10 * noise(u * 0.4, v * 3, n, 9, 3))[..., None]; c = mix(c, '#3a2a22', 0.75 * (1 - sstep(0.0025, 0.0065, plank)) * (wood < rim)); c = mix(c, '#8a6a4c', 0.55 * sstep(0.35, 0.8, noise(u * 6, v * 2, n, 5, 9)))
    iron = np.minimum(np.minimum(rim, boss), np.minimum(collar, stud)) < wood + 0.002
    return d, pick(c, iron, ramp(0.5 + 0.5 * np.clip((v + n * 2.2) / R, -1, 1), (0, '#3c4552'), (0.6, '#76828f'), (1, '#c3ced8')))


def make_wall(seed, lower, upper, hang, extra=None, crown=None):
    """A tile of rampart: two courses of slate under a cornice of snow. lower/upper: spans of its blocks; hang: icicles
    (x, side, length, radius); extra(x, y, z): (distance, colour) of what hangs on it; crown: what sticks out of the snow."""
    rng = np.random.default_rng(seed); blocks = []
    for y0, y1, spans, dz in ((-0.10, 0.305, lower, 0.390), (0.305, 0.60, upper, 0.368)):
        for a, b in spans:
            c = ((a + b) / 2, (y0 + y1) / 2, rng.uniform(-0.010, 0.010)); h = ((b - a) / 2 - 0.013, (y1 - y0) / 2 - 0.013, dz + rng.uniform(-0.014, 0.014)); blocks.append((c, h, scoops(rng, c, h, 7, (0.012, 0.035), (0.05, 0.15))))

    def stones(x, y, z):
        d = box(x, y, z, (0, 0.24, 0), (0.56, 0.32, 0.335), 0.02)                                         # the mortar, set back
        for c, h, sc in blocks: d = np.minimum(d, chip(box(x, y, z, c, h, 0.036), x, y, z, sc))
        near = np.abs(d) < 0.08
        if near.any(): X, Y, Z = x[near], y[near], z[near]; d[near] += rough(X, Y, Z, seed, 0.9) + 0.012 * cracks(X, Y, Z, seed + 30)
        return d

    def cap(x, y, z):   # the same section at both ends of the tile, so any two meet; the wind plays in between
        fade = 1 - sstep(0.30, 0.50, np.abs(x)); s = np.where(z > 0, 1.7, -1.7); top = 0.135 + fade * (0.030 + 0.075 * noise(x, 0 * y, 0.35 * z, 3.4, seed + 8))
        low = 0.052 + 0.045 * fade * (0.4 + noise(x, 0 * y, s, 5.5, seed + 9)); w = 0.442 + 0.030 * fade * noise(x, 0 * y, s, 4.2, seed + 10)
        h = np.where(y > 0.605, top, np.maximum(low, 0.02)); a, b = np.abs(z / w), np.abs((y - 0.605) / h); q = (a ** 2.6 + b ** 2.6 + 1e-9) ** (1 / 2.6)
        return (q - 1) / np.sqrt(((a / q) ** 1.6 / w) ** 2 + ((b / q) ** 1.6 / h) ** 2 + 1e-6) + 0.004 * noise(x, y, z, 9, seed)
    spikes = [(x, 0.585, sd * 0.415, L, r) for x, sd, L, r in hang]

    def extras(x, y, z):
        d, c = np.full(np.shape(x), 9.0, F), np.zeros((len(x), 3), F)
        for f in (extra, crown):
            if f: q, col = f(x, y, z); k = q < d; d = np.minimum(d, q); c[k] = col[k]
        return d, c

    def sdf(x, y, z): return np.minimum(np.minimum(smin(stones(x, y, z), cap(x, y, z), 0.012), extras(x, y, z)[0]), icicles(x, y, z, spikes))
    sdf.thin = lambda x, y, z: icicles(x, y, z, spikes)

    def color(p):
        x, y, z = p['x'], p['y'], p['z']; st, cp, ice = stones(x, y, z), cap(x, y, z), icicles(x, y, z, spikes); ex, ec = extras(x, y, z)
        c = mix(slate(p, seed, 0.02), snow_color(p, seed), 1 - sstep(0.000, 0.014, cp)); c = pick(c, ice < np.minimum(st, cp), ice_color(p, 0.57, 0.2))
        ec = occlude(mix(ec, np.clip(ec * 1.3 + 0.08, 0, 1), 0.5 * p['edge']) * (1 - 0.35 * p['cav'])[:, None], p['ao'], COLD)
        return pick(c, ex < np.minimum(np.minimum(st, cp), ice) + 0.002, ec)
    return sdf, color


def hung(style, R=0.232, y0=0.325, off=0.402):
    """A shield on both faces of the wall."""
    def extra(x, y, z): s = np.where(z > 0, 1.0, -1.0).astype(F); return shield(x * s, y - y0, np.abs(z) - off, R, style)
    return extra


def ice_knot(x, y, z):
    """Four loops of ice woven round a ring, let into the stone."""
    u, v, n = x, y - 0.300, np.abs(z) - 0.385; d = np.abs(np.hypot(u, v) - 0.150) - 0.021
    for e in (-1, 1): d = np.minimum(d, np.abs(np.hypot((u - e * 0.165) / 1.30, v) - 0.108) - 0.018)
    d = smax(d, np.abs(n) - 0.034, 0.014)
    return d, ramp(0.35 + 0.35 * noise(x, y, z, 6, 4) + 3.0 * np.clip(n, -0.02, 0.05), (0, '#1b8fd0'), (0.45, '#4fc6f2'), (0.8, '#a4ecff'), (1, '#e9fcff'))


def stakes(x, y, z):
    """Two sharpened posts and the beam lashed to them."""
    ax = np.abs(x); q = np.hypot(ax - 0.335, z); lean = 0.082 * np.clip((1.055 - y) / 0.16, 0, 1) ** 0.8; post = smax(q - np.minimum(lean, 0.082), -0.05 - y, 0.01) * 0.9
    beam = np.maximum(np.hypot(y - 0.875, z - 0.075) - 0.040, np.abs(x) - 0.56); g1, g2 = grain(x, y, z, 1, 5), grain(x, y, z, 0, 7)
    c = ramp(np.where(beam < post, g2, g1), (0, '#5a3522'), (0.5, '#94603a'), (1, '#c99462')); tip = (y > 0.945) & (post < beam); c = pick(c, tip, ramp(g1, (0, '#c79a68'), (1, '#f0d2a2')))
    r = np.hypot(np.hypot(ax - 0.335, (z - 0.035) * 0.75) - 0.092, (y - 0.875 + 0.20 * (ax - 0.335)) * 0.55) - 0.022; d = np.minimum(np.minimum(post + 0.006 * (1 - g1), beam + 0.005 * (1 - g2)), r)
    return d, pick(c, r < np.minimum(post, beam), ramp(0.5 + 0.5 * np.sin((np.arctan2(z, ax - 0.335) * 5 + y * 60)), (0, '#b89a66'), (1, '#ead7a8')))


def merlon(cx, w, top, seed):
    """A block of the parapet, white on top."""
    c, h = (cx, top / 2 + 0.28, -0.205), (w, top / 2 - 0.28, 0.135); rng = np.random.default_rng(seed); sc = scoops(rng, c, h, 8, (0.014, 0.036), (0.05, 0.15)); skin = under(lambda x, y, z: box(x, y, z, c, h, 0.04), drift(top - 0.03, [(cx, -0.205, w * 1.5, 0.24)], seed, 0.060, 0.09))

    def crown(x, y, z):
        d = chip(box(x, y, z, c, h, 0.036), x, y, z, sc) + rough(x, y, z, seed, 0.9); s = skin(x, y, z); t = 0.48 + 0.33 * fbm(x, y, z, 2.8, seed) + 0.05 * np.sin(y * 74)
        return smin(d, s, 0.012), np.where((s < d)[:, None], hexc('#f4f9ff'), ramp(t, (0, '#333b4b'), (0.45, '#566275'), (1, '#93a1b3')))
    return crown


@asset('wallA', *WALLBOX, 1150, h=0.0078)
def _(): return make_wall(2, [(-0.5, -0.06), (-0.06, 0.5)], [(-0.5, 0.18), (0.18, 0.5)], [(-0.36, 1, 0.20, 0.034), (-0.27, 1, 0.12, 0.026), (-0.18, 1, 0.24, 0.036), (0.12, 1, 0.13, 0.027), (0.34, 1, 0.18, 0.032), (0.42, 1, 0.10, 0.024), (-0.30, -1, 0.16, 0.030), (-0.05, -1, 0.22, 0.035), (0.05, -1, 0.12, 0.026), (0.31, -1, 0.19, 0.032)], None, merlon(-0.16, 0.215, 0.90, 31))


@asset('wallB', *WALLBOX, 1300, h=0.0078)
def _(): return make_wall(5, [(-0.5, 0.10), (0.10, 0.5)], [(-0.5, -0.20), (-0.20, 0.5)], [(-0.40, 1, 0.15, 0.030), (0.40, 1, 0.18, 0.032), (-0.38, -1, 0.17, 0.031), (0.39, -1, 0.13, 0.028)], hung('cross'), merlon(0.19, 0.195, 0.87, 34))


@asset('wallC', *WALLBOX, 1150, h=0.0078)
def _():
    def crown(x, y, z):   # a standing stone, its shoulders white
        c, h = (0.05, 0.74, -0.04), (0.155, 0.27, 0.115); d = box(x, y, z, c, h, 0.05) + rough(x, y, z, 41, 1.1); top = under(lambda a, b, e: box(a, b, e, c, h, 0.05), drift(0.985, [(0.05, -0.04, 0.26, 0.22)], 6, 0.045, 0.06))(x, y, z)
        t = 0.5 + 0.35 * fbm(x, y, z, 3, 9) + 0.05 * np.sin(y * 74); rune = np.minimum(np.minimum(seg2(x - 0.05, y - 0.765, (0, -0.11), (0, 0.11)), seg2(x - 0.05, y - 0.765, (0, 0.10), (0.062, 0.035))), seg2(x - 0.05, y - 0.765, (0, 0.02), (0.062, -0.045))) - 0.013
        col = mix(ramp(t, (0, '#3a4355'), (0.5, '#5f6c80'), (1, '#8d9bad')), '#63d2f7', (1 - sstep(-0.004, 0.004, rune)) * (np.abs(z + 0.04) > 0.08)); w = (top < d)[:, None]
        return smin(d, top, 0.01), np.where(w, hexc('#f4f9ff'), col)
    return make_wall(8, [(-0.5, 0.5)], [(-0.5, 0.0), (0.0, 0.5)], [(-0.42, 1, 0.12, 0.026), (0.40, 1, 0.14, 0.028), (-0.33, -1, 0.17, 0.030), (0.28, -1, 0.14, 0.028)], ice_knot, crown)


@asset('wallD', *WALLBOX, 1250, h=0.0078)
def _(): return make_wall(12, [(-0.5, -0.18), (-0.18, 0.5)], [(-0.5, 0.06), (0.06, 0.5)], [(-0.08, 1, 0.10, 0.024), (-0.42, 1, 0.16, 0.030), (0.36, 1, 0.13, 0.027), (0.30, -1, 0.17, 0.031), (-0.36, -1, 0.14, 0.028)], hung('swirl'), stakes)


@asset('walrus', (-0.56, -0.06, -0.56), (0.56, 1.42, 0.58), 1900, h=0.0085, px=512, blur=1.0)
def _():
    """The guardian: a walrus carved out of a block of the lake, with a bronze torc, on a slate plinth."""
    rng = np.random.default_rng(6); sc = scoops(rng, (0, 0.10, 0), (0.49, 0.12, 0.49), 11, (0.02, 0.045), (0.07, 0.18))
    tusk = curve([(0.066, 0.905, 0.300), (0.078, 0.790, 0.362), (0.092, 0.660, 0.372), (0.100, 0.560, 0.350)], 8)

    def beast(x, y, z):
        ax = np.abs(x)
        b = cone(x, y, z, (0, 0.46, -0.13), (0, 0.80, -0.03), 0.315, 0.225); b = smin(b, ellip(x, y, z, (0, 0.52, 0.07), (0.265, 0.30, 0.235)), 0.06)
        b = smin(b, ellip(ax, y, z, (0.27, 0.30, 0.02), (0.13, 0.115, 0.215)), 0.05)                                                                  # haunches
        b = b + 0.012 * np.cos((y + 0.35 * z) * 46) * sstep(0.03, 0.2, z) * sstep(0.30, 0.42, y) * (1 - sstep(0.62, 0.74, y))                         # folds of the belly
        b = smin(b, cone(ax, y, z, (0.250, 0.665, 0.055), (0.330, 0.335, 0.215), 0.085, 0.060), 0.03); f = ellip(ax, y, z, (0.335, 0.262, 0.300), (0.100, 0.046, 0.140))   # flippers
        for t in (-0.045, 0.0, 0.045): f = smax(f, -(np.hypot(ax - 0.335 - t * (1 + (z - 0.3) * 2), y - 0.310) - 0.012 + 9 * (z < 0.29)), 0.010)
        b = smin(b, f, 0.03); h = ellip(x, y, z, (0, 1.045, 0.045), (0.205, 0.180, 0.205)); h = smin(h, cone(x, y, z, (0, 0.80, 0.0), (0, 0.98, 0.04), 0.21, 0.185), 0.05)
        h = smin(h, ellip(ax, y, z, (0.084, 0.965, 0.225), (0.108, 0.086, 0.100)), 0.018); h = smin(h, ellip(x, y, z, (0, 1.020, 0.292), (0.040, 0.026, 0.026)), 0.006)
        h = smin(h, cone(ax, y, z, (0.055, 1.135, 0.195), (0.150, 1.120, 0.150), 0.022, 0.024), 0.02); h = smax(h, -(np.sqrt(((ax - 0.108) / 1.25) ** 2 + (y - 1.080) ** 2 + 0.25 * (z - 0.215) ** 2) - 0.033), 0.010)
        for i, (a, e) in enumerate(((0.045, 0.965), (0.085, 0.985), (0.125, 0.965), (0.065, 0.935), (0.105, 0.930))): h = smax(h, -(np.hypot(ax - a, y - e) - 0.0085 + 9 * (z < 0.26)), 0.006)
        return smin(b, h, 0.03)

    def torc(x, y, z):
        dy = y - 0.800 + 0.26 * z; a = np.arctan2(x, z - 0.0); r = np.hypot(x, z + 0.005); gap = np.abs(a) < 0.22; d = np.hypot(r - 0.246, dy) - 0.029 - 0.0045 * np.sin(a * 22 + 60 * dy); d = np.where(gap, np.maximum(d, 0.05), d)
        return np.minimum(d, ball(np.abs(x), y, z, (0.066, 0.737, 0.252), 0.044))

    def tusks(x, y, z): return path(np.abs(x), y, z, [(a, b, c, 0.034 * (1 - 0.72 * i / 8)) for i, (a, b, c) in enumerate(tusk)], 0.03)

    def plinth(x, y, z): return chip(box(x, y, z, (0, 0.07, 0), (0.49, 0.15, 0.49), 0.028), x, y, z, sc) + rough(x, y, z, 21, 0.8)

    def bare(x, y, z): return smin(beast(x, y, z), plinth(x, y, z), 0.006) + 0.0022 * noise(x, y, z, 17, 8)
    white, cover = snowed(bare, 0.045, 14, 0.55, 0.88, lambda x, y, z: np.maximum(sstep(1.06, 1.13, y) * (z < 0.16), np.maximum(sstep(0.74, 0.82, y) * (1 - sstep(0.90, 1.0, y)) * (z < -0.02), (y < 0.30) * sstep(0.36, 0.46, np.maximum(np.abs(x), -z)) * (z < 0.34))), 0.30)

    def sdf(x, y, z): return np.minimum(white(x, y, z), np.minimum(torc(x, y, z), tusks(x, y, z)))

    def color(p):
        x, y, z = p['x'], p['y'], p['z']; t = 0.40 + 0.22 * noise(x, y, z, 3.2, 5) + 0.10 * noise(x, y, z, 11, 6) + 0.20 * p['ny'] + 0.18 * (y - 0.7)
        c = ramp(t, (0, '#1d79bd'), (0.40, '#3fa9e0'), (0.75, '#86d6f7'), (1, '#c9f1ff')); face = np.clip(p['ny'] * math.sin(EYE) + p['nz'] * math.cos(EYE), 0, 1); c = mix(c, '#e6fbff', 0.85 * (1 - face) ** 1.7)
        vein = np.abs(noise(x, y * 0.6, z, 3.4, 44) + 0.3 * noise(x, y, z, 9, 45)); c = mix(c, '#d4f5ff', 0.55 * (1 - sstep(0.02, 0.14, vein))); c = mix(c, '#f4fdff', 0.9 * np.clip(p['edge'] * 1.5, 0, 1)); c = mix(c, '#12578f', 0.62 * p['cav']); c = mix(c, '#e8faff', 0.6 * cracks(x, y, z, 27, 1.6, 0.05))
        c = occlude(c, p['ao'], (0.42, 0.66, 0.90)); c = pick(c, plinth(x, y, z) < beast(x, y, z), slate(p, 21))
        g = np.arctan2(x, z) * 22 + 60 * (y - 0.8 + 0.26 * z); bronze = occlude(mix(mix(ramp(0.5 + 0.5 * np.sin(g), (0, '#7a4315'), (0.6, '#d28a35'), (1, '#ffd27c')), '#fff0c0', 0.6 * p['edge']), '#4a2508', 0.5 * p['cav']), p['ao'], COLD)
        ivory = occlude(mix(ramp(np.clip((0.92 - y) / 0.36, 0, 1), (0, '#e6cf9f'), (1, '#fffdf2')), '#ffffff', 0.5 * p['edge']), p['ao'], COLD); b = bare(x, y, z)
        c = mix(c, snow_color(p, 14), sstep(0.2, 0.45, cover(x, y, z))); c = pick(c, torc(x, y, z) < b + 0.001, bronze); return pick(c, tusks(x, y, z) < b + 0.001, ivory)
    return sdf, color


# ---------------------------------------------------------------- unbreakable obstacles
@asset('boulder', (-0.52, -0.06, -0.52), (0.52, 0.74, 0.52), 950)
def _():
    rocks = [((-0.04, 0.20, -0.06), 0.40, 13, (1, 0.92, 0.98)), ((0.28, 0.08, 0.24), 0.21, 17, (1, 0.8, 1)), ((-0.30, 0.05, 0.30), 0.15, 19, (1.1, 0.8, 1))]

    def base(x, y, z):
        d = np.full(np.shape(x), 9.0, F)
        for c, r, s, q in rocks: d = np.minimum(d, crag(x, y, z, c, r, s, q, 16, 0.014))
        return d + rough(x, y, z, 6, 0.9) + 0.02 * cracks(x, y, z, 9, 1.6, 0.05)
    return snowy((base, lambda p: slate(p, 6, 0.06)), 0.060, 12, 0.42, 0.80, lambda x, y, z: sstep(0.10, 0.22, y + 0.25 * noise(x, y, z, 4, 3)), 0.55, 0.055)


@asset('snowman', (-0.54, -0.06, -0.50), (0.54, 1.02, 0.52), 1350, blur=0.9)
def _():
    def arms(x, y, z):
        d = np.full(np.shape(x), 9.0, F)
        for sd, pts in ((-1, [(0.30, 0.30, 0.05, 0.021), (0.42, 0.44, 0.09, 0.018), (0.50, 0.57, 0.10, 0.013)]), (1, [(0.30, 0.30, 0.05, 0.021), (0.43, 0.38, 0.12, 0.018), (0.51, 0.47, 0.17, 0.013)])):
            w = pts[1]; d = np.minimum(d, np.minimum(path(x * sd, y, z, pts, 0.01), cone(x * sd, y, z, w[:3], (w[0] + 0.07, w[1] + 0.02, w[2] + 0.07), 0.014, 0.010)))
        return d

    def build(q):
        x, y, z = q.x, q.y, q.z; ax = np.abs(x)
        q.add(ellip(x, y, z, (0, 0.165, 0), (0.385, 0.270, 0.375)) + 0.008 * noise(x, y, z, 5, 3), '#f1f7ff'); q.add(ellip(x, y, z, (0, 0.0, 0.01), (0.445, 0.085, 0.43)) + 0.03 * noise(x, y, z, 4, 5), '#e9f2fd', 0.10)
        q.add(ellip(x, y, z, (0, 0.555, 0.015), (0.232, 0.212, 0.225)) + 0.005 * noise(x, y, z, 6, 4), '#f7fbff', 0.02)
        s = np.hypot(np.hypot(x, z - 0.01) - 0.205, (y - 0.408 + 0.10 * z) * 0.85) - 0.056; a = np.arctan2(x, z); stripe = (np.floor(a * 14 / math.pi) % 2 == 0)[:, None]   # the scarf
        q.add(s - 0.005 * np.abs(np.sin(a * 42)), np.where(stripe, hexc('#d8343f'), hexc('#fff0d8')), 0.004)
        L = path(x, y, z, [(0.115, 0.395, 0.195, 0.040), (0.165, 0.290, 0.330, 0.046), (0.190, 0.170, 0.400, 0.052)], 0.01); L = smax(L, np.abs((x - 0.115) * 0.90 - (z - 0.30) * 0.42) - 0.062, 0.01)
        q.add(L, np.where((np.floor((y - 0.16) * 21) % 2 == 0)[:, None], hexc('#d8343f'), hexc('#fff0d8')), 0.004)
        for ex, ey, ez, r in ((0.085, 0.605, 0.205, 0.029),): q.add(ball(ax, y, z, (ex, ey, ez), r), '#1d2230', 0.003)
        for t in (-0.10, -0.045, 0.015, 0.07): q.add(ball(x, y, z, (t, 0.487 + 1.5 * (t + 0.015) ** 2, 0.222), 0.0145), '#1d2230', 0.002)
        q.add(cone(x, y, z, (0, 0.555, 0.205), (0.035, 0.535, 0.415), 0.040, 0.009) + 0.0012 * np.sin(z * 110), '#ff8a26', 0.003)
        for yy, zz in ((0.300, 0.330), (0.195, 0.378)): q.add(ball(x, y, z, (0, yy, zz), 0.032), '#1d2230', 0.003)
        q.add(arms(x, y, z), '#6b4327', 0.004)
        c, sn = math.cos(0.20), math.sin(0.20); u, v = (x + 0.012) * c + (y - 0.755) * sn, (y - 0.755) * c - (x + 0.012) * sn; r = np.hypot(u, z + 0.005)          # an old copper pot for a hat
        pot = smax(r - np.interp(v, [-0.03, 0.02, 0.13, 0.165], [0.160, 0.166, 0.150, 0.110]).astype(F), np.abs(v - 0.065) - 0.095, 0.02); q.add(pot, ramp(0.5 + v * 2.5 + 0.25 * noise(x, y, z, 8, 6), (0, '#8a4a1e'), (0.5, '#d07d3a'), (1, '#f4b070')), 0.004)
        q.add(np.hypot(r - 0.168, v + 0.022) - 0.017, '#e79a55', 0.004); q.add(path(u, v, z, [(0.165, 0.045, 0, 0.017), (0.235, 0.062, 0, 0.015), (0.310, 0.062, 0, 0.020)], 0.01), '#4d3a34', 0.006)
        q.add(np.hypot(np.hypot(u, v - 0.187), z) - 0.026, '#e79a55', 0.006); return q
    sdf, color = figure(build, 0.05, 0.45, lambda x, y, z: np.minimum(arms(x, y, z), cone(x, y, z, (0, 0.555, 0.205), (0.035, 0.535, 0.415), 0.040, 0.012)))
    return snowy((sdf, color), 0.026, 4, 0.55, 0.9, lambda x, y, z: sstep(0.80, 0.84, y) * (x < 0.13), 0.3)


# ---------------------------------------------------------------- the woods
def make_fir(seed, H, R, tiers, lobes, load):
    """A fir after a heavy snowfall: skirts of branches that droop in lobes. load: how much snow it carries."""
    rng = np.random.default_rng(seed); T = []
    for i in range(tiers):
        t = i / (tiers - 1); T.append((0.30 + (H - 0.72) * t ** 0.92, R * (1 - t) ** 0.85 + 0.135 * (1 - 0.3 * t), (H / tiers) * (1.42 - 0.25 * t), max(4, lobes - i), rng.uniform(0, 6.28), rng.uniform(-0.03, 0.03), rng.uniform(-0.03, 0.03)))
    T[-1] = (*T[-1][:2], H - T[-1][0], *T[-1][3:])

    def limbs(x, y, z):
        d = cone(x, y, z, (0, -0.1, 0), (0, 0.45, 0), 0.085, 0.070); part = np.zeros(np.shape(x), F)
        for i, (y0, r, h, n, ph, ox, oz) in enumerate(T):
            X, Z = x - ox * (y > 0.3), z - oz * (y > 0.3); q = np.hypot(X, Z); a = np.arctan2(Z, X) + ph; k = (a * n / (2 * math.pi)) % 1 - 0.5; lob = np.cos(k * math.pi) ** 0.6      # 1 along a branch, 0 between two
            rr = r * (0.70 + 0.30 * lob) * (1 + 0.10 * np.sin(a * 2 + i)); s = np.clip(q / rr, 0, 1.4); out = (q - rr * np.clip((y0 + h - y) / h, 0, 1.4) ** 1.12) * h / math.hypot(h, r)
            out = np.maximum(out, y - H + 0.07) if i == len(T) - 1 else out; hem = y0 - 0.055 * lob * s ** 2 * (1.4 - 0.5 * i / tiers) + 0.10 * (1 - s); e = smax(out, (hem - y) * 0.92, 0.030); d = smin(d, e, 0.018)
        return d

    def base(x, y, z):
        d = np.array(limbs(x, y, z)); m = np.abs(d) < 0.07
        if m.any():
            X, Y, Z = x[m], y[m], z[m]; a = np.arctan2(Z, X); q = np.hypot(X, Z); d[m] += 0.013 * np.abs(noise(a * 2.2, Y * 0.8, q * 0.6, 4.5, seed + 2)) + 0.010 * noise(X, Y, Z, 9, seed + 3)
        return d

    def green(p):
        x, y, z = p['x'], p['y'], p['z']; q = np.hypot(x, z); a = np.arctan2(z, x); t = 0.34 + 0.30 * np.abs(noise(a * 3.0, y * 1.5, q, 7, seed + 4)) + 0.22 * noise(x, y, z, 3, seed) + 0.5 * p['edge'] - 0.3 * p['cav']
        c = ramp(t, (0, '#0d3230'), (0.38, '#1b5a49'), (0.72, '#3a8a63'), (1, '#8fcf9c')); bark = (y < 0.30) & (q < 0.12); return occlude(pick(c, bark, ramp(grain(x, y, z, 1, 3), (0, '#3a2418'), (1, '#8a5f3e'))), p['ao'], (0.30, 0.42, 0.55))
    return snowy((base, green), 0.062, seed + 9, 0.62 - 0.30 * load, 1.02 - 0.34 * load, lambda x, y, z: sstep(0.22, 0.34, y), 0.85)


@asset('firA', (-0.92, -0.10, -0.92), (0.92, 2.42, 0.92), 1000, h=0.0125, px=512, squash=0.95, blur=0.9)
def _(): return make_fir(3, 2.34, 0.655, 5, 9, 0.60)


@asset('firB', (-0.66, -0.10, -0.66), (0.66, 1.74, 0.66), 620, h=0.0105, px=256, squash=0.95, blur=0.9)
def _(): return make_fir(11, 1.66, 0.42, 4, 7, 0.85)


@asset('rocks', (-0.44, -0.08, -0.44), (0.44, 0.46, 0.44), 420, h=0.007, px=256)
def _():
    rocks = [((-0.10, 0.06, -0.04), 0.23, 5, (1, 0.9, 1)), ((0.18, 0.02, 0.08), 0.15, 8, (1, 0.8, 1)), ((-0.02, 0.0, 0.24), 0.10, 9, (1.1, 0.8, 1))]

    def base(x, y, z):
        d = np.full(np.shape(x), 9.0, F)
        for c, r, s, q in rocks: d = np.minimum(d, crag(x, y, z, c, r, s, q, 14, 0.010))
        return d + rough(x, y, z, 16, 0.7)
    return snowy((base, lambda p: slate(p, 16, 0.05)), 0.050, 22, 0.35, 0.75, None, 0.5, 0.04)


@asset('crystals', (-0.46, -0.08, -0.40), (0.46, 0.98, 0.40), 330, h=0.0075, px=256, squash=0.95, blur=0.6)
def _():
    P = [((0.02, 0.0), (0.05, 1.0, 0.02), 0.90, 0.115), ((-0.16, 0.06), (-0.42, 1.0, 0.10), 0.62, 0.085), ((0.19, 0.03), (0.50, 1.0, 0.16), 0.56, 0.080), ((0.05, 0.17), (0.12, 1.0, 0.70), 0.46, 0.070), ((-0.04, -0.14), (-0.10, 1.0, -0.55), 0.55, 0.075), ((0.27, -0.10), (0.75, 1.0, -0.30), 0.34, 0.052), ((-0.27, -0.05), (-0.85, 1.0, -0.20), 0.36, 0.055)]

    def sdf(x, y, z):
        d = np.full(np.shape(x), 9.0, F)
        for i, ((cx, cz), ax, L, r) in enumerate(P):
            u, s, n = frame((x, y, z), (cx, -0.08, cz), ax, (0.13, 0.05, 1.0)); hexa = np.maximum(np.abs(n) * 0.8660 + np.abs(s) * 0.5, np.abs(s)); q = np.maximum(hexa - r * (0.86 + 0.14 * np.clip(u / L, 0, 1)), hexa * 0.86 + (u - L - 0.05) * 0.50); d = np.minimum(d, np.maximum(q, -u))
        return d

    def color(p):
        x, y, z = p['x'], p['y'], p['z']; t = 0.10 + 0.62 * np.clip(y / 0.8, 0, 1) + 0.14 * noise(x, y, z, 4, 8) + 0.22 * np.clip(p['nx'] * 0.6 + p['ny'], -1, 1)
        c = ramp(t, (0, '#1673b8'), (0.35, '#34a9e6'), (0.7, '#84dcfa'), (1, '#dcf8ff')); c = mix(c, '#ffffff', 0.92 * np.clip(p['edge'] * 1.3, 0, 1) ** 1.2); return occlude(mix(c, '#e8fbff', 0.5 * cracks(x, y, z, 12, 2.6, 0.09)), p['ao'], (0.40, 0.66, 0.92))
    return sdf, color


@asset('runestone', (-0.42, -0.08, -0.24), (0.42, 1.52, 0.24), 520, h=0.0095, px=256, squash=0.95)
def _():
    pts = [(-0.31, -0.1), (0.33, -0.1), (0.35, 0.62), (0.27, 1.12), (0.05, 1.42), (-0.17, 1.33), (-0.34, 0.88)]

    def band(x, y):   # a serpent that bites its tail, and three signs inside it
        d = np.abs(np.hypot(x / 0.92, (y - 0.80) / 1.75) - 0.235) - 0.030; d = np.minimum(d, np.hypot(x - 0.045, (y - 0.385) * 0.9) - 0.052)
        for k, st in enumerate((((0, -0.08), (0, 0.08), (0, 0.075), (0.055, 0.02), (0, 0.0), (0.055, -0.055)), ((-0.045, -0.08), (-0.045, 0.08), (0.045, -0.08), (0.045, 0.08), (-0.045, 0.045), (0.045, -0.02)), ((0, -0.08), (0, 0.08), (0, 0.02), (-0.055, 0.075), (0, 0.02), (0.055, 0.075)))):
            for a, b in zip(st[::2], st[1::2]): d = np.minimum(d, seg2(x, y - 1.00 + k * 0.205, a, b) - 0.014)
        return d

    def plain(x, y, z): return smax(poly2(x, y, pts) - 0.02, np.abs(z + 0.05 * y - 0.03) - 0.105, 0.045)

    def base(x, y, z): return smax(plain(x, y, z) + rough(x, y, z, 31, 1.2) + 0.016 * cracks(x, y, z, 33), -np.maximum(band(x, y), 0.055 - (z + 0.05 * y - 0.03)), 0.006)
    def skin(x, y, z): return smin(smin(ellip(x, y, z, (0.055, 1.405, -0.045), (0.150, 0.085, 0.135)), ellip(x, y, z, (-0.145, 1.340, -0.035), (0.135, 0.070, 0.130)), 0.06), ellip(x, y, z, (0.215, 1.235, -0.035), (0.080, 0.075, 0.115)), 0.05) + 0.010 * noise(x, y, z, 7, 8)

    def sdf(x, y, z): return smin(base(x, y, z), skin(x, y, z), 0.012)

    def color(p):
        x, y, z = p['x'], p['y'], p['z']; c = mix(slate(p, 31, 0.05), frost(p, 31), (1 - sstep(-0.004, 0.006, band(x, y))) * (z + 0.05 * y > 0.07)); return mix(c, snow_color(p, 8), 1 - sstep(0, 0.014, skin(x, y, z)))
    return sdf, color


def mammoth(x, y, z):
    """A woolly mammoth asleep on its feet, seen from its left side: (distance, colour)."""
    az = np.abs(z); body = ellip(x, y, z, (0.15, 0.60, 0), (0.47, 0.335, 0.27)); body = smin(body, ellip(x, y, z, (-0.15, 0.80, 0), (0.28, 0.275, 0.22)), 0.12); body = smin(body, ellip(x, y, z, (-0.50, 0.92, 0), (0.175, 0.215, 0.170)), 0.07); body = smin(body, ellip(x, y, z, (-0.52, 1.07, 0), (0.105, 0.10, 0.11)), 0.05)
    for lx, lz in ((-0.17, 0.14), (0.44, 0.13)): body = smin(body, cone(x, y, az, (lx, 0.46, lz), (lx - 0.01, 0.075, lz), 0.130, 0.098), 0.05)
    trunk = path(x, y, z, [(-0.63, 0.86, 0, 0.090), (-0.74, 0.64, 0, 0.072), (-0.76, 0.40, 0, 0.057), (-0.70, 0.22, 0, 0.048), (-0.58, 0.19, 0, 0.040)], 0.03); ear = ellip(x, y, az, (-0.375, 0.86, 0.185), (0.070, 0.115, 0.032)); tail = cone(x, y, z, (0.57, 0.68, 0), (0.67, 0.40, 0), 0.034, 0.020)
    skirt = smax(ellip(x, y, z, (0.10, 0.46, 0), (0.50, 0.36, 0.265)), 0.185 + 0.060 * np.abs(np.sin(x * 21 + 2 * noise(x, y, z, 3, 8))) - y, 0.01)                              # the long hair of its belly
    d = smin(smin(np.minimum(body, skirt), trunk, 0.04), np.minimum(ear, tail), 0.012); hair = np.abs(noise(x * 1.7, y * 0.26, z, 13, 5)); d = d + 0.020 * hair * sstep(0.12, 0.25, y)
    tusk = path(x, y, az, [(-0.62, 0.72, 0.090, 0.045), (-0.80, 0.52, 0.165, 0.042), (-1.02, 0.49, 0.200, 0.036), (-1.13, 0.64, 0.170, 0.026), (-1.09, 0.79, 0.120, 0.013)], 0.03)
    t = 0.18 + 1.15 * hair + 0.35 * np.abs(noise(x * 1.7, y * 0.22, z, 26, 6)) + 0.60 * (y - 0.60); c = ramp(t, (0, '#4a1f10'), (0.35, '#8a4020'), (0.7, '#c47236'), (1, '#eaa865')); c = pick(c, y < 0.10, np.broadcast_to(hexc('#e9d3a8'), c.shape)); c = mix(c, '#6a2f18', (ear < 0.01) * 0.6)
    shut = np.hypot((x + 0.585) / 2.0, y - 0.935 - 4 * (x + 0.585) ** 2); c = mix(c, '#1e0d07', 1 - sstep(0.008, 0.016, shut + 9 * (az < 0.08)))                                    # the closed eye
    return np.minimum(d, tusk), pick(c, tusk < d, ramp(0.6 + 0.5 * noise(x, y, z, 9, 3), (0, '#ecd9a8'), (1, '#fffbe8')))


@asset('berg', (-1.46, -0.12, -0.86), (1.40, 1.78, 0.86), 900, h=0.0135, px=512, squash=0.95, blur=0.8)
def _():
    """What the ice kept: a mammoth, whole, in a block that has come to the surface. It is set leaning back, its window to the camera."""
    rng = np.random.default_rng(23); cut = [(np.array((0.05, 0.06, 0.997)), 0.60)]
    for i in range(16):
        a, e = i * 2.39996 + rng.uniform(-.2, .2), rng.uniform(-0.10, 0.50); v = np.array([math.cos(a) * math.cos(e), math.sin(e), math.sin(a) * math.cos(e)])
        if v[2] < 0.55: cut.append((v, 1 / math.sqrt((v[0] / 1.33) ** 2 + (v[1] / 1.12) ** 2 + (v[2] / 0.64) ** 2) * rng.uniform(0.96, 1.07)))

    def plain(x, y, z):
        d = box(x, y, z, (-0.06, 0.62, 0), (1.31, 0.82, 0.70), 0.06)
        for v, r in cut: d = smax(d, (x + 0.06) * v[0] + (y - 0.52) * v[1] + z * v[2] - r, 0.022)
        return d
    skin = under(plain, drift(1.44, [(-0.62, -0.04, 0.72, 0.66), (0.20, -0.06, 0.70, 0.62), (0.88, -0.06, 0.52, 0.62)], 6, 0.085, 0.13))

    def sdf(x, y, z):
        d = np.array(plain(x, y, z)); m = np.abs(d) < 0.08
        if m.any(): X, Y, Z = x[m], y[m], z[m]; d[m] += 0.016 * noise(X, Y, Z, 2.4, 7) + 0.005 * noise(X, Y, Z, 7, 8)
        return smin(d, skin(x, y, z), 0.016)

    def inside(x, y, z): d, c = mammoth((x - 0.02) / 0.98, (y - 0.09) / 0.98, (z - 0.12) / 0.98); return d * 0.98, c

    def color(p):
        x, y, z = p['x'], p['y'], p['z']; c = look_into(p, inside, plain, far=1.7, steps=52, seed=9, spread=0.006, eye=math.radians(36), clear=0.30)
        c = mix(c, '#effbff', 0.85 * np.clip(p['edge'] * 1.2, 0, 1) ** 1.2); rime = sstep(0.42, 0.95, noise(x, y, z, 2.2, 40) + 0.35 * noise(x, y, z, 7, 41)); c = mix(c, '#d9f2fd', 0.36 * rime); c = mix(c, '#2f86c4', 0.30 * p['cav'])
        a = np.clip(p['ao'], 0, 1)[..., None]; c = c * (np.array((0.52, 0.72, 0.92), F) * (1 - a) + a); return mix(c, snow_color(p, 6), 1 - sstep(0.0, 0.016, skin(x, y, z)))
    return sdf, color


# ---------------------------------------------------------------- people were here
@asset('lantern', (-0.42, -0.06, -0.42), (0.42, 0.80, 0.42), 760, h=0.0075, px=256, squash=0.9, blur=0.8)
def _():
    """A snow lantern: snowballs piled round a candle, as children build them in the north."""
    rng = np.random.default_rng(8); balls = []
    for y, R, n, r in ((0.075, 0.275, 8, 0.118), (0.245, 0.222, 7, 0.108), (0.400, 0.165, 6, 0.098), (0.535, 0.112, 5, 0.086)):
        ph = rng.uniform(0, 6)
        for i in range(n): a = ph + i / n * 6.2832; balls.append((math.cos(a) * R + rng.uniform(-.012, .012), y + rng.uniform(-.012, .012), math.sin(a) * R + rng.uniform(-.012, .012), r * rng.uniform(0.93, 1.06)))

    def sdf(x, y, z):
        d = ellip(x, y, z, (0, -0.02, 0), (0.40, 0.075, 0.40))
        for a, b, c, r in balls: d = smin(d, ball(x, y, z, (a, b, c), r), 0.012)
        return d + 0.006 * noise(x, y, z, 9, 4)

    def color(p):
        x, y, z = p['x'], p['y'], p['z']; q = np.hypot(x, z); R = np.interp(y, [0.0, 0.08, 0.25, 0.40, 0.54, 0.66], [0.30, 0.30, 0.235, 0.178, 0.122, 0.10])
        inside = 1 - sstep(-0.045, 0.030, q - R); c = snow_color(p, 5); return mix(c, ramp(0.25 + 0.75 * inside, (0, '#ffb24a'), (0.5, '#ffc861'), (1, '#fff0a8')), np.clip(inside * 1.1 + 0.55 * p['cav'] * (y > 0.12), 0, 1))
    return sdf, color


@asset('shield', (-0.40, -0.12, -0.40), (0.40, 0.16, 0.40), 260, h=0.0072, px=256, squash=1.0, blur=0.8)
def _():
    def sdf(x, y, z): return shield(x, -z, y, 0.34, 'plain')[0]
    sdf.floating = True

    def color(p): c = shield(p['x'], -p['z'], p['y'], 0.34, 'plain')[1]; return occlude(mix(c, '#ffffff', 0.35 * p['edge']) * (1 - 0.35 * p['cav'])[:, None], p['ao'], COLD)
    return sdf, color


@asset('prow', (-0.64, -0.10, -0.36), (0.80, 1.96, 0.36), 1400, h=0.0105, px=512, squash=1.0, blur=0.8)
def _():
    """The ship's figurehead: a stag on a long neck, antlers and all. It looks toward +x."""
    neck = curve([(-0.40, 0.0, 0), (-0.12, 0.28, 0), (0.06, 0.66, 0), (0.05, 1.02, 0), (0.17, 1.28, 0)], 12); H = (0.235, 1.335)

    def antlers(x, y, z):
        u, v, w = (x - H[0]) / 1.32, (y - H[1]) / 1.32, np.abs(z) / 1.32; beam = [(-0.045, 0.100, 0.050, 0.036), (-0.150, 0.215, 0.115, 0.032), (-0.290, 0.290, 0.180, 0.028), (-0.440, 0.375, 0.200, 0.018)]; h = path(u, v, w, beam, 0.012)
        for (i, tip) in ((1, (-0.050, 0.385, 0.150)), (2, (-0.215, 0.430, 0.200)), (0, (0.095, 0.235, 0.080)), (2, (-0.345, 0.190, 0.225))): h = smin(h, cone(u, v, w, beam[i][:3], tip, 0.027, 0.012), 0.014)
        return h * 1.32

    def build(q):
        x, y, z = q.x, q.y, q.z; az = np.abs(z); a = along(x, y, z, neck); g = grain(x, y, z, 1, 9); wood = ramp(0.20 + 0.75 * g, (0, '#4e2d1c'), (0.5, '#9a6238'), (1, '#d19a62')); u, v, w = (x - H[0]) / 1.32, (y - H[1]) / 1.32, az / 1.32
        q.add(path(x, y, z, [(*c, 0.178 - 0.066 * (i / 12)) for i, c in enumerate(neck)], 0.03) + 0.010 * np.abs(np.sin(a * 40 + 9 * az)) * (a > 0.12) * (a < 0.86), wood)              # rows of carved scales
        for i in range(10): c = neck[2 + i]; t = i / 9; q.add(ellip(x, y, z, (c[0] - 0.160 + 0.045 * t, c[1] + 0.03, 0), (0.080, 0.075, 0.040)), '#c9333f', 0.012)                      # the mane
        for t in (0.13, 0.50, 0.84): q.add(np.maximum(path(x, y, z, [(*c, 0.196 - 0.066 * (i / 12)) for i, c in enumerate(neck)], 0.03), np.abs(a - t) - 0.026), '#f4c14a', 0.006)
        q.add(ellip(u, v, z / 1.32, (0, 0, 0), (0.150, 0.125, 0.112)) * 1.32, wood, 0.03); q.add(cone(u, v, z / 1.32, (0.060, -0.020, 0), (0.300, -0.135, 0), 0.092, 0.066) * 1.32, wood, 0.03); q.add(ellip(u, v, z / 1.32, (0.318, -0.138, 0), (0.062, 0.058, 0.070)) * 1.32, '#3d261c', 0.012)
        q.cut(np.maximum(np.abs(v + 0.182 + 0.46 * (u - 0.31)) - 0.008, 0.14 - u) * 1.32, '#3a1a14', 0.008); q.add(ellip(u, v, w, (0.075, 0.045, 0.090), (0.040, 0.036, 0.026)) * 1.32, '#fff4d8', 0.006); q.add(ball(u, v, w, (0.088, 0.045, 0.108), 0.019) * 1.32, '#1b1410', 0.003)
        q.add(cone(u, v, w, (-0.070, 0.070, 0.095), (-0.150, 0.085, 0.235), 0.046, 0.018) * 1.32, wood, 0.012)
        q.add(antlers(x, y, z), ramp(0.5 + 0.4 * noise(x, y, z, 12, 4), (0, '#cdb58c'), (1, '#fff3d4')), 0.012); return q
    return snowy(figure(build, 0.10, 0.65, antlers), 0.034, 7, 0.55, 0.92, lambda x, y, z: sstep(0.95, 1.2, y + 0.4 * noise(x, y, z, 3, 2)) * (np.abs(z) < 0.15), 0.5)


@asset('cabin', (-1.30, -0.06, -1.12), (1.30, 2.12, 1.22), 2200, h=0.0142, px=512, squash=0.95, blur=0.9)
def _():
    """A log cabin under a metre of snow; light in its windows."""
    W, D, EV, RG = 0.88, 0.84, 0.80, 1.62                                                                      # half width and depth of the walls, height of eaves and ridge
    slope = math.atan2(RG - EV, W + 0.16); cs, sn = math.cos(slope), math.sin(slope)

    def roof(x, y, z, th, ov, lift=0.0):   # distance to a slab that lies on the gable
        ax = np.abs(x); d = (ax * sn + (y - RG - lift) * cs); e = ax * cs - (y - RG - lift) * sn; return smax(smax(np.abs(d) - th, e - (W + 0.16 + ov) / cs * 1.0, 0.03), np.abs(z) - D - 0.17 - ov, 0.03)

    def build(q):
        x, y, z = q.x, q.y, q.z; ax, az = np.abs(x), np.abs(z); row = np.clip(np.round((y - 0.075) / 0.15), 0, 9); yy = y - 0.075 - row * 0.15; rnk = rnd(row, np.sign(x) + 2 * np.sign(z), 3)
        gable = (ax * sn + (y - RG) * cs) < 0.02; side = np.maximum(np.hypot(yy, ax - W) - 0.082, az - D - 0.13); side = np.where(y < EV + 0.02, side, 9); front = np.maximum(np.hypot(yy, az - D) - 0.082, np.maximum(ax - W - 0.13, (ax * sn + (y - RG) * cs) - 0.0))
        g = grain(x, y, z, 2, 5) * (side < front) + grain(x, y, z, 0, 6) * (front <= side); wood = ramp(0.10 + 0.62 * g + 0.25 * rnk, (0, '#4a2c1c'), (0.5, '#8d5a35'), (1, '#cc955e'))
        q.add(np.minimum(side, front) + 0.004 * (1 - g), wood); q.add(np.maximum(np.maximum(ax - W, az - D), np.maximum(-y, (ax * sn + (y - RG) * cs))), '#3a2519', 0.004)
        ends = np.minimum(np.where(az > D + 0.115, np.hypot(yy, ax - W), 9), np.where(ax > W + 0.115, np.hypot(yy, az - D), 9)); q.tint((ends < 0.075) * 1.0, '#e3bb84')
        # door: planks, a round top, iron bands; windows with crossed bars and light behind them
        u, v = x + 0.02, y - 0.02; door = np.minimum(np.maximum(np.abs(u) - 0.215, np.abs(v - 0.21) - 0.24), np.hypot(u, v - 0.45) - 0.215); f = z - D
        q.add(smax(door - 0.045, np.abs(f - 0.06) - 0.055, 0.012), '#d9b58a', 0.004); q.add(smax(door, np.abs(f - 0.075) - 0.058, 0.008), mix('#c23a3a', '#8f2329', 1 - sstep(0.004, 0.012, np.abs((u / 0.107 + 0.5) % 1 - 0.5) * 0.107)), 0.003)
        q.add(smax(smax(np.abs(v - np.where(v > 0.3, 0.44, 0.12)) - 0.018, door + 0.012, 0.004), np.abs(f - 0.135) - 0.010, 0.004), '#39404c', 0.003); q.add(ball(x, y, z, (0.125, 0.30, D + 0.150), 0.022), '#f4c14a', 0.003)
        for cx, cy, w, h in ((-0.56, 0.40, 0.135, 0.145), (0.56, 0.40, 0.135, 0.145), (0.0, 1.13, 0.115, 0.115)):
            a, b = np.abs(x - cx), np.abs(y - cy); pane = np.maximum(a - w, b - h); q.add(smax(pane - 0.040, np.abs(f - 0.060) - 0.052, 0.010), '#eed3a4', 0.004); q.cut(np.maximum(pane, 0.050 - f), '#ffcf62', 0.004); q.tint((pane < 0.004) * (f > 0.0) * (f < 0.075), ramp(0.55 + (y - cy) * 2.6 - np.hypot(x - cx, y - cy) * 1.2, (0, '#ff9a2e'), (0.5, '#ffc552'), (1, '#fff3b4')))
            q.add(np.maximum(np.minimum(a, b) - 0.013, np.maximum(pane, np.abs(f - 0.075) - 0.018)), '#7a4a2a', 0.002); q.add(ellip(x, y, z, (cx, cy - h - 0.028, D + 0.11), (w + 0.05, 0.040, 0.055)), '#f6faff', 0.01)
        # crossed gable boards, carved as birds' heads
        zz = D + 0.19; c = np.maximum(np.abs(ax * sn + (y - RG) * cs) - 0.045, np.maximum(az - zz - 0.022, zz - 0.022 - az)); c = np.maximum(c, ax * cs - (y - RG) * sn - (W + 0.20) / cs); q.add(c, '#b0713f', 0.004)
        q.add(np.maximum(np.minimum(seg2(x, y, (0, RG), (0.215, RG + 0.215)), seg2(x, y, (0, RG), (-0.215, RG + 0.215))) - 0.038, np.abs(az - zz) - 0.022), '#b0713f', 0.004); q.add(np.maximum(np.minimum(seg2(ax, y, (0.205, RG + 0.205), (0.290, RG + 0.205)), np.hypot(ax - 0.205, y - RG - 0.215) - 0.026) - 0.026, np.abs(az - zz) - 0.022), '#d8343f', 0.004)
        # red shingles in rows, and the snow that hasn't slid off them yet
        e = ax * cs - (y - RG) * sn; k = np.floor(e / 0.150); u = e / 0.150 - k; w = z / 0.20 + 0.5 * (k % 2); c = np.floor(w); rr = rnd(k + 20 * (x > 0), c, 5)
        q.add(roof(x, y, z, 0.050, 0.0, 0.010) - 0.020 * u - 0.010 * rr + 0.018 * sstep(0.43, 0.5, np.abs(w - c - 0.5)), ramp(rr, (0, '#8a332c'), (0.5, '#b54a3b'), (1, '#d8764f')), 0.004)
        n = noise(x, 0 * y, z, 1.4, 8) * 0.30 + noise(x, 0 * y, z, 4.0, 9) * 0.09; slid = np.where(x > 0, sstep(-0.05, 0.05, e - 0.60 + 0.22 * z - n), sstep(-0.05, 0.05, e - 1.02 + 0.42 * z - n))
        snow = roof(x, y, z, 0.105, 0.045, 0.125) + 0.030 * noise(x, y, z, 2.2, 4) + 0.012 * noise(x, y, z, 6, 5) + 0.25 * slid; q.add(snow, '#f3f8ff', 0.012)
        ch = box(x, y, z, (0.46, 1.52, -0.38), (0.155, 0.46, 0.155), 0.03); cy = np.round((y - 1.1) / 0.115); bx = np.abs(((x + z + 0.09 * cy) / 0.18) % 1 - 0.5) * 0.18; by = np.abs((y - 1.1) / 0.115 - cy) * 0.115; ch = ch + 0.012 * np.maximum(1 - sstep(0.004, 0.016, bx), 1 - sstep(0.004, 0.014, 0.0575 - by)); q.add(ch, ramp(rnd(np.floor((x + z + 0.09 * cy) / 0.18 + 0.5), cy, 5), (0, '#59657a'), (1, '#93a0b2')), 0.006)
        q.add(smax(ellip(x, y, z, (0.46, 1.985, -0.38), (0.215, 0.075, 0.215)), -(np.maximum(np.abs(x - 0.46), np.abs(z + 0.38)) - 0.075), 0.02), '#f6faff', 0.01)
        q.add(ellip(x, y, z, (-0.95, -0.02, 0.75), (0.32, 0.20, 0.34)) + 0.03 * noise(x, y, z, 4, 3), '#eef5fe', 0.06); q.add(ellip(x, y, z, (0.98, -0.02, 0.62), (0.30, 0.16, 0.40)) + 0.03 * noise(x, y, z, 4, 6), '#eef5fe', 0.06)
        for i in range(3): q.add(np.maximum(np.hypot(x - 1.045 + 0.012 * i, y - 0.075 - i * 0.13) - 0.068, np.abs(z + 0.25) - 0.33), '#a86f40', 0.004)      # firewood under the eave
        return q
    sdf, color = figure(build, 0.07, 0.5)

    def lit(p):   # windows shine whatever the shade
        c = color(p); x, y, z = p['x'], p['y'], p['z']; f = z - D; w = np.zeros(len(x), F)
        for cx, cy, a, b in ((-0.56, 0.40, 0.135, 0.145), (0.56, 0.40, 0.135, 0.145), (0.0, 1.13, 0.115, 0.115)): w = np.maximum(w, (np.maximum(np.abs(x - cx) - a, np.abs(y - cy) - b) < 0.004) * (f < 0.062) * (f > 0.0) * (np.minimum(np.abs(x - cx), np.abs(y - cy)) > 0.014))
        return mix(c, ramp(0.9 - np.hypot(x - 0.56 * np.sign(x) * (np.abs(x) > 0.2), 0) * 1.5, (0, '#ffae3a'), (0.5, '#ffca58'), (1, '#fff0a6')), w)
    return sdf, lit


@asset('sled', (-0.95, -0.06, -0.42), (0.95, 0.92, 0.42), 1300, h=0.0095, px=512, squash=0.95, blur=0.8)
def _():
    """A sled loaded for a long way: chest, bedroll, sacks and a pair of snowshoes."""
    run = [(-0.80, 0.035, 0.27, 0.027), (0.45, 0.035, 0.27, 0.027), (0.68, 0.080, 0.27, 0.026), (0.82, 0.200, 0.27, 0.025), (0.82, 0.340, 0.27, 0.024), (0.72, 0.400, 0.27, 0.022)]

    def rods(x, y, z):
        az = np.abs(z); d = np.minimum(path(x, y, az, run, 0.02), cone(x, y, az, (-0.74, 0.22, 0.25), (-0.90, 0.74, 0.25), 0.025, 0.022))
        return np.minimum(d, np.minimum(np.maximum(np.hypot(x - 0.72, y - 0.40) - 0.022, az - 0.30), np.maximum(np.hypot(x + 0.90, y - 0.74) - 0.025, az - 0.28)))

    def build(q):
        x, y, z = q.x, q.y, q.z; az = np.abs(z); g = grain(x, y, z, 0, 4); wood = ramp(0.2 + 0.7 * g, (0, '#5b3420'), (0.5, '#a0673a'), (1, '#dba566'))
        q.add(path(x, y, az, run, 0.02), '#c9333f'); q.add(box(x, y, z, (-0.08, 0.225, 0), (0.70, 0.022, 0.29), 0.008) + 0.010 * (1 - sstep(0.004, 0.012, np.abs((z / 0.115 + 0.5) % 1 - 0.5) * 0.115)), wood, 0.004)
        for cx in (-0.62, -0.10, 0.42): q.add(cone(x, y, az, (cx, 0.04, 0.27), (cx, 0.21, 0.25), 0.022, 0.024), wood, 0.006); q.add(np.maximum(np.hypot(x - cx, y - 0.195) - 0.022, az - 0.27), wood, 0.004)
        q.add(np.maximum(np.hypot(x - 0.72, y - 0.40) - 0.020, az - 0.30), wood, 0.004); q.add(cone(x, y, az, (-0.74, 0.22, 0.25), (-0.90, 0.74, 0.25), 0.024, 0.020), wood, 0.008); q.add(np.maximum(np.hypot(x + 0.90, y - 0.74) - 0.024, az - 0.28), '#c9333f', 0.004)
        ch = box(x, y, z, (-0.42, 0.405, 0), (0.225, 0.155, 0.235), 0.02); lid = smax(np.hypot((y - 0.515) * 1.25, z) - 0.245, np.maximum(np.abs(x + 0.42) - 0.232, 0.515 - y), 0.012); q.add(np.minimum(ch, lid), ramp(0.35 + 0.6 * g, (0, '#1f4f5e'), (1, '#3f8f98')), 0.006)
        q.add(np.maximum(np.minimum(ch, lid) - 0.012, np.abs(np.abs(x + 0.42) - 0.150) - 0.022), '#d9a04a', 0.003); q.add(box(x, y, z, (-0.42, 0.520, 0.240), (0.032, 0.042, 0.022), 0.008), '#ffd98a', 0.004)
        r = np.hypot(x - 0.02, y - 0.375); roll = np.maximum(r - 0.150, np.abs(z) - 0.285); spiral = np.sin(r * 105 - np.arctan2(y - 0.375, x - 0.02)); q.add(smax(r - 0.150, np.abs(z) - 0.285, 0.03) + 0.006 * (spiral < -0.3) * (np.abs(z) > 0.262), np.where(((np.abs(z) > 0.262) & (spiral < -0.1))[:, None], hexc('#8a3a24'), np.where((np.abs(np.abs(z) - 0.15) < 0.035)[:, None], hexc('#f6e3bb'), hexc('#d9773a'))), 0.008)
        q.add(ellip(x, y, z, (0.32, 0.375, -0.07), (0.165, 0.170, 0.190)) + 0.012 * noise(x, y, z, 7, 5), '#d8c49a', 0.02); q.add(ellip(x, y, z, (0.31, 0.545, -0.06), (0.060, 0.050, 0.060)), '#cdb588', 0.02); q.add(torus(x, y, z, (0.315, 0.520, -0.062), 0.050, 0.014), '#8a5a34', 0.004); q.add(ellip(x, y, z, (0.38, 0.315, 0.165), (0.135, 0.105, 0.110)) + 0.010 * noise(x, y, z, 8, 9), '#8fa66a', 0.02)
        # snowshoes lean on the chest
        u, v, n = x + 0.655 - 0.16 * (y - 0.55), y - 0.50, az - 0.13; e = np.abs(np.hypot(n / 0.42, v) - 0.215) - 0.015; q.add(np.maximum(e * 0.6, np.abs(u) - 0.014), '#d79a55', 0.004); net = np.minimum(np.abs(((n + v) / 0.062) % 1 - 0.5), np.abs(((n - v) / 0.062) % 1 - 0.5)) * 0.062 - 0.006; q.add(np.maximum(np.maximum(net, np.hypot(n / 0.42, v) - 0.21), np.abs(u) - 0.008), '#f0dcae', 0.002)
        return q
    return snowy(figure(build, 0.08, 0.6, rods), 0.036, 5, 0.72, 0.97, lambda x, y, z: sstep(0.20, 0.30, y) * sstep(-0.1, 0.3, noise(x, y, z, 3.2, 12) + 0.1), 0.45)


@asset('seal', (-0.50, -0.08, -0.36), (0.50, 0.62, 0.50), 760, h=0.0078, px=256, squash=0.95, blur=0.9)
def _():
    """A young seal that has put its head and flippers out of the fishing hole."""
    def build(q):
        x, y, z = q.x, q.y, q.z; ax = np.abs(x); spot, _ = cells(x, y, z, 0.115, 4); fur = ramp(0.45 + 0.8 * (y - 0.2) - 0.55 * (spot < 0.42) * (z < 0.12), (0, '#5a6880'), (0.5, '#93a3b8'), (1, '#c9d5e2'))
        q.add(cone(x, y, z, (0, -0.12, -0.06), (0, 0.22, 0.0), 0.215, 0.180), fur); q.add(ellip(x, y, z, (0, 0.375, 0.045), (0.185, 0.165, 0.180)), fur, 0.05); q.add(ellip(ax, y, z, (0.052, 0.335, 0.190), (0.070, 0.056, 0.062)), '#e6edf5', 0.02)
        q.add(ellip(x, y, z, (0, 0.378, 0.232), (0.034, 0.024, 0.022)), '#1b2130', 0.004); q.add(ball(ax, y, z, (0.092, 0.428, 0.158), 0.046), '#10131c', 0.004); q.add(ball(x, y, z, (-0.106, 0.462, 0.186), 0.0135), '#ffffff', 0.002); q.add(ball(x, y, z, (0.078, 0.462, 0.190), 0.0135), '#ffffff', 0.002)
        q.add(cone(ax, y, z, (0.150, 0.070, 0.050), (0.285, 0.035, 0.150), 0.060, 0.040), fur, 0.03); q.add(ellip(ax, y, z, (0.300, 0.030, 0.180), (0.120, 0.034, 0.090)), fur, 0.03); q.cut(np.maximum(np.abs(y - 0.302 - 1.8 * (ax - 0.035) ** 2) - 0.004, 0.19 - z), '#3b4558', 0.004)
        for a, b in ((0.035, 0.335), (0.062, 0.350), (0.075, 0.325)): q.add(cone(ax, y, z, (a, b, 0.240), (a + 0.125, b + 0.012 - 0.03 * (b < 0.33), 0.265), 0.0065, 0.004), '#ffffff', 0.002)
        return q
    return figure(build, 0.05, 0.35)


# ---------------------------------------------------------------- pack: atlases + geometry module
def pack():
    """Like the forest's, under its own names: s (2048, normals at half size) for the scenery, d (1024) for what the per-frame layer draws too."""
    from clay import squeeze
    fk.pack('snow', squeeze, 82)


if __name__ == '__main__':
    cmd, args = (sys.argv[1] if len(sys.argv) > 1 else 'names'), sys.argv[2:]
    if cmd == 'names': print(' '.join(ASSETS))
    elif cmd == 'preview': fk.preview(args[0], args[1:], ground=(0.62, 0.72, 0.86), turn=float(os.environ.get('TURN', 0)), far=float(os.environ.get('FAR', 1)), elev=float(os.environ.get('ELEV', 54)))
    elif cmd == 'bake':
        for n in args: fk.bake(n)
    elif cmd == 'pack': pack()
