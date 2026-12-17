import warnings; warnings.filterwarnings("ignore")
"""banjir.py: data simulasi genangan (banjir hujan lokal) dari DTM 2 m KIPP.
Langkah: (1) priority-flood isi cekungan -> kedalaman cekungan, (2) cekungan signifikan,
(3) daerah tangkapan tiap cekungan (priority-flood berlabel dari cekungan & tepi AOI),
(4) kurva muka air-volume tiap cekungan -> poligon genangan untuk 6 tingkat isi,
(5) koefisien limpasan tertimbang dari tutupan lahan v5.
Keluaran: banjir_kipp.json (EPSG:4326). Model bak mandi sederhana, bukan model hidrodinamika."""
import heapq, json, sys, numpy as np, rasterio
from rasterio import features
from scipy import ndimage
from shapely.geometry import shape, mapping
from shapely.ops import unary_union, transform
from pyproj import Transformer

DTM, K5, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
r = rasterio.open(DTM); z = r.read(1).astype('float64'); T = r.transform
nod = (z == r.nodata) | ~np.isfinite(z) | (z < -100)   # tepi hasil resampling bernilai ~ -32767
H, W = z.shape; N = H * W; PIX = abs(T.a * T.e)
zf = z.ravel(); nodf = nod.ravel()
OFF = [(-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0), (1, 1)]

def tetangga(i):
    r_, c_ = divmod(i, W)
    for dr, dc in OFF:
        rr, cc = r_ + dr, c_ + dc
        if 0 <= rr < H and 0 <= cc < W: yield rr * W + cc

# tepi = sel valid yang bersebelahan dengan batas raster / nodata
nb_nod = ndimage.binary_dilation(nod, structure=np.ones((3, 3)), border_value=1) & ~nod
tepi = np.flatnonzero(nb_nod.ravel())

# (1) priority-flood isi
F = zf.copy(); seen = nodf.copy(); pq = []; cnt = 0
for i in tepi: seen[i] = True; pq.append((zf[i], cnt, i)); cnt += 1
heapq.heapify(pq)
while pq:
    e, _, i = heapq.heappop(pq)
    for j in tetangga(i):
        if seen[j]: continue
        seen[j] = True; F[j] = max(zf[j], e); cnt += 1; heapq.heappush(pq, (F[j], cnt, j))
D = (F - zf).reshape(H, W); D[nod] = 0
print('isi selesai', file=sys.stderr)

# (2) cekungan signifikan
lab, n = ndimage.label(D > 0.05, structure=np.ones((3, 3)))
idx = np.arange(1, n + 1)
luas = ndimage.sum(np.ones_like(D), lab, idx) * PIX
dmax = ndimage.maximum(D, lab, idx)
vol = ndimage.sum(D, lab, idx) * PIX
sig = idx[(luas >= 200) & (dmax >= 0.3) & (vol >= 50)]
print('komponen', n, 'signifikan', len(sig), file=sys.stderr)
peta = np.zeros(n + 1, int); peta[sig] = np.arange(1, len(sig) + 1)
L = peta[lab]                      # label cekungan 1..m, 0 = bukan cekungan

# (3) DAS per cekungan: flood berlabel dari sel cekungan (label k) & tepi (label 0)
Lf = L.ravel(); das = np.full(N, -1, int); das[nodf] = -2; key = np.full(N, np.inf)
pq = []; cnt = 0
for i in np.flatnonzero(Lf > 0): das[i] = Lf[i]; key[i] = zf[i]; pq.append((zf[i], cnt, i)); cnt += 1
for i in tepi:
    if das[i] == -1: das[i] = 0; key[i] = zf[i]; pq.append((zf[i], cnt, i)); cnt += 1
heapq.heapify(pq)
while pq:
    e, _, i = heapq.heappop(pq)
    for j in tetangga(i):
        if das[j] != -1: continue
        das[j] = das[i]; key[j] = max(zf[j], e); cnt += 1; heapq.heappush(pq, (key[j], cnt, j))
das = das.reshape(H, W)
print('DAS selesai', file=sys.stderr)

# (5) koefisien limpasan dari tutupan v5 (grid 1 m) -> sampel ke grid 2 m
# C metode rasional, nilai tipikal buku teks (perlu verifikasi): vegetasi 0.25, air 1.0, lahan terbuka 0.45, terbangun 0.85, jalan 0.90
k5 = np.load(K5); T1 = (466169.75, 9894208.0)
rows, cols = np.mgrid[0:H, 0:W]
xs = T.c + (cols + 0.5) * T.a; ys = T.f + (rows + 0.5) * T.e
c1 = np.floor(xs - T1[0]).astype(int); r1 = np.floor(T1[1] - ys).astype(int)
ok = (r1 >= 0) & (r1 < k5.shape[0]) & (c1 >= 0) & (c1 < k5.shape[1])
kel = np.zeros((H, W), np.uint8); kel[ok] = k5[r1[ok], c1[ok]]
CK = np.array([0.5, 0.25, 1.0, 0.45, 0.85, 0.90])
Cg = CK[kel]

