# Tek bir astronot sprite'ından 4 kareli yürüme sprite sheet'i üretir:
#   0: adım A (orijinal)  1: geçiş  2: adım B (bacaklar aynalanmış)  3: geçiş
# Kullanım: python3 tools/build_walk.py girdi.png cikti.png KALCA_Y BACAK_MERKEZ_X [--golgesiz]
from PIL import Image
import numpy as np
import sys

src = Image.open(sys.argv[1]).convert('RGBA')
HIP, CX = int(sys.argv[3]), int(sys.argv[4])
if '--golgesiz' in sys.argv:
    # haritadan gelen ayak gölgesini temizle (gölgeyi CSS çiziyor)
    a = np.asarray(src).copy()
    r, g, b, al = [a[..., i].astype(int) for i in range(4)]
    lum = r * 0.3 + g * 0.59 + b * 0.11
    rows = np.arange(a.shape[0])[:, None] > a.shape[0] - 14
    a[(rows & (b > r + 40) & (lum > 35) & (lum < 120)), 3] = 0
    src = Image.fromarray(a)
    ys = np.where(np.asarray(src)[..., 3].any(axis=1))[0]
    src = src.crop((0, 0, src.width, ys.max() + 1))

PAD = 6                       # aynalanan bacaklar kareden taşmasın
padded = Image.new('RGBA', (src.width + 2 * PAD, src.height))
padded.alpha_composite(src, (PAD, 0))
src, CX = padded, CX + PAD
W, H = src.size
TOP = 3                       # zıplama payı
OV = 4                        # gövde/bacak üst üste binme
body = src.crop((0, 0, W, HIP))
legs = src.crop((0, HIP - OV, W, H))

def mirror(l):
    out = Image.new('RGBA', l.size)
    f = l.transpose(Image.FLIP_LEFT_RIGHT)
    off = 2 * CX - W          # x -> 2*CX - x
    out.alpha_composite(f.crop((max(0, -off), 0, W, l.height)), (max(0, off), 0))
    return out

def split(l, cut):
    a = np.asarray(l).copy(); b = a.copy()
    a[:, cut:, 3] = 0; b[:, :cut, 3] = 0
    return Image.fromarray(a), Image.fromarray(b)

def passing(l, lift_left=True):
    left, right = split(l, CX)
    out = Image.new('RGBA', l.size)
    # havadaki bacak önce, yere basan bacak en son çizilir (iç kenar çizgisi görünmesin)
    if lift_left:
        out.alpha_composite(left, (4, -2)); out.alpha_composite(right, (-4, 0))
    else:
        out.alpha_composite(right, (-4, -2)); out.alpha_composite(left, (4, 0))
    return out

def frame(leg_img, lift):
    f = Image.new('RGBA', (W, H + TOP))
    f.alpha_composite(leg_img, (0, HIP - OV + TOP))
    f.alpha_composite(body, (0, TOP - lift))
    return f

mir = mirror(legs)
frames = [frame(legs, 0), frame(passing(legs, True), 1), frame(mir, 0), frame(passing(mir, False), 1)]
sheet = Image.new('RGBA', (W * 4, H + TOP))
for i, f in enumerate(frames):
    sheet.alpha_composite(f, (i * W, 0))
sheet.save(sys.argv[2])
print(f'{sys.argv[2]}: kare {W}x{H + TOP}')
