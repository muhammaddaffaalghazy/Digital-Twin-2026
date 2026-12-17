import numpy as np, json
from rasterio import features
from rasterio.transform import Affine
from shapely.geometry import shape, mapping, Polygon, MultiPolygon
from shapely.ops import transform as sht
from pyproj import Transformer
d = np.load('stack.npz'); T = Affine(*d['T']); import sys; k = np.load(sys.argv[1] if len(sys.argv) > 1 else 'k3.npy')
tr = Transformer.from_crs(32750, 4326, always_xy=True)
def chaikin(c, n=3):
    c = np.asarray(c)
    for _ in range(n):
        p = c[:-1]; q = c[1:]
        c = np.empty((2 * len(p) + 1, 2)); c[0:-1:2] = 0.75 * p + 0.25 * q; c[1:-1:2] = 0.25 * p + 0.75 * q; c[-1] = c[0]
    return c
def halus(pg):
    pg = pg.simplify(0.7)
    if pg.is_empty or pg.geom_type != 'Polygon': return None
    out = Polygon(chaikin(pg.exterior.coords), [chaikin(i.coords) for i in pg.interiors if Polygon(i).area > 20])
    return out if out.is_valid else out.buffer(0)
NAMA = {1: 'Vegetasi', 2: 'Tubuh air', 3: 'Lahan terbuka', 4: 'Lahan terbangun', 5: 'Lahan terbangun'}
SUB = {4: 'bangunan', 5: 'jalan/perkerasan'}
fit = []
for geom, v in features.shapes(k, mask=k > 0, transform=T, connectivity=8):
    v = int(v); pg = halus(shape(geom))
    if pg is None or pg.is_empty: continue
    luas = pg.area
    g = sht(lambda x, y, z=None: tr.transform(x, y), pg)
    gj = json.loads(json.dumps(mapping(g), default=list))
    def rnd(o): return [rnd(i) for i in o] if isinstance(o[0], (list, tuple)) else [round(o[0], 7), round(o[1], 7)]
    gj['coordinates'] = rnd(gj['coordinates'])
    fit.append({'type': 'Feature', 'properties': {'kelas': v, 'nama': NAMA[v], 'sub': SUB.get(v, ''), 'luas_m2': round(luas, 1)}, 'geometry': gj})
json.dump({'type': 'FeatureCollection', 'features': fit}, open(sys.argv[2] if len(sys.argv) > 2 else 'tutupan_lahan_v3.geojson', 'w'))
L = {}
for f in fit: L[f['properties']['kelas']] = L.get(f['properties']['kelas'], 0) + f['properties']['luas_m2'] / 1e4
print(len(fit), 'poligon', {c: round(v, 2) for c, v in sorted(L.items())})
