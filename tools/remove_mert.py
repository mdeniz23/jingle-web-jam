# Navigasyon odasında konsolun önünde duran astronotu haritadan siler.
# Arkasındaki duvar paneli şeridi ve zemin, solundaki temiz alandan iki ızgara periyodu (52 px) kaydırılarak kopyalanır;
# konsolun üstündeki eli ise konsolun kendi pikselleriyle dikey enterpolasyonla kapatılır.
# Kullanım: python3 tools/remove_mert.py assets/station.png assets/station.png
from PIL import Image
import numpy as np, sys
img = np.asarray(Image.open(sys.argv[1]).convert('RGB')).astype(np.int32)
o = img.copy()
DX = -52
X0, Y0, X1, Y1 = 961, 464, 1003, 550          # astronotun gövdesi
o[Y0:Y1, X0:X1] = img[Y0:Y1, X0 + DX:X1 + DX]
# konsol üzerindeki el: açık renkli / mor kol pikselleri
hx0, hy0, hx1, hy1 = 1001, 492, 1020, 522
reg = img[hy0:hy1, hx0:hx1]
r, g, b = reg[..., 0], reg[..., 1], reg[..., 2]
hand = (reg.min(axis=2) > 160) | ((r > 120) & (b > 180) & (g < 110))
m = np.zeros(img.shape[:2], bool)
m[hy0:hy1, hx0:hx1] = hand
for _ in range(1):
    m |= np.roll(m, 1, 0) | np.roll(m, -1, 0) | np.roll(m, 1, 1) | np.roll(m, -1, 1)
m[:, :X1] = False
src = o.copy()
for y, x in zip(*np.where(m)):
    yu = y
    while m[yu, x]: yu -= 1
    yd = y
    while m[yd, x]: yd += 1
    t = (y - yu) / (yd - yu)
    o[y, x] = src[yu, x] * (1 - t) + src[yd, x] * t
Image.fromarray(o.astype(np.uint8)).save(sys.argv[2])
