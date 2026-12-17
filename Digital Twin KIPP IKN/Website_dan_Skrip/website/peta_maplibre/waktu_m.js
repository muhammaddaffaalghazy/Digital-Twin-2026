// waktu_m.js (MapLibre): adapter Waktu & Cuaca. Cahaya gedung LOD1 (fill-extrusion) dan model LOD2 (three.js) mengikuti
// posisi matahari; bayangan = proyeksi tiap bangunan (alas + tinggi nDSM) ke bidang datar, digambar di kanvas lalu
// ditempel sebagai raster di atas terrain. MapLibre belum punya bayangan 3D bawaan, jadi ini pendekatan.
(async function () {
  const siap = () => new Promise(r => { const c = () => (typeof map !== 'undefined' && window.geojsonBangunan && map.getLayer('lyr-bangunan') && window.WaktuCuaca) ? r() : setTimeout(c, 300); c(); });
  await siap();
  const lampuAsal = map.getLight ? JSON.parse(JSON.stringify(map.getLight() || {})) : {};

  // ---- kanvas bayangan: batas AOI + margin 450 m, resolusi 1,5 m/piksel, dalam koordinat Mercator (sama dengan peta)
  const [b0, s0, t0, u0] = AlatKIPP.BATAS_AOI, PAD = 0.0041, MPP = 1.5, MAKS_M = 450;
  const W0 = b0 - PAD, S0 = s0 - PAD, E0 = t0 + PAD, N0 = u0 + PAD;
  const kiriAtas = maplibregl.MercatorCoordinate.fromLngLat([W0, N0]), kananBawah = maplibregl.MercatorCoordinate.fromLngLat([E0, S0]);
  const satuM = kiriAtas.meterInMercatorCoordinateUnits();
  const cv = document.createElement('canvas');
  cv.width = Math.round((kananBawah.x - kiriAtas.x) / satuM / MPP); cv.height = Math.round((kananBawah.y - kiriAtas.y) / satuM / MPP);
  const ctx = cv.getContext('2d');
  const px = ([lon, lat]) => { const m = maplibregl.MercatorCoordinate.fromLngLat([lon, lat]);
    return [(m.x - kiriAtas.x) / (kananBawah.x - kiriAtas.x) * cv.width, (m.y - kiriAtas.y) / (kananBawah.y - kiriAtas.y) * cv.height]; };
  // tapak bangunan dalam piksel kanvas (dihitung sekali)
  const tapak = [];
  for (const f of window.geojsonBangunan.features) {
    const g = f.geometry; if (!g) continue;
    const poli = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
    const h = Number(f.properties.tinggi_m) || 5;
    for (const p of poli) tapak.push({ h, cincin: p[0].map(px) });
  }
  map.addSource('src-bayangan', { type: 'canvas', canvas: cv, animate: false, coordinates: [[W0, N0], [E0, N0], [E0, S0], [W0, S0]] });
  const lapisBangunan = map.getStyle().layers.find(l => l.id.startsWith('lyr-bangunan') || l.id.startsWith('lyr-lod2'));
  map.addLayer({ id: 'lyr-bayangan', type: 'raster', source: 'src-bayangan', layout: { visibility: 'none' },
    paint: { 'raster-opacity': 0.36, 'raster-fade-duration': 0, 'raster-resampling': 'linear' } }, lapisBangunan && lapisBangunan.id);

  let kunciBay = '';
  function gambarBayangan(az, alt) {
    const kunci = az.toFixed(1) + '/' + alt.toFixed(1); if (kunci === kunciBay) return; kunciBay = kunci;
    ctx.clearRect(0, 0, cv.width, cv.height); ctx.fillStyle = '#151c2c';
    const a = az * Math.PI / 180, k = 1 / Math.tan(alt * Math.PI / 180);
    const ux = -Math.sin(a) / MPP, uy = Math.cos(a) / MPP;            // arah bayangan (menjauhi matahari) per meter, sumbu y kanvas ke selatan
    const isi = pts => { ctx.beginPath(); pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); ctx.fill(); };
    for (const { h, cincin } of tapak) {
      const L = Math.min(h * k, MAKS_M), dx = ux * L, dy = uy * L;
      const geser = cincin.map(([x, y]) => [x + dx, y + dy]);
      isi(cincin); isi(geser);
      for (let i = 0; i < cincin.length - 1; i++) isi([cincin[i], cincin[i + 1], geser[i + 1], geser[i]]);   // sapuan tiap sisi = gabungan Minkowski
    }
    // CanvasSource statis: play() lalu pause() langsung mengunggah ulang isi kanvas ke tekstur
    const src = map.getSource('src-bayangan'), unggah = () => {
      src.play(); src.pause();
      if (map.terrain) map.terrain.sourceCache.freeRtt();   // terrain menyimpan gambar raster dalam cache: paksa gambar ulang
      map.triggerRepaint(); };
    unggah(); map.once('idle', unggah);   // ulangi sekali bila tile kanvas belum siap saat pertama kali
  }

  WaktuCuaca.init({
    wadah: () => map.getContainer(),
    matahari(i) {
      if (!i.aktif) {
        map.setLight(lampuAsal); map.setLayoutProperty('lyr-bayangan', 'visibility', 'none');
        window.__cahayaLod = null; if (window.LodM && LodM.aturCahaya) LodM.aturCahaya(null);
        return;
      }
      const siang = i.alt > -0.833, rendah = i.alt < 12;
      const warna = !siang ? '#9fb0d0' : rendah ? '#ffd3a8' : '#ffffff';
      map.setLight(siang
        ? { anchor: 'map', position: [1.5, i.az, Math.min(88, Math.max(2, 90 - i.alt))], color: warna, intensity: rendah ? 0.42 : 0.5 }
        : { anchor: 'map', position: [1.5, 0, 25], color: warna, intensity: 0.22 });
      const c = { az: siang ? i.az : 0, alt: siang ? i.alt : 65, warna, mt: siang ? (rendah ? 1.1 : 1.6) : 0.35, hemi: siang ? (rendah ? 2.2 : 3.0) : 1.1 };
      window.__cahayaLod = c; if (window.LodM && LodM.aturCahaya) LodM.aturCahaya(c);
      const tampil = i.bayangan && i.alt > 1 && map.getLayoutProperty('lyr-bangunan', 'visibility') !== 'none';
      map.setLayoutProperty('lyr-bayangan', 'visibility', tampil ? 'visible' : 'none');
      if (tampil) gambarBayangan(i.az, i.alt);
    },
  });
})();
