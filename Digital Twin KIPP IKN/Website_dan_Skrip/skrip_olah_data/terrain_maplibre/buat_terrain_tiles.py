import os
import shutil
import numpy as np
import rasterio
from rasterio.warp import calculate_default_transform, reproject, Resampling
from rasterio.transform import Affine
from scipy.ndimage import distance_transform_edt, gaussian_filter
from PIL import Image

src_path = 'data/dtm_2m.tif'
out_dir = 'data/dtm_tiles'
zooms = range(12, 18)  # zoom 12 sampai 17
pad_m = 1500.0         # perluas area luar AOI sejauh 1,5 km agar tidak ada tebing putus

# Hapus folder dtm_tiles lama agar bersih dari sisa tile sebelumnya
if os.path.exists(out_dir):
    shutil.rmtree(out_dir)

with rasterio.open(src_path) as src:
    dst_crs = 'EPSG:3857'
    transform_asli, w_asli, h_asli = calculate_default_transform(
        src.crs, dst_crs, src.width, src.height, *src.bounds
    )
    
    # Perluas bounding box di EPSG:3857 sebesar pad_m di keempat sisi
    px_w = transform_asli.a
    px_h = abs(transform_asli.e)
    pad_cols = int(np.ceil(pad_m / px_w))
    pad_rows = int(np.ceil(pad_m / px_h))

    width = w_asli + 2 * pad_cols
    height = h_asli + 2 * pad_rows
    transform = Affine(
        transform_asli.a, 0.0, transform_asli.c - pad_cols * px_w,
        0.0, transform_asli.e, transform_asli.f + pad_rows * px_h
    )

    dtm_3857 = np.full((height, width), np.nan, dtype=np.float32)
    reproject(
        source=rasterio.band(src, 1),
        destination=dtm_3857,
        src_transform=src.transform,
        src_crs=src.crs,
        dst_transform=transform,
        dst_crs=dst_crs,
        resampling=Resampling.bilinear
    )

valid = np.isfinite(dtm_3857) & (dtm_3857 > -50)
median_h = float(np.median(dtm_3857[valid]))
print(f'Elevasi median DTM: {median_h:.2f} m')

# Isi seluruh area luar AOI dengan elevasi tepi terdekat lalu landaikan perlahan ke median
dist, idx = distance_transform_edt(~valid, return_indices=True)
dtm_filled = dtm_3857[tuple(idx)]
fade_px = 180.0  # transisi lembut sejauh ~360 m di luar batas kuning
t = np.clip(dist / fade_px, 0.0, 1.0)
smooth_t = t * t * (3.0 - 2.0 * t)
dtm_smooth = dtm_filled * (1.0 - smooth_t) + median_h * smooth_t

# Haluskan undakan mikro agar permukaan 3D MapLibre mulus
dtm_smooth = gaussian_filter(dtm_smooth, sigma=1.2)

ORIGIN = 20037508.342789244
for z in zooms:
    n = 2 ** z
    tile_m = (2 * ORIGIN) / n
    min_x, max_y = transform.c, transform.f
    max_x = min_x + width * transform.a
    min_y = max_y + height * transform.e

    tx0 = int((min_x + ORIGIN) // tile_m)
    tx1 = int((max_x + ORIGIN) // tile_m)
    ty0 = int((ORIGIN - max_y) // tile_m)
    ty1 = int((ORIGIN - min_y) // tile_m)

    for tx in range(tx0, tx1 + 1):
        for ty in range(ty0, ty1 + 1):
            t_min_x = -ORIGIN + tx * tile_m
            t_max_y = ORIGIN - ty * tile_m
            px_size = tile_m / 256.0

            # Interpolasi bilinear sub-piksel
            fx = np.clip((t_min_x + (np.arange(256) + 0.5) * px_size - min_x) / transform.a - 0.5, 0, width - 1.001)
            fy = np.clip((t_max_y - (np.arange(256) + 0.5) * px_size - max_y) / (-transform.e) - 0.5, 0, height - 1.001)
            c0 = fx.astype(int); c1 = c0 + 1; dc = fx - c0
            r0 = fy.astype(int); r1 = r0 + 1; dr = fy - r0

            h_tile = (
                dtm_smooth[np.ix_(r0, c0)] * (1 - dr)[:, None] * (1 - dc)[None, :] +
                dtm_smooth[np.ix_(r0, c1)] * (1 - dr)[:, None] * dc[None, :] +
                dtm_smooth[np.ix_(r1, c0)] * dr[:, None] * (1 - dc)[None, :] +
                dtm_smooth[np.ix_(r1, c1)] * dr[:, None] * dc[None, :]
            )

            # Encode ke Terrarium RGB
            val = h_tile + 32768.0
            r = np.floor(val / 256.0).astype(np.uint8)
            g = np.floor(val % 256.0).astype(np.uint8)
            b = np.floor((val - np.floor(val)) * 256.0).astype(np.uint8)

            rgb = np.stack([r, g, b], axis=-1)
            folder = os.path.join(out_dir, str(z), str(tx))
            os.makedirs(folder, exist_ok=True)
            Image.fromarray(rgb, mode='RGB').save(os.path.join(folder, f'{ty}.png'))

print('Selesai! Folder data/dtm_tiles baru berhasil dibuat.')