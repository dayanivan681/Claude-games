"""Bomblast · bomber kit: the hero and the three rivals of Battle, explorers in bomb-shaped helmets.

One body plan (big helmet with a glass visor, scarf, pack, chunky gloves and boots) dressed four ways, each with a
silhouette of its own: the hero's lit fuse and pack of bombs, the punk's flaming mohawk and rockets, the ninja's
headband and star, the king's crown and cape. Sculpted with the workshop in clay.py; the visor's glass is left dark
here: js/bombers3d.js lays the glowing, changing faces over it.

  python3 bomber_kit.py preview out.png hero punk ninja king      (YAWS=0,38,180)
  python3 bomber_kit.py bake hero                                 (one process each, into $CAST_CACHE)
  python3 bomber_kit.py pack                                      → ../models/bombers-*.webp, bomber-kit.js
"""
from clay import *

C, HR = (0, 0.888, 0), (0.300, 0.288, 0.286)                    # the helmet: centre and radii
GL = (HR[0] - 0.014, HR[1] - 0.014, HR[2] - 0.004)              # the visor's glass
LEATHER, DARK, BRASS, STEEL = '#8f4a1c', '#4a240e', '#e8a63a', '#c3ccdc'

LOOKS = {   # visor: half width, half height, height of its centre, corner (degrees)
    'hero': dict(visor=(52, 25, -4, 15), helm='#ff7212', deep='#b93a05', rim=BRASS, rimM=0.85, helmR=0.24, helmM=0.0, pod='#fff0d2', light='#5ff6ff',
                 suit='#0fa394', deepsuit='#075c57', pants='#0a605c', knee='#0fa394', glove='#ffbe1c', cuff=LEATHER, boot='#ffb014', bootcuff='#fff0cf', sole='#43220d', scarf='#fff0cf', stripe='#e8402a'),
    'punk': dict(visor=(52, 21, -4, 9), helm='#7a35f5', deep='#35108a', rim=STEEL, rimM=0.95, helmR=0.26, helmM=0.35, pod='#ffd23f', light='#ffe14d',
                 suit='#df2034', deepsuit='#6d0a18', pants='#2a1f45', knee=STEEL, glove='#ffd035', cuff='#1c1426', boot='#3a2670', bootcuff='#1c1426', sole='#ffd23f', scarf='#ffd23f', stripe='#1c1426'),
    'ninja': dict(visor=(56, 15.5, -2, 12), helm='#2a3350', deep='#0c1020', rim='#17a857', rimM=0.0, helmR=0.42, helmM=0.0, pod='#17a857', light='#7af0ff',
                  suit='#129a50', deepsuit='#06401f', pants='#0b5a2f', knee='#f4ecd8', glove='#f4ecd8', cuff='#d42f3c', boot='#242c46', bootcuff='#f4ecd8', sole='#ff8a2a', scarf='#d42f3c', stripe='#7d0f1c'),
    'king': dict(visor=(50, 25, -4, 21), helm='#fff2d4', deep='#c99a52', rim='#ffb927', rimM=0.9, helmR=0.22, helmM=0.0, pod='#a452ff', light='#ffd23f',
                 suit='#ffb21c', deepsuit='#8a4a05', pants='#fff2d4', knee='#ffb21c', glove='#ffffff', cuff='#ffb21c', boot='#2563f0', bootcuff='#ffb21c', sole='#0f2a78', scarf='#fffaf0', stripe='#1a1420'),
}


def window(a, b, r, v, style=''):
    """Distance to the visor's opening, from yaw and pitch around the helmet's centre."""
    A, B, b0, R = v
    if style == 'punk': b = b + np.where(b > b0, 7 - 11 * np.abs(a) / A, 0)                    # its upper edge scowls
    u, w = np.abs(a) - A + R, np.abs(b - b0) - B + R
    f = np.hypot(np.maximum(u, 0), np.maximum(w, 0)) + np.minimum(np.maximum(u, w), 0) - R
    return np.where(np.abs(a) > 110, 0.3, f * RAD * r)


def ribbon(x, y, z, pts, half, th, up=(0, 1, 0), k=0.014):
    """A flat band along a polyline: half[0]..half[1] wide across `up`, th thick. Also where along it (0..1) and across."""
    best, at, side = np.full(np.shape(x), 9.0), np.zeros(np.shape(x)), np.zeros(np.shape(x)); n = len(pts) - 1
    for i in range(n):
        a, b = np.array(pts[i], float), np.array(pts[i + 1], float); L = np.linalg.norm(b - a); t = (b - a) / L; w = np.array(up, float) - t * np.dot(up, t); w /= np.linalg.norm(w); m = np.cross(t, w)
        q = [x - a[0], y - a[1], z - a[2]]; u, v, s = [q[0] * e[0] + q[1] * e[1] + q[2] * e[2] for e in (t, w, m)]; s0 = (i + np.clip(u / L, 0, 1)) / n
        e = np.stack([np.abs(u - L / 2) - L / 2, np.abs(v) - (half[0] + (half[1] - half[0]) * s0), np.abs(s) - th])
        d = np.sqrt((np.maximum(e, 0) ** 2).sum(0)) + np.minimum(e.max(0), 0); near = d < best; at = np.where(near, s0, at); side = np.where(near, v, side); best = smin(best, d, k)
    return best.astype(F), at.astype(F), side.astype(F)


def cylx(x, y, z, c, r, h, e=0.01):
    """A disc or drum lying along x, with rounded edges."""
    d = np.maximum(np.hypot(y - c[1], z - c[2]) - r + e, np.abs(x - c[0]) - h + e); u, v = np.hypot(y - c[1], z - c[2]) - r + e, np.abs(x - c[0]) - h + e
    return np.hypot(np.maximum(u, 0), np.maximum(v, 0)) + np.minimum(d, 0) - e


def cyly(x, y, z, c, r, h, e=0.01):
    return cylx(y, x, z, (c[1], c[0], c[2]), r, h, e)


