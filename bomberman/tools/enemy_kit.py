"""Bomblast · enemy kit: two creatures for each world and its boss, made of what the world is made of.

Forest: Hojarasca (a heap of autumn leaves) and Musgo (moss behind a birch mask). Desert: Escarabajo (a glazed scarab) and
Espíritu de arena (a dust devil with a clay mask). Snow: Ventisca (a blizzard in a cloak) and Geoda (an eye in a crystal
geode). Volcano: Basalto (an imp of basalt and lava) and Meteoro (a burning rock). Bosses: a bomb carved from a tree
burl, a scorpion of temple stones, a yeti of packed snow and a dragon of lava rock. Sculpted with clay.py.

  python3 enemy_kit.py preview out.png name [name...]    quick Cycles render of the high-poly sculpts
  python3 enemy_kit.py bake name [name...]               low-poly + textures into $CAST_CACHE (one process each)
  python3 enemy_kit.py pack                              atlas + geometry + bones into ../models/ (what the game loads)

The names are the game's ids (ENEMIES in index.html); js/enemies3d.js moves the bones.
"""
from clay import *


def unit(v):
    v = np.array(v, float); return v / np.linalg.norm(v)


def local(q, at, along_, out):
    """Coordinates of the points in a frame at `at`: across, along `along_`, and out of its face."""
    t = unit(along_); n = np.array(out, float); n = unit(n - t * n.dot(t)); s = np.cross(t, n); P = [q.x - at[0], q.y - at[1], q.z - at[2]]
    return [P[0] * e[0] + P[1] * e[1] + P[2] * e[2] for e in (s, t, n)]


MAPLE = [(0.022, 0), (0.03, 0.15), (0.25, 0.05), (0.24, 0.20), (0.52, 0.26), (0.40, 0.41), (0.56, 0.68), (0.29, 0.62), (0.20, 0.76), (0, 1.0)]
OVAL = [(0.02, 0), (0.17, 0.12), (0.27, 0.30), (0.29, 0.48), (0.21, 0.72), (0, 1.0)]


def blade(q, at, along_, out, half, ln, col, tip=None, th=0.010, curl=0.4, wide=1.0, vein='#ffe2a0', rough=0.6, k=0.006, **kw):
    """A leaf cut to an outline (half of it: across, along), growing from `at`; its tip curls back, its veins are grooves."""
    u, v, w = local(q, at, along_, out); w = w + curl * v * v / ln * 0.5 - 0.35 * u * u / ln; a, b = np.abs(u) / (ln * wide), v / ln
    far = np.sqrt(a * a + (b - 0.5) ** 2) > 0.95; pts = half + [(-x, y) for x, y in half[-2::-1]]; near = ~far; d2 = np.full(np.shape(a), 0.3, F)
    if near.any(): d2[near] = poly2(a[near], b[near], pts) * min(1, wide) * ln
    rib = np.minimum(np.abs(a), np.abs(np.mod(b - a * 0.9, 0.24) - 0.12) * 0.7 + 0.03); g = np.exp(-(rib / 0.028) ** 2)
    d = smax(d2, np.abs(w) - th + 0.004 * g, 0.006); q.add(d, col, k, 0.004, rough=rough, **kw); on = d < 0.006
    if tip: q.tint(sstep(0.35, 1.0, np.hypot(a * 1.2, b)) * on * 0.8, tip)
    q.tint(g * on * 0.45, vein); return q


def shingles(a, b, rows, n, ln, wid, seed=0):
    """Leaves laid over a ball like roof tiles, tips down (yaw a, pitch b in degrees). Height 0..1; which leaf (0..1), where
    along it (0 stem, 1 tip) and across (-1..1)."""
    H, I, T, S = [np.zeros(np.shape(a), F) for _ in range(4)]
    for j, b0 in enumerate(rows):
        m = max(3, int(round(n * math.cos(min(80, abs(b0 - ln * 0.4)) * RAD)))); u = (a / 360 + float(rnd(np.float32(j), np.float32(seed)))) * m; i0 = np.floor(u)
        for di in (-1, 0, 1):
            i = i0 + di; k = np.mod(i, m); r1, r2, r3 = rnd(k, j, seed + 1), rnd(k, j, seed + 2), rnd(k, j, seed + 3)
            t = (b0 + (r1 - 0.5) * 7 - b) / (ln * (0.85 + 0.3 * r2)); tc = np.clip(t, 1e-3, 1)
            s = (u - i - 0.5 - (r2 - 0.5) * 0.35 - (r3 - 0.5) * 0.5 * tc) * 360 / m * np.cos(b * RAD) / wid / np.maximum(1.42 * tc ** 0.45 * (1 - tc) ** 0.62, 1e-3)
            h = (0.30 + 0.70 * tc) * (1 - 0.30 * s * s) - 0.10 * np.exp(-(s / 0.10) ** 2); on = (t > 0) & (t < 1) & (np.abs(s) < 1) & (h > H)
            H, I, T, S = np.where(on, h, H), np.where(on, r3, I), np.where(on, tc, T), np.where(on, s, S)
    return H, I, T, S


def prism(q, at, v, ln, r, tw=0.0, point=0.38, sides=6, sink=0.05):
    """A crystal or a column: a prism along v, its last `point` of the length tapering to a tip (0: cut flat). Distance, and
    how far along it."""
    v = unit(v); s = np.cross(v, [1.0, 0.1, 0.2]); s /= np.linalg.norm(s); t = np.cross(v, s); X = [q.x - at[0], q.y - at[1], q.z - at[2]]; u, a, b = [X[0] * w[0] + X[1] * w[1] + X[2] * w[2] for w in (v, s, t)]
    k = 2 * math.pi / sides; ro = np.hypot(a, b) * np.cos(np.mod(np.arctan2(b, a) + tw, k) - k / 2); d = np.maximum(ro - r, -u - sink)
    d = np.maximum(d, (ro - r + (u - ln * (1 - point)) * r / (ln * point)) * 0.86) if point else np.maximum(d, u - ln)
    return d - 0.003, u


def gem(q, at, v, ln, r, tw, col, tip, root, k=0.002, glow=0.3, **kw):
    d, u = prism(q, at, v, ln, r, tw, **kw); q.add(d, col, k, 0.002, rough=0.07, glow=glow); q.tint(sstep(ln * 0.35, ln, u) * (d < 0.01), tip); q.tint(sstep(0.05, -0.03, u) * (d < 0.01) * 0.8, root); return q


