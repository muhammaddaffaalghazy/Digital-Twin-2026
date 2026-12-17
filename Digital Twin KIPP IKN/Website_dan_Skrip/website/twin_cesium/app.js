// ======================= Digital Twin KIPP IKN: viewer & layer =======================
const WARNA = {
  'Pemerintahan': '#e0b050', 'Hunian': '#e07a5f', 'Komersial': '#c77dff', 'Kesehatan': '#5fd3a0',
  'Pendidikan': '#4ea8de', 'Ibadah': '#90be6d', 'Fasilitas Umum': '#f4a261', 'Utilitas': '#ffd166',
  'Parkir': '#9e9e9e', 'Struktur/Menara': '#8d99ae', 'Bangunan Penunjang': '#cfcfcf',
  'Gedung (fungsi belum diketahui)': '#e8e8e8', 'Lainnya': '#d9d9d9'
};
// Kelas tutupan lahan (sama dengan buat_tile_tutupan.py); bangunan 3D diberi warna kelas "Bangunan"
const TUTUPAN = { kelas: { 1: 'Vegetasi', 2: 'Tubuh air', 3: 'Lahan terbuka', 4: 'Lahan terbangun' },
                  warna: { 1: '#b5d3a3', 2: '#8fb8de', 3: '#ecd7ad', 4: '#d5ae98', 5: '#f6f3ed' },
                  sub: { 5: 'jalan & perkerasan' } };
const WARNA_BANGUNAN = '#c49a80';
window.warnaPerJenis = false;
window.warnaBangunan = e => { const w = window.warnaPerJenis ? AlatKIPP.warnaJenis(e._jenis) : WARNA_BANGUNAN;
  return Cesium.Color.fromCssColorString(e._dipilih ? '#f2c14e' : e._hover ? AlatKIPP.terang(w) : w)
  .withAlpha(CONFIG.opasitasBangunan ?? 1.0); };    // bangunan 3D: satu warna, turunan kelas "Lahan terbangun"; _hover = disorot kursor
function htmlLegendaTutupan(mt) {
  const ha = k => mt.luas_ha && mt.luas_ha[k] !== undefined ? `<em>${Number(mt.luas_ha[k]).toLocaleString('id-ID', { maximumFractionDigits: 1 })} ha</em>` : '';
  return Object.entries(mt.kelas).map(([k, n]) => `<div><span style="background:${mt.warna[k]}"></span>${n}${ha(k)}</div>` +
    (k === '4' && mt.sub ? Object.entries(mt.sub).map(([s, t]) => `<div class="sub"><span style="background:${mt.warna[s]};border:1px solid #d9d3c7"></span>${t.split(' (')[0]}${ha(s)}</div>`).join('') : '')).join('');
}
const logStatus = (msg) => console.log('[KIPP]', msg);

// GeoJSON dalam UTM 50S (export QGIS/GM tanpa reproject) juga bisa dibaca
function utmCrs(coords) {
  const [lon, lat] = UTM.inv(coords[0], coords[1]);
  return Cesium.Cartesian3.fromDegrees(lon, lat, coords[2] || 0);
}
['EPSG:32750', 'urn:ogc:def:crs:EPSG::32750'].forEach(k => Cesium.GeoJsonDataSource.crsNames[k] = utmCrs);

async function adaFile(url) {
  try { const r = await fetch(url, { method: 'HEAD' }); return r.ok; } catch { return false; }
}
function tileXY(lon, lat, z) {           // indeks tile XYZ (Web Mercator) untuk probe
  const n = 2 ** z, latR = lat * Math.PI / 180;
  return [Math.floor((lon + 180) / 360 * n),
          Math.floor((1 - Math.log(Math.tan(latR) + 1 / Math.cos(latR)) / Math.PI) / 2 * n)];
}


