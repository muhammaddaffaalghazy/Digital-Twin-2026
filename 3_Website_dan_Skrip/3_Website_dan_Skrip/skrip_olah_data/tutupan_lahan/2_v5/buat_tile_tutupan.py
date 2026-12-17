"""buat_tile_tutupan.py (v3, 5 kode: 4 = bangunan, 5 = jalan/perkerasan, keduanya kelas Lahan terbangun): tutupan_lahan.geojson (poligon halus, EPSG:4326) -> tile PNG XYZ {z}/{x}/{y}.png
Gaya "kartun" ala peta tematik: warna pastel datar, tepi halus (anti-alias lewat supersampling).
Dipakai bersama oleh MapLibre (source raster) dan Cesium (UrlTemplateImageryProvider).
  python buat_tile_tutupan.py --geojson tutupan_lahan.geojson --out data/tutupan_tiles
Cara kerja: semua poligon dirasterisasi SEKALI ke grid Web Mercator selaras tile zoom maksimum
(x2 supersampling), lalu tiap zoom dibuat dengan merata-ratakan blok (tepi otomatis halus).
"""
import argparse, json, math, os, time
import numpy as np
from PIL import Image
from rasterio import features
from rasterio.transform import from_origin
from shapely.geometry import shape
from shapely.ops import transform as sh_transform
from pyproj import Transformer

ap = argparse.ArgumentParser()
ap.add_argument('--geojson', required=True)
ap.add_argument('--out', default='data/tutupan_tiles')
ap.add_argument('--aoi', help='GeoJSON AOI: diisi warna lahan terbuka di lapisan paling bawah supaya celah tipis antar-poligon tertutup')
ap.add_argument('--luas', help='JSON luas per kelas (ha) untuk legenda')
ap.add_argument('--zmin', type=int, default=12)
ap.add_argument('--zmax', type=int, default=19)
ap.add_argument('--ss', type=int, default=2, help='supersampling di zoom maksimum (anti-alias)')
a = ap.parse_args()

# palet pastel ala peta tematik: vegetasi, air, terbuka, terbangun (bangunan), terbangun (jalan/perkerasan)
WARNA = {1: (181, 211, 163), 2: (143, 184, 222), 3: (236, 215, 173), 4: (213, 174, 152), 5: (246, 243, 237)}
URUT = {3: 0, 1: 1, 2: 2, 5: 3, 4: 4}    # terbuka paling bawah, bangunan paling atas
R = 6378137.0; O = math.pi * R
tr = Transformer.from_crs(4326, 3857, always_xy=True)
ke3857 = lambda x, y, z=None: tr.transform(x, y)

t0 = time.time()
d = json.load(open(a.geojson, encoding='utf-8'))
fit = sorted(d['features'], key=lambda f: URUT[f['properties']['kelas']])
geoms = [sh_transform(ke3857, shape(f['geometry'])) for f in fit]
kelas = [f['properties']['kelas'] for f in fit]
if a.aoi:
    for f in json.load(open(a.aoi, encoding='utf-8'))['features']:
        geoms.insert(0, sh_transform(ke3857, shape(f['geometry']))); kelas.insert(0, 3)
b_ = np.array([g.bounds for g in geoms]); B = (b_[:, 0].min(), b_[:, 1].min(), b_[:, 2].max(), b_[:, 3].max())
print(f'{len(geoms)} poligon dimuat ({time.time() - t0:.0f} s)', flush=True)

