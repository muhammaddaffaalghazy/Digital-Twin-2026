# tutupan_v7.py : perbaikan kelas "Tubuh air" untuk kolam/embung yang hijau berlumut atau keruh
# Masalah v6: aturan air v5 butuh warna kebiruan (B >= ~0.88R) + tekstur halus, sehingga air hijau
# (alga) dan air cokelat keruh terbaca sebagai vegetasi / lahan terbuka.
# Pendekatan v7 (di atas k6, kelas bangunan & jalan tidak disentuh):
#  1. Benih air  = air v6
#               + piksel di dalam poligon air OSM yang permukaannya air-like (datar, rendah)
#               + komponen sangat datar & halus (tex<4, sd DTM<0.04 m, nDSM<0.6 m) >= 300 m2
#               + komponen datar di cekungan (dep>0.2 m) bersaturasi tinggi >= 300 m2 (kolam keruh)
#  2. Tumbuh (binary propagation) ke piksel tetangga yang:
#     m1: datar (sd<0.12), rendah (nDSM<1), terang (V>130), hijau/kebiruan, tidak kelabu (S>0.1)  -> air berlumut
#     m2: sangat datar (sd<0.05), rendah (nDSM<0.6), halus (tex<6), S>0.09                       -> air keruh
#     m3: datar (sd<0.06), rendah (nDSM<0.5), saturasi tinggi (S>0.17) -> air hijau zaitun / keruh pekat
#  3. Rapikan: opening/closing, isi lubang, buang komponen < 200 m2
#  4. Lebarkan tepi 4 px ke pita pinggir yang datar & rendah (bukan pohon) supaya garis pantai tidak hijau
# Masukan: k6.npy (v6), f.npz (fitur.py), osm_air.npy (osm_air.py). Keluaran: k7.npy
import sys, numpy as np, scipy.ndimage as n_
k6p, fp, op, out = (sys.argv[1:5] + ['k6.npy', 'f.npz', 'osm_air.npy', 'k7.npy'][len(sys.argv) - 1:])[:4]
k = np.load(k6p); f = np.load(fp); o = np.load(op).astype(bool)
g = lambda nm, v: np.nan_to_num(f[nm], nan=v)
sdz = g('sdz', 9); nd = g('nd', 9); tex = g('texs', 99); dep = g('dep', 0)
V = g('V', 0); S = g('S', 0); GR = g('GR', 0); BR = g('BR', 0)
ok = (k > 0) & (k != 4) & (k != 5)                      # bangunan & jalan tetap

def komponen(m, amin):
    lab, nl = n_.label(m); idx = np.arange(1, nl + 1); A = n_.sum(m, lab, idx)
    return np.isin(lab, idx[A >= amin])

m1 = ok & (sdz < 0.12) & (nd < 1.0) & (tex < 20) & (V > 130) & ((GR > 1.03) | (BR > 0.9)) & (S > 0.1)
m2 = ok & (sdz < 0.05) & (nd < 0.6) & (tex < 6) & (S > 0.09)
m3 = ok & (sdz < 0.06) & (nd < 0.5) & (tex < 15) & (S > 0.17) & (V > 90)
mask = m1 | m2 | m3

b1 = ok & (tex < 4) & (sdz < 0.04) & (nd < 0.6)
b1 = komponen(n_.binary_opening(n_.binary_closing(b1, iterations=2) & ok, iterations=2), 300)
b2 = ok & (sdz < 0.05) & (nd < 0.5) & (dep > 0.2) & (tex < 10) & (S > 0.15) & (V > 100)
b2 = komponen(n_.binary_opening(b2, iterations=2), 300)
seed = (k == 2) | (o & mask) | b1 | b2

w = n_.binary_propagation(seed, mask=mask | seed)
w = n_.binary_opening(w, iterations=1)
w = n_.binary_closing(w, iterations=2) & ok
w = n_.binary_fill_holes(w) & ok
w = komponen(w, 200) | (k == 2)
for _ in range(4):
    w |= n_.binary_dilation(w) & ~w & ok & (nd < 0.8) & (sdz < 0.25) & (V > 110)
w = (n_.binary_fill_holes(w) & ok) | (k == 2)

k7 = k.copy(); k7[w] = 2
np.save(out, k7)
print('air v6 %.2f ha -> v7 %.2f ha' % ((k == 2).sum() / 1e4, (k7 == 2).sum() / 1e4))
print('dari vegetasi %.2f ha, dari lahan terbuka %.2f ha' % ((w & (k == 1)).sum() / 1e4, (w & (k == 3)).sum() / 1e4))
print({c: round((k7 == c).sum() / 1e4, 1) for c in range(1, 6)})
