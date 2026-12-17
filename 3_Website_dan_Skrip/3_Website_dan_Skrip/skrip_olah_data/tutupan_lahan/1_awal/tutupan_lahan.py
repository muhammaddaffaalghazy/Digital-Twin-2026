"""Klasifikasi tutupan lahan rule-based pada resolusi ortho (mis. 25 cm), tanpa digitasi manual.

Kelas: 1 Vegetasi · 2 Tubuh air · 3 Lahan terbuka · 4 Terbangun (footprint + objek tinggi yang halus & tidak hijau)
Aturan: hijau (ExG) -> vegetasi; tinggi (nDSM) & permukaan kasar (tajuk) -> vegetasi;
        tinggi & halus & tidak hijau -> terbangun (gedung di luar daftar footprint, jalan layang).
Input (semua EPSG:32750, kecuali GeoJSON boleh 4326):
  --ortho      GeoTIFF RGB (8-bit) 25 cm  → grid acuan
  --ndsm       nDSM (m) resolusi berapa pun (di-resample bilinear ke grid ortho per blok)
  --bangunan   GeoJSON footprint (bangunan_semua_32750.geojson atau bangunan_lod1_4326.geojson)
  --aoi        GeoJSON batas AOI (data/aoi.geojson)
  --cekungan   (opsional) GeoJSON cekungan Tahap E → membatasi kelas air ke area rendah
Output (--out folder):
  tutupan_lahan.tif         raster kelas (uint8, 0 = di luar AOI) → cek & tuning di QGIS
  tutupan_lahan.geojson     poligon halus EPSG:4326 (untuk web), atribut kelas, nama, luas_m2
  sampel_akurasi.csv        titik acak terstratifikasi; isi kolom kelas_benar dari pengamatan ortho
  ringkasan.txt             luas per kelas
Uji akurasi setelah kolom kelas_benar diisi:
  python tutupan_lahan.py --akurasi hasil/sampel_akurasi.csv
Kebutuhan: conda install -c conda-forge rasterio shapely scipy pyproj
"""
import argparse, csv, json, math, os, sys
import numpy as np

NAMA = {1: 'Vegetasi', 2: 'Tubuh air', 3: 'Lahan terbuka', 4: 'Terbangun'}
WARNA = {1: '#8fbf7f', 2: '#7fb0d9', 3: '#e9cf98', 4: '#c9a084'}

ap = argparse.ArgumentParser()
ap.add_argument('--ortho'); ap.add_argument('--ndsm'); ap.add_argument('--bangunan'); ap.add_argument('--aoi')
ap.add_argument('--cekungan'); ap.add_argument('--out', default='hasil_tutupan')
ap.add_argument('--blok', type=int, default=2048, help='ukuran blok (piksel)')
# ---- ambang (tuning setelah melihat tutupan_lahan.tif di QGIS)
ap.add_argument('--veg-tinggi', type=float, default=2.0, help='nDSM > ini (m) = objek tinggi (pohon atau bangunan)')
ap.add_argument('--kasar', type=float, default=0.25, help='kekasaran nDSM (m) > ini = tajuk pohon; <= ini = atap/struktur halus')
ap.add_argument('--exg', type=float, default=0.06, help='indeks kehijauan ternormalisasi (2g-r-b)/(r+g+b) > ini = vegetasi')
ap.add_argument('--air-gelap', type=float, default=70, help='kecerahan rata-rata RGB < ini = kandidat air')
ap.add_argument('--air-biru', type=float, default=0.0, help='(b - r)/(r+g+b) > ini = kandidat air (kebiruan)')
ap.add_argument('--putih', type=int, default=245, help='R,G,B semua > ini = isian luar ortho (diabaikan)')
ap.add_argument('--mayoritas', type=int, default=9, help='jendela filter mayoritas (piksel); 9 px = 2,25 m di 25 cm')
ap.add_argument('--sieve-m2', type=float, default=25.0, help='petak lebih kecil dari ini digabung ke tetangga')
ap.add_argument('--simplify', type=float, default=0.5, help='toleransi simplifikasi poligon (m)')
ap.add_argument('--chaikin', type=int, default=2, help='iterasi penghalusan tepi (0 = mati)')
ap.add_argument('--n-sampel', type=int, default=25, help='titik uji per kelas')
ap.add_argument('--akurasi', help='hitung akurasi dari CSV sampel yang sudah diisi kelas_benar')
a = ap.parse_args()

