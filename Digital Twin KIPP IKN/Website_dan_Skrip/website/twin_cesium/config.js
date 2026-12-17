// ======================= KONFIGURASI =======================
// Semua path relatif terhadap folder web/ ini. Layer yang file-nya belum ada otomatis dilewati.
const CONFIG = {
  pusat: { lon: 116.70920, lat: -0.97261 },            // pusat AOI (dihitung dari aoi_crop.shp)
  aoiRect: [116.69593, -0.98809, 116.72246, -0.95712], // [barat, selatan, timur, utara]

  // Terrain dari DTM: GeoTIFF Float32, EPSG:32750, resolusi 2 m (lihat CARA-PAKAI.md)
  dtm: 'data/dtm_2m.tif',
  terrainExaggeration: 1.0,
  dtmMinValid: -50,      // elevasi < nilai ini dianggap nodata (tepi −9999 tercampur saat resampling)
  dtmFadeMeter: 800,     // di luar DTM, terrain melandai ke elevasi median sejauh ini (m)

  // Ortho & overlay raster: XYZ tiles dari QGIS "Generate XYZ tiles (Directory)"
  rasters: [
    { nama: 'Orthophoto', url: 'data/ortho_tiles/{z}/{x}/{y}.jpg', maxZoom: 19, alpha: 1.0, tampil: true,
      warnaTransparan: '#ffffff', ambangTransparan: 0.03 },  // isian luar AOI pada ortho berwarna putih → transparan
    { nama: 'Hillshade',  url: 'data/hillshade_tiles/{z}/{x}/{y}.png', maxZoom: 17, alpha: 0.55, tampil: false,
      warnaTransparan: '#ffffff', ambangTransparan: 0.02 },
    { nama: 'Slope',      url: 'data/slope_tiles/{z}/{x}/{y}.png', maxZoom: 17, alpha: 0.6, tampil: false,
      warnaTransparan: '#ffffff', ambangTransparan: 0.02 },
  ],

  // Vektor GeoJSON (boleh EPSG:4326 atau EPSG:32750)
  vektor: [
    { nama: 'Batas AOI',  url: 'data/aoi.geojson',    warna: '#98e8a0', tebal: 3, tampil: true },
    { nama: 'Kontur 5 m', url: 'data/kontur.geojson', warna: '#35673e', tebal: 1.5, tampil: false },
  ],

  bangunan: 'hasil_3d/bangunan_lod1_4326.geojson',
  opasitasBangunan: 1.0,   // 0–1; 1 = padat

  // ---- Nama manual (menimpa nama OSM / otomatis) ----
  // Kunci = ID bangunan (B…) atau ID kompleks (K…, lihat hasil_3d/kompleks_daftar.csv).
  // Isi hanya nama yang sudah kamu cocokkan (koordinat/bentuk) dengan sumber lain; sumbernya ikut tampil di panel info.
  namaManual: {
    B179: { nama: 'RS Kemenkes', sumber: 'dicocokkan dgn peta pembanding (±20 m), perlu verifikasi' },
    // K06: { nama: 'Rumah Jabatan Menteri', sumber: '...' },
    // K01: { nama: 'Rusun ASN 1', sumber: '...' },
  },
  tampilLod2: false,       // LOD2 ditunda; true = tombol LOD2 aktif (butuh hasil_3d/models_lod2.json)
  labelJarakMaks: 4000,    // label bangunan tunggal disembunyikan jika kamera lebih jauh dari ini (m)

  // ---- Tahap E: monitoring & analisis ----
  monitor: {
    cekungan: 'data/cekungan.geojson',   // hasil scripts/cekungan_dtm.py
    intervalPerJamMenit: 30,             // data hujan/suhu/PM2.5 per jam (Open-Meteo)
  },

  // ---- Tahap D: API ----
  api: {
    intervalCuacaMenit: 15,     // Open-Meteo memperbarui data 'current' tiap 15 menit
    intervalUdaraMenit: 60,     // kualitas udara Open-Meteo per jam
    // Sumber 3: OpenWeatherMap (cuaca + polusi udara). Daftar gratis di openweathermap.org → API keys.
    // Key baru bisa butuh beberapa menit–2 jam sampai aktif (HTTP 401 sementara).
    owmKey: '863081199bfd119236f8f37aa83f3998',
    intervalOwmMenit: 10,
    // TomTom dimatikan: ruas jalan di KIPP belum tercakup Traffic Flow (HTTP 400, uji 3 Des 2026)
    tomtomAktif: false,
    tomtomKey: '0kNbQYdLXnDaM9VGETR2uG9L3ULSRmp4',   // dipakai Analisis Rute (TomTom Routing API). JANGAN dibagikan publik.
    tomtomTitik: { lat: -1.2654, lon: 116.8312, nama: 'Balikpapan, kota terdekat' },
    intervalTrafikMenit: 5,
  },
};
