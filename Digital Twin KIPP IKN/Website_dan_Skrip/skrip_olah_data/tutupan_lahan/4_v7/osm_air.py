# osm_air.py: rasterisasi poligon air OSM (embung/kolam; kanal & sungai dilewati) ke grid 1 m -> osm_air.npy
import json, sys, numpy as np
from rasterio import features
from rasterio.transform import Affine
from shapely.geometry import Polygon, mapping
from shapely.ops import unary_union, linemerge, polygonize
from pyproj import Transformer
d = np.load('stack.npz'); T = Affine(*d['T'][:6]); H, W = d['nd'].shape
tr = Transformer.from_crs(4326, 32750, always_xy=True)
J = json.load(open(sys.argv[1] if len(sys.argv) > 1 else 'osm_air_kipp.json', encoding='utf-8'))
pol = []; info = []
for e in J['elements']:
    t = e.get('tags', {})
    if t.get('water') in ('canal', 'river'): continue        # saluran/sungai: garis sempit, tidak dipakai sebagai poligon kolam
    if e['type'] == 'way':
        g = e.get('geometry')
        if g and len(g) > 3 and g[0] == g[-1]: pol.append(Polygon([tr.transform(p['lon'], p['lat']) for p in g]).buffer(0)); info.append(t.get('name'))
    else:   # relation: gabungkan potongan outer/inner menjadi poligon
        from shapely.geometry import LineString
        out = [LineString([tr.transform(p['lon'], p['lat']) for p in m['geometry']]) for m in e.get('members', []) if m.get('role') == 'outer' and m.get('geometry')]
        inn = [LineString([tr.transform(p['lon'], p['lat']) for p in m['geometry']]) for m in e.get('members', []) if m.get('role') == 'inner' and m.get('geometry')]
        po = unary_union(list(polygonize(linemerge(out)))) if out else None
        if po is None or po.is_empty: continue
        if inn: po = po.difference(unary_union(list(polygonize(linemerge(inn)))))
        pol.append(po.buffer(0)); info.append(t.get('name'))
pol = [p for p in pol if not p.is_empty]
m = features.rasterize(((mapping(p), 1) for p in pol), out_shape=(H, W), transform=T, fill=0, dtype='uint8')
np.save('osm_air.npy', m.astype(bool))
print(len(pol), 'poligon, luas total', round(sum(p.area for p in pol) / 1e4, 2), 'ha; di grid', m.sum() / 1e4, 'ha')
print([ (n, round(p.area)) for n, p in zip(info, pol) if n])