# ======================= Mode uji akurasi =======================
if a.akurasi:
    rows = [r for r in csv.DictReader(open(a.akurasi, encoding='utf-8')) if r.get('kelas_benar', '').strip()]
    K = sorted(NAMA)
    M = np.zeros((len(K), len(K)), int)
    for r in rows:
        M[K.index(int(r['kelas_benar'])), K.index(int(r['kelas_prediksi']))] += 1
    n = M.sum(); oa = np.trace(M) / n
    pe = (M.sum(0) * M.sum(1)).sum() / n ** 2; kappa = (oa - pe) / (1 - pe)
    print(f'n = {n} titik\nMatriks konfusi (baris = benar, kolom = prediksi): ' + ', '.join(NAMA[k] for k in K))
    for i, k in enumerate(K): print(f'{NAMA[k]:>14}', M[i])
    for i, k in enumerate(K):
        pa = M[i, i] / M[i].sum() if M[i].sum() else float('nan'); ua = M[i, i] / M[:, i].sum() if M[:, i].sum() else float('nan')
        f_ = lambda v: '–' if v != v else f'{v:.2f}'   # nan = tidak ada sampel/prediksi kelas ini
        print(f'{NAMA[k]:>14}: producer\'s acc {f_(pa)} · user\'s acc {f_(ua)}')
    print(f'Overall accuracy {oa:.3f} · Kappa {kappa:.3f}')
    sys.exit()

import rasterio, shapely
from rasterio import features
from rasterio.windows import Window
from rasterio.warp import reproject, Resampling, transform_geom
from scipy import ndimage
from shapely.geometry import shape, mapping, Polygon, MultiPolygon
from shapely.ops import transform as sh_transform, unary_union
from pyproj import Transformer
os.makedirs(a.out, exist_ok=True)

def baca_geojson(path, crs_tujuan):
    d = json.load(open(path, encoding='utf-8'))
    crs = (d.get('crs') or {}).get('properties', {}).get('name', 'EPSG:4326')
    crs = 'EPSG:32750' if '32750' in crs else 'EPSG:4326'
    gs = [f['geometry'] for f in d['features'] if f.get('geometry')]
    if crs != crs_tujuan: gs = [transform_geom(crs, crs_tujuan, g) for g in gs]
    return gs

src = rasterio.open(a.ortho)
crs = src.crs; T = src.transform; W, H = src.width, src.height; res = abs(T.a)
print(f'Ortho: {W}×{H} px, {res:.3f} m, {crs}')
aoi = baca_geojson(a.aoi, crs) if a.aoi else None
bgn = baca_geojson(a.bangunan, crs)
cek = baca_geojson(a.cekungan, crs) if a.cekungan else None
nd = rasterio.open(a.ndsm)

kelas = np.zeros((H, W), np.uint8)
PAD = a.mayoritas
for r0 in range(0, H, a.blok):
    for c0 in range(0, W, a.blok):
        # jendela dengan tepi tambahan agar filter mayoritas tidak patah di batas blok
        rr0, cc0 = max(0, r0 - PAD), max(0, c0 - PAD)
        rr1, cc1 = min(H, r0 + a.blok + PAD), min(W, c0 + a.blok + PAD)
        win = Window(cc0, rr0, cc1 - cc0, rr1 - rr0); wt = src.window_transform(win); h, w = win.height, win.width
        rgb = src.read([1, 2, 3], window=win).astype('f4')
        R, G, B = rgb
        s = R + G + B + 1e-3
        terang = s / 3
        exg = (2 * G - R - B) / s
        biru = (B - R) / s
        valid = ~((R > a.putih) & (G > a.putih) & (B > a.putih)) & (s > 3)
        if aoi: valid &= features.geometry_mask(aoi, (h, w), wt, invert=True)
        if not valid.any(): continue
        ndsm = np.full((h, w), np.nan, 'f4')
        reproject(rasterio.band(nd, 1), ndsm, dst_transform=wt, dst_crs=crs, resampling=Resampling.bilinear, dst_nodata=np.nan)
        ndsm = np.nan_to_num(ndsm, nan=0.0)
        bang = features.geometry_mask(bgn, (h, w), wt, invert=True, all_touched=False)
        boleh_air = features.geometry_mask(cek, (h, w), wt, invert=True) if cek else np.ones((h, w), bool)
        k = np.full((h, w), 3, np.uint8)                                   # default: lahan terbuka
        air = boleh_air & (ndsm < 0.3) & ((terang < a.air_gelap) | (biru > a.air_biru)) & (exg < a.exg + 0.04)
        k[air] = 2
        exgs = ndimage.uniform_filter(exg, 5)
        tinggi = ndsm > a.veg_tinggi
        # kekasaran: sisa nDSM terhadap median 7 px. Tepi gedung tetap halus (median menjaga tepi), tajuk pohon kasar.
        sisa = ndsm - ndimage.median_filter(ndsm, 7)
        kasar = np.sqrt(ndimage.uniform_filter(sisa * sisa, 9))
        veg = (exgs > a.exg) | (tinggi & (kasar > a.kasar) & (exgs > 0.0))
        k[veg & ~air] = 1
        k[tinggi & ~veg & ~air] = 4                                      # gedung tanpa footprint, jalan layang
        k[bang] = 4
        k[~valid] = 0
        # filter mayoritas (mode) per kelas
        if a.mayoritas > 1:
            cnt = np.stack([ndimage.uniform_filter((k == c).astype('f4'), a.mayoritas) for c in (1, 2, 3, 4)])
            k2 = (cnt.argmax(0) + 1).astype(np.uint8)
            k2[bang] = 4; k2[~valid] = 0
            k = k2
        kelas[r0:min(H, r0 + a.blok), c0:min(W, c0 + a.blok)] = k[r0 - rr0:r0 - rr0 + min(a.blok, H - r0), c0 - cc0:c0 - cc0 + min(a.blok, W - c0)]
    print(f'  baris {min(H, r0 + a.blok)}/{H}')