# Tahap 1: zoom zs..zmax dikerjakan per super-tile zs (hemat memori), dirasterisasi dengan supersampling
zs = max(a.zmin, a.zmax - 4)
ts = 2 * O / 2 ** zs
SX0, SX1 = int((B[0] + O) // ts), int((B[2] + O) // ts)
SY0, SY1 = int((O - B[3]) // ts), int((O - B[1]) // ts)
f_ = 2 ** (a.zmax - zs)
N = 256 * f_ * a.ss
from shapely.geometry import box
from shapely import STRtree
pohon = STRtree(geoms)

def simpan(rgba, z, x, y):
    al = rgba[..., 3:4]
    if al.max() < 0.5: return 0
    rgb = np.where(al > 0, rgba[..., :3] * 255 / np.maximum(al, 1e-6), 0)
    out = np.dstack([rgb, al]).round().clip(0, 255).astype(np.uint8)
    os.makedirs(f'{a.out}/{z}/{x}', exist_ok=True)
    fn = f'{a.out}/{z}/{x}/{y}.png'
    Image.fromarray(out, 'RGBA').save(fn, optimize=True)
    return os.path.getsize(fn)

n_tile = 0; byte = 0
for sy in range(SY0, SY1 + 1):
    for sx in range(SX0, SX1 + 1):
        tb = (-O + sx * ts, O - (sy + 1) * ts, -O + (sx + 1) * ts, O - sy * ts)
        idx = sorted(pohon.query(box(*tb)))
        if not idx: continue
        blok = features.rasterize(((geoms[i], kelas[i]) for i in idx), out_shape=(N, N),
                                  transform=from_origin(tb[0], tb[3], ts / N, ts / N), fill=0, dtype='uint8')
        h = N // a.ss
        cur = np.zeros((h, h, 4), np.float32)              # premultiplied RGBA (alpha 0..255)
        for c, w in WARNA.items():
            fr = (blok == c).reshape(h, a.ss, h, a.ss).mean(axis=(1, 3), dtype=np.float32)
            cur[..., 0] += fr * w[0]; cur[..., 1] += fr * w[1]; cur[..., 2] += fr * w[2]; cur[..., 3] += fr * 255
        del blok
        for z in range(a.zmax, zs - 1, -1):
            k = 2 ** (z - zs)
            for j in range(k):
                for i in range(k):
                    bb = simpan(cur[j * 256:(j + 1) * 256, i * 256:(i + 1) * 256], z, sx * k + i, sy * k + j)
                    byte += bb; n_tile += bb > 0
            if z > zs:
                hh = cur.shape[0] // 2
                cur = cur.reshape(hh, 2, hh, 2, 4).mean(axis=(1, 3))
    print(f'  baris super-tile {sy - SY0 + 1}/{SY1 - SY0 + 1} ({n_tile} tile, {time.time() - t0:.0f} s)', flush=True)

# Tahap 2: zoom < zs dari 4 anak (rata-rata premultiplied)
def baca(z, x, y):
    fn = f'{a.out}/{z}/{x}/{y}.png'
    if not os.path.exists(fn): return np.zeros((256, 256, 4), np.float32)
    im = np.asarray(Image.open(fn).convert('RGBA')).astype(np.float32)
    im[..., :3] *= im[..., 3:4] / 255
    return im
for z in range(zs - 1, a.zmin - 1, -1):
    t = 2 * O / 2 ** z
    for x in range(int((B[0] + O) // t), int((B[2] + O) // t) + 1):
        for y in range(int((O - B[3]) // t), int((O - B[1]) // t) + 1):
            m = np.zeros((512, 512, 4), np.float32)
            for dy in (0, 1):
                for dx in (0, 1):
                    m[dy * 256:(dy + 1) * 256, dx * 256:(dx + 1) * 256] = baca(z + 1, 2 * x + dx, 2 * y + dy)
            bb = simpan(m.reshape(256, 2, 256, 2, 4).mean(axis=(1, 3)), z, x, y); byte += bb; n_tile += bb > 0
    print(f'  z{z} selesai', flush=True)

json.dump({'minzoom': a.zmin, 'maxzoom': a.zmax,
           'bounds': [round(v, 6) for v in Transformer.from_crs(3857, 4326, always_xy=True).transform_bounds(*B)],
           'kelas': {'1': 'Vegetasi', '2': 'Tubuh air', '3': 'Lahan terbuka', '4': 'Lahan terbangun'},
           'sub': {'5': 'jalan & perkerasan (bagian lahan terbangun)'},
           'warna': {str(k): '#%02x%02x%02x' % v for k, v in WARNA.items()}, **({'luas_ha': json.load(open(a.luas))} if a.luas else {})}, open(f'{a.out}/metadata.json', 'w'), indent=1)
print(f'Selesai: {n_tile} tile, {byte / 1e6:.1f} MB, {time.time() - t0:.0f} s')
