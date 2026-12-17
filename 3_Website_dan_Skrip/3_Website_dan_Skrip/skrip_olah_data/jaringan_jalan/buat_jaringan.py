# buat_jaringan.py: jalan OSM (Overpass JSON, "out geom" + nodes) -> graf jaringan jalan ringkas untuk analisis rute di web
# Pakai: python buat_jaringan.py osm_jalan_kipp.json jaringan_jalan.json
import json, sys, math, collections
d = json.load(open(sys.argv[1], encoding='utf-8'))
SUMBER_TS = d.get('osm3s', {}).get('timestamp_osm_base', '')
KENDARAAN = ['trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street', 'service']
KAKI_SAJA = ['footway', 'pedestrian', 'steps', 'path', 'cycleway', 'track']
KELAS = KENDARAAN + KAKI_SAJA
def jarak(a, b):
    R = 6371008.8; p1, p2 = math.radians(a[1]), math.radians(b[1])
    h = math.sin((p2 - p1) / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(math.radians(b[0] - a[0]) / 2) ** 2
    return 2 * R * math.asin(math.sqrt(h))
nid, nodes, edges, nama, namaIdx = {}, [], [], [''], {'': 0}
# ---- jalan searah tanpa pasangan: jalan utama bertanda oneway (bukan bundaran) yang TIDAK punya jalur arah sebaliknya
# bernama sama dalam 60 m. Di IKN banyak jalur kedua belum dipetakan / masih dibangun, sehingga tanda oneway membuat
# rute memutar jauh. Ruas seperti ini dianggap dua arah (asumsi) dan diberi flag 128.
def _arah_sampel(e):
    g = e['geometry']; out = []
    for k in range(1, len(g)):
        x1, y1, x2, y2 = g[k-1]['lon'], g[k-1]['lat'], g[k]['lon'], g[k]['lat']
        out.append(((x1 + x2) / 2, (y1 + y2) / 2, x2 - x1, y2 - y1))
    return out
_utama = ('trunk', 'primary', 'secondary', 'tertiary')
_searah = [e for e in d['elements'] if 'geometry' in e and e.get('tags', {}).get('highway') in _utama and e['tags'].get('oneway') in ('yes', '1', 'true', '-1')
           and e['tags'].get('junction') not in ('roundabout', 'circular') and e['tags'].get('name')]
_perNama = collections.defaultdict(list)
for e in _searah:
    s_ = -1 if e['tags'].get('oneway') == '-1' else 1
    _perNama[e['tags']['name']] += [(e['id'], x, y, dx * s_, dy * s_) for x, y, dx, dy in _arah_sampel(e)]
TANPA_PASANGAN = set()
for e in _searah:
    s_ = -1 if e['tags'].get('oneway') == '-1' else 1; sampel = _arah_sampel(e); ada = 0
    for x, y, dx, dy in sampel:
        dx, dy = dx * s_, dy * s_
        for i2, x2, y2, dx2, dy2 in _perNama[e['tags']['name']]:
            if i2 == e['id'] or math.hypot((x2 - x) * 111320, (y2 - y) * 110574) > 60: continue
            if (dx * dx2 + dy * dy2) / ((math.hypot(dx, dy) * math.hypot(dx2, dy2)) or 1) < -0.7: ada += 1; break
    if ada < 0.3 * len(sampel): TANPA_PASANGAN.add(e['id'])
print('jalan searah tanpa pasangan (dianggap dua arah):', len(TANPA_PASANGAN))
lewat = collections.Counter()
for e in d['elements']:
    t = e.get('tags', {}); h = t.get('highway'); kons = False
    if h == 'construction':   # jalan dalam konstruksi; tanpa tag construction=* dianggap jalan biasa (unclassified)
        h = t.get('construction') or 'unclassified'; kons = True
        if h in ('yes', 'road', 'minor'): h = 'unclassified'
        # jalur kedua jalan utama yang masih dibangun kadang ditandai construction=track + oneway (mis. Jl. Sumbu Kebangsaan Barat
        # arah tenggara): track tidak lazim searah, jadi dianggap lajur kendaraan
        if h == 'track' and t.get('oneway') in ('yes', '-1') and t.get('name'): h = 'unclassified'
    if h not in KELAS or 'geometry' not in e or t.get('area') == 'yes': lewat[t.get('highway')] += 1; continue
    if t.get('access') in ('no', 'private'): lewat['access'] += 1; continue
    mobil = h in KENDARAAN and t.get('motor_vehicle') != 'no' and t.get('motorcar') != 'no'
    kaki = t.get('foot') != 'no'   # trunk di Indonesia = jalan nasional biasa (bukan tol), boleh dilalui pejalan kaki & sepeda
    sepeda = h != 'steps' and t.get('bicycle') != 'no' and (h != 'footway' or t.get('bicycle') in ('yes', 'designated'))
    ow = t.get('oneway'); duaAsumsi = e['id'] in TANPA_PASANGAN
    if duaAsumsi: ow = 'no'
    satu = ow in ('yes', '1', 'true') or (t.get('junction') == 'roundabout' and ow != 'no'); balik = ow == '-1'
    owSepeda = (satu or balik) and t.get('oneway:bicycle') != 'no'
    nm = t.get('name', '')
    if nm not in namaIdx: namaIdx[nm] = len(nama); nama.append(nm)
    flag = (1 if mobil else 0) | (2 if kaki else 0) | (4 if sepeda else 0) | (8 if (satu or balik) else 0) | (16 if owSepeda else 0) | (32 if kons else 0) | (128 if duaAsumsi else 0)
    ids, geo = e['nodes'], e['geometry']
    if balik: ids, geo = ids[::-1], geo[::-1]
    for k in range(len(ids)):
        if ids[k] not in nid: nid[ids[k]] = len(nodes); nodes.append([round(geo[k]['lon'], 7), round(geo[k]['lat'], 7)])
    for k in range(1, len(ids)):
        a, b = nid[ids[k - 1]], nid[ids[k]]
        if a == b: continue
        edges.append([a, b, round(jarak(nodes[a], nodes[b]), 1), KELAS.index(h), flag, namaIdx[nm]])
print('dilewati:', dict(lewat))

# ---- tambal celah topologi OSM: ujung buntu yang hampir menempel ke ruas lain tapi tidak berbagi node
# (banyak di IKN karena pemetaan belum rapi). Sambungan hanya ditambahkan bila lewat graf jaraknya jauh (> 4x lurus + 150 m).
# Dua tahap: (1) kendaraan: ujung buntu jaringan kendaraan -> ruas kendaraan terdekat <= 30 m;
# (2) jalan kaki/sepeda: ujung buntu jaringan pejalan kaki -> ruas apa pun <= 30 m. Sambungan diberi flag 64.
import heapq, os
CELAH = 30.0
kx, ky = 111320 * math.cos(math.radians(nodes[0][1])), 110574
xy = lambda i: (nodes[i][0] * kx, nodes[i][1] * ky)
def tambal(bit, flag_baru, kelas_dari_ujung):
    global edges
    deg = collections.Counter(); adj = collections.defaultdict(list); ruasUjung = {}
    for e in edges:
        if e[4] & bit:
            a, b, l = e[0], e[1], e[2]; deg[a] += 1; deg[b] += 1; adj[a].append((b, l)); adj[b].append((a, l)); ruasUjung[a] = ruasUjung[b] = e
    grid = collections.defaultdict(list)
    for i, e in enumerate(edges):
        if not e[4] & bit: continue
        (x1, y1), (x2, y2) = xy(e[0]), xy(e[1])
        for gx in range(int(min(x1, x2) // 50), int(max(x1, x2) // 50) + 1):
            for gy in range(int(min(y1, y2) // 50), int(max(y1, y2) // 50) + 1): grid[(gx, gy)].append(i)
    def jarak_graf(s, t_set, batas):
        dist = {s: 0}; q = [(0, s)]
        while q:
            dd, u = heapq.heappop(q)
            if u in t_set: return dd
            if dd > batas: return None
            if dd > dist.get(u, 1e18): continue
            for v, l in adj[u]:
                if dd + l < dist.get(v, 1e18): dist[v] = dd + l; heapq.heappush(q, (dd + l, v))
        return None
    sambung = []
    for n in [i for i, c in deg.items() if c == 1]:
        px, py = xy(n); best = None
        for gx in (int(px // 50) - 1, int(px // 50), int(px // 50) + 1):
            for gy in (int(py // 50) - 1, int(py // 50), int(py // 50) + 1):
                for i in grid.get((gx, gy), []):
                    a, b = edges[i][0], edges[i][1]
                    if n in (a, b): continue
                    (x1, y1), (x2, y2) = xy(a), xy(b); dx, dy = x2 - x1, y2 - y1; L2 = dx * dx + dy * dy or 1e-9
                    t = max(0, min(1, ((px - x1) * dx + (py - y1) * dy) / L2))
                    dc = math.hypot(px - (x1 + t * dx), py - (y1 + t * dy))
                    if dc <= CELAH and (best is None or dc < best[0]): best = (dc, i, t)
        if not best: continue
        dc, i, t = best; a, b = edges[i][0], edges[i][1]
        dg = jarak_graf(n, {a, b}, 4 * dc + 150 + edges[i][2])
        if dg is not None and dg <= 4 * dc + 150: continue
        sambung.append((n, i, t, dc, ruasUjung[n]))
    belah = collections.defaultdict(list)
    for n, i, t, dc, rN in sambung: belah[i].append((t, n, dc, rN))
    baru = []
    for i, daftar in belah.items():
        a, b, l, k, f, nm = edges[i]; titik = [a]; tt = [0.0]
        for t, n, dc, rN in sorted(daftar):
            if t <= 0.001: m = a
            elif t >= 0.999: m = b
            else:
                m = len(nodes); nodes.append([round(nodes[a][0] + (nodes[b][0] - nodes[a][0]) * t, 7), round(nodes[a][1] + (nodes[b][1] - nodes[a][1]) * t, 7)])
                titik.append(m); tt.append(t)
            if dc > 0.5: baru.append([n, m, round(dc, 1), rN[3] if kelas_dari_ujung else KELAS.index('path'), flag_baru, 0])
        titik.append(b); tt.append(1.0)
        if len(titik) > 2:
            edges[i] = None
            for j in range(1, len(titik)): baru.append([titik[j - 1], titik[j], round(l * (tt[j] - tt[j - 1]), 1), k, f, nm])
    edges = [e for e in edges if e is not None] + baru
    return len(sambung)
# ---- koreksi manual (asumsi, celah terlalu jauh untuk tambal otomatis). Format: (lon, lat ujung buntu, nama ruas tujuan, alasan)
KOREKSI = [
    (116.7180553, -0.9771618, 'Jalan Sumbu Kebangsaan Timur',
     'Jalan Akses Dermaga Logistik IKN (akses Masjid Negara) berhenti ~120 m dari Jl. Sumbu Kebangsaan Timur di OSM; diasumsikan tersambung ke jalur terdekat (arah barat) saja, tanpa bukaan median: dari arah barat harus putar balik'),
]
SIMPUL_KOREKSI = set()
for lon, lat, tujuan, alasan in KOREKSI:
    n = min(range(len(nodes)), key=lambda i: (nodes[i][0] - lon) ** 2 + (nodes[i][1] - lat) ** 2)
    px, py = xy(n); best = None
    for i, e in enumerate(edges):
        if not (e[4] & 1) or nama[e[5]] != tujuan: continue
        (x1, y1), (x2, y2) = xy(e[0]), xy(e[1]); dx, dy = x2 - x1, y2 - y1; L2 = dx * dx + dy * dy or 1e-9
        t = max(0, min(1, ((px - x1) * dx + (py - y1) * dy) / L2)); dc = math.hypot(px - (x1 + t * dx), py - (y1 + t * dy))
        if best is None or dc < best[0]: best = (dc, i, t)
    dc, i, t = best; a, b, l, k, f, nm = edges[i]; rN = next(e for e in edges if n in (e[0], e[1]) and e[4] & 1)
    m = len(nodes); nodes.append([round(nodes[a][0] + (nodes[b][0] - nodes[a][0]) * t, 7), round(nodes[a][1] + (nodes[b][1] - nodes[a][1]) * t, 7)])
    edges[i] = [a, m, round(l * t, 1), k, f, nm]; edges.append([m, b, round(l * (1 - t), 1), k, f, nm])
    edges.append([n, m, round(dc, 1), rN[3], 1 | 2 | 4 | 64, rN[5]]); SIMPUL_KOREKSI.add(m)
    print(f'koreksi manual: {round(dc)} m ke {tujuan} ({alasan})')
    # jalur seberang (arah sebaliknya) dari jalan tujuan berjalur ganda, bila ada dalam +60 m
    if f & 8 and os.environ.get('SEBERANG', '0') == '1':
        (ax_, ay_), (bx_, by_) = xy(a), xy(b); d0 = (bx_ - ax_, by_ - ay_); best2 = None
        for i2, e2 in enumerate(edges):
            if not (e2[4] & 9 == 9) or nama[e2[5]] != tujuan: continue
            (x1, y1), (x2, y2) = xy(e2[0]), xy(e2[1]); dx, dy = x2 - x1, y2 - y1
            if (d0[0] * dx + d0[1] * dy) / ((math.hypot(*d0) * math.hypot(dx, dy)) or 1) > -0.7: continue
            L2 = dx * dx + dy * dy or 1e-9; t2 = max(0, min(1, ((px - x1) * dx + (py - y1) * dy) / L2)); dc2 = math.hypot(px - (x1 + t2 * dx), py - (y1 + t2 * dy))
            if dc2 <= dc + 60 and (best2 is None or dc2 < best2[0]): best2 = (dc2, i2, t2)
        if best2:
            dc2, i2, t2 = best2; a2, b2, l2, k2, f2, nm2 = edges[i2]
            m2 = len(nodes); nodes.append([round(nodes[a2][0] + (nodes[b2][0] - nodes[a2][0]) * t2, 7), round(nodes[a2][1] + (nodes[b2][1] - nodes[a2][1]) * t2, 7)])
            edges[i2] = [a2, m2, round(l2 * t2, 1), k2, f2, nm2]; edges.append([m2, b2, round(l2 * (1 - t2), 1), k2, f2, nm2])
            edges.append([n, m2, round(dc2, 1), rN[3], 1 | 2 | 4 | 64, rN[5]])
            print(f'  + jalur seberang {round(dc2)} m')
# ---- bukaan median: jalan dua arah yang bertemu SATU jalur dari jalan berjalur ganda (searah, bernama sama) tanpa
# sambungan ke jalur arah sebaliknya. Di OSM IKN banyak simpang seperti ini belum lengkap, sehingga mobil harus memutar
# jauh. Ditambahkan sambungan ke jalur seberang bila jaraknya <= 40 m (asumsi ada bukaan median). Flag 64.
def bukaan_median():
    global edges
    keluar = collections.defaultdict(list)
    for i, e in enumerate(edges):
        if e[4] & 1: keluar[e[0]].append(i); keluar[e[1]].append(i)
    def arah(e): (x1, y1), (x2, y2) = xy(e[0]), xy(e[1]); L = math.hypot(x2 - x1, y2 - y1) or 1; return ((x2 - x1) / L, (y2 - y1) / L)
    tambahan = []
    for n, daftar in keluar.items():
        if n in SIMPUL_KOREKSI: continue   # akses masjid: tanpa bukaan median (lajur kiri -> putar balik)
        dua = [i for i in daftar if not edges[i][4] & 8]; satu = [i for i in daftar if edges[i][4] & 8]
        if not dua or not satu: continue
        nmJ = {edges[i][5] for i in satu if edges[i][5]}
        if len(nmJ) != 1: continue
        nmJ = nmJ.pop(); d0 = arah(edges[satu[0]]); px, py = xy(n); best = None
        for i, e in enumerate(edges):
            if not (e[4] & 1 and e[4] & 8) or e[5] != nmJ or n in (e[0], e[1]): continue
            d1 = arah(e)
            if d0[0] * d1[0] + d0[1] * d1[1] > -0.7: continue      # harus jalur arah sebaliknya
            (x1, y1), (x2, y2) = xy(e[0]), xy(e[1]); dx, dy = x2 - x1, y2 - y1; L2 = dx * dx + dy * dy or 1e-9
            t = max(0, min(1, ((px - x1) * dx + (py - y1) * dy) / L2)); dc = math.hypot(px - (x1 + t * dx), py - (y1 + t * dy))
            if dc <= 40 and (best is None or dc < best[0]): best = (dc, i, t)
        if best: tambahan.append((n, best, edges[dua[0]]))
    sudah = set()
    for n, (dc, i, t), rD in tambahan:
        if i in sudah or edges[i] is None: continue
        sudah.add(i); a, b, l, k, f, nm = edges[i]
        m = len(nodes); nodes.append([round(nodes[a][0] + (nodes[b][0] - nodes[a][0]) * t, 7), round(nodes[a][1] + (nodes[b][1] - nodes[a][1]) * t, 7)])
        edges[i] = [a, m, round(l * t, 1), k, f, nm]; edges.append([m, b, round(l * (1 - t), 1), k, f, nm])
        edges.append([n, m, round(max(dc, 1), 1), rD[3], 1 | 2 | 4 | 64, 0])
    return len(sudah)
import os
print('bukaan median (asumsi):', bukaan_median() if os.environ.get('MEDIAN', '1') == '1' else 0)
nK = tambal(1, 1 | 2 | 4 | 64, True)
nJ = tambal(2, 2 | 4 | 64, False)
print('sambungan celah OSM: kendaraan', nK, ', jalan kaki/sepeda', nJ)
print('simpul', len(nodes), 'ruas', len(edges), 'panjang total km', round(sum(x[2] for x in edges) / 1000, 1))
# komponen terhubung per moda (tanpa arah) -> info saja
for bit, m in ((1, 'kendaraan'), (2, 'kaki'), (4, 'sepeda')):
    adj = collections.defaultdict(list)
    for a, b, *_r in edges:
        if _r[2] & bit: adj[a].append(b); adj[b].append(a)
    seen, kom = set(), []
    for s in adj:
        if s in seen: continue
        st, n = [s], 0; seen.add(s)
        while st:
            u = st.pop(); n += 1
            for v in adj[u]:
                if v not in seen: seen.add(v); st.append(v)
        kom.append(n)
    kom.sort(reverse=True); print(m, 'komponen', len(kom), 'terbesar', kom[:4], 'dari', len(adj))
out = {'sumber': 'OpenStreetMap contributors (ODbL), ' + SUMBER_TS,
       'kelas': KELAS, 'nama': nama, 'simpul': nodes, 'ruas': edges,
       'ket_flag': '1 kendaraan, 2 jalan kaki, 4 sepeda, 8 satu arah kendaraan (a->b), 16 satu arah sepeda, 32 dalam konstruksi, 64 sambungan celah OSM (buatan), 128 searah di OSM tapi tanpa jalur pasangan -> dianggap dua arah'}
json.dump(out, open(sys.argv[2], 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
