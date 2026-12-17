// ======================= UI versi Cesium, dibuat SAMA dengan app_maplibre.js =======================
// detail bangunan, cari, lompat ke, tab, sidebar, legenda, sensor live, koordinat, jam WITA, kontrol navigasi
const $ = id => document.getElementById(id);
let dataBangunan = [], gedungTertinggi = null;
// Jam WITA real-time (UTC+8)
setInterval(() => {
  const now = new Date();
  const wita = new Date(now.getTime() + (8 * 3600000) + (now.getTimezoneOffset() * 60000));
  $('jamWita').innerText = wita.toTimeString().slice(0, 8) + ' WITA';
}, 1000);

// Sidebar, legenda, panel sensor
$('btnSidebar').onclick = () => {
  document.body.classList.toggle('sidebar-tutup');
  $('btnSidebar').innerText = document.body.classList.contains('sidebar-tutup') ? '›' : '‹';
};
{ const j = document.querySelector('#toggleLegenda span'); if (j) j.textContent = 'TUTUPAN LAHAN · KIPP'; }
$('legend').innerHTML = htmlLegendaTutupan(TUTUPAN);
$('toggleLegenda').onclick = () => {
  const leg = $('legend'); leg.classList.toggle('terlipat');
  $('ikonLeg').innerText = leg.classList.contains('terlipat') ? '▸' : '▾';
};
$('tutupBeranda').onclick = () => $('modalBeranda').style.display = 'none';
{ const p = document.querySelector('.beranda-box p'); if (p) p.innerHTML = p.innerHTML.replace('<b>MapLibre GL JS</b>', '<b>CesiumJS</b>'); }

// Kategori US AQI (EPA)
function kategoriAqi(v) {
  if (!Number.isFinite(v)) return ['–', '#9ca3af'];
  return v <= 50 ? ['Baik', '#16a34a'] : v <= 100 ? ['Sedang', '#ca8a04'] : v <= 150 ? ['Tidak sehat (sensitif)', '#ea580c']
    : v <= 200 ? ['Tidak sehat', '#dc2626'] : v <= 300 ? ['Sangat tidak sehat', '#7c3aed'] : ['Berbahaya', '#7f1d1d'];
}
// Sensor lingkungan live sekarang ada di Alat Peta > Sensor (alat_kipp.js)

// Panel detail bangunan (kanan atas)
function tampilkanDetail(p) {
  document.querySelectorAll('.ak-panel').forEach(x => x.classList.add('ak-tersembunyi'));
  $('panelDetail').style.display = 'block';
  { const s = document.querySelector('#panelDetail .detail-sub'); if (s) s.textContent = 'DETAIL MODEL 3D'; }
  $('detNama').innerText = p.nama || p.id || 'Bangunan';
  $('detTabel').innerHTML = `
    <tr><td>ID</td><td>${p.id || '-'}</td></tr>
    <tr><td>Jenis</td><td>${p.jenis || '-'}</td></tr>
    <tr><td>Tinggi bangunan</td><td>${p.tinggi_m ?? p.tinggi} m</td></tr>
    <tr><td>Luas tapak</td><td>${p.luas_m2 ?? p.luas} m²</td></tr>
    <tr><td>Jumlah lantai (OSM)</td><td>${p.lantai_osm ?? p.lantai}</td></tr>
  `;
}
$('tutupDetail').onclick = () => {
  $('panelDetail').style.display = 'none';
  document.querySelectorAll('.ak-panel').forEach(x => x.classList.remove('ak-tersembunyi'));
  if (window.pilihBangunan) window.pilihBangunan(null);
};

