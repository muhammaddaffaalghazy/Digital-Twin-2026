# bangun stack 1 m: RGB rata-rata, fraksi kelas v2, nDSM, kedalaman cekungan
import rasterio, numpy as np
from rasterio.warp import reproject, Resampling
from rasterio.transform import Affine
o = rasterio.open('/mnt/user-data/uploads/Data Finpro/hasil_claude/ortho_25cm.tif')
k = rasterio.open('/tmp/tlz/tutupan_lahan.tif')
H, W = o.height // 4, o.width // 4
T = o.transform * Affine.scale(4)
rgb = np.zeros((3, H, W), 'f4'); fr = np.zeros((5, H, W), 'f4')
for r0 in range(0, H, 256):
    r1 = min(H, r0 + 256); win = rasterio.windows.Window(0, r0 * 4, W * 4, (r1 - r0) * 4)
    a = o.read(window=win).astype('f4')[:, :, :W * 4]
    rgb[:, r0:r1] = a.reshape(3, r1 - r0, 4, W, 4).mean((2, 4))
    c = k.read(1, window=win)[:, :W * 4].reshape(r1 - r0, 4, W, 4)
    for q in range(5): fr[q, r0:r1] = (c == q).mean((1, 3))
def rp(path, rs=Resampling.average):
    d = rasterio.open(path); out = np.full((H, W), np.nan, 'f4')
    reproject(rasterio.band(d, 1), out, dst_transform=T, dst_crs=o.crs, resampling=rs, dst_nodata=np.nan); return out
nd = rp('/tmp/nd/NDSM.tif'); dep = rp('/tmp/kedalaman_cekungan.tif', Resampling.bilinear); dtm = rp('/mnt/user-data/uploads/web/data/dtm_2m.tif', Resampling.bilinear)
np.savez_compressed('stack.npz', rgb=rgb, fr=fr, nd=nd, dep=dep, dtm=dtm, T=np.array(T)[:6], crs=str(o.crs))
print(H, W, np.nanmax(dep), np.nanmean(nd))
