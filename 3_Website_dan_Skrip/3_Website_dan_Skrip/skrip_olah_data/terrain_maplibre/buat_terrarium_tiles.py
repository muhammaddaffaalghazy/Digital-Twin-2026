"""
buat_terrarium_tiles.py: DTM GeoTIFF -> tile PNG Terrarium {z}/{x}/{y}.png untuk MapLibre (raster-dem)

Kenapa perlu: MapLibre tidak bisa membaca GeoTIFF sebagai terrain. Ia hanya menerima tile PNG
yang tingginya di-encode ke warna (Terrarium: h = R*256 + G + B/256 - 32768). Format ini sama
dengan tile Amazon (elevation-tiles-prod) yang dipakai sebelumnya, jadi tinggal ganti URL.

Resolusi: maxzoom dipilih otomatis supaya ukuran piksel tile <= resolusi DTM
(0,5 m -> z18; 0,25 m -> z19; 2 m -> z16). Tidak ada smoothing pada data di dalam AOI.

Di luar AOI (supaya tidak ada "tebing" di tepi):
  --latar aws  : tile Amazon z15 diunduh sekali, digeser (offset median KIPP-AWS) lalu
                 disambung halus ke tepi DTM. Butuh internet saat membuat tile saja.
  --latar tepi : nilai tepi DTM diperpanjang lalu dilandaikan ke median (tanpa internet).
Area luar hanya dibuat sampai --pad-zmax (default 16). Di zoom lebih tinggi hanya AOI + buffer.

Contoh:
  python buat_terrarium_tiles.py --dtm dtm_05m.tif --out data/dtm_terrarium
"""
import argparse, io, json, math, os, sys, time, urllib.request
import numpy as np
import rasterio
from rasterio.warp import reproject, transform_bounds, Resampling
from rasterio.transform import from_origin
from scipy import ndimage
from PIL import Image

ap = argparse.ArgumentParser()
ap.add_argument('--dtm', required=True, help='DTM GeoTIFF (CRS apa saja, mis. EPSG:32750)')
ap.add_argument('--out', default='data/dtm_terrarium')
ap.add_argument('--zmin', type=int, default=10)
ap.add_argument('--zmax', type=int, default=0, help='0 = otomatis dari resolusi DTM')
ap.add_argument('--pad-m', type=float, default=2000, help='lebar area luar AOI yang diisi (m)')
ap.add_argument('--pad-zmax', type=int, default=16, help='zoom tertinggi untuk area luar AOI')
ap.add_argument('--buffer-m', type=float, default=150, help='buffer di luar DTM untuk zoom > pad-zmax')
ap.add_argument('--latar', choices=['aws', 'tepi'], default='aws')
ap.add_argument('--transisi-m', type=float, default=150, help='lebar sambungan halus DTM -> latar (m)')
ap.add_argument('--hmin', type=float, default=-5, help='nilai < ini dianggap error/nodata (m)')
ap.add_argument('--hmax', type=float, default=1000)
a = ap.parse_args()

R = 6378137.0
ORIGIN = math.pi * R
def tile_bounds(z, x, y):
    t = 2 * ORIGIN / 2 ** z
    return -ORIGIN + x * t, ORIGIN - (y + 1) * t, -ORIGIN + (x + 1) * t, ORIGIN - y * t
