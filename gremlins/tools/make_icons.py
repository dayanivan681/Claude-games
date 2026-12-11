import sys, random
from PIL import Image, ImageDraw, ImageFilter
head = Image.open(sys.argv[1]).convert('RGBA')
out = sys.argv[2]
def icon(size, pad):
    im = Image.new('RGBA', (size, size))
    d = ImageDraw.Draw(im)
    for y in range(size):  # night sky gradient
        t = y / size; c = (int(5 + 22 * t), int(7 + 35 * t), int(26 + 80 * t), 255); d.line([(0, y), (size, y)], fill=c)
    r = random.Random(4)
    for _ in range(int(size / 6)):
        x, y = r.random() * size, r.random() * size * 0.8; s = max(1, size / 260 * r.random() * 2)
        d.ellipse([x, y, x + s, y + s], fill=(255, 255, 255, int(120 + 135 * r.random())))
    m = size * 0.12; cx, cy = size * 0.8, size * 0.18
    d.ellipse([cx - m, cy - m, cx + m, cy + m], fill=(255, 244, 200, 255)); d.ellipse([cx - m * 0.55, cy - m * 1.2, cx + m * 1.3, cy + m * 0.6], fill=(9, 13, 40, 255))
    hb = head.getbbox(); h = head.crop(hb)
    w = int(size * (1 - 2 * pad)); hh = int(h.height * w / h.width)
    h = h.resize((w, hh), Image.LANCZOS)
    sh = Image.new('RGBA', h.size, (0, 0, 0, 0)); sh.putalpha(h.getchannel('A').point(lambda a: a * 0.5)); sh = sh.filter(ImageFilter.GaussianBlur(size / 60))
    x, y = (size - w) // 2, int(size * 0.56 - hh / 2)
    im.alpha_composite(sh, (x, y + int(size * 0.03))); im.alpha_composite(h, (x, y))
    return im.convert('RGB')
icon(512, 0.04).save(out + '/icon-512.png'); icon(512, 0.16).save(out + '/icon-512-maskable.png')
icon(192, 0.04).save(out + '/icon-192.png'); icon(180, 0.04).save(out + '/icon-180.png')
