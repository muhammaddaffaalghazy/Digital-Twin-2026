# perbaiki_tapak.py: dijalankan setelah gabung_fasilitas.py
# 1) Tapak bersarang (gedung kecil seluruhnya di dalam tapak OSM lain, mis. menara Swissotel di atas podium,
#    RS Hermina 3 tingkat) membuat dua blok LOD1 tumpang tindih. Tapak luar dikurangi tapak dalam (jadi cincin/podium),
#    tinggi dihitung ulang = median nDSM di tapak baru (cara yang sama dengan tinggi LOD1 asli), dan gedung dalam
#    diberi nama/fasilitas yang sama dengan gedung luar.
# 2) Gereja Santo Fransiskus Xaverius tidak punya tapak OSM: tapak dibuat dari proyeksi atas model LOD2-nya.
import json, sys, numpy as np, rasterio, trimesh
from rasterio.mask import mask
from shapely.geometry import shape, mapping, Polygon
from shapely.ops import unary_union
from shapely import ops as _ops
import warnings; warnings.filterwarnings('ignore')
transform = _ops.transform
from pyproj import Transformer

GEO, NDSM, LOD2_JSON, GLB_DIR, OUT, OUT_LOD2 = sys.argv[1:7]
ke_utm = Transformer.from_crs(4326, 32750, always_xy=True).transform
ke_ll = Transformer.from_crs(32750, 4326, always_xy=True).transform
d = json.load(open(GEO, encoding='utf-8')); F = {f['properties']['id']: f for f in d['features']}
G = {i: transform(ke_utm, shape(f['geometry'])) for i, f in F.items()}
r = rasterio.open(NDSM)

def median_ndsm(g):
    a, _ = mask(r, [mapping(g.buffer(-1) if g.buffer(-1).area > 20 else g)], crop=True, filled=False)
    v = a.compressed(); v = v[v > -50]
    return round(float(np.median(v)), 2) if v.size else None

def isi_geom(i, g):
    F[i]['geometry'] = mapping(transform(ke_ll, g.buffer(0)))
    p = F[i]['properties']; p['luas_m2'] = round(g.area, 1)

laporan = []
# --- 1) tapak bersarang
dalam_dari = {i: [j for j in G if j != i and G[j].area < G[i].area and G[j].intersection(G[i]).area / G[j].area > 0.9] for i in G}
for i, isi in dalam_dari.items():
    if not isi: continue
    luar = G[i].difference(unary_union([G[j] for j in isi]).buffer(0.05))
    t_lama = F[i]['properties']['tinggi_m']; t_baru = median_ndsm(luar)
    isi_geom(i, luar)
    if t_baru: F[i]['properties']['tinggi_m'] = F[i]['properties']['top_h'] = t_baru
    F[i]['properties']['catatan_tapak'] = f'dikurangi tapak {", ".join(isi)} (gedung di atas/di dalamnya)'
    for j in isi:
        pj, pi = F[j]['properties'], F[i]['properties']
        if pj.get('nama_sumber', '').startswith('otomatis'):
            pj['nama'] = pi['nama']; pj['nama_sumber'] = pi.get('nama_sumber'); pj['jenis'] = pi['jenis']
            pj['kompleks'] = pi.get('kompleks')
        pj['fasilitas'] = pi.get('fasilitas') or pj.get('fasilitas') or i
        if not pi.get('fasilitas'): pi['fasilitas'] = pj['fasilitas']
    laporan.append(f'{i} {F[i]["properties"]["nama"]}: dikurangi {isi}, tinggi {t_lama} -> {F[i]["properties"]["tinggi_m"]} m, luas {round(luar.area)} m2')

