# fitur.py: hitung fitur per piksel (tekstur, kekasaran DTM, warna) dari stack.npz -> f.npz (dipakai tutupan_v7.py)
import numpy as np
from scipy import ndimage as n_
d = np.load('stack.npz'); rgb = d['rgb']; nd = np.nan_to_num(d['nd']); dep = np.nan_to_num(d['dep'])
R, G, B = rgb; mx = rgb.max(0); mn = rgb.min(0); S = (mx - mn) / np.maximum(mx, 1); V = mx
m = n_.uniform_filter(V, 5); tex = np.sqrt(np.maximum(n_.uniform_filter(V * V, 5) - m * m, 0)); texs = n_.uniform_filter(tex, 5)
dtm = d['dtm'].copy(); dtm[(dtm < -100) | (dtm > 5000)] = np.nan; dz = np.nan_to_num(dtm, nan=0)
mz = n_.uniform_filter(dz, 7); sdz = np.sqrt(np.maximum(n_.uniform_filter(dz * dz, 7) - mz * mz, 0))
exg = n_.uniform_filter((2 * G - R - B) / np.maximum(R + G + B, 1), 3)
Rm, Gm, Bm = [n_.uniform_filter(x, 5) for x in (R, G, B)]
np.savez('f.npz', texs=texs, sdz=sdz, exg=exg, BR=Bm / np.maximum(Rm, 1), GR=Gm / np.maximum(Rm, 1), S=n_.uniform_filter(S, 3), V=n_.uniform_filter(V, 5), nd=nd, dep=dep)
