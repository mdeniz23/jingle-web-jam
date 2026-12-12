# Builds the cleaned station background and the rocket-repair overlay patches.
from PIL import Image
import numpy as np
from collections import deque
import json, sys

SRC, OUT = sys.argv[1], sys.argv[2]
c = np.asarray(Image.open(SRC).convert('RGB')).astype(np.int32).copy()
H, W, _ = c.shape

# 1) remove baked clock (top-right) by copying sky from the left (9 grid periods)
c[0:46, 1000:1160] = c[0:46, 760:920]
base = c.copy()
Image.fromarray(base.astype(np.uint8)).save(f'{OUT}/station.png')

AX = 1879  # mirror: x' = AX - x  (rocket axis ~939.5)

def flood_bg(region, seeds):
    """background = pixels reachable from seeds through non-outline pixels"""
    h, w, _ = region.shape
    r, g, b = region[..., 0], region[..., 1], region[..., 2]
    passable = (b > r + 40) & (b > g + 25) & (region.sum(axis=2) > 90) & (r < 125)
    seen = np.zeros((h, w), bool); q = deque(seeds)
    while q:
        y, x = q.popleft()
        if y < 0 or x < 0 or y >= h or x >= w or seen[y, x] or not passable[y, x]: continue
        seen[y, x] = True
        q.extend([(y+1, x), (y-1, x), (y, x+1), (y, x-1)])
    return seen

def best_shift(x0, y0, x1, y1, cands, pad=4):
    best = None
    for dx, dy in cands:
        ty0 = max(y0 - pad, 0, -dy); ty1 = min(y1 + pad, H, H - dy)
        tx0 = max(x0 - pad, 0, -dx); tx1 = min(x1 + pad, W, W - dx)
        a = base[ty0:ty1, tx0:tx1]; b = base[ty0+dy:ty1+dy, tx0+dx:tx1+dx]
        m = np.ones(a.shape[:2], bool)
        m[max(y0-ty0,0):y1-ty0, max(x0-tx0,0):x1-tx0] = False
        if not m.any(): continue
        e = ((a - b) ** 2)[m].mean()
        if best is None or e < best[0]: best = (e, dx, dy)
    return best[1], best[2]

def matched_fill(x0, y0, x1, y1, dx, dy, pad=6):
    """shifted copy with per-channel offset so lighting matches the surroundings"""
    fill = base[y0 + dy:y1 + dy, x0 + dx:x1 + dx].copy()
    ty0, ty1 = max(y0 - pad, 0), min(y1 + pad, H); tx0, tx1 = max(x0 - pad, 0), min(x1 + pad, W - dx)
    a = base[ty0:ty1, tx0:tx1]; b = base[ty0 + dy:ty1 + dy, tx0 + dx:tx1 + dx]
    m = np.ones(a.shape[:2], bool); m[y0 - ty0:y1 - ty0, x0 - tx0:x1 - tx0] = False
    # only use floor-like pixels for the stats
    fl = m & (a[..., 2] > a[..., 0] + 40) & (a[..., 0] < 125) & (b[..., 2] > b[..., 0] + 40) & (b[..., 0] < 125)
    if fl.sum() > 20:
        fill = fill + (a[fl].mean(axis=0) - b[fl].mean(axis=0)).astype(np.int32)
    return fill

def save_patch(name, x0, y0, rgb, alpha):
    img = np.dstack([np.clip(rgb, 0, 255).astype(np.uint8), alpha.astype(np.uint8)])
    Image.fromarray(img).save(f'{OUT}/{name}.png')
    return {'x': x0, 'y': y0, 'w': rgb.shape[1], 'h': rgb.shape[0]}

meta = {}

# 2) NOSE + SMOKE  (fixed by navigation / SCOUT)
x0, y0, x1, y1 = 940, 0, 1012, 104
left = base[y0:y1, AX - x1 + 1:AX - x0 + 1]           # mirrored source columns
left_m = left[:, ::-1]                                  # now aligned with x0..x1
# background mask on the un-mirrored left region: seed from left/top borders
lr = base[y0:y1, AX - x1 + 1:AX - x0 + 1]
h, w, _ = lr.shape
seeds = [(y, 0) for y in range(h)] + [(0, x) for x in range(w)]
bgL = flood_bg(lr, seeds)[:, ::-1]
dx, dy = best_shift(x0, y0, x1, y1, [(d, 0) for d in range(104, 111)])
fill = matched_fill(x0, y0, x1, y1, dx, dy)
rgb = np.where(bgL[..., None], fill, left_m)
meta['fix_nose'] = save_patch('fix_nose', x0, y0, rgb, np.full(rgb.shape[:2], 255))

# 3) FIN (fixed by navigation / SCOUT)
x0, y0, x1, y1 = 958, 186, 1028, 250
lr = base[y0:y1, AX - x1 + 1:AX - x0 + 1]
h, w, _ = lr.shape
seeds = [(y, 0) for y in range(h)] + [(0, x) for x in range(w)] + [(h-1, x) for x in range(w)]  # passable-only flood
bgL = flood_bg(lr, seeds)[:, ::-1]
left_m = lr[:, ::-1]
dx, dy = best_shift(x0, y0, x1, y1, [(d, 0) for d in range(104, 111)])
fill = matched_fill(x0, y0, x1, y1, dx, dy)
rgb = np.where(bgL[..., None], fill, left_m)
meta['fix_fin'] = save_patch('fix_fin', x0, y0, rgb, np.full(rgb.shape[:2], 255))

# 4) LEAK puffs (fixed by life support / PATCH) – keep yellow circle dashes
x0, y0, x1, y1 = 818, 102, 873, 154
reg = base[y0:y1, x0:x1]
dx, dy = best_shift(x0, y0, x1, y1, [(0, d) for d in range(178, 192)])
fill = matched_fill(x0, y0, x1, y1, dx, dy)
r, g, b = reg[..., 0], reg[..., 1], reg[..., 2]
yellow = (r > 170) & (g > 140) & (b < 130)
rgb = np.where(yellow[..., None], reg, fill)
meta['fix_leak'] = save_patch('fix_leak', x0, y0, rgb, np.full(rgb.shape[:2], 255))

# 5) HATCH closed (fixed by power / SPARK)
x0, y0, x1, y1 = 922, 189, 958, 239
src = base[152:172, x0:x1].astype(np.uint8)
plate = np.asarray(Image.fromarray(src).resize((x1 - x0, y1 - y0), Image.BILINEAR)).astype(np.int32)
plate = (plate * 0.93).astype(np.int32)
plate[0, :] = plate[-1, :] = 40; plate[:, 0] = plate[:, -1] = 40     # seam
for (yy, xx) in [(3, 3), (3, -4), (-4, 3), (-4, -4)]:                 # rivets
    plate[yy, xx] = (90, 95, 110)
plate[20:23, 14:22] = (120, 200, 140)                                 # small green status strip
meta['fix_hatch'] = save_patch('fix_hatch', x0, y0, plate, np.full(plate.shape[:2], 255))

# 6) warning light red -> green (all repaired)
x0, y0, x1, y1 = 974, 168, 996, 190
reg = base[y0:y1, x0:x1].copy()
r, g, b = reg[..., 0].copy(), reg[..., 1].copy(), reg[..., 2].copy()
red = (r > 140) & (r > g + 50)
reg[..., 0] = np.where(red, g, r); reg[..., 1] = np.where(red, r, g)
meta['fix_light'] = save_patch('fix_light', x0, y0, reg, np.where(red, 255, 0))

json.dump(meta, open(f'{OUT}/patches.json', 'w'), indent=1)
print(json.dumps(meta))
