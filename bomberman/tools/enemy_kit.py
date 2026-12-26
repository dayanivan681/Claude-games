"""Bomblast · enemy kit: the eight enemies and the four bosses.

Each creature is a set of clay-like pieces (signed-distance fields in numpy, with the helpers of forest_kit.py) hung
on a few bones: body, eyeballs, eyelids, jaw, wings, tails... The pieces are meshed at high resolution; Blender (bpy,
headless: `pip install bpy scikit-image scipy pillow xatlas`) decimates and bakes them: colour with ambient
occlusion, tangent normals, and a finish map (glow, roughness, metal). No external assets.

  python3 enemy_kit.py preview out.png name [name...]    quick Cycles render of the high-poly sculpts
  python3 enemy_kit.py bake name [name...]               low-poly + textures into $ENEMY_CACHE (one process each)
  python3 enemy_kit.py pack                              atlas + geometry + bones into ../models/ (what the game loads)
  python3 enemy_kit.py names

Model space: x right, y up, z toward the camera; feet at y = 0 (floaters are lifted by the game); a creature is about
0.8 wide and faces +z. Its left side is +x: pieces and bones named ...L are mirrored into ...R.
"""
import base64, json, math, os, sys
import numpy as np
from scipy.ndimage import map_coordinates, gaussian_filter
from forest_kit import (F, noise, fbm, cells, sstep, smin, smax, box, ball, ellip, cone, torus, poly2, hexc, ramp, mix, occlude,
                        to_bl, from_bl, bl_object, bleed, shells)

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.environ.get('ENEMY_CACHE', os.path.join(HERE, '.cache'))
OUT = os.path.join(HERE, '..', 'models')
RAD = math.pi / 180


# ---------------------------------------------------------------- clay: shapes melted together, each with its colour and finish
class Clay:
    def __init__(s, p):
        s.p, s.x, s.y, s.z, s.d, s.c = p, p['x'], p['y'], p['z'], None, None
        s.shade = 'ao' in p

    def _mat(s, col, rough, metal, glow):
        c = np.empty((len(s.x), 6), F)
        c[:, :3] = hexc(col) if isinstance(col, str) else col
        c[:, 3], c[:, 4], c[:, 5] = glow, rough, metal
        return c

    def add(s, d, col='#808080', k=0.02, soft=None, rough=0.45, metal=0.0, glow=0.0):
        """Melt a shape on (k: how far it blends; soft: how far its colour does)."""
        if s.d is None:
            s.d = d
            if s.shade: s.c = s._mat(col, rough, metal, glow)
            return s
        if s.shade:
            w = np.clip(0.5 + 0.5 * (s.d - d) / (soft or max(k * 0.5, 0.004)), 0, 1)[:, None]
            s.c = s.c * (1 - w) + s._mat(col, rough, metal, glow) * w
        s.d = smin(s.d, d, k) if k else np.minimum(s.d, d)
        return s

    def cut(s, d, col=None, k=0.008, rough=0.6, metal=0.0, glow=0.0):
        """Carve a shape out; the walls of the hole take `col`."""
        if s.shade and col is not None:
            w = np.clip(0.5 + 0.5 * (-d - s.d) / max(k, 0.004), 0, 1)[:, None]
            s.c = s.c * (1 - w) + s._mat(col, rough, metal, glow) * w
        s.d = smax(s.d, -d, k)
        return s

    def tint(s, w, col, rough=None, metal=None, glow=None):
        """Paint `col` where w (0..1) says, keeping the finish unless given."""
        if s.shade:
            w = np.clip(w, 0, 1).astype(F)
            s.c[:, :3] = mix(s.c[:, :3], col, w)
            for i, v in ((3, glow), (4, rough), (5, metal)):
                if v is not None: s.c[:, i] = s.c[:, i] * (1 - w) + v * w
        return s

    def push(s, a):
        s.d = s.d - a
        return s


def path(x, y, z, pts, k=0.02):
    """A bendy limb: capsules through (x, y, z, radius) points."""
    d = None
    for a, b in zip(pts, pts[1:]):
        c = cone(x, y, z, a[:3], b[:3], a[3], b[3])
        d = c if d is None else smin(d, c, k)
    return d


def curve(pts, n):
    """Catmull-Rom through points, resampled to n + 1."""
    P = np.array([pts[0], *pts, pts[-1]], np.float64); out = []
    m = len(pts) - 1
    for i in range(n + 1):
        t = i / n * m; j = min(int(t), m - 1); u = t - j; a, b, c, d = P[j:j + 4]
        out.append(tuple(0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u ** 3)))
    return out


def along(x, y, z, pts):
    """Position along a polyline, 0..1, of the nearest point on it."""
    best, at = np.full(np.shape(x), 9e9), np.zeros(np.shape(x)); n = len(pts) - 1
    for i in range(n):
        a, b = pts[i], pts[i + 1]; ab = [b[j] - a[j] for j in range(3)]; L = sum(v * v for v in ab) or 1e-9
        t = np.clip(((x - a[0]) * ab[0] + (y - a[1]) * ab[1] + (z - a[2]) * ab[2]) / L, 0, 1)
        d = (x - a[0] - ab[0] * t) ** 2 + (y - a[1] - ab[1] * t) ** 2 + (z - a[2] - ab[2] * t) ** 2
        m = d < best; best = np.where(m, d, best); at = np.where(m, (i + t) / n, at)
    return at.astype(F)


def rnd(i, j, k=0):
    v = np.sin(i * 12.9898 + j * 78.233 + k * 37.719) * 43758.5453
    return (v - np.floor(v)).astype(F)


def locks(u, v, n=0, seed=0, long=2.0, bend=0.5):
    """Layered pointed locks of fur: u across and v down, in locks (n: how many go around). Height, 0 (gap) .. 1 (tip)."""
    out = np.zeros(np.shape(u), F); row = np.floor(v)
    for dj in range(int(math.ceil(long)) + 1):
        j = row - dj; off = rnd(j, 3, seed); c = np.floor(u + off)
        for di in (-1, 0, 1):
            i = c + di; k = np.mod(i, n) if n else i; r1, r2, r3 = rnd(k, j, seed), rnd(k, j, seed + 1), rnd(k, j, seed + 2)
            t = (v - j - (r2 - 0.5) * 0.7) / (long * (0.8 + 0.4 * r3)); tc = np.clip(t, 0, 1)
            a = (u + off - i - 0.5 - (r1 - 0.5) * 0.5 - bend * (r3 - 0.5) * tc * tc) / (0.80 * np.sqrt(1 - tc) + 1e-4)
            hgt = (0.30 + 0.70 * tc) * np.sqrt(np.clip(1 - a * a, 0, 1)) * np.clip(tc * 4, 0, 1)
            out = np.maximum(out, np.where((t > 0) & (t < 1) & (np.abs(a) < 1), hgt, 0))
    return out


def membrane(q, pts, sags, root, wrist, tips, zc, skin, edge, bone, claw=None, thick=0.008, arm=0.034, finger=0.019):
    """A bat wing close to the surface z = zc: a scalloped membrane, an arm and its fingers."""
    x, y, z = q.x, q.y, q.z; inside = np.full(np.shape(x), -9.0, F)
    for a, b, sag in zip(pts, pts[1:] + pts[:1], sags):
        ex, ey = b[0] - a[0], b[1] - a[1]; L = math.hypot(ex, ey); t = ((x - a[0]) * ex + (y - a[1]) * ey) / (L * L); n = ((x - a[0]) * -ey + (y - a[1]) * ex) / L
        inside = np.maximum(inside, n + sag * np.clip(1 - (2 * t - 1) ** 2, 0, 1))
    q.add(smax(inside, np.abs(z - zc) - thick, 0.006), skin, rough=0.55)
    q.tint(sstep(0.10, 0.45, np.hypot(x - root[0], y - root[1])) * 0.75, edge)
    d = cone(x, y, z - zc, (*root[:2], 0), (*wrist[:2], 0), arm, arm * 0.72)
    for t in tips: d = np.minimum(d, cone(x, y, z - zc, (*wrist[:2], 0), (*t[:2], 0), finger, 0.008))
    q.add(d, bone, 0.012, 0.006, rough=0.6)
    if claw: q.add(cone(x, y, z - zc, (*wrist[:2], 0.005), (wrist[0] + 0.015, wrist[1] + 0.085, 0.03), finger * 1.05, 0.004), claw, 0.006, rough=0.3)
    return q


def dirv(a, b):
    """Unit vector at yaw a (0 = front, + = its left), pitch b, in degrees."""
    a, b = a * RAD, b * RAD
    return np.array([math.sin(a) * math.cos(b), math.sin(b), math.cos(a) * math.cos(b)])


def surface(fn, c, a, b, far=0.7):
    """Where the ray from c at yaw a, pitch b leaves a piece."""
    t = np.linspace(0.02, far, 600, dtype=F); v = dirv(a, b)
    d = fn(dict(x=c[0] + v[0] * t, y=c[1] + v[1] * t, z=c[2] + v[2] * t)).d
    i = int(np.argmax(d > 0)); u = t[i - 1] + (t[i] - t[i - 1]) * (-d[i - 1]) / (d[i] - d[i - 1] + 1e-9)
    return np.array(c) + v * u


def polar(x, y, z, c):
    """Yaw and pitch (degrees) of points around c, and their distance."""
    r = np.sqrt((x - c[0]) ** 2 + (y - c[1]) ** 2 + (z - c[2]) ** 2) + 1e-6
    return np.arctan2(x - c[0], z - c[2]) / RAD, np.arcsin(np.clip((y - c[1]) / r, -1, 1)) / RAD, r


# ---- faces -------------------------------------------------------------------------------------------------
class Mouth:
    """A mouth on a rounded face around c: yaw/pitch degrees; `half` its half width, `gape` its opening, `smile` how far the
    corners rise (negative: a frown)."""
    def __init__(s, c, pitch, half, gape, smile, depth=0.055, inside='#4a0a14', tongue='#e0485a', glow=0.0):
        s.c, s.b0, s.half, s.gape, s.smile, s.depth, s.inside, s.tongue, s.glow = c, pitch, half, gape, smile, depth, inside, tongue, glow

    def top(s, a): return s.b0 + s.smile * (a / s.half) ** 2
    def low(s, a): return s.top(a) - s.gape * np.maximum(0, 1 - (np.abs(a) / s.half) ** 2.4) ** 0.62

    def carve(s, q):
        """Cut the mouth into clay q."""
        a, b, r = polar(q.x, q.y, q.z, s.c); k = RAD * r
        f = np.maximum(np.maximum(b - s.top(a), s.low(a) - b), (np.abs(a) - s.half)) * k
        f = np.where(np.abs(a) > 100, 0.3, f)
        q.cut(np.maximum(f, -q.d - s.depth), s.inside, 0.007, rough=0.35, glow=s.glow)
        if q.shade and s.tongue:
            t = sstep(0.02, 0.0, np.abs(b - (s.low(a) + s.gape * 0.16)) * k - 0.018) * (np.abs(a) < s.half * 0.5) * (f < -0.004)
            q.tint(t * 0.9, s.tongue)
        return q

    def jaw(s, side, bottom):
        """How much of a point moves with the jaw: below the lower lip, out to `side` degrees and down to `bottom`."""
        def w(x, y, z):
            a, b, _ = polar(x, y, z, s.c); lip = s.low(np.clip(a, -s.half, s.half))
            return sstep(2, -8, b - lip) * sstep(side, side * 0.55, np.abs(a)) * sstep(bottom, bottom + 18, b)
        return w

    def teeth(s, fn, upper, lower=(), out=0.004, col='#fff4da', rough=0.25, metal=0.0):
        """Pointed teeth: (yaw, length, radius) along the upper lip, and along the lower one."""
        T = []
        for row, sg in ((upper, -1), (lower, 1)):
            for a, ln, r in row:
                b = float(s.top(a) if sg < 0 else s.low(a))
                p0 = surface(fn, s.c, a, b); v = dirv(a, b); dn = dirv(a, b + 90) * sg
                p0 = p0 - v * (r * 0.75 - out)
                T.append((p0 - dn * r * 0.55, p0 + dn * ln + v * ln * 0.10, r, sg))

        def f(p):
            q = Clay(p)
            for a, b, r, _ in T: q.add(cone(q.x, q.y, q.z, a, b, r, 0.0035), col, 0, rough=rough, metal=metal)
            return q
        pts = np.array([t[0] for t in T] + [t[1] for t in T])
        return f, pts.min(0) - 0.05, pts.max(0) + 0.05


def lid(c, r, col, open_=0.35, slant=22, side=1, th=0.02, rough=0.45, low=None, rim=0.008, back=0.35, **kw):
    """Eyelids over an eyeball: a shell above a slanted line (open_: its height at the middle, in radii), and below `low`."""
    ts = math.tan(slant * RAD)

    def f(p):
        q = Clay(p); x, y, z = (q.x - c[0]) * side, q.y - c[1], q.z - c[2]
        sh = np.maximum(ball(q.x, q.y, q.z, c, r + th), -ball(q.x, q.y, q.z, c, r + 0.003))
        e = (open_ * r + x * ts - y) * math.cos(slant * RAD)
        if low is not None: e = np.minimum(e, y + low * r + 0.10 * x)
        d = smax(smax(sh, e, 0.010), -z - r * back, 0.01)
        q.add(d - rim * np.exp(-(e / 0.018) ** 2) * (np.abs(sh) < 0.05), col, rough=rough, **kw)
        return q
    return f, np.array(c) - r - th - 0.03, np.array(c) + r + th + 0.03


def eye_paint(u, v, sclera='#fff6e4', iris='#16122a', size=0.42, ring=None, pupil=None, psize=0.5, slit=False, glow=0.0, veins=0, shade=0.42, spark=1.0, hl=0.26, fibres=0.0, **_):
    """An eyeball seen from the front: u, v in -1..1 (its rim at radius 1). Returns colour + finish."""
    r = np.hypot(u, v); th = np.arctan2(v, u)
    c = np.empty((*u.shape, 6), F); c[..., :3] = hexc(sclera); c[..., 3], c[..., 4], c[..., 5] = 0, 0.10, 0
    if veins:
        w = noise(np.cos(th) * 2.2 + r * 0.5, np.sin(th) * 2.2 - r * 0.3, r * 0.7, 2.6, 5) + 0.35 * noise(u * 1.0, v * 1.0, 0 * u, 6, 9)
        c[..., :3] = mix(c[..., :3], '#c81e2e', (1 - sstep(0, 0.10, np.abs(w))) * sstep(size + 0.06, 0.95, r) * veins)
    c[..., :3] *= (1 - 0.42 * sstep(0.45, 1.05, r))[..., None]
    aa = 0.03; m = 1 - sstep(size - aa, size + aa, r); base = hexc(iris) * np.ones_like(c[..., :3])
    if fibres:
        base = base * (1 + fibres * 0.55 * noise(np.cos(th) * 5, np.sin(th) * 5, 0 * r, 2.4, 3)[..., None])
        base = mix(base, '#fff6a0', 0.75 * sstep(size * 0.95, size * 0.35, r) * fibres)
    c[..., :3] = mix(c[..., :3], base, m); c[..., 3] = glow * m
    if ring: rg = sstep(size - 0.10, size - 0.04, r) * (1 - sstep(size, size + 0.05, r)); c[..., :3] = mix(c[..., :3], ring, rg); c[..., 3] *= 1 - rg
    if pupil:
        ps = size * psize; q = np.hypot(u / (0.36 if slit else 1), v / (1.55 if slit else 1)); pm = 1 - sstep(ps - aa, ps + aa, q)
        c[..., :3] = mix(c[..., :3], pupil, pm); c[..., 3] *= 1 - pm
    c[..., :3] *= (1 - shade * sstep(0.05, 0.95, v))[..., None]                       # the lid's shade
    hl = (1 - sstep(0.10, 0.17, np.hypot(u + 0.24, v - hl))) + 0.6 * (1 - sstep(0.04, 0.09, np.hypot(u - 0.18, v + 0.16)))
    c[..., :3] = mix(c[..., :3], '#ffffff', np.clip(hl * spark, 0, 1))
    return np.clip(c, 0, 1)


CAP = 112 * RAD        # how far around an eyeball its texture reaches


# ---------------------------------------------------------------- creatures
CREATURES = {}


def creature(name, sheet='e', **kw):
    def reg(fn):
        CREATURES[name] = dict(make=fn, sheet=sheet, **kw)
        return fn
    return reg


class Body:
    """Collects a creature's bones and pieces."""
    def __init__(s, ao=(0.46, 0.34, 0.50), light=0.16, edge=0.30, cav=0.30, floor=True):
        s.bones, s.parts, s.eyes, s.look = {}, [], [], dict(ao=ao, light=light, edge=edge, cav=cav, floor=floor)

    def bone(s, name, at, parent=None):
        s.bones[name] = (parent, tuple(float(v) for v in at)); return s

    def part(s, name, fn, lo, hi, skin, tris, mirror=False, h=0.006, uv=1.0, blur=0.9, ao=True, up=None):
        s.parts.append(dict(name=name, fn=fn, lo=lo, hi=hi, skin=skin, tris=tris, mirror=mirror, h=h, uv=uv, blur=blur, ao=ao)); return s

    def eye(s, bone, c, r, mirror=True, cell=1, seg=(12, 7), **paint):
        s.eyes.append(dict(bone=bone, c=np.array(c, float), r=r, mirror=mirror, cell=cell, seg=seg, paint=paint)); return s


def soft(base, *over):
    """Skin: mostly `base`; each (bone, weight function) takes its share where the function says."""
    def f(x, y, z):
        rest = np.ones(len(x)); out = []
        for b, w in over:
            v = np.clip(w(x, y, z), 0, 1) * rest; out.append((b, v)); rest = rest - v
        return [(base, rest), *out]
    return f


def chain(names, pts, sharp=0.6):
    """Skin: a tail or tentacle: bones at pts[0..], blended around each joint."""
    n = len(names)

    def f(x, y, z):
        s = along(x, y, z, pts) * (len(pts) - 1) / ((len(pts) - 1) / n) - 0.5
        i = np.clip(np.floor(s), -1, n - 1); w = np.clip((s - i - 0.5) / sharp + 0.5, 0, 1); w = w * w * (3 - 2 * w)
        i0, i1 = np.clip(i, 0, n - 1).astype(int), np.clip(i + 1, 0, n - 1).astype(int)
        out = []
        for j, b in enumerate(names): out.append((b, np.where(i0 == j, 1 - w, 0) + np.where(i1 == j, w, 0)))
        return out
    return f


