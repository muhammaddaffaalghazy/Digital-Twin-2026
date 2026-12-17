# air_v5.py: buang "tubuh air" kecil yang tidak realistis dari hasil v5
# dipertahankan bila: luas >= 1000 m2, ATAU bertampalan dengan poligon air OSM, ATAU luas >= 400 m2 di cekungan dalam (> 1,5 m)
import json, sys, numpy as np, scipy.ndimage as n_
from rasterio import features
from shapely.geometry import Polygon, mapping
from pyproj import Transformer
k = np.load(sys.argv[1]); d = np.load('stack.npz'); dep = np.nan_to_num(d['dep']); T = d['T']
from rasterio.transform import Affine
T = Affine(*T[:6]); H, W = k.shape
tr = Transformer.from_crs(4326, 32750, always_xy=True); pol = []
for e in json.load(open(sys.argv[2], encoding='utf-8'))['elements']:
    g = e.get('geometry')
    if e['type'] == 'way' and g and len(g) > 3 and g[0] == g[-1]:
        pol.append(Polygon([tr.transform(p['lon'], p['lat']) for p in g]).buffer(0))
    for m in e.get('members', []) if e['type'] == 'relation' else []:
        gg = m.get('geometry')
        if m.get('role') == 'outer' and gg and len(gg) > 3 and gg[0] == gg[-1]:
            pol.append(Polygon([tr.transform(p['lon'], p['lat']) for p in gg]).buffer(0))
osm = features.rasterize(((mapping(p), 1) for p in pol if not p.is_empty), out_shape=(H, W), transform=T, fill=0, dtype='uint8').astype(bool) if pol else np.zeros((H, W), bool)
w = k == 2; lab, nl = n_.label(w); idx = np.arange(1, nl + 1)
A = n_.sum(w, lab, idx); O = n_.sum(osm & w, lab, idx); D = n_.maximum(dep, lab, idx)
simpan = (A >= 1000) | (O >= np.maximum(50, 0.2 * A)) | ((A >= 400) & (D > 1.5))
buang = np.isin(lab, idx[~simpan])
ok = (k > 0) & ~w
_, (iy, ix) = n_.distance_transform_edt(~ok, return_indices=True)
k2 = k.copy(); k2[buang] = k[iy[buang], ix[buang]]
np.save(sys.argv[3], k2)
print(f'poligon air OSM {len(pol)}; komponen air {nl} -> dipertahankan {simpan.sum()}; luas air {w.sum()/1e4:.2f} -> {(k2==2).sum()/1e4:.2f} ha')
print({c: round((k2 == c).sum() / 1e4, 1) for c in range(1, 6)})
