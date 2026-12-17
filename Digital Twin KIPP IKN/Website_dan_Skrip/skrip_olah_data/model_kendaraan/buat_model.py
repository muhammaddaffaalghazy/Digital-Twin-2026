# Model kendaraan low-poly (glTF Y-atas, depan = +X, satuan meter, alas di y=0) untuk simulasi rute.
# Node yang dianimasikan: kakiKiri/kakiKanan/lenganKiri/lenganKanan (ayun sumbu Z), rodaDepan/rodaBelakang (putar sumbu Z).
import numpy as np, trimesh, json, struct, sys
from trimesh.transformations import translation_matrix as T, rotation_matrix as R
OUT = sys.argv[1] if len(sys.argv) > 1 else 'out'

def warna(hexs, kasar=0.8, logam=0.0):
    h = hexs.lstrip('#'); c = [int(h[i:i+2], 16) / 255 for i in (0, 2, 4)] + [1.0]
    return trimesh.visual.material.PBRMaterial(baseColorFactor=c, roughnessFactor=kasar, metallicFactor=logam)

class Model:
    def __init__(s): s.sc = trimesh.Scene(); s.n = 0
    def pivot(s, nama, xyz, induk=None):
        s.sc.graph.update(frame_from=induk or s.sc.graph.base_frame, frame_to=nama, matrix=T(xyz))
        return nama
    def tambah(s, m, w, induk=None, M=None):
        if M is not None: m.apply_transform(M)
        m = m.copy(); m.unmerge_vertices()          # normal per-muka -> tampilan low-poly rapi
        m.visual = trimesh.visual.TextureVisuals(material=w)
        s.n += 1
        s.sc.add_geometry(m, node_name=f'g{s.n}', geom_name=f'g{s.n}', parent_node_name=induk)
    def kotak(s, ukuran, pusat, w, induk=None, rot=None):
        M = T(pusat) if rot is None else T(pusat) @ rot
        s.tambah(trimesh.creation.box(extents=ukuran), w, induk, M)
    def tabung(s, r, tinggi, pusat, w, induk=None, sumbu='z', sisi=16):
        m = trimesh.creation.cylinder(radius=r, height=tinggi, sections=sisi)
        rot = {'z': np.eye(4), 'x': R(np.pi/2, [0, 1, 0]), 'y': R(np.pi/2, [1, 0, 0])}[sumbu]
        s.tambah(m, w, induk, T(pusat) @ rot)
    def bola(s, r, pusat, w, induk=None):
        s.tambah(trimesh.creation.icosphere(subdivisions=1, radius=r), w, induk, T(pusat))
    def roda(s, nama, pusat, r, lebar, ban, velg):
        p = s.pivot(nama, pusat)
        s.tabung(r, lebar, [0, 0, 0], ban, p, 'z', 18)
        s.tabung(r * 0.55, lebar * 1.08, [0, 0, 0], velg, p, 'z', 12)
        s.kotak([r * 1.9, r * 0.16, lebar * 1.15], [0, 0, 0], velg, p)     # jari-jari supaya putaran terlihat
        s.kotak([r * 0.16, r * 1.9, lebar * 1.15], [0, 0, 0], velg, p)
    def simpan(s, nama):
        s.sc.export(f'{OUT}/{nama}.glb', include_normals=True); print(nama, len(s.sc.geometry), 'mesh')

KULIT, RAMBUT, CELANA, SEPATU = warna('#d9a77c'), warna('#2b2118'), warna('#334155'), warna('#1f2937')
BAN, VELG = warna('#1c1c1c', 0.9), warna('#cbd5e1', 0.4, 0.6)

def orang(m, baju, hip=(0, 0.9, 0), duduk=False, helm=None, condong=0.0):
    """Manusia ~1,7 m. hip = posisi pinggul; duduk -> kaki ditekuk ke depan (dipakai pengendara)."""
    hx, hy, hz = hip
    tb = m.pivot(f'badan', [hx, hy, hz])
    rc = R(condong, [0, 0, 1])
    m.kotak([0.24, 0.55, 0.40], [0, 0.28, 0], baju, tb, rc)                     # badan
    kp = np.array([np.sin(-condong) * 0.70, np.cos(condong) * 0.70, 0])
    m.bola(0.115, kp, KULIT, tb)                                                # kepala
    if helm: m.bola(0.14, kp + [0, 0.03, 0], helm, tb)
    else: m.kotak([0.2, 0.06, 0.2], kp + [-0.01, 0.1, 0], RAMBUT, tb)
    for sisi, z in (('Kiri', -0.11), ('Kanan', 0.11)):
        k = m.pivot(f'kaki{sisi}', [0, 0, z], tb)
        if duduk:
            m.kotak([0.46, 0.15, 0.15], [0.2, 0, 0], CELANA, k)                 # paha ke depan
            m.kotak([0.14, 0.46, 0.14], [0.42, -0.24, 0], CELANA, k)            # betis turun
            m.kotak([0.2, 0.07, 0.12], [0.47, -0.48, 0], SEPATU, k)
        else:
            m.kotak([0.15, 0.82, 0.15], [0, -0.41, 0], CELANA, k)
            m.kotak([0.22, 0.08, 0.13], [0.04, -0.86, 0], SEPATU, k)
        bz = 0.26 if z > 0 else -0.26
        l = m.pivot(f'lengan{sisi}', [np.sin(-condong) * 0.52, np.cos(condong) * 0.52, bz], tb)
        if duduk:                                                               # tangan menjulur ke setang
            m.kotak([0.5, 0.1, 0.1], [0.22, -0.12, 0], baju, l, R(-0.45, [0, 0, 1]))
        else:
            m.kotak([0.1, 0.6, 0.1], [0, -0.3, 0], baju, l)

