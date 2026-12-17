# Digital Twin KIPP IKN

Web digital twin Kawasan Inti Pusat Pemerintahan (KIPP) IKN berbasis CesiumJS (tanpa Cesium ion).
Final project mata kuliah Digital Twin, Teknik Geodesi UGM.

Repo private: data DTM & orthophoto dari dosen pengampu, tidak untuk disebarluaskan. Demo dijalankan lokal (lihat di bawah) dan melalui video.

## Isi
- Terrain dari DTM LiDAR (GeoTIFF 2 m, dibaca langsung di browser dengan geotiff.js)
- Orthophoto, hillshade, slope (XYZ tiles), kontur, batas AOI
- 174 bangunan LOD1: tapak © OpenStreetMap contributors, tinggi = median nDSM (DSM − DTM)
- Data lingkungan real-time: Open-Meteo (cuaca, kualitas udara) dan OpenWeatherMap, auto-refresh
- Dashboard: lapisan data, cari bangunan, label kompleks, klik-zoom + detail, kompas, zoom, extent, ukur jarak, 2D/3D, skala & koordinat (EPSG:4326, UTM 50S)

## Menjalankan lokal
```
python -m http.server 8000
```
lalu buka http://localhost:8000

## Struktur
- `index.html`, `style.css`: tampilan
- `config.js`: path data, layer, API key, nama manual
- `app.js`: viewer, terrain DTM, layer, bangunan
- `api.js`: integrasi API lingkungan
- `label.js`: label bangunan & panel detail
- `ui.js`: kontrol peta
- `utm.js`: konversi UTM zona 50S
- `data/`, `hasil_3d/`: data

## Atribusi
Peta dasar & tapak bangunan © OpenStreetMap contributors (ODbL) · CesiumJS (Apache 2.0) · geotiff.js (MIT) ·
Open-Meteo (CC BY 4.0) · OpenWeatherMap.
