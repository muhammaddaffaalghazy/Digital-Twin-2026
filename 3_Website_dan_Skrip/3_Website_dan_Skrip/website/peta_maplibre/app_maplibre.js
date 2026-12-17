// Kelas tutupan lahan (sama dengan buat_tile_tutupan.py); bangunan 3D diberi warna kelas "Bangunan"
const TUTUPAN = { kelas: { 1: 'Vegetasi', 2: 'Tubuh air', 3: 'Lahan terbuka', 4: 'Lahan terbangun' },
                  warna: { 1: '#b5d3a3', 2: '#8fb8de', 3: '#ecd7ad', 4: '#d5ae98', 5: '#f6f3ed' },
                  sub: { 5: 'jalan & perkerasan' } };
const WARNA_BANGUNAN = '#c49a80';      // bangunan 3D: satu warna, turunan kelas "Lahan terbangun"
function htmlLegendaTutupan(mt) {
  const ha = k => mt.luas_ha && mt.luas_ha[k] !== undefined ? `<em>${Number(mt.luas_ha[k]).toLocaleString('id-ID', { maximumFractionDigits: 1 })} ha</em>` : '';
  return Object.entries(mt.kelas).map(([k, n]) => `<div><span style="background:${mt.warna[k]}"></span>${n}${ha(k)}</div>` +
    (k === '4' && mt.sub ? Object.entries(mt.sub).map(([s, t]) => `<div class="sub"><span style="background:${mt.warna[s]};border:1px solid #d9d3c7"></span>${t.split(' (')[0]}${ha(s)}</div>`).join('') : '')).join('');
}
// Kategori US AQI (EPA), dipakai panel sensor
function kategoriAqi(v) {
  if (!Number.isFinite(v)) return ['–', '#9ca3af'];
  return v <= 50 ? ['Baik', '#16a34a'] : v <= 100 ? ['Sedang', '#ca8a04'] : v <= 150 ? ['Tidak sehat (sensitif)', '#ea580c']
    : v <= 200 ? ['Tidak sehat', '#dc2626'] : v <= 300 ? ['Sangat tidak sehat', '#7c3aed'] : ['Berbahaya', '#7f1d1d'];
}
// gaya baris turunan legenda (jalan & perkerasan)
{ const st = document.createElement('style'); st.textContent = '#legend div.sub{padding-left:14px;font-size:11px;color:#6b7280}#legend div.sub span{width:9px;height:9px}'; document.head.appendChild(st); }
window.HTML_LEGENDA_TUTUPAN = htmlLegendaTutupan(TUTUPAN);
const WARNA = {
  'Pemerintahan': '#e0b050', 'Hunian': '#e07a5f', 'Komersial': '#c77dff', 'Kesehatan': '#5fd3a0',
  'Pendidikan': '#4ea8de', 'Ibadah': '#90be6d', 'Fasilitas Umum': '#f4a261', 'Utilitas': '#ffd166',
  'Parkir': '#9e9e9e', 'Struktur/Menara': '#8d99ae', 'Bangunan Penunjang': '#cfcfcf',
  'Gedung (fungsi belum diketahui)': '#e8e8e8', 'Lainnya': '#d9d9d9'
};

const layerList = document.getElementById('layerList');
function tambahSwitch(nama, aktif, onChange, catatan = '', tersedia = true) {
  const lab = document.createElement('label');
  lab.className = 'baris' + (tersedia ? '' : ' disabled');
  lab.innerHTML = `<span class="teks">${nama}${catatan ? `<small>${catatan}</small>` : ''}</span>` +
                  `<input type="checkbox" ${aktif && tersedia ? 'checked' : ''} ${tersedia ? '' : 'disabled'}><span class="sw"></span>`;
  lab.querySelector('input').onchange = ev => onChange(ev.target.checked);
  layerList.appendChild(lab);
}

async function cekFile(url) {
  try { const r = await fetch(url, { method: 'HEAD' }); return r.ok; } catch { return false; }
}