# --- 2) tapak gereja dari model LOD2
lod2 = json.load(open(LOD2_JSON, encoding='utf-8'))
for m in lod2:
    if m['ganti']: continue
    sc = trimesh.load(f"{GLB_DIR}/{m['file'].split('/')[-1]}", force='scene'); mesh = sc.to_geometry()
    x0, y0 = ke_utm(m['lon'], m['lat'])
    # peta tinggi atap per sel 1 m (ray dari atas); tapak = sel dengan atap > 2 m (pelat/halaman dasar model tidak ikut)
    xs = np.arange(mesh.bounds[0, 0], mesh.bounds[1, 0], 1.0) + 0.5; zs = np.arange(mesh.bounds[0, 2], mesh.bounds[1, 2], 1.0) + 0.5
    # z-buffer sederhana: tiap segitiga diproyeksikan ke grid, simpan tinggi tertinggi per sel
    X, Z = np.meshgrid(xs, zs); atap = np.full(X.shape, -1.0)
    V = mesh.vertices
    for f in mesh.faces:
        p = V[f]; x, y, z = p[:, 0], p[:, 1], p[:, 2]
        i0, i1 = np.searchsorted(zs, z.min()), np.searchsorted(zs, z.max()); j0, j1 = np.searchsorted(xs, x.min()), np.searchsorted(xs, x.max())
        if i1 <= i0 or j1 <= j0: continue
        gx, gz = X[i0:i1, j0:j1], Z[i0:i1, j0:j1]
        den = (z[1] - z[2]) * (x[0] - x[2]) + (x[2] - x[1]) * (z[0] - z[2])
        if abs(den) < 1e-9: continue
        l1 = ((z[1] - z[2]) * (gx - x[2]) + (x[2] - x[1]) * (gz - z[2])) / den
        l2 = ((z[2] - z[0]) * (gx - x[2]) + (x[0] - x[2]) * (gz - z[2])) / den
        l3 = 1 - l1 - l2; m_in = (l1 >= 0) & (l2 >= 0) & (l3 >= 0)
        h = l1 * y[0] + l2 * y[1] + l3 * y[2]
        blk = atap[i0:i1, j0:j1]; blk[m_in] = np.maximum(blk[m_in], h[m_in])
    o = np.c_[X.ravel(), np.zeros(X.size), Z.ravel()]; atap = atap.ravel()
    sel = atap > 2.0
    kotak = [Polygon([(x - .5, -z - .5), (x + .5, -z - .5), (x + .5, -z + .5), (x - .5, -z + .5)]) for x, z in o[sel][:, [0, 2]]]
    tap = unary_union(kotak).buffer(1.0).buffer(-1.0).simplify(1.0)
    if tap.geom_type == 'MultiPolygon': tap = max(tap.geoms, key=lambda g: g.area)
    from shapely.affinity import translate
    tap = translate(Polygon(tap.exterior), x0, y0)   # tanpa lubang, ke UTM
    t_lod1 = round(float(np.median(atap[sel])), 2)
    ids = sorted(F, key=lambda s: int(s[1:])); baru = f'B{int(ids[-1][1:]) + 1:03d}'
    t_nd = median_ndsm(tap)
    b = tap.minimum_rotated_rectangle; s = sorted({round(np.hypot(*np.subtract(b.exterior.coords[k], b.exterior.coords[k + 1])), 1) for k in range(2)}, reverse=True)
    c = transform(ke_ll, tap.centroid)
    F[baru] = {'type': 'Feature', 'geometry': mapping(transform(ke_ll, tap)), 'properties': {
        'nama': m['nama'], 'jenis': m['jenis'], 'tinggi_m': t_lod1, 'z_dasar_m': None, 'dasar': 'relatif_tanah',
        'luas_m2': round(tap.area, 1), 'osm_id': None, 'lantai_osm': None, 'jenis_sumber': 'model LOD2 (SketchUp)',
        'nama_sumber': 'OSM name', 'id': baru, 'base_h': 0.0, 'top_h': t_lod1,
        'dim_tapak': f'{s[0]} m × {s[-1]} m', 'lon_c': round(c.x, 6), 'lat_c': round(c.y, 6), 'kompleks_id': None, 'kompleks': None,
        'catatan_tapak': f'tapak dari proyeksi atas model LOD2 (tidak ada tapak OSM); median nDSM di tapak = {t_nd} m (gereja belum berdiri saat akuisisi); tinggi LOD1 = median tinggi atap model, puncak {m["tinggi"]} m'}}
    d['features'].append(F[baru]); m['ganti'] = [baru]
    laporan.append(f'{baru} {m["nama"]}: tapak baru dari model LOD2, luas {round(tap.area)} m2, tinggi LOD1 {t_lod1} m, puncak model {m["tinggi"]} m (median nDSM {t_nd} m)')

json.dump(d, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False)
json.dump(lod2, open(OUT_LOD2, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('\n'.join(laporan))
