// lod.js (Cesium): tombol LOD1/LOD2. LOD2 = model SketchUp (glb) menggantikan blok LOD1 pada tapak yang sama.
viewerReady.then(async viewer => {
  const C = Cesium;
  const KOREKSI_HEADING = C.Math.toRadians(window.__kh ?? 90);
  const daftar = await AlatKIPP.muatLod2();
  if (!daftar.length) return;
  while (!window.dsBangunan) await new Promise(r => setTimeout(r, 300));
  const ds = window.dsBangunan, perId = {};
  for (const e of ds.entities.values) { const i = e.properties && e.properties.id && e.properties.id.getValue(); if (i) perId[i] = e; }
  // cahaya tetap (bukan matahari menurut jam), supaya model LOD2 tidak gelap saat sore/malam; arah dari tenggara-atas seperti di Peta
  { const pusat = C.Cartesian3.fromDegrees(CONFIG.pusat.lon, CONFIG.pusat.lat), enu = C.Transforms.eastNorthUpToFixedFrame(pusat);
    const arah = C.Matrix4.multiplyByPointAsVector(enu, C.Cartesian3.normalize(new C.Cartesian3(-0.4, 0.6, -1), new C.Cartesian3()), new C.Cartesian3());
    viewer.scene.light = new C.DirectionalLight({ direction: C.Cartesian3.normalize(arah, arah), intensity: 2.2 }); }
  const dsM = new C.CustomDataSource('lod2-model'); viewer.dataSources.add(dsM);
  const sorot = C.Color.fromCssColorString('#f2c14e');
  const jenisDari = m => m.ganti.map(i => perId[i] && perId[i]._jenis).find(Boolean) || m.jenis;
  const warnaM = m => { const w = AlatKIPP.warnaLod2(jenisDari(m)); return C.Color.fromCssColorString(kenaHover(m) ? AlatKIPP.terang(w) : w); };
  let terpilih = new Set(), kunciHv = null;
  const gvE = (x, k) => x && x.properties && x.properties[k] ? x.properties[k].getValue() : undefined;
  const kenaHover = m => kunciHv && (m.ganti.length ? m.ganti.some(i => perId[i] && AlatKIPP.kunciHover({ fasilitas: gvE(perId[i], 'fasilitas'), id: i }) === kunciHv) : kunciHv === 'lod2:' + m.id);
  const ganti = new Set(daftar.flatMap(m => m.ganti));
  // HIGHLIGHT = warna dikalikan hasil pencahayaan, jadi bayangan tetap ada
  for (const m of daftar) {
    const pos = C.Cartesian3.fromDegrees(m.lon, m.lat, m.dasar);   // alas model = elevasi DTM (persentil 10 di tapak)
    const e = dsM.entities.add({ name: m.nama, show: false, position: pos,
      // Cesium menganggap sumbu depan glTF = +Z lalu memutarnya ke +X (putar 90°); dikoreksi agar arah sama dengan MapLibre/three.js
      orientation: C.Transforms.headingPitchRollQuaternion(pos, new C.HeadingPitchRoll(KOREKSI_HEADING, 0, 0)),
      model: { uri: m.file, color: warnaM(m), colorBlendMode: C.ColorBlendMode.HIGHLIGHT, shadows: C.ShadowMode.DISABLED } });
    e._lod2 = m; e._lod1 = m.ganti.map(i => perId[i]).find(Boolean) || null;
  }
  function terapkan(n) {
    for (const e of dsM.entities.values) e.show = n === 2;
    for (const id of ganti) if (perId[id]) perId[id].show = n !== 2;
  }
  // sorot model saat bangunan LOD1 pasangannya dipilih
  const warnai = () => { for (const e of dsM.entities.values) e.model.color = e._lod2.ganti.some(i => terpilih.has(i)) ? sorot : warnaM(e._lod2); };
  window.sorotLod2 = ids => { terpilih = new Set(ids || []); warnai(); };
  window.hoverLod2 = k => { if (k !== kunciHv) { kunciHv = k; warnai(); } };
  window.segarWarnaLod2 = warnai;   // dipanggil switch "Warna per jenis bangunan"
  window.dsLod2 = dsM;
  AlatKIPP.pasangLod(terapkan, daftar);
  terapkan(AlatKIPP.lod);
});
