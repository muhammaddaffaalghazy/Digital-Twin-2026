"""gabung_fasilitas.py: bangunan tanpa fungsi jelas (Gedung fungsi belum diketahui / Bangunan Penunjang / Parkir)
yang menempel pada fasilitas bernama di dekatnya digabung ke fasilitas itu (nama, jenis, kompleks sama).
Aturan: jarak tapak ke fasilitas induk <= 90 m, atau <= 40 m dari bangunan lain yang sudah digabung ke induk tsb (berantai).
Pakai: python gabung_fasilitas.py bangunan_lod1_4326.geojson keluaran.geojson"""
import json, sys, warnings
warnings.filterwarnings('ignore')
from shapely.geometry import shape, Point
from shapely.ops import transform
from pyproj import Transformer
SAMAR = {'Gedung (fungsi belum diketahui)', 'Bangunan Penunjang', 'Parkir', 'Lainnya'}
D_INDUK, D_RANTAI = 90.0, 40.0
# nama kawasan (sama dengan AK.WILAYAH) untuk memberi nama induk yang belum bernama OSM
WILAYAH = [('RS Kemenkes Nusantara', 116.70390, -0.97037), ('RS Hermina', 116.71308, -0.97106), ('Istana Wakil Presiden', 116.70472, -0.97698),
           ('Sekretariat Wakil Presiden', 116.70385, -0.97631), ('Pakuwon Nusantara', 116.70940, -0.97166), ('TPST IKN', 116.70728, -0.98617), ('IPAL IKN', 116.70797, -0.98475)]
MANUAL = {'B179': 'RS Kemenkes Nusantara'}
src, out = sys.argv[1], sys.argv[2]
g = json.load(open(src)); F = g['features']
tf = Transformer.from_crs(4326, 32750, always_xy=True).transform
G = {f['properties']['id']: transform(tf, shape(f['geometry'])) for f in F}
P = {f['properties']['id']: f['properties'] for f in F}
wil = [(n, Point(tf(lo, la))) for n, lo, la in WILAYAH]
def nama_induk(i):
    p = P[i]
    if p.get('nama_sumber') == 'OSM name': return p['nama']
    if i in MANUAL: return MANUAL[i]
    dekat = min(wil, key=lambda w: G[i].distance(w[1]))
    if G[i].distance(dekat[1]) <= 80: return dekat[0]
    return None
induk = [i for i in G if P[i]['jenis'] not in SAMAR and nama_induk(i) and P[i]['jenis'] != 'Hunian']
induk += [i for i in G if P[i]['jenis'] == 'Hunian' and P[i].get('nama_sumber') == 'OSM name']
calon = [i for i in G if P[i]['jenis'] in SAMAR]
milik = {}
for c in calon:   # tahap 1: dekat langsung ke induk
    d, a = min((G[c].distance(G[a]), a) for a in induk)
    if d <= D_INDUK: milik[c] = (a, d)
ubah = True
while ubah:       # tahap 2: berantai lewat bangunan yang sudah digabung
    ubah = False
    for c in calon:
        if c in milik: continue
        ds = [(G[c].distance(G[m]), milik[m][0], m) for m in milik]
        if ds and min(ds)[0] <= D_RANTAI: d, a, m = min(ds); milik[c] = (a, d); ubah = True
grup = {}
for c, (a, d) in milik.items(): grup.setdefault(a, []).append((c, d))
for a, anggota in grup.items():
    nm = nama_induk(a); pa = P[a]
    # bangunan hunian bernomor (ASN 2 Tower 3) -> pakai nama kompleksnya (Rusun ASN 2)
    if pa['jenis'] == 'Hunian' and pa.get('kompleks'): nm = pa['kompleks']
    kid = pa.get('kompleks_id') or ('F' + a[1:])
    kn = pa.get('kompleks') if pa['jenis'] == 'Hunian' and pa.get('kompleks') else nm
    if pa['jenis'] != 'Hunian' and pa.get('kompleks_id'):   # kompleks otomatis non-hunian (mis. Kompleks Kesehatan 1) -> ganti nama fasilitas
        for q in P.values():
            if q.get('kompleks_id') == kid:
                q['kompleks'] = kn
                if q.get('nama_sumber') != 'OSM name': q['nama'], q['nama_sumber'] = nm, 'nama kawasan (peta pembanding/OSM), perlu verifikasi'
                q['fasilitas'] = a
    pa['kompleks_id'], pa['kompleks'] = kid, kn
    if pa.get('nama_sumber') != 'OSM name' and nm: pa['nama'], pa['nama_sumber'] = nm, 'nama kawasan (peta pembanding/OSM), perlu verifikasi'
    pa['fasilitas'] = a
    for c, d in anggota:
        p = P[c]
        p['fungsi_awal'] = p['jenis']
        p['nama'] = nm   # fungsi asli disimpan di fungsi_awal
        p['nama_sumber'] = f"digabung ke {a} ({nm}), jarak {d:.0f} m"
        p['jenis'] = pa['jenis']; p['jenis_sumber'] = f"ikut fasilitas induk {a}"
        p['kompleks_id'], p['kompleks'] = kid, kn
        p['fasilitas'] = a   # satu fasilitas: dipilih & disorot bersama induknya
        print(f"{c} [{p['fungsi_awal']}] -> {a} {nm} ({pa['jenis']}) {d:.0f} m")
# sisa "Gedung (fungsi belum diketahui)" -> "Bangunan Penunjang" (permintaan: tidak ada lagi kelas fungsi tidak diketahui)
n_ganti = 0
for p in P.values():
    if p['jenis'] == 'Gedung (fungsi belum diketahui)':
        p['fungsi_awal'] = p['jenis']; p['jenis'] = 'Bangunan Penunjang'; n_ganti += 1
        if p.get('nama', '').startswith('Gedung B'): p['nama'] = 'Bangunan Penunjang ' + p['nama'][7:]
print('diganti jadi Bangunan Penunjang:', n_ganti)
json.dump(g, open(out, 'w'), ensure_ascii=False, separators=(',', ':'))
print('digabung', len(milik), 'dari', len(calon), 'bangunan samar; induk', len(grup))
