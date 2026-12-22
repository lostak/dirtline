#!/usr/bin/env python3
"""Bakes data/climate.bin (see src/climate.js) from the Köppen-Geiger map in the kgcpy package.

  pip download --no-deps kgcpy && unzip kgcpy-*.whl -d kg && python3 scripts/climate-bake.py kg/kgcpy
"""
import csv, os, sys
import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None
LEVEL = {'BSh': 3, 'BSk': 3, 'BWh': 3, 'BWk': 3, 'Csa': 1, 'Dsa': 1}  # steppe and desert; hot dry summers
W, H = 4320, 2160

src = sys.argv[1]
zones = {int(r['zoneNum']): r['kg_zone'] for r in csv.DictReader(open(os.path.join(src, 'kg_zoneNum.csv')))}
raw = np.array(Image.open(os.path.join(src, 'kmz_int_reshape.png')))
lut = np.array([LEVEL.get(zones.get(i, ''), 0) for i in range(256)], np.float32)
k = raw.shape[0] // H
grid = np.round(lut[raw].reshape(H, k, W, k).mean((1, 3))).astype(int)

out = bytearray()
for row in grid:
    cuts = [0, *(np.flatnonzero(np.diff(row)) + 1), W]
    for a, b in zip(cuts, cuts[1:]):
        v = int(b - a) * 4 + int(row[a])
        while v > 127:
            out.append(v & 127 | 128)
            v >>= 7
        out.append(v)
dst = os.path.join(os.path.dirname(__file__), '..', 'data', 'climate.bin')
open(dst, 'wb').write(out)
print(len(out), 'bytes')