// Mengisi sel nodata dengan nilai valid terdekat (per baris; baris kosong total diisi per kolom). O(W·H).
function isiNodata(data, ok, W, H) {
  const terisi = new Uint8Array(W * H);
  function lintas(idx, n, okArr) {
    const kiri = new Int32Array(n), kanan = new Int32Array(n);
    let last = -1;
    for (let k = 0; k < n; k++) { if (okArr[idx(k)]) last = k; kiri[k] = last; }
    last = -1;
    for (let k = n - 1; k >= 0; k--) { if (okArr[idx(k)]) last = k; kanan[k] = last; }
    for (let k = 0; k < n; k++) {
      const i = idx(k);
      if (okArr[i]) continue;
      const a = kiri[k], b = kanan[k];
      if (a < 0 && b < 0) continue;
      const j = (a < 0) ? b : (b < 0) ? a : ((k - a) <= (b - k) ? a : b);
      data[i] = data[idx(j)]; terisi[i] = 1;
    }
  }
  for (let r = 0; r < H; r++) lintas(k => r * W + k, W, ok);
  const ok2 = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) ok2[i] = ok[i] || terisi[i];
  for (let c = 0; c < W; c++) lintas(k => k * W + c, H, ok2);
}

// ---------------- Terrain dari DTM GeoTIFF (tanpa Cesium ion) ----------------
async function buatTerrainDTM(url) {
  // python http.server tidak mendukung HTTP Range → unduh utuh (±10 MB) lalu baca dari memori
  const resp = await fetch(url);
  if (!resp.ok) throw new Error('HTTP ' + resp.status);
  const tiff = await GeoTIFF.fromArrayBuffer(await resp.arrayBuffer());
  const img = await tiff.getImage();
  const W = img.getWidth(), H = img.getHeight();
  const [minX, minY, maxX, maxY] = img.getBoundingBox();
  const rx = (maxX - minX) / W, ry = (maxY - minY) / H;
  const nd = img.getGDALNoData();
  const raw = (await img.readRasters({ interleave: true }));
  const minValid = CONFIG.dtmMinValid ?? -50;   // < ini dianggap nodata (termasuk tepi −9999 yang tercampur bilinear)
  const valid = v => Number.isFinite(v) && v > minValid && v !== nd;
  const data = new Float32Array(W * H);
  const ok = new Uint8Array(W * H);
  const vals = [];
  for (let i = 0; i < raw.length; i++) {
    if (valid(raw[i])) { data[i] = raw[i]; ok[i] = 1; if (i % 37 === 0) vals.push(raw[i]); }
  }
  vals.sort((x, y) => x - y);
  const q = p => vals[Math.floor(p * (vals.length - 1))];
  const isi = q(0.5);                    // elevasi jauh di luar DTM = median (landai, tanpa tebing)
  logStatus(`DTM: ${W}×${H} px, ${rx.toFixed(2)} m, elevasi ${q(0).toFixed(1)}–${q(1).toFixed(1)} m (median ${isi.toFixed(1)})`);

  // Buang 1 piksel di tepi area valid (nilainya tercampur nodata saat resampling bilinear → parit palsu)
  const okAsli = ok.slice();
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    const i = r * W + c;
    if (!okAsli[i]) continue;
    if ((c > 0 && !okAsli[i - 1]) || (c < W - 1 && !okAsli[i + 1]) || (r > 0 && !okAsli[i - W]) || (r < H - 1 && !okAsli[i + W])) ok[i] = 0;
  }
  // Isi piksel nodata (di luar poligon AOI) dengan nilai valid terdekat: per baris, lalu per kolom
  isiNodata(data, ok, W, H);

  const FADE = CONFIG.dtmFadeMeter ?? 800;   // di luar DTM: landai ke median sejauh ini (m)
  function sampel(e, n) {
    let c = (e - minX) / rx - 0.5, r = (maxY - n) / ry - 0.5;
    const dc = Math.max(0, -c, c - (W - 1)) * rx, dr = Math.max(0, -r, r - (H - 1)) * ry;
    const jarak = Math.hypot(dc, dr);
    c = Math.min(Math.max(c, 0), W - 1); r = Math.min(Math.max(r, 0), H - 1);
    const c0 = Math.floor(c), r0 = Math.floor(r), c1 = Math.min(c0 + 1, W - 1), r1 = Math.min(r0 + 1, H - 1);
    const fc = c - c0, fr = r - r0;
    const v = data[r0 * W + c0] * (1 - fc) * (1 - fr) + data[r0 * W + c1] * fc * (1 - fr) +
              data[r1 * W + c0] * (1 - fc) * fr + data[r1 * W + c1] * fc * fr;
    if (jarak <= 0) return v;
    const t = Math.min(jarak / FADE, 1);
    return v + (isi - v) * t * t * (3 - 2 * t);   // smoothstep
  }
  window.tinggiDTM = (lon, lat) => { const [E, N] = UTM.fwd(lon, lat); return sampel(E, N); };   // elevasi DTM persis (dipakai model simulasi rute)
  // batas DTM dalam derajat (dengan margin) untuk melewati tile yang jauh
  const [lw, ls] = UTM.inv(minX, minY), [le, ln] = UTM.inv(maxX, maxY);
  const TS = 33;
  const provider = new Cesium.CustomHeightmapTerrainProvider({
    width: TS, height: TS,
    callback: function (x, y, level) {
      const rect = provider.tilingScheme.tileXYToRectangle(x, y, level);
      const w = Cesium.Math.toDegrees(rect.west), e = Cesium.Math.toDegrees(rect.east);
      const s = Cesium.Math.toDegrees(rect.south), n = Cesium.Math.toDegrees(rect.north);
      const out = new Float32Array(TS * TS);
      if (e < lw - 0.01 || w > le + 0.01 || n < ls - 0.01 || s > ln + 0.01) { out.fill(isi); return out; }
      for (let r = 0; r < TS; r++) {
        const lat = n - (n - s) * r / (TS - 1);     // baris 0 = utara
        for (let k = 0; k < TS; k++) {
          const lon = w + (e - w) * k / (TS - 1);
          const [E, N] = UTM.fwd(lon, lat);
          out[r * TS + k] = sampel(E, N);
        }
      }
      return out;
    },
  });
  return provider;
}