# sieve: petak kecil digabung ke tetangga terbesar
px = max(1, int(a.sieve_m2 / (res * res)))
kelas = features.sieve(kelas, size=px, connectivity=8, mask=kelas > 0)
prof = src.profile.copy(); prof.update(count=1, dtype='uint8', nodata=0, compress='deflate', photometric='minisblack', tiled=True, blockxsize=256, blockysize=256, BIGTIFF='IF_SAFER')
for _k in ('interleave',): prof.pop(_k, None)
prof.pop('jpeg_quality', None)
with rasterio.open(f'{a.out}/tutupan_lahan.tif', 'w', **prof) as d:
    d.write(kelas, 1)
    d.write_colormap(1, {0: (0, 0, 0, 0), **{c: tuple(int(WARNA[c][i:i + 2], 16) for i in (1, 3, 5)) + (255,) for c in NAMA}})

# ---- poligon halus
def chaikin(coords, n):
    pts = np.asarray(coords)
    for _ in range(n):
        p0, p1 = pts[:-1], pts[1:]
        q = 0.75 * p0 + 0.25 * p1; r = 0.25 * p0 + 0.75 * p1
        pts = np.empty((len(q) * 2, 2)); pts[0::2] = q; pts[1::2] = r
        pts = np.vstack([pts, pts[:1]])
    return pts
def haluskan(pg):
    pg = pg.simplify(a.simplify)
    if a.chaikin <= 0 or pg.is_empty: return pg
    ext = chaikin(pg.exterior.coords, a.chaikin)
    holes = [chaikin(i.coords, a.chaikin) for i in pg.interiors if Polygon(i).area > a.sieve_m2]
    g = Polygon(ext, holes).simplify(0.05)   # buang titik kolinear hasil Chaikin
    return g if g.is_valid else g.buffer(0)
ke_ll = Transformer.from_crs(crs, 4326, always_xy=True).transform
def ke_4326(g):
    # vektorisasi + bulatkan 7 desimal (~1 cm) supaya GeoJSON tidak membengkak
    import shapely
    return shapely.transform(g, lambda c: np.round(np.column_stack(ke_ll(c[:, 0], c[:, 1])), 7))
fitur, luas = [], {c: 0.0 for c in NAMA}
for geom, v in features.shapes(kelas, mask=kelas > 0, transform=T, connectivity=8):
    v = int(v); g = shape(geom)
    for pg in ([g] if isinstance(g, Polygon) else list(g.geoms)):
        h_ = haluskan(pg)
        if h_.is_empty: continue
        luas[v] += pg.area
        fitur.append({'type': 'Feature', 'properties': {'kelas': v, 'nama': NAMA[v], 'warna': WARNA[v], 'luas_m2': round(pg.area, 1)},
                      'geometry': mapping(ke_4326(h_))})
# terbangun digambar paling atas, vegetasi/terbuka di bawah
urutan = {3: 0, 1: 1, 2: 2, 4: 3}
fitur.sort(key=lambda f: urutan[f['properties']['kelas']])
json.dump({'type': 'FeatureCollection', 'features': fitur}, open(f'{a.out}/tutupan_lahan.geojson', 'w', encoding='utf-8'),
          ensure_ascii=False, separators=(',', ':'))

# ---- sampel akurasi terstratifikasi
rng = np.random.default_rng(7)
with open(f'{a.out}/sampel_akurasi.csv', 'w', newline='', encoding='utf-8') as fo:
    wr = csv.writer(fo); wr.writerow(['id', 'lon', 'lat', 'x_utm', 'y_utm', 'kelas_prediksi', 'nama_prediksi', 'kelas_benar'])
    i = 0
    for c in NAMA:
        rr, cc = np.nonzero(kelas[::4, ::4] == c)
        if len(rr) == 0: continue
        for j in rng.choice(len(rr), min(a.n_sampel, len(rr)), replace=False):
            x, y = T * (cc[j] * 4 + 2, rr[j] * 4 + 2); lon, lat = ke_ll(x, y); i += 1
            wr.writerow([i, f'{lon:.7f}', f'{lat:.7f}', f'{x:.2f}', f'{y:.2f}', c, NAMA[c], ''])
tot = sum(luas.values())
lap = '\n'.join(f'{NAMA[c]:>14}: {luas[c] / 1e4:8.2f} ha ({100 * luas[c] / tot:5.1f}%)' for c in NAMA)
open(f'{a.out}/ringkasan.txt', 'w', encoding='utf-8').write(lap + f'\n{len(fitur)} poligon\n')
print(lap); print(f'{len(fitur)} poligon → {a.out}/tutupan_lahan.geojson')