# ---------- orang jalan kaki
m = Model(); orang(m, warna('#f97316')); m.simpan('kaki')

# ---------- sepeda + pengendara
m = Model(); r = 0.34
RANGKA = warna('#0ea5e9', 0.5, 0.3)
m.roda('rodaDepan', [0.55, r, 0], r, 0.05, BAN, VELG); m.roda('rodaBelakang', [-0.55, r, 0], r, 0.05, BAN, VELG)
for a, b in (((-0.55, r), (0.0, r + 0.05)), ((0.0, r + 0.05), (0.45, 0.85)), ((-0.15, 0.85), (0.45, 0.85)),
             ((-0.55, r), (-0.15, 0.85)), ((0.0, r + 0.05), (-0.15, 0.85)), ((0.55, r), (0.45, 0.95))):
    a, b = np.array(a), np.array(b); d = b - a; L = np.linalg.norm(d); ang = np.arctan2(d[1], d[0])
    m.kotak([L, 0.045, 0.045], [*(a + b) / 2, 0], RANGKA, None, R(ang, [0, 0, 1]))
m.kotak([0.06, 0.04, 0.5], [0.45, 0.97, 0], BAN)                               # setang
m.kotak([0.24, 0.05, 0.14], [-0.17, 0.9, 0], BAN)                              # sadel
orang(m, warna('#16a34a'), hip=(-0.17, 0.95, 0), duduk=True, condong=-0.45); m.simpan('sepeda')

# ---------- motor + pengendara (helm)
m = Model(); r = 0.3
BODI = warna('#1d4ed8', 0.45, 0.2)
m.roda('rodaDepan', [0.68, r, 0], r, 0.11, BAN, VELG); m.roda('rodaBelakang', [-0.62, r, 0], r, 0.12, BAN, VELG)
m.kotak([1.05, 0.32, 0.30], [0.0, 0.52, 0], BODI)                               # bodi tengah
m.kotak([0.62, 0.10, 0.28], [-0.25, 0.72, 0], BAN)                              # jok
m.kotak([0.35, 0.45, 0.32], [0.5, 0.72, 0], BODI, None, R(-0.35, [0, 0, 1]))    # tameng depan
m.kotak([0.05, 0.05, 0.62], [0.55, 1.0, 0], BAN)                                # setang
m.kotak([0.06, 0.1, 0.14], [0.72, 0.82, 0], warna('#fef3c7', 0.2))              # lampu depan
m.kotak([0.5, 0.06, 0.08], [-0.55, 0.32, 0.17], VELG)                           # knalpot
orang(m, warna('#7c3aed'), hip=(-0.25, 0.8, 0), duduk=True, helm=warna('#f8fafc', 0.3), condong=-0.2); m.simpan('motor')

# ---------- mobil (sedan/MPV kecil)
m = Model(); r = 0.33
CAT, KACA = warna('#dc2626', 0.35, 0.3), warna('#1e293b', 0.15, 0.1)
for nm, x in (('rodaDepan', 1.3), ('rodaBelakang', -1.3)):
    p = m.pivot(nm, [x, r, 0])                                                   # satu poros, dua roda
    for z in (-0.78, 0.78):
        m.tabung(r, 0.22, [0, 0, z], BAN, p, 'z', 18); m.tabung(r * 0.6, 0.24, [0, 0, z], VELG, p, 'z', 10)
        m.kotak([r * 1.1, r * 0.14, 0.25], [0, 0, z], VELG, p)
m.kotak([4.2, 0.62, 1.74], [0, 0.66, 0], CAT)                                    # bodi bawah
m.kotak([2.2, 0.56, 1.6], [-0.25, 1.25, 0], KACA)                                # kabin (kaca)
m.kotak([1.9, 0.06, 1.56], [-0.3, 1.55, 0], CAT)                                 # atap
for z in (-0.79, 0.79):                                                          # pilar & lampu
    m.kotak([0.1, 0.5, 0.06], [0.82, 1.25, z], CAT); m.kotak([0.1, 0.5, 0.06], [-1.33, 1.25, z], CAT)
    m.kotak([0.05, 0.14, 0.34], [2.1, 0.76, z * 0.78], warna('#fef9c3', 0.2))
    m.kotak([0.05, 0.12, 0.32], [-2.1, 0.78, z * 0.78], warna('#b91c1c', 0.2))
m.kotak([0.06, 0.18, 1.2], [2.1, 0.5, 0], KACA)                                  # gril
m.simpan('mobil')
