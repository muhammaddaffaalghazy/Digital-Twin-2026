// alat_kipp.js: ALAT PETA bersama untuk versi MapLibre (Peta) dan Cesium (Twin), supaya tampilan & perilaku identik.
// Isi: Sensor (live) · Bandingkan Citra · Seri Waktu (Open-Meteo) · Analisis Area · Pengukuran,
//      plus logo, daftar label wilayah (OSM), warna per jenis bangunan, dan legenda gabungan.
// Bagian yang bergantung mesin peta (gambar garis, klik, penanda, belah layar, kamera) disediakan lewat "adapter".
(function () {
  'use strict';
  const AK = window.AlatKIPP = {};

  // ======================= LOGO =======================
  AK.LOGO_SVG = `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Logo Digital Twin KIPP">
    <defs><linearGradient id="gKipp" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2f8f5b"/><stop offset="1" stop-color="#174d31"/></linearGradient></defs>
    <rect width="64" height="64" rx="16" fill="url(#gKipp)"/>
    <path d="M8 47c9-7 39-7 48 0" stroke="#a7dcbc" stroke-width="2.6" fill="none" stroke-linecap="round"/>
    <path d="M14 54c7-5 29-5 36 0" stroke="#a7dcbc" stroke-width="2.2" fill="none" stroke-linecap="round" opacity=".6"/>
    <rect x="17" y="27" width="8" height="16" rx="1.6" fill="#fff" opacity=".9"/>
    <rect x="28" y="16" width="8.5" height="27" rx="1.6" fill="#fff"/>
    <rect x="39.5" y="23" width="8" height="20" rx="1.6" fill="#fff" opacity=".8"/>
    <path d="M32.2 5.5a4.3 4.3 0 0 0-4.3 4.3c0 3.2 4.3 7.4 4.3 7.4s4.3-4.2 4.3-7.4a4.3 4.3 0 0 0-4.3-4.3z" fill="#f2c14e"/>
    <circle cx="32.2" cy="9.8" r="1.5" fill="#174d31"/></svg>`;
  AK.pasangLogo = function () {
    document.querySelectorAll('.logo-dt').forEach(el => {
      el.innerHTML = AK.LOGO_SVG; el.style.background = 'none'; el.style.padding = '0';
      const s = el.querySelector('svg'); s.style.width = '100%'; s.style.height = '100%'; s.style.display = 'block';
    });
    let ln = document.querySelector('link[rel="icon"]');
    if (!ln) { ln = document.createElement('link'); ln.rel = 'icon'; document.head.appendChild(ln); }
    ln.type = 'image/svg+xml'; ln.href = 'data:image/svg+xml,' + encodeURIComponent(AK.LOGO_SVG.replace('id="gKipp"', 'id="g"').replace('url(#gKipp)', 'url(#g)'));
  };

  // ======================= LABEL WILAYAH (nama kawasan dari OpenStreetMap, titik tengah area) =======================
  // tipe: kota | kawasan | air | tengara. Koordinat = titik tengah objek OSM (Overpass, 11 Des 2026), © OpenStreetMap contributors
  AK.WILAYAH = [
    ['Nusantara', 116.70920, -0.97261, 'kota'],
    ['Plaza Seremoni', 116.70069, -0.96382, 'kawasan'], ['Plaza Sipil', 116.70322, -0.96762, 'kawasan'],
    ['Plaza Bhinneka Tunggal Ika', 116.70665, -0.97064, 'kawasan'], ['Taman Kusuma Bangsa', 116.70330, -0.96684, 'kawasan'],
    ['Kompleks Kemenko 1', 116.70095, -0.96190, 'kawasan'], ['Kompleks Kemenko 2', 116.70276, -0.96381, 'kawasan'],
    ['Kompleks Kemenko 3', 116.69849, -0.96376, 'kawasan'], ['Kompleks Kemenko 4', 116.69994, -0.96607, 'kawasan'],
    ['East Residence', 116.70347, -0.97376, 'kawasan'], ['West Residence', 116.70056, -0.97646, 'kawasan'],
    ['Istana Wakil Presiden', 116.70472, -0.97698, 'kawasan'], ['Pakuwon Nusantara', 116.70940, -0.97166, 'kawasan'],
    ['Hunian ASN 1 Precinct Core', 116.70826, -0.96769, 'kawasan'], ['Rusun ASN 2', 116.70013, -0.97189, 'kawasan'],
    ['Rusun ASN 4', 116.69979, -0.97373, 'kawasan'], ['Distrik Rumah Tapak', 116.70181, -0.97472, 'kawasan'],
    ['RS Kemenkes Nusantara', 116.70390, -0.97037, 'kawasan'], ['RS Hermina', 116.71308, -0.97106, 'kawasan'],
    ['TPST IKN', 116.70728, -0.98617, 'kawasan'], ['IPAL IKN', 116.70797, -0.98475, 'kawasan'],
    ['Nusantara Park', 116.70169, -0.96382, 'kawasan'], ['Sekretariat Wakil Presiden', 116.70385, -0.97631, 'kawasan'],
    ['Embung C', 116.70018, -0.97319, 'air'], ['Embung Bank Indonesia', 116.70411, -0.96224, 'air'],
    ['Embung MBH', 116.69741, -0.96654, 'air'], ['Istana Garuda', 116.69670, -0.95872, 'tengara'],
    ['Titik Nol Nusantara', 116.70861, -0.97296, 'tengara']
  ];

  // ======================= CITRA SATELIT TAHUNAN (Copernicus Sentinel-2) =======================
  // Mosaik bebas awan tahunan "Sentinel-2 cloudless" dari EOX (diolah dari data Copernicus Sentinel-2, resolusi 10 m).
  // Tanpa API key. Lisensi 2016: CC BY 4.0; 2018 ke atas: CC BY-NC-SA 4.0 (non-komersial, cocok untuk tugas kuliah).
  AK.CITRA = [2016, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025].map(th => ({
    id: 's2-' + th, tahun: th, nama: 'Sentinel-2 ' + th,
    url: `https://tiles.maps.eox.at/wmts/1.0.0/${th === 2016 ? 's2cloudless' : 's2cloudless-' + th}_3857/default/g/{z}/{y}/{x}.jpg`,
    atribusi: `Sentinel-2 cloudless ${th} – s2maps.eu oleh EOX IT Services GmbH (berisi data Copernicus Sentinel termodifikasi ${th})`
  }));
  AK.citra = id => AK.CITRA.find(c => c.id === id);
  AK.BATAS_AOI = [116.695933, -0.98809, 116.722459, -0.957119];   // [barat, selatan, timur, utara] dari metadata tutupan

  // ======================= GABUNG LABEL BERNOMOR =======================
  // "Kompleks Kemenko 1..4" -> satu label "Kompleks Kemenko" di titik tengahnya (seperti Naraga).
  const AKHIR_NOMOR = /\s+(\d+[A-Za-z]?|[A-Z])$/;
  AK.gabungLabel = function (daftar, opsi = {}) {   // daftar: [{nama, lon, lat, ...}]
    const grup = new Map(), hasil = [];
    for (const d of daftar) {
      const kunci = opsi.kunci ? opsi.kunci(d) : (AKHIR_NOMOR.test(d.nama) ? d.nama.replace(AKHIR_NOMOR, '').trim() : null);
      if (!kunci) { hasil.push(d); continue; }
      if (!grup.has(kunci)) grup.set(kunci, []); grup.get(kunci).push(d);
    }
    for (const [kunci, g] of grup) {
      if (g.length < 2) { hasil.push(...g); continue; }
      const lon = g.reduce((s, d) => s + d.lon, 0) / g.length, lat = g.reduce((s, d) => s + d.lat, 0) / g.length;
      hasil.push({ ...g[0], nama: opsi.nama ? opsi.nama(kunci, g) : kunci, lon, lat, jumlah: g.length, tinggi: Math.max(...g.map(d => d.tinggi || 0)) });
    }
    return hasil;
  };
  AK.wilayahGabung = () => AK.gabungLabel(AK.WILAYAH.map(([nama, lon, lat, tipe]) => ({ nama, lon, lat, tipe })),
    { kunci: d => d.tipe === 'kawasan' && AKHIR_NOMOR.test(d.nama) ? d.nama.replace(AKHIR_NOMOR, '').trim() : null });
  // label nama bangunan: bangunan bernama asli; yang namanya hanya beda nomor (ASN 2 Tower 1..8, Tower A..E) jadi satu label kompleks
  AK.labelBangunan = function (daftar) {   // daftar: [{nama, lon, lat, tinggi, kompleks}]
    return AK.gabungLabel(daftar, {
      kunci: d => AKHIR_NOMOR.test(d.nama) ? (d.kompleks || d.nama.replace(AKHIR_NOMOR, '').trim()) : null,
      nama: (k, g) => k
    });
  };
  // gaya label (sama untuk MapLibre & Cesium): teks polos + halo putih seperti Naraga
  AK.GAYA_LABEL = {
    kota: { ukuran: 17, warna: '#1f2937', tebal: 600 },
    kawasan: { ukuran: 12, warna: '#374151', tebal: 500 },
    tengara: { ukuran: 12, warna: '#111827', tebal: 600 },
    air: { ukuran: 12, warna: '#3b6fa0', tebal: 500, miring: true },
    bangunan: { ukuran: 11.5, warna: '#3f2d1f', tebal: 600 }
  };

  // ======================= TINGKAT DETAIL (LOD1 / LOD2) =======================
  // LOD2 = model 3D SketchUp (hasil_3d/lod2_model/models_lod2.json) yang menggantikan blok LOD1 di tapak yang sama.
  AK.LOD2_JSON = 'hasil_3d/lod2_model/models_lod2.json';
  AK.WARNA_LOD2 = '#c49a80';   // = warna blok LOD1 (kelas "Lahan terbangun")
  // versi lebih terang dari suatu warna (sorot saat kursor di atas bangunan, gaya Naraga)
  AK.terang = (hex, f = 0.42) => { const n = parseInt(hex.slice(1), 16), c = k => Math.round(((n >> k) & 255) + (255 - ((n >> k) & 255)) * f);
    return '#' + [16, 8, 0].map(k => c(k).toString(16).padStart(2, '0')).join(''); };
  // kunci kelompok sorot: bangunan yang digabung ke satu fasilitas ikut menyala bersama
  AK.kunciHover = p => (p && (p.fasilitas || p.id)) || null;
  AK.warnaLod2 = jenis => (window.warnaPerJenis ? AK.warnaJenis(jenis) : AK.WARNA_LOD2);
  AK.muatLod2 = () => AK._lod2 || (AK._lod2 = fetch(AK.LOD2_JSON, { cache: 'no-store' }).then(r => r.ok ? r.json() : []).catch(() => []));
  AK.lod = 2;
  AK.pasangLod = function (terapkan, daftar) {
    const ov = document.getElementById('overlayKiri'); if (!ov || document.getElementById('akLod')) return;
    const k = document.createElement('div'); k.className = 'ak-lodbar'; k.id = 'akLod';
    const nModel = new Set(daftar.map(d => d.model)).size, nGanti = new Set(daftar.flatMap(d => d.ganti)).size;
    const ket = { 1: 'Semua bangunan sebagai blok LOD1 (tapak OSM × tinggi nDSM)', 2: `${nModel} model LOD2 menggantikan ${nGanti} blok LOD1; bangunan lain tetap LOD1`, 3: 'LOD3 belum tersedia', 4: 'LOD4 belum tersedia' };
    const render = () => {
      k.innerHTML = [1, 2, 3, 4].map(n => `<button data-lod="${n}" class="${AK.lod === n ? 'aktif' : ''}" ${n > 2 ? 'disabled' : ''} title="${ket[n]}">LOD ${n}</button>`).join('');
      k.querySelectorAll('button:not([disabled])').forEach(b => b.onclick = () => { AK.lod = +b.dataset.lod; terapkan(AK.lod); render(); });
    };
    render(); ov.appendChild(k);
  };

  // ======================= TOOLTIP BANGUNAN (hover, seperti Naraga) =======================
  let tip = null;
  AK.tooltip = function (x, y, p) {
    if (!tip) { tip = document.createElement('div'); tip.className = 'ak-tip'; document.body.appendChild(tip); }
    if (!p) { tip.style.display = 'none'; return; }
    const nama = AK.namaAsli(p) ? p.nama : (p.kompleks || p.jenis || 'Bangunan');
    tip.innerHTML = `<b>${nama}</b><span>Tinggi ${p.tinggi_m !== undefined ? Number(p.tinggi_m).toFixed(1) : '–'} m · klik untuk detail</span>`;
    tip.style.left = (x + 14) + 'px'; tip.style.top = (y - 34) + 'px'; tip.style.display = 'block';
  };

  // ======================= WARNA PER JENIS BANGUNAN =======================
  AK.WARNA_JENIS = {
    'Pemerintahan': '#d4a24c', 'Hunian': '#e08a6d', 'Komersial': '#a98bd6', 'Kesehatan': '#5fb98f',
    'Pendidikan': '#5f9fd4', 'Ibadah': '#8fbf6a', 'Fasilitas Umum': '#e9a35f', 'Utilitas': '#d9bd45',
    'Parkir': '#9ca3af', 'Struktur/Menara': '#7c8aa0', 'Bangunan Penunjang': '#c9b8a6',
    'Gedung (fungsi belum diketahui)': '#b9aca0', 'Lainnya': '#b9aca0'
  };
  AK.warnaJenis = j => AK.WARNA_JENIS[j] || AK.WARNA_JENIS['Lainnya'];
  AK.htmlLegendaJenis = function (hitung) {
    const urut = Object.entries(hitung).sort((a, b) => b[1] - a[1]);
    return '<div class="ak-leg-sep">JENIS BANGUNAN</div>' + urut.map(([j, n]) =>
      `<div><span style="background:${AK.warnaJenis(j)}"></span>${j === 'Gedung (fungsi belum diketahui)' ? 'Belum diketahui' : j}<em>${n}</em></div>`).join('');
  };
  // nama bangunan yang layak ditampilkan sebagai label: nama asli OSM atau nama manual di config.js
  AK.namaAsli = p => !!p && !!p.nama && (p.nama_sumber === 'OSM name' || !!((CONFIG.namaManual || {})[p.id]));

  // ======================= LEGENDA GABUNGAN =======================
  AK.legendaJenis = '';
  AK.perbaruiLegenda = function () {
    const el = document.getElementById('legend'); if (!el) return;
    el.innerHTML = (window.HTML_LEGENDA_TUTUPAN || '') + (AK.legendaJenis || '') + (sensor.aktif ? `<div class="ak-leg-sep">SENSOR</div>
      <div><span style="background:${WS.udara};border-radius:50%"></span>Kualitas udara</div>
      <div><span style="background:${WS.panas};border-radius:50%"></span>Titik panas (FIRMS)</div>
      <div><span style="background:${WS.gempa};border-radius:50%"></span>Gempa (USGS)</div>` : '')
    + (AK._banjirAktif ? '<div class="ak-leg-sep">KEDALAMAN GENANGAN</div>' + AK.WARNA_DALAM.map(([, w, t]) => `<div><span style="background:${w}"></span>${t}</div>`).join('') : '');
  };

  // ======================= GEOMETRI (bola, setara turf.js) =======================
  const R = 6378137, rad = d => d * Math.PI / 180;
  AK.jarakM = (a, b) => { const dl = rad(b[1] - a[1]), dn = rad(b[0] - a[0]);
    const h = Math.sin(dl / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dn / 2) ** 2; return 2 * 6371008.8 * Math.asin(Math.sqrt(h)); };
  AK.panjangM = (cs, tutup) => { let s = 0; for (let i = 1; i < cs.length; i++) s += AK.jarakM(cs[i - 1], cs[i]); if (tutup && cs.length > 2) s += AK.jarakM(cs.at(-1), cs[0]); return s; };
  AK.luasM2 = cs => { const n = cs.length; if (n < 3) return 0; let a = 0;
    for (let i = 0; i < n; i++) { const p1 = cs[i], p2 = cs[(i + 1) % n], p3 = cs[(i + 2) % n]; a += (rad(p3[0]) - rad(p1[0])) * Math.sin(rad(p2[1])); }
    return Math.abs(a * R * R / 2); };
  AK.dalamPoligon = ([x, y], cs) => { let d = false; for (let i = 0, j = cs.length - 1; i < cs.length; j = i++) { const [xi, yi] = cs[i], [xj, yj] = cs[j];
    if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) d = !d; } return d; };
  const angka = (v, d = 1) => (v === null || v === undefined || !Number.isFinite(+v)) ? '–' : Number(v).toLocaleString('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d });

  // komposisi tutupan lahan di dalam poligon (baca tile tutupan z17, cocokkan warna piksel)
  AK.komposisiTutupan = async function (cs) {
    const mt = await fetch('data/tutupan_tiles/metadata.json', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null);
    if (!mt) return null;
    const VT = '?v=' + Object.values(mt.luas_ha || {}).join('_');
    const warna = Object.entries(mt.warna).map(([k, h]) => [k, parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]);
    const z = 17, n = 2 ** z;
    const tx = lon => (lon + 180) / 360 * n, ty = lat => (1 - Math.log(Math.tan(rad(lat)) + 1 / Math.cos(rad(lat))) / Math.PI) / 2 * n;
    const xs = cs.map(c => tx(c[0])), ys = cs.map(c => ty(c[1])), csT = cs.map((c, i) => [xs[i], ys[i]]);
    const hit = {}; let tot = 0;
    const cv = document.createElement('canvas'); cv.width = cv.height = 256; const cx = cv.getContext('2d', { willReadFrequently: true });
    for (let X = Math.floor(Math.min(...xs)); X <= Math.floor(Math.max(...xs)); X++) for (let Y = Math.floor(Math.min(...ys)); Y <= Math.floor(Math.max(...ys)); Y++) {
      const r = await fetch(`data/tutupan_tiles/${z}/${X}/${Y}.png${VT}`).catch(() => null); if (!r || !r.ok) continue;
      const bmp = await createImageBitmap(await r.blob()); cx.clearRect(0, 0, 256, 256); cx.drawImage(bmp, 0, 0);
      const d = cx.getImageData(0, 0, 256, 256).data;
      for (let j = 0; j < 256; j += 2) for (let i = 0; i < 256; i += 2) {
        if (!AK.dalamPoligon([X + (i + 0.5) / 256, Y + (j + 0.5) / 256], csT)) continue;
        const k = 4 * (j * 256 + i); if (d[k + 3] < 128) continue;
        let best = null, bd = 1e9;
        for (const [kl, rr, gg, bb] of warna) { const dd = (d[k] - rr) ** 2 + (d[k + 1] - gg) ** 2 + (d[k + 2] - bb) ** 2; if (dd < bd) { bd = dd; best = kl; } }
        hit[best] = (hit[best] || 0) + 1; tot++;
      }
    }
    if (!tot) return null;
    const nama = { ...mt.kelas, ...(mt.sub || {}) };
    return Object.entries(hit).map(([k, v]) => ({ kode: k, nama: String(nama[k] || k).split(' (')[0], warna: mt.warna[k], persen: 100 * v / tot })).sort((a, b) => b.persen - a.persen);
  };

  // ======================= DATA SENSOR (live) =======================
  const WS = AK.WARNA_SENSOR = { udara: '#b07d2b', panas: '#e0542f', gempa: '#7c5cc4' };
  const sensor = { aktif: false, data: null, hari: 1, jenis: 'semua', timer: null };
  const RADIUS_PANAS_KM = 150, RADIUS_GEMPA_KM = 500;
  function kategoriAqi(v) {
    if (!Number.isFinite(v)) return ['–', '#9ca3af', '#f3f4f6'];
    return v <= 50 ? ['Baik', '#15803d', '#dcfce7'] : v <= 100 ? ['Sedang', '#a16207', '#fef3c7'] : v <= 150 ? ['Tidak sehat (sensitif)', '#c2410c', '#ffedd5']
      : v <= 200 ? ['Tidak sehat', '#b91c1c', '#fee2e2'] : v <= 300 ? ['Sangat tidak sehat', '#6d28d9', '#ede9fe'] : ['Berbahaya', '#7f1d1d', '#fee2e2'];
  }
  // kategori PM2.5 24 jam, ambang US EPA 2024 (perlu verifikasi): 9 · 35,4 · 55,4 · 125,4 · 225,4 µg/m³
  function kategoriPm(v) {
    if (!Number.isFinite(v)) return kategoriAqi(NaN);
    return kategoriAqi(v <= 9 ? 25 : v <= 35.4 ? 75 : v <= 55.4 ? 125 : v <= 125.4 ? 175 : v <= 225.4 ? 250 : 400);
  }
  AK.kategoriAqi = kategoriAqi;
  const jamWita = d => new Date(d.getTime() + 8 * 3600e3).toISOString().slice(11, 16).replace(':', '.');

  // FIRMS: lewat server lokal (/api/firms, server_kipp.py). Kalau tidak ada (mis. GitHub Pages),
  // baca ../firms_kipp.json yang diperbarui GitHub Actions tiap 3 jam (ambil_firms.py).
  async function ambilFirms(hari, lat, lon) {
    try {
      const r = await fetch(`/api/firms?hari=${hari}&lat=${lat}&lon=${lon}&radius=${RADIUS_PANAS_KM}`);
      if (r.ok && (r.headers.get('content-type') || '').includes('json')) return await r.json();
    } catch (e) { /* lanjut ke file statis */ }
    const r = await fetch('../firms_kipp.json?t=' + Math.floor(Date.now() / 600e3));
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const s = await r.json(), p = s.periode && s.periode[String(hari)];
    if (!p) throw new Error('periode ' + hari + ' hari tidak ada');
    return { ...p, diperbarui: s.diperbarui };
  }

  async function muatSensor(hari) {
    const { lat, lon } = CONFIG.pusat;
    const j = u => fetch(u).then(r => r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status)));
    const mulai = new Date(Date.now() - hari * 86400e3).toISOString().slice(0, 19);
    const key = CONFIG.api && CONFIG.api.owmKey;
    const [cu, aq, ow, gp, fr] = await Promise.allSettled([
      j(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m&timezone=Asia%2FMakassar`),
      j(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}&current=us_aqi,pm2_5,pm10&hourly=pm2_5&past_days=1&forecast_days=1&timezone=Asia%2FMakassar`),
      key ? j(`https://api.openweathermap.org/data/2.5/weather?lat=${lat}&lon=${lon}&units=metric&lang=id&appid=${key}`) : Promise.reject(new Error('API key kosong')),
      j(`https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&latitude=${lat}&longitude=${lon}&maxradiuskm=${RADIUS_GEMPA_KM}&minmagnitude=2&starttime=${mulai}&orderby=time`),
      ambilFirms(hari, lat, lon)
    ]);
    const v = x => x.status === 'fulfilled' ? x.value : null, e = x => x.status === 'rejected' ? x.reason.message : null;
    const c = (v(cu) || {}).current || {}, a = v(aq) || {}, o = v(ow), g = (v(gp) || {}).features || [], f = (v(fr) || {}).titik || [];
    // tren PM2.5 24 jam terakhir (data per jam CAMS)
    const tren = [];
    if (a.hourly) {
      const kini = Date.now();
      a.hourly.time.forEach((t, i) => { const w = new Date(t + ':00+08:00').getTime(); if (w <= kini && w > kini - 24 * 3600e3 && a.hourly.pm2_5[i] !== null) tren.push([w, a.hourly.pm2_5[i]]); });
    }
    const pusat = [lon, lat];
    const panas = f.map(p => ({ jenis: 'panas', lon: p.lon, lat: p.lat, km: AK.jarakM(pusat, [p.lon, p.lat]) / 1000,
      judul: `Titik panas ${p.satelit || ''} · ${p.tanggal || ''} ${p.jam || ''} UTC · FRP ${p.frp ?? '–'} MW` }));
    const gempa = g.map(q => ({ jenis: 'gempa', lon: q.geometry.coordinates[0], lat: q.geometry.coordinates[1], mag: q.properties.mag,
      km: AK.jarakM(pusat, q.geometry.coordinates) / 1000, judul: `${q.properties.title} · ${new Date(q.properties.time).toLocaleString('id-ID', { timeZone: 'Asia/Makassar' })} WITA` }));
    return {
      waktu: new Date(), hari,
      suhu: o && o.main ? o.main.temp : c.temperature_2m, rh: o && o.main ? o.main.humidity : c.relative_humidity_2m,
      desk: o && o.weather ? o.weather[0].description : null, hujan: c.precipitation, angin: c.wind_speed_10m, suhuOm: c.temperature_2m,
      aqi: (a.current || {}).us_aqi, pm25: (a.current || {}).pm2_5, pm10: (a.current || {}).pm10, tren,
      panas, gempa,
      titik: [{ jenis: 'udara', lon, lat, judul: `Titik data udara & cuaca (pusat KIPP) · US AQI ${(a.current || {}).us_aqi ?? '–'}` }, ...panas, ...gempa],
      status: { cuaca: e(cu), udara: e(aq), owm: e(ow), usgs: e(gp), firms: e(fr) }
    };
  }
  AK.ambilSensor = async function (hari = 1) { sensor.data = await muatSensor(hari); return sensor.data; };

  // ======================= ANALISIS RUTE: graf jaringan jalan OSM + Dijkstra (waktu tempuh) =======================
  // Kecepatan = ASUMSI kondisi lancar (tanpa macet, lampu merah, parkir). Kaki 5 km/j, sepeda 15 km/j, kendaraan menurut kelas jalan.
  // Motor & mobil, kondisi LANCAR = min(kecepatan arus bebas dasar vBD PKJI 2023 jalan perkotaan, batas kecepatan PM 111/2015).
  // PKJI 2023 Tabel 4-12 (MP/SM, km/j): 4/2-T, 6/2-T, 8/2-T atau satu arah = 61/48; 2/2-TT = 44/40. Lampiran 11.6 Tabel 11-13: 4/2-TT = 53/43.
  // Kondisi ideal dianggap berlaku (vB = vBD): koreksi lebar lajur, hambatan samping, ukuran kota tidak dipakai karena datanya tidak ada.
  // PM 111/2015: perkotaan maks 50, permukiman maks 30.
  // Pemetaan kelas OSM -> tipe PKJI (asumsi): trunk/primary = 4/2-T, secondary = 4/2-TT, tertiary/unclassified = 2/2-TT, jalan lingkungan = batas permukiman.
  AK.KMJ_MOBIL = { trunk: 50, primary: 50, secondary: 50, tertiary: 44, unclassified: 44, residential: 30, living_street: 30, service: 30 };
  AK.KMJ_MOTOR = { trunk: 48, primary: 48, secondary: 43, tertiary: 40, unclassified: 40, residential: 30, living_street: 30, service: 30 };
  // Kondisi PADAT = skenario asumsi: kecepatan dikali faktor; motor turun lebih sedikit (bisa selap-selip).
  AK.KONDISI = { lancar: { nama: 'Lancar', motor: 1, mobil: 1 }, padat: { nama: 'Padat', motor: 0.75, mobil: 0.5 } };
  AK.KMJ_AKSES = 5;   // potongan dari titik/bangunan ke jalan terdekat dihitung jalan kaki
  AK.MODA_RUTE = {
    kaki: { nama: 'Jalan kaki', bit: 2, ow: 0, kmj: () => 5 },
    sepeda: { nama: 'Sepeda', bit: 4, ow: 16, kmj: () => 15 },
    motor: { nama: 'Motor', bit: 1, ow: 8, kmj: k => AK.KMJ_MOTOR[k] || 30 },
    mobil: { nama: 'Mobil', bit: 1, ow: 8, kmj: k => AK.KMJ_MOBIL[k] || 30 }
  };
  AK.IKON_MODA = { kaki: '🚶', sepeda: '🚲', motor: '🏍️', mobil: '🚗' };
  AK.JARINGAN_URL = 'data/jaringan_jalan.json';
  AK.siapkanJaringan = function (J) {          // J = isi jaringan_jalan.json
    const N = J.simpul.length, G = { J, N, moda: {} };
    for (const [kode, M] of Object.entries(AK.MODA_RUTE)) {
      const adj = Array.from({ length: N }, () => []), und = Array.from({ length: N }, () => []);
      J.ruas.forEach((r, i) => {
        const [a, b, len, kl, fl] = r; if (!(fl & M.bit)) return;
        const v = M.kmj(J.kelas[kl]) / 3.6, t = len / v;
        adj[a].push([b, t, i, len]); if (!(fl & M.ow)) adj[b].push([a, t, i, len]);
        und[a].push(b); und[b].push(a);
      });
      // komponen terhubung terbesar: titik hanya ditempel ke jalan di komponen ini supaya rute selalu ketemu
      const kom = new Int32Array(N).fill(-1); let terbesar = -1, nTerbesar = 0, k = 0;
      for (let s = 0; s < N; s++) {
        if (kom[s] >= 0 || !und[s].length) continue;
        const st = [s]; kom[s] = k; let n = 0;
        while (st.length) { const u = st.pop(); n++; for (const w of und[u]) if (kom[w] < 0) { kom[w] = k; st.push(w); } }
        if (n > nTerbesar) { nTerbesar = n; terbesar = k; } k++;
      }
      G.moda[kode] = { M, adj, kom, utama: terbesar };
    }
    return G;
  };
  AK.muatJaringan = function () {
    if (!AK._jaringan) AK._jaringan = fetch(AK.JARINGAN_URL).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then(AK.siapkanJaringan)
      .catch(e => { AK._jaringan = null; throw e; });
    return AK._jaringan;
  };
  // tempel titik ke ruas jalan terdekat (proyeksi tegak lurus, bidang datar lokal); kembalikan beberapa kandidat terdekat
  AK.tempelKeJalan = function (G, kode, p, nKandidat = 1) {
    const { J } = G, D = G.moda[kode], kx = 111320 * Math.cos(rad(p[1])), ky = 110574, semua = [];
    J.ruas.forEach((r, i) => {
      const [a, b, len, , fl] = r; if (!(fl & D.M.bit) || D.kom[a] !== D.utama || (G.tanpaKons && (fl & 32))) return;
      const A_ = J.simpul[a], B_ = J.simpul[b];
      const ax = (A_[0] - p[0]) * kx, ay = (A_[1] - p[1]) * ky, bx = (B_[0] - p[0]) * kx, by = (B_[1] - p[1]) * ky;
      const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
      const t = L2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L2)) : 0;
      const qx = ax + t * dx, qy = ay + t * dy;
      semua.push({ e: i, t, d: Math.hypot(qx, qy), pt: [p[0] + qx / kx, p[1] + qy / ky] });
    });
    semua.sort((x, y) => x.d - y.d);
    return nKandidat === 1 ? semua[0] || null : semua.slice(0, nKandidat);
  };
  // jalur satu arah bisa membuat ruas terdekat tak terjangkau: coba beberapa ruas terdekat, ambil yang pertama berhasil
  AK.cariRute = function (G, kode, pA, pB) {
    const kA = AK.tempelKeJalan(G, kode, pA, 4), kB = AK.tempelKeJalan(G, kode, pB, 4);
    const pasang = []; kA.forEach(a => kB.forEach(b => pasang.push([a, b])));
    pasang.sort((x, y) => (x[0].d + x[1].d) - (y[0].d + y[1].d));
    for (const [a, b] of pasang) { const r = AK.ruteDari(G, kode, a, b); if (r) return r; }
    return null;
  };
  AK.ruteDari = function (G, kode, sA, sB) {
    const { J, N } = G, D = G.moda[kode];
    if (!sA || !sB) return null;
    const S = N, E = N + 1, kmj = r => D.M.kmj(J.kelas[r[3]]) / 3.6;
    const rA = J.ruas[sA.e], rB = J.ruas[sB.e], duaA = !(rA[4] & D.M.ow), duaB = !(rB[4] & D.M.ow);
    const dariS = [[rA[1], (1 - sA.t) * rA[2] / kmj(rA), sA.e, (1 - sA.t) * rA[2]]];
    if (duaA) dariS.push([rA[0], sA.t * rA[2] / kmj(rA), sA.e, sA.t * rA[2]]);
    if (sA.e === sB.e && (sB.t >= sA.t || duaA)) { const l = Math.abs(sB.t - sA.t) * rA[2]; dariS.push([E, l / kmj(rA), sA.e, l]); }
    const keE = new Map([[rB[0], [E, sB.t * rB[2] / kmj(rB), sB.e, sB.t * rB[2]]]]);
    if (duaB) keE.set(rB[1], [E, (1 - sB.t) * rB[2] / kmj(rB), sB.e, (1 - sB.t) * rB[2]]);
    const jarak = new Float64Array(N + 2).fill(Infinity), asal = new Int32Array(N + 2).fill(-1), lewatRuas = new Int32Array(N + 2).fill(-1), panjang = new Float64Array(N + 2);
    const heap = [];   // binary heap [biaya, simpul]
    const dorong = (c, u) => { heap.push([c, u]); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const ambil = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i;
      if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    jarak[S] = 0; dorong(0, S);
    while (heap.length) {
      const [c, u] = ambil(); if (c > jarak[u]) continue; if (u === E) break;
      const tetangga = u === S ? dariS : D.adj[u], tambahan = keE.get(u);
      for (const ar of (tambahan ? [...tetangga, tambahan] : tetangga)) {
        const [v, t, ri, len] = ar, nc = c + t;
        if (G.tanpaKons && (J.ruas[ri][4] & 32)) continue;
        if (nc < jarak[v]) { jarak[v] = nc; asal[v] = u; lewatRuas[v] = ri; panjang[v] = len; dorong(nc, v); }
      }
    }
    if (!Number.isFinite(jarak[E])) return null;
    const koord = u => u === S ? sA.pt : u === E ? sB.pt : J.simpul[u];
    const garis = [], waktu = [], perNama = {}; let jalanM = 0, konsM = 0;
    for (let u = E; u !== -1; u = asal[u]) {
      garis.push(koord(u)); waktu.push(jarak[u]);
      if (u !== S && lewatRuas[u] >= 0) { const r = J.ruas[lewatRuas[u]], l = panjang[u]; jalanM += l; if (r[4] & 32) konsM += l; const nm = J.nama[r[5]]; if (nm) perNama[nm] = (perNama[nm] || 0) + l; }
    }
    garis.reverse(); waktu.reverse();
    const aksesM = sA.d + sB.d, detikAkses = aksesM / (AK.KMJ_AKSES / 3.6);
    return { kode, garis, waktu, aksesA: sA.d, aksesB: sB.d, jalanM, detikJalan: jarak[E], aksesM, detikAkses, detik: jarak[E] + detikAkses, konsM, ptA: sA.pt, ptB: sB.pt,
      namaJalan: Object.entries(perNama).sort((x, y) => y[1] - x[1]).filter(([, l]) => l >= 30).slice(0, 3).map(([n]) => n) };
  };

  // TomTom Routing API (opsional, butuh CONFIG.api.tomtomKey): waktu tempuh kendaraan dari profil kecepatan & lalu lintas TomTom
  AK.ruteTomTom = async function (a, b, moda = 'mobil') {
    const key = CONFIG.api && CONFIG.api.tomtomKey;
    if (!key) throw new Error('KEY_KOSONG');
    const url = `https://api.tomtom.com/routing/1/calculateRoute/${a[1]},${a[0]}:${b[1]},${b[0]}/json?key=${encodeURIComponent(key)}` +
      `&travelMode=${moda === 'motor' ? 'motorcycle' : 'car'}&routeType=fastest&traffic=true&computeTravelTimeFor=all`;
    let r, j;
    try { r = await fetch(url); } catch (e) { throw new Error('Tidak bisa menghubungi api.tomtom.com (cek internet / pemblokir iklan).'); }
    try { j = await r.json(); } catch (e) { j = null; }
    if (!r.ok || !j || !j.routes || !j.routes.length) {
      const pesan = (j && ((j.detailedError && (j.detailedError.code + ': ' + j.detailedError.message)) || (j.error && j.error.description) || j.errorText)) || '';
      if (r.status === 403 || r.status === 401) throw new Error(`HTTP ${r.status}: API key ditolak (salah, belum aktif, atau Routing API belum diizinkan untuk key ini). ${pesan}`);
      if (r.status === 429) throw new Error('HTTP 429: kuota/batas permintaan TomTom habis.');
      throw new Error(`HTTP ${r.status}: TomTom tidak menemukan rute. ${pesan}`);
    }
    const R0 = j.routes[0], s = R0.summary, garis = [];
    for (const leg of R0.legs || []) for (const p of leg.points || []) garis.push([p.longitude, p.latitude]);
    return { detik: s.travelTimeInSeconds, detikTanpaMacet: s.noTrafficTravelTimeInSeconds, detikHistoris: s.historicTrafficTravelTimeInSeconds,
      macetDetik: s.trafficDelayInSeconds || 0, jalanM: s.lengthInMeters, garis };
  };

  // ======================= CSS =======================
  const css = `
  .ak-judul { font-size: 10.5px; font-weight: 700; letter-spacing: .06em; color: var(--abu, #6b7280); margin: 16px 0 8px; text-transform: uppercase; }
  .ak-kotak { border: 1px solid #e5e7eb; border-radius: 14px; padding: 4px 10px; background: #fff; }
  .ak-item { border-bottom: 1px solid #f1f2f4; }
  .ak-item:last-child { border-bottom: none; }
  .ak-baris { display: flex; align-items: center; gap: 10px; padding: 9px 2px; cursor: pointer; font-size: 12.5px; user-select: none; }
  .ak-baris .ak-nama { flex: 1; font-weight: 500; }
  .ak-baris .ak-chev { color: #9ca3af; font-size: 11px; transition: transform .2s; }
  .ak-item.buka .ak-chev { transform: rotate(90deg); }
  .ak-sw { width: 34px; height: 19px; background: #d1d5db; border-radius: 99px; position: relative; transition: background .2s; flex-shrink: 0; }
  .ak-sw::after { content: ""; position: absolute; top: 2.5px; left: 2.5px; width: 14px; height: 14px; background: #fff; border-radius: 50%; transition: transform .2s; box-shadow: 0 1px 2px rgba(0,0,0,.2); }
  .ak-item.aktif .ak-sw { background: var(--hijau, #1b5e3a); }
  .ak-item.aktif .ak-sw::after { transform: translateX(15px); }
  .ak-isi { display: none; background: #f4f7f5; border-radius: 12px; padding: 11px; margin: 0 0 10px; font-size: 12px; }
  .ak-item.buka .ak-isi { display: block; }
  .ak-lbl { font-size: 11px; color: #6b7280; margin-bottom: 4px; }
  .ak-sel { width: 100%; padding: 7px 9px; border: 1px solid #d9dee3; border-radius: 9px; background: #fff; font-size: 12px; margin-bottom: 9px; font-family: inherit; }
  .ak-btn { width: 100%; padding: 8px 10px; border-radius: 9px; border: 1px solid #d9dee3; background: #fff; font-weight: 600; font-size: 12px; cursor: pointer; font-family: inherit; color: #1f2937; }
  .ak-btn:hover { border-color: var(--hijau, #1b5e3a); color: var(--hijau, #1b5e3a); }
  .ak-btn.utama { background: var(--hijau, #1b5e3a); border-color: var(--hijau, #1b5e3a); color: #fff; }
  .ak-btn.utama:hover { filter: brightness(1.08); color: #fff; }
  .ak-btn:disabled { opacity: .5; cursor: not-allowed; }
  .ak-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px 12px; margin-top: 10px; }
  .ak-stat .ak-lbl { margin-bottom: 2px; }
  .ak-stat b { font-size: 16px; font-weight: 600; color: #111827; }
  .ak-lodbar { display: inline-flex; align-self: flex-start; gap: 4px; background: #fff; border-radius: 12px; padding: 4px; box-shadow: 0 3px 14px rgba(0,0,0,.1); }
  .ak-lodbar button { border: none; background: transparent; padding: 6px 12px; border-radius: 8px; font-size: 12.5px; font-weight: 500; color: #111827; cursor: pointer; font-family: inherit; }
  .ak-lodbar button:hover:not([disabled]):not(.aktif) { background: #f3f4f6; }
  .ak-lodbar button.aktif { background: var(--hijau, #1b5e3a); color: #fff; font-weight: 600; }
  .ak-lodbar button[disabled] { color: #b8bcc4; cursor: not-allowed; }
  .ak-live { display: inline-flex; align-items: center; gap: 6px; color: #15803d; font-weight: 700; }
  .ak-live i { width: 8px; height: 8px; border-radius: 50%; background: #22c55e; animation: akDenyut 1.6s ease-out infinite; margin: 0 !important; }
  @keyframes akDenyut { 0% { box-shadow: 0 0 0 0 rgba(34,197,94,.55); } 100% { box-shadow: 0 0 0 7px rgba(34,197,94,0); } }
  .ak-seg { display: flex; background: #fff; border: 1px solid #e5e7eb; border-radius: 9px; padding: 3px; gap: 3px; margin-bottom: 9px; }
  .ak-seg button { flex: 1; border: none; background: transparent; padding: 6px 0; border-radius: 7px; font-size: 12px; font-weight: 600; cursor: pointer; color: #374151; font-family: inherit; }
  .ak-seg button.aktif { background: var(--hijau, #1b5e3a); color: #fff; }
  .ak-chips { display: flex; flex-wrap: wrap; gap: 5px; }
  .ak-chip { border: 1px solid #e5e7eb; background: #fff; border-radius: 99px; padding: 3px 9px; font-size: 11px; cursor: pointer; font-family: inherit; display: inline-flex; gap: 4px; align-items: center; }
  .ak-chip.aktif { border-color: var(--hijau, #1b5e3a); box-shadow: inset 0 0 0 1px var(--hijau, #1b5e3a); font-weight: 600; }
  .ak-chip i { width: 8px; height: 8px; border-radius: 50%; display: inline-block; }
  .ak-baris2 { display: flex; justify-content: space-between; align-items: center; font-size: 11.5px; color: #4b5563; margin: 6px 0; }
  .ak-poin { list-style: none; padding: 0; margin: 4px 0 8px; }
  .ak-poin li { display: flex; justify-content: space-between; gap: 8px; font-size: 11.5px; color: #4b5563; padding: 3px 0; border-bottom: 1px dashed #e5e7eb; }
  .ak-poin li:last-child { border-bottom: none; }
  .ak-poin li b { color: #111827; font-weight: 600; text-align: right; }
  .ak-poin li.ak-awas, .ak-poin li.ak-awas b { color: #b45309; }
  .ak-seg-kecil { margin-top: 6px; } .ak-seg-kecil button { font-size: 11px; padding: 3px 0; }
  .ak-ikon-sim { position: fixed; z-index: 15; width: 34px; height: 34px; margin: -17px 0 0 -17px; border-radius: 50%; background: #fff; border: 3px solid #2563eb;
    display: none; place-items: center; font-size: 18px; line-height: 1; pointer-events: none; box-shadow: 0 3px 10px rgba(0,0,0,.3); }
  .ak-sim { margin-top: 6px; }
  .ak-sim-bar { height: 6px; background: #e5e7eb; border-radius: 99px; overflow: hidden; }
  .ak-sim-bar div { height: 100%; background: #2563eb; }
  .ak-metode { margin-top: 8px; font-size: 11px; color: #6b7280; }
  .ak-metode summary { cursor: pointer; font-weight: 600; color: #4b5563; }
  .ak-metode ul { margin: 4px 0 0; padding-left: 16px; line-height: 1.5; }
  .ak-ket { font-size: 11px; color: #6b7280; line-height: 1.45; margin: 6px 0; }
  .ak-hasil { font-size: 20px; font-weight: 700; color: #111827; margin: 2px 0 6px; }
  .ak-komp { display: flex; height: 8px; border-radius: 99px; overflow: hidden; margin: 8px 0 5px; background: #e5e7eb; }
  .ak-komp-leg div { display: flex; align-items: center; gap: 6px; font-size: 11px; color: #374151; margin: 2px 0; }
  .ak-komp-leg span { width: 9px; height: 9px; border-radius: 3px; }
  .ak-komp-leg em { margin-left: auto; font-style: normal; font-weight: 600; }
  input[type=range].ak-range { width: 100%; accent-color: var(--hijau, #1b5e3a); margin: 4px 0 0; }
  .ak-ticks { display: flex; justify-content: space-between; font-size: 10.5px; color: #6b7280; margin-bottom: 8px; }
  /* panel kanan */
  .ak-panel { position: absolute; top: 58px; right: 56px; width: 318px; max-height: calc(100% - 120px); overflow-y: auto; z-index: 16;
    background: #fff; border-radius: 16px; box-shadow: 0 10px 30px rgba(0,0,0,.13); padding: 16px; display: none; font-size: 12px; color: #1f2937; }
  .ak-panel.aktif { display: block; }
  .ak-panel.ak-tersembunyi { display: none !important; }
  .ak-kepala { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; }
  .ak-kepala h3 { margin: 0; font-size: 16px; font-weight: 700; flex: 1; }
  .ak-tutup { border: 1px solid #e5e7eb; background: #fff; border-radius: 8px; width: 28px; height: 28px; cursor: pointer; font-size: 13px; }
  .ak-pill { font-size: 11px; padding: 2px 9px; border-radius: 99px; font-weight: 600; white-space: nowrap; }
  .ak-kartu { border: 1px solid #e8eaee; border-radius: 13px; padding: 12px; background: #fff; }
  .ak-sub { font-size: 10.5px; font-weight: 700; letter-spacing: .06em; color: #6b7280; margin: 14px 0 7px; }
  .ak-g2 { display: grid; grid-template-columns: 1fr 1fr; gap: 9px; margin-top: 10px; }
  .ak-sens { border: 1px solid #e8eaee; border-radius: 13px; padding: 11px; }
  .ak-ikon { width: 30px; height: 30px; border-radius: 9px; display: grid; place-items: center; margin-bottom: 8px; }
  .ak-ikon svg { width: 17px; height: 17px; }
  .ak-besar { font-size: 22px; font-weight: 700; line-height: 1.1; }
  .ak-sens .ak-lbl { margin: 2px 0 7px; }
  .ak-badge { font-size: 10.5px; padding: 3px 8px; border-radius: 8px; display: inline-block; line-height: 1.35; }
  .ak-src div { display: flex; align-items: center; gap: 7px; padding: 5px 0; font-size: 11.5px; }
  .ak-src div b { margin-left: auto; font-weight: 600; text-align: right; }
  .ak-src i { width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; }
  .ak-bar { display: flex; align-items: flex-end; gap: 2px; height: 70px; margin-top: 8px; }
  .ak-bar div { flex: 1; background: #b8d3c2; border-radius: 2px 2px 0 0; cursor: pointer; min-height: 2px; }
  .ak-bar div.aktif { background: var(--hijau, #1b5e3a); }
  /* garis belah layar */
  .ak-swipe { position: absolute; top: 0; bottom: 0; width: 2px; background: #fff; box-shadow: 0 0 8px rgba(0,0,0,.45); z-index: 12; display: none; pointer-events: none; }
  .ak-swipe .ak-handle { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); width: 34px; height: 34px; border-radius: 50%; background: #fff;
    border: 2px solid var(--hijau, #1b5e3a); display: grid; place-items: center; font-weight: 700; color: var(--hijau, #1b5e3a); pointer-events: auto; cursor: ew-resize; box-shadow: 0 3px 10px rgba(0,0,0,.25); font-size: 12px; }
  .ak-swipe .ak-tag { position: absolute; top: 72px; transform: translateX(-50%); background: rgba(17,24,39,.82); color: #fff; font-size: 11px; padding: 3px 9px; border-radius: 99px; white-space: nowrap; font-weight: 600; }
  .ak-tip { position: fixed; z-index: 30; background: rgba(17,24,39,.9); color: #fff; border-radius: 7px; padding: 5px 9px; font-size: 11.5px; pointer-events: none; display: none; line-height: 1.35; }
  .ak-tip b { display: block; font-weight: 700; } .ak-tip span { font-size: 10.5px; opacity: .85; }
  .ak-thumbs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
  .ak-thumbs div { border: 2px solid transparent; border-radius: 9px; overflow: hidden; cursor: pointer; position: relative; background: #e5e7eb; aspect-ratio: 1; }
  .ak-thumbs div.aktif { border-color: var(--hijau, #1b5e3a); }
  .ak-thumbs img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .ak-thumbs span { position: absolute; left: 4px; bottom: 4px; background: rgba(17,24,39,.8); color: #fff; font-size: 10px; padding: 1px 6px; border-radius: 99px; font-weight: 600; }
  #legend .ak-leg-sep { font-size: 10px; font-weight: 700; letter-spacing: .05em; color: #6b7280; margin-top: 6px; }
  `;

  // ======================= MENU ALAT PETA =======================
  const IKON = {
    udara: '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"><path d="M3 8h10a3 3 0 1 0-3-3M3 12h15a3 3 0 1 1-3 3M3 16h7"/></svg>',
    suhu: '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"><path d="M14 14.8V5a2 2 0 1 0-4 0v9.8a4 4 0 1 0 4 0z"/></svg>',
    panas: '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3c1 3 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5 0 2 1 3 2 3 0-3-1-5 1-8.5z"/></svg>',
    gempa: '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12h4l3-7 4 14 3-7h6"/></svg>',
    kalender: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="#6b7280" stroke-width="2"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>'
  };
  const ALAT = ['Sensor', 'Bandingkan Citra', 'Seri Waktu', 'Analisis Area', 'Analisis Rute', 'Pengukuran', 'Simulasi Banjir'];

  AK.init = function (A) {
    if (AK._siap) return; AK._siap = true;
    AK.A = A;
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    AK.pasangLogo();

    // panel kanan & garis belah layar ditempel ke wadah peta
    const wadah = A.wadahPeta();
    const panel = document.createElement('div'); panel.className = 'ak-panel'; document.body.appendChild(panel);
    const swipe = document.createElement('div'); swipe.className = 'ak-swipe';
    swipe.innerHTML = '<div class="ak-handle">‹›</div><div class="ak-tag" id="akTagKiri"></div><div class="ak-tag" id="akTagKanan"></div>';
    document.body.appendChild(swipe);

    // kotak menu di sidebar
    const isiSidebar = document.querySelector('#sidebar .sidebar-isi') || document.querySelector('#sidebar');
    const judul = document.createElement('div'); judul.className = 'ak-judul'; judul.textContent = 'Alat Peta';
    const kotak = document.createElement('div'); kotak.className = 'ak-kotak';
    kotak.innerHTML = ALAT.map(n => `<div class="ak-item" data-alat="${n}">
        <div class="ak-baris"><span class="ak-nama">${n}</span><span class="ak-chev">›</span><span class="ak-sw" title="Aktifkan ${n}"></span></div>
        <div class="ak-isi"></div></div>`).join('');
    isiSidebar.appendChild(judul); isiSidebar.appendChild(kotak);
    const item = n => kotak.querySelector(`.ak-item[data-alat="${n}"]`);
    const isi = n => item(n).querySelector('.ak-isi');

    let aktif = null;
    function matikan() {
      if (!aktif) return;
      const n = aktif; aktif = null;
      item(n).classList.remove('aktif', 'buka');
      panel.classList.remove('aktif'); panel.innerHTML = '';
      A.hentikanKlik(); A.bersihkanGambar();
      if (n === 'Sensor') tutupSensor();
      if (n === 'Bandingkan Citra') tutupBanding();
      if (n === 'Seri Waktu') tutupSeri();
      if (n === 'Simulasi Banjir') tutupBanjir();
      if (n === 'Analisis Rute') tutupRute();
      document.removeEventListener('keydown', tombolEnter);
    }
    function nyalakan(n) {
      matikan(); aktif = n;
      item(n).classList.add('aktif', 'buka');
      const det = document.getElementById('panelDetail'); if (det) det.style.display = 'none'; panel.classList.remove('ak-tersembunyi');
      ({ 'Sensor': bukaSensor, 'Bandingkan Citra': bukaBanding, 'Seri Waktu': bukaSeri, 'Analisis Area': bukaArea, 'Analisis Rute': bukaRute, 'Pengukuran': bukaUkur, 'Simulasi Banjir': bukaBanjir })[n]();
    }
    kotak.querySelectorAll('.ak-item').forEach(el => {
      const n = el.dataset.alat;
      el.querySelector('.ak-sw').onclick = ev => { ev.stopPropagation(); aktif === n ? matikan() : nyalakan(n); };
      el.querySelector('.ak-baris').onclick = () => { if (aktif === n) el.classList.toggle('buka'); else nyalakan(n); };
    });
    AK.matikanAlat = matikan;
    const kepala = (judulP, ekstra = '') => `<div class="ak-kepala"><h3>${judulP}</h3>${ekstra}<button class="ak-tutup" title="Tutup">✕</button></div>`;
    const pasangTutup = () => { const b = panel.querySelector('.ak-tutup'); if (b) b.onclick = matikan; };

    // ---------- gambar titik (dipakai Analisis Area & Pengukuran)
    let titik = [], selesai = false, onSelesai = null;
    function tombolEnter(ev) { if (ev.key === 'Enter' && onSelesai) onSelesai(); }

    // ======================= 1. SENSOR =======================
    function badge(teks, warna, latar) { return `<span class="ak-badge" style="color:${warna};background:${latar}">${teks}</span>`; }
    function htmlSidebarSensor() {
      const d = sensor.data, n = j => d ? (j === 'semua' ? d.titik.length : d.titik.filter(t => t.jenis === j).length) : '…';
      const chip = (j, nama, w) => `<button class="ak-chip ${sensor.jenis === j ? 'aktif' : ''}" data-j="${j}">${w ? `<i style="background:${w}"></i>` : ''}${nama} · ${n(j)}</button>`;
      isi('Sensor').innerHTML = `<div class="ak-lbl" style="font-weight:700;letter-spacing:.04em">JENIS SENSOR</div>
        <div class="ak-chips">${chip('semua', 'Semua')}${chip('udara', 'Udara', WS.udara)}${chip('panas', 'Titik panas', WS.panas)}${chip('gempa', 'Gempa', WS.gempa)}</div>
        <div class="ak-ket">Klik penanda di peta untuk detail. Data live: diperbarui otomatis tiap 1 menit.</div>`;
      isi('Sensor').querySelectorAll('.ak-chip').forEach(b => b.onclick = () => { sensor.jenis = b.dataset.j; A.saringSensor(sensor.jenis); htmlSidebarSensor(); });
    }
    function htmlPanelSensor() {
      const d = sensor.data;
      if (!d) { panel.innerHTML = kepala('Sensor') + '<div class="ak-ket">Memuat data Open-Meteo, OpenWeatherMap, NASA FIRMS & USGS…</div>'; pasangTutup(); return; }
      const per = { 1: '24 jam', 2: '48 jam', 7: '7 hari' }[d.hari];
      const [katA, wA, lA] = kategoriAqi(d.aqi);
      const terdekat = d.panas.length ? Math.min(...d.panas.map(p => p.km)) : null;
      const terbesar = d.gempa.length ? d.gempa.reduce((a, b) => (b.mag > a.mag ? b : a)) : null;
      // grafik tren PM2.5 (SVG)
      let svg = '<div class="ak-ket">Data per jam belum tersedia.</div>';
      if (d.tren.length > 1) {
        const W = 270, H = 64, t0 = d.tren[0][0], t1 = d.tren.at(-1)[0], vs = d.tren.map(x => x[1]);
        const lo = Math.min(...vs) * 0.9, hi = Math.max(...vs) * 1.1 || 1;
        const X = t => 4 + (W - 8) * (t - t0) / Math.max(1, t1 - t0), Y = v => H - 6 - (H - 14) * (v - lo) / Math.max(0.01, hi - lo);
        const pts = d.tren.map(([t, v]) => `${X(t).toFixed(1)},${Y(v).toFixed(1)}`).join(' ');
        const jam = [0, 0.25, 0.5, 0.75].map(f => jamWita(new Date(t0 + f * (t1 - t0))));
        svg = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:${H}px;margin-top:6px"><polyline points="${pts}" fill="none" stroke="#c9a04a" stroke-width="2" stroke-linejoin="round"/>
          <circle cx="${X(t1)}" cy="${Y(vs.at(-1))}" r="3.5" fill="#16a34a"/></svg>
          <div class="ak-ticks" style="margin:2px 0 0">${jam.map(j => `<span>${j}</span>`).join('')}<span>Kini</span></div>`;
      }
      const pmKini = d.tren.length ? d.tren.at(-1)[1] : d.pm25, [katP, wP, lP] = kategoriPm(pmKini);
      const st = d.status, ok = s => `<i style="background:${s ? '#ef4444' : '#22c55e'}"></i>`;
      panel.innerHTML = kepala('Sensor', `<span class="ak-pill" style="background:#dcfce7;color:#15803d">● ${d.titik.length} aktif</span>`) + `
        <div class="ak-kartu">
          <div class="ak-baris2" style="margin:0 0 8px"><span style="display:flex;gap:6px;align-items:center;color:#111827;font-weight:600">${IKON.kalender} Rentang waktu</span><span>Titik panas & gempa</span></div>
          <div class="ak-seg" style="margin:0">${[[1, '24 jam'], [2, '48 jam'], [7, '7 hari']].map(([h, t]) => `<button data-h="${h}" class="${d.hari === h ? 'aktif' : ''}">${t}</button>`).join('')}</div>
          <div class="ak-ket" style="margin-bottom:0">Udara dan suhu selalu menampilkan kondisi saat ini. FIRMS publik hanya menyediakan 24 jam, 48 jam & 7 hari.</div>
        </div>
        <div class="ak-g2">
          <div class="ak-sens"><div class="ak-ikon" style="background:#d9a441">${IKON.udara}</div><div class="ak-besar">${d.aqi ?? '–'}</div>
            <div class="ak-lbl">Kualitas Udara (US AQI)</div>${badge(`${katA} · PM2.5 ${angka(d.pm25)}`, wA, lA)}</div>
          <div class="ak-sens"><div class="ak-ikon" style="background:#5b8def">${IKON.suhu}</div><div class="ak-besar">${angka(d.suhu)}°C</div>
            <div class="ak-lbl">Suhu KIPP</div>${badge(`Kelembapan ${d.rh ?? '–'}%${d.desk ? ' · ' + d.desk : ''}`, '#1e40af', '#dbeafe')}</div>
          <div class="ak-sens"><div class="ak-ikon" style="background:${WS.panas}">${IKON.panas}</div><div class="ak-besar">${st.firms ? '–' : d.panas.length}</div>
            <div class="ak-lbl">Titik Panas · ${per}</div>${badge(st.firms ? 'FIRMS tidak terhubung' : terdekat !== null ? `Terdekat ${angka(terdekat)} km dari KIPP` : `Tidak ada dalam ${RADIUS_PANAS_KM} km`, '#b91c1c', '#fee2e2')}</div>
          <div class="ak-sens"><div class="ak-ikon" style="background:${WS.gempa}">${IKON.gempa}</div><div class="ak-besar">${st.usgs ? '–' : d.gempa.length || '—'}</div>
            <div class="ak-lbl">Gempa · ${per}</div>${badge(st.usgs ? 'USGS gagal dimuat' : terbesar ? `Terbesar M${angka(terbesar.mag)} · ${angka(terbesar.km, 0)} km` : `Tidak ada M2+ dalam ${RADIUS_GEMPA_KM} km`, '#6d28d9', '#ede9fe')}</div>
        </div>
        <div class="ak-sub">TREN 24 JAM</div>
        <div class="ak-kartu"><div class="ak-baris2" style="margin:0"><span>PM2.5 · Kawasan Inti</span>${badge('✓ ' + katP, wP, lP)}</div>
          <div class="ak-besar" style="font-size:20px;margin-top:2px">${angka(pmKini)} µg/m³</div>${svg}</div>
        <div class="ak-sub">SUMBER DATA</div>
        <div class="ak-kartu ak-src">
          <div>${ok(st.cuaca)}Open-Meteo (cuaca)<b>${st.cuaca ? 'gagal' : `${angka(d.suhuOm)} °C · hujan ${angka(d.hujan)} mm`}</b></div>
          <div>${ok(st.udara)}CAMS via Open-Meteo<b>${st.udara ? 'gagal' : `AQI ${d.aqi ?? '–'} · PM10 ${angka(d.pm10)}`}</b></div>
          <div>${ok(st.owm)}OpenWeatherMap<b>${st.owm ? (st.owm.includes('key') ? 'API key kosong' : 'gagal') : '1 titik'}</b></div>
          <div>${ok(st.firms)}NASA FIRMS (VIIRS)<b>${st.firms ? (st.firms.includes('404') ? 'jalankan server_kipp.py' : 'gagal terhubung') : `${d.panas.length} titik`}</b></div>
          <div>${ok(st.usgs)}USGS<b>${st.usgs ? 'gagal' : d.gempa.length ? `${d.gempa.length} gempa` : `Tidak ada gempa M2+ dalam ${RADIUS_GEMPA_KM} km`}</b></div>
          <div style="border-top:1px solid #f1f2f4;margin-top:4px;padding-top:9px;color:#6b7280"><span class="ak-live"><i></i>LIVE</span>
            <b id="akUmur" style="font-weight:500;color:#6b7280">${umurData()}</b></div>
        </div>`;
      pasangTutup();
      panel.querySelectorAll('.ak-seg button').forEach(b => b.onclick = () => segarkanSensor(+b.dataset.h));
    }
    // umur data untuk indikator LIVE (dihitung ulang tiap detik, tanpa render ulang panel)
    function umurData() {
      const d = sensor.data; if (!d) return '';
      const dt = Math.max(0, Math.round((Date.now() - new Date(d.waktu)) / 1000));
      return `${dt < 5 ? 'baru saja' : dt < 60 ? dt + ' dtk lalu' : Math.floor(dt / 60) + ' mnt lalu'} · ${jamWita(d.waktu)} WITA`;
    }
    const SEGAR_MS = 60e3;   // interval pembaruan live (FIRMS di-cache 15 menit oleh server_kipp.py, jadi aman dari batas kuota)
    function segarIfBasi() { if (sensor.aktif && !document.hidden && (!sensor.data || Date.now() - new Date(sensor.data.waktu) > SEGAR_MS - 2e3)) segarkanSensor(sensor.hari); }
    document.addEventListener('visibilitychange', segarIfBasi);
    async function segarkanSensor(hari) {
      if (sensor.memuat && hari === sensor.hari) return; sensor.memuat = true;
      sensor.hari = hari;
      try { const d = await muatSensor(hari); if (hari === sensor.hari) sensor.data = d; } catch (e) { console.warn('sensor', e); }
      sensor.memuat = false;
      if (aktif !== 'Sensor') return;
      A.tampilkanSensor(sensor.data ? sensor.data.titik : [], WS); A.saringSensor(sensor.jenis);
      htmlPanelSensor(); htmlSidebarSensor();
    }
    function bukaSensor() {
      sensor.aktif = true; AK.perbaruiLegenda();
      panel.classList.add('aktif'); sensor.data = null; htmlPanelSensor(); htmlSidebarSensor();
      A.terbang({ center: [CONFIG.pusat.lon, CONFIG.pusat.lat], zoom: 7.6, pitch: 0, bearing: 0 });
      segarkanSensor(sensor.hari);
      sensor.timer = setInterval(() => { if (!document.hidden) segarkanSensor(sensor.hari); }, SEGAR_MS);
      sensor.detik = setInterval(() => { const u = document.getElementById('akUmur'); if (u) u.textContent = umurData(); }, 1000);
    }
    function tutupSensor() {
      sensor.aktif = false; clearInterval(sensor.timer); clearInterval(sensor.detik); sensor.timer = sensor.detik = null;
      A.tampilkanSensor([], WS); AK.perbaruiLegenda();
      A.terbang({ center: [CONFIG.pusat.lon, CONFIG.pusat.lat], zoom: 14.5, pitch: 48, bearing: -10 });
    }

    // ======================= 2. BANDINGKAN CITRA =======================
    let banding = null;
    function bukaBanding() {
      const pil = AK.CITRA.map(c => [c.id, c.nama]);   // perbandingan berdasarkan waktu: citra Sentinel-2 per tahun
      banding = { kiri: 's2-2019', kanan: 's2-' + AK.CITRA.at(-1).tahun, pos: 0.5 };
      A.terbang({ center: [CONFIG.pusat.lon, CONFIG.pusat.lat], zoom: 14.6, pitch: 0, bearing: 0 });
      const opsi = v => pil.map(([id, nm]) => `<option value="${id}" ${id === v ? 'selected' : ''}>${nm}</option>`).join('');
      function render() {
        isi('Bandingkan Citra').innerHTML = `<div class="ak-lbl">Sisi kiri</div><select class="ak-sel" id="akKiri">${opsi(banding.kiri)}</select>
          <div class="ak-lbl">Sisi kanan</div><select class="ak-sel" id="akKanan">${opsi(banding.kanan)}</select>
          <button class="ak-btn" id="akTukar">⇄ Tukar Sisi</button>
          <div class="ak-ket">Citra satelit Sentinel-2 (Copernicus) bebas awan per tahun, resolusi 10 m. Geser lingkaran di tengah peta untuk membandingkan dua tahun.</div>`;
        const nm = id => (pil.find(p => p[0] === id) || [, id])[1];
        document.getElementById('akTagKiri').textContent = nm(banding.kiri); document.getElementById('akTagKanan').textContent = nm(banding.kanan);
        document.getElementById('akKiri').onchange = e => { banding.kiri = e.target.value; terapkan(); };
        document.getElementById('akKanan').onchange = e => { banding.kanan = e.target.value; terapkan(); };
        document.getElementById('akTukar').onclick = () => { [banding.kiri, banding.kanan] = [banding.kanan, banding.kiri]; terapkan(); };
      }
      function terapkan() { A.terapkanBanding(banding.kiri, banding.kanan); render(); posisi(banding.pos); }
      function posisi(f) {
        banding.pos = Math.max(0.03, Math.min(0.97, f));
        const r = wadah.getBoundingClientRect(), x = r.left + r.width * banding.pos;
        Object.assign(swipe.style, { display: 'block', left: x + 'px', top: r.top + 'px', height: r.height + 'px', bottom: 'auto' });
        document.getElementById('akTagKiri').style.left = '-70px'; document.getElementById('akTagKanan').style.left = '70px';
        A.posisiBanding(banding.pos);
      }
      let tarik = false;
      swipe.querySelector('.ak-handle').onpointerdown = e => { tarik = true; e.preventDefault(); };
      banding.up = () => tarik = false;
      banding.move = e => { if (!tarik) return; const r = wadah.getBoundingClientRect(); posisi((e.clientX - r.left) / r.width); };
      banding.resize = () => posisi(banding.pos);
      window.addEventListener('pointerup', banding.up); window.addEventListener('pointermove', banding.move); window.addEventListener('resize', banding.resize);
      terapkan();
    }
    function tutupBanding() {
      swipe.style.display = 'none'; A.akhiriBanding();
      if (banding) { window.removeEventListener('pointerup', banding.up); window.removeEventListener('pointermove', banding.move); window.removeEventListener('resize', banding.resize); }
      banding = null;
    }

    // ======================= 3. SERI WAKTU (citra Sentinel-2 tahunan + indikasi perubahan tutupan hijau) =======================
    let seri = null;
    AK._statCitra = AK._statCitra || {};
    async function aoiKipp() {
      if (AK._aoi !== undefined) return AK._aoi;
      try {
        const g = await fetch('data/aoi.geojson').then(r => r.json()), geo = (g.features ? g.features[0] : g).geometry;
        AK._aoi = geo.type === 'Polygon' ? geo.coordinates[0] : geo.coordinates[0][0];
      } catch (e) { const [b, s, t, u] = AK.BATAS_AOI; AK._aoi = [[b, s], [t, s], [t, u], [b, u]]; }
      return AK._aoi;
    }
    // klasifikasi RGB sederhana pada tile z15 di dalam AOI: hijau (2G−R−B > 30 & G > R+10), terbuka/terbangun (R ≥ G−4 atau terang)
    async function statCitra(c) {
      if (AK._statCitra[c.id]) return AK._statCitra[c.id];
      const cs = await aoiKipp(), z = 15, n = 2 ** z;
      const tx = lon => (lon + 180) / 360 * n, ty = lat => (1 - Math.log(Math.tan(rad(lat)) + 1 / Math.cos(rad(lat))) / Math.PI) / 2 * n;
      const P = cs.map(([lo, la]) => [tx(lo), ty(la)]), xs = P.map(p => p[0]), ys = P.map(p => p[1]);
      const X0 = Math.floor(Math.min(...xs)), X1 = Math.floor(Math.max(...xs)), Y0 = Math.floor(Math.min(...ys)), Y1 = Math.floor(Math.max(...ys));
      const W = (X1 - X0 + 1) * 256, H = (Y1 - Y0 + 1) * 256;
      const kanvas = document.createElement('canvas'); kanvas.width = W; kanvas.height = H; const cx = kanvas.getContext('2d', { willReadFrequently: true });
      await Promise.all([...Array(X1 - X0 + 1).keys()].flatMap(i => [...Array(Y1 - Y0 + 1).keys()].map(async j => {
        const r = await fetch(c.url.replace('{z}', z).replace('{x}', X0 + i).replace('{y}', Y0 + j)); if (!r.ok) throw new Error('HTTP ' + r.status);
        cx.drawImage(await createImageBitmap(await r.blob()), i * 256, j * 256);
      })));
      const d = cx.getImageData(0, 0, W, H).data, Pp = P.map(([x, y]) => [(x - X0) * 256, (y - Y0) * 256]);
      let hijau = 0, terbuka = 0, tot = 0;
      for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) {
        if (!AK.dalamPoligon([x, y], Pp)) continue;
        const k = 4 * (y * W + x), R = d[k], G = d[k + 1], B = d[k + 2]; tot++;
        if (2 * G - R - B > 30 && G > R + 10) hijau++; else if (R >= G - 4 || (R + G + B) / 3 > 130) terbuka++;
      }
      // gambar kecil: potong ke kotak AOI
      const bx = Math.min(...Pp.map(p => p[0])), by = Math.min(...Pp.map(p => p[1])), bw = Math.max(...Pp.map(p => p[0])) - bx, bh = Math.max(...Pp.map(p => p[1])) - by, s = Math.max(bw, bh);
      const kc = document.createElement('canvas'); kc.width = kc.height = 220;
      kc.getContext('2d').drawImage(kanvas, bx + bw / 2 - s / 2, by + bh / 2 - s / 2, s, s, 0, 0, 220, 220);
      return (AK._statCitra[c.id] = { hijau: 100 * hijau / tot, terbuka: 100 * terbuka / tot, gambar: kc.toDataURL('image/jpeg', 0.82) });
    }
    function bukaSeri() {
      seri = { idx: AK.CITRA.length - 1, laju: 1, timer: null, stat: {} };
      A.terbang({ center: [CONFIG.pusat.lon, CONFIG.pusat.lat], zoom: 14.6, pitch: 0, bearing: 0 });
      panel.classList.add('aktif');
      renderSeri();
      (async () => {   // hitung statistik tiap tahun (berurutan supaya ringan)
        for (const c of AK.CITRA) {
          if (!seri) return;
          try { seri.stat[c.id] = await statCitra(c); } catch (e) { seri.stat[c.id] = { gagal: e.message }; }
          if (aktif === 'Seri Waktu') renderSeri(true);
        }
      })();
    }
    function renderSeri(hanyaPanel) {
      if (!seri) return;
      const c = AK.CITRA[seri.idx], C = AK.CITRA;
      A.tampilkanCitra(c.id);
      if (!hanyaPanel) {
        isi('Seri Waktu').innerHTML = `<div class="ak-baris2" style="margin-top:0"><span style="color:#111827;font-weight:600">Citra Sentinel-2</span>
            <span class="ak-pill" style="background:#e6f2ea;color:var(--hijau,#1b5e3a)">${c.tahun}</span></div>
          <input type="range" class="ak-range" id="akSlider" min="0" max="${C.length - 1}" value="${seri.idx}">
          <div class="ak-ticks"><span>${C[0].tahun}</span><span>${C[Math.floor(C.length / 2)].tahun}</span><span>${C.at(-1).tahun}</span></div>
          <div class="ak-baris2"><span>Kecepatan</span><select class="ak-sel" id="akLaju" style="width:auto;margin:0;padding:3px 6px">
            ${[[0.5, '0,5× · 2 dtk/tahun'], [1, '1× · 1 dtk/tahun'], [2, '2× · 0,5 dtk/tahun']].map(([v, t]) => `<option value="${v}" ${seri.laju === v ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
          <button class="ak-btn utama" id="akPutar">${seri.timer ? '❚❚ Jeda Timeline' : '▶ Putar Timeline'}</button>
          <div class="ak-ket">Peta menampilkan citra satelit tahun terpilih. Putar untuk melihat perubahan KIPP dari tahun ke tahun.</div>`;
        document.getElementById('akSlider').oninput = e => { seri.idx = +e.target.value; renderSeri(); };
        document.getElementById('akLaju').onchange = e => { seri.laju = +e.target.value; if (seri.timer) { putar(); putar(); } };
        document.getElementById('akPutar').onclick = putar;
      }
      const st = seri.stat, s = st[c.id], siap = C.filter(x => st[x.id] && !st[x.id].gagal);
      // grafik garis % hijau & % terbuka/terbangun per tahun
      let svg = '<div class="ak-ket">Menghitung dari citra… (' + siap.length + '/' + C.length + ')</div>';
      if (siap.length >= 2) {
        const W = 280, H = 110, X = i => 22 + (W - 30) * i / (C.length - 1), Y = v => H - 18 - (H - 28) * v / 100;
        const garis = (k, w) => `<polyline fill="none" stroke="${w}" stroke-width="2" stroke-linejoin="round" points="${C.map((x, i) => st[x.id] && !st[x.id].gagal ? `${X(i).toFixed(1)},${Y(st[x.id][k]).toFixed(1)}` : '').filter(Boolean).join(' ')}"/>` +
          C.map((x, i) => st[x.id] && !st[x.id].gagal ? `<circle cx="${X(i).toFixed(1)}" cy="${Y(st[x.id][k]).toFixed(1)}" r="${i === seri.idx ? 4 : 2.5}" fill="${w}" stroke="#fff" stroke-width="1"/>` : '').join('');
        svg = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:${H}px;margin-top:6px">
            ${[0, 50, 100].map(v => `<line x1="22" x2="${W - 8}" y1="${Y(v)}" y2="${Y(v)}" stroke="#eef0f2"/><text x="0" y="${Y(v) + 3}" font-size="9" fill="#9ca3af">${v}%</text>`).join('')}
            <line x1="${X(seri.idx)}" x2="${X(seri.idx)}" y1="6" y2="${H - 18}" stroke="#d1d5db" stroke-dasharray="3 3"/>
            ${garis('hijau', '#2f8f5b')}${garis('terbuka', '#c0773b')}
            ${C.map((x, i) => i % 2 === 0 || i === C.length - 1 ? `<text x="${X(i)}" y="${H - 4}" font-size="9" fill="#6b7280" text-anchor="middle">${x.tahun}</text>` : '').join('')}</svg>
          <div class="ak-komp-leg" style="display:flex;gap:12px"><div><span style="background:#2f8f5b"></span>Vegetasi</div><div><span style="background:#c0773b"></span>Terbuka / terbangun</div></div>`;
      }
      const awal = st[C[0].id], ubah = s && !s.gagal && awal && !awal.gagal ? s.hijau - awal.hijau : null;
      panel.innerHTML = kepala('Seri Waktu', `<span class="ak-pill" style="background:#e6f2ea;color:var(--hijau,#1b5e3a)">${c.tahun}</span>`) + `
        <div class="ak-sub" style="margin-top:0">PERUBAHAN TUTUPAN DI AOI KIPP</div>
        <div class="ak-g2" style="margin-top:0">
          <div class="ak-sens"><div class="ak-lbl" style="margin:0 0 4px">Vegetasi ${c.tahun}</div><div class="ak-besar">${s && !s.gagal ? angka(s.hijau, 0) + '%' : '…'}</div>
            ${ubah !== null && seri.idx ? badge(`${ubah >= 0 ? '+' : ''}${angka(ubah, 0)} poin sejak ${C[0].tahun}`, ubah < 0 ? '#b91c1c' : '#15803d', ubah < 0 ? '#fee2e2' : '#dcfce7') : ''}</div>
          <div class="ak-sens"><div class="ak-lbl" style="margin:0 0 4px">Terbuka / terbangun</div><div class="ak-besar">${s && !s.gagal ? angka(s.terbuka, 0) + '%' : '…'}</div></div>
        </div>
        <div class="ak-kartu" style="margin-top:9px"><div class="ak-lbl">Tren ${C[0].tahun}–${C.at(-1).tahun}</div>${svg}</div>
        <div class="ak-sub">CITRA PER TAHUN (KLIK)</div>
        <div class="ak-thumbs">${C.map((x, i) => `<div data-i="${i}" class="${i === seri.idx ? 'aktif' : ''}">${st[x.id] && st[x.id].gambar ? `<img src="${st[x.id].gambar}" alt="${x.tahun}">` : ''}<span>${x.tahun}</span></div>`).join('')}</div>
        ${s && s.gagal ? `<div class="ak-ket" style="color:#b91c1c">Citra ${c.tahun} gagal dimuat (${s.gagal}). Cek koneksi internet.</div>` : ''}
        <div class="ak-ket">Sumber: mosaik bebas awan tahunan Sentinel-2 cloudless (EOX, dari data Copernicus Sentinel-2, 10 m; tahun 2017 tidak tersedia). Persentase dihitung dari warna piksel RGB di dalam AOI, jadi hanya indikasi kasar, bukan klasifikasi resmi. Tutupan lahan v5 memakai ortofoto 25 cm sehingga angkanya bisa berbeda.</div>`;
      pasangTutup();
      panel.querySelectorAll('.ak-thumbs div').forEach(el => el.onclick = () => { seri.idx = +el.dataset.i; renderSeri(); });
    }
    function putar() {
      if (seri.timer) { clearInterval(seri.timer); seri.timer = null; }
      else seri.timer = setInterval(() => { seri.idx = (seri.idx + 1) % AK.CITRA.length; renderSeri(); }, 1000 / seri.laju);
      renderSeri();
    }
    function tutupSeri() { if (seri && seri.timer) clearInterval(seri.timer); seri = null; A.tampilkanCitra(null); }

    // ======================= 4. ANALISIS AREA =======================
    function bukaArea() { titik = []; selesai = false; renderArea(); }
    function renderArea(hasil) {
      const L = titik.length >= 3 ? AK.luasM2(titik) : null;
      let nB = null, nS = null, pTer = hasil ? hasil.terbangun : null;
      if (titik.length >= 3) {
        nB = (A.daftarBangunan() || []).filter(b => b.center && AK.dalamPoligon(b.center, titik)).length;
        nS = sensor.data ? sensor.data.titik.filter(t => AK.dalamPoligon([t.lon, t.lat], titik)).length : null;
      }
      const sedang = !selesai && A.klikAktif();
      isi('Analisis Area').innerHTML = `<button class="ak-btn ${sedang ? 'utama' : ''}" id="akGambar">${sedang ? 'Klik titik di peta… (klik ganda / Enter = selesai)' : titik.length ? 'Gambar Ulang Area' : 'Gambar Area di Peta'}</button>
        <div class="ak-grid">
          <div class="ak-stat"><div class="ak-lbl">Luas area</div><b>${L === null ? '–' : L >= 1e6 ? angka(L / 1e6, 2) + ' km²' : angka(L / 1e4, 2) + ' ha'}</b></div>
          <div class="ak-stat"><div class="ak-lbl">Bangunan</div><b>${nB ?? '–'}</b></div>
          <div class="ak-stat"><div class="ak-lbl">Sensor</div><b>${nS ?? '–'}</b></div>
          <div class="ak-stat"><div class="ak-lbl">Terbangun</div><b>${pTer === null || pTer === undefined ? (selesai ? '…' : '–') : angka(pTer) + '%'}</b></div>
        </div>
        ${hasil && hasil.komp ? `<div class="ak-komp">${hasil.komp.map(k => `<div style="width:${k.persen}%;background:${k.warna}" title="${k.nama}"></div>`).join('')}</div>
          <div class="ak-komp-leg">${hasil.komp.map(k => `<div><span style="background:${k.warna};border:1px solid #e5e1d8"></span>${k.nama}<em>${angka(k.persen)}%</em></div>`).join('')}</div>` : ''}
        ${selesai ? '<button class="ak-btn" id="akEkspor" style="margin-top:8px">Ekspor area (GeoJSON)</button>' : ''}`;
      document.getElementById('akGambar').onclick = () => {
        titik = []; selesai = false; A.bersihkanGambar();
        onSelesai = selesaiArea; document.addEventListener('keydown', tombolEnter);
        A.mulaiKlik((ll) => { if (selesai) return; titik.push(ll); A.gambar(titik, true); renderArea(); }, selesaiArea);
        renderArea();
      };
      const ek = document.getElementById('akEkspor');
      if (ek) ek.onclick = () => {
        const f = { type: 'Feature', properties: { luas_m2: +AK.luasM2(titik).toFixed(1), keliling_m: +AK.panjangM(titik, true).toFixed(1), sumber: 'Digital Twin KIPP · analisis area' },
          geometry: { type: 'Polygon', coordinates: [[...titik, titik[0]]] } };
        const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(f, null, 2)], { type: 'application/geo+json' }));
        a.download = 'analisis_area_kipp.geojson'; a.click();
      };
    }
    async function selesaiArea() {
      titik = rapikan(titik);
      if (titik.length < 3) return;
      selesai = true; A.hentikanKlik(); onSelesai = null; document.removeEventListener('keydown', tombolEnter);
      A.gambar(titik, true);
      if (!sensor.data) { try { sensor.data = await muatSensor(1); } catch (e) { } }
      renderArea();
      const komp = await AK.komposisiTutupan(titik);
      if (aktif !== 'Analisis Area' || !selesai) return;
      const ter = komp ? komp.filter(k => k.kode === '4' || k.kode === '5').reduce((s, k) => s + k.persen, 0) : null;
      renderArea({ komp, terbangun: ter });
    }
    // klik ganda memicu 2 klik tunggal: buang titik kembar di ujung
    function rapikan(cs) { const o = [...cs]; while (o.length > 1 && AK.jarakM(o.at(-1), o.at(-2)) < 0.5) o.pop(); return o; }

    // ======================= 5. PENGUKURAN =======================
    let ukur = { mode: 'Jarak', satuan: 'm', hasil: null };
    function bukaUkur() { titik = []; ukur.hasil = null; mulaiUkur(); renderUkur(); }
    function fmtJarak(m) { return ukur.satuan === 'km' ? `${angka(m / 1000, 3)} km` : m >= 1000 && ukur.satuan === 'auto' ? `${angka(m / 1000, 3)} km` : `${angka(m, 1)} m`; }
    function fmtLuas(m2) { return ukur.satuan === 'km' ? `${angka(m2 / 1e6, 4)} km²` : `${angka(m2, 0)} m² · ${angka(m2 / 1e4, 3)} ha`; }
    function hitungUkur() {
      const cs = titik;
      if (ukur.mode === 'Jarak' && cs.length >= 2) ukur.hasil = fmtJarak(AK.panjangM(cs));
      else if (ukur.mode === 'Luas' && cs.length >= 3) ukur.hasil = `${fmtLuas(AK.luasM2(cs))}<div class="ak-ket" style="margin:2px 0 0">Keliling ${fmtJarak(AK.panjangM(cs, true))}</div>`;
    }
    function mulaiUkur() {
      A.hentikanKlik();
      onSelesai = () => { titik = rapikan(titik); hitungUkur(); if (ukur.hasil) ukur.hasil += ' <small style="font-size:11px;color:#6b7280">(selesai)</small>'; titik = []; renderUkur(); };
      document.addEventListener('keydown', tombolEnter);
      A.mulaiKlik((ll, bgn) => {
        if (ukur.mode === 'Tinggi') {
          ukur.hasil = bgn && bgn.tinggi_m !== undefined ? `${angka(bgn.tinggi_m, 2)} m<div class="ak-ket" style="margin:2px 0 0">${bgn.nama || bgn.id || 'Bangunan'}${bgn.base_h !== undefined && bgn.top_h !== undefined && bgn.top_h !== null ? ` · puncak ${angka(bgn.top_h)} m (elevasi)` : ''}</div>` : 'Klik tepat pada bangunan 3D';
          renderUkur(); return;
        }
        if (!titik.length) A.bersihkanGambar();
        titik.push(ll); A.gambar(titik, ukur.mode === 'Luas'); hitungUkur(); renderUkur();
      }, () => onSelesai && onSelesai(), ukur.mode === 'Tinggi');
    }
    function renderUkur() {
      const petunjuk = { Jarak: 'Klik titik-titik di peta. Klik ganda atau Enter untuk selesai.', Luas: 'Klik minimal 3 titik. Klik ganda atau Enter untuk selesai.', Tinggi: 'Klik sebuah model 3D bangunan.' }[ukur.mode];
      isi('Pengukuran').innerHTML = `<div class="ak-lbl">Mode ukur</div>
        <div class="ak-seg">${['Jarak', 'Luas', 'Tinggi'].map(m => `<button data-m="${m}" class="${ukur.mode === m ? 'aktif' : ''}">${m}</button>`).join('')}</div>
        <div class="ak-baris2"><span>Satuan</span><select class="ak-sel" id="akSatuan" style="width:auto;margin:0;padding:3px 6px">
          ${[['m', 'Meter · hektare'], ['auto', 'Otomatis (m / km)'], ['km', 'Kilometer · km²']].map(([v, t]) => `<option value="${v}" ${ukur.satuan === v ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
        <div class="ak-lbl" style="margin-top:8px">Hasil (${ukur.mode})</div><div class="ak-hasil">${ukur.hasil || '–'}</div>
        <div class="ak-ket">${petunjuk}</div>
        <button class="ak-btn" id="akHapusUkur">Hapus Semua Ukuran</button>`;
      isi('Pengukuran').querySelectorAll('.ak-seg button').forEach(b => b.onclick = () => { ukur.mode = b.dataset.m; ukur.hasil = null; titik = []; A.bersihkanGambar(); mulaiUkur(); renderUkur(); });
      document.getElementById('akSatuan').onchange = e => { ukur.satuan = e.target.value; ukur.hasil = null; hitungUkur(); renderUkur(); };
      document.getElementById('akHapusUkur').onclick = () => { titik = []; ukur.hasil = null; A.bersihkanGambar(); renderUkur(); };
    }

    // ======================= 6. SIMULASI BANJIR (genangan hujan lokal, model bak mandi) =======================
    // Data: data/banjir_kipp.json (dibuat banjir.py dari DTM 2 m + tutupan lahan v5).
    // Tiap cekungan: volume tampung, luas daerah tangkapan (DAS) & koefisien limpasan C tertimbang tutupan lahan.
    // Volume masuk = hujan efektif × C × luas DAS. Rasio isi = volume masuk / volume tampung -> poligon genangan tingkat terdekat.
    let bj = null;
    const SKEN = [['live24', 'Hujan 24 jam terakhir (Open-Meteo)'], ['ramal24', 'Prakiraan 24 jam ke depan (Open-Meteo)'],
      ['20', 'Hujan sedang · 20 mm'], ['50', 'Hujan lebat · 50 mm'], ['100', 'Sangat lebat · 100 mm'], ['150', 'Ekstrem · 150 mm'], ['manual', 'Atur manual']];
    const DRAIN = [[0, 'Tidak dihitung (kasus terburuk)'], [20, 'Berfungsi sebagian (−20 mm, asumsi)'], [50, 'Berfungsi baik (−50 mm, asumsi)']];
    const STAT_BJ = [['Rendah', '#3b82f6', '#dbeafe', 0.05], ['Sedang', '#eab308', '#fef9c3', 0.3], ['Tinggi', '#f97316', '#ffedd5', 0.75], ['Meluap', '#b91c1c', '#fee2e2', 1]];
    AK.WARNA_DALAM = [[0.5, '#bfdbfe', '< 0,5 m'], [1, '#60a5fa', '0,5–1 m'], [2, '#2563eb', '1–2 m'], [Infinity, '#1e3a8a', '> 2 m']];
    AK.warnaDalam = d => AK.WARNA_DALAM.find(([b]) => d < b)[1];
    const statusBj = r => { let s = null; for (const x of STAT_BJ) if (r >= x[3]) s = x; return s; };
    async function bukaBanjir() {
      isi('Simulasi Banjir').innerHTML = '<div class="ak-ket">Memuat data cekungan & daerah tangkapan…</div>';
      panel.classList.add('aktif'); panel.innerHTML = kepala('Simulasi Banjir') + '<div class="ak-ket">Memuat…</div>'; pasangTutup();
      if (!AK._dataBanjir) {
        try { AK._dataBanjir = await fetch('data/banjir_kipp.json', { cache: 'no-store' }).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }); }
        catch (e) { isi('Simulasi Banjir').innerHTML = `<div class="ak-ket" style="color:#b91c1c">data/banjir_kipp.json belum ada di folder web (${e.message}).</div>`; return; }
        AK._dataBanjir.genangan.features.forEach(f => { f.properties.k = f.properties.id + '|' + f.properties.t; f.properties.warna = AK.warnaDalam(f.properties.dalam); });
      }
      if (aktif !== 'Simulasi Banjir') return;
      const D = AK._dataBanjir;
      bj = { sken: '50', mm: 50, drain: 0, jam: 24, hyeto: null, timer: null, cuaca: null };
      const per = {}; D.genangan.features.forEach(f => (per[f.properties.id] ||= [])[f.properties.t] = f);
      bj.per = per;
      A.siapkanGenangan(D.genangan);
      AK._banjirAktif = true; AK.perbaruiLegenda();
      A.terbang({ center: [CONFIG.pusat.lon, CONFIG.pusat.lat], zoom: 14.6, pitch: 50, bearing: -10 });
      renderBanjir();
      // ambil hujan per jam Open-Meteo (24 jam lalu & 24 jam ke depan) untuk skenario live
      const { lat, lon } = CONFIG.pusat;
      fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=precipitation&past_days=1&forecast_days=2&timezone=Asia%2FMakassar`)
        .then(r => r.json()).then(j => {
          const t = j.hourly.time.map(s => new Date(s + ':00+08:00').getTime()), p = j.hourly.precipitation, kini = Date.now();
          const i0 = t.findIndex(x => x > kini) - 1;
          bj && (bj.cuaca = { lalu: p.slice(Math.max(0, i0 - 23), i0 + 1).map(v => v || 0), depan: p.slice(i0 + 1, i0 + 25).map(v => v || 0) });
          if (bj && aktif === 'Simulasi Banjir') renderBanjir();
        }).catch(() => { if (bj) { bj.cuaca = { gagal: true }; if (aktif === 'Simulasi Banjir') renderBanjir(); } });
    }
    function hyetoBanjir() {   // hujan kumulatif per jam (0..24) untuk skenario terpilih
      const c = bj.cuaca;
      if ((bj.sken === 'live24' || bj.sken === 'ramal24') && c && !c.gagal) {
        const a = bj.sken === 'live24' ? c.lalu : c.depan; const k = [0]; a.forEach(v => k.push(k.at(-1) + v)); while (k.length < 25) k.push(k.at(-1)); return k;
      }
      return Array.from({ length: 25 }, (_, i) => bj.mm * i / 24);   // hujan merata 24 jam
    }
    function hitungBanjir() {
      const D = AK._dataBanjir, T = D.meta.tingkat_isi;
      const P = Math.max(0, bj.mmKini - bj.drain);
      let luas = 0, simpan = 0, luap = 0; const kunci = [], hasil = [];
      for (const c of D.cekungan) {
        const vin = P / 1000 * c.C * c.das_m2, r = vin / c.volume_m3;
        let t = -1; T.forEach((f, i) => { if (r >= f) t = i; });
        if (t >= 0) kunci.push(c.id + '|' + t);
        // luas genangan: interpolasi linear antar tingkat isi
        const tk = c.tingkat; let L = 0;
        if (r >= 1) L = tk.at(-1).luas_m2; else if (r > 0) { let j = T.findIndex(f => f > r); const f0 = j ? T[j - 1] : 0, L0 = j ? tk[j - 1].luas_m2 : 0; L = L0 + (tk[j].luas_m2 - L0) * (r - f0) / (T[j] - f0); }
        luas += L; simpan += Math.min(vin, c.volume_m3); luap += Math.max(0, vin - c.volume_m3);
        hasil.push({ c, r, t, vin, L, st: statusBj(r) });
      }
      bj.kunci = kunci; bj.hasil = hasil; bj.luas = luas; bj.simpan = simpan; bj.luap = luap; bj.Peff = P;
      A.aturGenangan(kunci);
      // bangunan yang titik tengahnya berada di poligon genangan yang tampil
      const bgn = (A.daftarBangunan() || []).filter(b => b.center);
      let kena = 0;
      for (const b of bgn) {
        if (kunci.some(k => { const [id, t] = k.split('|'); const g = bj.per[id][+t].geometry; return dalamGeom(b.center, g); })) kena++;
      }
      bj.bangunan = kena;
    }
    function dalamGeom(p, g) {
      const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
      return polys.some(pl => AK.dalamPoligon(p, pl[0]) && !pl.slice(1).some(h => AK.dalamPoligon(p, h)));
    }
    function renderBanjir() {
      if (!bj) return;
      const D = AK._dataBanjir, live = bj.sken === 'live24' || bj.sken === 'ramal24', c = bj.cuaca;
      const hy = hyetoBanjir(), total = hy.at(-1);
      if (bj.mmKini === undefined || !bj.timer) { bj.mmKini = hy[bj.jam]; hitungBanjir(); }
      const nTer = bj.hasil.filter(h => h.st).length, nLuap = bj.hasil.filter(h => h.r >= 1).length;
      const ketLive = live ? (c ? (c.gagal ? '<span style="color:#b91c1c">Open-Meteo gagal dimuat, memakai 0 mm.</span>' : `Total ${angka(total)} mm (model Open-Meteo, bukan penakar hujan di lokasi).`) : 'Memuat hujan per jam…') : 'Hujan dianggap merata selama 24 jam.';
      isi('Simulasi Banjir').innerHTML = `<div class="ak-lbl">Skenario hujan</div>
        <select class="ak-sel" id="akSken">${SKEN.map(([v, t]) => `<option value="${v}" ${bj.sken === v ? 'selected' : ''}>${t}</option>`).join('')}</select>
        ${bj.sken === 'manual' ? `<div class="ak-baris2" style="margin-top:0"><span>Curah hujan total</span><b style="color:#111827">${bj.mm} mm</b></div>
          <input type="range" class="ak-range" id="akMm" min="0" max="250" step="5" value="${bj.mm}"><div class="ak-ticks"><span>0</span><span>125</span><span>250 mm</span></div>` : ''}
        <div class="ak-lbl">Saluran drainase</div>
        <select class="ak-sel" id="akDrain">${DRAIN.map(([v, t]) => `<option value="${v}" ${bj.drain === v ? 'selected' : ''}>${t}</option>`).join('')}</select>
        <div class="ak-baris2" style="margin-top:0"><span>Waktu simulasi</span><span class="ak-pill" style="background:#dbeafe;color:#1e40af">Jam ke-${bj.jam} / 24 · ${angka(bj.mmKini)} mm</span></div>
        <input type="range" class="ak-range" id="akJam" min="0" max="24" value="${bj.jam}">
        <div class="ak-ticks"><span>0 j</span><span>12 j</span><span>24 j</span></div>
        <button class="ak-btn utama" id="akPutarBj">${bj.timer ? '❚❚ Jeda Simulasi' : '▶ Putar Simulasi 24 Jam'}</button>
        <div class="ak-ket">${ketLive}</div>
        <div class="ak-grid">
          <div class="ak-stat"><div class="ak-lbl">Luas genangan</div><b>${angka(bj.luas / 1e4, 2)} ha</b></div>
          <div class="ak-stat"><div class="ak-lbl">Cekungan tergenang</div><b>${nTer} / ${D.cekungan.length}</b></div>
          <div class="ak-stat"><div class="ak-lbl">Meluap</div><b>${nLuap}</b></div>
          <div class="ak-stat"><div class="ak-lbl">Bangunan terdampak</div><b>${bj.bangunan}</b></div>
        </div>`;
      document.getElementById('akSken').onchange = e => { bj.sken = e.target.value; if (/^\d+$/.test(bj.sken)) bj.mm = +bj.sken; hentikanPutar(); bj.jam = 24; bj.mmKini = undefined; renderBanjir(); };
      const mm = document.getElementById('akMm'); if (mm) mm.oninput = e => { bj.mm = +e.target.value; bj.mmKini = undefined; renderBanjir(); };
      document.getElementById('akDrain').onchange = e => { bj.drain = +e.target.value; bj.mmKini = undefined; renderBanjir(); };
      document.getElementById('akJam').oninput = e => { hentikanPutar(); bj.jam = +e.target.value; bj.mmKini = undefined; renderBanjir(); };
      document.getElementById('akPutarBj').onclick = putarBanjir;
      panelBanjir(total);
    }
    function panelBanjir(total) {
      const D = AK._dataBanjir, h = bj.hasil;
      const hitung = STAT_BJ.map(s => [s, h.filter(x => x.st === s).length]);
      const terburuk = [...hitung].reverse().find(([, n]) => n);
      const urut = h.filter(x => x.st).sort((a, b) => STAT_BJ.indexOf(b.st) - STAT_BJ.indexOf(a.st) || b.L - a.L).slice(0, 8);   // status terparah, lalu genangan terluas
      const nTer = h.filter(x => x.st).length;
      panel.innerHTML = kepala('Simulasi Banjir', terburuk ? `<span class="ak-pill" style="background:${terburuk[0][2]};color:#374151"><span style="color:${terburuk[0][1]}">●</span> ${terburuk[0][0]}</span>` : '<span class="ak-pill" style="background:#dcfce7;color:#15803d">● Aman</span>') + `
        <div class="ak-kartu"><div class="ak-baris2" style="margin:0"><span>Hujan efektif (jam ke-${bj.jam})</span><b style="color:#111827">${angka(bj.Peff)} mm</b></div>
          <div class="ak-ket" style="margin:2px 0 0">Hujan ${angka(bj.mmKini)} mm${bj.drain ? ` − drainase ${bj.drain} mm` : ''} · total skenario ${angka(total)} mm / 24 jam</div></div>
        <div class="ak-g2">
          <div class="ak-sens"><div class="ak-lbl" style="margin:0 0 4px">Luas tergenang</div><div class="ak-besar">${angka(bj.luas / 1e4, 2)} ha</div></div>
          <div class="ak-sens"><div class="ak-lbl" style="margin:0 0 4px">Air tertampung</div><div class="ak-besar">${angka(bj.simpan / 1e3, 1)}<small style="font-size:12px"> rb m³</small></div></div>
          <div class="ak-sens"><div class="ak-lbl" style="margin:0 0 4px">Luapan ke hilir</div><div class="ak-besar">${angka(bj.luap / 1e3, 1)}<small style="font-size:12px"> rb m³</small></div></div>
          <div class="ak-sens"><div class="ak-lbl" style="margin:0 0 4px">Bangunan terdampak</div><div class="ak-besar">${bj.bangunan}</div></div>
        </div>
        <div class="ak-sub">STATUS ${D.cekungan.length} CEKUNGAN</div>
        <div class="ak-kartu">
          <div class="ak-komp">${hitung.map(([s, n]) => n ? `<div style="width:${100 * n / Math.max(1, nTer)}%;background:${s[1]}" title="${s[0]}: ${n}"></div>` : '').join('')}</div>
          <div class="ak-komp-leg">${hitung.map(([s, n]) => `<div><span style="background:${s[1]}"></span>${s[0]} <small style="color:#6b7280">(isi ${s[3] === 1 ? '≥ 100' : `${s[3] * 100}–${{ 0.05: 30, 0.3: 75, 0.75: 100 }[s[3]]}`}%)</small><em>${n}</em></div>`).join('')}
            <div><span style="background:#e5e7eb"></span>Kering / < 5%<em>${D.cekungan.length - nTer}</em></div></div>
        </div>
        <div class="ak-sub">PRIORITAS (KLIK UNTUK MENUJU)</div>
        <div class="ak-kartu ak-src">${urut.length ? urut.map(x => `<div class="ak-prio" data-id="${x.c.id}" style="cursor:pointer"><i style="background:${x.st[1]}"></i>${x.c.id} · ${x.r >= 1 ? `${angka(x.r, 1)}× daya tampung` : `isi ${angka(x.r * 100, 0)}%`}
            <b style="white-space:nowrap">${angka(x.L / 1e4, 2)} ha · ${x.t >= 0 ? `${angka(x.c.tingkat[x.t].dalam_maks, 1)} m` : ''}${x.c.dalam_maks > 3 ? ' ⚠' : ''}</b></div>`).join('') : '<div style="color:#6b7280">Belum ada genangan.</div>'}</div>
        ${urut.some(x => x.c.dalam_maks > 3) ? '<div class="ak-ket">⚠ Cekungan sangat dalam (> 3 m) kemungkinan lembah yang terbendung timbunan jalan; gorong-gorong tidak terekam di DTM, jadi perlu cek lapangan.</div>' : ''}
        <div class="ak-sub">ASUMSI MODEL</div>
        <div class="ak-ket" style="margin-top:0">Model bak mandi statis, bukan model hidrodinamika: air dari daerah tangkapan masuk ke cekungan DTM 2 m (volume = hujan × C × luas tangkapan), tanpa aliran sungai, pasang surut, maupun aliran dari luar area DTM. C dari tutupan lahan v5 (vegetasi 0,25 · lahan terbuka 0,45 · terbangun 0,85 · jalan 0,90 · air 1,0; nilai tipikal metode rasional, perlu verifikasi). Gunakan untuk melihat lokasi rawan, bukan untuk angka kedalaman pasti.</div>`;
      pasangTutup();
      panel.querySelectorAll('.ak-prio').forEach(el => el.onclick = () => {
        const c = D.cekungan.find(x => x.id === el.dataset.id);
        A.terbang({ center: [c.lon, c.lat], zoom: c.luas_m2 > 20000 ? 16.3 : 17.3, pitch: 50, bearing: -10 });
      });
    }
    function putarBanjir() {
      if (bj.timer) { hentikanPutar(); renderBanjir(); return; }
      if (bj.jam >= 24) bj.jam = 0;
      const hy = hyetoBanjir();
      bj.timer = setInterval(() => {
        if (!bj) return;
        bj.jam++; bj.mmKini = hy[bj.jam]; hitungBanjir();
        if (bj.jam >= 24) { clearInterval(bj.timer); bj.timer = null; }
        renderBanjir();
      }, 450);
      bj.mmKini = hy[bj.jam]; hitungBanjir(); renderBanjir();
    }
    function hentikanPutar() { if (bj && bj.timer) { clearInterval(bj.timer); bj.timer = null; } }
    function tutupBanjir() { hentikanPutar(); bj = null; AK._banjirAktif = false; A.aturGenangan(null); AK.perbaruiLegenda(); }

    // ======================= 7. ANALISIS RUTE (jaringan jalan OSM, estimasi waktu tempuh) =======================
    let rt = null;
    const fmtMenit = s => s < 30 ? '< 1 mnt' : s < 600 ? `${angka(s / 60, 1)} mnt` : s < 3600 ? `${Math.round(s / 60)} mnt` : `${Math.floor(s / 3600)} j ${Math.round((s % 3600) / 60)} mnt`;
    const fmtM = m => m >= 1000 ? `${angka(m / 1000, 2)} km` : `${angka(m, 0)} m`;
    function namaBangunanRute() {
      const ada = new Set();
      return (A.daftarBangunan() || []).filter(b => b.center && Number.isFinite(b.center[0]) && b.nama && b.nama !== b.id && !/\bB\d{3}$/.test(b.nama))
        .sort((x, y) => x.nama.localeCompare(y.nama, 'id')).filter(b => !ada.has(b.nama) && ada.add(b.nama));
    }
    function titikRute(ll, bgn) {
      if (bgn && bgn.id) {
        const b = (A.daftarBangunan() || []).find(x => x.id === bgn.id);
        if (b && b.center && Number.isFinite(b.center[0])) return { c: b.center, nama: b.nama || b.id };
      }
      return { c: ll, nama: `Titik ${ll[1].toFixed(5)}, ${ll[0].toFixed(5)}` };
    }
    async function bukaRute() {
      rt = { moda: 'kaki', kondisi: 'lancar', a: null, b: null, hasil: null, tt: {}, G: null, kons: true, galat: null, sim: null, kamera: 'ikuti', simKec: 'auto', skalaModel: 2 };
      renderRute();
      try { rt.G = await AK.muatJaringan(); } catch (e) { if (rt) rt.galat = 'Data jaringan jalan (data/jaringan_jalan.json) gagal dimuat: ' + e.message; }
      if (!rt) return;
      A.mulaiKlik((ll, bgn) => {
        const t = titikRute(ll, bgn);
        if (!rt.a || rt.b) { rt.a = t; rt.b = null; rt.hasil = null; } else rt.b = t;
        hitungRute();
      }, null);
      renderRute();
    }
    const MOTORIS = k => k === 'motor' || k === 'mobil';
    function skalaKondisi(k, r) {      // kondisi padat: waktu di jalan dibagi faktor kecepatan (rute sama, karena faktornya seragam)
      const f = MOTORIS(k) ? AK.KONDISI[rt.kondisi][k] : 1;
      if (!r || f === 1) return r;
      const dJ = r.detikJalan / f;
      return { ...r, detikJalan: dJ, detik: dJ + r.detikAkses, waktu: r.waktu.map(w => w / f) };
    }
    function hitungRute() {
      if (!rt) return;
      hentikanSim(); rt.hasil = null; rt.tt = {};
      if (rt.G && rt.a && rt.b) {
        rt.G.tanpaKons = !rt.kons; rt.hasil = {};
        for (const k of Object.keys(AK.MODA_RUTE)) rt.hasil[k] = skalaKondisi(k, AK.cariRute(rt.G, k, rt.a.c, rt.b.c));
      }
      if (rt.a && rt.b && CONFIG.api && CONFIG.api.tomtomKey) {
        const tt = rt.tt;
        for (const k of ['motor', 'mobil']) {
          tt[k] = { status: 'memuat' };
          AK.ruteTomTom(rt.a.c, rt.b.c, k).then(h => Object.assign(tt[k], { status: 'ok' }, h)).catch(e => Object.assign(tt[k], { status: 'galat', pesan: e.message }))
            .then(() => { if (rt && rt.tt === tt) { if (!rt.sim) gambarRute(); renderRute(); } });
        }
      }
      gambarRute(); renderRute();
    }
    function gambarRute() {
      if (!rt) return;
      const r = rt.hasil && rt.hasil[rt.moda], t = rt.tt[rt.moda];
      const tt = MOTORIS(rt.moda) && t && t.status === 'ok' && t.garis.length > 1 ? t.garis : null;
      A.gambarRute({ a: rt.a && rt.a.c, b: rt.b && rt.b.c, garis: r ? r.garis : null, akses: r ? [[rt.a.c, r.ptA], [r.ptB, rt.b.c]] : [], garisTomTom: tt });
    }

    // ---------- simulasi perjalanan: ikon bergerak mengikuti rute, kecepatan per ruas sesuai bobot graf ----------
    function lintasanSim(r) {     // titik & waktu kumulatif (detik): akses jalan kaki -> rute jalan -> akses jalan kaki
      const vJalan = AK.KMJ_AKSES / 3.6, tA = r.aksesA / vJalan;
      const pts = [rt.a.c, ...r.garis, rt.b.c], wkt = [0, ...r.waktu.map(w => w + tA), r.detik];
      return { pts, wkt, tA, tB: r.detik - r.aksesB / vJalan };    // [0,tA] & [tB,akhir] = jalan kaki ke/dari jalan
    }
    function posisiPada(L, t) {
      let i = 1; while (i < L.wkt.length - 1 && L.wkt[i] < t) i++;
      const t0 = L.wkt[i - 1], t1 = L.wkt[i], f = t1 > t0 ? Math.min(1, Math.max(0, (t - t0) / (t1 - t0))) : 1, p = L.pts[i - 1], q = L.pts[i];
      return [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f];
    }
    const meterLL = (p, q) => { const k = Math.cos(p[1] * Math.PI / 180); return [(q[0] - p[0]) * 111320 * k, (q[1] - p[1]) * 110574]; };   // [timur, utara] m
    const arahLL = (p, q) => { const [x, y] = meterLL(p, q); return Math.hypot(x, y) < 0.05 ? null : (Math.atan2(x, y) * 180 / Math.PI + 360) % 360; };
    const sudutBeda = (a, b) => ((b - a + 540) % 360) - 180;
    let ikonSim = null;
    function aturIkon(ll, ikon) {
      if (!ikonSim) { ikonSim = document.createElement('div'); ikonSim.className = 'ak-ikon-sim'; document.body.appendChild(ikonSim); }
      const xy = ll && A.keLayar(ll), r = A.wadahPeta().getBoundingClientRect();
      if (!xy) { ikonSim.style.display = 'none'; return; }
      ikonSim.textContent = ikon; ikonSim.style.display = 'grid';
      ikonSim.style.left = (r.left + xy[0]) + 'px'; ikonSim.style.top = (r.top + xy[1]) + 'px';
    }
    function sembunyikanIkon() { if (ikonSim) { ikonSim.remove(); ikonSim = null; } }
    function hentikanSim() {
      if (rt && rt.sim) { cancelAnimationFrame(rt.sim.raf); rt.sim = null; }
      sembunyikanIkon();
      if (A.simHapus) A.simHapus();
    }
    // percepatan putar: mode "ikuti" diputar lebih pelan (≤ ~60 dtk) supaya kamera nyaman; tampilan atas ≤ ~20 dtk
    const PILIHAN_KEC = [1, 2, 5, 10, 20, 30, 60, 120, 180, 300, 600];
    const faktorAuto = (total, ikuti) => PILIHAN_KEC.find(f => total / f <= (ikuti ? 60 : 20)) || 600;
    // sudut sendi model 3D (radian, sumbu Z glTF = sumbu samping): ayunan kaki/lengan & putaran roda
    function sendiModel(moda, fase, putar) {
      const s = Math.sin(fase), j = {};
      if (moda === 'kaki') Object.assign(j, { kakiKiri: 0.5 * s, kakiKanan: -0.5 * s, lenganKiri: -0.45 * s, lenganKanan: 0.45 * s });
      else if (moda === 'sepeda') Object.assign(j, { kakiKiri: 0.3 * s, kakiKanan: -0.3 * s });
      if (moda !== 'kaki') { j.rodaDepan = -putar; j.rodaBelakang = -putar; }
      return j;
    }
    const LIHAT_DEPAN = { kaki: [4, 10, 25], sepeda: [1.5, 4, 10], motor: [0.6, 2, 6], mobil: [0.6, 2, 6] };   // detik ke depan (~6 m): arah hadap model
    const LIHAT_KAMERA = { kaki: [12, 25, 40], sepeda: [5, 10, 20], motor: [2.5, 5, 10], mobil: [2.5, 5, 10] };   // lebih jauh (~35 m): arah kamera, supaya tidak ikut tiap belokan kecil
    function mulaiSim() {
      const r = rt.hasil && rt.hasil[rt.moda]; if (!r) return;
      hentikanSim();
      const L = lintasanSim(r), total = r.detik;
      // titik asal/tujuan = tengah gedung: lewati bagian "di dalam gedung" supaya kamera ikuti tidak terjebak di dalam dinding
      const rGedung = t => { const b = (A.daftarBangunan() || []).find(x => x.nama === t.nama && x.center && Math.abs(x.center[0] - t.c[0]) < 1e-7 && Math.abs(x.center[1] - t.c[1]) < 1e-7);
        const l = b ? +(b.luas ?? b.luas_m2) : NaN; return Number.isFinite(l) && l > 0 ? Math.sqrt(l / Math.PI) + 4 : 0; };
      const vAkses = AK.KMJ_AKSES / 3.6, tKeluar = Math.min(r.aksesA, rGedung(rt.a)) / vAkses, tMasuk = total - Math.min(r.aksesB, rGedung(rt.b)) / vAkses;
      const sim = rt.sim = { faktor: 1, total, t: rt.kamera === 'ikuti' ? tKeluar : 0, raf: 0, akhir: performance.now(), arah: null, arahKam: null, fase: 0, putar: 0, llLalu: null };
      const faktorKini = () => rt.simKec === 'auto' ? faktorAuto(total, rt.kamera === 'ikuti' && !!A.simAtur) : rt.simKec;
      sim.faktor = faktorKini();
      const gambar = selesai => {
        const ll = posisiPada(L, sim.t), dtNyata = sim.dt || 0;
        const moda = (sim.t < L.tA - 0.5 || sim.t > L.tB + 0.5) ? 'kaki' : rt.moda;   // potongan akses ditempuh jalan kaki
        // arah hadap: dari posisi sekarang ke titik ~ beberapa meter di depan (dihaluskan supaya kamera tidak patah-patah)
        const arahKe = (daftar, lalu, laju) => {
          let tuju = null;
          for (const dt of daftar) { tuju = arahLL(ll, posisiPada(L, Math.min(total, sim.t + dt))); if (tuju !== null) break; }
          if (tuju === null && sim.llLalu) tuju = arahLL(sim.llLalu, ll);
          if (tuju === null) return lalu;
          return lalu === null ? tuju : (lalu + sudutBeda(lalu, tuju) * Math.min(1, dtNyata * laju) + 360) % 360;
        };
        sim.arah = arahKe(LIHAT_DEPAN[moda], sim.arah, 6);            // model: cepat menyesuaikan belokan
        sim.arahKam = arahKe(LIHAT_KAMERA[moda], sim.arahKam, 1.2);   // kamera: lambat & halus supaya tidak pusing
        // kecepatan di layar (m/dtk) -> animasi langkah & roda; dibatasi supaya tidak "kabur"
        const v = sim.llLalu && dtNyata > 0 && sim.modaLalu === moda ? Math.hypot(...meterLL(sim.llLalu, ll)) / dtNyata : 0;
        sim.fase += dtNyata * 2 * Math.PI * Math.min(moda === 'kaki' ? 3 : 1.6, v / (moda === 'kaki' ? 1.4 : 3));
        sim.putar += dtNyata * Math.min(v, 25) / 0.33;
        sim.llLalu = ll; sim.modaLalu = moda;
        const ikuti = rt.kamera === 'ikuti' && !!A.simAtur && sim.t <= tMasuk;
        if (A.simAtur) A.simAtur({ ll, arah: sim.arah || 0, arahKamera: sim.arahKam ?? sim.arah ?? 0, moda, skala: rt.skalaModel, sendi: sendiModel(moda, selesai ? 0 : sim.fase, sim.putar), ikuti: ikuti && !selesai });
        if (rt.kamera === 'ikuti' && A.simAtur) sembunyikanIkon(); else aturIkon(ll, AK.IKON_MODA[moda]);
      };
      const langkah = now => {
        if (!rt || rt.sim !== sim) return;
        sim.dt = Math.min(0.1, (now - sim.akhir) / 1000); sim.akhir = now;
        sim.faktor = faktorKini();
        sim.t = Math.min(total, sim.t + sim.dt * sim.faktor);
        gambar(false);
        const jam = document.getElementById('akJamSim'), bar = document.getElementById('akBarSim');
        if (jam) jam.textContent = `${fmtMenit(sim.t).replace('< 1 mnt', '0 mnt')} dari ${fmtMenit(total)}`;
        if (bar) bar.style.width = (100 * sim.t / total).toFixed(1) + '%';
        const fk = document.getElementById('akFaktorSim'); if (fk) fk.textContent = `diputar ${sim.faktor}×`;
        if (sim.t < total) sim.raf = requestAnimationFrame(langkah);
        else { sim.selesai = true; gambar(true); renderRute(); }
      };
      sim.raf = requestAnimationFrame(langkah);
      renderRute();
    }

    function renderRute() {
      if (!rt) return;
      const el = isi('Analisis Rute'), r = rt.hasil && rt.hasil[rt.moda], daftar = rt.G ? namaBangunanRute() : [];
      const pilihan = (sisi) => `<select class="ak-sel" data-sisi="${sisi}" style="margin-bottom:6px">
          <option value="">${rt[sisi] ? '📍 ' + rt[sisi].nama : (sisi === 'a' ? '— klik peta / pilih bangunan —' : '— lalu klik tujuan —')}</option>
          ${daftar.map((b, i) => `<option value="${i}">${b.nama}</option>`).join('')}</select>`;
      let isiHasil = '';
      if (rt.galat) isiHasil = `<div class="ak-ket" style="color:#b91c1c">${rt.galat}</div>`;
      else if (!rt.G) isiHasil = '<div class="ak-ket">Memuat jaringan jalan…</div>';
      else if (rt.a && rt.b && !r) isiHasil = `<div class="ak-ket" style="color:#b91c1c">Rute ${AK.MODA_RUTE[rt.moda].nama.toLowerCase()} tidak ditemukan di jaringan jalan OSM${rt.kons ? '' : ' (coba sertakan jalan berstatus konstruksi)'}.</div>`;
      else if (r) {
        const sim = rt.sim;
        isiHasil = `<div class="ak-lbl" style="margin-top:8px">Estimasi waktu · ${AK.MODA_RUTE[rt.moda].nama.toLowerCase()}${MOTORIS(rt.moda) ? ' · ' + AK.KONDISI[rt.kondisi].nama.toLowerCase() : ''}</div>
          <div class="ak-hasil">${fmtMenit(r.detik)} <span style="font-size:13px;font-weight:600;color:#6b7280">· ${fmtM(r.jalanM + r.aksesM)}</span></div>
          <ul class="ak-poin">
            <li><span>Lewat jalan</span><b>${fmtM(r.jalanM)}</b></li>
            <li><span>Jalan kaki ke/dari jalan</span><b>${fmtM(r.aksesM)}</b></li>
            ${r.namaJalan.length ? `<li><span>Melalui</span><b>${r.namaJalan.join(', ')}</b></li>` : ''}
            ${r.konsM > 20 ? `<li class="ak-awas"><span>⚠ Jalan berstatus konstruksi</span><b>${fmtM(r.konsM)}</b></li>` : ''}
          </ul>
          ${A.simAtur ? `<div class="ak-lbl" style="margin-top:6px">Tampilan simulasi</div>
          <div class="ak-seg" id="akKamera"><button data-kamera="ikuti" class="${rt.kamera === 'ikuti' ? 'aktif' : ''}">🎥 Ikuti (3D)</button><button data-kamera="atas" class="${rt.kamera === 'atas' ? 'aktif' : ''}">🗺 Dari atas</button></div>` : ''}
          <button class="ak-btn ${sim && !sim.selesai ? '' : 'utama'}" id="akSim">${sim && !sim.selesai ? '■ Hentikan simulasi' : `▶ Simulasikan perjalanan ${AK.IKON_MODA[rt.moda]}`}</button>
          ${sim ? `<div class="ak-sim"><div class="ak-sim-bar"><div id="akBarSim" style="width:${(100 * sim.t / sim.total).toFixed(1)}%"></div></div>
            <div class="ak-baris2" style="margin:4px 0 0"><span>⏱ <b id="akJamSim">${fmtMenit(sim.t).replace('< 1 mnt', '0 mnt')} dari ${fmtMenit(sim.total)}</b></span><span id="akFaktorSim">diputar ${sim.faktor}×</span></div>
            ${rt.kamera === 'ikuti' && A.simAtur && !sim.selesai ? '<div class="ak-ket" style="margin:4px 0 0">Geser (drag) peta untuk memutar kamera 360°, scroll untuk mendekat/menjauh.</div>' : ''}
            <div class="ak-seg ak-seg-kecil" id="akKecSim" title="Kecepatan putar">${['auto', 1, 5, 10, 30, 60].map(k => `<button data-kec="${k}" class="${String(rt.simKec) === String(k) ? 'aktif' : ''}">${k === 'auto' ? 'Auto' : k + '×'}</button>`).join('')}</div></div>` : ''}
          <div class="ak-grid" style="grid-template-columns:1fr 1fr;gap:6px">${Object.entries(AK.MODA_RUTE).map(([k, M]) => { const h = rt.hasil[k];
            return `<div class="ak-stat" data-moda="${k}" style="cursor:pointer;border:1px solid ${k === rt.moda ? 'var(--hijau,#1b5e3a)' : '#e5e7eb'};border-radius:9px;padding:6px 8px;background:#fff">
              <div class="ak-lbl">${AK.IKON_MODA[k]} ${M.nama}</div><b style="font-size:14px">${h ? fmtMenit(h.detik) : '–'}</b></div>`; }).join('')}</div>
          ${htmlTomTom()}
          <button class="ak-btn" id="akEksporRute" style="margin-top:8px">Ekspor rute (GeoJSON)</button>`;
      } else isiHasil = `<div class="ak-ket">${rt.a ? 'Klik titik atau bangunan <b>tujuan</b> di peta.' : 'Klik titik atau bangunan <b>asal</b> di peta, lalu tujuan. Bisa juga pilih bangunan dari daftar.'}</div>`;
      el.innerHTML = `<div class="ak-lbl">Moda</div>
        <div class="ak-seg">${Object.entries(AK.MODA_RUTE).map(([k, M]) => `<button data-moda="${k}" class="${rt.moda === k ? 'aktif' : ''}" title="${M.nama}">${M.nama === 'Jalan kaki' ? 'Kaki' : M.nama}</button>`).join('')}</div>
        ${MOTORIS(rt.moda) ? `<div class="ak-lbl">Kondisi lalu lintas</div>
        <div class="ak-seg" id="akKondisi">${Object.entries(AK.KONDISI).map(([k, K]) => `<button data-kondisi="${k}" class="${rt.kondisi === k ? 'aktif' : ''}">${K.nama}</button>`).join('')}</div>` : ''}
        <div class="ak-lbl"><span style="color:#16a34a">●</span> Asal</div>${pilihan('a')}
        <div class="ak-lbl"><span style="color:#dc2626">●</span> Tujuan</div>${pilihan('b')}
        <div style="display:flex;gap:6px"><button class="ak-btn" id="akTukarRute" ${rt.a && rt.b ? '' : 'disabled'}>⇅ Tukar</button><button class="ak-btn" id="akHapusRute">Hapus</button></div>
        <label class="ak-baris2" style="justify-content:flex-start;gap:6px;cursor:pointer"><input type="checkbox" id="akKonsRute" ${rt.kons ? 'checked' : ''}> Ikutkan jalan berstatus konstruksi</label>
        ${isiHasil}
        <details class="ak-metode"><summary>Metode & asumsi</summary><ul>
          <li>Rute tercepat: algoritma Dijkstra pada jaringan jalan OpenStreetMap${rt.G && rt.G.J.sumber ? ` (${rt.G.J.sumber.replace(/^.*ODbL\), /, '').replace(/T.*$/, '')})` : ''}</li>
          <li>Jalan kaki ${AK.MODA_RUTE.kaki.kmj()} km/j · sepeda ${AK.MODA_RUTE.sepeda.kmj()} km/j</li>
          <li>Lancar: mobil ${AK.KMJ_MOBIL.residential}–${AK.KMJ_MOBIL.primary} km/j, motor ${AK.KMJ_MOTOR.residential}–${AK.KMJ_MOTOR.primary} km/j = kecepatan arus bebas dasar (vBD) PKJI 2023 jalan perkotaan (Tabel 4-12: 4/2-T mobil 61, motor 48; 2/2-TT mobil 44, motor 40), dibatasi PM 111/2015 (perkotaan 50, permukiman 30 km/j). Kondisi ideal dianggap berlaku; tipe jalan ditebak dari kelas OSM</li>
          <li>Padat (skenario asumsi): kecepatan mobil ×${AK.KONDISI.padat.mobil}, motor ×${AK.KONDISI.padat.motor} karena motor bisa selap-selip</li>
          <li>Jaringan OSM dirapikan (asumsi): celah ujung jalan ≤ 30 m disambung, bukaan median ≤ 40 m pada jalan berjalur ganda, jalan searah tanpa jalur pasangan dianggap dua arah, dan 1 koreksi manual (akses Masjid Negara)</li>
          <li>Belum termasuk lampu merah dan parkir</li>
          <li>Simulasi: model 3D bergerak sesuai kecepatan tiap ruas (diputar dipercepat), kamera mengikuti dari belakang; model kendaraan dibuat sendiri (low-poly); ukurannya diperbesar 2× supaya terlihat di antara gedung (bukan skala 1:1)</li>
          <li>Data jalan © OpenStreetMap contributors (ODbL)</li></ul></details>`;
      el.querySelectorAll('.ak-seg button[data-moda], .ak-stat[data-moda]').forEach(b => b.onclick = () => { hentikanSim(); rt.moda = b.dataset.moda; gambarRute(); renderRute(); });
      el.querySelectorAll('.ak-seg button[data-kondisi]').forEach(b => b.onclick = () => { rt.kondisi = b.dataset.kondisi; hitungRute(); });
      el.querySelectorAll('select[data-sisi]').forEach(s => s.onchange = () => {
        const b = daftar[+s.value]; if (!b) return;
        rt[s.dataset.sisi] = { c: b.center, nama: b.nama }; hitungRute();
      });
      document.getElementById('akTukarRute').onclick = () => { [rt.a, rt.b] = [rt.b, rt.a]; hitungRute(); };
      document.getElementById('akHapusRute').onclick = () => { hentikanSim(); rt.a = rt.b = null; rt.hasil = null; rt.tt = {}; A.bersihkanGambar(); renderRute(); };
      document.getElementById('akKonsRute').onchange = e => { rt.kons = e.target.checked; hitungRute(); };
      el.querySelectorAll('#akKamera button').forEach(b => b.onclick = () => {
        rt.kamera = b.dataset.kamera;
        const ll = rt.sim && rt.sim.llLalu;   // pindah ke tampilan atas di tengah simulasi: mundurkan kamera ke posisi kendaraan
        if (ll && rt.kamera === 'atas' && A.terbang) setTimeout(() => A.terbang({ center: ll, zoom: 16.8, pitch: 45, bearing: rt.sim ? rt.sim.arah || 0 : 0 }), 50);
        renderRute();
      });
      el.querySelectorAll('#akKecSim button').forEach(b => b.onclick = () => { rt.simKec = b.dataset.kec === 'auto' ? 'auto' : +b.dataset.kec; renderRute(); });
      const bs = document.getElementById('akSim');
      if (bs) bs.onclick = () => { if (rt.sim && !rt.sim.selesai) { hentikanSim(); renderRute(); } else mulaiSim(); };
      const ek = document.getElementById('akEksporRute');
      if (ek && r) ek.onclick = () => {
        const fc = { type: 'FeatureCollection', features: Object.entries(rt.hasil).filter(([, h]) => h).map(([k, h]) => ({ type: 'Feature',
          properties: { moda: AK.MODA_RUTE[k].nama, asal: rt.a.nama, tujuan: rt.b.nama, waktu_menit: +(h.detik / 60).toFixed(1), jarak_jalan_m: +h.jalanM.toFixed(1),
            jarak_akses_m: +h.aksesM.toFixed(1), konstruksi_m: +h.konsM.toFixed(1), sumber: 'Digital Twin KIPP · analisis rute (OSM, kecepatan asumsi)' },
          geometry: { type: 'LineString', coordinates: [rt.a.c, ...h.garis, rt.b.c] } })) };
        const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(fc, null, 2)], { type: 'application/geo+json' }));
        a.download = 'analisis_rute_kipp.geojson'; a.click();
      };
    }
    function htmlTomTom() {
      if (!MOTORIS(rt.moda)) return '';
      const nm = rt.moda === 'motor' ? 'motor' : 'mobil';
      const kotak = isi => `<div style="margin-top:8px;border:1px solid #e9d5ff;background:#faf5ff;border-radius:10px;padding:8px 10px">
        <div class="ak-lbl" style="color:#7e22ce;font-weight:600">TomTom · ${nm}, data lalu lintas</div>${isi}</div>`;
      if (!(CONFIG.api && CONFIG.api.tomtomKey)) return kotak('<div class="ak-ket" style="margin:0">Belum aktif: isi <code>tomtomKey</code> di config.js.</div>');
      const t = rt.tt[rt.moda]; if (!t) return '';
      if (t.status === 'memuat') return kotak('<div class="ak-ket" style="margin:0">Meminta rute ke TomTom…</div>');
      if (t.status === 'galat') return kotak(`<div class="ak-ket" style="margin:0;color:#b91c1c">${t.pesan}</div>`);
      const og = rt.hasil && rt.hasil[rt.moda];
      const ul = [['Jarak', fmtM(t.jalanM)], t.detikTanpaMacet && ['Tanpa macet', fmtMenit(t.detikTanpaMacet)], t.detikHistoris && ['Rata-rata historis', fmtMenit(t.detikHistoris)],
        t.macetDetik > 30 && ['Tambahan karena macet', '+' + fmtMenit(t.macetDetik)], og && ['Hasil graf OSM', fmtMenit(og.detik)]].filter(Boolean);
      const beda = og && Math.abs(t.jalanM - og.jalanM) > Math.max(300, 0.3 * og.jalanM);
      return kotak(`<div class="ak-hasil" style="font-size:17px;margin:0">${fmtMenit(t.detik)}</div>
        <ul class="ak-poin">${ul.map(([a, b]) => `<li><span>${a}</span><b>${b}</b></li>`).join('')}
        ${beda ? '<li class="ak-awas"><span>⚠ Rute beda jauh dari OSM, peta TomTom mungkin belum memuat jalan baru IKN</span></li>' : ''}</ul>
        <div class="ak-ket" style="margin:4px 0 0"><span style="color:#9333ea">╍╍</span> rute TomTom di peta</div>`);
    }
    function tutupRute() { hentikanSim(); rt = null; }
  };
})();
