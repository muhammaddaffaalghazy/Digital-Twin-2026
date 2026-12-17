// alat.js (Cesium): adapter mesin peta untuk alat_kipp.js (modul Alat Peta bersama dengan versi MapLibre)
viewerReady.then(viewer => {
  const C = Cesium, scene = viewer.scene;
  const HIJAU = C.Color.fromCssColorString('#1b5e3a');
  window.modeKlikAlat = null;
  const dsGambar = new C.CustomDataSource('ak-gambar'); viewer.dataSources.add(dsGambar);
  const dsSensor = new C.CustomDataSource('ak-sensor'); viewer.dataSources.add(dsSensor);

  function ambilLonLat(pos) {
    let c = scene.pickPositionSupported ? scene.pickPosition(pos) : null;
    if (!c) { const ray = viewer.camera.getPickRay(pos); c = ray && scene.globe.pick(ray, scene); }
    if (!c) return null;
    const g = C.Cartographic.fromCartesian(c);
    return [C.Math.toDegrees(g.longitude), C.Math.toDegrees(g.latitude)];
  }
  function propsBangunan(pos) {
    const o = scene.pick(pos); let e = o && o.id;
    if (e && e._lod1) e = e._lod1;
    if (!(e instanceof C.Entity) || !e.properties || !e.properties.tinggi_m) return null;
    const gv = k => e.properties[k] ? e.properties[k].getValue() : undefined;
    return { id: gv('id'), nama: e.name, tinggi_m: gv('tinggi_m'), base_h: gv('base_h'), top_h: gv('top_h') };
  }

  // ---- klik peta untuk menggambar / mengukur
  let fnKlik = null, fnSelesai = null;
  const h = new C.ScreenSpaceEventHandler(scene.canvas);
  h.setInputAction(ev => {
    if (!fnKlik) {                                   // klik penanda sensor -> tampilkan keterangan
      const o = scene.pick(ev.position), e = o && o.id;
      if (e && dsSensor.entities.contains(e)) tampilkanInfo(ev.position, e._judul);
      return;
    }
    const c = ambilLonLat(ev.position); if (!c) return;
    fnKlik(c, propsBangunan(ev.position));
  }, C.ScreenSpaceEventType.LEFT_CLICK);
  h.setInputAction(() => { if (fnSelesai) fnSelesai(); }, C.ScreenSpaceEventType.LEFT_DOUBLE_CLICK);
  viewer.cesiumWidget.screenSpaceEventHandler.removeInputAction(C.ScreenSpaceEventType.LEFT_DOUBLE_CLICK);

  // popup kecil untuk penanda sensor
  const info = document.createElement('div');
  Object.assign(info.style, { position: 'absolute', zIndex: 17, background: '#fff', borderRadius: '8px', padding: '7px 10px', fontSize: '12px',
    boxShadow: '0 4px 14px rgba(0,0,0,.18)', maxWidth: '260px', display: 'none', pointerEvents: 'none' });
  document.body.appendChild(info);
  function tampilkanInfo(pos, teks) {
    const r = scene.canvas.getBoundingClientRect();
    info.innerHTML = teks; info.style.left = (r.left + pos.x + 12) + 'px'; info.style.top = (r.top + pos.y - 10) + 'px'; info.style.display = 'block';
    clearTimeout(info._t); info._t = setTimeout(() => info.style.display = 'none', 5000);
  }

  // ---- lapisan untuk belah layar
  const lapis = () => ({ ortho: (window.layerRaster || {})['Orthophoto'], tutupan: window.layerTutupan,
    hillshade: (window.layerRaster || {})['Hillshade'], slope: (window.layerRaster || {})['Slope'] });
  // ---- citra Sentinel-2 tahunan (Seri Waktu & Bandingkan Citra): satu ImageryLayer per tahun, dibuat saat pertama dipakai
  const citra = {};
  function lapisCitra(id) {
    if (citra[id]) return citra[id];
    const c = AlatKIPP.citra(id); if (!c) return null;
    const l = viewer.imageryLayers.addImageryProvider(new C.UrlTemplateImageryProvider({ url: c.url, maximumLevel: 15, credit: c.atribusi }));
    l.show = false; return (citra[id] = l);
  }
  function aturCitra(kiri, kanan) {     // kiri === kanan -> tampil penuh; null -> sembunyikan semua
    [kiri, kanan].forEach(id => id && lapisCitra(id));
    for (const [id, l] of Object.entries(citra)) {
      if (id === kiri && id === kanan) { l.show = true; l.splitDirection = C.SplitDirection.NONE; }
      else if (id === kiri) { l.show = true; l.splitDirection = C.SplitDirection.LEFT; }
      else if (id === kanan) { l.show = true; l.splitDirection = C.SplitDirection.RIGHT; }
      else { l.show = false; l.splitDirection = C.SplitDirection.NONE; }
      if (l.show) viewer.imageryLayers.raiseToTop(l);
    }
  }

  // ---- tombol extent di bawah tombol zoom (seperti Naraga & versi MapLibre)
  const nav = document.getElementById('navCtrl');
  if (nav) {
    const g = document.createElement('div'); g.className = 'nav-ctrl'; g.id = 'navExtent';
    g.innerHTML = '<button title="Zoom ke extent KIPP" style="display:grid;place-items:center"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="#333" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg></button>';
    nav.parentNode.insertBefore(g, nav.nextSibling);
    const taruh = () => { g.style.top = (nav.offsetTop + nav.offsetHeight + 10) + 'px'; };
    taruh(); setTimeout(taruh, 500); window.addEventListener('resize', taruh);
    g.querySelector('button').onclick = () => {
      const [b, s_, t, u] = CONFIG.aoiRect, lat = (s_ + u) / 2, rc = scene.canvas.getBoundingClientRect();
      const lebar = Math.max((t - b) * 111320 * Math.cos(lat * Math.PI / 180), (u - s_) * 110574 * rc.width / rc.height) / 0.8;
      const zoom = Math.log2(78271.517 * Math.cos(lat * Math.PI / 180) * rc.width / lebar);
      window.flyToSetara && window.flyToSetara({ center: [(b + t) / 2, lat], zoom, pitch: 45, bearing: -10 }, 1.4);
    };
  }
  let dsBanjir = null, kunciBanjir = new Set();   // genangan simulasi banjir

  // ---- simulasi rute 3D: model kendaraan (glb low-poly, depan = +X glTF) + kamera orang-ketiga
  const simModel = {};           // moda -> Cesium.Model | 'muat' | 'gagal'
  let simKamera = false, simTinggi = 0;
  const URL_MODEL = m => 'model_kendaraan/' + m + '.glb?v=1';
  function modelSim(moda) {
    const m = simModel[moda];
    if (m && m !== 'muat' && m !== 'gagal') return m;
    if (!m) {
      simModel[moda] = 'muat';
      C.Model.fromGltfAsync({ url: URL_MODEL(moda), forwardAxis: C.Axis.X, upAxis: C.Axis.Y, shadows: C.ShadowMode.DISABLED, show: false })
        .then(md => { scene.primitives.add(md); simModel[moda] = md; })
        .catch(e => { console.warn('Model simulasi gagal dimuat', moda, e); simModel[moda] = 'gagal'; });
    }
    return null;
  }
  const JARAK_KAMERA = { kaki: 35, sepeda: 40, motor: 45, mobil: 60 };   // jarak awal kamera (m); bisa diubah dengan scroll
  let skalaJarak = 1, simMasuk = null;
  const DURASI_MASUK = 1500;   // ms, transisi dari tampilan bebas ke kamera ikuti
  const ctrl = scene.screenSpaceCameraController;
  // scroll mouse saat kamera mengikuti: dekat/jauh (zoom bawaan Cesium dimatikan sementara karena kamera dikunci tiap frame)
  scene.canvas.addEventListener('wheel', e => {
    if (!simKamera) return;
    e.preventDefault();
    skalaJarak = Math.min(12, Math.max(0.25, skalaJarak * Math.exp(e.deltaY * 0.0015)));
  }, { passive: false });
  // geser (drag) mouse saat kamera mengikuti: putar 360° mengelilingi kendaraan & ubah kemiringan
  let putarKam = 0, miringKam = -28, seret = null;
  scene.canvas.addEventListener('pointerdown', e => { if (simKamera) { seret = [e.clientX, e.clientY]; scene.canvas.setPointerCapture(e.pointerId); } });
  scene.canvas.addEventListener('pointermove', e => {
    if (!seret || !simKamera) return;
    putarKam = (putarKam - (e.clientX - seret[0]) * 0.35) % 360;
    miringKam = Math.min(-3, Math.max(-85, miringKam - (e.clientY - seret[1]) * 0.25));
    seret = [e.clientX, e.clientY];
  });
  const lepasSeret = () => { seret = null; };
  scene.canvas.addEventListener('pointerup', lepasSeret); scene.canvas.addEventListener('pointercancel', lepasSeret);
  const kunciInput = v => { ctrl.enableZoom = ctrl.enableRotate = ctrl.enableTilt = ctrl.enableTranslate = ctrl.enableLook = v; };
  function lepasKameraSim() { simMasuk = null; seret = null; if (simKamera) { scene.camera.lookAtTransform(C.Matrix4.IDENTITY); kunciInput(true); simKamera = false; } }
  const rotZ = a => C.Matrix4.fromRotationTranslation(C.Matrix3.fromRotationZ(a));

  AlatKIPP.init({
    wadahPeta: () => scene.canvas,
    simAtur: o => {
      for (const [k, m] of Object.entries(simModel)) if (k !== o.moda && m && m.show !== undefined) m.show = false;
      // tinggi tanah: DTM langsung bila Terrain 3D aktif (getHeight bisa kosong/kasar sebelum tile detail termuat)
      const pakaiDTM = window.tinggiDTM && !(scene.terrainProvider instanceof C.EllipsoidTerrainProvider);
      const h = pakaiDTM ? window.tinggiDTM(o.ll[0], o.ll[1]) * (scene.verticalExaggeration || 1) : (scene.terrainProvider instanceof C.EllipsoidTerrainProvider ? 0 : scene.globe.getHeight(C.Cartographic.fromDegrees(o.ll[0], o.ll[1])));
      if (Number.isFinite(h)) simTinggi = h;
      const pos = C.Cartesian3.fromDegrees(o.ll[0], o.ll[1], simTinggi);
      const md = modelSim(o.moda);
      if (md) {
        md.modelMatrix = C.Transforms.headingPitchRollToFixedFrame(pos, new C.HeadingPitchRoll(C.Math.toRadians(o.arah) - Math.PI / 2, 0, 0));
        md.scale = o.skala || 1; md.show = true;
        if (md.ready) for (const [nama, a] of Object.entries(o.sendi || {})) {
          const nd = md.getNode(nama); if (nd) nd.matrix = C.Matrix4.multiply(nd.originalMatrix, rotZ(a), new C.Matrix4());
        }
      }
      if (o.ikuti) {
        const target = C.Cartesian3.fromDegrees(o.ll[0], o.ll[1], simTinggi + 1.2 * (o.skala || 1));
        const cam = scene.camera;
        if (!simKamera) {   // masuk mode ikuti: simpan pose kamera sekarang untuk transisi halus
          kunciInput(false);
          simMasuk = { t0: performance.now(), p: cam.positionWC.clone(), d: cam.directionWC.clone(), u: cam.upWC.clone() };
        }
        cam.lookAt(target, new C.HeadingPitchRange(C.Math.toRadians((o.arahKamera ?? o.arah) + putarKam), C.Math.toRadians(miringKam), (JARAK_KAMERA[o.moda] || 45) * skalaJarak));
        if (simMasuk) {
          const k0 = Math.min(1, (performance.now() - simMasuk.t0) / DURASI_MASUK), k = k0 < 0.5 ? 4 * k0 ** 3 : 1 - (-2 * k0 + 2) ** 3 / 2;   // ease in-out
          if (k0 < 1) {
            const pd = cam.positionWC.clone(), dd = cam.directionWC.clone(), ud = cam.upWC.clone(), V = C.Cartesian3;
            cam.lookAtTransform(C.Matrix4.IDENTITY);
            cam.setView({ destination: V.lerp(simMasuk.p, pd, k, new V()),
              orientation: { direction: V.normalize(V.lerp(simMasuk.d, dd, k, new V()), new V()), up: V.normalize(V.lerp(simMasuk.u, ud, k, new V()), new V()) } });
          } else simMasuk = null;
        }
        simKamera = true;
      } else lepasKameraSim();
      scene.requestRender();
    },
    simHapus: () => {
      for (const m of Object.values(simModel)) if (m && m.show !== undefined) m.show = false;
      lepasKameraSim(); scene.requestRender();
    },
    keLayar: ll => {   // lon/lat -> piksel layar relatif kanvas (untuk ikon simulasi rute)
      const h = scene.globe.getHeight(C.Cartographic.fromDegrees(ll[0], ll[1])) || 0;
      const p = scene.cartesianToCanvasCoordinates(C.Cartesian3.fromDegrees(ll[0], ll[1], h));
      return p ? [p.x, p.y] : null;
    },
    terbang: v => window.flyToSetara && window.flyToSetara(v, 1.6),
    mulaiKlik: (klik, selesai) => { fnKlik = klik; fnSelesai = selesai; window.modeKlikAlat = 'alat'; scene.canvas.style.cursor = 'crosshair'; },
    hentikanKlik: () => { fnKlik = fnSelesai = null; window.modeKlikAlat = null; scene.canvas.style.cursor = ''; },
    klikAktif: () => !!fnKlik,
    gambar: (cs, tutup) => {
      dsGambar.entities.removeAll();
      for (const c of cs) dsGambar.entities.add({ position: C.Cartesian3.fromDegrees(...c), point: { pixelSize: 9, color: HIJAU, outlineColor: C.Color.WHITE, outlineWidth: 2,
        heightReference: C.HeightReference.CLAMP_TO_GROUND, disableDepthTestDistance: Number.POSITIVE_INFINITY } });
      if (cs.length >= 2) dsGambar.entities.add({ polyline: { positions: C.Cartesian3.fromDegreesArray((tutup && cs.length >= 3 ? [...cs, cs[0]] : cs).flat()), width: 3, clampToGround: true, material: HIJAU } });
      if (tutup && cs.length >= 3) dsGambar.entities.add({ polygon: { hierarchy: C.Cartesian3.fromDegreesArray(cs.flat()), material: HIJAU.withAlpha(0.18), classificationType: C.ClassificationType.TERRAIN } });
    },
    bersihkanGambar: () => dsGambar.entities.removeAll(),
    gambarRute: d => {   // Analisis Rute: garis rute (biru bertepi putih), potongan akses (putus-putus), titik asal (hijau) & tujuan (merah)
      dsGambar.entities.removeAll();
      const garis = (cs, lebar, mat, z) => dsGambar.entities.add({ polyline: { positions: C.Cartesian3.fromDegreesArray(cs.flat()), width: lebar, clampToGround: true, material: mat, zIndex: z } });
      if (d.garis && d.garis.length > 1) { garis(d.garis, 9, C.Color.WHITE, 1); garis(d.garis, 5, C.Color.fromCssColorString('#2563eb'), 2); }
      if (d.garisTomTom) garis(d.garisTomTom, 4, new C.PolylineDashMaterialProperty({ color: C.Color.fromCssColorString('#9333ea'), dashLength: 16 }), 3);
      for (const s of d.akses || []) if (s[0] && s[1]) garis(s, 3, new C.PolylineDashMaterialProperty({ color: C.Color.fromCssColorString('#4b5563'), dashLength: 10 }), 3);
      [[d.a, '#16a34a'], [d.b, '#dc2626']].forEach(([c, w]) => c && dsGambar.entities.add({ position: C.Cartesian3.fromDegrees(...c), point: { pixelSize: 13,
        color: C.Color.fromCssColorString(w), outlineColor: C.Color.WHITE, outlineWidth: 3, heightReference: C.HeightReference.CLAMP_TO_GROUND, disableDepthTestDistance: Number.POSITIVE_INFINITY } }));
    },
    tampilkanSensor: (titik, W) => {
      dsSensor.entities.removeAll();
      for (const t of titik) {
        const e = dsSensor.entities.add({ position: C.Cartesian3.fromDegrees(t.lon, t.lat), point: {
          pixelSize: 2 * (t.jenis === 'udara' ? 9 : t.jenis === 'gempa' ? 4 + 1.6 * (t.mag || 2) : 6), color: C.Color.fromCssColorString(W[t.jenis]).withAlpha(0.9),
          outlineColor: C.Color.WHITE, outlineWidth: 2, heightReference: C.HeightReference.CLAMP_TO_GROUND, disableDepthTestDistance: Number.POSITIVE_INFINITY } });
        e._jenis = t.jenis; e._judul = t.judul;
      }
    },
    saringSensor: j => { for (const e of dsSensor.entities.values) e.show = j === 'semua' || e._jenis === j; },
    daftarBangunan: () => (typeof dataBangunan !== 'undefined' ? dataBangunan : []),
    siapkanGenangan: fc => {
      if (dsBanjir) return;
      dsBanjir = C.GeoJsonDataSource.load(fc, { clampToGround: true }).then(ds => {
        for (const e of ds.entities.values) {
          e._k = e.properties.k.getValue(); e.show = kunciBanjir.has(e._k);
          if (e.polygon) { e.polygon.material = new C.ColorMaterialProperty(C.Color.fromCssColorString(e.properties.warna.getValue()).withAlpha(0.72)); e.polygon.outline = false; }
        }
        viewer.dataSources.add(ds); dsBanjir = ds; return ds;
      });
    },
    aturGenangan: kunci => {
      kunciBanjir = new Set(kunci || []);
      if (dsBanjir && dsBanjir.entities) for (const e of dsBanjir.entities.values) e.show = kunciBanjir.has(e._k);
    },
    tampilkanCitra: id => aturCitra(id, id),
    terapkanBanding: (kiri, kanan) => aturCitra(kiri, kanan),
    posisiBanding: f => { scene.splitPosition = f; },
    akhiriBanding: () => aturCitra(null, null)
  });
});
