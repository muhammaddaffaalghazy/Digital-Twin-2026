# osm_jalan.py: garis jalan OSM (Overpass JSON) -> poligon badan jalan (buffer sesuai lebar) di EPSG:32750
import json, sys
from shapely.geometry import LineString, Polygon, mapping
from shapely.ops import unary_union, transform
from pyproj import Transformer
d = json.load(open(sys.argv[1], encoding='utf-8'))
tr = Transformer.from_crs(4326, 32750, always_xy=True)
# lebar total badan jalan (m) per tipe; dua arah / satu arah (jalur terpisah digambar OSM sebagai dua ruas oneway)
LEBAR = {'trunk': (24, 11), 'primary': (20, 10.5), 'secondary': (14, 8), 'tertiary': (10, 7), 'unclassified': (7, 5),
         'residential': (7, 5), 'living_street': (6, 4.5), 'service': (5, 4), 'construction': (10, 8)}
fit = []
for e in d['elements']:
    t = e.get('tags', {}); h = t.get('highway')
    if h == 'construction': h2 = t.get('construction', 'construction'); h = h2 if h2 in LEBAR else 'construction'
    if h not in LEBAR or 'geometry' not in e: continue
    oneway = t.get('oneway') == 'yes'
    w = None
    try: w = float(str(t.get('width', '')).replace('m', '').strip())
    except ValueError: pass
    if w is None and t.get('lanes', '').isdigit(): w = int(t['lanes']) * 3.5 + (1 if oneway else 2)
    if w is None: w = LEBAR[h][1 if oneway else 0]
    w = min(w, 30)
    xy = [tr.transform(p['lon'], p['lat']) for p in e['geometry']]
    if len(xy) < 2: continue
    g = Polygon(xy).buffer(0) if (t.get('area') == 'yes' and xy[0] == xy[-1]) else LineString(xy).buffer(w / 2, cap_style=2, join_style=1)
    fit.append({'type': 'Feature', 'properties': {'id': e['id'], 'highway': h, 'lebar_m': round(w, 1), 'oneway': oneway, 'nama': t.get('name', '')}, 'geometry': mapping(g)})
json.dump({'type': 'FeatureCollection', 'crs': {'type': 'name', 'properties': {'name': 'urn:ogc:def:crs:EPSG::32750'}}, 'features': fit}, open(sys.argv[2], 'w'))
from collections import Counter
print(len(fit), Counter(f['properties']['highway'] for f in fit))
