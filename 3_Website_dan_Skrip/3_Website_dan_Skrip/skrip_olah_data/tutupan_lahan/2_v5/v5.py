import numpy as np, json, sys
TEX = float(sys.argv[1]); SAT = float(sys.argv[2]); DATAR = float(sys.argv[3]); R_DISK = int(sys.argv[4]); ELONG = float(sys.argv[5]); HALAMAN = float(sys.argv[6]); TEX2 = float(sys.argv[8]) if len(sys.argv) > 8 else 16
from scipy import ndimage as n_
from rasterio import features
from rasterio.transform import Affine
from shapely.geometry import shape
d = np.load('stack.npz'); rgb = d['rgb']; fr = d['fr']; nd = np.nan_to_num(d['nd']); dep = np.nan_to_num(d['dep'])
T = Affine(*d['T']); H, W = nd.shape
R, G, B = rgb; mx = rgb.max(0); mn = rgb.min(0); valid = (mx > 3) & (fr[0] < 0.5)
S = (mx - mn) / np.maximum(mx, 1); V = mx
exg = n_.uniform_filter((2 * G - R - B) / np.maximum(R + G + B, 1), 3)
m = n_.uniform_filter(V, 5); tex = np.sqrt(np.maximum(n_.uniform_filter(V * V, 5) - m * m, 0))
sisa = nd - n_.median_filter(nd, 5); kas = np.sqrt(np.maximum(n_.uniform_filter(sisa ** 2, 5), 0))
fp = features.rasterize(((shape(f['geometry']).buffer(0.5), 1) for f in json.load(open('/mnt/project-files/finpro-kipp/tahap-b/bangunan_semua_32750.geojson'))['features']),
                        out_shape=(H, W), transform=T, fill=0, dtype='uint8').astype(bool)
Sm = n_.uniform_filter(S, 3)
abu = (Sm < SAT) & (V > 75) & (exg < 0.035) & ~fp
# perkerasan di permukaan tanah, + jalan layang (tinggi, mulus, sempit)
paved = abu & (nd < 1.5)
lay = abu & (nd >= 1.5) & (kas < 0.35)
lab, nl = n_.label(lay)
if nl:
    lebar = n_.maximum(n_.distance_transform_edt(lay), lab, np.arange(1, nl + 1))
    paved |= np.isin(lab, 1 + np.nonzero(lebar <= 9)[0])
paved = n_.binary_opening(paved, iterations=1)
# --- v4: pisahkan JALAN (linier) dari PERKERASAN LUAS (plaza, parkir, halaman, lahan konstruksi -> lahan terbangun)
yy, xx = np.mgrid[-R_DISK:R_DISK + 1, -R_DISK:R_DISK + 1]; disk = (xx * xx + yy * yy) <= R_DISK * R_DISK
inti = n_.binary_opening(paved, structure=disk)            # bagian yang lebarnya > 2*R_DISK m
lab, nl = n_.label(inti); jalan_lebar = np.zeros_like(inti)
if nl:
    idx = np.arange(1, nl + 1); A = n_.sum(inti, lab, idx); Rm = n_.maximum(n_.distance_transform_edt(inti), lab, idx)
    memanjang = A / np.maximum(4 * Rm * Rm, 1) > ELONG       # inti yang sangat memanjang = jalan raya lebar
    jalan_lebar = np.isin(lab, idx[memanjang])
jalan = (paved & ~inti) | jalan_lebar
lab, nl = n_.label(jalan)
if nl:
    idx = np.arange(1, nl + 1); A = n_.sum(jalan, lab, idx); Rm = n_.maximum(n_.distance_transform_edt(jalan), lab, idx)
    jalan = np.isin(lab, idx[(A >= 400) & (A / np.maximum(4 * Rm * Rm, 1) > ELONG)])
# v5: jalan utama dari OSM (buffer selebar badan jalan); deteksi ortho hanya mengisi jalan yang belum ada di OSM
osm = features.rasterize(((shape(f['geometry']), 1) for f in json.load(open('jalan_osm_32750.geojson'))['features']),
                         out_shape=(H, W), transform=T, fill=0, dtype='uint8', all_touched=False).astype(bool)
# sisa jalan hasil deteksi ortho yang tidak tertutup buffer OSM (jalur samping, jalan yg belum dipetakan) tetap jalan
sisa = jalan & ~osm
lab, nl = n_.label(sisa)
if nl:
    idx = np.arange(1, nl + 1); A = n_.sum(sisa, lab, idx)
    tambahan = np.isin(lab, idx[A >= 300])
else: tambahan = np.zeros_like(jalan)
# jalur pedestrian/footway/path OSM: hanya dihitung jalan bila di ortho memang berupa perkerasan
kecil = features.rasterize(((shape(f['geometry']), 1) for f in json.load(open('jalan_kecil_osm_32750.geojson'))['features']),
                           out_shape=(H, W), transform=T, fill=0, dtype='uint8').astype(bool) & paved
