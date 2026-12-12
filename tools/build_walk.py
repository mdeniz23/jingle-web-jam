# Tek bir astronot sprite'ından 8 kareli sprite sheet üretir:
#   yürüme  0: adım A (orijinal)  1: geçiş  2: adım B (bacaklar aynalanmış)  3: geçiş
#   bekleme 4: nefes ver  5: nefes alıyor (gövde +1)  6: nefes dolu (gövde +1, kask +2)  7: nefes veriyor
# Kullanım: python3 tools/build_walk.py girdi.png cikti.png KALCA_Y BACAK_MERKEZ_X BOYUN_Y [--golgesiz] [--durus sol|sag] [--yakin PX]
from PIL import Image
import numpy as np
import sys

src = Image.open(sys.argv[1]).convert('RGBA')
HIP, CX, NECK = int(sys.argv[3]), int(sys.argv[4]), int(sys.argv[5])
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
# bacak kırpımının üst satırlarına el/kol parçası girmiş olabilir: bacakların genişliği dışında kalanı temizle
_la = np.asarray(legs).copy()
_la[:OV + 2, :max(0, CX - 13), 3] = 0          # üst satırlarda yalnızca kalça genişliği kalsın
_la[:OV + 2, CX + 13:, 3] = 0
legs = Image.fromarray(_la)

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

STAND = sys.argv[sys.argv.index('--durus') + 1] if '--durus' in sys.argv else 'sol'

def standing(l):
    # Dik duruş: tek bir bacak alınır, CX eksenine göre aynalanıp simetrik çift yapılır.
    # Böylece hiçbir ayak önde değildir; ayaklar yan yana ve yerde.
    left, right = split(l, CX)
    leg = left if STAND == 'sol' else right
    twin = mirror(leg)
    out = Image.new('RGBA', l.size)
    gap = int(sys.argv[sys.argv.index('--yakin') + 1]) if '--yakin' in sys.argv else 3   # ayakları birbirine yaklaştır
    out.alpha_composite(leg, (gap if STAND == 'sol' else -gap, 0))
    out.alpha_composite(twin, (-gap if STAND == 'sol' else gap, 0))
    return out

helmet = src.crop((0, 0, W, NECK))
torso = src.crop((0, NECK, W, HIP))

def breath(body_up, helmet_up):
    # gövde (omuz-kalça) yukarı kalkar, kask biraz daha; aradaki boşluk boyun satırı uzatılarak doldurulur
    f = Image.new('RGBA', (W, H + TOP))
    f.alpha_composite(standing(legs), (0, HIP - OV + TOP))
    ty = NECK + TOP - body_up
    f.alpha_composite(torso, (0, ty))
    neck_row = torso.crop((0, 0, W, 1))
    for k in range(helmet_up - body_up):
        f.alpha_composite(neck_row, (0, ty - 1 - k))
    f.alpha_composite(helmet, (0, TOP - helmet_up))
    return f

mir = mirror(legs)
frames = [frame(legs, 0), frame(passing(legs, True), 1), frame(mir, 0), frame(passing(mir, False), 1),
          breath(0, 0), breath(1, 1), breath(1, 2), breath(1, 1)]
sheet = Image.new('RGBA', (W * len(frames), H + TOP))
for i, f in enumerate(frames):
    sheet.alpha_composite(f, (i * W, 0))
sheet.save(sys.argv[2])
print(f'{sys.argv[2]}: kare {W}x{H + TOP}')