// ===== Terrain: DTM KIPP sebagai tile Terrarium lokal (dibuat oleh buat_terrarium_tiles.py) =====
// MapLibre tidak bisa membaca GeoTIFF, jadi DTM di-encode ke PNG Terrarium (format sama dengan tile AWS).
// Di zoom tinggi, tile di luar AOI sengaja tidak dibuat; handler di bawah memotong dan memperbesar
// tile induknya (interpolasi bilinear pada nilai tinggi, bukan pada warna) supaya tidak ada lubang/404.
const DTM_DIR = 'data/dtm_terrarium';
function tileKeLonLat(z, x, y) {
  const n = 2 ** z;
  return [x / n * 360 - 180, Math.atan(Math.sinh(Math.PI * (1 - 2 * y / n))) * 180 / Math.PI];
}
function tileDalam(z, x, y, b) {
  const [w, n] = tileKeLonLat(z, x, y), [e, s] = tileKeLonLat(z, x + 1, y + 1);
  return !(e < b[0] || w > b[2] || n < b[1] || s > b[3]);
}
async function potongInduk(buf, dz, x, y) {
  const bmp = await createImageBitmap(new Blob([buf], { type: 'image/png' }),
                                      { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const cv = new OffscreenCanvas(256, 256);
  const cx = cv.getContext('2d', { willReadFrequently: true });
  cx.drawImage(bmp, 0, 0);
  const src = cx.getImageData(0, 0, 256, 256).data;
  const H = new Float32Array(65536);
  for (let i = 0; i < 65536; i++) H[i] = src[4 * i] * 256 + src[4 * i + 1] + src[4 * i + 2] / 256 - 32768;
  const n = 1 << dz, ox = (x - ((x >> dz) << dz)) * 256 / n, oy = (y - ((y >> dz) << dz)) * 256 / n;
  const out = cx.createImageData(256, 256), d = out.data;
  for (let j = 0; j < 256; j++) {
    const v = Math.min(255, Math.max(0, oy + (j + 0.5) / n - 0.5)), v0 = Math.min(254, Math.floor(v)), fv = v - v0;
    for (let i = 0; i < 256; i++) {
      const u = Math.min(255, Math.max(0, ox + (i + 0.5) / n - 0.5)), u0 = Math.min(254, Math.floor(u)), fu = u - u0;
      const a = v0 * 256 + u0;
      const h = H[a] * (1 - fu) * (1 - fv) + H[a + 1] * fu * (1 - fv) + H[a + 256] * (1 - fu) * fv + H[a + 257] * fu * fv;
      const e = Math.round((h + 32768) * 256), k = 4 * (j * 256 + i);
      d[k] = Math.floor(e / 65536); d[k + 1] = Math.floor(e / 256) % 256; d[k + 2] = e % 256; d[k + 3] = 255;
    }
  }
  cx.putImageData(out, 0, 0);
  return await (await cv.convertToBlob({ type: 'image/png' })).arrayBuffer();
}
async function tambahTerrainKIPP() {
  let meta = null;
  try { const r = await fetch(`${DTM_DIR}/metadata.json`); if (r.ok) meta = await r.json(); } catch (e) {}
  if (!meta) {
    console.warn('Folder ' + DTM_DIR + ' belum ada, terrain memakai DEM global AWS');
    map.addSource('terrain-dem', { type: 'raster-dem', encoding: 'terrarium', tileSize: 256, maxzoom: 15,
      tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'] });
    return 'DEM global AWS (kasar)';
  }
  const base = new URL(DTM_DIR + '/', location.href).href;
  maplibregl.addProtocol('dtmkipp', async (params, abort) => {
    const [z, x, y] = params.url.replace('dtmkipp://', '').split('/').map(Number);
    let dz = 0;
    while (z - dz > meta.pad_zmax && !tileDalam(z - dz, x >> dz, y >> dz, meta.bounds_aoi)) dz++;
    for (; z - dz >= meta.minzoom; dz++) {
      const r = await fetch(`${base}${z - dz}/${x >> dz}/${y >> dz}.png`, { signal: abort.signal });
      if (!r.ok) continue;
      const buf = await r.arrayBuffer();
      return { data: dz === 0 ? buf : await potongInduk(buf, dz, x, y) };
    }
    throw new Error('Tile DTM tidak ada');
  });
  map.addSource('terrain-dem', { type: 'raster-dem', encoding: 'terrarium', tileSize: 256,
    tiles: ['dtmkipp://{z}/{x}/{y}'], minzoom: meta.minzoom, maxzoom: meta.maxzoom, bounds: meta.bounds });
  return `DTM KIPP ${(+meta.resolusi_dtm_m).toFixed(2)} m (z${meta.maxzoom})`;
}

const map = new maplibregl.Map({
  container: 'map',
  center: [CONFIG.pusat.lon, CONFIG.pusat.lat],
  zoom: 14.5,
  pitch: 48,
  maxPitch: 85,   // bisa dimiringkan hampir horizontal (default MapLibre hanya 60)
  bearing: -10,
  antialias: true,
  style: {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',   // font OpenFreeMap (dipakai basemap & label kita)
    sources: {
      'basemap-esri': {
        type: 'raster',
        tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}'],
        tileSize: 256, maxzoom: 16
      },
    // 'terrain-dem' ditambahkan saat load oleh tambahTerrainKIPP() (DTM KIPP lokal, fallback DEM global AWS)
      'label-wilayah': {
        type: 'geojson',
        data: {
          type: 'FeatureCollection',
          features: [
            { type: 'Feature', properties: { nama: 'Nusantara', ukuran: 16 }, geometry: { type: 'Point', coordinates: [116.7092, -0.9726] } },
            { type: 'Feature', properties: { nama: 'Bumi Harapan', ukuran: 12 }, geometry: { type: 'Point', coordinates: [116.7425, -0.9685] } },
            { type: 'Feature', properties: { nama: 'Sepaku', ukuran: 12 }, geometry: { type: 'Point', coordinates: [116.7745, -0.9330] } },
            { type: 'Feature', properties: { nama: 'Bukit Raya', ukuran: 12 }, geometry: { type: 'Point', coordinates: [116.7680, -0.9410] } },
            { type: 'Feature', properties: { nama: 'Suka Raja', ukuran: 12 }, geometry: { type: 'Point', coordinates: [116.7980, -0.9400] } },
            { type: 'Feature', properties: { nama: 'Karang Jinawi', ukuran: 12 }, geometry: { type: 'Point', coordinates: [116.7920, -0.9120] } }
          ]
        }
      }
    },
    layers: [
        {
            id: 'layer-basemap',
            type: 'raster',
            source: 'basemap-esri',
            paint: {
            'raster-contrast': 0.15,
            'raster-brightness-max': 0.96
            }
        },
        {
            id: 'layer-tint-hijau',
            type: 'background',
            paint: {
            'background-color': '#2d8a56', // hijau zamrud senada tombol UI
            'background-opacity': 0.14     // 0.14 = hijau muda lembut; naikkan ke 0.22 jika ingin lebih hijau
            }
        }
        ]
  }
});

map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');

let dataBangunan = [];
let gedungTertinggi = null;

map.on('load', async () => {
  // 1. Peta Dasar: OpenFreeMap "Liberty" (vektor OSM, gratis tanpa API key). Kalau gagal dimuat, pakai Esri Light Gray.
  let idDasar = ['layer-basemap', 'layer-tint-hijau'], namaDasar = 'Esri Light Sage';
  try {
    const st = await fetch('https://tiles.openfreemap.org/styles/liberty').then(r => { if (!r.ok) throw new Error(r.status); return r.json(); });
    if (st.sprite) map.setSprite(st.sprite);
    for (const [k, src] of Object.entries(st.sources)) map.addSource('ofm-' + k, src);
    const ids = [];
    for (const l of st.layers) {
      if (l.type === 'fill-extrusion') continue;          // gedung 3D bawaan basemap dibuang, pakai model LOD1 kita
      const ly = { ...l, id: 'ofm-' + l.id };
      if (l.source) ly.source = 'ofm-' + l.source;
      map.addLayer(ly, 'layer-basemap'); ids.push(ly.id);
      const f = l.layout && l.layout['text-font']; if (!window.FONT_LABEL && Array.isArray(f) && /Regular/.test(f[0])) window.FONT_LABEL = [f[0]];
    }
    map.setLayoutProperty('layer-basemap', 'visibility', 'none');
    map.setLayoutProperty('layer-tint-hijau', 'visibility', 'none');
    idDasar = ids; namaDasar = 'OpenFreeMap Liberty';
  } catch (e) { console.warn('OpenFreeMap gagal dimuat, pakai Esri', e); }
  tambahSwitch('Peta dasar', true, v => idDasar.forEach(id => map.setLayoutProperty(id, 'visibility', v ? 'visible' : 'none')));

  // 2. Terrain 3D
  const infoTerrain = await tambahTerrainKIPP();
  map.setTerrain({ source: 'terrain-dem', exaggeration: 1.0 });
  tambahSwitch('Terrain 3D', true, v => map.setTerrain(v ? { source: 'terrain-dem', exaggeration: 1.0 } : null));

// Daftarkan protokol custom 'ortho-clean://' untuk membuat latar putih JPEG di luar AOI menjadi transparan
  maplibregl.addProtocol('ortho-clean', async (params) => {
    const urlAsli = params.url.replace('ortho-clean://', '');
    const resp = await fetch(urlAsli);
    if (!resp.ok) throw new Error('Tile tidak ditemukan');
    const blob = await resp.blob();
    const bmp = await createImageBitmap(blob);

    const canvas = document.createElement('canvas');
    canvas.width = bmp.width;
    canvas.height = bmp.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bmp, 0, 0);

    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      // Piksel putih murni di luar batas poligon AOI (R, G, B >= 250) dibuat transparan
      if (d[i] >= 250 && d[i + 1] >= 250 && d[i + 2] >= 250) {
        d[i + 3] = 0;
      }
    }
    ctx.putImageData(imgData, 0, 0);
    const pngBlob = await new Promise(res => canvas.toBlob(res, 'image/png'));
    return { data: await pngBlob.arrayBuffer() };
  });

  // 3. Raster XYZ (Orthophoto, Hillshade, Slope)
  for (const r of CONFIG.rasters) {
    const idSrc = 'src-' + r.nama.toLowerCase();
    const idLyr = 'lyr-' + r.nama.toLowerCase();
    const tileUrl = r.nama === 'Orthophoto' ? `ortho-clean://${r.url}` : r.url;

    map.addSource(idSrc, {
      type: 'raster',
      tiles: [tileUrl],
      tileSize: 256,
      minzoom: 12,
      maxzoom: r.maxZoom || 19,
      bounds: CONFIG.aoiRect
    });
    map.addLayer({
      id: idLyr,
      type: 'raster',
      source: idSrc,
      layout: { visibility: r.tampil ? 'visible' : 'none' },
      paint: { 'raster-opacity': r.alpha ?? 1.0 }
    });
    tambahSwitch(r.nama, r.tampil, v => map.setLayoutProperty(idLyr, 'visibility', v ? 'visible' : 'none'));
  }

  // 3b. Tutupan lahan (tile PNG gaya kartun dari buat_tile_tutupan.py): vegetasi · air · lahan terbuka · bangunan
  try {
    const r = await fetch('data/tutupan_tiles/metadata.json', { cache: 'no-store' });
    if (r.ok) {
      const mt = await r.json();
      const VT = '?v=' + Object.values(mt.luas_ha || {}).join('_');   // versi tile: berubah tiap klasifikasi baru, jadi browser tidak pakai tile lama dari cache
      window.VERSI_TUTUPAN = VT;
      map.addSource('src-tutupan', { type: 'raster', tileSize: 256, minzoom: mt.minzoom, maxzoom: mt.maxzoom, bounds: mt.bounds,
        tiles: [new URL('data/tutupan_tiles/{z}/{x}/{y}.png', location.href).href.replace(/%7B/g, '{').replace(/%7D/g, '}') + VT] });
      map.addLayer({ id: 'lyr-tutupan', type: 'raster', source: 'src-tutupan', paint: { 'raster-opacity': 0.95, 'raster-fade-duration': 0 } });
      tambahSwitch('Tutupan lahan', true, v => map.setLayoutProperty('lyr-tutupan', 'visibility', v ? 'visible' : 'none'));
      window.HTML_LEGENDA_TUTUPAN = htmlLegendaTutupan(mt.kelas ? mt : TUTUPAN); AlatKIPP.perbaruiLegenda();
    }
  } catch (e) { console.warn('Tutupan lahan belum ada', e); }

  // 4. Vektor (Batas AOI, Kontur)
  for (const v of CONFIG.vektor) {
    const ada = await cekFile(v.url);
    if (!ada) { tambahSwitch(v.nama, false, () => {}, '(belum ada)', false); continue; }
    const idSrc = 'src-' + v.nama.toLowerCase().replace(/\s+/g, '-');
    const idLyr = 'lyr-' + v.nama.toLowerCase().replace(/\s+/g, '-');
    map.addSource(idSrc, { type: 'geojson', data: v.url });
    map.addLayer({
      id: idLyr, type: 'line', source: idSrc,
      layout: { visibility: v.tampil ? 'visible' : 'none' },
      paint: { 'line-color': v.warna, 'line-width': v.tebal }
    });
    tambahSwitch(v.nama, v.tampil, s => map.setLayoutProperty(idLyr, 'visibility', s ? 'visible' : 'none'));
  }

  // 5. Bangunan 3D LOD1
  if (await cekFile(CONFIG.bangunan)) {
    const resp = await fetch(CONFIG.bangunan);
    const geojson = await resp.json();
    const hitungJenis = {};
    const labelFitur = [];

    geojson.features.forEach((f, idx) => {
      const p = f.properties || {};
      const id = p.id || `B${idx + 1}`;
      const man = (CONFIG.namaManual || {})[id];
      if (man) p.nama = man.nama;
      const jenis = p.jenis || 'Lainnya';
      const tinggi = Number(p.tinggi_m) || 5;
      hitungJenis[jenis] = (hitungJenis[jenis] || 0) + 1;

      // Hitung titik tengah sederhana untuk pencarian & label
      const coords = f.geometry.type === 'Polygon' ? f.geometry.coordinates[0] : f.geometry.coordinates[0][0];
      let sx = 0, sy = 0;
      coords.forEach(c => { sx += c[0]; sy += c[1]; });
      const center = [sx / coords.length, sy / coords.length];

      const item = { id, nama: p.nama || id, jenis, tinggi, luas: p.luas_m2 || '-', lantai: p.lantai_osm || '-', center };
      dataBangunan.push(item);
      if (!gedungTertinggi || tinggi > gedungTertinggi.tinggi) gedungTertinggi = item;

      // label hanya untuk nama asli (OSM / manual), bukan nama otomatis seperti "Hunian B006"
      if (AlatKIPP.namaAsli({ ...p, id })) {
        labelFitur.push({ nama: p.nama, tinggi, kompleks: p.kompleks, lon: p.lon_c || center[0], lat: p.lat_c || center[1] });
      }
    });

    map.addSource('src-bangunan', { type: 'geojson', data: geojson });
    map.addLayer({
      id: 'lyr-bangunan', type: 'fill-extrusion', source: 'src-bangunan',
      paint: {
        'fill-extrusion-color': WARNA_BANGUNAN,   // satu warna: kelas tutupan "Bangunan"
        'fill-extrusion-height': ['coalesce', ['get', 'tinggi_m'], 5],
        'fill-extrusion-base': 0,
        'fill-extrusion-opacity': CONFIG.opasitasBangunan ?? 0.95
      }
    });
    // sorotan bangunan terpilih
    map.addLayer({ id: 'lyr-bangunan-pilih', type: 'fill-extrusion', source: 'src-bangunan', filter: ['==', ['get', 'id'], '__tidak_ada__'],
      paint: { 'fill-extrusion-color': '#f2c14e', 'fill-extrusion-height': ['+', ['coalesce', ['get', 'tinggi_m'], 5], 0.4], 'fill-extrusion-base': 0, 'fill-extrusion-opacity': 1 } });
    window.geojsonBangunan = geojson;
    // sorot saat kursor di atas bangunan: blok sama, warna lebih terang (gaya Naraga)
    const terangJenis = ['match', ['get', 'jenis'], ...Object.entries(AlatKIPP.WARNA_JENIS).flatMap(([j, w]) => [j, AlatKIPP.terang(w)]), AlatKIPP.terang(AlatKIPP.warnaJenis('Lainnya'))];
    map.addLayer({ id: 'lyr-bangunan-hover', type: 'fill-extrusion', source: 'src-bangunan', filter: ['==', ['get', 'id'], '__tidak_ada__'],
      paint: { 'fill-extrusion-color': AlatKIPP.terang(WARNA_BANGUNAN), 'fill-extrusion-height': ['+', ['coalesce', ['get', 'tinggi_m'], 5], 0.2], 'fill-extrusion-base': 0, 'fill-extrusion-opacity': 1 } }, 'lyr-bangunan-pilih');
    let kunciHover = null;
    window.aturHoverBangunan = k => {
      if (k === kunciHover) return; kunciHover = k;
      const f = ['==', ['coalesce', ['get', 'fasilitas'], ['get', 'id']], k || '__tidak_ada__'];
      map.setFilter('lyr-bangunan-hover', window.filterLod2 ? ['all', f, window.filterLod2] : f);
      if (window.hoverLod2) window.hoverLod2(k);
    };
    // warna per jenis bangunan (menggantikan switch "Model 3D bangunan"; model 3D selalu tampil)
    const warnaJenis = ['match', ['get', 'jenis'], ...Object.entries(AlatKIPP.WARNA_JENIS).flat(), AlatKIPP.warnaJenis('Lainnya')];
    tambahSwitch('Warna per jenis bangunan', false, v => {
      map.setPaintProperty('lyr-bangunan', 'fill-extrusion-color', v ? warnaJenis : WARNA_BANGUNAN);
      window.warnaPerJenis = v; if (window.segarWarnaLod2) window.segarWarnaLod2();
      map.setPaintProperty('lyr-bangunan-hover', 'fill-extrusion-color', v ? terangJenis : AlatKIPP.terang(WARNA_BANGUNAN));
      AlatKIPP.legendaJenis = v ? AlatKIPP.htmlLegendaJenis(hitungJenis) : ''; AlatKIPP.perbaruiLegenda();
    });

    // Label wilayah gaya Naraga: teks polos + halo putih; nama yang hanya beda nomor digabung (AlatKIPP.wilayahGabung)
    const G = AlatKIPP.GAYA_LABEL, FONT = window.FONT_LABEL || ['Noto Sans Regular'];
    const FONT_I = [FONT[0].replace(/Regular$/, 'Italic')], FONT_B = [FONT[0].replace(/Regular$/, 'Bold')];
    map.getSource('label-wilayah').setData({ type: 'FeatureCollection', features: AlatKIPP.wilayahGabung().map(d =>
      ({ type: 'Feature', properties: { nama: d.nama, tipe: d.tipe }, geometry: { type: 'Point', coordinates: [d.lon, d.lat] } })) });
    const perTipe = k => ['match', ['get', 'tipe'], ...['kota', 'tengara', 'air'].flatMap(t => [t, G[t][k]]), G.kawasan[k]];
    // satu layer per jenis font (text-font konstan lebih aman daripada ekspresi data-driven)
    const LBL_WIL = [['lyr-label-wilayah', ['!', ['in', ['get', 'tipe'], ['literal', ['kota', 'air']]]], FONT, 3],
      ['lyr-label-air', ['==', ['get', 'tipe'], 'air'], FONT_I, 2], ['lyr-label-kota', ['==', ['get', 'tipe'], 'kota'], FONT_B, 0]];
    for (const [id, fil, font] of LBL_WIL) map.addLayer({
      id, type: 'symbol', source: 'label-wilayah',
      filter: ['all', fil, ['any', ['==', ['get', 'tipe'], 'kota'], ['>=', ['zoom'], 14.6]]],
      layout: { 'text-field': ['get', 'nama'], 'text-anchor': 'center', 'text-max-width': 9, 'text-font': font,
        'text-size': perTipe('ukuran'), 'text-letter-spacing': ['match', ['get', 'tipe'], 'air', 0.06, 0.01],
        'symbol-sort-key': ['match', ['get', 'tipe'], 'kota', 0, 'tengara', 1, 'air', 2, 3] },
      paint: { 'text-color': perTipe('warna'), 'text-halo-color': 'rgba(255,255,255,0.95)', 'text-halo-width': 1.6, 'text-halo-blur': 0.3 }
    });
    tambahSwitch('Label wilayah', true, v => LBL_WIL.forEach(([id]) => map.setLayoutProperty(id, 'visibility', v ? 'visible' : 'none')));

    // Label nama bangunan: teks polos seperti label wilayah; bangunan bernomor (ASN 2 Tower 1..8) jadi satu label kompleks
    const labelGabung = AlatKIPP.labelBangunan(labelFitur);
    map.addSource('src-label-bgn', { type: 'geojson', data: { type: 'FeatureCollection', features: labelGabung.map(d =>
      ({ type: 'Feature', properties: { nama: d.nama, tinggi: d.tinggi || 0 }, geometry: { type: 'Point', coordinates: [d.lon, d.lat] } })) } });
    map.addLayer({
      id: 'lyr-label-bgn', type: 'symbol', source: 'src-label-bgn', minzoom: 15,
      layout: { 'text-field': ['get', 'nama'], 'text-font': FONT_B, 'text-size': G.bangunan.ukuran, 'text-max-width': 10,
        'symbol-sort-key': ['-', 0, ['get', 'tinggi']], 'visibility': 'none' },
      paint: { 'text-color': G.bangunan.warna, 'text-halo-color': 'rgba(255,255,255,0.95)', 'text-halo-width': 1.6, 'text-halo-blur': 0.3 }
    });
    tambahSwitch('Label nama bangunan', false, v => map.setLayoutProperty('lyr-label-bgn', 'visibility', v ? 'visible' : 'none'));

    // Isi Legenda
    // Legenda: hanya kelas tutupan lahan (bukan per jenis bangunan)
    AlatKIPP.perbaruiLegenda();

    if (gedungTertinggi) {
      document.getElementById('btnTertinggi').innerText = `Gedung tertinggi (${gedungTertinggi.tinggi} m)`;
    }
  }

});

if (window.initAlatPeta) {
    window.initAlatPeta(map, dataBangunan); // sesuaikan variabel GeoJSON bangunanmu (mis. geojsonBangunan / dataBangunan)
  }

// Klik Bangunan 3D -> Panel Detail Kanan Atas
function tampilkanDetail(p) {
  document.querySelectorAll('.ak-panel').forEach(x => x.classList.add('ak-tersembunyi'));
  document.getElementById('panelDetail').style.display = 'block';
  { const s = document.querySelector('#panelDetail .detail-sub'); if (s) s.textContent = 'DETAIL MODEL 3D'; }
  document.getElementById('detNama').innerText = p.nama || p.id || 'Bangunan';
  document.getElementById('detTabel').innerHTML = `
    <tr><td>ID</td><td>${p.id || '-'}</td></tr>
    <tr><td>Jenis</td><td>${p.jenis || '-'}</td></tr>
    <tr><td>Tinggi bangunan</td><td>${p.tinggi_m ?? p.tinggi} m</td></tr>
    <tr><td>Luas tapak</td><td>${p.luas_m2 ?? p.luas} m²</td></tr>
    <tr><td>Jumlah lantai (OSM)</td><td>${p.lantai_osm ?? p.lantai}</td></tr>
  `;
}
// pilih bangunan: buka detail, sorot, dan terbang ke bangunan (zoom menyesuaikan ukuran tapak)
function pilihBangunan(b) {
  if (!b) return;
  const id = b.id;
  tampilkanDetail(b);
  // bangunan yang digabung ke satu fasilitas (mis. RS Hermina + gedung parkirnya) disorot & di-zoom bersama
  const semua = window.geojsonBangunan ? window.geojsonBangunan.features : [];
  const f = semua.find(x => x.properties.id === id), fas = f && f.properties.fasilitas;
  const grup = fas ? semua.filter(x => x.properties.fasilitas === fas) : f ? [f] : [];
  const fPilih = fas ? ['==', ['get', 'fasilitas'], fas] : ['==', ['get', 'id'], id];
  if (map.getLayer('lyr-bangunan-pilih')) map.setFilter('lyr-bangunan-pilih', window.filterLod2 ? ['all', fPilih, window.filterLod2] : fPilih);
  if (window.sorotLod2) window.sorotLod2(grup.map(g => g.properties.id));
  if (grup.length) {
    const cs = grup.flatMap(g => (g.geometry.type === 'Polygon' ? g.geometry.coordinates : g.geometry.coordinates.flat()).flat());
    const xs = cs.map(c => c[0]), ys = cs.map(c => c[1]);
    map.fitBounds([[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]], { padding: { top: 140, bottom: 140, left: 380, right: 360 }, maxZoom: 18.6, pitch: 55, bearing: map.getBearing(), duration: 1600 });
  } else if (b.center) map.flyTo({ center: b.center, zoom: 17.5, pitch: 55 });
}
window.pilihBangunan = pilihBangunan;
map.on('click', 'lyr-bangunan', e => {
  if (window.modeKlikAlat) return;
  const p = e.features[0].properties;
  pilihBangunan(dataBangunan.find(b => b.id === p.id) || { ...p, center: [e.lngLat.lng, e.lngLat.lat] });
});
map.on('mouseenter', 'lyr-bangunan', () => map.getCanvas().style.cursor = 'pointer');
map.on('mouseleave', 'lyr-bangunan', () => map.getCanvas().style.cursor = '');
document.getElementById('tutupDetail').onclick = () => {
  document.getElementById('panelDetail').style.display = 'none';
  document.querySelectorAll('.ak-panel').forEach(x => x.classList.remove('ak-tersembunyi'));
  if (map.getLayer('lyr-bangunan-pilih')) map.setFilter('lyr-bangunan-pilih', ['==', ['get', 'id'], '__tidak_ada__']); if (window.sorotLod2) window.sorotLod2([]);
};

// Pencarian Bangunan
const inputCari = document.getElementById('cari');
const boxHasil = document.getElementById('hasilCari');
inputCari.addEventListener('input', () => {
  const q = inputCari.value.trim().toLowerCase();
  if (!q) { boxHasil.style.display = 'none'; return; }
  const cocok = dataBangunan.filter(b =>
    b.id.toLowerCase().includes(q) || b.nama.toLowerCase().includes(q) || b.jenis.toLowerCase().includes(q)
  ).slice(0, 8);
  boxHasil.innerHTML = cocok.length
    ? cocok.map((b, i) => `<div class="item-cari" data-idx="${i}"><b>${b.nama}</b> · <small>${b.jenis} (${b.tinggi} m)</small></div>`).join('')
    : '<div class="item-cari">Tidak ditemukan</div>';
  boxHasil.style.display = 'block';
  boxHasil.querySelectorAll('[data-idx]').forEach(el => {
    el.onclick = () => {
      const b = cocok[Number(el.dataset.idx)];
      pilihBangunan(b);
      boxHasil.style.display = 'none'; inputCari.blur();
    };
  });
});

// Chip Lompat Cepat
document.getElementById('btnKipp').onclick = () => map.flyTo({ center: [CONFIG.pusat.lon, CONFIG.pusat.lat], zoom: 14.5, pitch: 48, bearing: -10 });
document.getElementById('btnTertinggi').onclick = () => {
  if (!gedungTertinggi) return;
  pilihBangunan(gedungTertinggi);
};
document.getElementById('btnPemerintahan').onclick = () => {
  const pem = dataBangunan.find(b => b.jenis === 'Pemerintahan');
  if (pem) pilihBangunan(pem);
};

// Tab Beranda / Peta / Twin
document.querySelectorAll('#tabs button').forEach(btn => {
  btn.onclick = () => {
    const mode = btn.dataset.tab;
    if (mode === 'beranda') { document.getElementById('modalBeranda').style.display = 'grid'; return; }
    document.querySelectorAll('#tabs button').forEach(b => b.classList.remove('aktif'));
    btn.classList.add('aktif');
    if (mode === 'peta') {
      map.easeTo({ pitch: 0, bearing: 0 });
      map.setTerrain(null);
    } else {
      map.easeTo({ pitch: 48, bearing: -10 });
      if (map.getSource('terrain-dem')) map.setTerrain({ source: 'terrain-dem', exaggeration: 1.0 });
    }
  };
});
document.getElementById('tutupBeranda').onclick = () => document.getElementById('modalBeranda').style.display = 'none';

// Toggle Sidebar, Legenda & Panel Sensor
document.getElementById('btnSidebar').onclick = () => {
  document.body.classList.toggle('sidebar-tutup');
  document.getElementById('btnSidebar').innerText = document.body.classList.contains('sidebar-tutup') ? '›' : '‹';
};
// Judul & isi legenda = tutupan lahan (judul lama di HTML: "JENIS BANGUNAN")
{ const j = document.querySelector('#toggleLegenda span'); if (j) j.textContent = 'TUTUPAN LAHAN · KIPP'; }
AlatKIPP.perbaruiLegenda();
document.getElementById('toggleLegenda').onclick = () => {
  const leg = document.getElementById('legend');
  leg.classList.toggle('terlipat');
  document.getElementById('ikonLeg').innerText = leg.classList.contains('terlipat') ? '▸' : '▾';
};

// Update Koordinat & Zoom Bawah
map.on('move', () => {
  const c = map.getCenter();
  document.getElementById('statusBar').innerText = `${c.lat.toFixed(5)}°, ${c.lng.toFixed(5)}° · EPSG:4326 · z${map.getZoom().toFixed(1)}`;
});

// Jam WITA Real-Time (UTC+8)
setInterval(() => {
  const now = new Date();
  const wita = new Date(now.getTime() + (8 * 3600000) + (now.getTimezoneOffset() * 60000));
  document.getElementById('jamWita').innerText = wita.toTimeString().slice(0, 8) + ' WITA';
}, 1000);

// Sensor lingkungan live sekarang ada di Alat Peta > Sensor (alat_kipp.js)
