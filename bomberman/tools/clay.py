"""Bomblast · clay: the sculptor's workshop behind bomber_kit.py and enemy_kit.py.

A character is a set of clay-like pieces (signed-distance fields in numpy, with the helpers of forest_kit.py) hung on
a few bones: body, eyeballs, eyelids, jaw, wings, tails... The pieces are meshed at high resolution; Blender (bpy,
headless: `pip install bpy scikit-image scipy pillow xatlas`) decimates and bakes them: colour with ambient
occlusion, tangent normals, and a finish map (glow, roughness, metal). No external assets.

  python3 <kit>.py preview out.png name [name...]    quick Cycles render of the high-poly sculpts (YAWS=0,38,180)
  python3 <kit>.py bake name [name...]               low-poly + textures into $CAST_CACHE (one process each)
  python3 <kit>.py pack                              atlas + geometry + bones into ../models/ (what the game loads)
  python3 <kit>.py names

Model space: x right, y up, z toward the camera; feet at y = 0 (floaters are lifted by the game); a character is about
0.8 wide and faces +z. Its left side is +x: pieces and bones named ...L are mirrored into ...R.
"""
import base64, json, math, os, sys
import numpy as np
from scipy.ndimage import map_coordinates, gaussian_filter
from forest_kit import (F, noise, fbm, cells, sstep, smin, smax, box, ball, ellip, cone, torus, poly2, hexc, ramp, mix, occlude,
                        to_bl, from_bl, bl_object, bleed, shells)

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.environ.get('CAST_CACHE', os.path.join(HERE, '.cache'))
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


def eye_paint(u, v, sclera='#fff6e4', iris='#16122a', size=0.42, ring=None, pupil=None, psize=0.5, slit=False, glow=0.0, veins=0, shade=0.42, spark=1.0, hl=0.26, fibres=0.0, lit=0.0, **_):
    """An eyeball seen from the front: u, v in -1..1 (its rim at radius 1). Returns colour + finish."""
    r = np.hypot(u, v); th = np.arctan2(v, u)
    c = np.empty((*u.shape, 6), F); c[..., :3] = hexc(sclera); c[..., 3], c[..., 4], c[..., 5] = 0, 0.10, 0      # lit: the white of the eye shines a little too, so it reads from afar
    if veins:
        w = noise(np.cos(th) * 2.2 + r * 0.5, np.sin(th) * 2.2 - r * 0.3, r * 0.7, 2.6, 5) + 0.35 * noise(u * 1.0, v * 1.0, 0 * u, 6, 9)
        c[..., :3] = mix(c[..., :3], '#c81e2e', (1 - sstep(0, 0.10, np.abs(w))) * sstep(size + 0.06, 0.95, r) * veins)
    c[..., :3] *= (1 - 0.42 * sstep(0.45, 1.05, r))[..., None]
    aa = 0.03; m = 1 - sstep(size - aa, size + aa, r); base = hexc(iris) * np.ones_like(c[..., :3])
    if fibres:
        base = base * (1 + fibres * 0.55 * noise(np.cos(th) * 5, np.sin(th) * 5, 0 * r, 2.4, 3)[..., None])
        base = mix(base, '#fff6a0', 0.75 * sstep(size * 0.95, size * 0.35, r) * fibres)
    c[..., :3] = mix(c[..., :3], base, m); c[..., 3] = glow * m + lit * (1 - m)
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
PX = {'e': 340, 'b': 512, 'h': 512}   # texture tile of an enemy, of a boss, of a bomber
EYE = {'e': 72, 'b': 96, 'h': 96}     # side of an eye's square in it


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


