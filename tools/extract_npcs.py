# Haritadaki mürettebat astronotlarını sprite olarak keser ve yerlerini zeminle doldurur.
# Kullanım: python3 tools/extract_npcs.py assets/station.png assets/
from PIL import Image
import numpy as np
from collections import deque
import sys, json

SRC, OUT = sys.argv[1], sys.argv[2]
img = np.asarray(Image.open(SRC).convert('RGB')).astype(np.int32)
base = img.copy()
H, W, _ = img.shape
PX, PY = 26.65, 26.3   # zemin ızgarası periyodu

NPCS = {
    # ad: (kesme kutusu x0,y0,x1,y1, silinecek kutu, kaynak arama alanı)
    'deniz': ((196, 384, 254, 462), (192, 376, 258, 466)),
    'elif':  ((522, 145, 580, 222), (518, 140, 596, 226)),
}

def extract(box):
    x0, y0, x1, y1 = box
    sub = img[y0:y1, x0:x1]
    h, w, _ = sub.shape
    dark = sub.sum(axis=2) < 200
    seen = np.zeros((h, w), bool)
    q = deque([(y, x) for y in range(h) for x in (0, w - 1)] + [(y, x) for x in range(w) for y in (0, h - 1)])
    while q:
        y, x = q.popleft()
        if y < 0 or x < 0 or y >= h or x >= w or seen[y, x] or dark[y, x]: continue
        seen[y, x] = True
        q.extend([(y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)])
    alpha = np.where(seen, 0, 255).astype(np.uint8)
    # yalnızca en büyük bağlı parçayı tut (işaretler, nota vb. dışarıda kalsın)
    lab = np.zeros((h, w), np.int32); n = 0; sizes = {}
    for sy in range(h):
        for sx in range(w):
            if alpha[sy, sx] and not lab[sy, sx]:
                n += 1; q = deque([(sy, sx)]); lab[sy, sx] = n; c = 0
                while q:
                    y, x = q.popleft(); c += 1
                    for yy, xx in ((y+1,x),(y-1,x),(y,x+1),(y,x-1)):
                        if 0 <= yy < h and 0 <= xx < w and alpha[yy, xx] and not lab[yy, xx]:
                            lab[yy, xx] = n; q.append((yy, xx))
                sizes[n] = c
    keep = max(sizes, key=sizes.get)
    alpha = np.where(lab == keep, 255, 0).astype(np.uint8)
    ys, xs = np.where(alpha > 0)
    rgba = np.dstack([sub.astype(np.uint8), alpha])[ys.min():ys.max()+1, xs.min():xs.max()+1]
    return Image.fromarray(rgba), (x0 + xs.min(), y0 + ys.min())

def inpaint(mask):
    """Maskeyi satır ve sütun boyunca kenarlardan enterpole ederek doldurur.
    Koyu olan seçilir: dikey ızgara çizgileri sütundan, yatay çizgiler satırdan devam eder."""
    out = img.copy()
    lum = lambda v: v[0] * 0.3 + v[1] * 0.59 + v[2] * 0.11
    ys, xs = np.where(mask)
    for y, x in zip(ys, xs):
        yu = y
        while yu > 0 and mask[yu, x]: yu -= 1
        yd = y
        while yd < H - 1 and mask[yd, x]: yd += 1
        xl = x
        while xl > 0 and mask[y, xl]: xl -= 1
        xr = x
        while xr < W - 1 and mask[y, xr]: xr += 1
        tc = (y - yu) / max(1, yd - yu); tr = (x - xl) / max(1, xr - xl)
        col = img[yu, x] * (1 - tc) + img[yd, x] * tc
        row = img[y, xl] * (1 - tr) + img[y, xr] * tr
        lc, lr = lum(col), lum(row)
        col_bad = min(lum(img[yu, x]), lum(img[yd, x])) < 70   # kenarda mobilya çizgisi var
        row_bad = min(lum(img[y, xl]), lum(img[y, xr])) < 70
        if col_bad and not row_bad: out[y, x] = row
        elif row_bad and not col_bad: out[y, x] = col
        else: out[y, x] = col if lc < lr - 6 else row if lr < lc - 6 else (col + row) / 2
    img[:] = out

def dilate(m, r):
    o = m.copy()
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1):
            o |= np.roll(np.roll(m, dy, 0), dx, 1)
    return o

meta = {}
mask = np.zeros((H, W), bool)
for name, (cut, erase) in NPCS.items():
    spr, pos = extract(cut)
    spr.save(f'{OUT}/crew_{name}.png')
    a = np.asarray(spr)[..., 3] > 0
    mask[pos[1]:pos[1] + spr.height, pos[0]:pos[0] + spr.width] |= a
    # astronotun çevresindeki süsler (turkuaz işaretler, müzik notası) da silinsin
    x0, y0, x1, y1 = erase
    reg = base[y0:y1, x0:x1]
    r, g, b = reg[..., 0], reg[..., 1], reg[..., 2]
    deco = ((b > 200) & (g > 170) & (r < 150)) | ((r > 200) & (g > 170) & (b < 110))
    if name == 'deniz': deco[:, :] &= False; deco[:24, :22] = ((b > 190) & (g > 150) & (r < 160))[:24, :22]
    if name == 'elif': deco[:, :52] = False; deco[30:, :] = False
    mask[y0:y1, x0:x1] |= deco
    # ayak altındaki gölge kalıntısı
    bx0, by0 = pos[0] - 6, pos[1] + spr.height - 22
    bx1, by1 = pos[0] + spr.width + 6, pos[1] + spr.height + 6
    reg = base[by0:by1, bx0:bx1]
    lum = reg @ np.array([0.3, 0.59, 0.11])
    mask[by0:by1, bx0:bx1] |= lum < np.median(lum) - 22
    meta[name] = {'x': int(pos[0]), 'y': int(pos[1]), 'w': spr.width, 'h': spr.height}
inpaint(dilate(mask, 3))
Image.fromarray(img.astype(np.uint8)).save(f'{OUT}/station.png')
print(json.dumps(meta))