// ---------------- Panel layer ----------------
const layerList = document.getElementById('layerList');
function tambahCheckbox(nama, aktif, onChange, tersedia = true, catatan = '') {
  const lab = document.createElement('label');
  lab.className = 'baris' + (tersedia ? '' : ' disabled');
  lab.innerHTML = `<span class="teks">${nama}${catatan ? `<small>${catatan}</small>` : ''}</span>` +
                  `<input type="checkbox" ${aktif && tersedia ? 'checked' : ''} ${tersedia ? '' : 'disabled'}><span class="sw"></span>`;
  lab.querySelector('input').onchange = ev => onChange(ev.target.checked);
  layerList.appendChild(lab);
  return lab.querySelector('input');
}

const viewerReady = (async () => {
  const ellipsoid = new Cesium.EllipsoidTerrainProvider();
  const viewer = new Cesium.Viewer('map', {
    // basemap Twin: Esri World Light Gray polos (tanpa tint hijau)
    baseLayer: new Cesium.ImageryLayer(new Cesium.UrlTemplateImageryProvider({
      url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
      maximumLevel: 16, credit: 'Esri, HERE, Garmin, © OpenStreetMap contributors' })),
    terrainProvider: ellipsoid,
    baseLayerPicker: false, geocoder: false, timeline: false, animation: false,
    infoBox: false, selectionIndicator: false, sceneModePicker: false,   // panel info sendiri (label.js)
    homeButton: false, navigationHelpButton: false, fullscreenButton: false,
    contextOptions: { webgl: { preserveDrawingBuffer: true } },   // agar tombol screenshot tidak menghasilkan gambar hitam
  });
  viewer.scene.globe.depthTestAgainstTerrain = true;
  if ("verticalExaggeration" in viewer.scene) viewer.scene.verticalExaggeration = CONFIG.terrainExaggeration;
  window.viewer = viewer;

  // ---- Basemap Esri + tint hijau lembut (meniru layer-tint-hijau MapLibre, opasitas 0.14)
  const cv = document.createElement('canvas'); cv.width = cv.height = 4;
  const cx = cv.getContext('2d'); cx.fillStyle = '#2d8a56'; cx.fillRect(0, 0, 4, 4);
  const tint = viewer.imageryLayers.addImageryProvider(await Cesium.SingleTileImageryProvider.fromUrl(cv.toDataURL()));
  tint.alpha = 0.14; tint.show = false;   // tint hijau dimatikan: basemap Esri abu-abu polos
  tambahCheckbox('Peta dasar', true, v => { viewer.imageryLayers.get(0).show = v; }, true);

  // ---- Terrain DTM
  let dtm = null;
  if (await adaFile(CONFIG.dtm)) {
    try { dtm = await buatTerrainDTM(CONFIG.dtm); viewer.terrainProvider = dtm; }
    catch (err) { logStatus('Gagal memuat DTM: ' + err.message); }
  } else logStatus(`DTM belum ada (${CONFIG.dtm}) → terrain datar`);
  tambahCheckbox('Terrain 3D', !!dtm, v => viewer.terrainProvider = (v && dtm) ? dtm : ellipsoid, !!dtm, '');

  // ---- Raster XYZ (ortho, hillshade, slope)
  const rect = Cesium.Rectangle.fromDegrees(...CONFIG.aoiRect);
  for (const r of CONFIG.rasters) {
    const [tx, ty] = tileXY(CONFIG.pusat.lon, CONFIG.pusat.lat, 15);
    const probe = r.url.replace('{z}', 15).replace('{x}', tx).replace('{y}', ty);
    const ada = await adaFile(probe);
    if (!ada) { logStatus(`${r.nama}: tile belum ada (${probe})`); tambahCheckbox(r.nama, false, () => {}, false, '(belum ada)'); continue; }
    const layer = viewer.imageryLayers.addImageryProvider(new Cesium.UrlTemplateImageryProvider({
      url: r.url, maximumLevel: r.maxZoom, minimumLevel: 0, rectangle: rect,
    }));
    layer.alpha = r.alpha; layer.show = r.tampil;
    if (r.warnaTransparan) { layer.colorToAlpha = Cesium.Color.fromCssColorString(r.warnaTransparan); layer.colorToAlphaThreshold = r.ambangTransparan ?? 0.03; } // isian luar AOI jadi transparan
    (window.layerRaster ||= {})[r.nama] = layer;
    tambahCheckbox(r.nama, r.tampil, v => layer.show = v);
  }

  // ---- Tutupan lahan (tile PNG gaya kartun, sama dengan versi MapLibre): vegetasi · air · lahan terbuka · bangunan
  window.HTML_LEGENDA_TUTUPAN = htmlLegendaTutupan(TUTUPAN);
  try {
    const r = await fetch('data/tutupan_tiles/metadata.json', { cache: 'no-store' });
    if (r.ok) {
      const mt = await r.json();
      const VT = '?v=' + Object.values(mt.luas_ha || {}).join('_');   // versi tile: berubah tiap klasifikasi baru, jadi browser tidak pakai tile lama dari cache
      window.VERSI_TUTUPAN = VT;
      const lt = viewer.imageryLayers.addImageryProvider(new Cesium.UrlTemplateImageryProvider({
        url: 'data/tutupan_tiles/{z}/{x}/{y}.png' + VT, minimumLevel: 0, maximumLevel: mt.maxzoom,
        rectangle: Cesium.Rectangle.fromDegrees(...mt.bounds) }));
      lt.alpha = 0.95;
      window.layerTutupan = lt;
      tambahCheckbox('Tutupan lahan', true, v => lt.show = v, true);
      window.HTML_LEGENDA_TUTUPAN = htmlLegendaTutupan(mt.kelas ? mt : TUTUPAN); AlatKIPP.perbaruiLegenda();
    } else tambahCheckbox('Tutupan lahan', false, () => {}, false, '(belum ada)');
  } catch (e) { logStatus('Tutupan lahan gagal dimuat: ' + e.message); }

  // ---- Vektor (AOI, kontur)
  for (const v of CONFIG.vektor) {
    if (!(await adaFile(v.url))) { tambahCheckbox(v.nama, false, () => {}, false, '(belum ada)'); continue; }
    const ds = await Cesium.GeoJsonDataSource.load(v.url, {
      clampToGround: true, stroke: Cesium.Color.fromCssColorString(v.warna), strokeWidth: v.tebal,
      fill: Cesium.Color.TRANSPARENT,
    });
    for (const e of ds.entities.values) {
      if (e.polygon) {         // poligon → tampilkan garis tepinya saja
        const pos = e.polygon.hierarchy.getValue(Cesium.JulianDate.now()).positions;
        e.polyline = new Cesium.PolylineGraphics({ positions: [...pos, pos[0]], width: v.tebal, clampToGround: true,
                                                   material: Cesium.Color.fromCssColorString(v.warna) });
        e.polygon = undefined;
      }
    }
    ds.show = v.tampil;
    await viewer.dataSources.add(ds);
    tambahCheckbox(v.nama, v.tampil, s => ds.show = s);
  }

  // ---- Bangunan LOD1
  const ds = await Cesium.GeoJsonDataSource.load(CONFIG.bangunan);
  await viewer.dataSources.add(ds);
  for (const e of ds.entities.values) {
    const p = e.properties;
    const jenis = p.jenis ? p.jenis.getValue() : 'Lainnya';
    const relatif = p.dasar && p.dasar.getValue() === 'relatif_tanah';
    e.name = p.nama ? p.nama.getValue() : e.id;
    const man = (CONFIG.namaManual || {})[p.id && p.id.getValue()];
    if (man) { e.name = man.nama; p.addProperty('nama_manual_sumber', man.sumber || 'manual'); }
    const kman = (CONFIG.namaManual || {})[p.kompleks_id && p.kompleks_id.getValue()];
    if (kman) p.kompleks.setValue(kman.nama);
    e.polygon.height = relatif ? 0 : p.base_h.getValue();
    e.polygon.extrudedHeight = relatif ? p.tinggi_m.getValue() : p.top_h.getValue();
    if (relatif) {
      e.polygon.heightReference = Cesium.HeightReference.RELATIVE_TO_GROUND;
      e.polygon.extrudedHeightReference = Cesium.HeightReference.RELATIVE_TO_GROUND;
    }
    e._jenis = jenis;
    e.polygon.material = window.warnaBangunan(e);
    e.polygon.outline = false;
    const opt = k => (p[k] && p[k].getValue() !== null && p[k].getValue() !== undefined) ? p[k].getValue() : '-';
    e.description = `<table class="cesium-infoBox-defaultTable">
      <tr><th>ID</th><td>${opt('id')}</td></tr>
      <tr><th>Nama</th><td>${e.name} <i>(${opt('nama_sumber')})</i></td></tr>
      <tr><th>Jenis</th><td>${jenis} <i>(${opt('jenis_sumber')})</i></td></tr>
      <tr><th>Tinggi</th><td>${opt('tinggi_m')} m (median nDSM)</td></tr>
      <tr><th>Luas</th><td>${opt('luas_m2')} m²</td></tr>
      <tr><th>Lantai (OSM)</th><td>${opt('lantai_osm')}</td></tr>
      <tr><th>OSM ID</th><td>${opt('osm_id')}</td></tr>
      <tr><th>Sumber footprint</th><td>© OpenStreetMap contributors</td></tr></table>`;
  }
  // warna per jenis bangunan (menggantikan switch "Model 3D bangunan"; model 3D selalu tampil)
  const hitungJenis = {}; for (const e of ds.entities.values) hitungJenis[e._jenis] = (hitungJenis[e._jenis] || 0) + 1;
  tambahCheckbox('Warna per jenis bangunan', false, v => {
    window.warnaPerJenis = v;
    for (const e of ds.entities.values) e.polygon.material = window.warnaBangunan(e);
    if (window.segarWarnaLod2) window.segarWarnaLod2();
    AlatKIPP.legendaJenis = v ? AlatKIPP.htmlLegendaJenis(hitungJenis) : ''; AlatKIPP.perbaruiLegenda();
  }, true);
  window.dsBangunan = ds;
  // ---- Label wilayah (sama dengan versi MapLibre)
  const dsWil = new Cesium.CustomDataSource('label-wilayah');
  const ZOOM146 = 7500;   // setara zoom ±14,6 MapLibre: label kawasan baru muncul saat kamera lebih dekat dari ini (m)
  const G = AlatKIPP.GAYA_LABEL, fontL = g => `${g.miring ? 'italic ' : ''}${g.tebal} ${g.ukuran + 1}px "Segoe UI", system-ui, sans-serif`;
  for (const { nama, lon, lat, tipe } of AlatKIPP.wilayahGabung()) {   // gaya Naraga: teks polos + halo putih, nama bernomor digabung
    const g = G[tipe] || G.kawasan;
    dsWil.entities.add({ position: Cesium.Cartesian3.fromDegrees(lon, lat), label: {
      text: nama, font: fontL(g), fillColor: Cesium.Color.fromCssColorString(g.warna),
      outlineColor: Cesium.Color.WHITE.withAlpha(0.95), outlineWidth: 4, style: Cesium.LabelStyle.FILL_AND_OUTLINE,
      heightReference: Cesium.HeightReference.CLAMP_TO_GROUND, disableDepthTestDistance: Number.POSITIVE_INFINITY,
      verticalOrigin: Cesium.VerticalOrigin.CENTER, distanceDisplayCondition: tipe === 'kota' ? undefined : new Cesium.DistanceDisplayCondition(0, ZOOM146) } });
  }
  await viewer.dataSources.add(dsWil);
  tambahCheckbox('Label wilayah', true, v => dsWil.show = v);
  // ---- Label nama bangunan (sama dengan MapLibre: teks bernama saja, default mati, muncul saat dekat)
  const dsLbl = new Cesium.CustomDataSource('label-bangunan'); dsLbl.show = false;
  const calonLabel = [];
  for (const e of ds.entities.values) {
    const p = e.properties, gv = k => p[k] ? p[k].getValue() : undefined;
    if (!AlatKIPP.namaAsli({ nama: e.name, nama_sumber: gv('nama_sumber'), id: gv('id') }) || !p.lon_c) continue;
    const relatif = gv('dasar') === 'relatif_tanah';
    calonLabel.push({ nama: e.name, lon: gv('lon_c'), lat: gv('lat_c'), kompleks: gv('kompleks'), tinggi: (relatif ? gv('tinggi_m') : gv('top_h') || 0) + 3, relatif });
  }
  for (const d of AlatKIPP.labelBangunan(calonLabel)) {   // bangunan bernomor (ASN 2 Tower 1..8) jadi satu label kompleks
    dsLbl.entities.add({ position: Cesium.Cartesian3.fromDegrees(d.lon, d.lat, d.tinggi), label: {
      text: d.nama, font: fontL(G.bangunan), fillColor: Cesium.Color.fromCssColorString(G.bangunan.warna),
      outlineColor: Cesium.Color.WHITE.withAlpha(0.95), outlineWidth: 4, style: Cesium.LabelStyle.FILL_AND_OUTLINE, verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
      heightReference: d.relatif ? Cesium.HeightReference.RELATIVE_TO_GROUND : Cesium.HeightReference.NONE,
      distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 2500), disableDepthTestDistance: Number.POSITIVE_INFINITY } });
  }
  await viewer.dataSources.add(dsLbl);
  tambahCheckbox('Label nama bangunan', false, v => dsLbl.show = v, true);
  AlatKIPP.perbaruiLegenda();

  // kamera awal sama dengan MapLibre: pusat KIPP, zoom 14.5, pitch 48°, bearing −10°
  window.terbangHome = (durasi = 2) => {
    const lat = CONFIG.pusat.lat, mpp = 78271.517 * Math.cos(lat * Math.PI / 180) / 2 ** 14.5;
    const jarak = mpp * viewer.canvas.clientHeight / 2 / Math.tan(viewer.camera.frustum.fovy / 2);
    viewer.camera.flyToBoundingSphere(new Cesium.BoundingSphere(Cesium.Cartesian3.fromDegrees(CONFIG.pusat.lon, lat, 60), 0),
      { offset: new Cesium.HeadingPitchRange(Cesium.Math.toRadians(-10), Cesium.Math.toRadians(-(90 - 48)), jarak), duration: durasi });
  };
  terbangHome(0);
  return viewer;
})();