# (4) kurva muka air & poligon
tf = Transformer.from_crs(r.crs, 'EPSG:4326', always_xy=True)
ke4326 = lambda g: transform(lambda x, y: tf.transform(x, y), g)
TINGKAT = [0.05, 0.15, 0.3, 0.5, 0.75, 1.0]
def poligon(mask):
    gs = [shape(g) for g, v in features.shapes(mask.astype(np.uint8), mask=mask, transform=T, connectivity=8) if v == 1]
    # closing 2 m (isi lubang kecil & haluskan tepi tangga piksel), lalu sederhanakan
    g = unary_union(gs).buffer(2.0, quad_segs=3).buffer(-2.0, quad_segs=3).simplify(0.8, preserve_topology=True)
    return ke4326(g)
out, fitur = [], []
sl = ndimage.find_objects(L)
for k in range(1, len(sig) + 1):
    s = sl[k - 1]; m = L[s] == k
    zk = z[s][m]; Fk = F.reshape(H, W)[s][m]; zs = np.sort(zk)
    spill = float(Fk.max()); vmax = float(((Fk - zk) * PIX).sum())
    cs = np.concatenate([[0], np.cumsum(zs)])
    def V(h):  # volume air pada muka air h (bak mandi, satu muka air per cekungan)
        q = np.searchsorted(zs, h); return (q * h - cs[q]) * PIX
    dm = das == k; A_das = float(dm.sum() * PIX); C = float(Cg[dm].mean())
    tk = []
    for f in TINGKAT:
        lo, hi = zs[0], spill
        for _ in range(50):
            mid = (lo + hi) / 2
            if V(mid) < f * vmax: lo = mid
            else: hi = mid
        h = hi if f < 1 else spill
        sub = np.zeros_like(D, bool); sub[s] = m & (z[s] < h)
        g = poligon(sub)
        a = float((sub.sum()) * PIX)
        tk.append({'f': f, 'muka_air': round(h, 2), 'dalam_maks': round(h - zs[0], 2), 'luas_m2': round(a)})
        fitur.append({'type': 'Feature', 'properties': {'id': f'G{k:03d}', 't': len(tk) - 1, 'dalam': round(h - zs[0], 2)}, 'geometry': mapping(g)})
    full = ke4326(shape(next(g for g, v in features.shapes((L == k).astype(np.uint8), mask=(L == k), transform=T) if v == 1)))
    c = full.representative_point(); b = full.bounds
    kelas_das = np.bincount(kel[dm], minlength=6) / max(1, dm.sum())
    out.append({'id': f'G{k:03d}', 'lon': round(c.x, 6), 'lat': round(c.y, 6), 'bbox': [round(v, 6) for v in b],
                'volume_m3': round(vmax), 'luas_m2': round(float(m.sum() * PIX)), 'z_dasar': round(float(zs[0]), 2), 'z_limpas': round(spill, 2),
                'dalam_maks': round(spill - float(zs[0]), 2), 'das_m2': round(A_das), 'C': round(C, 3),
                'terbangun_das_pct': round(100 * float(kelas_das[4] + kelas_das[5]), 1), 'tingkat': tk})
def bulat(o):
    if isinstance(o, float): return round(o, 6)
    if isinstance(o, (list, tuple)): return [bulat(v) for v in o]
    if isinstance(o, dict): return {k: bulat(v) for k, v in o.items()}
    return o
hasil = {'meta': {'sumber': 'DTM KIPP 2 m + tutupan lahan v5', 'metode': 'priority-flood (isi cekungan) + DAS berlabel + kurva muka air-volume (bak mandi)',
                  'tingkat_isi': TINGKAT, 'C_kelas': {'vegetasi': 0.25, 'air': 1.0, 'lahan_terbuka': 0.45, 'terbangun': 0.85, 'jalan': 0.9},
                  'syarat_cekungan': 'luas >= 200 m2, dalam >= 0.3 m, volume >= 50 m3', 'luas_aoi_m2': round(float((~nod).sum() * PIX)),
                  'das_keluar_aoi_m2': round(float((das == 0).sum() * PIX))},
         'cekungan': out, 'genangan': {'type': 'FeatureCollection', 'features': bulat(fitur)}}
json.dump(hasil, open(OUT, 'w'), separators=(',', ':'))
print('selesai', len(out), file=sys.stderr)
