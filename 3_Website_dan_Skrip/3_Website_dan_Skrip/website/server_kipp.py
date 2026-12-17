# server_kipp.py: server lokal Digital Twin KIPP (pengganti "python -m http.server")
# - memaksa browser selalu mengecek file terbaru (tile/JS lama tidak tertahan di cache)
# - /api/firms : titik panas NASA FIRMS (VIIRS NOAA-20, NOAA-21, Suomi NPP; file publik Asia Tenggara)
#   difilter ke radius tertentu dari KIPP. Lewat server karena browser tidak bisa membaca file FIRMS langsung (CORS).
import sys, json, math, time, csv, io, http.server, urllib.request, urllib.parse

FIRMS = {1: '24h', 2: '48h', 7: '7d'}
SAT = [('noaa-20-viirs-c2', 'J1_VIIRS_C2', 'NOAA-20'), ('noaa-21-viirs-c2', 'J2_VIIRS_C2', 'NOAA-21'), ('suomi-npp-viirs-c2', 'SUOMI_VIIRS_C2', 'Suomi NPP')]
_cache = {}

def jarak_km(a, b, c, d):
    p = math.pi / 180
    h = math.sin((c - a) * p / 2) ** 2 + math.cos(a * p) * math.cos(c * p) * math.sin((d - b) * p / 2) ** 2
    return 2 * 6371.0088 * math.asin(math.sqrt(h))

def ambil_firms(hari, lat, lon, radius):
    per = FIRMS.get(hari, '24h')
    titik, gagal = [], []
    for folder, awal, nama in SAT:
        url = f'https://firms.modaps.eosdis.nasa.gov/data/active_fire/{folder}/csv/{awal}_SouthEast_Asia_{per}.csv'
        teks = _cache.get(url)
        if not teks or time.time() - teks[0] > 900:
            try:
                req = urllib.request.Request(url, headers={'User-Agent': 'digital-twin-kipp'})
                teks = (time.time(), urllib.request.urlopen(req, timeout=40).read().decode('utf-8', 'ignore'))
                _cache[url] = teks
            except Exception as e:
                gagal.append(f'{nama}: {e}'); continue
        for r in csv.DictReader(io.StringIO(teks[1])):
            try:
                la, lo = float(r['latitude']), float(r['longitude'])
            except (KeyError, ValueError):
                continue
            if (r.get('confidence') or '').lower() in ('l', 'low'):
                continue          # keyakinan rendah dibuang
            km = jarak_km(lat, lon, la, lo)
            if km <= radius:
                titik.append({'lat': la, 'lon': lo, 'km': round(km, 1), 'tanggal': r.get('acq_date'), 'jam': r.get('acq_time'),
                              'satelit': nama, 'frp': r.get('frp'), 'keyakinan': r.get('confidence')})
    return {'sumber': 'NASA FIRMS VIIRS NRT (file publik Asia Tenggara)', 'periode': per, 'radius_km': radius, 'titik': titik, 'gagal': gagal}

class H(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache, must-revalidate')
        super().end_headers()

    def do_GET(self):
        u = urllib.parse.urlparse(self.path)
        if u.path == '/api/firms':
            q = urllib.parse.parse_qs(u.query)
            f = lambda k, d: float(q.get(k, [d])[0])
            try:
                hasil = ambil_firms(int(f('hari', 1)), f('lat', -0.97261), f('lon', 116.7092), min(f('radius', 150), 1000))
                kode = 200 if hasil['titik'] or len(hasil['gagal']) < len(SAT) else 502
            except Exception as e:
                hasil, kode = {'error': str(e)}, 500
            body = json.dumps(hasil).encode('utf-8')
            self.send_response(kode)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        return super().do_GET()

port = int(sys.argv[1]) if len(sys.argv) > 1 else 8002
print(f'Server jalan di http://localhost:{port}/index_digital_twin.html  (Ctrl+C untuk berhenti)')
http.server.ThreadingHTTPServer(('', port), H).serve_forever()
