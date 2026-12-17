// kendaraan_m.js (MapLibre, modul ES): model 3D kendaraan untuk simulasi Analisis Rute, digambar three.js (custom layer).
// Model glb low-poly: depan = +X glTF, Y = atas, satuan meter. Dipanggil dari alat_peta.js lewat window.KendaraanSimM.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const MODA = ['kaki', 'sepeda', 'motor', 'mobil'];
const model = {};            // moda -> THREE.Group
let lapisan = null, kini = null;

function pasangLapisan() {
  if (lapisan || typeof map === 'undefined') return;
  const asal = maplibregl.MercatorCoordinate.fromLngLat([CONFIG.pusat.lon, CONFIG.pusat.lat], 0);
  lapisan = {
    id: 'ak-kendaraan', type: 'custom', renderingMode: '3d',
    onAdd(m, gl) {
      this.kamera = new THREE.Camera(); this.adegan = new THREE.Scene();
      this.adegan.add(new THREE.HemisphereLight(0xffffff, 0xbfb6aa, 2.6));
      const mt = new THREE.DirectionalLight(0xffffff, 1.6); mt.position.set(0.4, -0.6, 1); this.adegan.add(mt);
      this.renderer = new THREE.WebGLRenderer({ canvas: m.getCanvas(), context: gl, antialias: true });
      this.renderer.autoClear = false;
      const loader = new GLTFLoader();
      for (const k of MODA) loader.load('model_kendaraan/' + k + '.glb?v=1', gltf => {
        const g = new THREE.Group(); g.matrixAutoUpdate = false; g.visible = false; g.add(gltf.scene);
        g.userData.sendi = {}; gltf.scene.traverse(o => { if (o.name) g.userData.sendi[o.name] = o; if (o.isMesh) o.material.side = THREE.DoubleSide; });   // matriks MapLibre membalik arah muka (determinan negatif)
        this.adegan.add(g); model[k] = g; m.triggerRepaint();
      }, undefined, e => console.warn('Model simulasi gagal dimuat', k, e));
    },
    render(gl, matriks) {
      if (kini) {
        const g = model[kini.moda];
        for (const [k, x] of Object.entries(model)) x.visible = k === kini.moda;
        if (g) {
          const ll = kini.ll, q = map.getTerrain() ? map.queryTerrainElevation(ll) : 0;
          const mc = maplibregl.MercatorCoordinate.fromLngLat(ll, q || 0), s = mc.meterInMercatorCoordinateUnits() * (kini.skala || 1);
          const th = Math.PI / 2 - kini.arah * Math.PI / 180;     // putar sumbu Y glTF: +X menghadap ke arah (bearing)
          g.matrix.makeTranslation(mc.x - asal.x, mc.y - asal.y, mc.z - asal.z)
            .multiply(new THREE.Matrix4().makeScale(s, -s, s)).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2))
            .multiply(new THREE.Matrix4().makeRotationY(th));
          g.matrixWorldNeedsUpdate = true;
          for (const [nama, a] of Object.entries(kini.sendi || {})) { const o = g.userData.sendi[nama]; if (o) o.rotation.z = a; }
        }
      } else for (const x of Object.values(model)) x.visible = false;
      this.kamera.projectionMatrix = new THREE.Matrix4().fromArray(matriks).multiply(new THREE.Matrix4().makeTranslation(asal.x, asal.y, asal.z));
      this.renderer.resetState(); this.renderer.render(this.adegan, this.kamera);
    }
  };
  map.addLayer(lapisan);
}

window.KendaraanSimM = {
  atur(o) { pasangLapisan(); kini = o; if (!map.getLayer('ak-kendaraan')) { lapisan = null; pasangLapisan(); } map.triggerRepaint(); },
  hapus() { kini = null; if (typeof map !== 'undefined') map.triggerRepaint(); }
};