plaza = paved & ~osm & ~tambahan & ~kecil
jalan = (osm | tambahan | kecil) & ~fp
paved = jalan
# air: hasil v2 + kolam/waduk. Permukaan air: sangat halus di ortho, rendah, DTM datar, rona hijau-kebiruan (B >= R)
dtm = d['dtm'].copy(); dtm[(dtm < -100) | (dtm > 5000)] = np.nan; dz = np.nan_to_num(dtm, nan=0)
mz = n_.uniform_filter(dz, 7); datar = np.sqrt(np.maximum(n_.uniform_filter(dz * dz, 7) - mz * mz, 0)) < DATAR
texs = n_.uniform_filter(tex, 5)
kand = (texs < TEX) & (n_.uniform_filter(B, 5) >= 0.92 * n_.uniform_filter(R, 5)) & (n_.uniform_filter(G, 5) > n_.uniform_filter(R, 5)) & datar & ~fp
air = (fr[2] > 0.5) | kand
air = n_.binary_closing(n_.binary_opening(air, iterations=2), iterations=3)
lab, nl = n_.label(air); luas = n_.sum(air, lab, np.arange(1, nl + 1)); air = np.isin(lab, 1 + np.nonzero(luas >= 150)[0])
air = n_.binary_fill_holes(air) & ~paved
# v4: tumbuhkan air dari benih ke piksel sekitar yang mirip air (di cekungan atau dekat benih, halus, rona hijau-kebiruan)
Bm, Rm_, Gm = n_.uniform_filter(B, 5), n_.uniform_filter(R, 5), n_.uniform_filter(G, 5)
mirip = (texs < TEX2) & (Bm >= np.where(dep > 1.0, 0.75, 0.88) * Rm_) & (Gm >= 1.04 * Rm_) & (Sm > 0.08) & ~plaza & ~fp & (nd < 2.5) & ((dep > 0.3) | n_.binary_dilation(air, iterations=25))
halus = (((texs < 6) & (Bm >= 0.85 * Rm_) & (Gm >= 1.04 * Rm_)) | ((dep > 1.0) & (texs < 9) & (Bm >= 0.75 * Rm_) & (Gm >= 1.02 * Rm_))) & (nd < 0.8) & datar & (Sm > 0.06) & ~plaza & ~fp   # kolam pucat/berlumut; dasar cekungan dalam yang datar & halus
lab, nl = n_.label(n_.binary_opening(halus, iterations=2)); ls_ = n_.sum(halus, lab, np.arange(1, nl + 1)); halus = np.isin(lab, 1 + np.nonzero(ls_ >= 200)[0])
benih = air | halus | (mirip & (dep > 0.5) & (texs < TEX))
air2 = n_.binary_propagation(benih, mask=mirip | air | halus)
air2 = n_.binary_closing(n_.binary_opening(air2, iterations=2), iterations=3)
lab, nl = n_.label(air2); luas = n_.sum(air2, lab, np.arange(1, nl + 1)); air = n_.binary_fill_holes(np.isin(lab, 1 + np.nonzero(luas >= 150)[0])) & ~paved
# bangunan: footprint OSM + kandidat v2 yang kompak & tidak hijau
kb = (fr[4] > 0.5) & ~paved & ~air
lab, nl = n_.label(kb)
if nl:
    idx = np.arange(1, nl + 1); luas = n_.sum(kb, lab, idx); eg = n_.mean(exg, lab, idx); kk = n_.mean(kas, lab, idx)
    vv = n_.mean(V, lab, idx); hh = n_.mean(nd, lab, idx)
    kb = np.isin(lab, idx[(luas >= 60) & (eg < 0.02) & (kk < 0.4) & (vv > 95) & (hh > 2.5)])
bang = fp | kb
# lahan terbangun = bangunan + plaza/halaman/parkir/lahan konstruksi di sekitar bangunan (bukan vegetasi, bukan air)
dekat = n_.distance_transform_edt(~bang) <= HALAMAN
veg_p = n_.gaussian_filter(fr[1], 2) > 0.5
terbangun = bang | ((plaza | (dekat & ~veg_p)) & ~air & ~paved)
# kelas dasar vegetasi vs terbuka dari probabilitas v2 yang dihaluskan
oh = np.zeros((6, H, W), 'f4')
oh[1] = fr[1]; oh[3] = fr[3] + fr[4] * ~bang + fr[2] * ~air
oh[2] = air * 1.0; oh[4] = terbangun * 1.0; oh[5] = paved * 1.0
oh[1][air | terbangun | paved] = 0; oh[3][air | terbangun | paved] = 0
sig = {1: 3.0, 2: 1.5, 3: 3.0, 4: 2.0, 5: 1.0}; bob = {1: 1.0, 2: 1.3, 3: 1.0, 4: 1.6, 5: 1.3}
for c in sig: oh[c] = n_.gaussian_filter(oh[c], sig[c]) * bob[c]
k = oh[1:].argmax(0).astype('u1') + 1
k[~valid] = 0
# sieve: buang patch kecil (gabung ke tetangga dominan)
from rasterio.features import sieve
k = sieve(k, size=120, connectivity=8)
k[~valid] = 0
np.save(sys.argv[7], k)
L = {c: (k == c).sum() / 1e4 for c in range(1, 6)}
print({c: round(v, 1) for c, v in L.items()}, 'terbangun total', round(L[4] + L[5], 1))