def little_bomb(q, c, r, up=(0, 1, 0), lit=False, col='#23202e'):
    """A round bomb with its cap and a short fuse."""
    x, y, z = q.x, q.y, q.z; u = np.array(up, float); u /= np.linalg.norm(u); c = np.array(c, float)
    q.add(ball(x, y, z, c, r), col, 0.004, 0.003, rough=0.22)
    q.add(cone(x, y, z, c + u * r * 0.86, c + u * r * 1.12, r * 0.30, r * 0.28), BRASS, 0.004, 0.003, rough=0.3, metal=0.8)
    a, b = c + u * r * 1.2, c + u * r * 1.75 + np.array([r * 0.35, 0, 0]); q.add(cone(x, y, z, a, b, r * 0.11, r * 0.10), '#ead2a0', 0.003, 0.002, rough=0.8)
    if lit: q.add(ball(x, y, z, b, r * 0.17), '#ffb52a', 0.003, 0.002, glow=1.0)
    return q


def bomber(style):
    K = LOOKS[style]; V = K['visor']; hero, punk, ninja, king = [style == s for s in ('hero', 'punk', 'ninja', 'king')]
    B = Body(ao=(0.40, 0.30, 0.42), light=0.14, edge=0.26, cav=0.34)
    B.bone('body', (0, 0.32, 0)).bone('head', (0, 0.62, 0), 'body')

    # ---- head: the bomb-shaped helmet, the visor's frame and glass, ear pods
    def helmet(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; ax = np.abs(x); a, b, r = polar(x, y, z, C); f = window(a, b, r, V, style)
        d = ellip(x, y, z, C, HR); d = smin(d, ellip(x, y, z, (0, 0.815, 0.015), (0.288, 0.214, 0.268)), 0.07)
        if not ninja: d = d - 0.006 * sstep(0.020, 0.012, np.abs(ax - 0.0)) * (f > 0.03) * sstep(0.95, 1.05, y)                     # a ridge over the crown
        shell = d
        q.add(d, K['helm'], rough=K['helmR'], metal=K['helmM'])
        q.tint(sstep(0.86, 0.62, y) * 0.62, K['deep']); q.tint(sstep(0.35, 0.9, noise(x, y, z, 2.3, 7)) * 0.16, '#ffffff' if king else '#ffd9a0' if hero else K['deep'])
        if q.shade:                                                                              # wear: scuffs along the ridge and chips near the frame
            w = sstep(0.62, 0.80, noise(x, y, z, 14, 21)) * sstep(0.09, 0.02, np.abs(f - 0.045)); q.tint(w * 0.75, K['deep'], rough=0.6)
        glass = ellip(x, y, z, C, GL)
        q.cut(smax(f, -glass, 0.004), '#0a1028', 0.006, rough=0.07)
        q.add(np.hypot(np.maximum(np.abs(f - 0.004) - 0.010, 0), shell - 0.004) - 0.0150, K['rim'], 0.005, 0.003, rough=0.32, metal=K['rimM'])   # the frame
        for sa in np.linspace(-1, 1, 7):                                                         # rivets round it
            for up in (1, -1):
                aa, bb = sa * (V[0] + 1.0) * (0.97 if abs(sa) > 0.9 else 1), V[2] + up * (V[1] + 1.2) * (0.62 if abs(sa) > 0.9 else 1)
                if punk and up > 0: bb = bb - (7 - 11 * abs(aa) / V[0])
                v = dirv(aa, bb); R = 1 / math.sqrt((v[0] / HR[0]) ** 2 + (v[1] / HR[1]) ** 2 + (v[2] / HR[2]) ** 2)
                q.add(ball(x, y, z, np.array(C) + v * (R + 0.018), 0.0105), DARK if not (ninja or punk) else '#0e1220' if ninja else '#ffffff', 0.003, 0.002, rough=0.3, metal=0.4)
        # ear pods: a drum, a ring and a light
        q.add(cylx(ax, y, z, (0.286, 0.865, -0.012), 0.092, 0.040, 0.016), K['deep'], 0.012, 0.004, rough=0.4)
        q.add(cylx(ax, y, z, (0.318, 0.865, -0.012), 0.074, 0.024, 0.012), K['pod'], 0.004, 0.003, rough=0.28)
        q.add(np.hypot(np.hypot(y - 0.865, z + 0.012) - 0.046, ax - 0.340) - 0.010, BRASS if not punk else STEEL, 0.003, 0.002, rough=0.3, metal=0.85)
        q.add(ellip(ax, y, z, (0.338, 0.865, -0.012), (0.016, 0.036, 0.036)), K['light'], 0.003, 0.002, rough=0.1, glow=0.95)
        if hero:                                                                                 # the bomb's metal cap
            q.add(cyly(x, y, z, (0, 1.160, 0), 0.092, 0.022, 0.012), '#8a4212', 0.010, 0.004, rough=0.36, metal=0.55)
            q.add(cyly(x, y, z, (0, 1.190, 0), 0.066, 0.026, 0.012), BRASS, 0.004, 0.003, rough=0.3, metal=0.85)
        if punk:                                                                                 # studs either side of the crest
            for i in range(5): v = dirv(26, 38 + i * 24); q.add(cone(ax, y, z, np.array(C) + v * 0.285, np.array(C) + v * 0.350, 0.024, 0.004), STEEL, 0.004, 0.003, rough=0.22, metal=0.95)
        if ninja:                                                                                # the headband and its plate
            band = np.maximum(np.abs(b - 26 + 0.10 * (90 - np.abs(np.abs(a) - 90)) * 0) - 7.5, 0) * RAD * r
            q.add(np.hypot(band, shell - 0.003) - 0.0125, '#d42f3c', 0.004, 0.003, rough=0.75); q.push(0.0016 * np.sin(b * 1.9) * (np.abs(b - 26) < 7) * (np.abs(shell) < 0.03))
            pl = np.maximum(np.abs(a) - 21, np.abs(b - 26) - 7.8) * RAD * r; q.add(smax(pl, np.abs(shell - 0.014) - 0.009, 0.006), STEEL, 0.003, 0.002, rough=0.24, metal=0.95)
            if q.shade: g = poly2(a * RAD * r, (b - 26) * RAD * r, [(0, 0.026), (0.008, 0.008), (0.026, 0), (0.008, -0.008), (0, -0.026), (-0.008, -0.008), (-0.026, 0), (-0.008, 0.008)]); q.tint(sstep(0.002, -0.002, g) * (shell > 0.012) * (z > 0), '#182038', rough=0.5, metal=0.2)
            for sg in (-1, 1):
                v = dirv(sg * 17.5, 26); q.add(ball(x, y, z, np.array(C) + v * (0.315), 0.008), '#182038', 0.002, 0.002, rough=0.3)
            q.add(ellip(x, y, z, (0, 1.005, -0.292), (0.042, 0.030, 0.030)), '#d42f3c', 0.008, 0.004, rough=0.75)
        return q
    B.part('helmet', helmet, (-0.37, 0.56, -0.35), (0.37, 1.24, 0.35), 'head', 1500, uv=1.12)

    if hero:                                                                                     # the fuse: rope, lit at its tip
        P = curve([(0, 1.195, 0), (0.0, 1.265, -0.005), (0.035, 1.335, -0.02), (0.105, 1.365, -0.03)], 12)

        def fuse(p):
            q = Clay(p); s = along(q.x, q.y, q.z, P); d = path(q.x, q.y, q.z, [(*t, 0.0245) for t in P], 0.01)
            tw = np.sin(s * 34 + 2 * np.arctan2(q.z + 0.02, q.x - 0.05 * s)); q.add(d - 0.0045 * tw, '#f2dcae', rough=0.85); q.tint(sstep(0.1, -0.7, tw) * 0.75, '#b07c3e')
            q.tint(sstep(0.74, 0.88, s), '#2a1408'); q.tint(sstep(0.92, 0.985, s), '#ff7a1a', glow=1.0); return q
        B.bone('fuse', (0, 1.19, 0), 'head').part('fuse', fuse, (-0.06, 1.16, -0.08), (0.16, 1.42, 0.05), 'fuse', 130, h=0.005, uv=0.8)
    if punk:                                                                                     # a mohawk of flames
        S = [(68, 0.155, 0.062, 34), (88, 0.235, 0.072, 26), (110, 0.285, 0.076, 18), (133, 0.280, 0.072, 11), (156, 0.235, 0.064, 4), (178, 0.170, 0.052, -2)]

        def crest(p):
            q = Clay(p); x, y, z = q.x, q.y, q.z; ax = np.abs(x)
            for i, (b, ln, r, lean) in enumerate(S):
                v = dirv(0, b); w = dirv(0, b + 22 + lean * 0.6); R = 1 / math.sqrt((v[1] / HR[1]) ** 2 + (v[2] / HR[2]) ** 2); a0 = np.array(C) + v * (R - 0.03)
                T = [a0, a0 + v * (0.03 + ln * 0.42), a0 + v * (0.03 + ln * 0.62) + w * ln * 0.34, a0 + v * (0.03 + ln * 0.70) + w * ln * 0.72]
                rr = [r, r * 0.92, r * 0.52, 0.006]; d = path(x * 1.12, y, z, [(*t, k) for t, k in zip(T, rr)], 0.03); h = np.hypot(y - C[1], z) - 0.29
                g = 0.008 * np.abs(np.sin((np.arctan2(y - C[1], z) * 14 + h * 9))) if True else 0
                q.add(d - g * 0.6 + 0.004, '#ffc21a', 0.012, 0.01, rough=0.38)
            if q.shade:
                h = np.hypot(y - C[1], z); q.tint(sstep(0.36, 0.28, h) * 0.9, '#ff8a00'); q.tint(sstep(0.42, 0.56, h + 0.02 * noise(x, y, z, 9, 3)), '#ff2f5e', glow=0.30); q.tint(sstep(0.38, 0.44, h) * sstep(0.52, 0.44, h) * 0.6, '#ffe95a')
            return q
        B.bone('crest', (0, 1.13, -0.02), 'head').part('crest', crest, (-0.12, 0.82, -0.62), (0.12, 1.56, 0.42), 'crest', 620)
    if king:                                                                                     # the crown, a little tilted
        tl = 7 * RAD; cc = (0.010, 1.128, 0.0)

        def crown(p):
            q = Clay(p); u, y, z = q.x - cc[0], q.y - cc[1], q.z - cc[2]; x, y = u * math.cos(tl) + y * math.sin(tl), -u * math.sin(tl) + y * math.cos(tl)
            rho, th = np.hypot(x, z), np.arctan2(x, z); fl = 0.176 + 0.16 * np.maximum(y, 0); tri = np.abs(np.mod(th / (2 * math.pi) * 6 + 0.5, 1) - 0.5) * 2
            top = 0.150 - 0.105 * tri; d = smax(np.abs(rho - fl) - 0.014, np.maximum(-y - 0.030, (y - top) * 0.72), 0.008); q.add(d, '#ffb41c', rough=0.24, metal=0.9)
            for yy, rr in ((-0.022, 0.016), (0.034, 0.012)): q.add(np.hypot(rho - 0.180 - 0.16 * max(yy, 0), y - yy) - rr, '#ffc83a', 0.006, 0.004, rough=0.22, metal=0.9)
            q.add(ellip(x, y, z, (0, -0.02, 0), (0.165, 0.105, 0.165)), '#b3123e', 0.004, 0.003, rough=0.75); q.tint(sstep(0.5, 1, np.abs(np.cos(th * 3))) * (rho < 0.155) * (y < 0.10) * 0.35, '#5e0620')
            for i in range(6):
                t = i * math.pi / 3; c = (math.sin(t) * 0.201, 0.160, math.cos(t) * 0.201); q.add(ball(x, y, z, c, 0.0235), '#fff6e4', 0.004, 0.003, rough=0.12)
                c = (math.sin(t) * 0.197, 0.006, math.cos(t) * 0.197); q.add(ellip(x, y, z, c, (0.024, 0.021, 0.024)), ('#ff2352', '#19c9ff', '#35e07a')[i % 3], 0.003, 0.002, rough=0.06, glow=0.18)
            return q
        B.bone('crest', (0, 1.10, 0), 'head').part('crown', crown, (-0.27, 1.05, -0.26), (0.29, 1.35, 0.26), 'crest', 820)

    # ---- body: jacket, belt and straps, dressed by each one
    def torso(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; ax = np.abs(x); rho = np.hypot(x, z)
        d = ellip(x, y, z, (0, 0.360, 0), (0.158, 0.122, 0.130)); d = smin(d, ellip(x, y, z, (0, 0.485, -0.004), (0.142, 0.118, 0.114)), 0.06); d = smin(d, cone(ax, y, z, (0, 0.535, 0), (0.108, 0.550, 0), 0.056, 0.052), 0.04)
        d = smin(d, ellip(ax, y, z, (0.070, 0.292, 0), (0.088, 0.075, 0.098)), 0.03)
        d = d + 0.004 * np.sin(y * 70 + 5 * noise(x, y, z, 4, 3)) * sstep(0.10, 0.14, rho) * sstep(0.46, 0.38, y)                    # folds of cloth
        body = d; q.add(d, K['suit'], rough=0.62)
        q.tint(sstep(0.325, 0.300, y), K['pants']); q.tint(sstep(0.60, 0.30, y) * 0.40 * (y > 0.31), K['deepsuit'])
        fr = z > 0
        if hero:                                                                                 # jacket: placket, pockets, collar; the pack's straps
            q.push(0.008 * sstep(0.026, 0.018, ax) * fr * (y > 0.345)); q.tint(sstep(0.026, 0.020, ax) * fr * (y > 0.345), '#fff0cf')
            for yy in (0.40, 0.455, 0.51): q.add(ball(x, y, z, (0, yy, 0.134 - 0.9 * (yy - 0.42) ** 2 - 0.012 * (yy > 0.48)), 0.0125), BRASS, 0.003, 0.002, rough=0.3, metal=0.85)
            pk = box(ax, y, z, (0.090, 0.400, 0.100), (0.036, 0.030, 0.034), 0.010); q.add(pk, K['suit'], 0.006, 0.004, rough=0.62); q.tint(sstep(0.004, 0, np.abs(y - 0.416) - 0.004) * (pk < 0.006) * fr, K['deepsuit'])
        if punk:                                                                                 # open vest over a black shirt with a bolt; spiked shoulders
            op = 0.040 + 0.16 * np.maximum(0, y - 0.36); q.tint(sstep(0.006, -0.006, ax - op) * fr * (y > 0.33), '#1a1424'); q.push(0.013 * sstep(0.016, 0.006, np.abs(ax - op - 0.014)) * fr * (y > 0.335)); q.tint(sstep(0.012, 0.006, np.abs(ax - op - 0.014)) * fr * (y > 0.335), '#1c0a14', rough=0.35)
            q.tint(sstep(0.003, -0.003, poly2(x, y - 0.43, [(0.020, 0.062), (-0.034, -0.008), (-0.006, -0.004), (-0.022, -0.064), (0.034, 0.012), (0.006, 0.010)])) * fr, '#ffd23f')
            if q.shade: q.c[:, 4] = np.where((y > 0.33) & (ax > op) | ~fr, 0.34, q.c[:, 4])
        if ninja:                                                                                # crossed lapels and a sash
            for sg in (1, -1): l = np.abs((x * sg) * 0.80 - (y - 0.41) * 0.62 + 0.012) - 0.024; q.push(0.008 * sstep(0.006, -0.004, l) * fr * (y > 0.34) * ((sg > 0) | (x * -1 < 0.02))); q.tint(sstep(0.004, -0.004, l) * fr * (y > 0.34), '#0a3a1e' if sg > 0 else '#08301a')
            q.tint(sstep(0.0, 0.02, (y - 0.43) * 0.62 - ax * 0.80) * fr, '#f4ecd8')
        if king:                                                                                 # a golden breastplate with a jewel
            pl = sstep(0.012, 0.0, np.maximum(0.352 - y + 0.25 * ax, y - 0.60)); q.push(0.012 * pl); q.tint(pl, '#ffb21c', rough=0.26, metal=0.85); e = np.abs(np.hypot(x, (y - 0.455) * 1.1) - 0.088); q.push(0.007 * sstep(0.012, 0.004, e) * fr * pl); q.tint(sstep(0.010, 0.004, e) * fr * pl, '#fff2c0')
            q.tint((np.sin(np.arctan2(x, z) * 10) > 0.1) * sstep(0.325, 0.31, y), '#a452ff')
            q.add(ellip(x, y, z, (0, 0.455, 0.128), (0.040, 0.044, 0.024)), '#a030ff', 0.003, 0.002, rough=0.05, glow=0.25); q.add(np.hypot(np.hypot(x / 1.0, (y - 0.455) / 1.1) - 0.042, z - 0.128) - 0.010, '#ffd35a', 0.003, 0.002, rough=0.22, metal=0.9)
        if hero or punk:                                                                         # shoulder straps
            u = ax - 0.088 - 0.10 * (y - 0.45); s = sstep(0.022, 0.016, np.abs(u)) * (y > 0.335); q.push(0.0095 * s); q.tint(s, LEATHER if hero else '#1c1426', rough=0.5)
            q.tint(sstep(0.004, 0.001, np.abs(np.abs(u) - 0.013)) * s * (np.sin(y * 260) > 0), '#ffdf9a' if hero else STEEL)
            q.add(box(ax, y, z, (0.093, 0.500, 0.102), (0.026, 0.017, 0.016), 0.005), BRASS if hero else STEEL, 0.003, 0.002, rough=0.28, metal=0.9)
        # belt
        bc = '#d42f3c' if ninja else '#7a2be0' if king else DARK if hero else '#17111f'; w = 0.026 if not ninja else 0.032
        bl = sstep(0.006, -0.002, np.abs(y - 0.332) - w); q.push(0.013 * bl); q.tint(bl, bc, rough=0.45 if not ninja else 0.75)
        if ninja:
            q.add(ellip(x, y, z, (0.075, 0.334, 0.118), (0.036, 0.030, 0.026)), bc, 0.006, 0.004, rough=0.75)
            for dx, ln in ((0.02, 0.105), (-0.018, 0.085)): q.add(ribbon(x, y, z, [(0.075, 0.325, 0.128), (0.078 + dx * 1.6, 0.325 - ln, 0.150)], (0.017, 0.026), 0.007, up=(1, 0, 0))[0], bc, 0.005, 0.004, rough=0.75)
        else:
            q.add(box(x, y, z, (0, 0.332, 0.137), (0.040, 0.032, 0.014), 0.009), BRASS if not punk else STEEL, 0.004, 0.003, rough=0.26, metal=0.9); q.add(box(x, y, z, (0, 0.332, 0.150), (0.021, 0.015, 0.008), 0.004), bc, 0.002, 0.002, rough=0.4)
        if punk:
            for i in range(9):
                t = (i - 4) * 0.36; q.add(cone(x, y, z, (math.sin(t) * 0.155, 0.332, math.cos(t) * 0.128), (math.sin(t) * 0.186, 0.332, math.cos(t) * 0.158), 0.013, 0.003) if i != 4 else np.full(np.shape(x), 9.0, F), STEEL, 0.003, 0.002, rough=0.25, metal=0.95)
        return q
    B.part('torso', torso, (-0.21, 0.19, -0.18), (0.21, 0.63, 0.20), soft('body', ('head', lambda x, y, z: sstep(0.60, 0.66, y))), 900)

    # ---- legs: trousers, a knee patch and a big boot with a thick sole
    def leg(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z
        q.add(cone(x, y, z, (0.076, 0.300, 0), (0.092, 0.165, 0.004), 0.070, 0.056), K['pants'], rough=0.65)
        if king: q.tint(np.sin(np.arctan2(x - 0.085, z) * 7) > 0.1, '#a452ff')
        if ninja: q.tint(sstep(0.235, 0.225, y) * 1.0, '#f4ecd8'); q.push(0.004 * np.abs(np.sin(y * 95 + x * 16)) * (y < 0.23))
        else: q.add(ellip(x, y, z, (0.084, 0.232, 0.052), (0.040, 0.036, 0.026)), K['knee'], 0.006, 0.004, rough=0.5 if not punk else 0.25, metal=0.9 if punk else 0.75 if king else 0)
        d = cone(x, y, z, (0.093, 0.150, 0.0), (0.095, 0.075, 0.004), 0.066, 0.074); d = smin(d, ellip(x, y, z, (0.097, 0.066, 0.052), (0.086, 0.066, 0.130)), 0.035); d = smax(d, 0.012 - y, 0.01)
        q.add(d, K['boot'], 0.004, 0.003, rough=0.36)
        if q.shade: q.tint(sstep(0.10, 0.17, z) * sstep(0.09, 0.05, y) * 0.35, '#ffffff' if hero or king else K['deepsuit']); q.tint(sstep(0.10, 0.03, y) * 0.35, K['sole'])
        so = smax(smin(ellip(x, y, z, (0.097, 0.018, 0.055), (0.094, 0.060, 0.138)), ellip(x, y, z, (0.095, 0.018, -0.02), (0.082, 0.05, 0.085)), 0.03), np.abs(y - 0.0195) - 0.0195, 0.008)
        q.add(so, K['sole'], 0.004, 0.003, rough=0.7); q.cut(smax(np.abs(np.mod(z + 0.5, 0.040) - 0.020) - 0.005, np.maximum(y - 0.016, 0.066 - np.abs(x - 0.096)), 0.003), DARK, 0.004)
        cu = np.hypot(np.maximum(np.abs(y - 0.172) - 0.012, 0), np.hypot(x - 0.092, z) - 0.066) - 0.0195; q.add(cu, K['bootcuff'], 0.004, 0.003, rough=0.75 if hero or ninja else 0.4, metal=0.85 if king else 0)
        if hero: st = np.abs(y - 0.112 + 0.10 * z) - 0.014; s = sstep(0.004, -0.003, st) * (y > 0.05); q.push(0.008 * s); q.tint(s, LEATHER, rough=0.5); q.add(box(x, y, z, (0.128, 0.108, 0.062), (0.020, 0.020, 0.016), 0.005), BRASS, 0.003, 0.002, rough=0.28, metal=0.9)
        if punk:
            for i in range(3): q.add(cone(x, y, z, (0.066, 0.095 + i * 0.028, 0.108 - i * 0.022), (0.124, 0.095 + i * 0.028, 0.108 - i * 0.022), 0.0085, 0.0085), '#ffd23f', 0.003, 0.002, rough=0.6)
            for i in range(3): q.add(cone(x, y, z, (0.168, 0.095, -0.02 + i * 0.04), (0.197, 0.100, -0.02 + i * 0.04), 0.014, 0.003), STEEL, 0.003, 0.002, rough=0.25, metal=0.95)
        if ninja: q.cut(smax(np.abs(x - 0.097) - 0.007, np.maximum(0.10 - z, y - 0.13), 0.004), '#0c1020', 0.006)
        return q
    B.bone('legL', (0.080, 0.300, 0), 'body').bone('footL', (0.094, 0.115, 0), 'legL')
    B.part('legL', leg, (-0.01, -0.01, -0.12), (0.21, 0.39, 0.20), soft('legL', ('footL', lambda x, y, z: sstep(0.150, 0.100, y))), 430, mirror=True)

    # ---- arms: sleeve, cuff and a chunky mitten
    A = [(0.138, 0.548, 0), (0.222, 0.462, 0.010), (0.258, 0.385, 0.048)]; G = np.array([0.272, 0.312, 0.074])

    def arm(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; s = along(x, y, z, A); bare = punk
        d = path(x, y, z, [(*A[0], 0.060), (*A[1], 0.049), (*A[2], 0.043)], 0.03); q.add(d + 0.0035 * np.sin(s * 34) * (s > 0.25), K['suit'], rough=0.62); q.tint(sstep(0.2, 0.9, s) * 0.35, K['deepsuit'])
        if punk:                                                                                 # bare metal shoulder pads with spikes
            q.tint(sstep(0.30, 0.36, s), '#2a1f45', rough=0.7); q.add(ellip(x, y, z, (0.150, 0.560, 0), (0.078, 0.062, 0.076)), '#3b3f55', 0.004, 0.003, rough=0.28, metal=0.9)
            for t, u, ln in ((0.35, 0.0, 0.115), (0.95, 0.55, 0.085), (0.95, -0.55, 0.085)): v = np.array([math.sin(t) * math.cos(u), math.cos(t), math.sin(t) * math.sin(u)]); b0 = np.array([0.150, 0.560, 0]) + v * 0.052; q.add(cone(x, y, z, b0, b0 + v * ln, 0.026, 0.004), STEEL, 0.004, 0.003, rough=0.22, metal=0.95)
        if ninja: q.tint(sstep(0.52, 0.56, s), '#f4ecd8'); q.push(0.004 * np.abs(np.sin(s * 40)) * (s > 0.55))
        if king: q.add(ellip(x, y, z, (0.152, 0.556, 0), (0.074, 0.060, 0.074)), '#ffb21c', 0.004, 0.003, rough=0.25, metal=0.88); q.add(np.hypot(np.hypot(x - 0.170, z) - 0.062, y - 0.520 + 0.3 * (x - 0.17)) - 0.012, '#fff2c0', 0.004, 0.003, rough=0.25, metal=0.7); q.tint(sstep(0.35, 0.40, s) * (d < 0.004), '#fff2d4')
        v = np.array(A[2]) - np.array(A[1]); v /= np.linalg.norm(v); c0, c1 = np.array(A[2]) - v * 0.022, np.array(A[2]) + v * 0.022; q.add(cone(x, y, z, c0, c1, 0.050, 0.058), K['cuff'], 0.004, 0.003, rough=0.5, metal=0.85 if king else 0)
        if hero: q.tint(sstep(0.004, 0.001, np.abs((x - c1[0]) * v[0] + (y - c1[1]) * v[1] + (z - c1[2]) * v[2] + 0.012)) * (np.sin(np.arctan2(z - 0.05, x - 0.258) * 14) > 0), '#ffdf9a')
        h = ellip(x, y, z, G, (0.072, 0.070, 0.078)); h = smin(h, cone(x, y, z, G + np.array([-0.030, 0.006, 0.046]), G + np.array([-0.058, 0.006, 0.086]), 0.034, 0.027), 0.02)
        for u in (-0.012, 0.018): h = h + 0.007 * np.exp(-((x - G[0] - u) / 0.006) ** 2) * sstep(0.02, 0.05, z - G[2]) * sstep(0.03, -0.02, y - G[1])              # fingers
        q.add(h, K['glove'], 0.005, 0.003, rough=0.42 if not ninja else 0.75); q.tint(sstep(0.0, -0.075, y - G[1]) * 0.45, K['cuff'] if hero or king else K['deepsuit'])
        if punk:
            for u in (-0.024, 0.006, 0.036): q.add(ball(x, y, z, G + np.array([u, 0.045 - abs(u) * 0.3, 0.052]), 0.012), STEEL, 0.003, 0.002, rough=0.25, metal=0.95)
        return q
    B.bone('armL', A[0], 'body').bone('foreL', A[1], 'armL')
    B.part('armL', arm, (0.03, 0.21, -0.12), (0.38, 0.74, 0.20), soft('armL', ('foreL', lambda x, y, z: sstep(0.35, 0.62, along(x, y, z, A)))), 560 if not punk else 700, mirror=True)

    # ---- scarf (ermine for the king): two loops, an end over the chest and a tail that flies behind
    def scarf(p):
        q = Clay(p); x, y, z = q.x, q.y, q.z; rho, th = np.hypot(x, z * 1.06), np.arctan2(x, z)
        if king:
            n = 0.010 * np.maximum(0, noise(x, y, z, 11, 4)) + 0.004 * noise(x, y, z, 26, 6); q.add(np.hypot((rho - 0.150) / 1.25, (y - 0.578 + 0.10 * (rho - 0.15)) / 0.9) - 0.052 - n, '#fffaf0', rough=0.9)
            if q.shade:
                for i in range(11): t = i * 0.571 + 0.28; r0 = 0.176 + 0.020 * (i % 2); q.tint(sstep(0.004, -0.004, np.hypot((x - math.sin(t) * r0) * 1.5, (z - math.cos(t) * r0)) - 0.0145) * (y > 0.56), '#17111f')
            return q
        fold = 0.0065 * np.sin(5 * th + 26 * (y - 0.6) + 2.5 * np.sin(2 * th)); q.add(np.hypot((rho - 0.128) / 1.1, (y - 0.600 - 0.012 * np.sin(th + 0.6)) / 0.92) - 0.047 - fold, K['scarf'], rough=0.85); q.add(np.hypot((rho - 0.142) / 1.1, (y - 0.560 + 0.016 * np.cos(th - 0.5)) / 0.92) - 0.040 - fold, K['scarf'], 0.010, 0.004, rough=0.85)
        if q.shade: q.tint(sstep(0.35, -0.35, fold / 0.0065) * 0.30, K['stripe'] if not hero else '#d9a86a'); q.tint(sstep(0.10, 0.04, np.abs(np.sin(th * 4 + (y - 0.58) * 24))) * (0.9 if hero else 0.55), K['stripe'])
        if hero or ninja:
            q.add(ellip(x, y, z, (0.070, 0.560, 0.142), (0.042, 0.036, 0.034)), K['scarf'], 0.008, 0.004, rough=0.85)
            d, s, v = ribbon(x, y, z, [(0.074, 0.555, 0.150), (0.092, 0.480, 0.166), (0.106, 0.395, 0.168)], (0.030, 0.046), 0.0105, up=(1, 0, 0)); q.add(d - 0.002 * np.sin(v * 300) * (s > 0.9), K['scarf'], 0.006, 0.004, rough=0.85)
            q.tint(((np.abs(s - 0.80) < 0.055) | (np.abs(s - 0.60) < 0.035)) * (d < 0.004), K['stripe'])
        return q
    B.part('scarf', scarf, (-0.24, 0.36, -0.24), (0.24, 0.68, 0.24), soft('body', ('head', lambda x, y, z: 0.35 * sstep(0.56, 0.62, y))), 420, h=0.0055)
    if hero:
        T = curve([(-0.115, 0.598, -0.085), (-0.225, 0.590, -0.170), (-0.330, 0.545, -0.225), (-0.430, 0.515, -0.315)], 8)

        def tail(p):
            q = Clay(p); d, s, v = ribbon(q.x, q.y, q.z, T, (0.034, 0.056), 0.0105); q.add(d - 0.002 * np.sin(v * 300) * (s > 0.94), K['scarf'], rough=0.85)
            q.tint(((np.abs(s - 0.90) < 0.035) | (np.abs(s - 0.78) < 0.022) | (np.abs(s - 0.40) < 0.03)).astype(F), K['stripe']); return q
        B.bone('s1', T[0], 'body').bone('s2', T[4], 's1').part('tail', tail, (-0.50, 0.43, -0.40), (-0.07, 0.68, -0.03), chain(['s1', 's2'], T), 170, h=0.005, uv=0.8)
    if ninja:                                                                                    # the headband's long ends
        T = curve([(0.010, 1.005, -0.300), (0.055, 0.990, -0.400), (0.085, 0.930, -0.500), (0.130, 0.890, -0.600)], 8)

        def tail(p):
            q = Clay(p); x, y, z = q.x, q.y, q.z
            for sg, dy in ((1, 0), (-1, -0.05)): d, s, v = ribbon(x * sg, y - dy * along(x * sg, y, z, T), z, T, (0.024, 0.044), 0.0095); q.add(d, '#d42f3c', 0.004, 0.004, rough=0.8); q.tint((np.abs(s - 0.90) < 0.04) * (d < 0.003), '#fff0cf')
            return q
        B.bone('s1', T[0], 'head').bone('s2', T[4], 's1').part('tails', tail, (-0.19, 0.78, -0.65), (0.19, 1.07, -0.26), chain(['s1', 's2'], T), 260, h=0.0055, uv=0.8)

    # ---- on the back
    B.bone('pack', (0, 0.56, -0.12), 'body')
    if hero:                                                                                     # a leather pack full of bombs, a bedroll under it
        def pack_(p):
            q = Clay(p); x, y, z = q.x, q.y, q.z; ax = np.abs(x)
            d = box(x, y, z, (0, 0.475, -0.215), (0.150 - 0.02 * sstep(0.45, 0.62, y), 0.130, 0.088), 0.055); d = d - 0.006 * noise(x, y, z, 5, 3)
            q.add(d, LEATHER, rough=0.55); q.tint(sstep(0.5, 0.33, y) * 0.5, DARK); q.cut(ellip(x, y, z, (0, 0.625, -0.215), (0.118, 0.040, 0.058)), '#2a1206', 0.010)
            q.add(np.hypot(box(x, y, z, (0, 0.600, -0.215), (0.142, 0.5, 0.082), 0.055) * 1.0, y - 0.600) - 0.013, '#c0702c', 0.006, 0.004, rough=0.5)
            pk = box(x, y, z, (0, 0.425, -0.305), (0.082, 0.056, 0.030), 0.020); q.add(pk, '#a85a24', 0.006, 0.004, rough=0.55); fl = box(x, y, z, (0, 0.462, -0.312), (0.088, 0.026, 0.032), 0.014); q.add(fl, '#7a3c14', 0.005, 0.003, rough=0.5); q.add(box(x, y, z, (0, 0.445, -0.345), (0.018, 0.020, 0.008), 0.004), BRASS, 0.003, 0.002, rough=0.28, metal=0.9)
            for sg in (1,): st = sstep(0.018, 0.012, np.abs(ax - 0.112)) * (y > 0.35) * (z < -0.2) * (np.abs(d) < 0.02); q.push(0.008 * st); q.tint(st, DARK)
            little_bomb(q, (-0.066, 0.655, -0.205), 0.070, (-0.25, 1, 0.0)); little_bomb(q, (0.070, 0.648, -0.215), 0.064, (0.3, 1, -0.1)); little_bomb(q, (0.004, 0.668, -0.262), 0.060, (0.0, 1, -0.3))
            r = np.hypot(y - 0.312, z + 0.215); e = np.abs(x) - 0.205; q.add(np.hypot(np.maximum(r - 0.052, 0), np.maximum(e, 0)) + np.minimum(np.maximum(r - 0.052, e), 0) - 0.012 - 0.003 * np.sin(np.arctan2(y - 0.312, z + 0.215) * 3 + r * 160) * (e > -0.01), '#e8402a', 0.006, 0.004, rough=0.85)
            roll = (np.abs(r - 0.055) < 0.02); q.tint((np.abs(ax - 0.165) < 0.014) * roll, '#fff0cf'); q.tint((np.sin(np.arctan2(y - 0.312, z + 0.215) + r * 210) > 0.2) * (ax > 0.205) * (r < 0.07), '#fff0cf'); q.tint((np.abs(ax - 0.095) < 0.012) * (r < 0.09) * (y < 0.36), DARK)
            return q
        B.part('pack', pack_, (-0.24, 0.23, -0.38), (0.24, 0.83, -0.09), 'pack', 1000, uv=0.9)
    if punk:                                                                                     # a keg of powder and two rockets
        def pack_(p):
            q = Clay(p); x, y, z = q.x, q.y, q.z; ax = np.abs(x); c = (0, 0.455, -0.225); r = np.hypot(x, z - c[2]); h = y - c[1]
            d = smax(r - 0.118 + 0.55 * h * h, np.abs(h) - 0.135, 0.014); th = np.arctan2(x, z - c[2]); d = d + 0.006 * np.exp(-(np.mod(th / 0.45 + 0.5, 1) - 0.5) ** 2 / 0.006); q.add(d, '#a8622a', rough=0.7); q.tint(sstep(0.1, 0.6, noise(x * 3, y * 0.6, z * 3, 5, 9)) * 0.45, '#6d3a14')
            for yy in (-0.088, 0.088): w = sstep(0.018, 0.013, np.abs(h - yy)) * (r > 0.08); q.push(0.009 * w); q.tint(w, '#4a4f63', rough=0.35, metal=0.85)
            if q.shade: q.tint(sstep(0.003, -0.003, poly2(x, h, [(0.022, 0.062), (-0.036, -0.008), (-0.006, -0.004), (-0.024, -0.064), (0.036, 0.012), (0.006, 0.010)])) * (z < c[2]), '#ffd23f')
            a, b = np.array([0.150, 0.420, -0.225]), np.array([0.268, 0.905, -0.255]); v = (b - a) / np.linalg.norm(b - a); s = (ax - a[0]) * v[0] + (y - a[1]) * v[1] + (z - a[2]) * v[2]; L = np.linalg.norm(b - a)
            q.add(cone(ax, y, z, a, b, 0.046, 0.046), '#fff3da', 0.004, 0.003, rough=0.45); q.tint(((np.mod(s, 0.13) < 0.055) & (s > 0) & (s < L)) * (ax > 0.13), '#e8203a'); q.add(cone(ax, y, z, b, b + v * 0.125, 0.064, 0.006), '#ffd23f', 0.003, 0.003, rough=0.35); q.tint(sstep(L + 0.05, L + 0.11, s) * (ax > 0.2), '#ff2f5e', glow=0.35)
            return q
        B.part('pack', pack_, (-0.40, 0.29, -0.37), (0.40, 1.12, -0.08), 'pack', 900, uv=0.9)
    if ninja:                                                                                    # a star of steel, as big as its owner
        def star(p):
            q = Clay(p); u, v, z = q.x, q.y - 0.700, q.z + 0.262 + 0.36 * (q.y - 0.700); a, b = (u + v) * 0.7071, (u - v) * 0.7071; R, r = 0.455, 0.120
            pts = [(math.sin(i * math.pi / 4 + 0.0) * (R if i % 2 == 0 else r), math.cos(i * math.pi / 4) * (R if i % 2 == 0 else r)) for i in range(8)]
            d2 = poly2(a, b, pts); rr = np.hypot(u, v); hgt = 0.034 * sstep(0.0, -0.075, d2) + 0.006; d = smax(np.abs(z) - hgt, d2 - 0.004, 0.006); q.add(d, '#8fa0ba', rough=0.26, metal=0.9)
            q.tint(sstep(-0.013, -0.005, d2), '#7af0ff', glow=0.45, metal=0.2); q.tint(sstep(0.115, 0.105, rr) * sstep(0.06, 0.07, rr), '#242c46', metal=0.5); q.cut(smax(rr - 0.046, np.abs(z) - 0.2, 0.004), '#242c46', 0.006)
            q.add(cyly(u, z, v, (0, 0, 0), 0.036, 0.040, 0.012), '#17a857', 0.003, 0.002, rough=0.4); return q
        B.part('star', star, (-0.37, 0.34, -0.45), (0.37, 1.07, -0.09), 'pack', 520, uv=0.9)
    if king:                                                                                     # the royal cape
        def cape(p):
            q = Clay(p); x, y, z = q.x, q.y, q.z; t = np.clip((0.585 - y) / 0.53, -0.1, 1.1); hw = 0.165 + 0.175 * np.maximum(t, 0) ** 0.8; f = 0.017 * t * np.sin(x * 34 + 1.2) ; zc = -(0.125 + 0.170 * t) + 1.15 * x * x * (1 - 0.35 * t) + f
            hem = 0.052 + 0.016 * np.cos(x * 17); d = np.maximum(np.maximum((np.abs(z - zc) - 0.013) * 0.86, np.abs(x) - hw), np.maximum(hem - y, y - 0.600)) - 0.004; q.add(d, '#8a2cf0', rough=0.62)
            q.tint(sstep(0.02, 0.06, z - zc + 0.03) * 0 + (z > zc + 0.004) * 0.9, '#d41f4e'); q.tint(sstep(-0.4, -1.0, np.sin(x * 34 + 1.2)) * 0.45 * t, '#3d0d86'); e = np.minimum(y - hem, hw - np.abs(x)); q.push(0.005 * sstep(0.040, 0.030, e)); q.tint(sstep(0.040, 0.034, e), '#ffb41c', rough=0.3, metal=0.8)
            q.tint(sstep(0.003, -0.003, np.hypot(x, y - 0.33) - 0.060) * (z < zc), '#ffb41c', rough=0.3, metal=0.8); q.tint(sstep(0.003, -0.003, np.hypot(x, y - 0.322) - 0.038) * (z < zc), '#2a0b5c'); q.tint(sstep(0.003, -0.003, np.maximum(np.abs(x) - 0.012, np.abs(y - 0.366) - 0.014)) * (z < zc), '#2a0b5c')
            return q
        B.bone('c1', (0, 0.560, -0.13), 'body').bone('c2', (0, 0.330, -0.22), 'c1').part('cape', cape, (-0.38, 0.02, -0.36), (0.38, 0.63, 0.06), chain(['c1', 'c2'], [(0, 0.580, -0.13), (0, 0.330, -0.22), (0, 0.05, -0.30)]), 620, uv=0.85)
    return B


for name in LOOKS: creature(name, 'h', data=dict(visor=LOOKS[name]['visor'], glass=(*C, *GL)))(lambda n=name: bomber(n))

if __name__ == '__main__':
    main(lambda: pack('bombers', 'bomber-kit.js', {n: (i % 2 * 512, i // 2 * 512) for i, n in enumerate(LOOKS)}, 1024, 1024,
                      '// Generated by tools/bomber_kit.py: the bombers\' geometry (packed by squeeze(), unpacked by js/kit3d.js), bones [name, parent, x, y, z]\n// and visor openings. Do not edit.\n'))