# ================================================================ FOREST
# ---- Hojarasca: a heap of autumn leaves that got up in a bad mood ------------------------------------------------
@creature('globo')
def _():
    B = Body(ao=(0.50, 0.22, 0.16), light=0.16)
    C = (0, 0.46, 0); red, orange, gold, wine, bark = '#e23a1a', '#ff8a14', '#ffcb2e', '#9c1f1a', '#6a3d1c'
    m = Mouth(C, -15, 38, 25, 13, inside='#3a0d06', tongue='#ff7a3a')
    ec = (0.122, 0.530, 0.205); er = 0.104

    def base(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; a, b, r = polar(x, y, z, C); d = ellip(x, y, z, C, (0.300, 0.285, 0.285)); near = np.abs(d) < 0.09
        H, I, T, S = [np.zeros(np.shape(x), F) for _ in range(4)]
        if near.any(): H[near], I[near], T[near], S[near] = shingles(a[near], b[near], (-52, -26, 0, 26, 52, 84), 10, 46, 19, 4)
        face = np.exp(-np.maximum(0, np.hypot(a / 58, (b - 4) / 46)) ** 6)                                             # calmer around the face
        q.add(d - 0.050 * H * (1 - 0.80 * face) + 0.004, wine, rough=0.55)
        if q.shade:
            c = np.where(I[:, None] < 0.30, hexc(red), np.where(I[:, None] < 0.62, hexc(orange), np.where(I[:, None] < 0.88, hexc(gold), hexc('#c4561a'))))
            on = sstep(0.02, 0.10, H); q.c[:, :3] = mix(q.c[:, :3], mix(c, red, sstep(0.55, 1, T) * 0.45), on); q.tint(np.exp(-(S / 0.09) ** 2) * on * 0.55, '#ffe9a8'); q.tint(np.exp(-(np.abs(np.mod(T * 5 - np.abs(S) * 1.6, 1) - 0.5) / 0.10) ** 2) * on * 0.22, wine)
        return q

    def body(p):
        q = base(p); q.cut(ball(np.abs(q.x), q.y, q.z, ec, er + 0.006), '#3a0d06', 0.012); return m.carve(q)
    B.bone('body', (0, 0.20, 0)).bone('jaw', (0, 0.44, 0.02), 'body')
    B.part('body', body, (-0.40, 0.10, -0.38), (0.40, 0.84, 0.40), soft('body', ('jaw', m.jaw(66, -64))), 1150, uv=1.15)
    f, lo, hi = m.teeth(base, [(-25, 0.062, 0.027), (-9, 0.040, 0.021), (8, 0.040, 0.021), (25, 0.062, 0.027)], col='#ffe9bd'); B.part('teethU', f, lo, hi, 'body', 80, h=0.005)
    f, lo, hi = m.teeth(base, [], [(-16, 0.044, 0.023), (1, 0.036, 0.021), (17, 0.044, 0.023)], col='#ffe9bd'); B.part('teethD', f, lo, hi, 'jaw', 60, h=0.005)
    f0, lo, hi = lid(ec, er, '#b3261a', 0.38, 26, rough=0.5, th=0.026)

    def brow(p):                                                                                                       # each eyelid is a leaf
        q = f0(p); q.tint(np.exp(-(np.abs(q.x - ec[0]) / 0.010) ** 2) * 0.5, gold); return blade(q, (ec[0] - 0.105, ec[1] + 0.040, ec[2] + 0.085), (0.90, 0.42, -0.12), (0.0, 0.5, 0.85), OVAL, 0.25, orange, red, 0.011, 0.9, 0.62)
    B.bone('eyeL', ec, 'body').bone('lidL', ec, 'body').part('lidL', brow, lo - 0.03, hi + np.array([0.06, 0.08, 0.03]), 'lidL', 210, mirror=True)
    B.eye('eyeL', ec, er, sclera='#fff6dc', iris='#ffb01e', size=0.50, ring='#8a2c08', pupil='#200a06', psize=0.56, glow=0.45, lit=0.30, shade=0.24)

    def crest(p):                                                                                                      # big leaves on top, and the stalk they hang from
        q = Clay(p); P = curve([(0, 0.70, -0.02), (0.0, 0.79, -0.03), (0.03, 0.88, -0.06), (0.09, 0.93, -0.08)], 8); q.add(path(q.x, q.y, q.z, [(*t, w) for t, w in zip(P, np.linspace(0.034, 0.020, 9))], 0.01), bark, rough=0.8)
        for at, al, ou, pts, ln, c, t in (((0.05, 0.70, 0.02), (0.75, 0.66, 0.12), (-0.5, 0.45, 0.75), MAPLE, 0.36, orange, red), ((-0.05, 0.70, 0.02), (-0.80, 0.60, 0.10), (0.5, 0.45, 0.75), MAPLE, 0.34, red, wine),
                                          ((0.0, 0.71, 0.05), (-0.12, 0.85, 0.35), (0, -0.30, 0.95), MAPLE, 0.29, gold, orange), ((0.03, 0.70, -0.10), (0.35, 0.62, -0.75), (0, 0.8, 0.6), MAPLE, 0.30, gold, red), ((-0.06, 0.70, -0.10), (-0.42, 0.60, -0.70), (0, 0.8, 0.6), OVAL, 0.30, orange, red)):
            blade(q, at, al, ou, pts, ln, c, t, 0.012, 0.75)
        return q
    B.bone('crest', (0, 0.72, -0.01), 'body').part('crest', crest, (-0.42, 0.62, -0.42), (0.44, 1.08, 0.30), 'crest', 560, uv=1.0, blur=0.5)
    A = [(0.255, 0.44, 0.03), (0.350, 0.455, 0.075), (0.405, 0.545, 0.110)]

    def arm(p):                                                                                                        # twig arms with a leaf at the elbow
        q = Clay(p); x, y, z = q.x, q.y, q.z; w = 0.004 * noise(x, y, z, 16, 3); q.add(path(x, y, z, [(*A[0], 0.034), (*A[1], 0.030), (*A[2], 0.028)], 0.012) + w, bark, rough=0.85)
        for a, b in (((0.345, 0.625, 0.135), (0.325, 0.670, 0.150)), ((0.415, 0.645, 0.140), (0.425, 0.700, 0.150)), ((0.470, 0.600, 0.120), (0.515, 0.630, 0.125))): q.add(path(x, y, z, [(*A[2], 0.022), (*a, 0.019), (*b, 0.007)], 0.008) + w, bark, 0.010, rough=0.85)
        q.tint(sstep(0.62, 0.68, y) * 0.7, '#c98a4a'); return blade(q, (0.345, 0.452, 0.070), (0.55, -0.80, 0.10), (0.35, 0.2, 0.9), OVAL, 0.17, gold, red, 0.009, 0.8, 0.9)
    B.bone('armL', A[0], 'body').part('armL', arm, (0.20, 0.28, -0.03), (0.55, 0.74, 0.20), 'armL', 260, mirror=True, h=0.005, uv=0.8)

    def leg(p):                                                                                                        # root feet
        q = Clay(p); x, y, z = q.x, q.y, q.z; w = 0.004 * noise(x, y, z, 16, 5); q.add(path(x, y, z, [(0.115, 0.235, 0.0, 0.040), (0.128, 0.115, 0.010, 0.032), (0.128, 0.045, 0.012, 0.040)], 0.01) + w, bark, rough=0.85)
        for a in (-38, 0, 38): v = dirv(a + 8, 0); q.add(path(x, y, z, [(0.128, 0.040, 0.012, 0.034), (0.128 + v[0] * 0.075, 0.030, 0.012 + v[2] * 0.085, 0.029), (0.128 + v[0] * 0.115, 0.012, 0.012 + v[2] * 0.140, 0.010)], 0.012) + w, bark, 0.012, rough=0.85)
        q.tint(sstep(0.07, 0.13, z) * 0.6, '#c98a4a'); return q
    B.bone('legL', (0.115, 0.205, 0), 'body').part('legL', leg, (0.02, -0.02, -0.06), (0.26, 0.29, 0.18), 'legL', 190, mirror=True, h=0.005, uv=0.8)
    return B


# ---- Musgo: a hopping ball of moss behind a birch-bark mask ------------------------------------------------------
@creature('gota')
def _():
    B = Body(ao=(0.14, 0.30, 0.34), light=0.14)
    C = (0, 0.33, 0); dark, mid, tip = '#0a3f48', '#138078', '#5fd0a0'; birch, ink, amber, bark = '#fbf1da', '#33261f', '#ffb21c', '#6b4526'
    ec = (0.104, 0.405, 0.262)
    plate = [(0.0, 0.262), (0.110, 0.245), (0.205, 0.180), (0.238, 0.060), (0.205, -0.075), (0.135, -0.165), (0.050, -0.205), (0, -0.212)]

    def fur(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; d = ellip(x, y, z, (0, 0.215, -0.01), (0.325, 0.245, 0.305)); d = smin(d, ellip(x, y, z, (0, 0.395, -0.02), (0.262, 0.215, 0.240)), 0.10); d = smax(d, 0.004 - y, 0.02)
        near = np.abs(d) < 0.12; t = np.zeros(np.shape(x), F); th = np.arctan2(x, z + 0.01); t[near] = locks((th[near] / (2 * math.pi) + 0.5) * 17, (0.68 - y[near]) / 0.092, 17, 21, 2.1, 0.8)
        cap = sstep(0.66, 0.54, y); q.add(d - (0.074 * cap + 0.010) * t, dark, rough=0.85)
        if q.shade: q.tint(sstep(0.10, 0.62, t), mid); q.tint(sstep(0.55, 1.0, t) * (0.55 + 0.45 * sstep(0.1, 0.6, y)), tip); q.tint(sstep(0.3, 0.9, noise(x, y, z, 2.6, 8)) * 0.30, '#2a9a4a')
        for i in range(16):                                                                                            # loose strands on the crown
            r1, r2, r3 = [float(rnd(np.float32(i), np.float32(k), 5)) for k in (1, 2, 3)]; a = i * 137.5 * RAD; rr = 0.055 + 0.145 * r1; c = np.array([math.sin(a) * rr, 0.585 - 1.5 * rr * rr, math.cos(a) * rr - 0.03]); v = unit([math.sin(a) * (0.5 + r2), 0.9, math.cos(a) * (0.5 + r2)])
            q.add(cone(x, y, z, c - v * 0.03, c + v * (0.055 + 0.05 * r3), 0.042, 0.005), mid, 0.02, 0.012, rough=0.85); q.tint(sstep(0.62, 0.70, y) * 0.7, tip)
        return q

    def mask(p):                                                                                                       # the mask: birch bark, cut and painted
        q = fur(p); x, y, z = q.x, q.y, q.z; u, v = x, (y - 0.375) * 1.02; zz = 0.312 - 1.45 * u * u - 0.75 * np.maximum(0, v) ** 2 - 0.55 * np.minimum(0, v) ** 2
        d2 = poly2(u + 0.006 * noise(x, y, z, 12, 3), v, plate + [(-a, b) for a, b in plate[-2:0:-1]]); d = smax(d2, np.abs(z - zz) * 0.80 - 0.024, 0.014) - 0.004; on = d < 0.012
        lines = np.zeros(np.shape(x), F)                                                                               # the dark dashes of birch bark
        for cx, cy, w, h in ((-0.120, 0.565, 0.050, 0.0085), (-0.035, 0.590, 0.030, 0.006), (0.105, 0.590, 0.040, 0.0075), (0.150, 0.535, 0.034, 0.0065), (-0.175, 0.505, 0.028, 0.0065), (0.045, 0.535, 0.030, 0.006), (-0.050, 0.520, 0.024, 0.0055), (0.200, 0.440, 0.024, 0.007), (-0.205, 0.420, 0.022, 0.007), (-0.150, 0.262, 0.030, 0.0065), (0.140, 0.242, 0.030, 0.0065), (0.020, 0.195, 0.034, 0.0065)):
            lines = np.maximum(lines, sstep(0.004, -0.002, (np.hypot((x - cx) / w, (y - cy - 0.004 * np.sin(x * 60)) / h) - 1) * h))
        q.add(d + 0.005 * lines, birch, 0.006, 0.004, rough=0.55); on = on & (z > zz - 0.03)
        if q.shade: q.tint(lines * on, ink); q.tint(sstep(-0.022, -0.004, d2) * on * 0.75, '#c98d52'); q.tint(sstep(0.2, 0.9, noise(x, y, 0 * x, 4, 12)) * on * 0.25, '#e8b987')
        for sg in (1, -1):                                                                                             # a stroke of red under each eye
            e = np.hypot(np.maximum(np.abs((x * sg - 0.128) * 0.95 + (y - 0.300) * 0.30) - 0.044, 0), (y - 0.300) * 0.95 - (x * sg - 0.128) * 0.30) - 0.013; q.tint(sstep(0.004, -0.002, e) * on, '#e2412a')
            h = ellip(x * sg, y, z, (ec[0], ec[1] - 0.004, 0.30), (0.092, 0.080, 0.13)); h = smax(h, (y - ec[1] - 0.034 - 0.42 * (x * sg - ec[0])) * 0.9, 0.012); q.cut(h, '#1c1208', 0.007, rough=0.9)
        t = np.abs(x) / 0.112; zig = 0.232 + 0.018 * t * t + 0.017 * (np.abs(np.mod(x / 0.056 + 0.5, 1) - 0.5) * 4 - 1); mo = np.maximum(np.abs(y - zig) - 0.019 * np.sqrt(np.clip(1.15 - t * t, 0, 1)), np.abs(x) - 0.112); q.cut(np.maximum(mo * 0.75, 0.20 - z), '#1c1208', 0.006, rough=0.9)
        for a, b, c in (((0.0, 0.655, 0.20), (0.006, 0.655, 0.300), (0.014, 0.590, 0.338)), ((-0.085, 0.640, 0.19), (-0.095, 0.632, 0.275), (-0.100, 0.580, 0.310)), ((0.085, 0.645, 0.18), (0.100, 0.638, 0.262), (0.112, 0.585, 0.298))):    # locks over its brow
            k = path(x, y, z, [(*a, 0.034), (*b, 0.029), (*c, 0.007)], 0.02); q.add(k, mid, 0.008, 0.005, rough=0.85); q.tint(sstep(0.004, -0.002, k) * sstep(0.66, 0.59, y) * 0.8, tip)
        return q
    B.bone('body', (0, 0.0, 0)).bone('mid', (0, 0.16, 0), 'body')
    B.part('body', mask, (-0.44, -0.02, -0.42), (0.44, 0.78, 0.42), soft('body', ('mid', lambda x, y, z: sstep(0.06, 0.30, y))), 1900, uv=1.15)

    def eye(p):
        q = Clay(p); x, y, z = q.x - ec[0], q.y - ec[1], q.z - ec[2]; q.add(smax(ellip(x, y, z, (0, 0, 0), (0.072, 0.070, 0.034)), (y - 0.026 - 0.42 * x) * 0.9, 0.010), amber, glow=1.0, rough=0.3); q.tint(sstep(0.040, 0.016, np.hypot(x + 0.004, y + 0.008)), '#fff6c0'); return q
    B.bone('eyeL', ec, 'mid').part('eyeL', eye, (0.01, 0.31, 0.21), (0.20, 0.50, 0.32), 'eyeL', 70, mirror=True, h=0.005, ao=False)
    H = [(0.125, 0.585, -0.03), (0.195, 0.700, -0.045), (0.215, 0.820, -0.040), (0.180, 0.905, -0.020)]

    def antler(p):                                                                                                     # branches for antlers, still in leaf
        q = Clay(p); x, y, z = q.x, q.y, q.z; w = 0.004 * noise(x, y, z, 15, 6); q.add(path(x, y, z, [(*t, r) for t, r in zip(H, (0.036, 0.031, 0.026, 0.010))], 0.01) + w, bark, rough=0.8)
        for a, b, c in (((0.205, 0.735, -0.045), (0.285, 0.790, -0.030), (0.315, 0.865, -0.02)), ((0.170, 0.650, -0.04), (0.235, 0.665, 0.015), (0.280, 0.700, 0.05))): q.add(path(x, y, z, [(*a, 0.024), (*b, 0.021), (*c, 0.007)], 0.008) + w, bark, 0.010, rough=0.8)
        q.tint(sstep(0.80, 0.90, y) * 0.6, '#d8a868')
        for at, al, ou, ln in (((0.300, 0.835, -0.02), (0.85, 0.40, 0.2), (0, 0.5, 0.85), 0.135), ((0.190, 0.880, -0.02), (-0.55, 0.80, 0.1), (0, 0, 1), 0.125), ((0.270, 0.695, 0.04), (0.80, -0.10, 0.45), (0, 0.8, 0.5), 0.115)): blade(q, at, al, ou, OVAL, ln, '#b8e04a', '#5fae2e', 0.009, 0.6, 1.0, '#f0ffb0')
        return q
    B.bone('antL', H[0], 'mid').part('antL', antler, (0.06, 0.52, -0.11), (0.46, 1.04, 0.14), 'antL', 300, mirror=True, h=0.005, uv=0.8)

    def garden(p):                                                                                                     # what grows on it: toadstools and daisies
        q = Clay(p); x, y, z = q.x, q.y, q.z
        for bx, by, bz, h, r, lx, lz in ((-0.265, 0.430, 0.105, 0.105, 0.066, -0.35, 0.25), (-0.330, 0.345, 0.075, 0.075, 0.048, -0.6, 0.2), (-0.235, 0.420, 0.190, 0.060, 0.040, -0.3, 0.5)):
            v = unit([lx, 1, lz]); a = np.array([bx, by, bz]); t = a + v * h; q.add(cone(x, y, z, a - v * 0.05, t, r * 0.36, r * 0.27), '#fff3da', 0.004, 0.003, rough=0.6)
            P = [x - t[0], y - t[1], z - t[2]]; s = P[0] * v[0] + P[1] * v[1] + P[2] * v[2]; rh = np.sqrt(np.maximum(P[0] ** 2 + P[1] ** 2 + P[2] ** 2 - s * s, 0)); cap = smax(np.hypot(rh, s * 1.15 + r * 0.25) - r * 1.05, -s - r * 0.10, 0.012); q.add(cap, '#ee2f24', 0.003, 0.003, rough=0.25)
            for k in range(6): e = dirv(k * 60 + 20, 28 if k % 2 else 52); f = unit(np.array([e[0], 0, e[2]]) - v * np.dot([e[0], 0, e[2]], v)) * math.cos((28 if k % 2 else 52) * RAD) + v * math.sin((28 if k % 2 else 52) * RAD); q.add(ellip(x, y, z, t + f * r * 0.92 - v * r * 0.18, (r * 0.18,) * 3), '#fff6e4', 0.002, 0.002, rough=0.4)
        for c, r in (((0.262, 0.395, 0.170), 0.044), ((0.300, 0.265, 0.180), 0.034), ((0.05, 0.62, -0.17), 0.045)):
            v = unit(np.array(c) - np.array([0, 0.25, 0])); u, w, n = local(q, c, np.cross(v, [0, 1, 0.1]), v); a, rr = np.arctan2(w, u), np.hypot(u, w); q.add(smax(np.hypot(rr, 0) - r * (0.74 + 0.30 * np.abs(np.cos(a * 3))), np.abs(n - 1.8 * rr * rr) - 0.008, 0.004), '#ffffff', 0.004, 0.003, rough=0.5); q.add(ellip(x, y, z, np.array(c) + v * 0.012, (r * 0.33,) * 3), '#ffc21a', 0.003, 0.002, rough=0.5)
        return q
    B.part('garden', garden, (-0.44, 0.22, -0.24), (0.36, 0.70, 0.26), 'mid', 520, h=0.0045, uv=0.8)
    return B


# ================================================================ DESERT
GOLD, TURQ, LAPIS = '#ffb52a', '#12b5ae', '#1f4fd0'


# ---- Escarabajo: a scarab of glazed turquoise and gold, wing cases spread ----------------------------------------
@creature('murci')
def _():
    B = Body(ao=(0.20, 0.22, 0.44), light=0.16, floor=False)
    ec = (0.092, 0.475, 0.262); er = 0.082

    def body(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; ax = np.abs(x)
        d = ellip(x, y, z, (0, 0.360, -0.130), (0.205, 0.165, 0.265)); g = np.abs(np.mod(z * 1.0 + 0.30 + 0.35 * x * x, 0.075) - 0.0375); q.add(d + 0.010 * np.exp(-(g / 0.010) ** 2) * (z < -0.05), '#123a5c', rough=0.28); q.tint(np.exp(-(g / 0.012) ** 2) * (z < -0.05) * 0.9, GOLD, rough=0.3, metal=0.8)       # belly rings
        s = ellip(x, y, z, (0, 0.435, 0.060), (0.268, 0.165, 0.178)); q.add(s, TURQ, 0.012, 0.004, rough=0.14); on = s < 0.008                                                         # the shield behind its head
        rim = np.abs(np.hypot(x / 0.268, (z - 0.060) / 0.178) - 0.93); q.push(0.009 * sstep(0.10, 0.05, rim) * on * (y > 0.40)); q.tint(sstep(0.10, 0.06, rim) * on, GOLD, rough=0.26, metal=0.85)
        q.tint(np.exp(-(ax / 0.010) ** 2) * on * (y > 0.45) * 0.8, '#0a5f78'); q.tint(sstep(0.35, 0.75, noise(x, y, z, 7, 4)) * on * 0.25, '#5ff0dc')
        c = (0, 0.596, 0.050); q.add(torus(x, y, z, c, 0.082, 0.017), GOLD, 0.004, 0.003, rough=0.25, metal=0.9); q.add(ellip(x, y, z, (0, 0.590, 0.050), (0.078, 0.050, 0.078)), '#ff4a1c', 0.003, 0.003, rough=0.07, glow=0.35)       # the sun it carries
        for i in range(10): a = i * 36 * RAD; v = np.array([math.sin(a), -0.10, math.cos(a)]); q.add(cone(x, y, z, np.array([0, 0.588, 0.050]) + v * 0.085, np.array([0, 0.580, 0.050]) + v * 0.128, 0.013, 0.004), GOLD, 0.004, 0.003, rough=0.25, metal=0.9)
        h = ellip(x, y, z, (0, 0.415, 0.232), (0.178, 0.112, 0.120)); q.add(h, GOLD, 0.012, 0.004, rough=0.27, metal=0.80)                                                          # a golden head with a toothed shovel
        th = np.arctan2(x, z - 0.200); rr = np.hypot(x, (z - 0.200)); tooth = np.abs(np.mod(th / 0.36 + 0.5, 1) - 0.5) * 2; sh = smax(rr - 0.172 - 0.040 * (1 - tooth) ** 0.8, np.abs(y - 0.345 + 0.22 * (z - 0.25)) - 0.020, 0.010); sh = np.maximum(sh, 0.215 - z); q.add(sh, '#ffc84a', 0.010, 0.004, rough=0.27, metal=0.80)
        q.tint(sstep(0.012, 0.004, np.abs(rr - 0.150)) * (sh < 0.01) * (y > 0.33), LAPIS, rough=0.2, metal=0.0)
        q.add(ellip(x, y, z, (0, 0.520, 0.265), (0.030, 0.036, 0.030)), LAPIS, 0.004, 0.003, rough=0.08, glow=0.15); q.cut(ball(ax, y, z, ec, er + 0.004), '#3a1c06', 0.010)
        return q
    B.bone('body', (0, 0.42, 0)).part('body', body, (-0.30, 0.17, -0.42), (0.30, 0.67, 0.43), 'body', 1450, uv=1.1)
    f, lo, hi = lid(ec, er, '#0f8f96', 0.40, 26, rough=0.16, th=0.022); B.bone('eyeL', ec, 'body').bone('lidL', ec, 'body').part('lidL', f, lo, hi, 'lidL', 140, mirror=True)
    B.eye('eyeL', ec, er, sclera='#fffaf0', iris='#ff8a1e', size=0.50, ring='#8a2408', pupil='#0c1030', psize=0.56, glow=0.45, lit=0.30, shade=0.22)
    hn = (0.115, 0.480, -0.075); tx, ta, tn = unit([0.74, 0.60, -0.30]), None, [-0.42, 0.50, 0.76]

    def case(p):                                                                                                       # wing cases: inlaid enamel in gold cloisons
        q = Clay(p); u, v, w = local(q, hn, tx, tn); v = v - 0.02; hw = 0.158 * np.sqrt(np.clip(np.sin(np.clip(v / 0.50, 0.02, 0.985) ** 0.72 * math.pi), 0.0, 1)) + 0.004; w = w + 1.6 * u * u + 0.55 * (v - 0.2) ** 2
        d2 = np.maximum(np.abs(u) - hw, np.abs(v - 0.25) - 0.25); d = smax(d2, np.abs(w) - 0.017, 0.012); q.add(d, TURQ, rough=0.13); rib = np.minimum(np.abs(np.abs(u / np.maximum(hw, 0.02)) - 0.36) * hw, np.abs(d2 + 0.013)); g = sstep(0.011, 0.006, rib) * (v > 0.03); q.push(0.006 * g)
        cell = (np.mod(v / 0.094, 1) < 0.5); q.tint((np.abs(u / np.maximum(hw, 0.02)) < 0.36) * cell, LAPIS); q.tint((np.abs(u / np.maximum(hw, 0.02)) < 0.36) * (np.abs(np.mod(v / 0.047 + 0.5, 1) - 0.5) < 0.09), GOLD, rough=0.27, metal=0.85); q.tint(g, GOLD, rough=0.27, metal=0.85); q.tint((w < -0.006) * 0.85, '#0a4f66')
        q.add(ball(q.x, q.y, q.z, hn, 0.040), GOLD, 0.012, 0.004, rough=0.27, metal=0.85); return q
    B.bone('wingL', hn, 'body').part('wingL', case, (0.04, 0.40, -0.36), (0.62, 0.92, 0.10), 'wingL', 420, mirror=True)
    h2 = (0.130, 0.400, -0.130)

    def gauze(p):                                                                                                      # the wings under them: amber gauze
        q = Clay(p); u, v, w = local(q, h2, (0.90, 0.10, -0.42), (0.10, 0.90, 0.42)); w = w + 0.5 * u * u; hw = 0.125 * np.sqrt(np.clip(np.sin(np.clip(v / 0.46, 0.02, 0.985) ** 1.25 * math.pi), 0, 1)) + 0.006; d2 = np.maximum(np.abs(u) - hw, np.abs(v - 0.23) - 0.23)
        q.add(smax(d2, np.abs(w) - 0.008, 0.005), '#ffdf9a', rough=0.25, glow=0.12); vein = np.minimum(np.abs(np.mod(u / np.maximum(hw, 0.01) * 1.5 + 0.5, 1) - 0.5) * 0.06, np.abs(np.mod(v / 0.115 - np.abs(u) * 3, 1) - 0.5) * 0.1); q.tint(sstep(0.010, 0.004, vein) * 0.75, '#d8701a'); q.tint(sstep(-0.020, -0.006, d2) * 0.6, '#e8862a'); return q
    B.bone('tipL', h2, 'body').part('tipL', gauze, (0.08, 0.28, -0.46), (0.60, 0.56, 0.06), 'tipL', 150, mirror=True, blur=0.4)
    for i, P in enumerate(([(0.150, 0.345, 0.150), (0.265, 0.300, 0.235), (0.270, 0.200, 0.310)], [(0.180, 0.330, 0.020), (0.320, 0.275, 0.050), (0.350, 0.150, 0.085)], [(0.165, 0.300, -0.140), (0.290, 0.235, -0.190), (0.330, 0.115, -0.230)])):
        def leg(p, P=P):
            q = Clay(p); x, y, z = q.x, q.y, q.z; q.add(path(x, y, z, [(*P[0], 0.030), (*P[1], 0.028)], 0.004), '#14606e', rough=0.22); q.add(ball(x, y, z, P[1], 0.036), GOLD, 0.004, 0.003, rough=0.27, metal=0.85); q.add(cone(x, y, z, P[1], P[2], 0.026, 0.010), GOLD, 0.004, 0.003, rough=0.27, metal=0.85)
            for t in (0.35, 0.65): c = np.array(P[1]) + (np.array(P[2]) - np.array(P[1])) * t; q.add(cone(x, y, z, c, c + np.array([0.038, -0.018, 0.012]), 0.013, 0.003), GOLD, 0.003, 0.002, rough=0.27, metal=0.85)
            return q
        lo, hi = np.min(P, 0) - 0.05, np.max(P, 0) + 0.06; B.bone(f'l{i + 1}L', P[0], 'body').part(f'l{i + 1}L', leg, lo, hi, f'l{i + 1}L', 95, mirror=True, h=0.005, uv=0.75)
    return B


# ---- Espíritu de arena: a dust devil that found a clay mask ------------------------------------------------------
@creature('chispa')
def _():
    B = Body(ao=(0.44, 0.18, 0.14), light=0.18)
    deep, rust, sand, pale = '#7a2410', '#d4581c', '#ffb845', '#ffe7a8'; clay_, teal, red = '#fff0d0', '#0fa5a8', '#e8402a'
    rad = lambda y: np.interp(y, [0.0, 0.05, 0.16, 0.30, 0.46, 0.60, 0.72, 0.80], [0.050, 0.070, 0.105, 0.165, 0.245, 0.290, 0.275, 0.215])

    def twister(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; x = x - 0.034 * np.sin(y * 8 + 0.4) * sstep(0.55, 0.15, y); rho, th = np.hypot(x, z), np.arctan2(x, z); w = sstep(0.02, 0.30, y)
        ph = th * 4 + 13.5 * np.log(0.20 + np.maximum(y, 0)) + 0.35 * noise(x, y, z, 3.2, 3); s = 0.5 + 0.5 * np.sin(ph); s2 = 0.5 + 0.5 * np.sin(ph * 2 + 1.3); rg = s ** 0.8
        top = 0.625 + 0.215 * s ** 2.2; flare = 0.10 * sstep(0.60, 0.86, y); d = (rho - rad(np.minimum(y, 0.62)) - flare - (0.062 * rg - 0.022 + 0.010 * s2) * w) * 0.74
        shell = np.abs(rho - rad(np.minimum(y, 0.62)) - flare - (0.062 * rg - 0.040) * w) * 0.74 - 0.030 * sstep(0.88, 0.66, y); d = np.where(y > 0.56, smax(d, shell, 0.02), d); d = smax(smax(d, (y - top) * 0.55, 0.025), 0.004 - y, 0.01)
        q.add(d, rust, rough=0.75)
        if q.shade: q.tint(sstep(0.34, 0.05, s), deep); q.tint(sstep(0.36, 0.72, s), sand); q.tint(sstep(0.72, 0.98, s) * (0.55 + 0.45 * s2), pale); q.tint(sstep(0.14, 0.0, y) * 0.45, deep); q.tint((rho < rad(np.minimum(y, 0.62)) + flare - 0.02) * sstep(0.54, 0.60, y) * 0.75, deep)
        return q
    B.bone('body', (0, 0.62, 0)).bone('w1', (0, 0.62, 0), 'body').bone('w2', (0, 0.36, 0), 'body').bone('w3', (0, 0.16, 0), 'w2')
    B.part('twister', twister, (-0.43, -0.02, -0.43), (0.43, 0.88, 0.43), soft('w1', ('w3', lambda x, y, z: sstep(0.26, 0.10, y)), ('w2', lambda x, y, z: sstep(0.52, 0.32, y))), 1500, uv=1.0)
    plate = [(0.0, 0.235), (0.095, 0.225), (0.180, 0.165), (0.205, 0.040), (0.172, -0.085), (0.110, -0.170), (0.040, -0.205), (0, -0.208)]; ec = (0.086, 0.585, 0.318); mc = (0, 0.560)

    def mask(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; u, v = x, y - mc[1]; zz = 0.372 - 1.55 * u * u - 0.55 * v * v; d2 = poly2(u, v, plate + [(-a, b) for a, b in plate[-2:0:-1]]); q.add(smax(d2, np.abs(z - zz) * 0.80 - 0.021, 0.016) - 0.005, clay_, rough=0.42); front = z > zz - 0.01; ax = np.abs(x)
        q.push(0.011 * sstep(0.022, 0.012, np.abs(d2 + 0.016)) * front); q.tint(sstep(0.020, 0.014, np.abs(d2 + 0.016)) * front, teal)                                                      # a painted rim
        q.push(0.022 * np.exp(-(x / 0.026) ** 2) * sstep(0.085, 0.03, np.abs(y - 0.570)) * front); br = np.abs(y - 0.672 - 0.55 * (ax - 0.09)) - 0.020; q.push(0.018 * sstep(0.010, -0.006, np.maximum(br, np.abs(ax - 0.092) - 0.066)) * front); q.tint(sstep(0.004, -0.003, np.maximum(br, np.abs(ax - 0.092) - 0.066)) * front, red)
        for i in range(3): q.tint(sstep(0.004, -0.001, np.maximum(np.abs(y - 0.500 + 0.026 * i - 0.35 * (ax - 0.13)) - 0.0065, np.abs(ax - 0.135 + 0.010 * i) - 0.030)) * front, (red, teal, red)[i])
        q.tint(sstep(0.004, -0.002, np.hypot(x, y - 0.722) - 0.024) * front, red)
        h = ellip(ax, y, z, (ec[0], ec[1], 0.35), (0.070, 0.066, 0.12)); h = smax(h, (y - ec[1] - 0.044 - 0.38 * (ax - ec[0])) * 0.9, 0.010); q.cut(h, '#2a0c06', 0.006, rough=0.9)
        mo = np.hypot(x / 1.25, y - 0.428 - 0.9 * x * x) - 0.036; q.cut(np.maximum(mo * 0.8, 0.28 - z), '#2a0c06', 0.006, rough=0.9); ck = np.abs(noise(x, y, 0 * x, 5.2, 31)); q.tint(sstep(0.05, 0.0, ck) * (noise(x, y, 0 * x, 2.1, 32) > 0.25) * front * 0.8, '#8a4a24')      # cracks in the clay
        return q
    B.bone('head', (0, 0.56, 0.20), 'body').part('mask', mask, (-0.25, 0.32, 0.20), (0.25, 0.83, 0.43), 'head', 620, uv=1.35, h=0.005)

    def eye(p):
        q = Clay(p); x, y, z = q.x - ec[0], q.y - ec[1], q.z - ec[2]; q.add(smax(ellip(x, y, z, (0, 0, 0), (0.062, 0.062, 0.036)), (y - 0.036 - 0.38 * x) * 0.9, 0.008), '#8ff6ff', glow=1.0, rough=0.3); q.tint(sstep(0.032, 0.012, np.hypot(x, y + 0.004)), '#e8ffff'); return q
    B.bone('eyeL', ec, 'head').part('eyeL', eye, (0.01, 0.51, 0.27), (0.17, 0.66, 0.36), 'eyeL', 60, mirror=True, h=0.005, ao=False)

    hc = np.array([0.415, 0.470, 0.150])

    def hand(p):                                                                                                       # clay gauntlets that float beside it
        q = Clay(p); x, y, z = q.x, q.y, q.z; q.add(ellip(x, y, z, hc, (0.070, 0.066, 0.074)), clay_, rough=0.42)
        for i in range(3): u = -0.040 + 0.040 * i; q.add(path(x, y, z, [(*(hc + [u, 0.030, 0.040]), 0.028), (*(hc + [u * 1.25, 0.052, 0.098]), 0.026), (*(hc + [u * 1.35, 0.018, 0.140]), 0.018)], 0.008), clay_, 0.008, 0.004, rough=0.42)
        q.add(path(x, y, z, [(*(hc + [-0.050, -0.010, 0.02]), 0.026), (*(hc + [-0.088, 0.010, 0.066]), 0.020)], 0.008), clay_, 0.008, 0.004, rough=0.42); q.add(cone(x, y, z, hc + [0.012, -0.020, -0.045], hc + [0.020, -0.040, -0.110], 0.058, 0.072), teal, 0.004, 0.003, rough=0.35); q.tint(sstep(0.010, 0.005, np.abs(z - hc[2] + 0.080)), red)
        s = np.hypot(x - hc[0], z - hc[2] - 0.005); q.tint(sstep(0.008, 0.003, np.abs(s - 0.030)) * (y > hc[1] + 0.03), red); q.add(cone(x, y, z, hc + [0.020, -0.040, -0.110], hc + [-0.03, -0.085, -0.190], 0.052, 0.008), sand, 0.010, 0.006, rough=0.75); return q
    B.bone('armL', hc, 'body').part('armL', hand, (0.27, 0.34, -0.10), (0.54, 0.60, 0.34), 'armL', 330, mirror=True, h=0.005, uv=0.85)

    def shards(p):                                                                                                     # what it has picked up
        q = Clay(p); x, y, z = q.x, q.y, q.z
        for i, (a, yy, r, s, c) in enumerate(((20, 0.16, 0.30, 0.040, teal), (95, 0.235, 0.33, 0.033, clay_), (160, 0.13, 0.28, 0.036, rust), (230, 0.22, 0.32, 0.042, clay_), (300, 0.145, 0.31, 0.034, teal))):
            v = dirv(a, 0); c0 = np.array([v[0] * r, yy, v[2] * r]); u, w, n = local(q, c0, [math.cos(i * 2.1), 0.6, math.sin(i * 1.7)], v); q.add(box(u, w, n + 2.5 * u * u, (0, 0, 0), (s, s * 0.75, 0.011), 0.006), c, 0, rough=0.4); q.tint((np.abs(w) < s * 0.22) * (np.abs(n) < 0.03) * (np.abs(u) < s * 1.1), red if c == clay_ else pale)
        return q
    B.bone('spin', (0, 0.18, 0), 'body').part('shards', shards, (-0.40, 0.06, -0.40), (0.40, 0.31, 0.40), 'spin', 130, h=0.0055, uv=0.8, blur=0.4, ao=False)
    return B


# ================================================================ SNOW
# ---- Ventisca: a blizzard wrapped in a cloak, behind a mask of ice --------------------------------------------------
@creature('fantasma')
def _():
    B = Body(ao=(0.20, 0.16, 0.62), light=0.16, floor=False)
    cloth, fold, dark, snow, ice = '#4a46d8', '#2a2396', '#150f52', '#f6fcff', '#8feaff'

    def cloak(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; th = np.arctan2(x, z); rho = np.hypot(x, z)
        d = ellip(x, y, z, (0, 0.560, -0.03), (0.272, 0.255, 0.255)); d = smin(d, path(x, y, z, [(0, 0.70, -0.10, 0.150), (0.010, 0.80, -0.215, 0.090), (0.030, 0.79, -0.335, 0.048), (0.075, 0.70, -0.415, 0.010)], 0.04), 0.07)
        t = np.clip((0.44 - y) / 0.42, 0, 1); w = np.sin(th * 6 + 7 * t + 0.8 * np.sin(th * 2 + 1)); k = th * 10 / (2 * math.pi) + 5.5 + 1.2 * t; i = np.floor(k); tri = np.abs((k - i) * 2 - 1); hem = 0.005 + (0.08 + 0.09 * rnd(np.mod(i, 10), 2)) * tri ** 0.8                   # the hem is torn by the wind, all one way
        bell = (rho - 0.185 - 0.200 * t ** 1.3 - 0.030 * w * (0.25 + t)) * 0.80; bell = smax(smax(bell, hem - y, 0.012), y - 0.48, 0.06); d = smin(d, bell, 0.09); pl = np.sin(th * 9 + 2.2 * np.sin(y * 9)) * sstep(0.56, 0.70, y) * sstep(0.10, 0.22, rho); q.add(d - 0.007 * pl, cloth, rough=0.55)
        q.tint(sstep(0.1, -0.9, pl) * 0.55, fold); q.tint(sstep(0.02, -0.30, z) * 0.45, fold); q.tint(sstep(-0.1, -1.0, w) * sstep(0.05, 0.5, t) * 0.8, dark); q.tint(sstep(0.45, 1.0, t) * 0.75, '#6fd8ff', glow=0.18); q.tint(sstep(0.050, 0.0, y - hem) * 0.8, '#d8fbff', glow=0.30)
        face = ellip(x, y, z, (0, 0.550, 0.275), (0.222, 0.232, 0.200)); fl = 0.014 * noise(x, y, z, 11, 4) + 0.006 * noise(x, y, z, 24, 5); r = np.hypot(face, np.minimum(np.abs(d), 1))
        q.cut(face, dark, 0.012, rough=0.9); q.add(np.where(z > 0.0, r - 0.040 - fl, 0.3), snow, 0.012, 0.006, rough=0.9); q.tint(sstep(0.010, -0.012, fl) * (r < 0.09) * (z > 0) * 0.35, '#a9c8ff')                                          # snow banked around the hood
        for a, rr, y0, s in ((60, 0.292, 0.345, 0.070), (118, 0.285, 0.335, 0.080), (180, 0.290, 0.345, 0.085), (-118, 0.285, 0.335, 0.080), (-60, 0.292, 0.345, 0.070), (150, 0.285, 0.330, 0.070), (-150, 0.285, 0.330, 0.070), (88, 0.290, 0.330, 0.068), (-88, 0.290, 0.330, 0.068)): v = dirv(a, 0); q.add(ellip(x, y, z, (v[0] * rr * 0.86, y0 + 0.02, v[2] * rr * 0.80 - 0.01), (s, s * 0.62, s)) - fl * 0.8, snow, 0.03, 0.008, rough=0.9)      # and lying on its shoulders
        return q
    B.bone('body', (0, 0.50, 0)).bone('hem1', (0, 0.34, 0), 'body').bone('hem2', (0, 0.17, 0), 'hem1').bone('tip', (0.01, 0.76, -0.19), 'body')
    B.part('cloak', cloak, (-0.47, -0.02, -0.47), (0.47, 0.95, 0.47), soft('body', ('tip', lambda x, y, z: sstep(-0.19, -0.32, z) * sstep(0.55, 0.66, y)), ('hem2', lambda x, y, z: sstep(0.26, 0.08, y)), ('hem1', lambda x, y, z: sstep(0.42, 0.25, y))), 1550, uv=1.0)
    plate = [(0.0, 0.192), (0.114, 0.160), (0.178, 0.050), (0.148, -0.076), (0.076, -0.166), (0.0, -0.212)]; ec = (0.084, 0.566, 0.226)

    def mask(p):                                                                                                       # cut like a gem
        q = Clay(p); x, y, z = q.x, q.y, q.z; ax = np.abs(x); v = y - 0.548; d2 = poly2(x, v, plate + [(-a, b) for a, b in plate[-2:0:-1]]); f = np.maximum.reduce([z - 0.292 + 0.10 * ax, z - 0.276 + 0.50 * ax + 0.20 * v, z - 0.266 + 0.38 * ax - 0.50 * v, z - 0.262 + 0.56 * v + 0.08 * ax]) * 0.86
        q.add(np.maximum(np.maximum(d2, f), 0.165 - z) - 0.005, '#78d6fb', rough=0.07, glow=0.05)
        if q.shade: q.tint(sstep(0.4, -0.6, v / 0.17) * 0.75, '#2f6fe0'); q.tint(sstep(0.35, 0.8, noise(x, y, z, 5, 9)) * 0.3, '#e8fbff'); q.tint(sstep(-0.016, -0.002, d2) * 0.7, '#ffffff')
        h = smax(ellip(ax, y, z, (ec[0], ec[1] - 0.006, 0.270), (0.082, 0.080, 0.09)), (y - ec[1] - 0.034 - 0.46 * (ax - ec[0])) * 0.88, 0.006); q.cut(h, '#0b1350', 0.005, rough=0.5)
        zig = 0.434 + 3.2 * ax * ax + 0.015 * (np.abs(np.mod(x / 0.050 + 0.5, 1) - 0.5) * 4 - 1); q.cut(np.maximum(np.maximum(np.abs(y - zig) - 0.0165, ax - 0.090) * 0.8, 0.20 - z), '#0b1350', 0.004, rough=0.5); return q
    B.part('mask', mask, (-0.21, 0.31, 0.14), (0.21, 0.77, 0.32), 'body', 340, h=0.005, uv=1.25, blur=0.3)

    def eye(p):
        q = Clay(p); x, y, z = q.x - ec[0], q.y - ec[1], q.z - ec[2]; q.add(smax(ellip(x, y, z, (0, 0, 0), (0.060, 0.054, 0.026)), (y - 0.020 - 0.46 * x) * 0.88, 0.006), '#ffffff', glow=1.0, rough=0.3); q.tint(sstep(0.35, 1.0, np.hypot(x / 0.060, y / 0.054)), '#4fdcff'); return q
    B.bone('eyeL', ec, 'body').part('eyeL', eye, (0.01, 0.49, 0.18), (0.16, 0.64, 0.27), 'eyeL', 60, mirror=True, h=0.0045, ao=False)

    def crown(p):                                                                                                      # a halo of icicles
        q = Clay(p)
        for a, ln, r, tz in ((0, 0.30, 0.050, -0.05), (24, 0.235, 0.044, -0.06), (-24, 0.250, 0.044, -0.06), (50, 0.255, 0.044, -0.08), (-50, 0.235, 0.044, -0.08), (77, 0.175, 0.036, -0.09), (-77, 0.185, 0.036, -0.09)):
            v = unit([math.sin(a * RAD), math.cos(a * RAD), -0.22]); gem(q, np.array([0, 0.56, tz]) + v * 0.232, v, ln, r, a * 0.05, ice, '#f4feff', '#2f7fe8', 0.004, 0.30, point=0.80)
        return q
    B.bone('crown', (0, 0.74, -0.07), 'body').part('crown', crown, (-0.47, 0.50, -0.24), (0.47, 1.11, 0.02), 'crown', 360, uv=0.9, blur=0.3)
    s0, s1, s2 = (0.200, 0.440, 0.03), (0.315, 0.400, 0.13), (0.350, 0.425, 0.245)

    def arm(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; d = path(x, y, z, [(*s0, 0.062), (*s1, 0.062), (*s2, 0.066)], 0.03); d = smin(d, cone(x, y, z, (0.330, 0.355, 0.19), (0.350, 0.265, 0.225), 0.05, 0.012), 0.05); q.add(d, cloth, rough=0.55); q.tint(sstep(0.40, 0.28, y) * 0.8, dark)
        q.add(np.hypot(np.hypot(x - 0.353, y - 0.428) - 0.062, z - 0.290) - 0.026 - 0.010 * noise(x, y, z, 14, 6), snow, 0.010, 0.005, rough=0.9); q.cut(ball(x, y, z, (0.355, 0.430, 0.320), 0.046), dark, 0.008, rough=0.9)
        for a, u, w in ((-0.040, -0.030, 0.155), (0.0, -0.055, 0.180), (0.040, -0.030, 0.150)): gem(q, (0.355 + a * 0.7, 0.432, 0.290), (a * 1.6, u, w), 0.170, 0.021, a * 9, ice, '#ffffff', '#2f7fe8', 0.003, 0.35, point=0.75, sink=0.02)
        return q
    B.bone('armL', s0, 'body').part('armL', arm, (0.12, 0.22, -0.05), (0.50, 0.53, 0.50), 'armL', 420, mirror=True, h=0.0055)
    return B


# ---- Geoda: a stone that opens to look at you -----------------------------------------------------------------------
@creature('ojo')
def _():
    B = Body(ao=(0.22, 0.10, 0.36), light=0.18, floor=False)
    E, R, IN = np.array([0, 0.455, 0.0]), 0.325, 0.232; rock, pale, deep, pink, cyan = '#5b4a86', '#a08fd0', '#241a44', '#ff3fc0', '#3fe8ff'

    def shell(p):
        """The whole stone: chipped outside, banded like agate within."""
        q = Clay(p); x, y, z = q.x, q.y - E[1], q.z - E[2]; r = np.sqrt(x * x + y * y + z * z); near = np.abs(r - R) < 0.10; e = np.full(np.shape(x), 0.5, F); c0 = np.zeros(np.shape(x), F)
        if near.any(): a, b = cells(x[near], y[near], z[near], 0.150, 31); e[near] = np.clip(b - a, 0, 1); c0[near] = a
        d = r - R + 0.030 * sstep(0.30, 0.0, e) + 0.022 * (c0 ** 2) * near - 0.010 + 0.006 * noise(x, y, z, 9, 5); q.add(d, rock, rough=0.62)
        if q.shade:
            q.tint(sstep(0.22, 0.0, e) * 0.75, deep); q.tint(sstep(0.2, 0.8, noise(x, y, z, 5, 7)) * 0.4, pale); q.tint(sstep(0.62, 0.72, noise(x, y, z, 26, 8)) * 0.8, '#e8dcff')
            k = (R - 0.022 - r) / (R - IN); q.tint(sstep(0, 0.05, k), '#f4e8ff', rough=0.25); q.tint(sstep(0.24, 0.30, k), '#7f52e8', rough=0.2); q.tint(sstep(0.44, 0.50, k), '#ffe0f6', rough=0.2); q.tint(sstep(0.60, 0.66, k), pink, rough=0.12, glow=0.35)
        q.cut(r - IN, pink, 0.004, rough=0.12, glow=0.30); return q, x, y, z

    def back(p):
        q, x, y, z = shell(p); q.d = smax(q.d, z * math.cos(8 * RAD) - y * math.sin(8 * RAD) + 0.006, 0.005)      # the rear half
        for at, v, ln, r, tw, c, t in (((0.02, 0.265, -0.115), (0.10, 0.90, -0.30), 0.315, 0.066, 0.2, pink, '#ffd0f4'), ((0.135, 0.230, -0.120), (0.55, 0.75, -0.30), 0.235, 0.052, 0.7, cyan, '#eaffff'), ((-0.105, 0.245, -0.115), (-0.48, 0.80, -0.25), 0.255, 0.055, 0.1, '#a65cff', '#f0dcff'), ((0.03, 0.190, -0.230), (0.10, 0.55, -0.80), 0.200, 0.050, 0.5, cyan, '#eaffff'), ((-0.06, 0.05, -0.290), (-0.20, 0.15, -0.95), 0.170, 0.046, 0.9, pink, '#ffd0f4'),
                                   ((0.285, 0.055, -0.075), (0.93, 0.32, -0.18), 0.190, 0.047, 0.4, '#a65cff', '#f0dcff'), ((-0.285, 0.045, -0.075), (-0.93, 0.28, -0.18), 0.200, 0.047, 0.8, cyan, '#eaffff'), ((0.280, -0.060, -0.090), (0.90, -0.25, -0.30), 0.120, 0.036, 0.2, pink, '#ffd0f4'), ((-0.275, -0.070, -0.090), (-0.90, -0.30, -0.25), 0.130, 0.036, 0.6, pink, '#ffd0f4')):
            gem(q, np.array(at) + E, v, ln, r, tw, c, t, '#3a1470', 0.003, 0.42, point=0.42)
        return q
    B.bone('body', E).part('back', back, (-0.50, 0.10, -0.50), (0.50, 1.04, 0.12), 'body', 1100, uv=1.0, blur=0.5)

    def upper(p):
        q, x, y, z = shell(p)
        q.d = smax(q.d, np.maximum(-(y * math.cos(31 * RAD) - z * math.sin(31 * RAD)), -(z * math.cos(8 * RAD) - y * math.sin(8 * RAD)) + 0.006), 0.005)
        for i, t in enumerate(np.linspace(-58, 58, 6)): v = np.array([math.sin(t * RAD), 0, math.cos(t * RAD)]); w = v * math.cos(38 * RAD) + np.array([0, math.sin(38 * RAD), 0]); gem(q, E + w * (R - 0.045), v * 0.92 + np.array([0, -0.05 if i % 2 else 0.22, 0]), 0.120 if i % 2 else 0.150, 0.034, i * 0.4, (pink, '#a65cff', cyan)[i % 3], '#ffffff', '#3a1470', 0.003, 0.45, point=0.55, sink=0.03)
        return q
    B.bone('lid', E, 'body').part('lid', upper, (-0.42, 0.42, -0.05), (0.42, 0.84, 0.50), 'lid', 700, uv=1.1, blur=0.5)

    def under(p):
        q, x, y, z = shell(p); q.d = smax(q.d, np.maximum(y * math.cos(-27 * RAD) - z * math.sin(-27 * RAD), -(z * math.cos(8 * RAD) - y * math.sin(8 * RAD)) + 0.006), 0.005)
        for i, t in enumerate(np.linspace(-50, 50, 5)): v = np.array([math.sin(t * RAD), 0, math.cos(t * RAD)]); w = v * math.cos(-34 * RAD) + np.array([0, math.sin(-34 * RAD), 0]); gem(q, E + w * (R - 0.045), v * 0.80 + np.array([0, 0.42 if i % 2 else 0.25, 0]), 0.120 if i % 2 else 0.095, 0.032, i * 0.6, (cyan, pink)[i % 2], '#ffffff', '#3a1470', 0.003, 0.45, point=0.55, sink=0.03)
        return q
    B.bone('lidD', E, 'body').part('lidD', under, (-0.40, 0.10, -0.05), (0.40, 0.45, 0.48), 'lidD', 560, uv=1.1, blur=0.5)
    B.bone('eye', E, 'body').eye('eye', E, 0.222, mirror=False, cell=2, seg=(22, 10), sclera='#fff4ff', iris='#d01fae', size=0.47, ring='#4a0f7a', pupil='#160428', psize=0.48, glow=0.35, fibres=0.8, shade=0.36, hl=0.22)

    def shards(p):
        q = Clay(p)
        for i, (a, yy, r, s) in enumerate(((15, 0.150, 0.31, 0.048), (100, 0.110, 0.30, 0.040), (170, 0.165, 0.33, 0.050), (250, 0.105, 0.31, 0.042), (315, 0.170, 0.33, 0.038))):
            v = dirv(a, 0); c = (v[0] * r, yy, v[2] * r)
            if i % 2: gem(q, np.array(c) - [0, s, 0], (math.sin(i), 2, math.cos(i)), s * 2.3, s * 0.62, i, (cyan, pink)[i // 2 % 2], '#ffffff', '#3a1470', 0, 0.5, point=0.5)
            else: d, u = prism(q, c, (math.sin(i * 3), 1, math.cos(i * 3)), s * 0.9, s * 0.95, i, 0.5, 5, s * 0.7); q.add(d, rock, 0, rough=0.6); q.tint(sstep(0, s, u) * 0.6 * (d < 0.01), pale)
        return q
    B.bone('spin', (0, 0.14, 0), 'body').part('shards', shards, (-0.42, 0.02, -0.42), (0.42, 0.28, 0.42), 'spin', 130, h=0.0055, uv=0.8, blur=0.3, ao=False)
    return B


# ================================================================ VOLCANO
LAVA, HOT = '#ff6a10', '#ffd23a'


def basalt(q, d, col, size, seed, k=0.0, lava=0.0, deep_='#2c2438', pale='#a596b4', gap=0.016, rough=0.6, at=(0, 0, 0)):
    """Clay that is split into blocks: grooves along cell walls, some of them with lava in them (lava: how many)."""
    x, y, z = q.x - at[0], q.y - at[1], q.z - at[2]; near = np.abs(d) < 0.07; e = np.full(np.shape(x), 1.0, F)
    if near.any(): a, b = cells(x[near], y[near], z[near], size, seed); e[near] = (b - a) * 0.5
    w = sstep(0.16, 0.0, e); q.add(d + gap * w, col, k, 0.004, rough=rough); on = (np.abs(d) < 0.03)
    if q.shade:
        q.tint(sstep(0.15, 0.8, noise(x, y, z, 6, seed + 2)) * on * 0.35, pale); q.tint(sstep(0.13, 0.03, e) * on * 0.8, deep_)
        if lava: g = sstep(0.075, 0.02, e) * on * sstep(1 - 2 * lava, 1.2 - 2 * lava, noise(x, y, z, 2.6, seed + 5)); q.tint(g, LAVA, glow=1.0); q.tint(g * sstep(0.04, 0.0, e), HOT)
    return e


# ---- Basalto: an imp that climbed out of the columns ----------------------------------------------------------------
@creature('diablo')
def _():
    B = Body(ao=(0.30, 0.08, 0.16), light=0.20, edge=0.42)
    rock, dark, pale = '#75658a', '#352a45', '#c0b0cc'; C = (0, 0.555, 0.0); m = Mouth(C, -11, 45, 25, 15, inside=LAVA, tongue=HOT, glow=1.0)
    ec = (0.114, 0.605, 0.190); er = 0.094

    def base(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; ax = np.abs(x)
        d = smin(box(x, y, z, C, (0.258, 0.185, 0.215), 0.115), ellip(x, y, z, (0, 0.545, 0.03), (0.275, 0.180, 0.225)), 0.05); d = smin(d, ellip(ax, y, z, (0.200, 0.480, 0.075), (0.090, 0.075, 0.110)), 0.04)
        d = smin(d, path(ax, y, z, [(0.030, 0.675, 0.200, 0.030), (0.120, 0.722, 0.185, 0.046), (0.215, 0.735, 0.110, 0.032)], 0.02), 0.025); basalt(q, d, rock, 0.150, 41, 0, 0.55, dark, pale, 0.014); return q

    def head(p):
        q = base(p); q.cut(ball(np.abs(q.x), q.y, q.z, ec, er + 0.004), '#2a0c10', 0.010); return m.carve(q)
    B.bone('body', (0, 0.18, 0)).bone('head', (0, 0.38, 0), 'body').bone('jaw', (0, 0.53, 0.0), 'head')
    B.part('head', head, (-0.34, 0.33, -0.28), (0.34, 0.82, 0.32), soft('head', ('jaw', m.jaw(72, -62))), 1150, uv=1.2, blur=0.6)
    f, lo, hi = m.teeth(base, [(-32, 0.046, 0.026), (-16, 0.040, 0.025), (0, 0.036, 0.024), (16, 0.040, 0.025), (32, 0.046, 0.026)], [], col='#fff0d8'); B.part('teethU', f, lo, hi, 'head', 80, h=0.005)
    f, lo, hi = m.teeth(base, [], [(-24, 0.058, 0.027), (-8, 0.034, 0.023), (8, 0.034, 0.023), (24, 0.058, 0.027)], col='#fff0d8'); B.part('teethD', f, lo, hi, 'jaw', 70, h=0.005)
    f, lo, hi = lid(ec, er, dark, 0.40, 26, rough=0.6, th=0.026); B.bone('eyeL', ec, 'head').bone('lidL', ec, 'head').part('lidL', f, lo, hi, 'lidL', 130, mirror=True)
    B.eye('eyeL', ec, er, sclera='#fff0b0', iris='#ff7a10', size=0.56, ring='#c22a08', pupil='#200608', psize=0.55, slit=True, glow=0.55, shade=0.30)

    def horn(p):                                                                                                       # a bundle of basalt columns for each horn
        q = Clay(p)
        for at, v, ln, r, tw in (((0.165, 0.665, -0.035), (0.46, 0.88, -0.10), 0.300, 0.056, 0.1), ((0.245, 0.640, -0.045), (0.62, 0.78, -0.14), 0.190, 0.050, 0.5), ((0.170, 0.650, -0.115), (0.48, 0.80, -0.36), 0.215, 0.050, 0.8), ((0.105, 0.690, -0.075), (0.24, 0.95, -0.18), 0.165, 0.046, 0.3)):
            d, u = prism(q, at, v, ln, r, tw, 0.0, 6, 0.10); q.add(d - 0.004, rock, 0.001, 0.002, rough=0.55); on = d < 0.012; q.tint(sstep(ln * 0.30, 0.0, u) * on * 0.7, dark); q.tint(sstep(ln - 0.020, ln - 0.008, u) * on, '#e8d8e4'); q.tint(sstep(0.008, 0.003, np.abs(u - ln * 0.55)) * on * 0.8, dark); q.tint(sstep(0.075, 0.0, u) * on * 0.85, LAVA, glow=0.75)
        return q
    B.part('hornL', horn, (0.04, 0.54, -0.28), (0.45, 1.02, 0.06), 'head', 260, mirror=True, blur=0.3)

    def torso(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; d = ellip(x, y, z, (0, 0.265, -0.01), (0.165, 0.155, 0.140)); d = smin(d, ellip(x, y, z, (0, 0.355, -0.01), (0.140, 0.080, 0.120)), 0.05); basalt(q, d, rock, 0.115, 43, 0, 0.35, dark, pale, 0.012)
        h = np.hypot(x / 0.092, (y - 0.262) / 0.092); q.push(-0.018 * sstep(1.05, 0.85, h) * (z > 0)); q.tint(sstep(1.08, 0.95, h) * (z > 0), LAVA, rough=0.4, glow=1.0); q.tint(sstep(0.75, 0.2, h + 0.35 * noise(x, y, z, 9, 4)) * (z > 0), HOT); cr = np.abs(noise(x, y, 0 * x, 9.5, 17)); q.tint(sstep(0.10, 0.04, cr) * sstep(0.95, 0.80, h) * (h > 0.25) * (z > 0) * 0.85, '#7a1c08', glow=0.15)        # a molten belly
        return q
    B.part('torso', torso, (-0.21, 0.08, -0.19), (0.21, 0.46, 0.18), 'body', 420, uv=1.0)

    def leg(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; q.add(cone(x, y, z, (0.095, 0.165, 0), (0.105, 0.090, 0.005), 0.052, 0.050), LAVA, rough=0.5, glow=0.85); basalt(q, smax(box(x, y, z, (0.110, 0.045, 0.030), (0.076, 0.050, 0.110), 0.030), 0.002 - y, 0.006), rock, 0.100, 45, 0.006, 0, dark, pale, 0.010); return q
    B.bone('legL', (0.095, 0.165, 0), 'body').part('legL', leg, (0.0, -0.02, -0.11), (0.21, 0.24, 0.17), 'legL', 160, mirror=True)
    A = [(0.150, 0.350, 0.0), (0.262, 0.290, 0.040), (0.318, 0.235, 0.115)]

    def arm(p):                                                                                                        # stones held together by heat, and big fists
        q = Clay(p); x, y, z = q.x, q.y, q.z; q.add(path(x, y, z, [(*A[0], 0.040), (*A[1], 0.036), (*A[2], 0.040)], 0.01), LAVA, rough=0.5, glow=0.85); basalt(q, ball(x, y, z, (0.215, 0.322, 0.018), 0.062), rock, 0.10, 47, 0.004, 0, dark, pale, 0.010)
        f = smin(box(x, y, z, (0.330, 0.200, 0.140), (0.080, 0.078, 0.082), 0.035), box(x, y, z, (0.285, 0.195, 0.205), (0.030, 0.034, 0.040), 0.014), 0.012); u = np.abs(np.mod((x - 0.330) / 0.050 + 0.5, 1) - 0.5) * 0.050; basalt(q, f + 0.016 * sstep(0.012, 0.0, 0.025 - u) * (z > 0.17) * (np.abs(x - 0.33) < 0.06), rock, 0.130, 49, 0.004, 0.5, dark, pale, 0.012); return q
    B.bone('armL', A[0], 'body').part('armL', arm, (0.08, 0.09, -0.07), (0.44, 0.42, 0.27), 'armL', 330, mirror=True)
    T = curve([(0, 0.190, -0.110), (0.060, 0.120, -0.250), (0.190, 0.115, -0.330), (0.300, 0.200, -0.330), (0.345, 0.320, -0.290)], 10)

    def tail(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; q.add(path(x, y, z, [(*t, w) for t, w in zip(T, np.linspace(0.036, 0.020, 11))], 0.01), LAVA, rough=0.5, glow=0.85)
        for i, r in ((1, 0.058), (3, 0.052), (5, 0.045), (7, 0.039)): basalt(q, ball(x, y, z, T[i], r), rock, 0.09, 51 + i, 0.003, 0, dark, pale, 0.008)
        gem(q, np.array(T[10]) - [0, 0.03, 0], (0.12, 1, 0.12), 0.155, 0.050, 0.3, LAVA, HOT, '#8a1c08', 0.004, 0.9, point=0.70, sides=5); return q
    B.bone('t1', T[1], 'body').bone('t2', T[4], 't1').bone('t3', T[8], 't2').part('tail', tail, (-0.10, 0.04, -0.42), (0.43, 0.50, -0.05), chain(['t1', 't2', 't3'], T), 330, uv=0.8)
    return B


# ---- Meteoro: a burning rock that fell from the sky, grinning ---------------------------------------------------------
@creature('calavera')
def _():
    B = Body(ao=(0.46, 0.06, 0.06), light=0.10, floor=False)
    C = (0, 0.46, 0.02); rock, dark = '#8a4638', '#3a1416'; m = Mouth(C, -12, 44, 30, 14, inside='#ffb01c', tongue=None, glow=1.0); ec = (0.106, 0.525, 0.205)
    pits = [((58, 38), 0.080), ((-66, 30), 0.066), ((8, 62), 0.070), ((96, -8), 0.075), ((-100, -4), 0.080), ((-34, 58), 0.045), ((70, -30), 0.042)]

    def base(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; d = ellip(x, y, z, C, (0.285, 0.272, 0.268)) + 0.012 * noise(x, y, z, 5, 3)
        for (a, b), r in pits: e = ball(x, y, z, np.array(C) + dirv(a, b) * 0.285, r) + r; d = d + 0.024 * sstep(1.0, 0.55, e / r) - 0.012 * np.exp(-((e / r - 1.12) / 0.16) ** 2)      # craters
        basalt(q, d, rock, 0.170, 61, 0, 0.75, dark, '#d88a5c', 0.016, 0.7); q.tint(sstep(0.10, -0.20, z) * 0.75, LAVA, glow=0.55); return q

    def body(p):
        q = base(p); x, y, z = q.x, q.y, q.z; ax = np.abs(x); h = smax(ellip(ax, y, z, (ec[0], ec[1], 0.255), (0.088, 0.082, 0.12)), (y - ec[1] - 0.030 - 0.46 * (ax - ec[0])) * 0.9, 0.010); q.cut(h, '#2a0608', 0.008, rough=0.9); m.carve(q); return q
    B.bone('body', (0, 0.46, 0)).bone('jaw', (0, 0.42, -0.02), 'body'); B.part('body', body, (-0.35, 0.14, -0.31), (0.35, 0.79, 0.35), soft('body', ('jaw', m.jaw(74, -66))), 1300, uv=1.2, blur=0.6)
    f, lo, hi = m.teeth(base, [(-30, 0.070, 0.030), (-11, 0.046, 0.025), (10, 0.046, 0.025), (30, 0.070, 0.030)], col='#4a1c1c', rough=0.5); B.part('teethU', f, lo, hi, 'body', 70, h=0.005)
    f, lo, hi = m.teeth(base, [], [(-20, 0.056, 0.028), (0, 0.044, 0.025), (20, 0.056, 0.028)], col='#4a1c1c', rough=0.5); B.part('teethD', f, lo, hi, 'jaw', 55, h=0.005)

    def eye(p):
        q = Clay(p); x, y, z = q.x - ec[0], q.y - ec[1], q.z - ec[2]; q.add(smax(ellip(x, y, z, (0, 0, 0), (0.068, 0.066, 0.034)), (y - 0.020 - 0.46 * x) * 0.9, 0.010), '#fff2a8', glow=1.0, rough=0.3); q.tint(sstep(0.45, 1.0, np.hypot(x / 0.068, y / 0.066)), '#ff9a1a'); q.tint(sstep(0.024, 0.016, np.hypot(x + 0.010, y + 0.010)), '#7a1408', glow=0.2); return q
    B.bone('eyeL', ec, 'body').part('eyeL', eye, (0.02, 0.43, 0.15), (0.19, 0.60, 0.26), 'eyeL', 70, mirror=True, h=0.005, ao=False)
    tongues = []
    for i in range(11): a = (i - 5) * 29 * RAD; k = 0.80 + 0.35 * float(rnd(np.float32(i), np.float32(2))); tongues.append((np.array([math.sin(a) * 0.215, 0.46 + math.cos(a) * 0.205, -0.080]), unit([math.sin(a) * 0.85, math.cos(a) * 0.85 + 0.30, -0.55]), 0.34 * k * (1.0 if math.cos(a) > -0.3 else 0.62), 0.085))
    for a, h, l in ((40, 0.20, 0.46), (160, 0.16, 0.50), (270, 0.18, 0.42), (0, 0.0, 0.60)): tongues.append((np.array([math.sin(a * RAD) * h * 0.7, 0.47 + math.cos(a * RAD) * h * 0.7, -0.17]), unit([math.sin(a * RAD) * 0.25, math.cos(a * RAD) * 0.2 + 0.42, -0.90]), l, 0.105))

    def fire(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; heat = np.zeros(np.shape(x), F)
        for i, (at, v, ln, r) in enumerate(tongues):
            sd = unit(np.cross(v, [0.2, 0.3, 1.0])) * (1 if i % 2 else -1) * ln * 0.13; P = [(*(at - v * 0.02), r), (*(at + v * ln * 0.36 + sd), r * 0.82), (*(at + v * ln * 0.70 - sd * 0.4), r * 0.42), (*(at + v * ln + sd * 0.9), 0.006)]; d = path(x, y, z, P, 0.03)
            if q.shade: s = along(x, y, z, [t[:3] for t in P]); heat = np.where(d < 0.012, np.maximum(heat * 0, s), heat)
            q.add(d, LAVA, 0.028, 0.02, rough=0.5, glow=0.95)
        q.tint(sstep(0.45, 0.05, heat), HOT); q.tint(sstep(0.55, 1.0, heat), '#e8230c'); q.tint(sstep(0.30, 0.17, np.sqrt((x - C[0]) ** 2 + (y - C[1]) ** 2 + (z - C[2]) ** 2) - 0.12) * 0.8, '#fff0a0'); return q
    B.bone('f1', (0, 0.52, -0.10), 'body').bone('f2', (0, 0.62, -0.34), 'f1').part('fire', fire, (-0.52, 0.10, -0.72), (0.52, 0.98, 0.08), soft('body', ('f2', lambda x, y, z: sstep(-0.24, -0.42, z)), ('f1', lambda x, y, z: sstep(-0.06, -0.24, z))), 900, uv=0.8)
    return B


# ================================================================ THE BOSSES
# ---- Rey Bomba: a bomb carved from a tree burl, king of the forest --------------------------------------------------
@creature('jefe', 'b')
def _():
    B = Body(ao=(0.30, 0.13, 0.10), edge=0.34, light=0.20)
    wood, pale, bark, dark, honey, iron, moss = '#a85f2a', '#f6c47c', '#7a4a28', '#2f1a0f', '#ffb030', '#4d5470', '#2f8a3a'
    C, R = (0, 0.46, 0), 0.325; m = Mouth(C, -12, 43, 28, 11, depth=0.055, inside='#ff7a10', tongue='#ffe04a', glow=1.0)
    face = lambda a, b: np.hypot(a / 59, (b + 1) / 44) - 1                                                              # the cut end of the trunk, where its face is carved

    def base(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; a, b, r = polar(x, y, z, C); k = RAD * r; f = face(a, b); fd = f * 48 * k; near = np.abs(r - R) < 0.10; ridge = np.ones(np.shape(x), F)
        if near.any(): e0, e1 = cells(x[near] + 0.012 * noise(x[near], y[near], z[near], 9, 2), y[near] * 0.40, z[near], 0.088, 5); ridge[near] = sstep(0.02, 0.30, e1 - e0)
        out = sstep(-0.004, 0.010, fd); d = r - R + 0.013 * out * (1 - 1.7 * ridge) + 0.003 * out * noise(x, y * 0.3, z, 34, 6) - 0.012 * (1 - out); rim = np.exp(-((fd - 0.020) / 0.016) ** 2); q.add(d - 0.020 * rim, bark, rough=0.85)
        if q.shade:
            q.tint((1 - ridge) * out * 0.85, dark); q.tint(sstep(0.0, 0.8, noise(x, y * 0.25, z, 30, 7)) * ridge * out * 0.45, '#b98a5a'); q.tint(sstep(0.25, 0.8, noise(x, y, z, 3.2, 9)) * out * sstep(0.45, 0.75, y) * 0.55, moss); on = 1 - out; g = f + 1 + 0.05 * noise(x, y, z, 5, 3); q.tint(on, pale, rough=0.55); q.tint(on * sstep(0.35, 0.95, np.sin(g * 34)) * 0.50, wood); q.tint(on * sstep(0.80, 0.99, g) * 0.75, wood)      # growth rings
            ck = np.abs(np.mod(np.arctan2(b + 1, a) * 2.2 + 0.4, 1) - 0.5) * g * 0.6; q.tint(on * sstep(0.012, 0.003, ck) * (g > 0.62) * 0.7, dark)
        return q

    def hoops(q):                                                                                                      # iron hoops hold it together
        a, b, r = polar(q.x, q.y, q.z, C); k = RAD * r
        for b0, w in ((51, 5.2), (-45, 5.2)): h = np.hypot(np.maximum(np.abs(b - b0 - (6 if b0 < 0 else -4) * np.exp(-(a / 40) ** 2)) - w, 0) * k, r - R - 0.006) - 0.015; q.add(h, iron, 0.004, 0.003, rough=0.38, metal=0.75)
        for b0 in (51, -45):
            for i in range(12): t = i * 30 + 15; v = dirv(t, b0 + (6 if b0 < 0 else -4) * math.exp(-((t if t < 180 else t - 360) / 40) ** 2)); q.add(ball(q.x, q.y, q.z, np.array(C) + v * (R + 0.020), 0.017), honey, 0.004, 0.003, rough=0.28, metal=0.8)
        return q
    ec = (0.126, 0.548, 0.232); er = 0.102

    def body(p): q = base(p); q.cut(ball(np.abs(q.x), q.y, q.z, ec, er + 0.005), '#2a1006', 0.012); m.carve(q); return hoops(q)
    B.bone('body', (0, 0.12, 0)).bone('head', C, 'body').bone('jaw', (0, 0.47, 0.02), 'head'); jw = m.jaw(76, -88)
    B.part('body', body, (-0.38, 0.09, -0.38), (0.38, 0.84, 0.39), soft('head', ('jaw', jw)), 1900, uv=1.1)
    f, lo, hi = m.teeth(base, [(-34, 0.052, 0.030), (-19, 0.066, 0.032), (-5, 0.044, 0.027), (19, 0.066, 0.032), (34, 0.052, 0.030)], col='#fff0cc', rough=0.45); B.part('teethU', f, lo, hi, 'head', 130, h=0.005)
    f, lo, hi = m.teeth(base, [], [(-26, 0.050, 0.030), (-10, 0.058, 0.032), (8, 0.050, 0.031), (25, 0.056, 0.031)], col='#fff0cc', rough=0.45); B.part('teethD', f, lo, hi, 'jaw', 120, h=0.005)
    f0, lo, hi = lid(ec, er, bark, 0.40, 28, th=0.030, rough=0.8, rim=0.012)

    def brow(p): q = f0(p); n = np.abs(noise(q.x * 0.35, q.y, q.z, 22, 6)); q.push(-0.007 * sstep(0.25, 0.0, n)); q.tint(sstep(0.22, 0.02, n) * 0.8, dark); q.tint(np.exp(-((ec[1] + 0.40 * er + (q.x - ec[0]) * math.tan(28 * RAD) - q.y + 0.010) / 0.011) ** 2) * 0.8, pale); return q
    B.bone('eyeL', ec, 'head').bone('lidL', ec, 'head').part('lidL', brow, lo, hi, 'lidL', 210, mirror=True)
    B.eye('eyeL', ec, er, seg=(16, 9), sclera='#3a120a', iris='#ffb81c', size=0.58, ring='#ff5a00', pupil='#2a0a04', psize=0.48, glow=0.95, shade=0.25)

    def beard(p):                                                                                                      # a beard of moss
        q = Clay(p); x, y, z = q.x, q.y, q.z; d = ellip(x, y, z, (0, 0.225, 0.205), (0.205, 0.105, 0.120)); near = np.abs(d) < 0.13; t = np.zeros(np.shape(x), F); th = np.arctan2(x, z - 0.02)
        t[near] = locks(th[near] / (2 * math.pi) * 19, (0.36 - y[near]) / 0.075, 0, 33, 2.4, 0.9); q.add(d - 0.070 * t * sstep(0.34, 0.27, y), '#1f5a2c', rough=0.9); q.tint(sstep(0.10, 0.6, t), '#4fae3e'); q.tint(sstep(0.55, 1, t) * 0.9, '#b9ec5a')
        for c in ((0.115, 0.262, 0.300), (-0.090, 0.215, 0.318), (0.030, 0.165, 0.335)): v = np.array([c[0], 0, 0.3]); v /= np.linalg.norm(v); u, w, n = local(q, c, (0, 1, 0), v); rr = np.hypot(u, w); q.add(smax(rr - 0.034 * (0.72 + 0.32 * np.abs(np.cos(np.arctan2(w, u) * 2.5))), np.abs(n - 0.03) - 0.009, 0.004), '#ffffff', 0.004, 0.003, rough=0.5); q.add(ball(x, y, z, np.array(c) + v * 0.040, 0.012), '#ffc21a', 0.003, 0.002)
        return q
    B.part('beard', beard, (-0.29, 0.02, 0.06), (0.29, 0.37, 0.42), 'jaw', 620, uv=0.9)

    def crown(p):                                                                                                      # braided branches, with mushrooms that glow for jewels
        q = Clay(p); x, y, z = q.x, q.y, q.z; th = np.arctan2(x, z); rho = np.hypot(x, z)
        for ph in (0, math.pi): q.add(np.hypot(rho - 0.196 - 0.017 * np.cos(th * 5 + ph), (y - 0.755) - 0.022 * np.sin(th * 5 + ph)) - 0.026 + 0.004 * noise(x, y, z, 15, 3), honey, 0.004, 0.003, rough=0.45, metal=0.25)
        for i in range(7):
            a = i * 2 * math.pi / 7; v = np.array([math.sin(a), 0, math.cos(a)]); h = 0.205 if i == 0 else 0.150 + 0.03 * (i % 2); s = np.array([math.cos(a), 0, -math.sin(a)]) * (1 if i % 2 else -1); b0 = v * 0.200 + [0, 0.760, 0]; b1 = v * 0.236 + [0, 0.760 + h * 0.60, 0]; b2 = v * 0.248 + s * 0.012 + [0, 0.760 + h, 0]
            q.add(path(x, y, z, [(*b0, 0.036), (*b1, 0.026), (*b2, 0.005)], 0.01) + 0.003 * noise(x, y, z, 18, 4), honey, 0.012, 0.004, rough=0.45, metal=0.25); q.add(path(x, y, z, [(*(b0 * 0.45 + b1 * 0.55), 0.020), (*(b1 + s * 0.050 + [0, 0.012, 0]), 0.005)], 0.01), honey, 0.008, 0.004, rough=0.45, metal=0.25)
        q.tint(sstep(0.80, 0.95, y) * 0.6, '#fff0b0'); q.tint(sstep(0.2, 0.7, np.abs(noise(x, y * 0.4, z, 20, 6))) * 0.25, '#a8541a')
        for i, (dx, r) in enumerate(((0.5, 0.044), (-0.5, 0.044), (1.55, 0.036), (-1.55, 0.036), (3.5, 0.036), (-3.5, 0.036))): a = dx * 2 * math.pi / 7; v = np.array([math.sin(a), 0, math.cos(a)]); c = v * 0.236 + [0, 0.800, 0]; q.add(cone(x, y, z, v * 0.200 + [0, 0.760, 0], c, r * 0.36, r * 0.30), '#eafff4', 0.004, 0.003, glow=0.3); u = unit(v * 0.5 + [0, 1, 0]); P = [x - c[0], y - c[1], z - c[2]]; h = P[0] * u[0] + P[1] * u[1] + P[2] * u[2]; q.add(smax(np.sqrt(P[0] ** 2 + P[1] ** 2 + P[2] ** 2) - r, -h - r * 0.05, 0.010), '#2ff0c8', 0.003, 0.003, rough=0.2, glow=0.85)
        return q
    B.bone('crown', (0, 0.76, 0), 'head').part('crown', crown, (-0.30, 0.69, -0.30), (0.30, 1.00, 0.30), 'crown', 1000, uv=0.9, blur=0.5)
    rope = curve([(0, 0.76, 0), (-0.01, 0.90, 0.0), (0.03, 0.985, 0.0), (0.115, 1.01, 0.0)], 8)

    def fuse(p):                                                                                                       # its fuse is a vine
        q = Clay(p); s = along(q.x, q.y, q.z, rope); q.add(path(q.x, q.y, q.z, [(*t, 0.024) for t in rope], 0.006) - 0.004 * np.sin(s * 52 + np.arctan2(q.z, q.x)), '#6fae3a', rough=0.7)
        blade(q, (-0.005, 0.90, 0.01), (-0.8, 0.45, 0.35), (0, 0.4, 0.9), OVAL, 0.115, '#a8e04a', '#5fae2e', 0.009, 0.6); q.tint(sstep(0.80, 0.93, s) * (q.x > 0.05), '#3a1c10'); q.tint(sstep(0.93, 0.98, s) * (q.x > 0.05), '#ff9a20', glow=1.0); return q
    B.bone('fuse', (0, 0.84, 0), 'crown').part('fuse', fuse, (-0.14, 0.77, -0.06), (0.17, 1.06, 0.12), 'fuse', 170, uv=0.7, h=0.005)

    def stump(p):                                                                                                      # broken branches on its back, smouldering inside
        q = Clay(p); x, y, z = q.x, q.y, q.z; n = np.abs(noise(x, y * 0.3, z, 20, 5)); q.add(path(x, y, z, [(0.150, 0.56, -0.225, 0.062), (0.210, 0.665, -0.305, 0.055), (0.235, 0.80, -0.322, 0.053), (0.242, 0.90, -0.322, 0.056)], 0.03) + 0.010 * sstep(0.25, 0, n), bark, rough=0.85); q.tint(sstep(0.22, 0.02, n) * 0.8, dark)
        q.d = smax(q.d, y - 0.895 - 0.030 * np.sin(np.arctan2(x - 0.24, z + 0.322) * 3), 0.004); q.tint(sstep(0.860, 0.885, y), pale); q.cut(cone(x, y, z, (0.243, 1.0, -0.322), (0.238, 0.84, -0.322), 0.036, 0.032), '#ff6a10', 0.004, glow=0.95); q.add(path(x, y, z, [(0.222, 0.70, -0.330, 0.024), (0.300, 0.745, -0.360, 0.018), (0.335, 0.800, -0.360, 0.006)], 0.01), bark, 0.012, 0.005, rough=0.85); return q
    B.part('stumpL', stump, (0.07, 0.47, -0.42), (0.37, 0.96, -0.15), 'head', 270, mirror=True, uv=0.8)

    def arm(p):                                                                                                        # roots for arms, knots for fists
        q = Clay(p); x, y, z = q.x, q.y, q.z; n = np.abs(noise(x, y * 0.5, z * 0.5, 17, 8))
        for ph in (0, 2.1, 4.2): P = curve([(0.300, 0.470, 0.020), (0.375, 0.420, 0.045), (0.405, 0.345, 0.090), (0.398, 0.290, 0.150)], 8); q.add(path(x, y, z, [(t[0] + 0.020 * math.cos(ph + i * 0.7), t[1] + 0.020 * math.sin(ph + i * 0.7), t[2], 0.034) for i, t in enumerate(P)], 0.006), bark, 0.006, 0.004, rough=0.85)
        q.tint(sstep(0.2, 0.0, n) * 0.6, dark); q.add(np.hypot(np.maximum(np.abs((y - 0.330) * 0.75 - (z - 0.112) * 0.66) - 0.020, 0), np.hypot(x - 0.402, (y - 0.330) * 0.66 + (z - 0.112) * 0.75) - 0.056) - 0.012, iron, 0.004, 0.003, rough=0.38, metal=0.75)
        h = ellip(x, y, z, (0.396, 0.262, 0.195), (0.094, 0.084, 0.084)); q.add(h + 0.006 * np.sin(np.hypot(x - 0.396, z - 0.195) * 190) * (y > 0.29), wood, 0.006, 0.004, rough=0.6)
        for i in range(4): u = 0.330 + i * 0.043; q.add(path(x, y, z, [(u, 0.314, 0.218, 0.029), (u, 0.298, 0.274, 0.031), (u, 0.240, 0.280, 0.028)], 0.006), wood, 0.004, 0.003, rough=0.6); q.add(ellip(x, y, z, (u, 0.318, 0.268), (0.019, 0.014, 0.019)), pale, 0.004, 0.003, rough=0.5)
        q.add(path(x, y, z, [(0.312, 0.252, 0.225, 0.028), (0.350, 0.214, 0.288, 0.027)], 0.004), wood, 0.004, 0.003, rough=0.6); q.tint(sstep(0.10, 0.0, np.abs(noise(x, y, z, 14, 12))) * (z > 0.13) * 0.45, bark)
        blade(q, (0.350, 0.480, 0.030), (0.65, 0.70, 0.10), (-0.4, 0.3, 0.85), MAPLE, 0.20, '#ff8a14', '#e23a1a', 0.010, 0.8); blade(q, (0.335, 0.470, -0.020), (0.80, 0.25, -0.40), (0, 0.8, 0.5), OVAL, 0.17, '#ffcb2e', '#ff8a14', 0.010, 0.8); return q
    B.bone('armL', (0.315, 0.46, 0.02), 'head').part('armL', arm, (0.22, 0.14, -0.13), (0.56, 0.67, 0.34), 'armL', 760, mirror=True, uv=0.9)

    def foot(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; n = np.abs(noise(x, y * 0.4, z, 16, 4)); q.add(cone(x, y, z, (0.135, 0.18, 0.0), (0.142, 0.07, 0.01), 0.068, 0.070), bark, rough=0.85)
        for a, l in ((-34, 0.155), (2, 0.185), (40, 0.150), (150, 0.090), (-150, 0.090)): v = dirv(a, 0); q.add(smax(path(x, y, z, [(0.142, 0.065, 0.012, 0.060), (0.142 + v[0] * l * 0.55, 0.045, 0.012 + v[2] * l * 0.6, 0.046), (0.142 + v[0] * l, 0.016, 0.012 + v[2] * l, 0.013)], 0.02), -y, 0.008), bark, 0.018, 0.005, rough=0.85)
        q.push(-0.007 * sstep(0.2, 0, n)); q.tint(sstep(0.2, 0.0, n) * 0.7, dark); q.tint(sstep(0.09, 0.17, z) * 0.6, wood); return q
    B.bone('legL', (0.135, 0.18, 0), 'body').part('legL', foot, (0.02, -0.02, -0.12), (0.29, 0.26, 0.24), 'legL', 290, mirror=True, uv=0.9)
    return B


# ---- Escorpión: a temple guardian of red granite, inlaid with turquoise and gold ------------------------------------------
@creature('escorpion', 'b')
def _():
    B = Body(ao=(0.24, 0.05, 0.10), edge=0.44, light=0.20)
    stone, dark, pale, glowc = '#cf4a26', '#4a1220', '#ff9a66', '#2bf2e0'

    def slab(q, d, seed=0, k=0.003):
        q.add(d + 0.004 * noise(q.x, q.y, q.z, 13, seed + 3) - 0.003 * noise(q.x, q.y, q.z, 5, seed), stone, k, 0.003, rough=0.45); on = np.abs(d) < 0.02
        if q.shade: q.tint(sstep(0.35, 0.8, noise(q.x, q.y, q.z, 30, seed + 7)) * on * 0.35, dark); q.tint(sstep(0.45, 0.9, noise(q.x, q.y, q.z, 24, seed + 8)) * on * 0.30, pale)
        return q
    inlay = lambda q, w, col, **kw: q.push(-0.004 * w).tint(w, col, **{'rough': 0.12, **kw})

    def carapace(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; ax = np.abs(x); q.add(ellip(x, y, z, (0, 0.165, -0.12), (0.175, 0.090, 0.26)), dark, rough=0.6)
        for i in range(5, -1, -1):                                                                                     # blocks down its back
            zc = -0.020 - 0.068 * i; rx = 0.216 - 0.010 * i; top = 0.300 - 0.008 * i; d = box(x, y, z, (0, 0.185, zc), (rx, top - 0.185, 0.031), 0.016); d = smax(d, (y - top + 0.55 * np.maximum(0, ax - 0.095)) * 0.87, 0.010); slab(q, d, i); on = (np.abs(z - zc) < 0.030) * (y > 0.20) * (d < 0.012)
            fr = np.maximum(ax - 0.074 + 0.004 * i, np.abs(z - zc) - 0.0155); q.push(0.006 * sstep(0.010, 0.004, np.abs(fr - 0.004)) * on); q.tint(sstep(0.0095, 0.005, np.abs(fr - 0.004)) * on, GOLD, rough=0.27, metal=0.85); q.tint(sstep(0.0, -0.004, fr) * on, TURQ if i % 2 == 0 else LAPIS, rough=0.10)
        d = box(x, y, z, (0, 0.205, 0.125), (0.240, 0.118, 0.172), 0.060); d = smax(d, (y - 0.330 + 0.10 * np.maximum(0, z - 0.16) + 0.42 * np.maximum(0, ax - 0.135)) * 0.90, 0.016); d = smin(d, path(ax, y, z, [(0.022, 0.316, 0.255, 0.026), (0.110, 0.336, 0.245, 0.036), (0.195, 0.320, 0.190, 0.024)], 0.02), 0.020); slab(q, d, 9); on = d < 0.012       # the head block
        st = (np.mod(ax / 0.034, 1) < 0.5); side = sstep(0.128, 0.132, ax) * on * (z < 0.20) * (y > 0.12); q.tint(side, GOLD, rough=0.27, metal=0.85); q.tint(side * st, LAPIS, rough=0.12, metal=0.0); q.push(0.004 * side * st)                                                             # striped like a royal headdress
        e = np.abs(np.maximum(ax - 0.128, np.abs(z - 0.09) - 0.115)); q.push(0.005 * sstep(0.009, 0.003, e) * on * (y > 0.27)); q.tint(sstep(0.009, 0.004, e) * on * (y > 0.27), GOLD, rough=0.27, metal=0.85)
        c = (0, 0.332, 0.085); q.add(torus(x, y, z, c, 0.060, 0.015), GOLD, 0.003, 0.003, rough=0.25, metal=0.9); q.add(ellip(x, y, z, c, (0.055, 0.030, 0.055)), glowc, 0.003, 0.003, rough=0.07, glow=0.85)                                                                              # a jewel for a heart
        for sg in (1, -1): q.add(path(x * sg, y, z, [(0.070, 0.332, 0.085, 0.016), (0.110, 0.330, 0.050, 0.013), (0.118, 0.326, -0.010, 0.006)], 0.006), GOLD, 0.004, 0.003, rough=0.27, metal=0.85)
        q.tint(sstep(0.115, 0.07, y) * 0.7, dark); return q
    ec = (0.102, 0.272, 0.256); er = 0.084

    def body(p): q = carapace(p); q.cut(ball(np.abs(q.x), q.y, q.z, ec, er + 0.004), '#2a0a18', 0.010); return q
    B.bone('body', (0, 0.17, 0)).part('body', body, (-0.29, 0.02, -0.43), (0.29, 0.39, 0.37), 'body', 1900, uv=1.15)
    f0, lo, hi = lid(ec, er, stone, 0.50, 24, th=0.026, rough=0.45, rim=0.010)

    def hood(p): q = f0(p); q.tint(np.exp(-((ec[1] + 0.50 * er + (q.x - ec[0]) * math.tan(24 * RAD) - q.y + 0.011) / 0.012) ** 2), GOLD, rough=0.27, metal=0.85); return q
    B.bone('eyeL', ec, 'body').bone('lidL', ec, 'body').part('lidL', hood, lo, hi, 'lidL', 170, mirror=True)
    B.eye('eyeL', ec, er, seg=(14, 8), sclera='#1c0a24', iris='#2bf2e0', size=0.64, ring='#0c8f8a', pupil='#06120f', psize=0.58, slit=True, glow=0.95, shade=0.22)

    def fang(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; q.add(path(x, y, z, [(0.060, 0.160, 0.275, 0.042), (0.098, 0.137, 0.350, 0.034), (0.088, 0.120, 0.412, 0.022), (0.040, 0.112, 0.448, 0.003)], 0.015), GOLD, rough=0.27, metal=0.85); q.tint(sstep(0.325, 0.300, z), dark, rough=0.5, metal=0); return q
    B.bone('fangL', (0.06, 0.165, 0.27), 'body').part('fangL', fang, (0.0, 0.06, 0.21), (0.15, 0.23, 0.47), 'fangL', 130, mirror=True, uv=0.8)

    def post(q, a, b, r, seed, col=None):                                                                              # a squared stone from joint to joint
        a, b = np.array(a, float), np.array(b, float); L = np.linalg.norm(b - a); d, u = prism(q, a, b - a, L * 0.90, r, 0.4, 0.0, 4, -L * 0.10); return slab(q, d - 0.006, seed) if col is None else q.add(d - 0.004, col, 0.003, 0.003, rough=0.27, metal=0.85)
    for n, z0, dz, w in (('l1', 0.085, 0.13, 0.98), ('l2', 0.005, 0.0, 1.04), ('l3', -0.085, -0.15, 0.98)):
        P = [(0.170, 0.165, z0), (0.335 * w, 0.300, z0 + dz * 0.6), (0.430 * w, 0.150, z0 + dz * 0.95), (0.470 * w, 0.004, z0 + dz * 1.1)]

        def leg(p, P=P):
            q = Clay(p); x, y, z = q.x, q.y, q.z; q.add(path(x, y, z, [(*P[0], 0.026), (*P[1], 0.024), (*P[2], 0.020)], 0.004), dark, rough=0.5); post(q, P[0], P[1], 0.040, 3); post(q, P[1], P[2], 0.033, 4); q.add(ball(x, y, z, P[1], 0.047), GOLD, 0.004, 0.003, rough=0.27, metal=0.85); v = np.array(P[1]) - np.array([0.2 * w, 0.15, z0]); q.add(ball(x, y, z, np.array(P[1]) + unit(v) * 0.030, 0.026), TURQ, 0.003, 0.002, rough=0.1)
            q.add(path(x, y, z, [(*P[2], 0.032), (*P[3], 0.004)], 0.004), GOLD, 0.004, 0.003, rough=0.27, metal=0.85); return q
        lo, hi = np.min(P, 0) - 0.07, np.max(P, 0) + 0.08; B.bone(n + 'L', P[0], 'body').part(n + 'L', leg, lo, hi, n + 'L', 150, mirror=True, uv=0.8)
    A = [(0.195, 0.190, 0.185), (0.345, 0.260, 0.165), (0.392, 0.275, 0.255)]; W = np.array([0.385, 0.285, 0.350])

    def arm(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; q.add(path(x, y, z, [(*A[0], 0.032), (*A[1], 0.030), (*A[2], 0.034)], 0.004), dark, rough=0.5); post(q, A[0], A[1], 0.048, 5); q.add(ball(x, y, z, A[1], 0.058), GOLD, 0.004, 0.003, rough=0.27, metal=0.85)
        d = smin(box(x, y, z, W, (0.104, 0.082, 0.100), 0.040), box(x, y, z, W + [0.042, 0, 0.115], (0.056, 0.058, 0.080), 0.030), 0.02); slab(q, d, 6, 0.005); u, w = x - W[0], z - W[2]; tp = (y > W[1] + 0.045) * (d < 0.012)
        r = np.hypot(u, w + 0.012); q.push(0.006 * sstep(0.010, 0.004, np.abs(r - 0.056)) * tp); q.tint(sstep(0.010, 0.005, np.abs(r - 0.056)) * tp, GOLD, rough=0.27, metal=0.85); q.tint(sstep(0.050, 0.046, r) * tp, TURQ, rough=0.1); q.tint(sstep(0.024, 0.019, r) * tp, glowc, glow=0.9)
        q.tint(sstep(0.008, 0.002, np.abs(w - 0.100)) * (d < 0.012), GOLD, rough=0.27, metal=0.85); q.add(path(x, y, z, [(W[0] + 0.062, W[1], W[2] + 0.165, 0.048), (W[0] + 0.054, W[1], W[2] + 0.215, 0.030), (W[0] + 0.004, W[1] - 0.004, W[2] + 0.262, 0.005)], 0.02), GOLD, 0.006, 0.004, rough=0.27, metal=0.85)
        for i in range(3): t = 0.090 + i * 0.040; q.add(cone(x, y, z, (W[0] + 0.022, W[1], W[2] + t), (W[0] - 0.014, W[1], W[2] + t), 0.020, 0.004), GOLD, 0.004, 0.003, rough=0.27, metal=0.85)
        return q
    B.bone('armL', A[0], 'body').part('armL', arm, (0.11, 0.12, 0.08), (0.53, 0.41, 0.65), 'armL', 620, mirror=True)

    def pincer(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; slab(q, smin(path(x, y, z, [(W[0] - 0.050, W[1] + 0.004, W[2] + 0.055, 0.046), (W[0] - 0.092, W[1] + 0.004, W[2] + 0.140, 0.040)], 0.02), ball(x, y, z, (W[0] - 0.062, W[1] + 0.004, W[2] + 0.075), 0.05), 0.02), 7)
        q.add(path(x, y, z, [(W[0] - 0.094, W[1] + 0.004, W[2] + 0.150, 0.042), (W[0] - 0.080, W[1] + 0.002, W[2] + 0.200, 0.026), (W[0] - 0.028, W[1], W[2] + 0.245, 0.005)], 0.02), GOLD, 0.005, 0.004, rough=0.27, metal=0.85); return q
    B.bone('clawL', W + np.array([-0.045, 0, 0.045]), 'armL').part('clawL', pincer, (0.22, 0.20, 0.33), (0.42, 0.37, 0.64), 'clawL', 170, mirror=True, uv=0.9)
    P = [(0, 0.205, -0.340), (0, 0.350, -0.450), (0, 0.535, -0.465), (0, 0.690, -0.375), (0, 0.770, -0.240), (0, 0.775, -0.105)]

    def tail(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; q.add(path(x, y, z, [(*t, 0.044) for t in P], 0.02), dark, rough=0.5)
        for i in range(5):                                                                                             # five blocks, each with its band of enamel
            a, b = np.array(P[i]), np.array(P[i + 1]); c, v = (a + b) / 2, (b - a); L = np.linalg.norm(v); v = v / L; w = 0.092 - 0.007 * i; Y, Z = y - c[1], z - c[2]; u = Y * v[1] + Z * v[2]; n = -Y * v[2] + Z * v[1]; d = box(x, u, n, (0, 0, 0), (w, L * 0.40, w * 0.92), 0.028); slab(q, d, i + 11); on = d < 0.012
            bd = np.abs(u) - L * 0.150; q.tint(sstep(0.004, -0.002, bd) * on, TURQ if i % 2 == 0 else LAPIS, rough=0.1); q.push(0.005 * sstep(0.010, 0.004, np.abs(bd - 0.006)) * on); q.tint(sstep(0.010, 0.005, np.abs(bd - 0.006)) * on, GOLD, rough=0.27, metal=0.85)
            t = c + np.array([0, v[2], -v[1]]) * (w * 0.92); q.add(cone(x, y, z, t - np.array([0, v[2], -v[1]]) * 0.02, t + np.array([0, v[2], -v[1]]) * 0.050 + v * 0.02, 0.026, 0.004), GOLD, 0.005, 0.004, rough=0.27, metal=0.85)
        q.add(ellip(x, y, z, (0, 0.765, -0.040), (0.082, 0.080, 0.094)), glowc, 0.004, 0.003, rough=0.08, glow=0.80); q.tint(sstep(0.35, 0.10, np.abs(noise(x, y, z, 8, 5)) if q.shade else 0) * (z > -0.10) * 0.5, '#d8fff6')
        for a in range(4): t = a * math.pi / 2 + math.pi / 4; q.add(path(x, y, z, [(math.cos(t) * 0.066, 0.768 + math.sin(t) * 0.064, -0.135, 0.020), (math.cos(t) * 0.090, 0.765 + math.sin(t) * 0.088, -0.050, 0.016), (math.cos(t) * 0.050, 0.758 + math.sin(t) * 0.048, 0.030, 0.012)], 0.006), GOLD, 0.004, 0.003, rough=0.27, metal=0.85)
        q.add(path(x, y, z, [(0, 0.755, 0.030, 0.046), (0, 0.712, 0.095, 0.030), (0, 0.620, 0.115, 0.003)], 0.01), GOLD, 0.008, 0.004, rough=0.25, metal=0.88); return q
    for i in range(5): B.bone(f't{i + 1}', P[i], f't{i}' if i else 'body')
    B.part('tail', tail, (-0.14, 0.10, -0.60), (0.14, 0.90, 0.14), chain([f't{i + 1}' for i in range(5)], P[:5] + [(0, 0.70, 0.02)], 0.35), 1200, uv=1.0)
    return B


# ---- Yeti: packed snow with fists of ice, wearing somebody's scarf --------------------------------------------------------
@creature('yeti', 'b')
def _():
    B = Body(ao=(0.22, 0.36, 0.72), light=0.17, cav=0.24, edge=0.36)
    snow, mid, deep, ice, navy, red = '#f6fbff', '#a6d2ff', '#4a86e0', '#58d8ff', '#17306e', '#e8283a'; C = (0, 0.575, 0.0)

    def pack_(q, d, seed, k=0.012, size=0.150, amp=0.020):
        """Snow pressed together by hand: lumps, with blue in the hollows."""
        near = np.abs(d) < 0.09; a = np.full(np.shape(q.x), 0.5, F)
        if near.any(): a[near] = cells(q.x[near], q.y[near], q.z[near], size, seed)[0]
        q.add(d + amp * (a * a * 1.5 - 0.45) + 0.004 * noise(q.x, q.y, q.z, 22, seed), snow, k, 0.008, rough=0.85); on = near
        if q.shade: q.tint(sstep(0.42, 0.85, a) * on * 0.65, mid); q.tint(sstep(0.72, 1.0, a) * on * 0.45, deep); q.tint(sstep(0.62, 0.08, q.y) * on * 0.42, mid)
        return q

    def hide(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; ax = np.abs(x)
        d = ellip(x, y, z, (0, 0.300, -0.025), (0.325, 0.290, 0.270)); d = smin(d, ellip(x, y, z, (0, 0.630, -0.020), (0.270, 0.215, 0.235)), 0.06); d = smin(d, ellip(ax, y, z, (0.235, 0.520, -0.03), (0.120, 0.100, 0.115)), 0.06); pack_(q, d, 71)
        f = np.hypot(x / 0.212, (y - 0.618) / 0.158); q.cut(np.where(z > 0, smax((f - 1) * 0.14, 0.140 - z, 0.01), 0.3), navy, 0.012, rough=0.30); q.tint(sstep(1.10, 0.95, f) * (z > 0.05) * (z < 0.215) * 0.6, '#2f6fe0')                                                                   # its face, a hollow of dark ice
        q.add(np.where(z > 0.02, ellip(x, y, z, (0, 0.606, 0.114), (0.188, 0.146, 0.108)), 0.3), '#3a7be8', 0.010, 0.006, rough=0.14)
        for a, b, r in (((0.028, 0.748, 0.212), (0.124, 0.796, 0.190), 0.036), ((0.124, 0.796, 0.190), (0.208, 0.756, 0.120), 0.033)): q.add(cone(ax, y, z, a, b, r, r) - 0.006 * noise(x, y, z, 14, 5), snow, 0.014, 0.006, rough=0.85)                      # banks of snow for brows
        q.add(prism(q, (0, 0.632, 0.208), (0, -0.20, 1.0), 0.090, 0.036, 0.5, 0.8, 5)[0], ice, 0.004, 0.003, rough=0.07, glow=0.25); return q
    ec = (0.098, 0.672, 0.180); er = 0.092; m = Mouth((0, 0.596, -0.02), -5, 40, 29, -5, depth=0.07, inside='#0b1540', tongue='#58d8ff')

    def body(p): q = hide(p); x, y, z = q.x, q.y, q.z; q.cut(ball(np.abs(x), y, z, ec, er + 0.004), '#0f2050', 0.010); m.carve(q); return q
    B.bone('body', (0, 0.10, 0)).bone('head', (0, 0.48, -0.02), 'body').bone('jaw', (0, 0.555, 0.02), 'head'); jw = m.jaw(62, -80)
    B.part('body', body, (-0.40, -0.02, -0.36), (0.40, 0.92, 0.36), soft('body', ('jaw', lambda x, y, z: jw(x, y, z) * (z > 0.10) * sstep(0.40, 0.47, y)), ('head', lambda x, y, z: sstep(0.42, 0.56, y) * sstep(0.30, 0.22, np.abs(x)))), 2000, uv=1.15)
    f, lo, hi = m.teeth(hide, [(-24, 0.070, 0.026), (-9, 0.036, 0.020), (9, 0.036, 0.020), (24, 0.070, 0.026)], col='#eafcff', rough=0.08); B.part('teethU', f, lo, hi, 'head', 90, h=0.005)
    f, lo, hi = m.teeth(hide, [], [(-16, 0.060, 0.026), (0, 0.032, 0.020), (16, 0.060, 0.026)], col='#eafcff', rough=0.08); B.part('teethD', f, lo, hi, 'jaw', 80, h=0.005)
    f, lo, hi = lid(ec, er, '#1c4ab8', 0.62, 20, th=0.022, rough=0.3); B.bone('eyeL', ec, 'head').bone('lidL', ec, 'head').part('lidL', f, lo, hi, 'lidL', 150, mirror=True)
    B.eye('eyeL', ec, er, seg=(14, 8), sclera='#f2fdff', iris='#25b8ff', size=0.52, ring='#0b2f8a', pupil='#071638', psize=0.54, glow=0.35, shade=0.22)

    def beard(p):                                                                                                      # icicles hang from its chin
        q = Clay(p); q.add(ellip(q.x, q.y, q.z, (0, 0.448, 0.208), (0.146, 0.042, 0.066)) - 0.006 * noise(q.x, q.y, q.z, 12, 3), snow, rough=0.85)
        for x0, ln, r in ((0.0, 0.200, 0.040), (0.062, 0.165, 0.036), (-0.062, 0.175, 0.036), (0.118, 0.115, 0.031), (-0.118, 0.125, 0.031)): gem(q, (x0, 0.446, 0.252 - 1.8 * x0 * x0), (x0 * 0.6, -1, 0.34), ln, r, x0 * 9, ice, '#f4feff', '#eaf8ff', 0.006, 0.32, point=0.82, sink=0.01)
        return q
    B.part('beard', beard, (-0.19, 0.20, 0.10), (0.19, 0.52, 0.37), 'jaw', 260, uv=0.9, blur=0.4)
    H = curve([(0.155, 0.770, -0.04), (0.275, 0.860, -0.060), (0.385, 0.830, -0.015), (0.420, 0.720, 0.060)], 12)

    def horn(p):                                                                                                       # horns of blue ice
        q = Clay(p); x, y, z = q.x, q.y, q.z; s = along(x, y, z, H); e = np.mod(s * 6, 1); q.add(path(x, y, z, [(*t, w) for t, w in zip(H, np.interp(np.arange(13) / 12, [0, 0.4, 1], [0.074, 0.060, 0.006]))], 0.01) - 0.009 * (1 - e) * (s < 0.93), ice, rough=0.08, glow=0.28); q.tint(sstep(0.45, 1.0, s), '#f0fdff'); q.tint(sstep(0.25, 0.0, s) * 0.8, '#1f6fe0'); q.tint(sstep(0.80, 0.98, e) * 0.5 * (s < 0.93), '#1f6fe0'); return q
    B.part('hornL', horn, (0.06, 0.67, -0.15), (0.50, 0.96, 0.13), 'head', 300, mirror=True)
    A = [(0.285, 0.520, -0.02), (0.390, 0.390, 0.010), (0.410, 0.240, 0.090)]

    def arm(p):                                                                                                        # snow down to the elbow, then boulders of ice
        q = Clay(p); x, y, z = q.x, q.y, q.z; pack_(q, path(x, y, z, [(*A[0], 0.100), (*A[1], 0.096), (0.400, 0.300, 0.055, 0.086)], 0.04), 73, 0.012, 0.13, 0.018)
        c = np.array([0.412, 0.175, 0.125]); d = ellip(x, y, z, c, (0.128, 0.118, 0.128)); near = np.abs(d) < 0.09; e = np.full(np.shape(x), 0.6, F); a = np.full(np.shape(x), 0.5, F)
        if near.any(): a[near], b = cells(x[near], y[near], z[near], 0.120, 77); e[near] = b - a[near]
        q.add(d + 0.026 * a * a - 0.006, ice, 0.004, 0.004, rough=0.08, glow=0.24); on = near * (d < 0.03); q.tint(sstep(0.10, 0.0, e) * on * 0.8, '#eafcff'); q.tint(sstep(0.4, 0.9, a) * on * 0.6, '#1f7fe8'); q.tint(sstep(0.16, 0.06, y) * on * 0.5, '#1a55c8')
        for v, ln, r in (((0.35, 0.55, 0.75), 0.120, 0.040), ((-0.35, 0.40, 0.85), 0.105, 0.036), ((0.02, 0.05, 1.0), 0.115, 0.038), ((0.95, 0.20, 0.25), 0.110, 0.036)): gem(q, c + unit(v) * 0.085, v, ln, r, ln * 30, '#9feeff', '#ffffff', '#1f7fe8', 0.004, 0.35, point=0.75, sink=0.02)
        return q
    B.bone('armL', A[0], 'body').bone('foreL', A[1], 'armL').part('armL', arm, (0.15, 0.02, -0.15), (0.60, 0.65, 0.36), soft('armL', ('foreL', lambda x, y, z: sstep(0.46, 0.34, y))), 900, mirror=True)

    def foot(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; pack_(q, smax(ellip(x, y, z, (0.155, 0.050, 0.095), (0.112, 0.082, 0.145)), 0.002 - y, 0.01), 79, 0, 0.11, 0.012)
        for u in (-0.060, 0.0, 0.060): gem(q, (0.155 + u, 0.038, 0.205), (u * 1.5, -0.12, 1), 0.105, 0.031, u * 20, ice, '#ffffff', '#1f7fe8', 0.006, 0.3, point=0.8, sink=0.02)
        return q
    B.bone('legL', (0.14, 0.12, 0), 'body').part('legL', foot, (0.02, -0.02, -0.07), (0.29, 0.15, 0.33), 'legL', 230, mirror=True, uv=0.9)

    def crystals(p):
        q = Clay(p)
        for at, v, ln, r, tw in (((0.0, 0.60, -0.19), (0.0, 0.70, -0.70), 0.330, 0.074, 0.2), ((0.135, 0.52, -0.200), (0.42, 0.62, -0.66), 0.260, 0.062, 0.6), ((-0.140, 0.54, -0.195), (-0.46, 0.66, -0.60), 0.270, 0.064, 0.1), ((0.060, 0.40, -0.260), (0.15, 0.32, -0.94), 0.200, 0.052, 0.9), ((-0.080, 0.38, -0.255), (-0.22, 0.28, -0.94), 0.210, 0.054, 0.4), ((0.280, 0.590, -0.060), (0.66, 0.74, -0.18), 0.190, 0.050, 0.3), ((-0.280, 0.590, -0.060), (-0.66, 0.74, -0.18), 0.205, 0.050, 0.7), ((0.340, 0.545, -0.040), (0.90, 0.42, -0.10), 0.130, 0.038, 0.5), ((-0.340, 0.545, -0.040), (-0.90, 0.42, -0.10), 0.125, 0.038, 0.1)): gem(q, at, v, ln, r, tw, ice, '#f4feff', '#1f7fe8', 0.002, 0.32)
        return q
    B.part('ice', crystals, (-0.52, 0.30, -0.56), (0.52, 0.94, 0.02), 'body', 440, uv=0.9, blur=0.3)

    def scarf(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; rho, th = np.hypot(x, (z + 0.02) * 1.12), np.arctan2(x, z + 0.02); fold = 0.008 * np.sin(5 * th + 22 * y); q.add(np.hypot((rho - 0.264) / 1.1, (y - 0.412 + 0.026 * np.cos(th)) / 1.0) - 0.048 - fold, red, rough=0.9); q.tint(sstep(0.13, 0.06, np.abs(np.sin(th * 5 + (y - 0.41) * 14))), '#fff0cf')
        P = [(0.200, 0.392, 0.215), (0.232, 0.300, 0.268), (0.240, 0.175, 0.272)]; u = along(x, y, z, P); cx, cz = np.interp(y, [0.175, 0.30, 0.392], [0.240, 0.232, 0.200]), np.interp(y, [0.175, 0.30, 0.392], [0.272, 0.268, 0.215]); hw = 0.050 + 0.018 * u; hem = 0.165 + 0.014 * np.abs(np.mod(x / 0.024, 1) - 0.5) * 2; d = np.maximum(np.maximum(np.abs((x - cx) * 0.93 + (z - cz) * 0.37) - hw, np.abs((z - cz) * 0.93 - (x - cx) * 0.37) - 0.015), np.maximum(hem - y, y - 0.412)) - 0.006
        q.add(d, red, 0.008, 0.004, rough=0.9); on = d < 0.006; q.tint(((np.abs(y - 0.210) < 0.014) | (np.abs(y - 0.252) < 0.007)) * on, '#fff0cf'); q.add(ellip(x, y, z, (0.196, 0.398, 0.222), (0.056, 0.048, 0.046)), red, 0.008, 0.004, rough=0.9); return q
    B.part('scarf', scarf, (-0.37, 0.13, -0.34), (0.37, 0.52, 0.36), 'body', 620, uv=0.9)
    return B


# ---- Dragón: plates of lava rock over a molten heart ----------------------------------------------------------------------
@creature('dragon', 'b')
def _():
    B = Body(ao=(0.36, 0.05, 0.12), light=0.20, edge=0.42)
    rock, deep, pale, glass, ember = '#93343a', '#3a1020', '#f0906a', '#2a1a34', '#ff8a14'

    def plates(q, d, seed, size=0.105, lava=0.55, k=0.0, gap=0.014): return basalt(q, d, rock, size, seed, k, lava, deep, pale, gap, 0.55)

    def spike(q, a, b, r, k=0.006):                                                                                    # obsidian, still hot at the root
        a, b = np.array(a, float), np.array(b, float); d, u = prism(q, a, b - a, np.linalg.norm(b - a), r, 0.5, 0.92, 5, 0.03); L = np.linalg.norm(b - a); q.add(d, glass, k, 0.003, rough=0.10); q.tint(sstep(L * 0.42, 0.0, u) * (d < 0.01) * 0.9, LAVA, glow=0.75); return q

    def trunk(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; ax = np.abs(x); d = ellip(x, y, z, (0, 0.285, -0.045), (0.215, 0.235, 0.212)); d = smin(d, cone(x, y, z, (0, 0.42, -0.02), (0, 0.60, 0.0), 0.150, 0.125), 0.07); d = smin(d, ellip(ax, y, z, (0.165, 0.150, 0.0), (0.098, 0.128, 0.132)), 0.04)
        w = sstep(0.150, 0.125, ax + 0.10 * np.maximum(0, y - 0.42)) * (z > 0.02); g = np.abs(np.mod(y + 0.02, 0.070) - 0.035); plates(q, d + 0.004 * w, 81, gap=0.014 * (1 - w))
        q.push(0.022 * w * sstep(0.004, 0.014, 0.035 - g)); q.tint(w, '#ffb23a', rough=0.45, glow=0.35); q.tint(w * sstep(0.016, 0.003, 0.035 - g), LAVA, glow=1.0); q.tint(w * sstep(0.2, 0.9, noise(x, y, z, 9, 4)) * 0.5, HOT, glow=0.5)                                                                            # a belly of slabs over the fire
        for yy, zz, u, v in ((0.61, -0.110, 0.75, -0.66), (0.490, -0.195, 0.45, -0.89), (0.360, -0.245, 0.15, -0.99), (0.235, -0.240, -0.05, -1.0)): spike(q, (0, yy, zz), (0, yy + u * 0.145, zz + v * 0.145), 0.046)
        return q
    B.bone('body', (0, 0.12, -0.02)).bone('head', (0, 0.55, -0.01), 'body')
    B.part('trunk', trunk, (-0.31, 0.0, -0.42), (0.31, 0.76, 0.23), soft('body', ('head', lambda x, y, z: sstep(0.50, 0.64, y))), 1300, uv=1.0)
    ec = (0.122, 0.750, 0.140); er = 0.092

    def skull(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; ax = np.abs(x)
        d = smin(ellip(x, y, z, (0, 0.700, 0.030), (0.212, 0.148, 0.176)), box(x, y, z, (0, 0.662, 0.215), (0.145, 0.074, 0.160), 0.055), 0.05); d = smin(d, ellip(ax, y, z, (0.070, 0.712, 0.330), (0.046, 0.040, 0.042)), 0.03); d = smin(d, path(ax, y, z, [(0.036, 0.792, 0.205, 0.024), (0.132, 0.862, 0.150, 0.040), (0.228, 0.872, 0.050, 0.016)], 0.02), 0.03)
        d = smax(d, 0.612 - y + 0.10 * np.maximum(0, ax - 0.09), 0.012); plates(q, d, 83, 0.100, 0.40); q.tint(sstep(0.634, 0.618, y), '#5a0a18')
        q.cut(ball(ax, y, z, ec, er + 0.004), '#2a0410', 0.010); q.cut(ellip(ax, y, z, (0.074, 0.722, 0.372), (0.019, 0.015, 0.026)), LAVA, 0.006, glow=1.0); spike(q, (0, 0.735, 0.268), (0, 0.860, 0.312), 0.036)
        for a, b in (((0.175, 0.665, 0.0), (0.350, 0.720, -0.130)), ((0.150, 0.625, 0.050), (0.290, 0.610, -0.040))):
            for sg in (1, -1): spike(q, (a[0] * sg, a[1], a[2]), (b[0] * sg, b[1], b[2]), 0.036)
        for yy, zz, v in ((0.835, 0.0, 0.0), (0.795, -0.095, -0.5)): spike(q, (0, yy, zz), (0, yy + 0.115, zz - 0.06 + v * 0.06), 0.042)
        return q
    B.part('skull', skull, (-0.37, 0.57, -0.24), (0.37, 0.98, 0.41), 'head', 1500, uv=1.15)
    T = [(math.sin(a * RAD) * 0.132, 0.618, 0.226 + math.cos(a * RAD) * 0.146, ln) for a, ln in ((-98, 0.040), (-70, 0.050), (-42, 0.076), (-14, 0.044), (14, 0.044), (42, 0.076), (70, 0.050), (98, 0.040))]

    def fangs(p):
        q = Clay(p)
        for a, b, c, ln in T: q.add(cone(q.x, q.y, q.z, (a, b + 0.012, c), (a * 1.05, b - ln, c + 0.008), 0.023, 0.003), '#fff2d8', 0, rough=0.2)
        return q
    B.part('fangs', fangs, (-0.19, 0.51, 0.16), (0.19, 0.66, 0.42), 'head', 150, h=0.005)

    def jaw(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; d = smin(box(x, y, z, (0, 0.590, 0.180), (0.130, 0.050, 0.175), 0.045), ellip(x, y, z, (0, 0.585, 0.04), (0.150, 0.065, 0.10)), 0.03); d = smax(d, y - 0.602, 0.010); plates(q, d, 85, 0.090, 0.35)
        q.cut(ellip(x, y, z, (0, 0.612, 0.165), (0.098, 0.034, 0.152)), LAVA, 0.006, glow=1.0); q.add(ellip(x, y, z, (0, 0.588, 0.190), (0.048, 0.018, 0.105)), HOT, 0.008, 0.006, rough=0.3, glow=0.9)
        for a in (-60, -28, 28, 60): c, s = math.cos(a * RAD), math.sin(a * RAD); q.add(cone(x, y, z, (s * 0.110, 0.595, 0.184 + c * 0.150), (s * 0.114, 0.648, 0.184 + c * 0.156), 0.020, 0.003), '#fff2d8', 0.003, 0.003, rough=0.2)
        return q
    B.bone('jaw', (0, 0.605, 0.0), 'head').part('jaw', jaw, (-0.20, 0.50, -0.08), (0.20, 0.67, 0.39), 'jaw', 520, uv=1.0)
    f, lo, hi = lid(ec, er, '#5a1626', 0.56, 25, th=0.024, rough=0.5); B.bone('eyeL', ec, 'head').bone('lidL', ec, 'head').part('lidL', f, lo, hi, 'lidL', 160, mirror=True)
    B.eye('eyeL', ec, er, seg=(14, 8), sclera='#ffe98a', iris='#ff9a10', size=0.64, ring='#c8300a', pupil='#1a0408', psize=0.62, slit=True, glow=0.65, shade=0.30)
    H = curve([(0.112, 0.800, -0.045), (0.220, 0.885, -0.080), (0.318, 0.925, -0.170), (0.335, 1.010, -0.285)], 10)

    def horn(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; s = along(x, y, z, H); e = np.mod(s * 5.5, 1); q.add(path(x, y, z, [(*t, w) for t, w in zip(H, np.interp(np.arange(11) / 10, [0, 0.5, 1], [0.066, 0.050, 0.005]))], 0.01) - 0.007 * (1 - e) * (s < 0.9), glass, rough=0.10)
        q.tint(sstep(0.30, 0.0, s) * 0.95, LAVA, glow=0.8); q.tint(sstep(0.86, 0.99, e) * (s < 0.72) * 0.9, LAVA, glow=0.6); q.tint(sstep(0.62, 1.0, s) * 0.7, '#8a6ab0'); return q
    B.part('hornL', horn, (0.03, 0.70, -0.34), (0.40, 1.06, 0.05), 'head', 240, mirror=True, uv=0.9)
    sh, wr, tips = (0.110, 0.470, -0.175), (0.315, 0.790, -0.245), [(0.590, 0.745, -0.27), (0.585, 0.520, -0.25), (0.425, 0.335, -0.22)]

    def wing(p):                                                                                                       # wings with fire in their veins
        q = Clay(p); x, y = q.x, q.y; zc = -0.175 - 0.075 * sstep(0.12, 0.34, x) + 0.05 * sstep(0.38, 0.60, x) + 0.018 * np.sin((y - 0.3) * 15) * sstep(0.75, 0.4, y); membrane(q, [sh, wr, *tips, (0.115, 0.290, -0.19)], (0, 0, 0.07, 0.07, 0.055, 0), sh, wr, tips, zc, '#8a1428', '#ff7a1c', rock, glass, 0.009, 0.046, 0.026)
        if q.shade: v = np.subtract(*cells(x, y, 0 * x, 0.105, 87)[::-1]); bone = np.minimum.reduce([cone(x, y, 0 * x, (*wr[:2], 0), (*t[:2], 0), 0.030, 0.014) for t in tips]); q.tint(sstep(0.075, 0.02, v) * 0.9 * (bone > 0.004) * (cone(x, y, 0 * x, (*sh[:2], 0), (*wr[:2], 0), 0.05, 0.035) > 0.004), '#ffb42a', glow=0.85)
        return q
    B.bone('wingL', sh, 'body').bone('tipL', wr, 'wingL').part('wingL', wing, (0.05, 0.25, -0.33), (0.65, 0.93, -0.08), soft('wingL', ('tipL', lambda x, y, z: sstep(0.27, 0.42, x))), 480, mirror=True, blur=0.4)

    def arm(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; q.add(path(x, y, z, [(0.165, 0.400, 0.055, 0.044), (0.262, 0.330, 0.105, 0.038), (0.248, 0.315, 0.195, 0.038)], 0.02), LAVA, rough=0.5, glow=0.8); plates(q, ball(x, y, z, (0.200, 0.372, 0.075), 0.062), 87, 0.09, 0, 0.004); plates(q, cone(x, y, z, (0.262, 0.326, 0.130), (0.248, 0.312, 0.222), 0.054, 0.060), 88, 0.09, 0, 0.004)
        for u in (-0.038, 0.0, 0.038): q.add(cone(x, y, z, (0.246 + u, 0.312, 0.265), (0.246 + u * 1.4, 0.284, 0.338), 0.023, 0.003), glass, 0.006, 0.004, rough=0.1)
        return q
    B.bone('armL', (0.155, 0.41, 0.05), 'body').part('armL', arm, (0.08, 0.23, -0.02), (0.36, 0.48, 0.36), 'armL', 240, mirror=True, uv=0.9)

    def foot(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; plates(q, smax(ellip(x, y, z, (0.185, 0.050, 0.085), (0.086, 0.076, 0.128)), 0.002 - y, 0.01), 89, 0.10, 0.2)
        for u in (-0.050, 0.0, 0.050): q.add(smax(cone(x, y, z, (0.185 + u, 0.040, 0.182), (0.185 + u * 1.25, 0.020, 0.272), 0.034, 0.004), -y, 0.004), glass, 0.008, 0.005, rough=0.1)
        return q
    B.bone('legL', (0.175, 0.13, 0.0), 'body').part('legL', foot, (0.07, -0.02, -0.07), (0.31, 0.15, 0.29), 'legL', 170, mirror=True, uv=0.9)
    P = curve([(0, 0.145, -0.205), (0.110, 0.085, -0.335), (0.285, 0.085, -0.375), (0.430, 0.165, -0.300), (0.470, 0.300, -0.235)], 12)

    def tail(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; s = along(x, y, z, P); plates(q, path(x, y, z, [(*t, w) for t, w in zip(P, np.linspace(0.094, 0.034, 13))], 0.02), 91, 0.085, 0.45)
        for i in (2, 4, 6, 8, 10): c = np.array(P[i]); w = 0.094 - 0.005 * i; spike(q, c + [0, w * 0.7, 0], c + [0, w + 0.075, -0.02], 0.030)
        c = np.array(P[-1]) + [0.004, 0.055, 0.010]                                                                    # it ends in a lump of burning rock
        plates(q, ball(x, y, z, c, 0.078), 93, 0.075, 1.0, 0.006, 0.016)
        for i in range(7): v = dirv(i * 51.4, (10, 55, -20)[i % 3]); spike(q, c + v * 0.060, c + v * 0.150, 0.030)
        spike(q, c + [0, 0.05, 0], c + [0.01, 0.185, 0], 0.036); return q
    B.bone('t1', P[2], 'body').bone('t2', P[5], 't1').bone('t3', P[9], 't2').part('tail', tail, (-0.12, 0.0, -0.50), (0.66, 0.60, -0.06), chain(['t1', 't2', 't3'], P), 760)
    return B


SPOTS = {'jefe': (0, 0), 'escorpion': (512, 0), 'yeti': (0, 512), 'dragon': (512, 512), **{n: (1024 + i % 3 * 341, i // 3 * 341) for i, n in enumerate(('globo', 'gota', 'murci', 'chispa', 'fantasma', 'ojo', 'diablo', 'calavera'))}}

if __name__ == '__main__':
    main(lambda: pack('enemies', 'enemy-kit.js', SPOTS, 2048, 1024, '// Generated by tools/enemy_kit.py: the enemies\' geometry (packed by squeeze(), unpacked by js/kit3d.js) and bones [name, parent, x, y, z].\n// Do not edit.\n'))