def pack(prefix, kit, spots, W, H, note):
    """Every baked tile into one atlas (spots: name -> its corner), and the geometry and bones into a module."""
    from PIL import Image
    os.makedirs(OUT, exist_ok=True)
    A = {k: Image.new('RGB', (W, H), (128, 128, 255) if k == 'n' else (0, 0, 0)) for k in 'cnm'}; objs, blob = {}, bytearray()
    for n, (cx, cy) in spots.items():
        if not os.path.exists(os.path.join(CACHE, n + '.npz')): print('missing', n); continue
        px = PX[CREATURES[n]['sheet']]
        for k in 'cnm': A[k].paste(Image.open(os.path.join(CACHE, f'{n}_{k}.png')), (cx, cy))
        g = np.load(os.path.join(CACHE, n + '.npz')); uv = np.stack([(cx + g['uv'][:, 0] * px) / W, 1 - (cy + px) / H + g['uv'][:, 1] * px / H], -1); lo, hi = g['pos'].min(0), g['pos'].max(0)
        data, v = squeeze(g['pos'], uv, g['idx'].reshape(-1, 3), g['nrm'], g['bone'].reshape(-1, 2), g['wt'].reshape(-1))
        objs[n] = dict(v=v, i=len(g['idx']) * 3, at=len(blob), lo=[round(float(t), 5) for t in lo], hi=[round(float(t), 5) for t in hi], bones=json.loads(str(g['bones'])), **CREATURES[n].get('data', {}))
        blob += data
    bleed(A['c']).save(os.path.join(OUT, prefix + '-color.webp'), quality=88, method=6); A['n'].save(os.path.join(OUT, prefix + '-normal.webp'), quality=86, method=6)
    A['m'].resize((W // 2, H // 2), Image.LANCZOS).save(os.path.join(OUT, prefix + '-finish.webp'), quality=88, method=6)
    with open(os.path.join(OUT, kit), 'w') as fh:
        fh.write(note)
        fh.write('export const OBJS = ' + json.dumps(objs, separators=(',', ':')) + ';\nexport const DATA = \'' + base64.b64encode(bytes(blob)).decode() + '\';\n')
    for fn in sorted(os.listdir(OUT)):
        if fn.startswith(prefix) or fn == kit: print(fn, os.path.getsize(os.path.join(OUT, fn)) // 1024, 'KB')


# ---------------------------------------------------------------- preview render
def preview(out, names, yaws=(0, 38), width=None):
    """Each creature as the game's camera sees it (from above, leaning back), and turned a little."""
    import bpy
    from mathutils import Vector, Euler
    step = 1.25; span = step * len(yaws) * len(names); res = (width or min(1600, int(260 * span)), 0); res = (res[0], int(res[0] / span * 1.75))
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = 8; sc.cycles.max_bounces = 3; sc.cycles.use_denoising = True; sc.render.resolution_x, sc.render.resolution_y = res; sc.view_settings.view_transform = 'Standard'
    m = bpy.data.materials.new('p'); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']
    a = nt.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'Col'; gm = nt.nodes.new('ShaderNodeGamma'); gm.inputs[1].default_value = 2.2; nt.links.new(a.outputs[0], gm.inputs[0]); nt.links.new(gm.outputs[0], b.inputs['Base Color'])
    k = nt.nodes.new('ShaderNodeVertexColor'); k.layer_name = 'Msk'; sp = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(k.outputs[0], sp.inputs[0]); nt.links.new(sp.outputs[1], b.inputs['Roughness']); nt.links.new(sp.outputs[2], b.inputs['Metallic'])
    nt.links.new(gm.outputs[0], b.inputs['Emission Color']); mu = nt.nodes.new('ShaderNodeMath'); mu.operation = 'MULTIPLY'; mu.inputs[1].default_value = 1.5; nt.links.new(sp.outputs[0], mu.inputs[0]); nt.links.new(mu.outputs[0], b.inputs['Emission Strength'])
    x = 0.0
    for n in names:
        B, pcs = sculpt(n); obs = []
        for r in pcs:
            for sg in ((1, -1) if r['a']['mirror'] else (1,)):
                ob = bl_object(n, r['v'] * np.array([sg, 1, 1], F), r['f'] if sg > 0 else r['f'][:, ::-1]); layers(ob, Col=r['col'], Msk=r['msk']); ob.data.materials.append(m); obs.append(ob)
        for e in B.eyes:
            v, uv, f = eye_mesh(dict(e, seg=(96, 60))); q = eye_paint(uv[:, 0], uv[:, 1], **e['paint'])
            for sg in ((1, -1) if e['mirror'] else (1,)):
                ob = bl_object(n, (v * e['r'] + e['c'] * np.array([sg, 1, 1])).astype(F), f); layers(ob, Col=q[:, :3], Msk=q[:, 3:]); ob.data.materials.append(m); obs.append(ob)
        for yaw in yaws:
            root = bpy.data.objects.new('r', None); bpy.context.collection.objects.link(root); root.location = (x, 0, 0 if B.look['floor'] else 0.12)
            lean = bpy.data.objects.new('l', None); bpy.context.collection.objects.link(lean); lean.parent = root; lean.rotation_euler = Euler((-0.30, 0, 0)); turn = bpy.data.objects.new('t', None); bpy.context.collection.objects.link(turn); turn.parent = lean; turn.rotation_euler = Euler((0, 0, yaw * RAD))
            for o in obs: c = o.copy(); bpy.context.collection.objects.link(c); c.parent = turn
            x += step
        for o in obs: bpy.data.objects.remove(o)
    bpy.ops.mesh.primitive_plane_add(size=40); g = bpy.context.object; gmt = bpy.data.materials.new('g'); gmt.use_nodes = True; gmt.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.12, 0.26, 0.06, 1); g.data.materials.append(gmt)
    s = bpy.data.lights.new('s', 'SUN'); s.energy = 3.4; s.color = (1, 0.9, 0.76); s.angle = 0.05; so = bpy.data.objects.new('s', s); so.rotation_euler = Vector((0.42, 0.30, -0.80)).to_track_quat('-Z', 'Y').to_euler(); bpy.context.collection.objects.link(so)
    wd = bpy.data.worlds.new('w'); wd.use_nodes = True; bg = wd.node_tree.nodes['Background']; bg.inputs[0].default_value = (0.62, 0.72, 0.85, 1); bg.inputs[1].default_value = 0.8; sc.world = wd
    cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.ortho_scale = span; co = bpy.data.objects.new('c', cam); bpy.context.collection.objects.link(co); sc.camera = co
    e = 54 * RAD; mid = Vector(((x - step) / 2, 0, 0.62)); co.location = mid + Vector((0, -math.cos(e), math.sin(e))) * 9; co.rotation_euler = (mid - co.location).to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = out; bpy.ops.render.render(write_still=True)


def main(packer):
    cmd, args = (sys.argv[1] if len(sys.argv) > 1 else 'names'), sys.argv[2:]
    if cmd == 'names': print(' '.join(CREATURES))
    elif cmd == 'preview': preview(args[0], args[1:], [float(v) for v in os.environ.get('YAWS', '0,38').split(',')], int(os.environ.get('W', 0)) or None)
    elif cmd == 'bake':
        for n in args: bake(n)
    elif cmd == 'pack': packer()
