// lod_m.js (MapLibre, modul ES): tombol LOD1/LOD2. LOD2 = model SketchUp (glb) digambar dengan three.js (custom layer)
// menggantikan blok LOD1 pada tapak yang sama. Klik/tooltip memakai blok LOD1 tak terlihat di bawah model.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const siap = () => new Promise(r => { const c = () => (typeof map !== 'undefined' && window.geojsonBangunan && map.getLayer('lyr-bangunan')) ? r() : setTimeout(c, 300); c(); });
await siap();
const daftar = await AlatKIPP.muatLod2();
if (daftar.length) {
  const ganti = [...new Set(daftar.flatMap(m => m.ganti))];
  const asal = maplibregl.MercatorCoordinate.fromLngLat([CONFIG.pusat.lon, CONFIG.pusat.lat], 0);   // titik asal adegan (presisi float32)
  const sorot = new THREE.Color('#f2c14e');
  // jenis tiap model = jenis bangunan LOD1 yang digantikannya (ikut reklasifikasi terbaru)
  const jenisId = {}; for (const f of window.geojsonBangunan.features) jenisId[f.properties.id] = f.properties.jenis;
  const fasId = {}; for (const f of window.geojsonBangunan.features) fasId[f.properties.id] = AlatKIPP.kunciHover(f.properties);
  let kunciHv = null;
  const jenisDari = d => d.ganti.map(i => jenisId[i]).find(Boolean) || d.jenis;
  let terpilih = new Set();
  const kenaHover = d => kunciHv && (d.ganti.length ? d.ganti.some(i => fasId[i] === kunciHv) : kunciHv === 'lod2:' + d.id);
  const warnaG = g => { const d = g.userData, w = AlatKIPP.warnaLod2(jenisDari(d));
    return d.ganti.some(i => terpilih.has(i)) ? sorot : new THREE.Color(kenaHover(d) ? AlatKIPP.terang(w) : w); };
  const semua = [];   // semua lapisan LOD2 aktif (peta utama + peta kanan "Bandingkan Citra")
  // cahaya model: null = cahaya tetap bawaan; selain itu { az, alt, warna, mt, hemi } dari waktu_m.js
  // sumbu adegan = Mercator: x ke timur, y ke SELATAN, z ke atas
  const aturCahayaLapis = l => {
    const c = window.__cahayaLod;
    if (!l.mt) return;
    if (!c) { l.mt.position.set(0.4, -0.6, 1); l.mt.intensity = 1.5; l.mt.color.set(0xffffff); l.hemi.intensity = 3.4; return; }
    const a = c.az * Math.PI / 180, e = Math.max(c.alt, 4) * Math.PI / 180;
    l.mt.position.set(Math.sin(a) * Math.cos(e), -Math.cos(a) * Math.cos(e), Math.sin(e));
    l.mt.intensity = c.mt; l.mt.color.set(c.warna); l.hemi.intensity = c.hemi;
  };
  const buatLapisan = (peta, id) => ({
    id, type: 'custom', renderingMode: '3d', items: [],
    onAdd(m, gl) {
      semua.push(this);
      this.kamera = new THREE.Camera(); this.adegan = new THREE.Scene();
      this.hemi = new THREE.HemisphereLight(0xffffff, 0xbfb6aa, 3.4); this.adegan.add(this.hemi);
      this.mt = new THREE.DirectionalLight(0xffffff, 1.5); this.mt.position.set(0.4, -0.6, 1); this.adegan.add(this.mt);   // cahaya tetap bawaan
      aturCahayaLapis(this);   // ikut posisi matahari bila "Waktu & Cuaca" aktif (waktu_m.js)
      this.renderer = new THREE.WebGLRenderer({ canvas: m.getCanvas(), context: gl, antialias: true });
      this.renderer.autoClear = false;
      const loader = new GLTFLoader();
      for (const d of daftar) loader.load(d.file, gltf => {
        const g = new THREE.Group(); g.matrixAutoUpdate = false; g.userData = d;
        gltf.scene.traverse(o => { if (o.isMesh) { if (o.geometry && !o.geometry.attributes.normal) o.geometry.computeVertexNormals(); o.material = new THREE.MeshStandardMaterial({ color: new THREE.Color(AlatKIPP.warnaLod2(jenisDari(d))), roughness: 0.85, metalness: 0, side: THREE.DoubleSide }); } });
        g.add(gltf.scene); this.adegan.add(g); this.items.push(g); m.triggerRepaint();
      }, undefined, e => console.warn('LOD2 gagal dimuat', d.file, e));
    },
    onRemove() { const i = semua.indexOf(this); if (i >= 0) semua.splice(i, 1); },
    render(gl, matriks) {
      const terrain = peta.getTerrain();
      for (const g of this.items) {
        const d = g.userData;
        let alt = 0;
        if (terrain) { const q = peta.queryTerrainElevation([d.lon, d.lat]); alt = (q ?? d.dtm_pusat) - (d.dtm_pusat - d.dasar); }
        const mc = maplibregl.MercatorCoordinate.fromLngLat([d.lon, d.lat], alt), s = mc.meterInMercatorCoordinateUnits();
        g.matrix.makeTranslation(mc.x - asal.x, mc.y - asal.y, mc.z - asal.z)
          .multiply(new THREE.Matrix4().makeScale(s, -s, s)).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2));
        g.matrixWorldNeedsUpdate = true; g.visible = AlatKIPP.lod === 2;
      }
      this.kamera.projectionMatrix = new THREE.Matrix4().fromArray(matriks).multiply(new THREE.Matrix4().makeTranslation(asal.x, asal.y, asal.z));
      this.renderer.resetState(); this.renderer.render(this.adegan, this.kamera);
    }
  });
  const lapisan = buatLapisan(map, 'ak-lod2');
  // dipakai alat_peta.js: peta kanan "Bandingkan Citra" ikut menampilkan model LOD2
  window.LodM = { buat: peta => buatLapisan(peta, 'ak-lod2'),
    aturCahaya: c => { window.__cahayaLod = c; semua.forEach(aturCahayaLapis); map.triggerRepaint(); if (window._akMap2) window._akMap2.triggerRepaint(); } };
  // model LOD2 digambar DI BAWAH label (wilayah & nama bangunan) supaya teks tidak tertutup model 3D
  const bawahLabel = ['lyr-label-wilayah', 'lyr-label-air', 'lyr-label-kota', 'lyr-label-bgn'].find(id => map.getLayer(id));
  map.addLayer(lapisan, bawahLabel);
  // blok tak terlihat untuk klik & tooltip pada model LOD2
  map.addLayer({ id: 'lyr-lod2-klik', type: 'fill-extrusion', source: 'src-bangunan', filter: ['in', ['get', 'id'], ['literal', ganti]],
    paint: { 'fill-extrusion-color': '#000', 'fill-extrusion-opacity': 0, 'fill-extrusion-height': ['coalesce', ['get', 'tinggi_m'], 5] }  }, bawahLabel);
  map.on('click', 'lyr-lod2-klik', e => {
    if (window.modeKlikAlat || AlatKIPP.lod !== 2) return;
    const p = e.features[0].properties;
    window.pilihBangunan(dataBangunan.find(b => b.id === p.id) || { ...p, center: [e.lngLat.lng, e.lngLat.lat] });
  });
  const warnai = () => { for (const l of semua) for (const g of l.items) { const w = warnaG(g); g.traverse(o => { if (o.isMesh) o.material.color.copy(w); }); } map.triggerRepaint(); if (window._akMap2) window._akMap2.triggerRepaint(); };
  window.sorotLod2 = ids => { terpilih = new Set(ids || []); warnai(); };
  window.hoverLod2 = k => { if (k !== kunciHv) { kunciHv = k; warnai(); } };
  window.segarWarnaLod2 = warnai;   // dipanggil switch "Warna per jenis bangunan"
  function terapkan(n) {
    const tanpa = ['!', ['in', ['get', 'id'], ['literal', ganti]]];
    window.filterLod2 = n === 2 ? tanpa : null;
    map.setFilter('lyr-bangunan', window.filterLod2);
    map.setLayoutProperty('lyr-lod2-klik', 'visibility', n === 2 ? 'visible' : 'none');
    const f = map.getFilter('lyr-bangunan-pilih');
    if (f && f[0] === 'all') map.setFilter('lyr-bangunan-pilih', n === 2 ? f : f[1]);
    else if (f && n === 2 && JSON.stringify(f).indexOf('__tidak_ada__') < 0) map.setFilter('lyr-bangunan-pilih', ['all', f, tanpa]);
    map.triggerRepaint();
    const m2 = window._akMap2;   // peta kanan "Bandingkan Citra" (bila terbuka)
    if (m2 && m2.getLayer('lyr-bangunan')) { m2.setFilter('lyr-bangunan', window.filterLod2); m2.triggerRepaint(); }
  }
  AlatKIPP.pasangLod(terapkan, daftar);
  terapkan(AlatKIPP.lod);
}
