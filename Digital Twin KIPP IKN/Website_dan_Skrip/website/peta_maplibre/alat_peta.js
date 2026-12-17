// alat_peta.js (MapLibre): adapter mesin peta untuk alat_kipp.js (modul Alat Peta bersama dengan versi Cesium)
window.initAlatPeta = function (map) {
  if (window._alatPetaSiap) return; window._alatPetaSiap = true;
  const kosong = () => ({ type: 'FeatureCollection', features: [] });
  function pastikanLayer() {
    if (map.getSource('ak-gambar')) return;
    map.addSource('ak-gambar', { type: 'geojson', data: kosong() });
    map.addLayer({ id: 'ak-fill', type: 'fill', source: 'ak-gambar', filter: ['==', '$type', 'Polygon'], paint: { 'fill-color': '#1b5e3a', 'fill-opacity': 0.18 } });
    map.addLayer({ id: 'ak-line', type: 'line', source: 'ak-gambar', filter: ['!=', '$type', 'Point'], paint: { 'line-color': '#1b5e3a', 'line-width': 2.5 } });
    map.addLayer({ id: 'ak-titik', type: 'circle', source: 'ak-gambar', filter: ['==', '$type', 'Point'],
      paint: { 'circle-radius': 5, 'circle-color': '#1b5e3a', 'circle-stroke-width': 2, 'circle-stroke-color': '#fff' } });
    map.addSource('ak-rute', { type: 'geojson', data: kosong() });   // Analisis Rute
    const bulat = { 'line-join': 'round', 'line-cap': 'round' };
    map.addLayer({ id: 'ak-rute-tepi', type: 'line', source: 'ak-rute', filter: ['==', ['get', 'j'], 'rute'], layout: bulat, paint: { 'line-color': '#fff', 'line-width': 9 } });
    map.addLayer({ id: 'ak-rute-garis', type: 'line', source: 'ak-rute', filter: ['==', ['get', 'j'], 'rute'], layout: bulat, paint: { 'line-color': '#2563eb', 'line-width': 5 } });
    map.addLayer({ id: 'ak-rute-tomtom', type: 'line', source: 'ak-rute', filter: ['==', ['get', 'j'], 'tomtom'], layout: bulat, paint: { 'line-color': '#9333ea', 'line-width': 3.5, 'line-dasharray': [2, 1.2] } });
    map.addLayer({ id: 'ak-rute-akses', type: 'line', source: 'ak-rute', filter: ['==', ['get', 'j'], 'akses'], paint: { 'line-color': '#4b5563', 'line-width': 2.5, 'line-dasharray': [2, 1.5] } });
    map.addLayer({ id: 'ak-rute-titik', type: 'circle', source: 'ak-rute', filter: ['==', '$type', 'Point'],
      paint: { 'circle-radius': 7, 'circle-color': ['get', 'warna'], 'circle-stroke-width': 3, 'circle-stroke-color': '#fff' } });
    map.addSource('ak-sensor', { type: 'geojson', data: kosong() });
    map.addLayer({ id: 'ak-sensor', type: 'circle', source: 'ak-sensor',
      paint: { 'circle-radius': ['get', 'r'], 'circle-color': ['get', 'warna'], 'circle-opacity': 0.9, 'circle-stroke-width': 2, 'circle-stroke-color': '#fff' } });
    map.on('click', 'ak-sensor', e => new maplibregl.Popup({ closeButton: false, maxWidth: '260px' }).setLngLat(e.lngLat)
      .setHTML(`<div style="font-size:12px">${e.features[0].properties.judul}</div>`).addTo(map));
    map.on('mouseenter', 'ak-sensor', () => map.getCanvas().style.cursor = 'pointer');
    map.on('mouseleave', 'ak-sensor', () => map.getCanvas().style.cursor = window.modeKlikAlat ? 'crosshair' : '');
  }

  // ---- klik peta untuk menggambar / mengukur
  let fnKlik = null, fnSelesai = null;
  map.on('click', e => {
    if (!fnKlik) return;
    const f = map.getLayer('lyr-bangunan') ? map.queryRenderedFeatures(e.point, { layers: ['lyr-bangunan'] }) : [];
    fnKlik([e.lngLat.lng, e.lngLat.lat], f.length ? f[0].properties : null);
  });
  map.on('dblclick', e => { if (fnSelesai) { e.preventDefault(); fnSelesai(); } });

  // ---- citra Sentinel-2 tahunan (Seri Waktu & Bandingkan Citra), disisipkan di bawah bangunan 3D
  const LYR = id => 'ak-citra-' + id;
  function tambahCitra(m, id) {
    const c = AlatKIPP.citra(id); if (!c) return;
    if (!m.getSource('ak-src-' + id)) m.addSource('ak-src-' + id, { type: 'raster', tiles: [c.url], tileSize: 256, maxzoom: 15, attribution: c.atribusi });
    if (!m.getLayer(LYR(id))) m.addLayer({ id: LYR(id), type: 'raster', source: 'ak-src-' + id, paint: { 'raster-fade-duration': 0 } }, m.getLayer('lyr-bangunan') ? 'lyr-bangunan' : undefined);
  }
  function setCitra(m, id) {
    if (id) tambahCitra(m, id);
    for (const l of m.getStyle().layers) if (l.id.startsWith('ak-citra-')) m.setLayoutProperty(l.id, 'visibility', l.id === LYR(id) ? 'visible' : 'none');
  }
  // ---- belah layar: peta kedua (salinan gaya) ditumpuk & dipotong dengan clip-path, kamera disinkronkan
  let map2 = null, wadah2 = null, sinkron = null;

  // ---- tombol extent (di bawah tombol zoom, seperti Naraga)
  const keExtent = () => {
    const [b, s_, t, u] = CONFIG.aoiRect, kam = map.cameraForBounds([[b, s_], [t, u]], { padding: 40 });
    map.flyTo({ center: kam.center, zoom: kam.zoom, pitch: 45, bearing: -10, duration: 1400 });
  };
  map.addControl({
    onAdd() { const d = document.createElement('div'); d.className = 'maplibregl-ctrl maplibregl-ctrl-group';
      d.innerHTML = '<button type="button" title="Zoom ke extent KIPP" aria-label="Zoom ke extent KIPP" style="display:grid;place-items:center"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="#333" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg></button>';
      d.querySelector('button').onclick = keExtent; return d; },
    onRemove() {}
  }, 'top-right');

  // ---- tooltip bangunan saat kursor di atasnya
  map.on('mousemove', e => {
    const hover = k => window.aturHoverBangunan && window.aturHoverBangunan(k);
    if (window.modeKlikAlat || !map.getLayer('lyr-bangunan')) { hover(null); return AlatKIPP.tooltip(0, 0, null); }
    const f = map.queryRenderedFeatures(e.point, { layers: ['lyr-bangunan', 'lyr-bangunan-hover', 'lyr-lod2-klik'].filter(l => map.getLayer(l)) });
    const p = f.length ? f[0].properties : null;
    AlatKIPP.tooltip(e.originalEvent.clientX, e.originalEvent.clientY, p);
    hover(AlatKIPP.kunciHover(p)); map.getCanvas().style.cursor = p ? 'pointer' : '';
  });
  map.getCanvas().addEventListener('mouseleave', () => { AlatKIPP.tooltip(0, 0, null); if (window.aturHoverBangunan) window.aturHoverBangunan(null); });

  // ---- simulasi rute 3D: model kendaraan (kendaraan_m.js, three.js) + kamera orang-ketiga
  let simKamera = null;
  const ZOOM_KAMERA = { kaki: 21.0, sepeda: 20.8, motor: 20.6, mobil: 20.2 };   // zoom awal; bisa diubah dengan scroll
  let geserZoom = 0;
  // scroll mouse saat kamera mengikuti: dekat/jauh (scrollZoom bawaan dimatikan sementara karena kamera dikunci tiap frame)
  map.getCanvasContainer().addEventListener('wheel', e => {
    if (!simKamera) return;
    e.preventDefault(); e.stopPropagation();
    geserZoom = Math.min(2.5, Math.max(-4, geserZoom - e.deltaY * 0.002));
  }, { passive: false, capture: true });
  // geser (drag) mouse saat kamera mengikuti: putar 360° mengelilingi kendaraan & ubah kemiringan
  let putarKam = 0, miringKam = 62, seret = null;
  const wadah = map.getCanvasContainer();
  wadah.addEventListener('pointerdown', e => { if (simKamera) { seret = [e.clientX, e.clientY]; e.stopPropagation(); } }, true);
  window.addEventListener('pointermove', e => {
    if (!seret || !simKamera) return;
    putarKam = (putarKam - (e.clientX - seret[0]) * 0.35) % 360;
    miringKam = Math.min(85, Math.max(0, miringKam - (e.clientY - seret[1]) * 0.25));
    seret = [e.clientX, e.clientY];
  });
  window.addEventListener('pointerup', () => { seret = null; });
  const HANDLER = ['dragRotate', 'dragPan', 'touchZoomRotate', 'touchPitch', 'keyboard', 'doubleClickZoom'];
  function lepasKameraSim() {
    seret = null;
    if (!simKamera) return;
    map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 }); map.setMaxZoom(simKamera.maxZoom);
    if (simKamera.scroll) map.scrollZoom.enable();
    for (const h of HANDLER) if (simKamera.aktif[h]) map[h].enable();
    simKamera = null;
  }

  AlatKIPP.init({
    wadahPeta: () => map.getContainer(),
    simAtur: o => {
      if (window.KendaraanSimM) KendaraanSimM.atur(o);
      if (o.ikuti) {
        if (!simKamera) {   // masuk mode ikuti: simpan pose kamera sekarang untuk transisi halus
          const c = map.getCenter();
          simKamera = { maxZoom: map.getMaxZoom(), scroll: map.scrollZoom.isEnabled(), t0: performance.now(),
            awal: { c: [c.lng, c.lat], z: map.getZoom(), b: map.getBearing(), p: map.getPitch(), pad: map.getPadding().top || 0 } };
          simKamera.aktif = Object.fromEntries(HANDLER.map(h => [h, map[h] && map[h].isEnabled()]));
          for (const h of HANDLER) if (simKamera.aktif[h]) map[h].disable();
          map.setMaxZoom(24); map.scrollZoom.disable();
        }
        const h = map.getCanvas().clientHeight;
        let v = { c: o.ll, z: Math.min(23.5, (ZOOM_KAMERA[o.moda] || 20.5) + geserZoom), b: (o.arahKamera ?? o.arah) + putarKam, p: miringKam, pad: Math.round(h * 0.3) };
        const k0 = Math.min(1, (performance.now() - simKamera.t0) / 1500);
        if (k0 < 1) {
          const k = k0 < 0.5 ? 4 * k0 ** 3 : 1 - (-2 * k0 + 2) ** 3 / 2, a = simKamera.awal, L = (x, y) => x + (y - x) * k;
          v = { c: [L(a.c[0], v.c[0]), L(a.c[1], v.c[1])], z: L(a.z, v.z), b: a.b + ((((v.b - a.b) % 360) + 540) % 360 - 180) * k, p: L(a.p, v.p), pad: L(a.pad, v.pad) };
        }
        map.jumpTo({ center: v.c, bearing: v.b, pitch: v.p, zoom: v.z, padding: { top: v.pad, bottom: 0, left: 0, right: 0 } });
      } else lepasKameraSim();
    },
    simHapus: () => { if (window.KendaraanSimM) KendaraanSimM.hapus(); lepasKameraSim(); },
    keLayar: ll => { const p = map.project(ll); return [p.x, p.y]; },
    terbang: v => map.flyTo({ ...v, duration: 1600 }),
    mulaiKlik: (klik, selesai) => {
      pastikanLayer(); fnKlik = klik; fnSelesai = selesai; window.modeKlikAlat = true;
      map.doubleClickZoom.disable(); map.getCanvas().style.cursor = 'crosshair';
    },
    hentikanKlik: () => { fnKlik = fnSelesai = null; window.modeKlikAlat = false; map.doubleClickZoom.enable(); map.getCanvas().style.cursor = ''; },
    klikAktif: () => !!fnKlik,
    gambar: (cs, tutup) => {
      pastikanLayer();
      const fs = cs.map(c => ({ type: 'Feature', geometry: { type: 'Point', coordinates: c }, properties: {} }));
      if (cs.length >= 2) fs.push({ type: 'Feature', properties: {}, geometry: tutup && cs.length >= 3 ? { type: 'Polygon', coordinates: [[...cs, cs[0]]] } : { type: 'LineString', coordinates: cs } });
      map.getSource('ak-gambar').setData({ type: 'FeatureCollection', features: fs });
    },
    bersihkanGambar: () => { ['ak-gambar', 'ak-rute'].forEach(id => map.getSource(id) && map.getSource(id).setData(kosong())); },
    gambarRute: d => {
      pastikanLayer();
      const fs = [], f = (geometry, properties) => fs.push({ type: 'Feature', geometry, properties });
      if (d.garis && d.garis.length > 1) f({ type: 'LineString', coordinates: d.garis }, { j: 'rute' });
      if (d.garisTomTom) f({ type: 'LineString', coordinates: d.garisTomTom }, { j: 'tomtom' });
      for (const s of d.akses || []) if (s[0] && s[1]) f({ type: 'LineString', coordinates: s }, { j: 'akses' });
      if (d.a) f({ type: 'Point', coordinates: d.a }, { warna: '#16a34a' });
      if (d.b) f({ type: 'Point', coordinates: d.b }, { warna: '#dc2626' });
      map.getSource('ak-rute').setData({ type: 'FeatureCollection', features: fs });
      ['ak-rute-tepi', 'ak-rute-garis', 'ak-rute-tomtom', 'ak-rute-akses', 'ak-rute-titik'].forEach(l => map.moveLayer(l));
    },
    tampilkanSensor: (titik, W) => {
      pastikanLayer();
      map.getSource('ak-sensor').setData({ type: 'FeatureCollection', features: titik.map(t => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [t.lon, t.lat] },
        properties: { jenis: t.jenis, judul: t.judul, warna: W[t.jenis], r: t.jenis === 'udara' ? 9 : t.jenis === 'gempa' ? 4 + 1.6 * (t.mag || 2) : 6 } })) });
      if (map.getLayer('ak-sensor')) map.moveLayer('ak-sensor');
    },
    saringSensor: j => { if (map.getLayer('ak-sensor')) map.setFilter('ak-sensor', j === 'semua' ? null : ['==', ['get', 'jenis'], j]); },
    daftarBangunan: () => (typeof dataBangunan !== 'undefined' ? dataBangunan : []),
    siapkanGenangan: fc => {
      if (!map.getSource('ak-banjir')) {
        map.addSource('ak-banjir', { type: 'geojson', data: fc });
        const bawah = map.getLayer('lyr-bangunan') ? 'lyr-bangunan' : undefined;
        map.addLayer({ id: 'ak-banjir', type: 'fill', source: 'ak-banjir', filter: ['==', ['get', 'k'], '-'], paint: { 'fill-color': ['get', 'warna'], 'fill-opacity': 0.72 } }, bawah);
        map.addLayer({ id: 'ak-banjir-garis', type: 'line', source: 'ak-banjir', filter: ['==', ['get', 'k'], '-'], paint: { 'line-color': '#1e3a8a', 'line-width': 0.7, 'line-opacity': 0.6 } }, bawah);
      }
    },
    aturGenangan: kunci => {
      if (!map.getLayer('ak-banjir')) return;
      const f = kunci && kunci.length ? ['in', ['get', 'k'], ['literal', kunci]] : ['==', ['get', 'k'], '-'];
      map.setFilter('ak-banjir', f); map.setFilter('ak-banjir-garis', f);
    },
    tampilkanCitra: id => setCitra(map, id),
    terapkanBanding: (kiri, kanan) => {
      setCitra(map, kiri);
      if (!map2) {
        wadah2 = document.createElement('div');
        const r = map.getContainer();
        Object.assign(wadah2.style, { position: 'absolute', left: r.offsetLeft + 'px', top: r.offsetTop + 'px', width: r.clientWidth + 'px', height: r.clientHeight + 'px', pointerEvents: 'none', zIndex: 1 });
        r.parentNode.insertBefore(wadah2, r.nextSibling);
        const gaya = map.getStyle();
        gaya.layers = gaya.layers.filter(l => !l.id.startsWith('ak-'));
        map2 = new maplibregl.Map({ container: wadah2, style: gaya, interactive: false, attributionControl: false,
          center: map.getCenter(), zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing(), maxPitch: 85 });
        // kamera kanan = kamera kiri persis. Dengan terrain, posisi kamera juga bergantung pada "elevasi pusat";
        // peta utama membekukan elevasi itu saat digeser, jadi nilainya ikut disalin dan dibekukan di peta kanan.
        map2._elevationFreeze = true;
        sinkron = () => { if (!map2) return;
          map2.jumpTo({ center: map.getCenter(), zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() });
          map2.transform.elevation = map.transform.elevation; map2.triggerRepaint(); };
        map.on('move', sinkron); map.on('moveend', sinkron); map.on('idle', sinkron);
        // terapkan citra kanan begitu gaya peta kedua siap (event 'load' bisa tertunda bila ada tile gagal)
        const m2 = map2, siap = () => { if (map2 !== m2) return; if (!m2.isStyleLoaded()) return setTimeout(siap, 200);
          setCitra(m2, m2._kanan); const t = map.getTerrain(); if (t && !m2.getTerrain()) m2.setTerrain(t);
          // model LOD2 (three.js) tidak ikut tersalin lewat getStyle(), jadi dipasang ulang di peta kanan, di bawah label
          if (window.LodM && !m2.getLayer('ak-lod2'))
            m2.addLayer(window.LodM.buat(m2), ['lyr-label-wilayah', 'lyr-label-air', 'lyr-label-kota', 'lyr-label-bgn'].find(id => m2.getLayer(id)));
          sinkron(); };
        map2._kanan = kanan; siap();
      }
      map2._kanan = kanan; window._akMap2 = map2;
      if (map2.isStyleLoaded()) setCitra(map2, kanan);
    },
    posisiBanding: f => { if (wadah2) wadah2.style.clipPath = `inset(0 0 0 ${(f * 100).toFixed(2)}%)`; },
    akhiriBanding: () => {
      if (map2) { map.off('move', sinkron); map.off('moveend', sinkron); map.off('idle', sinkron); map2.remove(); wadah2.remove(); map2 = wadah2 = null; }
      setCitra(map, null);
    }
  });
};
