// waktu_c.js (Cesium): adapter Waktu & Cuaca. Jam Cesium diatur ke jam terpilih sehingga SunLight bawaan Cesium
// menghitung arah matahari sendiri; bayangan memakai shadow map Cesium (gedung LOD1, model LOD2, diterima terrain).
viewerReady.then(viewer => {
  const C = Cesium, sc = viewer.scene;
  const matahari = new C.SunLight({ intensity: 2.0 });
  const bulan = (() => {            // malam: cahaya redup kebiruan dari atas supaya model tetap terbaca
    const pusat = C.Cartesian3.fromDegrees(CONFIG.pusat.lon, CONFIG.pusat.lat), enu = C.Transforms.eastNorthUpToFixedFrame(pusat);
    const arah = C.Matrix4.multiplyByPointAsVector(enu, C.Cartesian3.normalize(new C.Cartesian3(0.2, -0.3, -1), new C.Cartesian3()), new C.Cartesian3());
    return new C.DirectionalLight({ direction: C.Cartesian3.normalize(arah, arah), intensity: 0.7, color: C.Color.fromCssColorString('#b8c6e6') });
  })();
  let lampuAsal = null, bayKini = null;
  Object.assign(viewer.shadowMap, { softShadows: true, size: 4096, darkness: 0.45, maximumDistance: 6000 });
  viewer.terrainShadows = C.ShadowMode.RECEIVE_ONLY;

  function aturBayanganObjek(v) {
    if (v === bayKini) return; bayKini = v;
    const m = v ? C.ShadowMode.ENABLED : C.ShadowMode.DISABLED;
    if (window.dsBangunan) for (const e of window.dsBangunan.entities.values) if (e.polygon) e.polygon.shadows = m;
    if (window.dsLod2) for (const e of window.dsLod2.entities.values) if (e.model) e.model.shadows = m;
  }

  WaktuCuaca.init({
    wadah: () => sc.canvas,
    matahari(i) {
      if (!i.aktif) {
        if (lampuAsal) { sc.light = lampuAsal; lampuAsal = null; }
        viewer.shadows = false; aturBayanganObjek(false); return;
      }
      if (!lampuAsal) lampuAsal = sc.light;      // cahaya tetap dari lod.js, dikembalikan saat Matahari dimatikan
      viewer.clock.shouldAnimate = false;
      viewer.clock.currentTime = C.JulianDate.fromDate(i.date);
      const siang = i.alt > -0.833;
      sc.light = siang ? matahari : bulan;
      matahari.intensity = i.alt < 12 ? 1.5 : 2.0;
      matahari.color = i.alt < 12 ? C.Color.fromCssColorString('#ffe2c4') : C.Color.WHITE;
      const bay = i.bayangan && i.alt > 1;
      viewer.shadows = bay; aturBayanganObjek(bay);
    },
  });
  // model LOD2 dimuat belakangan: terapkan ulang keadaan bayangan saat datanya siap
  const cek = setInterval(() => { if (window.dsLod2 && window.dsBangunan) { clearInterval(cek); bayKini = null;
    if (sc.light !== matahari && sc.light !== bulan) lampuAsal = null;   // lod.js baru memasang cahaya tetapnya: itu yang dikembalikan nanti
    WaktuCuaca.segarkan(); } }, 1000);
  setTimeout(() => clearInterval(cek), 120000);
});
