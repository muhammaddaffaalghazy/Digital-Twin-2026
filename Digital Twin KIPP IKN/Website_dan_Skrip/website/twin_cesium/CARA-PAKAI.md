# Digital Twin KIPP IKN: CesiumJS lokal (tanpa Cesium ion)

Struktur folder:
```
web/
  index.html  style.css  config.js  utm.js  app.js  api.js
  hasil_3d/bangunan_lod1_4326.geojson      ← sudah ada (174 bangunan)
  data/aoi.geojson                         ← sudah ada
  data/dtm_2m.tif                          ← KAMU BUAT (langkah 1)
  data/ortho_tiles/{z}/{x}/{y}.jpg         ← KAMU BUAT (langkah 2)
  data/hillshade_tiles/…, data/slope_tiles/…  ← opsional (langkah 3)
  data/kontur.geojson                      ← opsional (langkah 4)
```
Layer yang file-nya belum ada otomatis dilewati (checkbox abu-abu), jadi halaman tetap bisa dibuka kapan saja.

## 1. DTM untuk terrain → `data/dtm_2m.tif`
Terrain dibaca langsung dari GeoTIFF oleh browser, jadi resolusinya harus diperkecil supaya ringan (~10 MB).
- **QGIS:** Raster → Projections → **Warp (Reproject)**
  - Input: `dtm.tif`, Target CRS: **EPSG:32750**, Resampling: **Bilinear**
  - Nodata for output bands: `-9999`
  - Output file resolution: **2**
  - (Advanced) Output data type: **Float32**
  - Simpan: `web/data/dtm_2m.tif`
- Atau Global Mapper: Export Elevation Grid → GeoTIFF, 32-bit float, sample spacing 2 m, crop AOI.

## 2. Ortho → XYZ tiles `data/ortho_tiles/`
- QGIS: **sembunyikan semua layer kecuali ortho** (tool ini merender semua layer yang terlihat).
- Processing Toolbox → **Generate XYZ tiles (Directory)**
  - Extent: dari layer AOI
  - Minimum zoom **12**, Maximum zoom **19** (≈0,3 m/piksel; 20 ≈ 0,15 m tapi 4× lebih banyak file)
  - Tile format: **JPG**, quality 80; "Use inverted tile Y axis (TMS)" **tidak** dicentang
  - Output directory: `web/data/ortho_tiles`
- Perkiraan: ribuan file kecil, puluhan MB (Medium confidence), dan butuh beberapa menit.

## 3. (Opsional) Hillshade & slope → XYZ tiles
Sama seperti langkah 2: tampilkan hanya hillshade (atau slope dengan pewarnaan), format **PNG**, max zoom **17**, output `web/data/hillshade_tiles` dan `web/data/slope_tiles`.

## 4. (Opsional) Kontur → `data/kontur.geojson`
Load kontur (shp/dxf dari Global Mapper) di QGIS → Export → Save Features As → **GeoJSON** (CRS boleh EPSG:4326 atau tetap EPSG:32750; keduanya didukung). Kalau file > 20 MB, Simplify dulu (toleransi 0,5 m).

## 5. Tahap D: API
- **Open-Meteo** (cuaca + kualitas udara): tanpa API key, langsung jalan.
- **TomTom Traffic Flow**: daftar di developer.tomtom.com, buat API key, tempel di `config.js` → `tomtomKey`.
  Ganti `tomtomTitik` dengan koordinat **di atas jalan utama** (klik kanan di Google Maps → salin koordinat). Kalau titik bukan di jalan, TomTom membalas HTTP 400.
  Batas kuota gratis TomTom: perlu verifikasi di dashboard akunmu.
- Interval auto-refresh di `config.js` (cuaca 15 mnt, udara 60 mnt, trafik 5 mnt).
- Indikator 3D: label melayang di pusat AOI (warna titik = kategori AQI), panah angin cyan (arah tiupan, panjang ∝ kecepatan), ruas jalan TomTom berwarna (hijau/kuning/merah).

## 6. Jalankan
```
cd "...\web"
python -m http.server 8000
```
Buka http://localhost:8000. Jangan dobel-klik index.html.
Status pemuatan layer muncul di kotak kiri bawah; error detail di F12 → Console.

## Catatan & keterbatasan
- Peta dasar: OpenStreetMap (tanpa token). Atribusi © OpenStreetMap contributors.
- Datum vertikal DTM belum diverifikasi. Karena terrain dan bangunan sama-sama dari DTM/nDSM sendiri (bangunan relatif tanah), posisi relatif keduanya tetap benar; yang belum pasti hanya nilai elevasi absolutnya.
- Di luar AOI, terrain diisi elevasi terendah DTM (datar).
- Kode sudah dicek sintaksnya dan konversi UTM-nya sudah diuji (cocok dengan pyproj), tapi belum dijalankan di browser oleh pembuatnya. Laporkan error dari Console.
