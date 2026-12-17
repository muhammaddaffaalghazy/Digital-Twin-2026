# tutupan_v6.py: revisi v5 atas permintaan pengguna (13 Des 2026)
#  - JALAN murni dari OpenStreetMap (buffer selebar badan jalan), tanpa jalan hasil deteksi ortho -> tepi lurus, tidak "luber"
#  - PERKERASAN (plaza, parkir, halaman, jalan non-OSM) -> LAHAN TERBUKA
#  - LAHAN TERBANGUN = bangunan (footprint + kandidat bangunan kompak v5) + jalan OSM
# Pakai: python tutupan_v6.py k5c.npy jalan_osm_32750.geojson bangunan_semua_32750.geojson k6.npy
import sys, json, numpy as np, scipy.ndimage as n_
from rasterio import features
from rasterio.transform import Affine
from shapely.geometry import shape
k = np.load(sys.argv[1]); d = np.load('stack.npz'); T = Affine(*d['T'][:6]); H, W = k.shape
rgb = d['rgb']; fr = d['fr']; nd = np.nan_to_num(d['nd'])
R, G, B = rgb; V = rgb.max(0); exg = n_.uniform_filter((2 * G - R - B) / np.maximum(R + G + B, 1), 3)
sisa = nd - n_.median_filter(nd, 5); kas = np.sqrt(np.maximum(n_.uniform_filter(sisa ** 2, 5), 0))
ras = lambda fn, buf=0: features.rasterize(((shape(f['geometry']).buffer(buf) if buf else shape(f['geometry']), 1) for f in json.load(open(fn))['features']),
                                           out_shape=(H, W), transform=T, fill=0, dtype='uint8').astype(bool)
fp = ras(sys.argv[3], 0.5); osm = ras(sys.argv[2])
# kandidat bangunan kompak (sama dengan v5)
kb = (fr[4] > 0.5) & ~osm & (k != 2)
lab, nl = n_.label(kb); idx = np.arange(1, nl + 1)
if nl:
    luas = n_.sum(kb, lab, idx); eg = n_.mean(exg, lab, idx); kk = n_.mean(kas, lab, idx); vv = n_.mean(V, lab, idx); hh = n_.mean(nd, lab, idx)
    kb = np.isin(lab, idx[(luas >= 60) & (eg < 0.02) & (kk < 0.4) & (vv > 95) & (hh > 2.5)])
bang = fp | kb
dekat = n_.distance_transform_edt(~bang) <= 2.0          # toleransi tepi hasil penghalusan v5
valid = k > 0
k2 = k.copy()
k2[k == 5] = 3                                            # jalan/perkerasan v5 -> lahan terbuka (jalan OSM ditimpa di bawah)
k2[(k == 4) & ~dekat] = 3                                 # plaza/halaman/parkir/lahan konstruksi -> lahan terbuka
k2[bang & valid] = 4                                      # bangunan selalu terbangun
k2[osm & valid & ~fp] = 5                                 # jalan OSM, tepi tegas
np.save(sys.argv[4], k2)
L = {c: round((k2 == c).sum() / 1e4, 1) for c in range(1, 6)}
print('v5', {c: round((k == c).sum() / 1e4, 1) for c in range(1, 6)}); print('v6', L)