# ---- Globo: an over-inflated striped balloon, furious about it ------------------------------------------------
@creature('globo')
def _():
    B = Body(ao=(0.62, 0.30, 0.26), floor=False)
    C = (0, 0.50, 0)
    hot, pale, deep = '#ff6d12', '#ffd9a0', '#c63c06'

    def base(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z
        d = ellip(x, y, z, C, (0.345, 0.345, 0.33))
        d = smin(d, cone(x, y, z, (0, 0.30, 0), (0, 0.165, 0), 0.19, 0.045), 0.10)
        th = np.arctan2(x, z) + math.pi / 8; s = np.sin(4 * th); rho = np.hypot(x, z)
        d = d - 0.013 * np.sqrt(np.abs(s)) * sstep(0.02, 0.16, rho) + 0.004
        q.add(d, hot, rough=0.22)
        if q.shade:
            q.tint(sstep(-0.12, 0.12, s), pale)
            q.tint((1 - sstep(0.0, 0.10, np.abs(s))) * 0.55 * sstep(0.03, 0.10, rho), deep)
            q.tint(sstep(0.34, 0.20, y) * 0.65, deep)
        q.add(torus(x, y, z, (0, 0.845, 0), 0.043, 0.020), deep, 0.012, rough=0.3)
        q.add(ellip(x, y, z, (0, 0.853, 0), (0.030, 0.016, 0.030)), '#ffe9b0', 0.004, rough=0.3)
        return q
    m = Mouth(C, -11, 45, 25, 15)
    ec = (0.130, 0.585, 0.232); er = 0.112

    def body(p):
        q = base(p)
        q.cut(ball(np.abs(q.x), q.y, q.z, ec, er + 0.006), '#7a2404', 0.012)
        # a darned patch by its left eye, with cross stitches
        a, b, r = polar(q.x, q.y, q.z, C); u, v = (a - 74) * RAD * r, (b - 24) * RAD * r; cu, sv = 0.94 * u + 0.34 * v, -0.34 * u + 0.94 * v
        near = np.abs(a - 74) < 60; pt = np.maximum(np.abs(cu) - 0.082, np.abs(sv) - 0.068); q.push(0.009 * sstep(0.004, -0.004, pt) * near)
        q.tint(sstep(0.003, -0.003, pt) * near, '#7d46d8', rough=0.7)
        st = (np.abs(np.mod(np.where(np.abs(np.abs(cu) - 0.082) < np.abs(np.abs(sv) - 0.068), sv, cu) + 1, 0.040) - 0.020) < 0.0075) & (np.abs(pt) < 0.020) & near
        q.push(0.007 * st); q.tint(st.astype(F), '#fff0cf', rough=0.7)
        return m.carve(q)
    B.bone('body', (0, 0.45, 0)).bone('jaw', (0, 0.50, 0.04), 'body')
    B.part('body', body, (-0.40, 0.08, -0.38), (0.40, 0.90, 0.40), soft('body', ('jaw', m.jaw(74, -62))), 1050, uv=1.15)

    def knot(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z
        q.add(torus(x, y, z, (0, 0.135, 0), 0.034, 0.026), deep, rough=0.3)
        fl = np.maximum(np.abs(np.hypot(x, z) - (0.028 + (0.125 - y) * 0.75)) - 0.012, np.abs(y - 0.085) - 0.045)
        q.add(fl - 0.004, hot, 0.012, rough=0.3)
        return q
    B.part('knot', knot, (-0.12, 0.01, -0.12), (0.12, 0.19, 0.12), 'body', 110)
    f, lo, hi = m.teeth(base, [(-38, 0.045, 0.022), (-25, 0.074, 0.026), (-11, 0.054, 0.023), (3, 0.060, 0.023), (16, 0.052, 0.023), (29, 0.076, 0.026), (40, 0.040, 0.020)])
    B.part('teethU', f, lo, hi, 'body', 130, h=0.005)
    f, lo, hi = m.teeth(base, [], [(-23, 0.038, 0.022), (-7, 0.050, 0.023), (8, 0.046, 0.022), (24, 0.038, 0.022)])
    B.part('teethD', f, lo, hi, 'jaw', 80, h=0.005)
    f, lo, hi = lid(ec, er, '#ff8a2e', 0.44, 25, rough=0.25)
    B.bone('eyeL', ec, 'body').bone('lidL', ec, 'body')
    B.part('lidL', f, lo, hi, 'lidL', 150, mirror=True)
    B.eye('eyeL', ec, er, iris='#1a1230', size=0.44, ring='#ff9a2a')
    rope = curve([(0, 0.05, 0), (0.035, -0.04, 0.01), (-0.03, -0.14, 0.0), (0.01, -0.235, 0.01)], 9)

    def string(p):
        q = Clay(p); d = path(q.x, q.y, q.z, [(*r, 0.0165) for r in rope], 0.006); s = along(q.x, q.y, q.z, rope)
        q.add(d - 0.003 * np.sin(s * 95 + np.arctan2(q.z, q.x)), '#efe0bd', rough=0.8)
        q.add(ball(q.x, q.y, q.z, (0.01, -0.262, 0.01), 0.050), '#7d46d8', 0.004, rough=0.35)
        q.tint(1 - sstep(0.008, 0.012, np.abs(q.y + 0.262)), '#ffd23f')
        return q
    B.bone('s1', rope[0], 'body').bone('s2', rope[3], 's1').bone('s3', rope[6], 's2')
    B.part('string', string, (-0.09, -0.33, -0.08), (0.10, 0.09, 0.10), chain(['s1', 's2', 's3'], rope), 190, h=0.005, uv=0.7)
    return B


# ---- Gota: a sulky slime with a curled tip and bubbles inside ---------------------------------------------------
@creature('gota')
def _():
    B = Body(ao=(0.28, 0.40, 0.72), light=0.10)
    C = (0, 0.33, 0)
    tip = curve([(0, 0.48, -0.02), (-0.02, 0.64, -0.055), (0.03, 0.775, -0.07), (0.115, 0.81, -0.055), (0.125, 0.755, -0.045)], 10)
    lobes = [(58, 0.30, 0.115), (102, 0.31, 0.10), (150, 0.29, 0.12), (196, 0.28, 0.11), (246, 0.31, 0.105), (298, 0.30, 0.12)]
    drips = [(72, 0.42, 0.20, 0.034), (100, 0.48, 0.30, 0.028), (-76, 0.46, 0.17, 0.036), (150, 0.44, 0.2, 0.036), (-140, 0.5, 0.26, 0.030)]

    def base(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z
        d = ellip(x, y, z, (0, 0.19, 0), (0.325, 0.23, 0.315))
        d = smin(d, ellip(x, y, z, (0, 0.38, 0), (0.285, 0.235, 0.265)), 0.09)
        d = smin(d, path(x, y, z, [(*t, r) for t, r in zip(tip, (0.165, 0.150, 0.128, 0.104, 0.082, 0.064, 0.05, 0.039, 0.030, 0.022, 0.012))], 0.03), 0.07)
        for a, r, s in lobes:
            d = smin(d, ellip(x, y, z, (math.sin(a * RAD) * r, 0.028, math.cos(a * RAD) * r * 0.95), (s, 0.058, s)), 0.05)
        t = np.clip(0.05 + y * 1.12 + 0.10 * noise(x, y, z, 3, 4), 0, 1) if q.shade else 0
        q.add(d, ramp(t, (0, '#0b3fc0'), (0.35, '#1673ee'), (0.7, '#34a8ff'), (1, '#8fe6ff')) if q.shade else '#000000', rough=0.12)
        for a, y0, y1, r in drips:                                                        # runs of slime down its sides
            v = dirv(a, 0); f = lambda yy: 0.275 + 0.05 * max(0, (0.34 - yy) / 0.34)
            q.add(cone(x, y, z, (v[0] * (f(y0) - 0.035), y0, v[2] * (f(y0) - 0.035)), (v[0] * f(y1), y1, v[2] * f(y1)), r * 0.4, r), '#5cc4ff', 0.03, 0.02, rough=0.10)
        return q
    ec = (0.126, 0.462, 0.178); er = 0.112
    m = Mouth(C, -14, 40, 24, -13, inside='#06206a', tongue='#ff6f9c')
    bub = [(44, 44, 0.030), (-58, 8, 0.038), (-30, 46, 0.024), (62, -2, 0.026), (110, 20, 0.040), (-100, 30, 0.036), (170, 25, 0.045), (-150, 0, 0.03), (6, 56, 0.030), (80, 34, 0.018), (-78, -14, 0.022), (28, 62, 0.018)]

    def body(p):
        q = base(p)
        q.cut(ball(np.abs(q.x), q.y, q.z, ec, er + 0.004), '#0a2f96', 0.012)
        if q.shade:                                                                      # bubbles caught inside: a dark ring, a bright belly and a glint
            a, b, r = polar(q.x, q.y, q.z, C)
            for ba, bb, br in bub:
                da = (a - ba + 180) % 360 - 180; e = np.hypot(da * np.cos(b * RAD), b - bb) * RAD * r; g = np.hypot(da * np.cos(b * RAD) + 3, b - bb - 3) * RAD * r
                q.tint((1 - sstep(br * 0.80, br, e)) * 0.55, '#9beaff'); q.tint((1 - sstep(br * 0.16, br * 0.24, np.abs(e - br * 0.9))) * 0.45, '#0f55cf'); q.tint(1 - sstep(br * 0.2, br * 0.34, g), '#ffffff')
        return m.carve(q)
    B.bone('body', (0, 0.0, 0)).bone('mid', (0, 0.22, 0), 'body').bone('jaw', (0, 0.33, 0.02), 'mid').bone('t1', tip[2], 'mid').bone('t2', tip[5], 't1')
    jaw = m.jaw(68, -70)
    B.part('body', body, (-0.46, -0.03, -0.44), (0.46, 0.87, 0.44), soft('body', ('t2', lambda x, y, z: sstep(0.68, 0.78, y)), ('t1', lambda x, y, z: sstep(0.54, 0.68, y)), ('jaw', lambda x, y, z: jaw(x, y, z) * sstep(0.05, 0.13, y)), ('mid', lambda x, y, z: sstep(0.06, 0.30, y))), 1500, uv=1.1)
    f, lo, hi = m.teeth(base, [(-15, 0.028, 0.019), (0, 0.034, 0.020), (15, 0.028, 0.019)], [(-26, 0.076, 0.028), (-9, 0.030, 0.019), (9, 0.030, 0.019), (26, 0.076, 0.028)])
    B.part('teeth', f, lo, hi, soft('mid', ('jaw', lambda x, y, z: (polar(x, y, z, C)[1] < m.b0 - 7 - 11 * (np.abs(polar(x, y, z, C)[0]) > 20)).astype(F) + (np.abs(polar(x, y, z, C)[0]) > 20))), 130, h=0.005)
    f, lo, hi = lid(ec, er, '#1f86f4', 0.40, 13, rough=0.12, th=0.024)
    B.bone('eyeL', ec, 'mid').bone('lidL', ec, 'mid')
    B.part('lidL', f, lo, hi, 'lidL', 150, mirror=True)
    B.eye('eyeL', ec, er, iris='#0a1240', size=0.44)
    return B


# ---- Murci: a fluffy bat with huge ears ----------------------------------------------------------------------
@creature('murci')
def _():
    B = Body(ao=(0.36, 0.24, 0.52), floor=False)
    C = (0, 0.42, 0)
    fur, light, dark, skin = '#8038dc', '#cfa8ff', '#451590', '#ff8fb8'

    def base(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z
        d = ellip(x, y, z, C, (0.250, 0.240, 0.228))
        d = smin(d, ellip(x, y, z, (0, 0.27, -0.01), (0.15, 0.13, 0.13)), 0.06)
        a, b, _r = polar(x, y, z, C); near = np.abs(d) < 0.07; t = np.zeros(np.shape(x), F)
        t[near] = locks((a[near] + 180) / 360 * 15, (96 - b[near]) / 21, 15, 4, 1.9)
        face = np.exp(-(((np.abs(x) - 0.10) / 0.105) ** 2 + ((y - 0.46) / 0.095) ** 2)) * (z > 0)
        q.add(d - 0.040 * t * (1 - face), fur, rough=0.75)
        q.tint(sstep(0.35, 0.0, t) * 0.75, dark); q.tint(sstep(0.62, 1.0, t) * 0.45, '#b46cff')
        # the pale ruff on its chest
        for i, (a, b, ln) in enumerate([(-40, -22, 0.10), (-21, -32, 0.13), (0, -36, 0.145), (21, -32, 0.13), (40, -22, 0.10), (-30, -14, 0.08), (30, -14, 0.08), (-10, -24, 0.11), (11, -24, 0.11)]):
            v = dirv(a, b); s = np.array(C) + v * 0.20; e = s + np.array([v[0] * 0.3, -0.62, 0.62]) * ln
            q.add(cone(x, y, z, s, e, 0.047, 0.008), light, 0.014, 0.012, rough=0.8)
        return q
    ec = (0.112, 0.485, 0.152); er = 0.106
    m = Mouth(C, -11, 27, 19, 6, inside='#3a0520')

    def body(p):
        q = base(p); x, y, z = q.x, q.y, q.z
        q.cut(ball(np.abs(x), y, z, ec, er + 0.004), '#2b0a5c', 0.012)
        q.add(ellip(np.abs(x), y, z, (0.019, 0.395, 0.240), (0.028, 0.022, 0.023)), skin, 0.012, 0.01, rough=0.3)      # snub nose
        q.cut(ball(np.abs(x), y, z, (0.018, 0.397, 0.264), 0.009), '#5a1030', 0.004)
        return m.carve(q)
    B.bone('body', (0, 0.42, 0)).bone('jaw', (0, 0.42, 0.02), 'body')
    B.part('body', body, (-0.34, 0.07, -0.32), (0.34, 0.75, 0.37), soft('body', ('jaw', m.jaw(48, -48))), 1150, uv=1.1)
    f, lo, hi = m.teeth(base, [(-16, 0.088, 0.023), (16, 0.088, 0.023), (-5, 0.028, 0.013), (5, 0.028, 0.013)], out=0.016)
    B.part('teeth', f, lo, hi, 'body', 80, h=0.005)
    e0, e1, e2 = (0.125, 0.57, -0.02), (0.205, 0.75, -0.035), (0.262, 0.93, -0.03)

    def ear(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z
        d = path(x, y, z, [(*e0, 0.082), (*e1, 0.088), (*e2, 0.010)], 0.03); d = smax(d, np.abs(z + 0.03 - 0.12 * (y - 0.6)) - 0.036, 0.02)
        q.add(d, fur, rough=0.7)
        s = smin(cone(x, y, z, (0.142, 0.60, 0.05), (0.207, 0.74, 0.042), 0.046, 0.060), cone(x, y, z, (0.207, 0.74, 0.042), (0.248, 0.88, 0.03), 0.060, 0.010), 0.02)
        q.cut(s, skin, 0.012, rough=0.5)
        q.tint(sstep(0.62, 0.82, y) * 0.35 * (z > 0), '#ffc0d6')
        return q
    B.bone('earL', e0, 'body').part('earL', ear, (0.0, 0.46, -0.13), (0.34, 0.97, 0.10), 'earL', 230, mirror=True)
    f, lo, hi = lid(ec, er, '#5a1fae', 0.42, 25, rough=0.6)
    B.bone('eyeL', ec, 'body').bone('lidL', ec, 'body')
    B.part('lidL', f, lo, hi, 'lidL', 140, mirror=True)
    B.eye('eyeL', ec, er, sclera='#ffe04a', iris='#ff8a1a', size=0.66, pupil='#1a0410', psize=0.62, slit=True, glow=0.55, shade=0.35)
    sh, wr, tips = (0.17, 0.44, -0.05), (0.385, 0.665, -0.075), [(0.635, 0.60, -0.03), (0.60, 0.385, 0.0), (0.42, 0.225, 0.0)]

    def wing(p):
        q = Clay(p); x, y = q.x, q.y
        zc = -0.05 - 0.05 * sstep(0.2, 0.42, x) + 0.09 * sstep(0.40, 0.66, x) + 0.015 * np.sin((y - 0.2) * 16) * sstep(0.62, 0.3, y)
        return membrane(q, [sh, wr, *tips, (0.17, 0.27, -0.05)], (0, 0, 0.075, 0.075, 0.06, 0), sh, wr, tips, zc, '#b04be0', '#ff7fc4', dark, '#ffe9c0')
    B.bone('wingL', sh, 'body').bone('tipL', wr, 'wingL')
    B.part('wingL', wing, (0.12, 0.17, -0.18), (0.69, 0.80, 0.14), soft('wingL', ('tipL', lambda x, y, z: sstep(0.33, 0.47, x))), 420, mirror=True, blur=0.4)

    def foot(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z
        q.add(cone(x, y, z, (0.07, 0.19, 0.01), (0.075, 0.12, 0.03), 0.034, 0.026), dark, rough=0.6)
        for t in (-0.028, 0, 0.028): q.add(cone(x, y, z, (0.075 + t * 0.7, 0.112, 0.04), (0.075 + t * 1.5, 0.075, 0.075), 0.016, 0.004), '#ffe9c0', 0.008, 0.004, rough=0.3)
        return q
    B.part('footL', foot, (0.01, 0.05, -0.05), (0.15, 0.24, 0.11), 'body', 90, mirror=True)
    return B


# ---- Chispa: a living spark, lightning bolts wheeling around its core -------------------------------------------
@creature('chispa')
def _():
    B = Body(ao=(0.80, 0.34, 0.10), light=0.05, floor=False)
    C = (0, 0.42, 0)

    def base(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z
        d = ball(x, y, z, C, 0.236) - 0.006 * noise(x, y, z, 7, 3)
        t = 0.42 + 0.30 * noise(x, y, z, 4.2, 8) + 1.3 * (y - 0.42) if q.shade else 0
        q.add(d, ramp(t, (0, '#ff7a00'), (0.4, '#ffb010'), (0.75, '#ffdc2e'), (1, '#fff29a')) if q.shade else '#000000', rough=0.25, glow=0.22)
        return q
    ec = (0.110, 0.480, 0.152); er = 0.106
    m = Mouth(C, -14, 35, 20, 8, depth=0.04, inside='#5a1a00', tongue=None)

    def body(p):
        q = base(p)
        q.cut(ball(np.abs(q.x), q.y, q.z, ec, er + 0.004), '#7a2f00', 0.010)
        return m.carve(q)

    def grit(p):
        """Clenched teeth: two rows of blocks filling the mouth."""
        q = Clay(p); a, b, r = polar(q.x, q.y, q.z, C); k = RAD * r
        f = np.maximum(np.maximum(b - m.top(a) - 1.5, m.low(a) - 1.5 - b), np.abs(a) - m.half) * k
        mid = (m.top(a) + m.low(a)) / 2; ga = np.abs(np.mod(a + 90, 11.6) - 5.8)
        gap = np.minimum(np.abs(b - mid) * k, (5.8 - ga) * k)
        d = np.maximum(np.maximum(f, r - 0.230 + 0.014 * sstep(0.010, 0.0, gap)), 0.180 - r); d = np.where(np.abs(a) > 90, 0.2, d)
        q.add(d, '#fff7e2', rough=0.2, glow=0.05); q.tint(1 - sstep(0.002, 0.008, gap), '#a04a12')
        return q
    B.bone('body', C).part('body', body, (-0.27, 0.15, -0.27), (0.27, 0.69, 0.27), 'body', 760, uv=1.1)
    B.part('teeth', grit, (-0.17, 0.25, 0.08), (0.17, 0.44, 0.26), 'body', 130, h=0.005)
    f, lo, hi = lid(ec, er, '#5b2a86', 0.40, 27, rough=0.35, th=0.022)
    B.bone('eyeL', ec, 'body').bone('lidL', ec, 'body')
    B.part('lidL', f, lo, hi, 'lidL', 140, mirror=True)
    B.eye('eyeL', ec, er, iris='#241038', size=0.44, ring='#7a3cc0')
    ZIG = [(-0.10, 0.07), (0.54, -0.34), (0.50, -0.07), (1.0, -0.21), (0.36, 0.33), (0.42, 0.05), (-0.10, 0.36)]          # (along, across)

    def bolt(q, root, out, side, ln, w, thick):
        o = np.array(out, float); o /= np.linalg.norm(o); s = np.array(side, float); s -= o * (s @ o); s /= np.linalg.norm(s); n = np.cross(o, s)
        X = [q.x - root[0], q.y - root[1], q.z - root[2]]; u, v, t = [X[0] * a[0] + X[1] * a[1] + X[2] * a[2] for a in (o, s, n)]
        d = poly2(u, v, [(a * ln, b * w) for a, b in ZIG]); d = smax(d, np.abs(t) - thick * np.clip(1.25 - u / ln, 0.35, 1), 0.016)
        q.add(d, ramp(np.clip(u / ln, 0, 1), (0, '#ff7a00'), (0.35, '#ffb80e'), (0.8, '#ffee66'), (1, '#fffde0')) if q.shade else '#000000', 0.006, rough=0.3, glow=0.75)
        q.tint((sstep(-0.016, -0.004, poly2(u, v, [(a * ln, b * w) for a, b in ZIG])) * (np.abs(t) < thick * 1.4) * (u > 0.05 * ln) * (u < ln * 1.1) * (np.abs(v) < w * 0.5) * 0.85) if q.shade else 0, '#ff7a00')

    def crown(p):
        q = Clay(p); n = 7
        for i in range(n):
            a = 360 / n * i + 4; v = np.array([math.sin(a * RAD), math.cos(a * RAD), 0.0]); big = i % 2 == 0
            bolt(q, np.array(C) + v * 0.215 + np.array([0, 0, -0.05]), v + np.array([0, 0, -0.12]), (math.cos(a * RAD), -math.sin(a * RAD), 0), 0.25 if big else 0.20, 0.25 if big else 0.20, 0.030)
        return q
    B.bone('spin', C, 'body').part('crown', crown, (-0.50, -0.08, -0.17), (0.50, 0.92, 0.05), 'spin', 620, blur=0.5)

    def tuft(p):
        q = Clay(p)
        for a, b, ln in ((180, 24, 0.21), (142, -14, 0.18), (218, -14, 0.18)):
            v = dirv(a, b); bolt(q, np.array(C) + v * 0.21, v, (0, 1, 0), ln, 0.19, 0.03)
        return q
    B.part('backBolts', tuft, (-0.42, 0.16, -0.46), (0.42, 0.72, -0.05), 'body', 260, blur=0.5)
    return B


# ---- Fantasma: a hooded wraith, nothing inside but its eyes ------------------------------------------------------
@creature('fantasma')
def _():
    B = Body(ao=(0.40, 0.38, 0.86), light=0.14, floor=False)
    cloth, fold, glow = '#e2e8ff', '#7484ee', '#7df4ff'

    def cloak(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; th = np.arctan2(x, z); rho = np.hypot(x, z)
        d = ellip(x, y, z, (0, 0.55, -0.02), (0.275, 0.262, 0.262))
        d = smin(d, path(x, y, z, [(0, 0.68, -0.09, 0.150), (0.015, 0.79, -0.20, 0.085), (0.055, 0.785, -0.315, 0.046), (0.11, 0.70, -0.385, 0.010)], 0.04), 0.07)      # the hood's drooping tip
        t = np.clip((0.44 - y) / 0.42, 0, 1); w = np.sin(th * 7 + 0.8 * np.sin(th * 2 + 1))
        k = th * 11 / (2 * math.pi) + 5.5; i = np.floor(k); tri = np.abs((k - i) * 2 - 1); hem = 0.015 + (0.07 + 0.07 * rnd(np.mod(i, 11), 2)) * tri ** 0.8
        bell = (rho - 0.19 - 0.185 * t ** 1.4 - 0.026 * w * (0.25 + t)) * 0.82
        bell = smax(smax(bell, hem - y, 0.012), y - 0.48, 0.06)
        d = smin(d, bell, 0.09); pl = np.sin(th * 9 + 2.2 * np.sin(y * 9)) * sstep(0.56, 0.70, y) * sstep(0.10, 0.22, rho); q.add(d - 0.007 * pl, cloth, rough=0.6)
        q.tint(sstep(0.1, -0.9, pl) * 0.55, fold); q.tint(sstep(0.02, -0.30, z) * 0.45, fold)
        q.tint(sstep(0.3, 1.0, t) * 0.60, fold); q.tint(sstep(-0.2, -1.0, w) * sstep(0.1, 0.6, t) * 0.65, '#5a62d8'); q.tint(sstep(0.055, 0.0, y - hem) * 0.7, glow, glow=0.35)
        face = ellip(x, y, z, (0, 0.545, 0.275), (0.190, 0.198, 0.195))
        q.push(0.016 * np.exp(-((face - 0.012) / 0.018) ** 2) * (z > 0.02))                                                          # hem around the face
        q.cut(face, '#1c0f4a', 0.012, rough=0.9)
        q.tint(sstep(0.03, -0.02, face) * sstep(0.16, 0.06, z), '#0d0628')
        return q
    B.bone('body', (0, 0.50, 0)).bone('hem1', (0, 0.34, 0), 'body').bone('hem2', (0, 0.17, 0), 'hem1').bone('tip', (0.01, 0.76, -0.19), 'body')
    B.part('cloak', cloak, (-0.45, -0.02, -0.46), (0.45, 0.95, 0.45), soft('body', ('tip', lambda x, y, z: sstep(-0.17, -0.30, z) * sstep(0.55, 0.66, y)), ('hem2', lambda x, y, z: sstep(0.26, 0.08, y)), ('hem1', lambda x, y, z: sstep(0.45, 0.27, y))), 1500, uv=1.0)

    def eye(p):
        q = Clay(p); x, y, z = q.x - 0.084, q.y - 0.565, q.z - 0.128
        d = ellip(x, y, z, (0, 0, 0), (0.068, 0.074, 0.034)); d = smax(d, (y - 0.020 - 0.62 * x) * 0.85, 0.008)
        q.add(d, '#d6fdff', glow=1.0, rough=0.3); q.tint(sstep(0.35, 0.95, np.hypot(x / 0.068, y / 0.074)), '#35c8ff')
        return q
    B.bone('eyeL', (0.03, 0.55, 0.0), 'body').part('eyeL', eye, (0.0, 0.46, 0.06), (0.17, 0.67, 0.19), 'eyeL', 70, mirror=True, h=0.005, ao=False)
    gx = np.linspace(-0.105, 0.105, 9); gy = [0.448 + 0.022 * (abs(a) / 0.105) ** 2 + (0.016 if i % 2 else -0.016) for i, a in enumerate(gx)]

    def grin(p):
        q = Clay(p); q.add(path(q.x, q.y, q.z, [(a, b, 0.150 - 0.5 * a * a, 0.0095 if 0 < i < 8 else 0.004) for i, (a, b) in enumerate(zip(gx, gy))], 0.002), '#9df6ff', glow=1.0); return q
    B.part('grin', grin, (-0.13, 0.41, 0.11), (0.13, 0.51, 0.18), 'body', 90, h=0.004, ao=False)
    s0, s1, s2 = (0.185, 0.45, 0.03), (0.300, 0.415, 0.13), (0.335, 0.44, 0.255)

    def arm(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z
        d = path(x, y, z, [(*s0, 0.062), (*s1, 0.062), (*s2, 0.066)], 0.03); d = smin(d, cone(x, y, z, (0.315, 0.37, 0.19), (0.335, 0.30, 0.235), 0.05, 0.012), 0.05)           # a sleeve that hangs
        q.add(d, cloth, rough=0.6); q.tint(sstep(0.42, 0.32, y) * 0.8, fold)
        q.cut(ball(x, y, z, (0.342, 0.442, 0.318), 0.052), '#1c0f4a', 0.01, rough=0.9)
        for a, u, v in ((-0.036, -0.075, 0.035), (0.0, -0.095, 0.05), (0.036, -0.070, 0.03)):                                       # three limp claws
            q.add(path(x, y, z, [(0.342 + a * 0.5, 0.442, 0.285, 0.022), (0.342 + a, 0.447, 0.345, 0.019), (0.342 + a * 1.25, 0.447 + u, 0.350 + v, 0.004)], 0.01), '#bdf3ff', 0.006, 0.006, rough=0.3, glow=0.35)
        return q
    B.bone('armL', s0, 'body').part('armL', arm, (0.10, 0.27, -0.05), (0.44, 0.54, 0.44), 'armL', 330, mirror=True)
    return B


# ---- Ojo: one huge bloodshot eye on tentacles --------------------------------------------------------------------
@creature('ojo')
def _():
    B = Body(ao=(0.08, 0.36, 0.30), floor=False)
    E, R = (0, 0.47, 0.03), 0.262
    skin, dark, pale = '#3fd57c', '#14784f', '#d2f58a'

    def flesh(q, d, k=0.02):
        q.add(d, skin, k, rough=0.32)
        if q.shade:
            a, _ = cells(q.x, q.y, q.z, 0.085, 6); q.tint(sstep(0.42, 0.30, a) * 0.75, dark)

    def cup(p):                                                                                  # the fleshy cup that holds it
        q = Clay(p); x, y, z = q.x, q.y, q.z; r = np.sqrt((x - E[0]) ** 2 + (y - E[1]) ** 2 + (z - E[2]) ** 2) + 1e-6
        ang = np.arccos(np.clip(((z - E[2]) * 0.985 + (y - E[1]) * 0.17) / r, -1, 1)) / RAD; phi = np.arctan2(y - E[1], x)
        lip = 74 + 3.5 * np.sin(phi * 5 + 1)
        d = np.maximum(r - R - 0.034, R + 0.002 - r); d = smax(d, (lip - ang) * RAD * r, 0.02); d = d - 0.018 * np.exp(-((ang - lip - 5) / 7) ** 2)
        d = smin(d, ellip(x, y, z, (0, 0.27, -0.03), (0.17, 0.11, 0.16)), 0.05)
        flesh(q, d); q.tint(np.exp(-((ang - lip - 1) / 5) ** 2) * (np.abs(r - R - 0.02) < 0.06) * 0.85, '#ff7d9a')
        for a, b, ln in ((180, 78, 0.12), (180, 38, 0.11), (180, 2, 0.09)):                      # a crest of horny spikes down its back
            v = dirv(a, b); s = np.array(E) + v * (R + 0.02); q.add(cone(x, y, z, s, s + (v + np.array([0, 0.35, 0])) * ln, 0.042, 0.005), '#fff0c0', 0.018, 0.012, rough=0.3)
        return q
    B.bone('body', E).part('cup', cup, (-0.34, 0.14, -0.42), (0.34, 0.95, 0.30), 'body', 900)
    sp = [(-42, 0.052), (-15, 0.072), (15, 0.072), (42, 0.052)]
    f0, lo, hi = lid(E, R, skin, 0.50, 0, th=0.036, rim=0.012, back=0.45, rough=0.32)

    def brow(p):
        q = f0(p); x, y, z = q.x, q.y, q.z
        if q.shade: a, _ = cells(x, y, z, 0.085, 6); q.tint(sstep(0.42, 0.30, a) * 0.75, dark)
        for a, ln in sp:                                                                         # lashes like thorns
            v = dirv(a, 34 - abs(a) * 0.10); s = np.array(E) + v * (R + 0.028); q.add(cone(x, y, z, s, s + (v + np.array([0, 0.55, 0])) * ln, 0.024, 0.004), dark, 0.012, 0.008, rough=0.35)
        return q
    B.bone('lid', E, 'body').part('lid', brow, lo - 0.03, hi + 0.06, 'lid', 330)
    f1, lo, hi = lid(E, R, skin, 9.0, 0, th=0.032, rim=0.010, back=0.45, rough=0.32, low=None)

    def low(p):
        q = Clay(p); x, y, z = q.x, q.y - E[1], q.z - E[2]; sh = np.maximum(ball(x, y, z, (0, 0, 0), R + 0.032), -ball(x, y, z, (0, 0, 0), R + 0.003)); e = y + 0.60 * R
        d = smax(smax(sh, e, 0.010), -z - R * 0.45, 0.01) - 0.010 * np.exp(-(e / 0.02) ** 2) * (np.abs(sh) < 0.05); flesh(q, d); return q
    B.bone('lidD', E, 'body').part('lidD', low, lo, hi, 'lidD', 150)
    B.eye('eye', E, R, mirror=False, cell=2, seg=(20, 12), sclera='#fff4e6', iris='#ff9a10', size=0.40, ring='#8c1530', pupil='#14040c', psize=0.56, slit=True, veins=0.9, fibres=0.8, shade=0.25, glow=0.15, hl=0.10)
    B.bone('eye', E, 'body')

    def tentacle(a, r=1.0, seed=0):
        c, s = math.cos(a * RAD), math.sin(a * RAD); pts = curve([(s * 0.09, 0.27, c * 0.09 - 0.02), (s * 0.20 * r, 0.185, c * 0.20 * r - 0.02), (s * 0.31 * r, 0.10, c * 0.31 * r - 0.02), (s * 0.41 * r, 0.10, c * 0.41 * r - 0.02), (s * 0.44 * r, 0.175, c * 0.44 * r - 0.02), (s * 0.395 * r, 0.205, c * 0.395 * r - 0.02)], 12)
        rad = np.interp(np.arange(13) / 12, [0, 0.35, 0.7, 1], [0.072, 0.056, 0.036, 0.012])

        def f(p):
            q = Clay(p); x, y, z = q.x, q.y, q.z; flesh(q, path(x, y, z, [(*t, w) for t, w in zip(pts, rad)], 0.01))
            for j in range(3, 12):                                                                # suckers, along the outside
                t, n = np.array(pts[j]), np.array(pts[min(j + 1, 12)]) - np.array(pts[j - 1]); up = np.cross(np.array([c, 0, -s]), n); up /= np.linalg.norm(up) + 1e-9; up *= -1 if up[1] > 0 and j < 9 else 1
                for sd in (-1, 1): o = t + np.array([c, 0, -s]) * sd * rad[j] * 0.62 + np.array([s, 0, c]) * rad[j] * 0.35 + np.array([0, 0.55, 0]) * rad[j]; q.add(ball(x, y, z, o, rad[j] * 0.36), pale, 0.004, 0.004, rough=0.25)
            return q
        P = np.array(pts); return f, P.min(0) - 0.09, P.max(0) + 0.09, pts
    for n, a, r, mir in (('k', 34, 0.92, True), ('m', 98, 1.0, True), ('b', 180, 0.95, False)):
        f, lo, hi, pts = tentacle(a, r); u = 'L' if mir else ''
        B.bone(f'{n}1{u}', pts[1], 'body').bone(f'{n}2{u}', pts[5], f'{n}1{u}').bone(f'{n}3{u}', pts[9], f'{n}2{u}')
        B.part(f'{n}{u}', f, lo, hi, chain([f'{n}1{u}', f'{n}2{u}', f'{n}3{u}'], pts), 250, mirror=mir)
    return B


# ---- Diablo: a grinning imp ---------------------------------------------------------------------------------------
@creature('diablo')
def _():
    B = Body(ao=(0.48, 0.05, 0.24))
    red, deep, belly, bone = '#f2352c', '#970d28', '#ff9a4c', '#ffe6b8'
    C = (0, 0.55, 0)

    def head(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; ax = np.abs(x)
        d = ellip(x, y, z, C, (0.262, 0.226, 0.226))
        d = smin(d, ellip(ax, y, z, (0.135, 0.46, 0.09), (0.115, 0.095, 0.115)), 0.05)                              # cheeks
        d = smin(d, cone(x, y, z, (0, 0.41, 0.10), (0, 0.315, 0.155), 0.075, 0.022), 0.05)                          # pointed chin
        d = smin(d, path(ax, y, z, [(0.035, 0.625, 0.205, 0.026), (0.13, 0.700, 0.185, 0.034), (0.215, 0.735, 0.10, 0.018)], 0.02), 0.035)      # brows
        q.add(d, red, rough=0.38); q.tint(sstep(0.62, 0.80, y - 0.25 * z) * 0.55, deep); q.tint(sstep(0.42, 0.33, y) * 0.7, '#3a0614')
        ear = path(ax, y, z, [(0.215, 0.555, -0.01, 0.060), (0.315, 0.600, -0.035, 0.052), (0.435, 0.665, -0.06, 0.008)], 0.02); ear = smax(ear, np.abs(z + 0.02 + 0.12 * (ax - 0.2)) - 0.030, 0.015)
        q.add(ear, red, 0.03, rough=0.38); q.cut(cone(ax, y, z, (0.300, 0.592, 0.022), (0.392, 0.643, 0.002), 0.030, 0.008), '#7c0a20', 0.012)
        return q
    ec = (0.112, 0.592, 0.160); er = 0.104
    m = Mouth((0, 0.55, -0.02), -14, 43, 19, 15, inside='#3a0210', tongue='#ff8a3c')

    def face(p):
        q = head(p); x, y, z = q.x, q.y, q.z
        q.cut(ball(np.abs(x), y, z, ec, er + 0.004), '#4a0416', 0.012)
        q.add(ellip(x, y, z, (0, 0.525, 0.232), (0.030, 0.024, 0.030)), deep, 0.02, 0.02, rough=0.3)
        return m.carve(q)
    B.bone('body', (0, 0.18, 0)).bone('head', (0, 0.38, 0), 'body').bone('jaw', (0, 0.53, 0.0), 'head')
    B.part('head', face, (-0.47, 0.26, -0.27), (0.47, 0.82, 0.30), soft('head', ('jaw', m.jaw(72, -90))), 1250, uv=1.1)
    f, lo, hi = m.teeth(head, [(-34, 0.032, 0.018), (-23, 0.070, 0.024), (-10, 0.036, 0.019), (0, 0.036, 0.019), (10, 0.036, 0.019), (23, 0.070, 0.024), (34, 0.032, 0.018)])
    B.part('teeth', f, lo, hi, 'head', 140, h=0.005)
    H = curve([(0.125, 0.725, 0.03), (0.200, 0.825, 0.045), (0.232, 0.925, 0.085), (0.190, 1.005, 0.145)], 9)

    def horn(p):
        q = Clay(p); s = along(q.x, q.y, q.z, H); d = path(q.x, q.y, q.z, [(*t, w) for t, w in zip(H, np.interp(np.arange(10) / 9, [0, 0.5, 1], [0.064, 0.045, 0.006]))], 0.01)
        q.add(d - 0.004 * np.abs(np.sin(s * 22)) * (s < 0.85), bone, rough=0.35)
        if q.shade: q.tint(sstep(0.25, 0.0, s) * 0.8, '#b06a3c'); q.tint(sstep(0.45, 0.95, s), '#3a1420'); q.tint((np.abs(np.sin(s * 22)) < 0.28) * 0.45 * (s < 0.7), '#a87a50')
        return q
    B.part('hornL', horn, (0.03, 0.64, -0.06), (0.32, 1.03, 0.19), 'head', 170, mirror=True)
    f, lo, hi = lid(ec, er, '#b8152c', 0.40, 27, rough=0.35)
    B.bone('eyeL', ec, 'head').bone('lidL', ec, 'head')
    B.part('lidL', f, lo, hi, 'lidL', 140, mirror=True)
    B.eye('eyeL', ec, er, sclera='#fff0a8', iris='#ffb300', size=0.60, ring='#c04000', pupil='#200008', psize=0.62, slit=True, glow=0.45, shade=0.35)

    def torso(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; ax = np.abs(x)
        d = ellip(x, y, z, (0, 0.235, -0.01), (0.140, 0.155, 0.120)); d = smin(d, ellip(ax, y, z, (0.078, 0.13, 0.0), (0.080, 0.085, 0.085)), 0.04)
        q.add(d, red, rough=0.4); q.tint(sstep(0.115, 0.080, np.hypot(x, (y - 0.215) * 0.85)) * (z > 0.03), belly); return q
    B.part('torso', torso, (-0.19, 0.02, -0.16), (0.19, 0.42, 0.14), soft('body', ('head', lambda x, y, z: sstep(0.32, 0.40, y))), 260)

    def leg(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z
        q.add(cone(x, y, z, (0.080, 0.125, 0.0), (0.088, 0.065, 0.012), 0.058, 0.046), red, rough=0.4)
        h = smax(ellip(x, y, z, (0.090, 0.022, 0.035), (0.066, 0.050, 0.082)), -y, 0.006); h = smax(h, 0.009 - np.abs(x - 0.090) - 0.35 * np.maximum(0, 0.075 - z), 0.006)
        q.add(h, '#3a1420', 0.008, 0.006, rough=0.3); return q
    B.bone('legL', (0.08, 0.15, 0), 'body').part('legL', leg, (0.0, -0.02, -0.08), (0.18, 0.21, 0.14), 'legL', 130, mirror=True)

    def arm(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z
        q.add(path(x, y, z, [(0.120, 0.300, 0.0, 0.046), (0.215, 0.245, 0.02, 0.040), (0.245, 0.225, 0.115, 0.044)], 0.02), red, rough=0.4); q.add(ball(x, y, z, (0.250, 0.225, 0.150), 0.053), red, 0.02, rough=0.4)
        for a, u in ((-0.036, 0.012), (0.0, 0.022), (0.036, 0.012)): q.add(cone(x, y, z, (0.250 + a, 0.230 + u, 0.185), (0.250 + a * 1.5, 0.215 + u, 0.250), 0.020, 0.004), '#3a1420', 0.008, 0.005, rough=0.3)
        return q
    B.bone('armL', (0.115, 0.31, 0), 'body').part('armL', arm, (0.05, 0.15, -0.07), (0.34, 0.37, 0.27), 'armL', 190, mirror=True)
    T = curve([(0, 0.17, -0.10), (0.07, 0.10, -0.22), (0.22, 0.14, -0.30), (0.335, 0.28, -0.29), (0.36, 0.42, -0.26)], 11)

    def tail(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; q.add(path(x, y, z, [(*t, w) for t, w in zip(T, np.linspace(0.036, 0.018, 12))], 0.01), red, rough=0.4)
        u, v, w = x - 0.362, y - 0.43, z + 0.258; q.add(smax(poly2(u, v, [(0, 0.155), (-0.075, 0.0), (-0.028, 0.018), (0.028, 0.018), (0.075, 0.0)]) - 0.010, np.abs(w) - 0.026, 0.02), '#3a1420', 0.01, 0.006, rough=0.35); return q
    B.bone('t1', T[1], 'body').bone('t2', T[4], 't1').bone('t3', T[8], 't2')
    B.part('tail', tail, (-0.06, 0.04, -0.36), (0.47, 0.62, -0.03), chain(['t1', 't2', 't3'], T), 250)
    return B


# ---- Calavera: a sugar skull with a crown of marigolds, trailing ghost fire -------------------------------------------
@creature('calavera')
def _():
    B = Body(ao=(0.58, 0.42, 0.46), light=0.12, floor=False)
    white, pink, teal, gold = '#fff6e6', '#f0308c', '#12b5b0', '#ffb01e'
    S, sr = (0.105, 0.500, 0.215), (0.088, 0.092, 0.115)
    turn = lambda x, y, z: (x, y, z)

    def bare(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; ax = np.abs(x)
        d = ellip(x, y, z, (0, 0.555, -0.035), (0.276, 0.240, 0.275))
        d = smin(d, ellip(x, y, z, (0, 0.40, 0.075), (0.175, 0.125, 0.165)), 0.07)
        d = smin(d, ellip(ax, y, z, (0.165, 0.425, 0.115), (0.075, 0.046, 0.075)), 0.04)                              # cheekbones
        d = smin(d, path(ax, y, z, [(0.02, 0.585, 0.235, 0.020), (0.11, 0.605, 0.222, 0.026), (0.20, 0.560, 0.150, 0.018)], 0.02), 0.035)      # brow ridge
        q.add(d, white, rough=0.35); return q

    def skull(p):
        q = bare(p); x, y, z = q.x, q.y, q.z; ax = np.abs(x)
        if q.shade:
            f = z > 0.02; u, v = (ax - S[0]) / 0.105, (y - S[1]) / 0.108; r, ph = np.hypot(u, v), np.arctan2(v, u)
            pet = 1.30 + 0.17 * np.abs(np.cos(ph * 5)) ** 0.6; q.tint(sstep(pet + 0.04, pet - 0.04, r) * f, pink); q.tint(sstep(0.10, 0.05, np.abs(r - 1.10 - 0.10 * np.abs(np.cos(ph * 5)))) * f, '#ffd0e4')
            k = np.round(ph / (math.pi / 6.5)) * (math.pi / 6.5); q.tint(sstep(0.085, 0.055, np.hypot(u - 1.68 * np.cos(k), v - 1.68 * np.sin(k))) * f * (np.abs(ph + math.pi / 2) > 0.5), teal)
            u, v = x / 0.085, (y - 0.70) / 0.085; r, ph = np.hypot(u, v), np.arctan2(v, u); g = (z > 0.0)                                             # a flower on the forehead
            q.tint(sstep(0.06, -0.06, r - 0.62 - 0.38 * np.abs(np.cos(ph * 2.5 + 0.785))) * g, teal); q.tint(sstep(0.34, 0.26, r) * g, gold)
            for sx, sy, w in ((0.0, 0.612, 0.018), (0.040, 0.640, 0.012), (0.235, 0.62, 0.017), (0.262, 0.565, 0.013), (0.215, 0.675, 0.013)): q.tint(sstep(w, w * 0.7, np.hypot(ax - sx, y - sy)) * (z > -0.10), pink if sx < 0.1 else gold)
            u, v = (ax - 0.178) / 0.05, (y - 0.408) / 0.05; r, ph = np.hypot(u, v), np.arctan2(v, u); q.tint(sstep(0.17, 0.08, np.abs(np.mod(r - ph / (2 * math.pi) * 0.62, 0.62) - 0.31)) * sstep(1.0, 0.9, r) * (z > 0.06), teal)   # swirls
        q.cut(ellip(ax, y, z, S, sr), '#1a0618', 0.012, rough=0.9)
        n = smin(cone(ax, y, z, (0.021, 0.425, 0.235), (0.006, 0.452, 0.235), 0.017, 0.012), cone(ax, y, z, (0.021, 0.425, 0.235), (0.003, 0.400, 0.235), 0.017, 0.006), 0.008); q.cut(smax(n, 0.15 - z, 0.004), '#1a0618', 0.006, rough=0.9)
        a = np.arctan2(ax, z - 0.03) / RAD; ro = np.hypot(x, z - 0.03); k = 12.5; tk = np.abs(np.mod(a, k) - k / 2); T = np.maximum(np.maximum(np.abs(ro - 0.180) - 0.024, np.abs(y - 0.305) - 0.042), a - 62)
        q.add(T - 0.006, '#fffaf0', 0.010, 0.006, rough=0.2); q.push(-0.012 * sstep(1.6, 0.0, k / 2 - tk) * (T < 0.02)); q.tint(sstep(1.5, 0.5, k / 2 - tk) * (T < 0.012), '#6a3430')
        return q
    B.bone('body', (0, 0.50, 0)).bone('jaw', (0, 0.40, -0.02), 'body')
    B.part('skull', skull, (-0.32, 0.23, -0.34), (0.32, 0.83, 0.30), 'body', 1250, uv=1.25)

    def jaw(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; ax = np.abs(x)
        d = path(ax, y, z, [(0.190, 0.385, 0.00, 0.026), (0.178, 0.270, 0.055, 0.036), (0.105, 0.205, 0.170, 0.040), (0.0, 0.195, 0.212, 0.042)], 0.03); q.add(d, white, rough=0.35)
        a = np.arctan2(ax, z - 0.03) / RAD; ro = np.hypot(x, z - 0.03); k = 12.5; tk = np.abs(np.mod(a, k) - k / 2); T = np.maximum(np.maximum(np.abs(ro - 0.172) - 0.020, np.abs(y - 0.243) - 0.024), a - 56)
        q.add(T - 0.005, '#fffaf0', 0.010, 0.006, rough=0.2); q.push(-0.010 * sstep(1.6, 0.0, k / 2 - tk) * (T < 0.02)); q.tint(sstep(1.5, 0.5, k / 2 - tk) * (T < 0.012), '#6a3430')
        for sx, c in ((0.0, pink), (0.052, teal), (0.100, gold)): q.tint(sstep(0.019, 0.013, np.hypot(ax - sx, y - 0.190 - sx * 0.12)) * (z > 0.08), c)
        return q
    B.part('jaw', jaw, (-0.24, 0.13, -0.05), (0.24, 0.43, 0.27), 'jaw', 430)

    def ember(p): q = Clay(p); q.add(ball(q.x, q.y, q.z, (0.102, 0.498, 0.170), 0.046), '#ff3a2a', glow=1.0); q.tint(sstep(0.036, 0.012, np.hypot(q.x - 0.102, q.y - 0.498)), '#ffe08a'); return q
    B.bone('eyeL', (0.06, 0.50, 0.03), 'body').part('eyeL', ember, (0.04, 0.44, 0.11), (0.16, 0.56, 0.23), 'eyeL', 60, mirror=True, ao=False)
    flowers = [((0.0, 0.795, 0.020), 0.098, 0), ((0.142, 0.752, -0.005), 0.080, 1), ((-0.142, 0.752, -0.005), 0.080, 2), ((0.238, 0.665, -0.045), 0.062, 3), ((-0.238, 0.665, -0.045), 0.062, 4)]

    def crown(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z
        for c, r, i in flowers:
            v = np.array(c) - np.array([0, 0.50, -0.06]); v /= np.linalg.norm(v); v = v + np.array([0, 0, 0.35]); v /= np.linalg.norm(v); s = np.cross([0, 0, 1.0], v); s /= np.linalg.norm(s); t = np.cross(v, s)
            X = [x - c[0], y - c[1], z - c[2]]; h, a, b = [X[0] * w[0] + X[1] * w[1] + X[2] * w[2] for w in (v, s, t)]; ro, ph = np.hypot(a, b), np.arctan2(b, a)
            for sd in (0.7, 2.4, 4.4):                                                                                # leaves behind
                u = np.array(c) + (s * math.cos(sd + i) + t * math.sin(sd + i)) * r * 0.9 - v * 0.025; w = u + (s * math.cos(sd + i) + t * math.sin(sd + i)) * r * 0.75; q.add(cone(x, y, z, u, w, 0.024, 0.004), '#1f9a4a', 0.006, 0.004, rough=0.5)
            for j, (rr, hh) in enumerate(((1.0, 0.0), (0.74, 0.30), (0.46, 0.52), (0.20, 0.64))):                         # rings of ruffled petals
                n = (13, 10, 7, 4)[j]; R_ = r * rr * (0.90 + 0.12 * np.abs(np.sin(ph * n / 2 + i + j * 1.7))); d = np.sqrt((ro / R_) ** 2 + ((h - r * hh) / (r * 0.34)) ** 2); q.add((d - 1) * r * 0.30, mix(hexc('#ff8410') * np.ones((len(x), 3), F), '#ffe04a', np.clip(j * 0.24 + (ro / R_ - 0.75) * 1.3, 0, 1)) if q.shade else '#000000', 0.004, 0.004, rough=0.6, glow=0.30)
        return q
    B.part('crown', crown, (-0.36, 0.56, -0.18), (0.36, 0.94, 0.16), 'body', 640, blur=0.6)
    W = curve([(0, 0.40, -0.20), (0.0, 0.27, -0.33), (0.02, 0.24, -0.47), (0.0, 0.32, -0.58)], 8)

    def wisp(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; q.add(path(x, y, z, [(*t, w) for t, w in zip(W, np.interp(np.arange(9) / 8, [0, 0.3, 1], [0.11, 0.095, 0.006]))], 0.02), '#7a2cff', glow=0.7, rough=0.5)
        for sg in (1, -1): q.add(path(x, y, z, [(sg * 0.09, 0.36, -0.20, 0.07), (sg * 0.13, 0.22, -0.30, 0.050), (sg * 0.155, 0.19, -0.41, 0.026), (sg * 0.14, 0.235, -0.49, 0.004)], 0.02), '#7a2cff', 0.03, glow=0.7, rough=0.5)
        if q.shade: s = along(x, y, z, W); q.tint(sstep(0.35, 1.0, s), '#ff58c8', glow=0.9); q.tint(sstep(0.35, 0.0, s) * 0.8, '#2c0f66', glow=0.3)
        return q
    B.bone('f1', W[2], 'body').bone('f2', W[5], 'f1').part('wisp', wisp, (-0.24, 0.12, -0.62), (0.24, 0.52, -0.08), soft('body', ('f2', lambda x, y, z: sstep(-0.33, -0.46, z)), ('f1', lambda x, y, z: sstep(-0.20, -0.32, z))), 330, blur=0.7)
    return B


# ---------------------------------------------------------------- bosses
# ---- Rey Bomba: a furnace of riveted iron with a golden cog for a crown and its own fuse lit --------------------------
@creature('jefe', 'b')
def _():
    B = Body(ao=(0.20, 0.08, 0.36), edge=0.42, light=0.20)
    iron, dark, gold, steel = '#7440d2', '#2b1457', '#ffc233', '#dfe3f2'
    C, R = (0, 0.46, 0), 0.325
    m = Mouth(C, -13, 45, 28, 11, depth=0.055, inside='#ff7a10', tongue=None, glow=1.0)
    face = lambda a, b: np.maximum(np.abs(a) - 58 + 0.10 * np.maximum(0, b) , np.abs(b + 5) - 43)                 # the raised plate that holds the face

    def base(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; a, b, r = polar(x, y, z, C); k = RAD * r
        d = ball(x, y, z, C, R); f = face(a, b) * k; d = d - 0.018 * sstep(0.008, -0.008, f)
        ga = np.abs(np.mod(a - 80, 40) - 20) * np.cos(b * RAD) * k; ga = np.where(np.abs(a) < 60, 1, 20 * k * np.cos(b * RAD) - ga)
        seam = np.minimum(np.minimum(np.abs(b - 30), np.abs(b + 32)) * k, np.where(np.abs(b) < 62, ga, 1)); seam = np.where(f < 0.012, 1, seam)
        q.add(d + 0.012 * np.exp(-(seam / 0.007) ** 2), iron, rough=0.36, metal=0.45); q.tint(np.exp(-(seam / 0.010) ** 2) * 0.8, dark)
        q.tint(np.exp(-((f - 0.006) / 0.006) ** 2) * 0.7, dark); q.tint(sstep(0.34, 0.12, y) * 0.55, dark)
        return q

    def rivets(q):
        spots = [(a, 37, 0.017) for a in range(70, 291, 20)] + [(a, -39, 0.017) for a in range(70, 291, 20)] + [(a, b, 0.015) for a in (-51, 51) for b in (-36, -18, 0, 18)]
        for a, b, r in spots: q.add(ball(q.x, q.y, q.z, np.array(C) + dirv(a, b) * (R + (0.014 if abs((a + 180) % 360 - 180) < 60 else 0.002)), r), gold, 0.004, 0.003, rough=0.28, metal=0.7)
        return q
    ec = (0.128, 0.545, 0.232); er = 0.102

    def body(p):
        q = base(p); q.cut(ball(np.abs(q.x), q.y, q.z, ec, er + 0.005), '#1a0830', 0.012); m.carve(q)
        a, b, r = polar(q.x, q.y, q.z, C); lip = np.maximum(np.maximum(b - m.top(a), m.low(a) - b), np.abs(a) - m.half) * RAD * r
        w = np.exp(-((lip - 0.012) / 0.009) ** 2) * (np.abs(a) < 90); q.push(0.013 * w); q.tint(w * (lip > 0.002), gold, rough=0.28, metal=0.7)                          # golden lips around the furnace
        return rivets(q)
    B.bone('body', (0, 0.12, 0)).bone('head', C, 'body').bone('jaw', (0, 0.47, 0.02), 'head')
    B.part('body', body, (-0.37, 0.09, -0.37), (0.37, 0.83, 0.39), soft('head', ('jaw', m.jaw(78, -88))), 1900, uv=1.1)
    f, lo, hi = m.teeth(base, [(-36, 0.050, 0.030), (-22, 0.066, 0.032), (-7.5, 0.060, 0.032), (22, 0.066, 0.032), (36, 0.050, 0.030)], col=steel, rough=0.25, metal=0.55)
    B.part('teethU', f, lo, hi, 'head', 150, h=0.005)
    f, lo, hi = m.teeth(base, [(7.5, 0.072, 0.034)], col=gold, rough=0.2, metal=0.8); B.part('gold', f, lo, hi, 'head', 34, h=0.005)
    f, lo, hi = m.teeth(base, [], [(-29, 0.046, 0.030), (-14.5, 0.056, 0.032), (0, 0.050, 0.032), (14.5, 0.056, 0.032), (29, 0.046, 0.030)], col=steel, rough=0.25, metal=0.55)
    B.part('teethD', f, lo, hi, 'jaw', 150, h=0.005)
    f0, lo, hi = lid(ec, er, '#4a2398', 0.40, 30, th=0.028, rough=0.34, metal=0.5, rim=0.012)

    def visor(p):
        q = f0(p); q.tint(np.exp(-((ec[1] + 0.40 * er + (q.x - ec[0]) * math.tan(30 * RAD) - q.y + 0.014) / 0.013) ** 2), gold, rough=0.28, metal=0.7)
        for a, b in ((-36, 58), (4, 52), (44, 58)): q.add(ball(q.x, q.y, q.z, np.array(ec) + dirv(a, b) * (er + 0.030), 0.014), gold, 0.003, 0.003, rough=0.28, metal=0.7)
        return q
    B.bone('eyeL', ec, 'head').bone('lidL', ec, 'head').part('lidL', visor, lo, hi, 'lidL', 220, mirror=True)
    B.eye('eyeL', ec, er, seg=(16, 9), sclera='#3a0c1c', iris='#ffb81c', size=0.56, ring='#ff5a00', pupil='#2a0408', psize=0.50, glow=0.95, shade=0.25)

    def crown(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; th = np.arctan2(x, z); rho = np.hypot(x, z); v = y - 0.735; rr = 0.176 + 0.30 * v
        band = np.maximum(np.abs(rho - rr) - 0.020, np.abs(v - 0.035) - 0.042); g = np.abs(np.mod(th + math.pi / 8, math.pi / 4) - math.pi / 8) * rho
        tooth = np.maximum(np.maximum(np.abs(rho - rr) - 0.022, g - 0.046 + 0.10 * np.maximum(0, v - 0.07)), np.abs(v - 0.09) - 0.072)
        q.add(np.minimum(band, tooth) - 0.006, gold, rough=0.25, metal=0.75); q.tint(sstep(0.004, 0.010, np.abs(v - 0.034) - 0.026) * sstep(0.07, 0.05, v) * 0.6, '#c06a10')
        for i in range(8):
            a = i * 45; s = dirv(a, 0); c = np.array([0, 0.775, 0]) + s * 0.206
            q.add(ellip(x, y, z, c, (0.024, 0.026, 0.024)), '#ff2e5e' if i % 2 == 0 else '#26d8ff', 0.003, 0.003, rough=0.08, glow=0.25)
        q.add(np.maximum(np.abs(rho - 0.045) - 0.022, np.abs(y - 0.815) - 0.045) - 0.006, '#3a2a66', 0.004, 0.003, rough=0.35, metal=0.6)
        return q
    B.bone('crown', (0, 0.76, 0), 'head').part('crown', crown, (-0.27, 0.66, -0.27), (0.27, 0.93, 0.27), 'crown', 900, uv=0.9, blur=0.6)
    rope = curve([(0, 0.80, 0), (-0.01, 0.90, 0.0), (0.03, 0.985, 0.0), (0.115, 1.01, 0.0)], 8)

    def fuse(p):
        q = Clay(p); s = along(q.x, q.y, q.z, rope); q.add(path(q.x, q.y, q.z, [(*t, 0.021) for t in rope], 0.006) - 0.004 * np.sin(s * 70 + np.arctan2(q.z, q.x)), '#f0dcae', rough=0.85)
        q.tint(sstep(0.80, 0.93, s), '#3a1c10'); q.tint(sstep(0.93, 0.98, s), '#ff9a20', glow=1.0); return q
    B.bone('fuse', (0, 0.84, 0), 'crown').part('fuse', fuse, (-0.06, 0.77, -0.05), (0.17, 1.06, 0.05), 'fuse', 130, uv=0.7)

    def pipe(p):                                                                                 # exhausts on its back
        q = Clay(p); x, y, z = q.x, q.y, q.z
        q.add(path(x, y, z, [(0.155, 0.56, -0.235, 0.050), (0.215, 0.655, -0.315, 0.046), (0.235, 0.80, -0.325, 0.046), (0.240, 0.90, -0.322, 0.052)], 0.03), '#463083', rough=0.36, metal=0.6)
        for c, r in (((0.226, 0.735, -0.322), 0.052), ((0.240, 0.905, -0.322), 0.056)): q.add(torus(x, y, z, c, r - 0.004, 0.017), gold, 0.004, 0.003, rough=0.28, metal=0.7)
        q.cut(cone(x, y, z, (0.240, 0.98, -0.322), (0.238, 0.85, -0.323), 0.040, 0.034), '#ff6a10', 0.004, glow=0.9); return q
    B.part('pipeL', pipe, (0.08, 0.48, -0.41), (0.33, 0.96, -0.17), 'head', 240, mirror=True, uv=0.8)

    def arm(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z
        for i, (c, r) in enumerate((((0.330, 0.455, 0.030), 0.066), ((0.382, 0.405, 0.050), 0.048), ((0.402, 0.350, 0.090), 0.046))): q.add(ball(x, y, z, c, r), dark if i else iron, 0.004, 0.003, rough=0.4, metal=0.6)
        q.add(cone(x, y, z, (0.402, 0.335, 0.105), (0.398, 0.300, 0.150), 0.060, 0.066), gold, 0.004, 0.003, rough=0.28, metal=0.7)                                         # cuff
        q.add(ellip(x, y, z, (0.396, 0.268, 0.195), (0.084, 0.076, 0.074)), iron, 0.006, 0.004, rough=0.36, metal=0.5)
        for i in range(4): u = 0.338 + i * 0.038; q.add(path(x, y, z, [(u, 0.318, 0.215, 0.024), (u, 0.300, 0.268, 0.026), (u, 0.245, 0.272, 0.024)], 0.006), iron, 0.004, 0.003, rough=0.36, metal=0.5); q.add(cone(x, y, z, (u, 0.322, 0.258), (u, 0.356, 0.284), 0.016, 0.003), steel, 0.003, 0.003, rough=0.25, metal=0.7)
        q.add(path(x, y, z, [(0.318, 0.258, 0.225, 0.024), (0.352, 0.222, 0.280, 0.024)], 0.004), iron, 0.004, 0.003, rough=0.36, metal=0.5)
        return q
    B.bone('armL', (0.315, 0.46, 0.02), 'head').part('armL', arm, (0.24, 0.16, -0.06), (0.51, 0.55, 0.33), 'armL', 640, mirror=True, uv=0.9)

    def boot(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; q.add(cone(x, y, z, (0.135, 0.17, 0.0), (0.140, 0.08, 0.01), 0.060, 0.060), dark, rough=0.4, metal=0.6)
        d = smax(ellip(x, y, z, (0.148, 0.045, 0.050), (0.105, 0.085, 0.150)), -y, 0.012); q.add(d, iron, 0.006, 0.004, rough=0.36, metal=0.5)
        q.tint(sstep(0.095, 0.105, z), '#3c2a78', rough=0.3, metal=0.7); q.tint(np.exp(-((z - 0.098) / 0.008) ** 2), gold, metal=0.7); q.tint(sstep(0.022, 0.014, y), dark); q.add(np.maximum(np.abs(np.hypot(x - 0.140, z - 0.005) - 0.066) - 0.012, np.abs(y - 0.125) - 0.014), gold, 0.003, 0.003, rough=0.28, metal=0.7); return q
    B.bone('legL', (0.135, 0.18, 0), 'body').part('legL', boot, (0.02, -0.02, -0.12), (0.27, 0.25, 0.22), 'legL', 260, mirror=True, uv=0.9)
    return B


# ---- Escorpión: an armoured sand scorpion with venom that glows ------------------------------------------------------
@creature('escorpion', 'b')
def _():
    B = Body(ao=(0.26, 0.05, 0.12), edge=0.40, light=0.18)
    shell, dark, rim, toxic = '#d4551c', '#551428', '#ffbe48', '#2bf2d2'

    def carapace(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; ax = np.abs(x)
        for i in range(5, -1, -1):                                                               # overlapping plates down its back, the last one first
            zc = 0.01 - 0.066 * i; rx = 0.222 - 0.004 * i * i * 0.9; d = ellip(x, y, z, (0, 0.185, zc), (rx, 0.142 - 0.006 * i, 0.078)); d = d - 0.012 * np.exp(-((ax / rx - 0.0) / 0.16) ** 2)
            q.add(d, shell, 0.003, 0.003, rough=0.34); s = (zc - z) / 0.078
            near = np.abs(d) < 0.02; q.tint(sstep(0.38, 0.55, s) * near, rim, rough=0.3); q.tint(sstep(0.72, 0.86, s) * near, dark)
        d = ellip(x, y, z, (0, 0.200, 0.120), (0.245, 0.140, 0.200)); d = smin(d, path(ax, y, z, [(0.02, 0.325, 0.02, 0.02), (0.045, 0.335, 0.14, 0.024), (0.10, 0.325, 0.23, 0.030), (0.185, 0.315, 0.200, 0.020)], 0.02), 0.035)
        n = noise(x, y, z, 9, 3) if q.shade else 0
        q.add(d - 0.004 * n, shell, 0.004, 0.003, rough=0.34); near = d < 0.012; u = np.hypot(x / 0.245, (z - 0.12) / 0.20)
        q.tint(sstep(0.80, 0.86, u) * near * (z > -0.02), rim, rough=0.3); q.tint(sstep(0.91, 0.96, u) * near, dark)
        if q.shade:                                                                              # glowing marks: chevrons down the back
            for i, zc in enumerate((0.115, 0.045, -0.050, -0.116, -0.182, -0.248)):
                w = 0.092 - 0.010 * i; e = np.abs(z - zc - 0.40 * (0.5 * w - ax) * (1 if i < 2 else 0.8)) - 0.0085; q.tint(sstep(0.004, -0.004, np.maximum(e, ax - w)) * (y > 0.20), toxic, glow=0.8)
        q.tint(sstep(0.13, 0.07, y) * 0.85, dark)
        for sx, sy, sz, r in ((0.196, 0.262, 0.190, 0.020), (0.214, 0.244, 0.140, 0.016), (0.172, 0.262, 0.240, 0.016)): q.add(ball(ax, y, z, (sx, sy, sz), r), toxic, 0.003, 0.002, rough=0.1, glow=0.9)
        return q
    ec = (0.098, 0.288, 0.232); er = 0.084

    def body(p): q = carapace(p); q.cut(ball(np.abs(q.x), q.y, q.z, ec, er + 0.004), '#2a0a18', 0.010); return q
    B.bone('body', (0, 0.17, 0)).part('body', body, (-0.29, 0.02, -0.45), (0.29, 0.39, 0.36), 'body', 1700, uv=1.15)
    f0, lo, hi = lid(ec, er, '#a83413', 0.52, 24, th=0.024, rough=0.34, rim=0.010)

    def hood(p): q = f0(p); q.tint(np.exp(-((ec[1] + 0.52 * er + (q.x - ec[0]) * math.tan(24 * RAD) - q.y + 0.010) / 0.010) ** 2), rim); return q
    B.bone('eyeL', ec, 'body').bone('lidL', ec, 'body').part('lidL', hood, lo, hi, 'lidL', 170, mirror=True)
    B.eye('eyeL', ec, er, seg=(14, 8), sclera='#2c0a1c', iris='#2bf2d2', size=0.62, ring='#0c8f8a', pupil='#06120f', psize=0.60, slit=True, glow=0.9, shade=0.25)

    def fang(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; q.add(path(x, y, z, [(0.060, 0.165, 0.275, 0.040), (0.098, 0.140, 0.345, 0.032), (0.088, 0.122, 0.405, 0.020), (0.040, 0.114, 0.440, 0.003)], 0.015), dark, rough=0.35)
        q.tint(sstep(0.385, 0.420, z - 0.2 * (x - 0.09)), '#ffe9bc', rough=0.25); return q
    B.bone('fangL', (0.06, 0.165, 0.27), 'body').part('fangL', fang, (0.0, 0.07, 0.21), (0.14, 0.23, 0.46), 'fangL', 130, mirror=True, uv=0.8)
    for n, z0, dz, w in (('l1', 0.085, 0.13, 0.98), ('l2', 0.005, 0.0, 1.04), ('l3', -0.085, -0.15, 0.98)):
        P = [(0.170, 0.165, z0), (0.335 * w, 0.300, z0 + dz * 0.6), (0.430 * w, 0.150, z0 + dz * 0.95), (0.470 * w, 0.004, z0 + dz * 1.1)]

        def leg(p, P=P):
            q = Clay(p); x, y, z = q.x, q.y, q.z; q.add(path(x, y, z, [(*P[0], 0.046), (*P[1], 0.036)], 0.01), shell, rough=0.36); q.add(path(x, y, z, [(*P[1], 0.034), (*P[2], 0.028)], 0.01), shell, 0.008, 0.004, rough=0.36); q.add(path(x, y, z, [(*P[2], 0.026), (*P[3], 0.004)], 0.01), dark, 0.006, 0.004, rough=0.3)
            q.add(ball(x, y, z, P[1], 0.045), rim, 0.006, 0.004, rough=0.3); return q
        lo, hi = np.min(P, 0) - 0.07, np.max(P, 0) + 0.07; B.bone(n + 'L', P[0], 'body').part(n + 'L', leg, lo, hi, n + 'L', 150, mirror=True, uv=0.8)
    A = [(0.195, 0.190, 0.185), (0.345, 0.260, 0.165), (0.392, 0.275, 0.255)]; W = np.array([0.385, 0.285, 0.350])

    def arm(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; q.add(path(x, y, z, [(*A[0], 0.050), (*A[1], 0.044)], 0.01), shell, rough=0.36); q.add(path(x, y, z, [(*A[1], 0.044), (*A[2], 0.046)], 0.01), shell, 0.008, 0.004, rough=0.36); q.add(ball(x, y, z, A[1], 0.054), rim, 0.006, 0.004, rough=0.3)
        d = ellip(x, y, z, W, (0.100, 0.082, 0.112)); d = smin(d, path(x, y, z, [(W[0] + 0.040, W[1], W[2] + 0.05, 0.058), (W[0] + 0.062, W[1], W[2] + 0.15, 0.044), (W[0] + 0.010, W[1] - 0.004, W[2] + 0.245, 0.007)], 0.02), 0.03)
        q.add(d, shell, 0.006, 0.004, rough=0.32); u = z - W[2]; q.tint(sstep(0.10, 0.20, u) * (d < 0.01), dark); q.tint(np.exp(-((u - 0.085) / 0.012) ** 2) * (d < 0.01) * (y > W[1] - 0.03), rim)
        for i in range(3): t = 0.105 + i * 0.038; q.add(cone(x, y, z, (W[0] + 0.030 - i * 0.004, W[1], W[2] + t), (W[0] - 0.004 - i * 0.004, W[1], W[2] + t), 0.018, 0.004), '#ffe9bc', 0.004, 0.003, rough=0.25)
        q.tint(sstep(0.030, 0.022, np.hypot(x - W[0], u + 0.02)) * (y > W[1] + 0.03), toxic, glow=0.7); return q
    B.bone('armL', A[0], 'body').part('armL', arm, (0.11, 0.12, 0.08), (0.53, 0.41, 0.63), 'armL', 560, mirror=True)

    def pincer(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; d = path(x, y, z, [(W[0] - 0.050, W[1] + 0.004, W[2] + 0.055, 0.046), (W[0] - 0.088, W[1] + 0.004, W[2] + 0.145, 0.036), (W[0] - 0.030, W[1], W[2] + 0.232, 0.006)], 0.02)
        q.add(d, shell, rough=0.32); q.tint(sstep(0.10, 0.19, z - W[2]), dark)
        for i in range(2): t = 0.115 + i * 0.042; q.add(cone(x, y, z, (W[0] - 0.066, W[1], W[2] + t), (W[0] - 0.034, W[1], W[2] + t), 0.016, 0.004), '#ffe9bc', 0.004, 0.003, rough=0.25)
        return q
    B.bone('clawL', W + np.array([-0.045, 0, 0.045]), 'armL').part('clawL', pincer, (0.23, 0.20, 0.33), (0.42, 0.37, 0.62), 'clawL', 170, mirror=True, uv=0.9)
    P = [(0, 0.205, -0.340), (0, 0.350, -0.450), (0, 0.535, -0.465), (0, 0.690, -0.375), (0, 0.770, -0.240), (0, 0.775, -0.105)]

    def tail(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z
        for i in range(5):
            a, b = np.array(P[i]), np.array(P[i + 1]); c, v = (a + b) / 2, (b - a); L = np.linalg.norm(v); v = v / L; w = 0.092 - 0.008 * i; X = [x, y - c[1], z - c[2]]; u = X[1] * v[1] + X[2] * v[2]; n = -X[1] * v[2] + X[2] * v[1]
            d = (np.sqrt((x / w) ** 2 + (n / (w * 0.95)) ** 2 + (np.abs(u) / (L * 0.62)) ** 3 + 1e-9) - 1) * w * 0.8; q.add(d, shell, 0.003, 0.003, rough=0.34)
            q.tint(sstep(0.22, 0.32, u / L) * (d < 0.01), rim, rough=0.3); q.tint(sstep(0.40, 0.48, u / L) * (d < 0.01), dark)
            t = c + np.array([0, -v[2], v[1]]) * (-w * 0.80) * 1.0
            for sg in (-1, 1): s = np.array([sg * w * 0.45, t[1], t[2]]); q.add(cone(x, y, z, s, s + np.array([sg * 0.015, v[2] * 0.055, -v[1] * 0.055]), 0.022, 0.004), rim, 0.006, 0.004, rough=0.3)
        q.add(ellip(x, y, z, (0, 0.765, -0.045), (0.074, 0.072, 0.092)), toxic, 0.004, 0.003, rough=0.08, glow=0.75); q.tint(sstep(0.35, 0.10, np.abs(noise(x, y, z, 8, 5)) if q.shade else 0) * (z > -0.12) * 0.5, '#c8fff0')
        q.add(path(x, y, z, [(0, 0.755, 0.020, 0.040), (0, 0.710, 0.085, 0.026), (0, 0.630, 0.105, 0.003)], 0.01), dark, 0.010, 0.004, rough=0.2); return q
    for i in range(5): B.bone(f't{i + 1}', P[i], f't{i}' if i else 'body')
    B.part('tail', tail, (-0.13, 0.10, -0.58), (0.13, 0.88, 0.13), chain([f't{i + 1}' for i in range(5)], P[:5] + [(0, 0.70, 0.02)], 0.35), 1100, uv=1.0)
    return B


# ---- Yeti: a mountain of shaggy fur with ice growing on its back ------------------------------------------------------
@creature('yeti', 'b')
def _():
    B = Body(ao=(0.26, 0.40, 0.74), light=0.16, cav=0.22)
    snow, mid, deep, skin, ice = '#f4fbff', '#a9d8ff', '#4f8fe0', '#3a78d8', '#8ff0ff'
    C = (0, 0.555, 0.0)

    def fur(q, d, t, top=0.9, low=0.0):
        q.add(d, snow, 0.012, 0.01, rough=0.8); y = q.y
        if q.shade: h = np.clip((y - low) / (top - low), 0, 1); q.tint(sstep(0.75, 0.05, h) * 0.55, mid); q.tint(sstep(0.42, 0.0, t) * 0.80, deep); q.tint(sstep(0.70, 1.0, t) * 0.55, '#ffffff')

    def hide(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; ax = np.abs(x)
        d = ellip(x, y, z, (0, 0.345, -0.025), (0.325, 0.340, 0.262)); d = smin(d, ellip(x, y, z, (0, 0.62, -0.015), (0.268, 0.215, 0.232)), 0.10)
        near = np.abs(d) < 0.09; t = np.zeros(np.shape(x), F); th = np.arctan2(x, z)
        t[near] = locks((th[near] / (2 * math.pi) + 0.5) * 19, (0.90 - y[near] - 0.10 * np.cos(th[near]) * 0) / 0.088, 19, 11, 2.0, 0.7)
        cap = sstep(0.86, 0.72, y); face = np.exp(-np.maximum(0, np.hypot(x / 0.200, (y - 0.555) / 0.155)) ** 6) * (z > 0)
        fur(q, d - (0.062 * cap + 0.012) * t * (1 - face), np.where(np.shape(x), t, t))
        q.add(np.where(z > 0.02, ellip(x, y, z, (0, 0.555, 0.150), (0.188, 0.142, 0.108)), 0.3), skin, 0.014, 0.008, rough=0.5)                                                   # bare blue face
        q.add(path(ax, y, z, [(0.030, 0.655, 0.240, 0.026), (0.110, 0.708, 0.222, 0.038), (0.195, 0.695, 0.145, 0.022)], 0.02), snow, 0.016, 0.008, rough=0.8)               # frosted brows
        q.add(ellip(x, y, z, (0, 0.566, 0.262), (0.040, 0.029, 0.034)), '#1c3f8e', 0.014, 0.008, rough=0.25)
        return q
    ec = (0.093, 0.592, 0.212); er = 0.082
    m = Mouth((0, 0.555, -0.02), -9, 38, 30, -6, depth=0.07, inside='#160f45', tongue='#ff6f92')

    def body(p):
        q = hide(p); x, y, z = q.x, q.y, q.z; q.cut(ball(np.abs(x), y, z, ec, er + 0.004), '#122a66', 0.010); m.carve(q)
        for i, (u, ln, zz) in enumerate(((0.0, 0.17, 0.262), (0.065, 0.15, 0.250), (0.125, 0.12, 0.222), (0.175, 0.09, 0.180))):                                                # a beard that ends in ice
            q.add(path(np.abs(x), y, z, [(u, 0.330 + u * 0.30, zz - 0.03, 0.046), (u * 1.05, 0.290 + u * 0.30, zz + 0.020, 0.036), (u * 1.10 + 0.004, 0.335 + u * 0.30 - ln, zz + 0.030, 0.005)], 0.02), snow, 0.012, 0.008, rough=0.8)
            q.tint(sstep(0.275 + u * 0.45, 0.205 + u * 0.45, y) * (z > zz - 0.02) * (np.abs(np.abs(x) - u * 1.08) < 0.035), ice, rough=0.1, glow=0.2)
        for u, h, zz in ((0.0, 0.10, 0.02), (0.060, 0.075, 0.0), (-0.055, 0.080, -0.02), (0.0, 0.085, -0.09)): q.add(cone(x, y, z, (u, 0.81, zz), (u * 1.9, 0.86 + h, zz - 0.02), 0.052, 0.005), snow, 0.03, 0.01, rough=0.8)      # a tuft on top
        return q
    B.bone('body', (0, 0.10, 0)).bone('head', (0, 0.48, -0.02), 'body').bone('jaw', (0, 0.555, 0.02), 'head'); jw = m.jaw(62, -80)
    B.part('body', body, (-0.40, -0.02, -0.38), (0.40, 1.00, 0.40), soft('body', ('jaw', lambda x, y, z: jw(x, y, z) * (z > 0.08) * sstep(0.20, 0.32, y)), ('head', lambda x, y, z: sstep(0.38, 0.54, y))), 2500, uv=1.15)
    f, lo, hi = m.teeth(hide, [(-14, 0.026, 0.017), (-5, 0.028, 0.017), (5, 0.028, 0.017), (14, 0.026, 0.017)]); B.part('teethU', f, lo, hi, 'head', 80, h=0.005)
    f, lo, hi = m.teeth(hide, [], [(-23, 0.090, 0.028), (-8, 0.030, 0.018), (8, 0.030, 0.018), (23, 0.090, 0.028)]); B.part('teethD', f, lo, hi, 'jaw', 120, h=0.005)
    f, lo, hi = lid(ec, er, '#2b5fc0', 0.56, 22, th=0.022, rough=0.5); B.bone('eyeL', ec, 'head').bone('lidL', ec, 'head').part('lidL', f, lo, hi, 'lidL', 150, mirror=True)
    B.eye('eyeL', ec, er, seg=(14, 8), sclera='#fffbe8', iris='#0f2458', size=0.46, ring='#25b8ff')
    H = curve([(0.165, 0.745, -0.03), (0.285, 0.830, -0.055), (0.382, 0.770, -0.010), (0.392, 0.655, 0.065), (0.315, 0.605, 0.115)], 12)

    def horn(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; s = along(x, y, z, H); q.add(path(x, y, z, [(*t, w) for t, w in zip(H, np.interp(np.arange(13) / 12, [0, 0.4, 1], [0.072, 0.056, 0.007]))], 0.01) - 0.006 * np.abs(np.sin(s * 30)), '#33427c', rough=0.35)
        if q.shade: q.tint(sstep(0.45, 1.0, s), '#e8f6ff'); q.tint((np.abs(np.sin(s * 30)) < 0.3) * 0.5, '#161c44')
        return q
    B.part('hornL', horn, (0.07, 0.56, -0.14), (0.48, 0.92, 0.16), 'head', 330, mirror=True)

    def arm(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; ax = path(x, y, z, [(0.275, 0.500, -0.01, 0.110), (0.385, 0.340, 0.015, 0.098), (0.388, 0.215, 0.085, 0.088)], 0.04)
        near = np.abs(ax) < 0.09; t = np.zeros(np.shape(x), F); cx = np.interp(y, [0.215, 0.34, 0.50], [0.388, 0.385, 0.275]); cz = np.interp(y, [0.215, 0.34, 0.50], [0.085, 0.015, -0.01]); th = np.arctan2(x - cx, z - cz)
        t[near] = locks((th[near] / (2 * math.pi) + 0.5) * 9, (0.64 - y[near]) / 0.080, 9, 5, 2.0, 0.7); fur(q, ax - 0.052 * t * sstep(0.60, 0.48, y), t, 0.6, 0.1)
        h = ellip(x, y, z, (0.388, 0.120, 0.135), (0.080, 0.074, 0.080)); q.add(h, skin, 0.012, 0.008, rough=0.5)
        for u in (-0.050, 0.0, 0.050): q.add(path(x, y, z, [(0.388 + u, 0.130, 0.185, 0.034), (0.388 + u * 1.15, 0.095, 0.235, 0.028)], 0.01), skin, 0.010, 0.006, rough=0.5); q.add(cone(x, y, z, (0.388 + u * 1.15, 0.090, 0.248), (0.388 + u * 1.2, 0.040, 0.285), 0.019, 0.003), '#f4fbff', 0.004, 0.003, rough=0.2)
        return q
    B.bone('armL', (0.265, 0.53, -0.01), 'body').bone('foreL', (0.385, 0.34, 0.015), 'armL')
    B.part('armL', arm, (0.13, 0.01, -0.16), (0.54, 0.66, 0.31), soft('armL', ('foreL', lambda x, y, z: sstep(0.42, 0.28, y))), 800, mirror=True)

    def foot(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; q.add(smax(ellip(x, y, z, (0.150, 0.040, 0.115), (0.100, 0.066, 0.140)), -y, 0.01), skin, rough=0.5)
        for u in (-0.056, 0.0, 0.056): q.add(smax(ball(x, y, z, (0.150 + u, 0.040, 0.225), 0.036), -y, 0.006), skin, 0.010, 0.006, rough=0.5); q.add(cone(x, y, z, (0.150 + u, 0.040, 0.250), (0.150 + u * 1.1, 0.018, 0.298), 0.018, 0.003), '#f4fbff', 0.004, 0.003, rough=0.2)
        return q
    B.bone('legL', (0.14, 0.12, 0), 'body').part('legL', foot, (0.03, -0.02, -0.05), (0.27, 0.13, 0.32), 'legL', 230, mirror=True, uv=0.9)

    def crystals(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z
        for bx, by, bz, dx, dy, dz, ln, r, tw in ((0.0, 0.66, -0.20, 0.0, 0.62, -0.78, 0.26, 0.066, 0.2), (0.125, 0.58, -0.205, 0.42, 0.55, -0.72, 0.20, 0.054, 0.6), (-0.130, 0.60, -0.200, -0.46, 0.60, -0.66, 0.21, 0.056, 0.1), (0.060, 0.48, -0.245, 0.15, 0.30, -0.94, 0.16, 0.046, 0.9), (-0.075, 0.46, -0.245, -0.22, 0.25, -0.94, 0.17, 0.048, 0.4), (0.205, 0.68, -0.115, 0.70, 0.62, -0.35, 0.13, 0.038, 0.3), (-0.205, 0.68, -0.115, -0.70, 0.62, -0.35, 0.14, 0.038, 0.7)):
            v = np.array([dx, dy, dz]); v /= np.linalg.norm(v); s = np.cross(v, [1.0, 0.1, 0]); s /= np.linalg.norm(s); t = np.cross(v, s); X = [x - bx, y - by, z - bz]; u, a, b = [X[0] * w[0] + X[1] * w[1] + X[2] * w[2] for w in (v, s, t)]
            ph = np.arctan2(b, a) + tw; k = math.pi / 3; ro = np.hypot(a, b) * np.cos(np.mod(ph, k) - k / 2); d = np.maximum(np.maximum(ro - r, (ro - r + (u - ln * 0.62) * r / (ln * 0.38)) * 0.86), -u - 0.05) - 0.003
            q.add(d, ice, 0.002, 0.002, rough=0.06, glow=0.30); q.tint(sstep(ln * 0.35, ln, u) * (d < 0.01), '#eaffff'); q.tint(sstep(0.05, -0.03, u) * (d < 0.01) * 0.8, '#2f8fe8')
        return q
    B.part('ice', crystals, (-0.40, 0.36, -0.50), (0.40, 0.92, -0.04), soft('body', ('head', lambda x, y, z: (y - 0.4 * (z + 0.2) > 0.62).astype(F) * (np.abs(x) > 0.16))), 420, uv=0.9, blur=0.4)
    return B


# ---- Dragón: a stout volcano dragon with fire in its throat -----------------------------------------------------------
@creature('dragon', 'b')
def _():
    B = Body(ao=(0.44, 0.04, 0.16), light=0.18)
    red, deep, belly, horn_, flame = '#ee3d1c', '#8a1030', '#ffc552', '#ffe8bd', '#ff8a14'

    def scales(q, d, amp=0.006, size=0.052):
        a, b = cells(q.x, q.y, q.z, size, 9) if q.shade else (0, 1); near = np.abs(d) < 0.05; e = np.zeros(np.shape(q.x), F)
        if near.any(): a_, b_ = cells(q.x[near], q.y[near], q.z[near], size, 9); e[near] = np.clip((b_ - a_) * 1.6, 0, 1)
        return d - amp * np.sqrt(e), e

    def trunk(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; ax = np.abs(x)
        d = ellip(x, y, z, (0, 0.285, -0.045), (0.212, 0.235, 0.212)); d = smin(d, cone(x, y, z, (0, 0.42, -0.02), (0, 0.60, 0.0), 0.150, 0.125), 0.07); d = smin(d, ellip(ax, y, z, (0.165, 0.150, 0.0), (0.095, 0.125, 0.130)), 0.04)
        d, e = scales(q, d); w = sstep(0.150, 0.125, np.hypot(x, 0.0) + 0.10 * np.maximum(0, y - 0.42)) * (z > 0.02); g = np.abs(np.mod(y + 0.02, 0.062) - 0.031)
        d = np.where(w > 0, d - 0.012 * w * (1 - np.exp(-((0.031 - g) / 0.007) ** 2)), d); q.add(d, red, rough=0.38)
        q.tint(sstep(0.35, 0.0, e) * 0.55 * (1 - w), deep); q.tint(sstep(-0.05, -0.20, z) * 0.5, deep); q.tint(w, belly, rough=0.42, glow=0.10); q.tint(w * np.exp(-((0.031 - g) / 0.010) ** 2), '#ff6a10', glow=0.8)
        for yy, zz, u, v in ((0.60, -0.118, 0.55, -0.83), (0.485, -0.205, 0.30, -0.95), (0.360, -0.250, 0.05, -1.0), (0.235, -0.245, -0.1, -1.0)): q.add(cone(x * 1.6, y, z, (0, yy, zz), (0, yy + u * 0.10, zz + v * 0.10), 0.046, 0.005), belly, 0.012, 0.008, rough=0.35)
        return q
    B.bone('body', (0, 0.12, -0.02)).bone('head', (0, 0.55, -0.01), 'body')
    B.part('trunk', trunk, (-0.31, 0.0, -0.40), (0.31, 0.73, 0.23), soft('body', ('head', lambda x, y, z: sstep(0.50, 0.64, y))), 1300, uv=1.0)
    ec = (0.122, 0.735, 0.128); er = 0.088

    def skull(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; ax = np.abs(x)
        d = ellip(x, y, z, (0, 0.700, 0.030), (0.205, 0.145, 0.172)); d = smin(d, ellip(x, y, z, (0, 0.655, 0.215), (0.148, 0.090, 0.165)), 0.05); d = smin(d, ellip(ax, y, z, (0.066, 0.708, 0.322), (0.042, 0.036, 0.040)), 0.03)
        d = smin(d, path(ax, y, z, [(0.040, 0.775, 0.215, 0.022), (0.130, 0.830, 0.165, 0.036), (0.215, 0.850, 0.055, 0.012)], 0.02), 0.03)
        d = smax(d, 0.612 + 0.045 * sstep(0.10, 0.0, z) * 0 - y + 0.10 * np.maximum(0, ax - 0.09), 0.012); d, e = scales(q, d, 0.005); q.add(d, red, rough=0.36); q.tint(sstep(0.35, 0.0, e) * 0.5, deep); q.tint(sstep(0.10, -0.12, z) * 0.45, deep)
        q.tint(sstep(0.632, 0.616, y), '#5a0a18'); q.tint(sstep(0.070, 0.048, np.abs(x)) * (z > 0.05) * sstep(0.70, 0.74, y) * 0.55, flame)
        q.cut(ball(ax, y, z, ec, er + 0.004), '#3a0414', 0.010); q.cut(ellip(ax, y, z, (0.070, 0.718, 0.362), (0.018, 0.014, 0.024)), '#ff7a10', 0.006, glow=0.9)
        q.add(cone(x, y, z, (0, 0.735, 0.262), (0, 0.830, 0.292), 0.036, 0.004), horn_, 0.010, 0.006, rough=0.3); q.tint(sstep(0.775, 0.825, y) * (z > 0.24) * (ax < 0.03), '#6a2a1c')
        q.add(path(ax, y, z, [(0.170, 0.665, 0.0, 0.040), (0.265, 0.690, -0.075, 0.028), (0.335, 0.735, -0.135, 0.004)], 0.02), horn_, 0.012, 0.006, rough=0.3)
        for yy, zz, v in ((0.835, 0.0, 0.0), (0.795, -0.095, -0.5)): q.add(cone(x * 1.6, y, z, (0, yy, zz), (0, yy + 0.09, zz - 0.05 + v * 0.06), 0.044, 0.005), belly, 0.012, 0.008, rough=0.35)
        return q
    B.part('skull', skull, (-0.36, 0.57, -0.22), (0.36, 0.96, 0.40), 'head', 1500, uv=1.15)
    T = [(math.sin(a * RAD) * 0.128, 0.618, 0.222 + math.cos(a * RAD) * 0.142, ln) for a, ln in ((-98, 0.036), (-70, 0.044), (-42, 0.068), (-14, 0.040), (14, 0.040), (42, 0.068), (70, 0.044), (98, 0.036))]

    def fangs(p):
        q = Clay(p)
        for a, b, c, ln in T: q.add(cone(q.x, q.y, q.z, (a, b + 0.012, c), (a * 1.05, b - ln, c + 0.008), 0.021, 0.003), '#fff6de', 0, rough=0.2)
        return q
    B.part('fangs', fangs, (-0.18, 0.52, 0.16), (0.18, 0.66, 0.41), 'head', 150, h=0.005)

    def jaw(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; d = ellip(x, y, z, (0, 0.590, 0.175), (0.132, 0.062, 0.182)); d = smin(d, ellip(x, y, z, (0, 0.585, 0.04), (0.150, 0.065, 0.10)), 0.03); d = smax(d, y - 0.602, 0.010); d, e = scales(q, d, 0.004)
        q.add(d, red, rough=0.38); q.tint(sstep(0.575, 0.555, y) * 0.8, belly); q.cut(smax(ellip(x, y, z, (0, 0.612, 0.165), (0.098, 0.034, 0.152)), 0.0 * x - 1, 0.004), '#ff7a10', 0.006, glow=1.0); q.add(ellip(x, y, z, (0, 0.588, 0.190), (0.048, 0.018, 0.105)), '#ffd84a', 0.008, 0.006, rough=0.3, glow=0.6)
        for a in (-60, -28, 28, 60): c, s = math.cos(a * RAD), math.sin(a * RAD); q.add(cone(x, y, z, (s * 0.108, 0.595, 0.180 + c * 0.150), (s * 0.112, 0.640, 0.180 + c * 0.156), 0.018, 0.003), '#fff6de', 0.003, 0.003, rough=0.2)
        return q
    B.bone('jaw', (0, 0.605, 0.0), 'head').part('jaw', jaw, (-0.20, 0.50, -0.08), (0.20, 0.67, 0.38), 'jaw', 520, uv=1.0)
    f, lo, hi = lid(ec, er, '#b5202a', 0.42, 27, th=0.024, rough=0.38); B.bone('eyeL', ec, 'head').bone('lidL', ec, 'head').part('lidL', f, lo, hi, 'lidL', 160, mirror=True)
    B.eye('eyeL', ec, er, seg=(14, 8), sclera='#fff3a0', iris='#9cf02a', size=0.64, ring='#2f8a10', pupil='#0a1404', psize=0.62, slit=True, glow=0.50, shade=0.32)
    H = curve([(0.108, 0.800, -0.045), (0.205, 0.872, -0.085), (0.282, 0.915, -0.175), (0.300, 0.975, -0.285)], 10)

    def horn(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; s = along(x, y, z, H); q.add(path(x, y, z, [(*t, w) for t, w in zip(H, np.interp(np.arange(11) / 10, [0, 0.5, 1], [0.060, 0.043, 0.005]))], 0.01) - 0.004 * np.abs(np.sin(s * 24)) * (s < 0.8), horn_, rough=0.32)
        if q.shade: q.tint(sstep(0.22, 0.0, s) * 0.8, '#b05a30'); q.tint(sstep(0.50, 1.0, s), '#4a1420'); q.tint((np.abs(np.sin(s * 24)) < 0.28) * 0.4 * (s < 0.7), '#a86a40')
        return q
    B.part('hornL', horn, (0.03, 0.71, -0.33), (0.36, 1.02, 0.04), 'head', 230, mirror=True, uv=0.9)
    sh, wr, tips = (0.110, 0.470, -0.175), (0.315, 0.790, -0.245), [(0.590, 0.745, -0.27), (0.585, 0.520, -0.25), (0.425, 0.335, -0.22)]

    def wing(p):
        q = Clay(p); x, y = q.x, q.y; zc = -0.175 - 0.075 * sstep(0.12, 0.34, x) + 0.05 * sstep(0.38, 0.60, x) + 0.018 * np.sin((y - 0.3) * 15) * sstep(0.75, 0.4, y)
        return membrane(q, [sh, wr, *tips, (0.115, 0.290, -0.19)], (0, 0, 0.07, 0.07, 0.055, 0), sh, wr, tips, zc, '#a3204a', '#ffa02e', red, horn_, 0.009, 0.044, 0.024)
    B.bone('wingL', sh, 'body').bone('tipL', wr, 'wingL').part('wingL', wing, (0.05, 0.25, -0.33), (0.65, 0.93, -0.08), soft('wingL', ('tipL', lambda x, y, z: sstep(0.27, 0.42, x))), 480, mirror=True, blur=0.4)

    def arm(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; q.add(path(x, y, z, [(0.165, 0.400, 0.055, 0.060), (0.262, 0.330, 0.105, 0.048), (0.248, 0.315, 0.195, 0.046)], 0.02), red, rough=0.4); q.add(ball(x, y, z, (0.246, 0.312, 0.225), 0.052), red, 0.02, rough=0.4)
        for u in (-0.036, 0.0, 0.036): q.add(cone(x, y, z, (0.246 + u, 0.315, 0.262), (0.246 + u * 1.4, 0.292, 0.325), 0.020, 0.003), horn_, 0.006, 0.004, rough=0.25)
        return q
    B.bone('armL', (0.155, 0.41, 0.05), 'body').part('armL', arm, (0.08, 0.24, -0.02), (0.34, 0.48, 0.34), 'armL', 220, mirror=True, uv=0.9)

    def foot(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; q.add(smax(ellip(x, y, z, (0.185, 0.045, 0.085), (0.082, 0.070, 0.125)), -y, 0.01), red, rough=0.4)
        for u in (-0.048, 0.0, 0.048): q.add(smax(cone(x, y, z, (0.185 + u, 0.040, 0.180), (0.185 + u * 1.25, 0.020, 0.262), 0.032, 0.004), -y, 0.004), horn_, 0.008, 0.005, rough=0.25)
        return q
    B.bone('legL', (0.175, 0.13, 0.0), 'body').part('legL', foot, (0.07, -0.02, -0.07), (0.30, 0.14, 0.28), 'legL', 170, mirror=True, uv=0.9)
    P = curve([(0, 0.145, -0.205), (0.110, 0.085, -0.335), (0.285, 0.085, -0.375), (0.430, 0.165, -0.300), (0.470, 0.300, -0.235)], 12)

    def tail(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; s = along(x, y, z, P); d = path(x, y, z, [(*t, w) for t, w in zip(P, np.linspace(0.092, 0.026, 13))], 0.02); d, e = scales(q, d, 0.005); q.add(d, red, rough=0.4); q.tint(sstep(0.35, 0.0, e) * 0.5, deep)
        for i in (2, 4, 6, 8, 10): c = np.array(P[i]); w = 0.092 - 0.0055 * i; q.add(cone(x, y, z, c + np.array([0, w * 0.7, 0]), c + np.array([0, w + 0.065, -0.02]), 0.032, 0.004), belly, 0.008, 0.006, rough=0.35)
        u, v, w = x - 0.478, y - 0.330, z + 0.222; q.add(smax(poly2(u, v, [(0.012, 0.225), (-0.030, 0.120), (-0.078, 0.150), (-0.080, 0.020), (0, -0.040), (0.080, 0.020), (0.098, 0.115), (0.052, 0.095)]) - 0.008, np.abs(w) - 0.028, 0.02), flame, 0.010, 0.006, rough=0.35, glow=0.55); q.tint(sstep(0.02, 0.16, v) * (s > 0.9), '#ffe04a')
        return q
    B.bone('t1', P[2], 'body').bone('t2', P[5], 't1').bone('t3', P[9], 't2').part('tail', tail, (-0.12, 0.0, -0.50), (0.60, 0.59, -0.10), chain(['t1', 't2', 't3'], P), 560)
    return B


# ---------------------------------------------------------------- meshing
class Field:
    """A piece's distance field on a grid: exact near the surface, coarse further away."""
    def __init__(s, a):
        h = s.h = a['h']; s.lo, hi = np.array(a['lo'], np.float64), np.array(a['hi'], np.float64); s.a = a
        n = [int(math.ceil((hi[i] - s.lo[i]) / h / 4)) * 4 + 1 for i in range(3)]; s.hi = s.lo + h * (np.array(n) - 1)
        ax = [(s.lo[i] + h * np.arange(n[i])).astype(F) for i in range(3)]
        sdf = lambda x, y, z: a['fn'](dict(x=x, y=y, z=z)).d.astype(F)
        X = np.meshgrid(*[v[::4] for v in ax], indexing='ij'); dc = sdf(*[v.ravel() for v in X]).reshape(X[0].shape)
        g = np.meshgrid(*[np.arange(m, dtype=F) / 4 for m in n], indexing='ij')
        d = map_coordinates(dc, [v.ravel() for v in g], order=1).reshape(n).astype(F)
        idx = np.nonzero(np.abs(d) < h * 6 + 0.02); vals = np.empty(len(idx[0]), F)
        for i in range(0, len(vals), 400000):
            sl = slice(i, i + 400000); vals[sl] = sdf(ax[0][idx[0][sl]], ax[1][idx[1][sl]], ax[2][idx[2][sl]])
        d[idx] = vals; s.d = s.close(d)

    def close(s, d):
        for i in range(3):
            for e in (0, -1):
                sl = [slice(None)] * 3; sl[i] = e; d[tuple(sl)] = np.maximum(d[tuple(sl)], s.h * 0.5)
        return d

    def at(s, p, out=False):
        q = map_coordinates(s.d, ((p - s.lo) / s.h).T, order=1, mode='nearest')
        if out: q = q + np.linalg.norm(np.maximum(0, np.maximum(s.lo - p, p - s.hi)), axis=1)
        return q

    def mesh(s, blur=0):
        from skimage.measure import marching_cubes
        d = s.close(gaussian_filter(np.clip(s.d, -6 * s.h, 6 * s.h), blur)) if blur else s.d
        v, f, _, _ = marching_cubes(d, 0.0, spacing=(s.h,) * 3); v = v.astype(F) + s.lo.astype(F)
        e = s.h * 1.2; nn = np.stack([s.at(v + np.eye(3)[i] * e) - s.at(v - np.eye(3)[i] * e) for i in range(3)], -1); nn /= np.linalg.norm(nn, axis=1, keepdims=True) + 1e-9
        fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
        if np.sum(fn * nn[f[:, 0]]) < 0: f = f[:, ::-1]
        return shells(v, f, nn, 0.02)


def sculpt(name, low=False):
    """A creature's pieces: high-poly mesh with colour + finish per vertex; with `low`, also the smoothed one to decimate."""
    B = CREATURES[name]['make'](); L = B.look
    fields = [Field(a) for a in B.parts]; balls = [(e['c'] * np.array([sg, 1, 1]), e['r']) for e in B.eyes for sg in ((1, -1) if e['mirror'] else (1,))]
    ys = [fl.lo[1] for fl in fields] + [0.0]; y0, y1 = 0.0, max(fl.hi[1] for fl in fields)

    def everything(p):
        d = np.full(len(p), 9.0)
        for fl in fields:
            if not fl.a['ao']: continue
            d = np.minimum(d, fl.at(p, True))
            if fl.a['mirror']: d = np.minimum(d, fl.at(p * np.array([-1, 1, 1]), True))
        for c, r in balls: d = np.minimum(d, np.linalg.norm(p - c, axis=1) - r)
        return d
    out = []
    for fl in fields:
        v, f, nn = fl.mesh(); occ = tot = 0; w = 1.0
        for s in (0.014, 0.03, 0.06, 0.11, 0.19):
            q = v + nn * s; dq = everything(q)
            if L['floor']: dq = np.minimum(dq, np.maximum(q[:, 1], 0) + 0.3 * s)
            occ = occ + w * np.clip(1 - dq / s, 0, 1); tot += w; w *= 0.88
        ao = np.clip(1.04 - 1.15 * occ / tot, 0, 1)
        edge = np.clip(np.maximum(1 + fl.at(v - nn * 0.018) / 0.018, 0.8 * (1 + fl.at(v - nn * 0.04) / 0.04)) * 1.25 - 0.12, 0, 1)
        cav = np.clip(1 - fl.at(v + nn * 0.016) / 0.016, 0, 1)
        p = dict(x=v[:, 0], y=v[:, 1], z=v[:, 2], nx=nn[:, 0], ny=nn[:, 1], nz=nn[:, 2], ao=ao, edge=edge, cav=cav)
        c = fl.a['fn'](p).c; g = c[:, 3:4]; col = c[:, :3]
        col = col * (1 + L['light'] * np.clip(0.75 * nn[:, 1] + 0.35 * nn[:, 2] - 0.05, -1, 1))[:, None]                # painted light from above
        col = mix(col, np.minimum(1, col * 1.25 + 0.16), edge * L['edge']); col = col * (1 - L['cav'] * cav)[:, None]
        lit = occlude(col, ao, L['ao']); col = lit * (1 - 0.65 * g) + col * 0.65 * g                                      # glowing parts keep their light
        r = dict(a=fl.a, v=v, f=f.astype(np.int32), col=np.clip(col, 0, 1).astype(F), msk=np.clip(c[:, 3:], 0, 1).astype(F))
        if low: lv, lf, _ = fl.mesh(fl.a['blur']); r.update(lv=lv, lf=lf.astype(np.int32))
        out.append(r)
    return B, out


def eye_mesh(e):
    """The front of an eyeball, with its texture coordinates (-1..1)."""
    nu, nv = e['seg']; v, uv, f = [(0, 0, 1)], [(0, 0)], []
    for j in range(1, nv + 1):
        t = CAP * j / nv
        for i in range(nu):
            a = 2 * math.pi * i / nu; v.append((math.sin(t) * math.cos(a), math.sin(t) * math.sin(a), math.cos(t))); uv.append((math.cos(a) * j / nv, math.sin(a) * j / nv))
    for i in range(nu):
        k = (i + 1) % nu; f.append((0, 1 + i, 1 + k))
        for j in range(nv - 1):
            a, b = 1 + j * nu + i, 1 + j * nu + k; f += [(a, a + nu, b + nu), (a, b + nu, b)]
    return np.array(v), np.array(uv), np.array(f, np.int32)


# ---------------------------------------------------------------- Blender: decimate, unwrap, bake
def bl_mat(kind, layer='Col', image=None):
    import bpy
    m = bpy.data.materials.new('m'); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial'); a = nt.nodes.new('ShaderNodeVertexColor'); a.layer_name = layer
    if kind == 'emit':
        em = nt.nodes.new('ShaderNodeEmission'); nt.links.new(em.outputs[0], out.inputs[0]); nt.links.new(a.outputs[0], em.inputs[0])
    if image is not None:
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = image; nt.nodes.active = t
    return m


def layers(ob, **cols):
    for k, c in cols.items():
        at = ob.data.color_attributes.new(k, 'FLOAT_COLOR', 'POINT'); at.data.foreach_set('color', np.concatenate([c, np.ones((len(c), 1), F)], 1).astype(F).ravel())


def grab(me):
    co = np.empty(len(me.vertices) * 3, F); me.vertices.foreach_get('co', co)
    vi = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', vi)
    return from_bl(co.reshape(-1, 3)), vi.reshape(-1, 3)


def unwrap(vs, fs, eyes, px):
    """Lay the pieces and the eyes' squares (sides in texels) out on a square tile with xatlas: few, large charts. Returns the
    uv of every face corner, and the corners (-1,-1), (1,-1), (-1,1) of each eye's square."""
    import xatlas
    area = sum(np.linalg.norm(np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]), axis=1).sum() / 2 for v, f in zip(vs, fs)); free = px * px - sum((n + 4) ** 2 for n in eyes)
    c = xatlas.ChartOptions(); c.max_iterations = 4; c.normal_deviation_weight = 1.0; c.straightness_weight = 4.0; c.normal_seam_weight = 0.5; c.max_cost = 5.0
    for fill in np.arange(0.84, 0.30, -0.03):                                                       # the largest scale at which everything still fits the tile
        at = xatlas.Atlas(); p = xatlas.PackOptions(); p.padding = 2; p.bruteForce = True; p.texels_per_unit = tpu = math.sqrt(free * fill / area); p.resolution = px
        for v, f in zip(vs, fs): at.add_mesh(v.astype(F), f.astype(np.uint32))
        for n in eyes: at.add_mesh(np.array([[0, 0, 0], [n, 0, 0], [n, n, 0], [0, n, 0]], F) / tpu, np.array([[0, 1, 2], [0, 2, 3]], np.uint32))
        at.generate(c, p)
        if at.atlas_count == 1: break
    out = []
    for i in range(len(vs) + len(eyes)):
        m, idx, uv = at[i]; uv = np.stack([uv[:, 0], 1 - uv[:, 1]], -1)
        out.append(uv[idx].reshape(-1, 2) if i < len(vs) else uv[[int(np.nonzero(m == k)[0][0]) for k in (0, 1, 3)]])
    print(f'   {at.chart_count} charts, {tpu:.0f} texels per unit, {fill:.0%} covered'); return np.concatenate(out[:len(vs)]), out[len(vs):]


def bake(name):
    import bpy
    from PIL import Image
    os.makedirs(CACHE, exist_ok=True); B, pcs = sculpt(name, True); names = list(B.bones); px = PX[CREATURES[name]['sheet']]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = 4; sc.cycles.device = 'CPU'
    # decimate every piece, then lay them out far apart, so no ray of the bake meets a neighbour
    LV, LF, PI, HV, HF, HC, HM = [], [], [], [], [], [], []; nl = nh = 0
    for i, r in enumerate(pcs):
        ob = bl_object('p', r['lv'], r['lf']); md = ob.modifiers.new('d', 'DECIMATE'); md.ratio = min(1, r['a']['tris'] / len(r['lf']))
        me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get())); v, f = grab(me); bpy.data.objects.remove(ob)
        off = np.array([i * 3.0, 0, 0], F); LV.append(v + off); LF.append(f + nl); PI.append(np.full(len(v), i)); nl += len(v)
        HV.append(r['v'] + off); HF.append(r['f'] + nh); HC.append(r['col']); HM.append(r['msk']); nh += len(r['v'])
    LV, LF, PI = np.concatenate(LV), np.concatenate(LF).astype(np.int32), np.concatenate(PI); off = np.stack([PI * 3.0, 0 * PI, 0 * PI], -1).astype(F)
    hi = bl_object('high', np.concatenate(HV), np.concatenate(HF).astype(np.int32)); layers(hi, Col=np.concatenate(HC), Msk=np.concatenate(HM))
    low = bl_object('low', LV, LF); me = low.data; assert len(me.vertices) == len(LV)
    uv, eyes = unwrap([(LV[PI == i] - off[PI == i]) * r['a']['uv'] for i, r in enumerate(pcs)], [LF[PI[LF[:, 0]] == i] - np.argmax(PI == i) for i in range(len(pcs))], [EYE[CREATURES[name]['sheet']] * e['cell'] for e in B.eyes], px)
    me.uv_layers.new(name='uv').data.foreach_set('uv', uv.astype(F).ravel()); bpy.context.view_layer.objects.active = low
    res = px * 2; img = bpy.data.images.new('bake', res, res, alpha=False, float_buffer=True); img.colorspace_settings.name = 'Non-Color'
    low.data.materials.clear(); low.data.materials.append(bl_mat('none', image=img)); hi.select_set(True); low.select_set(True); bpy.context.view_layer.objects.active = low
    for kind, layer in (('c', 'Col'), ('m', 'Msk'), ('n', None)):
        hi.data.materials.clear(); hi.data.materials.append(bl_mat('emit', layer or 'Col'))
        bpy.ops.object.bake(type='NORMAL' if kind == 'n' else 'EMIT', use_selected_to_active=True, cage_extrusion=0.022, max_ray_distance=0.06, margin=14, use_clear=True)
        a = np.empty(res * res * 4, F); img.pixels.foreach_get(a); a = np.clip(a.reshape(res, res, 4)[::-1, :, :3], 0, 1)
        tile = Image.fromarray((a * 255 + 0.5).astype(np.uint8)).resize((px, px), Image.LANCZOS)
        for e, (o, ex, ey) in zip(B.eyes, eyes if kind != 'n' else ()):                                # paint each eye into its square
            x0, y0 = [int(math.floor(min(o[i], ex[i], ey[i]) * px + 0.01)) for i in (0, 1)]; n = int(round(np.linalg.norm(ex - o) * px)); g = (np.arange(4 * n) + 0.5) / (4 * px)
            P = np.stack(np.meshgrid(x0 / px + g, y0 / px + g[::-1]), -1) - o; u, v = [(P @ (t - o)) / ((t - o) @ (t - o)) * 2 - 1 for t in (ex, ey)]; q = eye_paint(u * 1.06, v * 1.06, **e['paint'])
            tile.paste(Image.fromarray(((q[..., :3] if kind == 'c' else q[..., 3:]) * 255 + 0.5).astype(np.uint8)).resize((n, n), Image.LANCZOS), (x0, px - y0 - n))
        tile.save(os.path.join(CACHE, f'{name}_{kind}.png'))
    vi = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', vi); uv = np.empty(len(vi) * 2, F); me.uv_layers.active.data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    nr = np.empty(len(me.vertices) * 3, F); me.vertices.foreach_get('normal', nr); nr = from_bl(nr.reshape(-1, 3))
    uq, first, inv = np.unique(np.concatenate([vi[:, None], np.round(uv * 65535).astype(np.int64)], 1), axis=0, return_index=True, return_inverse=True)
    pos, nrm, tex, part, idx = (LV - off)[vi[first]], nr[vi[first]], uv[first], PI[vi[first]], inv.reshape(-1, 3)
    # skin: the two strongest bones of each vertex
    J, W = np.zeros((len(pos), 2), np.uint8), np.zeros(len(pos), F)
    for i, r in enumerate(pcs):
        m = part == i; sk = r['a']['skin']; ws = [(sk, np.ones(m.sum()))] if isinstance(sk, str) else sk(*pos[m].T)
        w = np.stack([x[1] for x in ws], -1); o = np.argsort(-w, 1); t = np.arange(len(w)); ids = np.array([names.index(x[0]) for x in ws])
        a, b = o[:, 0], (o[:, 1] if w.shape[1] > 1 else o[:, 0]); wa, wb = w[t, a], (w[t, b] if w.shape[1] > 1 else 0 * w[t, a])
        J[m] = np.stack([ids[a], ids[b]], -1); W[m] = wb / np.maximum(wa + wb, 1e-6)
    # mirrored pieces and eyeballs
    mb = [names.index(n) for n in names]; allb = names[:]
    for n in names:
        if n.endswith('L'): allb.append(n[:-1] + 'R')
    swap = np.array([allb.index(n[:-1] + 'R') if n.endswith('L') else i for i, n in enumerate(names)])
    P, N, T, JJ, WW, I = [pos], [nrm], [tex], [J], [W], [idx]; nv = len(pos)
    for i, r in enumerate(pcs):
        if not r['a']['mirror']: continue
        m = np.nonzero(part == i)[0]; to = np.full(len(pos), -1); to[m] = np.arange(len(m)) + nv; fl = idx[part[idx[:, 0]] == i]
        P.append(pos[m] * np.array([-1, 1, 1])); N.append(nrm[m] * np.array([-1, 1, 1])); T.append(tex[m]); JJ.append(swap[J[m]].astype(np.uint8)); WW.append(W[m]); I.append(to[fl][:, ::-1]); nv += len(m)
    for e, (o, ex, ey) in zip(B.eyes, eyes):
        v, u, f = eye_mesh(e); u = o + (u[:, :1] / 1.06 * 0.5 + 0.5) * (ex - o) + (u[:, 1:] / 1.06 * 0.5 + 0.5) * (ey - o)
        for sg in ((1, -1) if e['mirror'] else (1,)):
            b = names.index(e['bone']); b = swap[b] if sg < 0 else b
            P.append(v * e['r'] + e['c'] * np.array([sg, 1, 1])); N.append(v); T.append(u)
            JJ.append(np.full((len(v), 2), b, np.uint8)); WW.append(np.zeros(len(v))); I.append(f + nv); nv += len(v)
    bones = []
    for n in allb:
        src = n if n in B.bones else n[:-1] + 'L'; pa, c = B.bones[src]
        if src != n: c = (-c[0], c[1], c[2]); pa = (pa[:-1] + 'R') if pa and pa.endswith('L') else pa
        bones.append([n, allb.index(pa) if pa else -1, *[round(t, 4) for t in c]])
    np.savez(os.path.join(CACHE, name + '.npz'), pos=np.concatenate(P).astype(F), nrm=np.concatenate(N).astype(F), uv=np.concatenate(T).astype(F), idx=np.concatenate(I).astype(np.uint16), bone=np.concatenate(JJ), wt=np.concatenate(WW).astype(F), bones=json.dumps(bones))
    print(f'{name}: high {nh} verts → {len(np.concatenate(I))} tris, {nv} verts, {len(bones)} bones')


# ---------------------------------------------------------------- pack: atlases + geometry module
PX = {'e': 340, 'b': 512}           # texture tile of an enemy, of a boss
EYE = {'e': 72, 'b': 96}            # side of an eye's square in it


def squeeze(pos, uv, idx, nrm, bone=None, wt=None):
    """One mesh as bytes that compress well: triangles in an order where neighbours follow each other, vertices in order of
    first use, and every number as the difference from the one before (low bytes first, then high bytes)."""
    V, L = len(pos), idx.tolist(); at = [[] for _ in range(V)]
    for t, tri in enumerate(L):
        for w in tri: at[w].append(t)
    q = np.round((pos - pos.min(0)) / np.maximum(pos.max(0) - pos.min(0), 1e-9) * 4095).astype(int)
    seeds = iter(np.lexsort(((q >> 9)[idx[:, 0]]).T).tolist()); used = [False] * len(L); recent, order, codes = [], [], []; num = {}
    for _ in L:
        near = {w: k for k, w in enumerate(recent[-14:])}; cand = {t for w in near for t in at[w] if not used[t]}
        best = max(cand, key=lambda t: (sum(w in near for w in L[t]), sum(near.get(w, -1) for w in L[t]), -t)) if cand else next(t for t in seeds if not used[t])
        used[best] = True
        for w in L[best]:   # 0: a vertex not seen yet; n: the one n places back
            if w in num: codes.append(len(num) - num[w])
            else: num[w] = len(num); order.append(w); codes.append(0)
            if w in recent: recent.remove(w)
            recent.append(w)
    split = lambda a: (np.asarray(a) & 255).astype('u1').tobytes() + (np.asarray(a) >> 8).astype('u1').tobytes()
    def track(a, bits):
        half = 1 << bits - 1; d = (np.diff(a, prepend=0) + half) % (2 * half) - half; return split(np.where(d >= 0, d * 2, -d * 2 - 1))
    n = nrm[order] / np.abs(nrm[order]).sum(1, keepdims=True); fold = (1 - np.abs(n[:, 1::-1])) * np.where(n[:, :2] >= 0, 1, -1)   # normals as octahedral pairs
    o = np.round(np.where(n[:, 2:] < 0, fold, n[:, :2]) * 127).astype(int)
    out = split(codes) + b''.join(track(q[order][:, k], 12) for k in range(3)) + b''.join(track(np.round(np.clip(uv[order][:, k], 0, 1) * 8191).astype(int), 13) for k in range(2))
    out += b''.join((np.diff(o[:, k], prepend=0) & 255).astype('u1').tobytes() for k in range(2))
    if bone is not None: out += b''.join(bone[order][:, k].astype('u1').tobytes() for k in range(2)) + np.round(wt[order] * 255).astype('u1').tobytes()   # a creature: two bones and the second one's weight
    return out, len(order)


def pack():
    from PIL import Image
    os.makedirs(OUT, exist_ok=True); W, H = 2048, 1024
    A = {k: Image.new('RGB', (W, H), (128, 128, 255) if k == 'n' else (0, 0, 0)) for k in 'cnm'}; objs, blob, at = {}, bytearray(), {'b': 0, 'e': 0}
    for n, c in CREATURES.items():
        if not os.path.exists(os.path.join(CACHE, n + '.npz')): print('missing', n); continue
        s = c['sheet']; px, i = PX[s], at[s]; at[s] += 1
        cx, cy = (i % 2 * 512, i // 2 * 512) if s == 'b' else (1024 + i % 3 * 341, i // 3 * 341)
        for k in 'cnm': A[k].paste(Image.open(os.path.join(CACHE, f'{n}_{k}.png')), (cx, cy))
        g = np.load(os.path.join(CACHE, n + '.npz')); uv = np.stack([(cx + g['uv'][:, 0] * px) / W, 1 - (cy + px) / H + g['uv'][:, 1] * px / H], -1); lo, hi = g['pos'].min(0), g['pos'].max(0)
        data, v = squeeze(g['pos'], uv, g['idx'].reshape(-1, 3), g['nrm'], g['bone'].reshape(-1, 2), g['wt'].reshape(-1))
        objs[n] = dict(v=v, i=len(g['idx']) * 3, at=len(blob), lo=[round(float(t), 5) for t in lo], hi=[round(float(t), 5) for t in hi], bones=json.loads(str(g['bones'])))
        blob += data
    bleed(A['c']).save(os.path.join(OUT, 'enemies-color.webp'), quality=88, method=6); A['n'].save(os.path.join(OUT, 'enemies-normal.webp'), quality=86, method=6)
    A['m'].resize((W // 2, H // 2), Image.LANCZOS).save(os.path.join(OUT, 'enemies-finish.webp'), quality=88, method=6)
    with open(os.path.join(OUT, 'enemy-kit.js'), 'w') as fh:
        fh.write('// Generated by tools/enemy_kit.py: the enemies\' geometry (packed by squeeze(), unpacked by js/enemies3d.js) and bones\n// [name, parent, x, y, z]. Do not edit.\n')
        fh.write('export const OBJS = ' + json.dumps(objs, separators=(',', ':')) + ';\nexport const DATA = \'' + base64.b64encode(bytes(blob)).decode() + '\';\n')
    for fn in sorted(os.listdir(OUT)):
        if fn.startswith('enem'): print(fn, os.path.getsize(os.path.join(OUT, fn)) // 1024, 'KB')


# ---------------------------------------------------------------- preview render
def preview(out, names, res=(1000, 500)):
    """Each creature as the game's camera sees it (from above, leaning back), and turned a little."""
    import bpy
    from mathutils import Vector, Euler
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = 8; sc.cycles.max_bounces = 3; sc.cycles.use_denoising = True; sc.render.resolution_x, sc.render.resolution_y = res; sc.view_settings.view_transform = 'Standard'
    m = bpy.data.materials.new('p'); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']
    a = nt.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'Col'; gm = nt.nodes.new('ShaderNodeGamma'); gm.inputs[1].default_value = 2.2; nt.links.new(a.outputs[0], gm.inputs[0]); nt.links.new(gm.outputs[0], b.inputs['Base Color'])
    k = nt.nodes.new('ShaderNodeVertexColor'); k.layer_name = 'Msk'; sp = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(k.outputs[0], sp.inputs[0]); nt.links.new(sp.outputs[1], b.inputs['Roughness']); nt.links.new(sp.outputs[2], b.inputs['Metallic'])
    nt.links.new(gm.outputs[0], b.inputs['Emission Color']); mu = nt.nodes.new('ShaderNodeMath'); mu.operation = 'MULTIPLY'; mu.inputs[1].default_value = 1.5; nt.links.new(sp.outputs[0], mu.inputs[0]); nt.links.new(mu.outputs[0], b.inputs['Emission Strength'])
    x = 0.0; step = 1.25
    for n in names:
        B, pcs = sculpt(n); obs = []
        for r in pcs:
            for sg in ((1, -1) if r['a']['mirror'] else (1,)):
                ob = bl_object(n, r['v'] * np.array([sg, 1, 1], F), r['f'] if sg > 0 else r['f'][:, ::-1]); layers(ob, Col=r['col'], Msk=r['msk']); ob.data.materials.append(m); obs.append(ob)
        for e in B.eyes:
            v, uv, f = eye_mesh(dict(e, seg=(96, 60))); q = eye_paint(uv[:, 0], uv[:, 1], **e['paint'])
            for sg in ((1, -1) if e['mirror'] else (1,)):
                ob = bl_object(n, (v * e['r'] + e['c'] * np.array([sg, 1, 1])).astype(F), f); layers(ob, Col=q[:, :3], Msk=q[:, 3:]); ob.data.materials.append(m); obs.append(ob)
        for yaw in (0, 38):
            root = bpy.data.objects.new('r', None); bpy.context.collection.objects.link(root); root.location = (x, 0, 0 if B.look['floor'] else 0.12)
            lean = bpy.data.objects.new('l', None); bpy.context.collection.objects.link(lean); lean.parent = root; lean.rotation_euler = Euler((-0.30, 0, 0)); turn = bpy.data.objects.new('t', None); bpy.context.collection.objects.link(turn); turn.parent = lean; turn.rotation_euler = Euler((0, 0, yaw * RAD))
            for o in obs: c = o.copy(); bpy.context.collection.objects.link(c); c.parent = turn
            x += step
        for o in obs: bpy.data.objects.remove(o)
    bpy.ops.mesh.primitive_plane_add(size=40); g = bpy.context.object; gmt = bpy.data.materials.new('g'); gmt.use_nodes = True; gmt.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.12, 0.26, 0.06, 1); g.data.materials.append(gmt)
    s = bpy.data.lights.new('s', 'SUN'); s.energy = 3.4; s.color = (1, 0.9, 0.76); s.angle = 0.05; so = bpy.data.objects.new('s', s); so.rotation_euler = Vector((0.42, 0.30, -0.80)).to_track_quat('-Z', 'Y').to_euler(); bpy.context.collection.objects.link(so)
    wd = bpy.data.worlds.new('w'); wd.use_nodes = True; bg = wd.node_tree.nodes['Background']; bg.inputs[0].default_value = (0.62, 0.72, 0.85, 1); bg.inputs[1].default_value = 0.8; sc.world = wd
    cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.ortho_scale = max(x, 1.12 * res[0] / res[1]); co = bpy.data.objects.new('c', cam); bpy.context.collection.objects.link(co); sc.camera = co
    e = 54 * RAD; mid = Vector(((x - step) / 2, 0, 0.46)); co.location = mid + Vector((0, -math.cos(e), math.sin(e))) * 9; co.rotation_euler = (mid - co.location).to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = out; bpy.ops.render.render(write_still=True)


if __name__ == '__main__':
    cmd, args = (sys.argv[1] if len(sys.argv) > 1 else 'names'), sys.argv[2:]
    if cmd == 'names': print(' '.join(CREATURES))
    elif cmd == 'preview': preview(args[0], args[1:])
    elif cmd == 'bake':
        for n in args: bake(n)
    elif cmd == 'pack': pack()