viewerReady.then(viewer => {
  const scene = viewer.scene, camera = viewer.camera, C = Cesium;
  window.map = null;   // (tidak ada objek map MapLibre di halaman ini)

  // ---- data bangunan untuk cari & lompat (struktur sama dengan dataBangunan MapLibre)
  const ds = window.dsBangunan;
  const ents = ds ? ds.entities.values : [];
  const gv = (e, k) => e.properties[k] ? e.properties[k].getValue() : undefined;
  for (const e of ents) {
    const item = { id: gv(e, 'id'), nama: e.name || gv(e, 'id'), jenis: gv(e, 'jenis') || 'Lainnya', tinggi: Number(gv(e, 'tinggi_m')) || 5,
      tinggi_m: gv(e, 'tinggi_m'), luas_m2: gv(e, 'luas_m2') ?? '-', lantai_osm: gv(e, 'lantai_osm') ?? '-', center: [gv(e, 'lon_c'), gv(e, 'lat_c')], ent: e };
    dataBangunan.push(item);
    if (!gedungTertinggi || item.tinggi > gedungTertinggi.tinggi) gedungTertinggi = item;
  }
  if (gedungTertinggi) $('btnTertinggi').innerText = `Gedung tertinggi (${gedungTertinggi.tinggi} m)`;

  // ---- flyTo setara map.flyTo({center, zoom, pitch, bearing}) MapLibre
  const MPP0 = 78271.517;
  function flyTo({ center, zoom, pitch = 48, bearing = camera.heading * 180 / Math.PI }, durasi = 1.6) {
    const [lon, lat] = center, mpp = MPP0 * Math.cos(lat * Math.PI / 180) / 2 ** zoom;
    const jarak = mpp * viewer.canvas.clientHeight / 2 / Math.tan(camera.frustum.fovy / 2);
    let h = 0; const g = scene.globe.getHeight(C.Cartographic.fromDegrees(lon, lat)); if (Number.isFinite(g)) h = g;
    camera.flyToBoundingSphere(new C.BoundingSphere(C.Cartesian3.fromDegrees(lon, lat, h), 0),
      { offset: new C.HeadingPitchRange(C.Math.toRadians(bearing), C.Math.toRadians(-(90 - Math.max(pitch, 5))), jarak), duration: durasi });
  }
  window.flyToSetara = flyTo;

  // ---- pilih bangunan: detail + sorot kuning + terbang ke bangunan (jarak otomatis dari ukuran model)
  let dipilih = [];
  function pilihBangunan(b) {
    for (const d of dipilih) { d._dipilih = false; d.polygon.material = window.warnaBangunan(d); }
    dipilih = [];
    if (window.sorotLod2) window.sorotLod2([]);
    if (!b) return;
    tampilkanDetail(b);
    const e = b.ent;
    if (e) {
      // bangunan yang digabung ke satu fasilitas (mis. RS Hermina + gedung parkirnya) disorot & di-zoom bersama
      const fas = e.properties && e.properties.fasilitas ? e.properties.fasilitas.getValue() : null;
      const grup = fas ? ds.entities.values.filter(x => x.properties && x.properties.fasilitas && x.properties.fasilitas.getValue() === fas) : [e];
      for (const d of grup) { d._dipilih = true; d.polygon.material = window.warnaBangunan(d); }
      dipilih = grup;
      if (window.sorotLod2) window.sorotLod2(grup.map(d => d.properties.id.getValue()));
      // zoom setara fitBounds MapLibre: tapak bangunan mengisi ±1/3 tinggi layar
      let ukuran = Math.sqrt(Number(b.luas_m2) || 400), pusat = b.center;
      try {
        const pos = grup.flatMap(d => d.polygon.hierarchy.getValue(C.JulianDate.now()).positions.map(q => C.Cartographic.fromCartesian(q)));
        const lo = pos.map(q => q.longitude), la = pos.map(q => q.latitude);
        ukuran = Math.max((Math.max(...lo) - Math.min(...lo)) * 6378137 * Math.cos(la[0]), (Math.max(...la) - Math.min(...la)) * 6378137, 15);
        if (grup.length > 1) pusat = [C.Math.toDegrees((Math.max(...lo) + Math.min(...lo)) / 2), C.Math.toDegrees((Math.max(...la) + Math.min(...la)) / 2)];
      } catch (err) { }
      const lat = pusat[1], z = Math.log2(MPP0 * Math.cos(lat * Math.PI / 180) * viewer.canvas.clientHeight / (ukuran * 3.2));
      flyTo({ center: pusat, zoom: Math.max(15.5, Math.min(18.6, z)), pitch: 55 });
    } else if (b.center) flyTo({ center: b.center, zoom: 17.5, pitch: 55 });
  }
  window.pilihBangunan = pilihBangunan;

  // ---- klik bangunan → panel detail (alat aktif tidak diganggu)
  const h = new C.ScreenSpaceEventHandler(scene.canvas);
  h.setInputAction(ev => {
    if (window.modeKlikAlat) return;
    const o = scene.pick(ev.position); let e = o && o.id;
    if (e && e._lod2 && e._lod1) e = e._lod1;          // klik model LOD2 -> bangunan LOD1 pasangannya
    if (e instanceof C.Entity && ds && ds.entities.contains(e)) {
      const b = dataBangunan.find(x => x.ent === e); if (b) pilihBangunan(b);
    }
  }, C.ScreenSpaceEventType.LEFT_CLICK);
  // sorot saat kursor di atas bangunan (warna lebih terang; satu fasilitas menyala bersama)
  let kunciHover = null, grupHover = [];
  const gvE = (x, k) => x && x.properties && x.properties[k] ? x.properties[k].getValue() : undefined;
  function aturHover(k) {
    if (k === kunciHover) return; kunciHover = k;
    for (const x of grupHover) { x._hover = false; x.polygon.material = window.warnaBangunan(x); }
    grupHover = k && ds ? ds.entities.values.filter(x => AlatKIPP.kunciHover({ fasilitas: gvE(x, 'fasilitas'), id: gvE(x, 'id') }) === k) : [];
    for (const x of grupHover) { x._hover = true; x.polygon.material = window.warnaBangunan(x); }
    if (window.hoverLod2) window.hoverLod2(k);
  }
  scene.canvas.addEventListener('mouseleave', () => aturHover(null));
  h.setInputAction(ev => {
    const o = scene.pick(ev.endPosition), e0 = o && o.id, e = e0 && e0._lod2 && e0._lod1 ? e0._lod1 : e0;
    if (window.modeKlikAlat) aturHover(null);
    else if (e0 && e0._lod2 && !e0._lod1) aturHover('lod2:' + e0._lod2.id);
    else aturHover(e instanceof C.Entity && ds && ds.entities.contains(e) ? AlatKIPP.kunciHover({ fasilitas: gvE(e, 'fasilitas'), id: gvE(e, 'id') }) : null);
    if (!window.modeKlikAlat && e0 && e0._lod2 && !e0._lod1 && window.AlatKIPP) {   // model LOD2 tanpa pasangan LOD1 (mis. gereja)
      const r = scene.canvas.getBoundingClientRect(); scene.canvas.style.cursor = '';
      return AlatKIPP.tooltip(r.left + ev.endPosition.x, r.top + ev.endPosition.y, { nama: e0._lod2.nama, nama_sumber: 'OSM name', tinggi_m: e0._lod2.tinggi });
    }
    const bgn = !window.modeKlikAlat && e instanceof C.Entity && ds && ds.entities.contains(e);
    scene.canvas.style.cursor = window.modeKlikAlat ? scene.canvas.style.cursor : bgn ? 'pointer' : '';
    // tooltip nama & tinggi bangunan (seperti Naraga)
    if (bgn && window.AlatKIPP) {
      const gv = k => e.properties && e.properties[k] ? e.properties[k].getValue() : undefined, r = scene.canvas.getBoundingClientRect();
      AlatKIPP.tooltip(r.left + ev.endPosition.x, r.top + ev.endPosition.y, { nama: e.name, nama_sumber: gv('nama_sumber'), id: gv('id'), kompleks: gv('kompleks'), jenis: gv('jenis'), tinggi_m: gv('tinggi_m') });
    } else if (window.AlatKIPP) AlatKIPP.tooltip(0, 0, null);
  }, C.ScreenSpaceEventType.MOUSE_MOVE);

  // ---- pencarian bangunan
  const inputCari = $('cari'), boxHasil = $('hasilCari');
  inputCari.addEventListener('input', () => {
    const q = inputCari.value.trim().toLowerCase();
    if (!q) { boxHasil.style.display = 'none'; return; }
    const cocok = dataBangunan.filter(b => String(b.id).toLowerCase().includes(q) || String(b.nama).toLowerCase().includes(q) || b.jenis.toLowerCase().includes(q)).slice(0, 8);
    boxHasil.innerHTML = cocok.length
      ? cocok.map((b, i) => `<div class="item-cari" data-idx="${i}"><b>${b.nama}</b> · <small>${b.jenis} (${b.tinggi} m)</small></div>`).join('')
      : '<div class="item-cari">Tidak ditemukan</div>';
    boxHasil.style.display = 'block';
    boxHasil.querySelectorAll('[data-idx]').forEach(el => el.onclick = () => {
      const b = cocok[Number(el.dataset.idx)];
      pilihBangunan(b); boxHasil.style.display = 'none'; inputCari.blur();
    });
  });

  // ---- chip lompat cepat
  $('btnKipp').onclick = () => flyTo({ center: [CONFIG.pusat.lon, CONFIG.pusat.lat], zoom: 14.5, pitch: 48, bearing: -10 });
  $('btnTertinggi').onclick = () => { if (gedungTertinggi) pilihBangunan(gedungTertinggi); };
  $('btnPemerintahan').onclick = () => {
    const pem = dataBangunan.find(b => b.jenis === 'Pemerintahan');
    if (pem) pilihBangunan(pem);
  };

  // ---- tab Beranda / Peta / Twin (perilaku sama dengan MapLibre: Peta = tampak atas, Twin = miring)
  document.querySelectorAll('#tabs button').forEach(btn => btn.onclick = () => {
    const mode = btn.dataset.tab;
    if (mode === 'beranda') { $('modalBeranda').style.display = 'grid'; return; }
    document.querySelectorAll('#tabs button').forEach(b => b.classList.remove('aktif'));
    btn.classList.add('aktif');
    const c = pusatLonLat() || [CONFIG.pusat.lon, CONFIG.pusat.lat];
    if (mode === 'peta') flyTo({ center: c, zoom: zoomSetara(), pitch: 0, bearing: 0 }, 1);
    else flyTo({ center: c, zoom: zoomSetara(), pitch: 48, bearing: -10 }, 1);
  });

  // ---- kontrol navigasi (+, −, kompas)
  const tinggiKamera = () => camera.positionCartographic.height;
  $('btnZoomIn').onclick = () => camera.zoomIn(Math.max(tinggiKamera() * 0.4, 20));
  $('btnZoomOut').onclick = () => camera.zoomOut(Math.max(tinggiKamera() * 0.6, 20));
  $('btnKompas').onclick = () => {
    const c = pusatLonLat(); if (!c) { camera.setView({ orientation: { heading: 0, pitch: camera.pitch, roll: 0 } }); return; }
    flyTo({ center: c, zoom: zoomSetara(), pitch: 90 + C.Math.toDegrees(camera.pitch), bearing: 0 }, 0.8);
  };
  scene.postRender.addEventListener(() => { $('jarum').style.transform = `rotate(${-C.Math.toDegrees(camera.heading)}deg)`; });

  // ---- titik pusat layar & zoom setara MapLibre (untuk status bar)
  function pusatLonLat() {
    const cv = scene.canvas, ray = camera.getPickRay(new C.Cartesian2(cv.clientWidth / 2, cv.clientHeight / 2));
    const p = ray && scene.globe.pick(ray, scene); if (!p) return null;
    const g = C.Cartographic.fromCartesian(p); return [C.Math.toDegrees(g.longitude), C.Math.toDegrees(g.latitude)];
  }
  function zoomSetara() {
    const cv = scene.canvas, ray = camera.getPickRay(new C.Cartesian2(cv.clientWidth / 2, cv.clientHeight / 2));
    const p = ray && scene.globe.pick(ray, scene); if (!p) return 14.5;
    const jarak = C.Cartesian3.distance(camera.positionWC, p), lat = C.Cartographic.fromCartesian(p).latitude;
    const mpp = jarak * 2 * Math.tan(camera.frustum.fovy / 2) / cv.clientHeight;
    return Math.log2(MPP0 * Math.cos(lat) / mpp);
  }
  // ---- status koordinat (format sama dengan MapLibre)
  let tunda = 0;
  scene.postRender.addEventListener(() => {
    if (++tunda % 6) return;
    const c = pusatLonLat(); if (!c) return;
    $('statusBar').innerText = `${c[1].toFixed(5)}°, ${c[0].toFixed(5)}° · EPSG:4326 · z${zoomSetara().toFixed(1)}`;
  });
});