def tile_range(z, b):
    t = 2 * ORIGIN / 2 ** z
    return (int((b[0] + ORIGIN) // t), int((b[2] + ORIGIN) // t),
            int((ORIGIN - b[3]) // t), int((ORIGIN - b[1]) // t))

# ---------- 1. baca & bersihkan DTM
t0 = time.time()
src = rasterio.open(a.dtm)
dtm = src.read(1).astype(np.float32)
bad = ~np.isfinite(dtm) | (dtm < a.hmin) | (dtm > a.hmax)
if src.nodata is not None: bad |= dtm == src.nodata
n_spike = int(((dtm < a.hmin) & (dtm > -1000)).sum())
dtm[bad] = np.nan
res = abs(src.transform.a)
print(f'DTM {src.width}x{src.height} px, {res:g} m, {src.crs}; '
      f'valid {100 * np.isfinite(dtm).mean():.1f}%, spike dibuang: {n_spike} px')
med = float(np.nanmedian(dtm))

b_dtm = transform_bounds(src.crs, 'EPSG:3857', *src.bounds, densify_pts=21)
lat_c = math.degrees(math.atan(math.sinh(((b_dtm[1] + b_dtm[3]) / 2) / R)))
k = 1 / math.cos(math.radians(lat_c))          # faktor skala Mercator
if a.zmax <= 0:
    a.zmax = next(z for z in range(10, 23) if 2 * ORIGIN / 2 ** z / 256 / k <= res * 1.25)
print(f'zoom {a.zmin}-{a.zmax} (piksel z{a.zmax} = {2 * ORIGIN / 2 ** a.zmax / 256 / k:.2f} m di tanah)')

# ---------- 2. grid latar kasar (EPSG:3857) untuk area luar AOI
padM = a.pad_m * k
b_pad = (b_dtm[0] - padM, b_dtm[1] - padM, b_dtm[2] + padM, b_dtm[3] + padM)
gres = 8.0 * k                                   # ~8 m di tanah
gw, gh = int((b_pad[2] - b_pad[0]) / gres) + 1, int((b_pad[3] - b_pad[1]) / gres) + 1
gT = from_origin(b_pad[0], b_pad[3], gres, gres)
kasar = np.full((gh, gw), np.nan, np.float32)
reproject(dtm, kasar, src_transform=src.transform, src_crs=src.crs, src_nodata=np.nan,
          dst_transform=gT, dst_crs='EPSG:3857', dst_nodata=np.nan, resampling=Resampling.average)
valid = np.isfinite(kasar)
jarak, idx = ndimage.distance_transform_edt(~valid, return_indices=True)
tepi = kasar[tuple(idx)]                          # perpanjangan nilai tepi DTM
jarak_m = jarak * 8.0
w = np.clip(jarak_m / a.transisi_m, 0, 1); w = w * w * (3 - 2 * w)   # smoothstep

def aws_mosaic(z, b):
    """unduh tile Terrarium Amazon yang menutupi bounds b (EPSG:3857), kembalikan (array, transform)"""
    x0, x1, y0, y1 = tile_range(z, b)
    mos = np.zeros(((y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256), np.float32)
    for x in range(x0, x1 + 1):
        for y in range(y0, y1 + 1):
            d = urllib.request.urlopen(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png', timeout=30).read()
            im = np.asarray(Image.open(io.BytesIO(d)).convert('RGB')).astype(np.float32)
            mos[(y - y0) * 256:(y - y0 + 1) * 256, (x - x0) * 256:(x - x0 + 1) * 256] = im[..., 0] * 256 + im[..., 1] + im[..., 2] / 256 - 32768
    t = 2 * ORIGIN / 2 ** z
    return mos, from_origin(-ORIGIN + x0 * t, ORIGIN - y0 * t, t / 256, t / 256), (x1 - x0 + 1) * (y1 - y0 + 1)

latar = None; jauh = None; offset = 0.0
if a.latar == 'aws':
    try:
        mos, mT, n = aws_mosaic(15, b_pad)
        aws = np.full_like(kasar, np.nan)
        reproject(mos, aws, src_transform=mT, src_crs='EPSG:3857', dst_transform=gT, dst_crs='EPSG:3857',
                  dst_nodata=np.nan, resampling=Resampling.bilinear)
        ov = valid & np.isfinite(aws)
        offset = float(np.median(kasar[ov] - aws[ov]))
        print(f'Latar AWS: {n} tile z15, offset KIPP-AWS = {offset:+.2f} m '
              f'(SRTM ikut tajuk pohon, jadi biasanya AWS lebih tinggi)')
        latar = aws + offset
        # latar jauh untuk tile zoom rendah yang lebih lebar dari area pad
        tz = tile_range(a.zmin, b_pad)
        bj = (tile_bounds(a.zmin, tz[0], tz[3])[0], tile_bounds(a.zmin, tz[0], tz[3])[1],
              tile_bounds(a.zmin, tz[1], tz[2])[2], tile_bounds(a.zmin, tz[1], tz[2])[3])
        jauh = aws_mosaic(min(a.zmin + 2, 15), bj)[:2]
    except Exception as e:
        print(f'! Gagal unduh AWS ({e}); pakai --latar tepi')
if latar is None:
    w2 = np.clip(jarak_m / 600, 0, 1); w2 = w2 * w2 * (3 - 2 * w2)
    latar = tepi * (1 - w2) + med * w2
isi = tepi * (1 - w) + latar * w
isi[valid] = kasar[valid]
isi = ndimage.gaussian_filter(np.where(valid, isi, ndimage.gaussian_filter(isi, 2)), 0.6)  # hanya penghalus ringan di grid kasar
cache_dtm_fill = isi.astype(np.float32)

def sampel_latar(xs, ys):
    c = (xs - b_pad[0]) / gres - 0.5; r = (b_pad[3] - ys) / gres - 0.5
    out = ndimage.map_coordinates(cache_dtm_fill, [r, c], order=1, mode='nearest')
    luar = (c < 0) | (r < 0) | (c > gw - 1) | (r > gh - 1)
    if luar.any():
        if jauh is not None:
            m, T = jauh
            out[luar] = ndimage.map_coordinates(m, [(T.f - ys[luar]) / -T.e - 0.5, (xs[luar] - T.c) / T.a - 0.5],
                                                order=1, mode='nearest') + offset
        else:
            out[luar] = med
    return out

# ---------- 3. tile
def encode(h):
    v = np.round((h.astype(np.float64) + 32768.0) * 256.0)       # presisi 1/256 m (~4 mm)
    r = (v // 65536).astype(np.uint8); g = ((v // 256) % 256).astype(np.uint8); b = (v % 256).astype(np.uint8)
    return np.dstack([r, g, b])

b_buf = (b_dtm[0] - a.buffer_m * k, b_dtm[1] - a.buffer_m * k, b_dtm[2] + a.buffer_m * k, b_dtm[3] + a.buffer_m * k)
n_tile = 0; byte = 0
for z in range(a.zmin, a.zmax + 1):
    x0, x1, y0, y1 = tile_range(z, b_pad if z <= a.pad_zmax else b_buf)
    px = 2 * ORIGIN / 2 ** z / 256
    rs = Resampling.average if px / k > 2 * res else Resampling.bilinear
    for x in range(x0, x1 + 1):
        os.makedirs(f'{a.out}/{z}/{x}', exist_ok=True)
        for y in range(y0, y1 + 1):
            tb = tile_bounds(z, x, y)
            h = np.full((256, 256), np.nan, np.float32)
            if not (tb[2] < b_dtm[0] or tb[0] > b_dtm[2] or tb[3] < b_dtm[1] or tb[1] > b_dtm[3]):
                reproject(dtm, h, src_transform=src.transform, src_crs=src.crs, src_nodata=np.nan,
                          dst_transform=from_origin(tb[0], tb[3], px, px), dst_crs='EPSG:3857',
                          dst_nodata=np.nan, resampling=rs)
            kosong = ~np.isfinite(h)
            if kosong.any():
                cc, rr = np.meshgrid(np.arange(256), np.arange(256))
                xs = tb[0] + (cc[kosong] + 0.5) * px; ys = tb[3] - (rr[kosong] + 0.5) * px
                h[kosong] = sampel_latar(xs, ys)
            fn = f'{a.out}/{z}/{x}/{y}.png'
            Image.fromarray(encode(h), 'RGB').save(fn, compress_level=6)
            n_tile += 1; byte += os.path.getsize(fn)
    print(f'  z{z}: {(x1 - x0 + 1) * (y1 - y0 + 1)} tile')

ll = transform_bounds('EPSG:3857', 'EPSG:4326', *b_pad)
meta = {'encoding': 'terrarium', 'tileSize': 256, 'minzoom': a.zmin, 'maxzoom': a.zmax,
        'bounds': [round(v, 6) for v in ll], 'sumber': os.path.basename(a.dtm), 'resolusi_dtm_m': res,
        'latar': a.latar, 'pad_zmax': a.pad_zmax,
        'bounds_aoi': [round(v, 6) for v in transform_bounds('EPSG:3857', 'EPSG:4326', *b_buf)]}
json.dump(meta, open(f'{a.out}/metadata.json', 'w'), indent=1)
print(f'\nSelesai: {n_tile} tile, {byte / 1e6:.1f} MB, {time.time() - t0:.0f} s -> {a.out}/')
print('Pakai app_maplibre.js versi revisi (source terrain-dem membaca metadata.json ini).')
