# Tutupan lahan 25 cm: cara pakai

## 0. Siapkan environment (sekali saja)
Buka Anaconda Prompt / OSGeo4W Shell:
```
conda create -n tl -c conda-forge python=3.11 rasterio shapely scipy pyproj numpy
conda activate tl
```

## 1. Buat ortho GeoTIFF 25 cm (kalau belum ada)
Syarat: 3 band RGB, CRS EPSG:32750, resolusi 0,25 m, dipotong ke AOI.

**Cara QGIS (GUI):** Raster ▸ Projections ▸ Warp (Reproject)
- Input: ortho asli dari dosen (ECW/TIF/JP2)
- Target CRS: EPSG:32750
- Resampling: Average (kalau sumber lebih halus dari 25 cm) atau Bilinear
- Output resolution: 0.25
- Additional creation options: `COMPRESS=JPEG|PHOTOMETRIC=YCBCR|JPEG_QUALITY=90|TILED=YES|BIGTIFF=IF_SAFER`
- (opsional) potong pakai Raster ▸ Extraction ▸ Clip Raster by Mask Layer dengan aoi.geojson

**Cara command line (OSGeo4W Shell), lebih cepat:**
```
gdalwarp -t_srs EPSG:32750 -tr 0.25 0.25 -tap -r average ^
  -cutline aoi.geojson -crop_to_cutline -dstalpha ^
  ortho_asli.ecw ortho_tmp.tif

gdal_translate -b 1 -b 2 -b 3 -co COMPRESS=JPEG -co PHOTOMETRIC=YCBCR ^
  -co JPEG_QUALITY=90 -co TILED=YES -co BIGTIFF=IF_SAFER ^
  ortho_tmp.tif ortho_25cm.tif

gdaladdo -r average ortho_25cm.tif 2 4 8 16 32
```
Band alpha dibuang di langkah kedua karena JPEG tidak bisa menyimpan 4 band RGBA. Area di luar AOI jadi hitam (0,0,0), dan script tetap memakai AOI untuk memotongnya.
Perkiraan ukuran untuk AOI ±3,4 × 3 km: ±485 MB tanpa kompresi, ±40–80 MB dengan JPEG (perkiraan, belum dicek).

Kalau ortho dari dosen sudah 25 cm dan sudah UTM 50S, cukup `gdal_translate` (langkah kedua) saja.

## 2. Jalankan klasifikasi
```
python tutupan_lahan.py --ortho ortho_25cm.tif --ndsm NDSM.tif ^
  --bangunan bangunan_semua_32750.geojson --aoi aoi.geojson ^
  --cekungan cekungan.geojson --out hasil_tutupan
```
Hasil di `hasil_tutupan/`:
- `tutupan_lahan.tif`: raster kelas 25 cm dengan palet warna. Buka di QGIS untuk dicek.
- `tutupan_lahan.geojson`: poligon yang sudah dihaluskan (EPSG:4326), untuk web.
- `sampel_akurasi.csv`: titik uji acak terstratifikasi.
- `ringkasan.txt`: luas per kelas.

Kelas: 1 Vegetasi · 2 Tubuh air · 3 Lahan terbuka · 4 Terbangun.

## 3. Tuning (wajib, karena ambang default belum diuji di ortho asli)
Overlay `tutupan_lahan.tif` di atas ortho di QGIS, lalu:
| Gejala | Ubah |
|---|---|
| Rumput/semak tidak masuk vegetasi | turunkan `--exg` (default 0.06), misal 0.04 |
| Tanah kemerahan masuk vegetasi | naikkan `--exg` ke 0.08–0.10 |
| Pohon terlewat | turunkan `--veg-tinggi` (default 1.5 m) |
| Aspal/bayangan masuk "air" | turunkan `--air-gelap`, atau jangan pakai `--cekungan` |
| Poligon terlalu "keriting" | naikkan `--mayoritas` (9 → 15) atau `--sieve-m2` (25 → 50) |
| GeoJSON terlalu besar (>50 MB) | naikkan `--simplify` (0.5 → 1.0) |

Untuk tes cepat, potong ortho kecil dulu di QGIS, jangan langsung seluruh AOI.

## 4. Uji akurasi (untuk laporan)
1. Buka `sampel_akurasi.csv` di QGIS sebagai titik (X=lon, Y=lat, EPSG:4326) di atas ortho.
2. Isi kolom `kelas_benar` (1–4) dengan interpretasi visual, tanpa melihat `kelas_prediksi` dulu supaya tidak bias.
3. Lalu jalankan:
```
python tutupan_lahan.py --akurasi sampel_akurasi.csv
```
Keluarannya matriks konfusi, producer's/user's accuracy, overall accuracy, dan Kappa.

## Batasan metode (tulis di laporan)
- Ini klasifikasi berbasis aturan (ExG + nDSM + footprint), bukan machine learning. Bayangan gedung dan atap hijau bisa salah kelas.
- "Terbangun" hanya dari footprint 174 bangunan. Jalan aspal masuk "lahan terbuka" kecuali kamu menambah kelas jalan (misal dari OSM).
- Air hanya dicari di dalam cekungan DTM (kalau `--cekungan` dipakai). Kolam di luar cekungan tidak terdeteksi.
