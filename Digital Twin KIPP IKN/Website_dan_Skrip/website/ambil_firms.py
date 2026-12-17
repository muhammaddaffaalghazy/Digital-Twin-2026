# ambil_firms.py: unduh titik panas NASA FIRMS untuk versi web statis (GitHub Pages).
# Dijalankan otomatis oleh GitHub Actions (.github/workflows/firms_kipp.yml) tiap 3 jam.
# Logika sama dengan /api/firms di server_kipp.py, hasilnya disimpan ke firms_kipp.json
# di folder yang sama, lalu dibaca alat_kipp.js kalau /api/firms tidak tersedia.
import csv, io, json, math, os, sys, urllib.request
from datetime import datetime, timezone

PUSAT = (-0.97261, 116.7092)          # lat, lon pusat KIPP (sama dengan CONFIG.pusat)
RADIUS_KM = 150
PERIODE = {1: '24h', 2: '48h', 7: '7d'}
SAT = [('noaa-20-viirs-c2', 'J1_VIIRS_C2', 'NOAA-20'), ('noaa-21-viirs-c2', 'J2_VIIRS_C2', 'NOAA-21'),
       ('suomi-npp-viirs-c2', 'SUOMI_VIIRS_C2', 'Suomi NPP')]
KELUARAN = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'firms_kipp.json')


def jarak_km(a, b, c, d):
    p = math.pi / 180
    h = math.sin((c - a) * p / 2) ** 2 + math.cos(a * p) * math.cos(c * p) * math.sin((d - b) * p / 2) ** 2
    return 2 * 6371.0088 * math.asin(math.sqrt(h))


def unduh(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'digital-twin-kipp'})
    return urllib.request.urlopen(req, timeout=60).read().decode('utf-8', 'ignore')


def saring(teks, nama):
    lat, lon = PUSAT
    hasil = []
    for r in csv.DictReader(io.StringIO(teks)):
        try:
            la, lo = float(r['latitude']), float(r['longitude'])
        except (KeyError, ValueError):
            continue
        if (r.get('confidence') or '').lower() in ('l', 'low'):
            continue                      # keyakinan rendah dibuang
        km = jarak_km(lat, lon, la, lo)
        if km <= RADIUS_KM:
            hasil.append({'lat': la, 'lon': lo, 'km': round(km, 1), 'tanggal': r.get('acq_date'), 'jam': r.get('acq_time'),
                          'satelit': nama, 'frp': r.get('frp'), 'keyakinan': r.get('confidence')})
    return hasil


def ambil(hari, ambil_teks=unduh):
    per = PERIODE[hari]
    titik, gagal = [], []
    for folder, awal, nama in SAT:
        url = f'https://firms.modaps.eosdis.nasa.gov/data/active_fire/{folder}/csv/{awal}_SouthEast_Asia_{per}.csv'
        try:
            titik += saring(ambil_teks(url), nama)
        except Exception as e:
            gagal.append(f'{nama}: {e}')
    return {'sumber': 'NASA FIRMS VIIRS NRT (file publik Asia Tenggara)', 'periode': per, 'radius_km': RADIUS_KM,
            'titik': titik, 'gagal': gagal}


def main(ambil_teks=unduh):
    periode = {str(h): ambil(h, ambil_teks) for h in PERIODE}
    if all(len(p['gagal']) == len(SAT) for p in periode.values()):
        print('Semua unduhan FIRMS gagal; file lama dipertahankan.')
        for p in periode.values():
            print(' ', p['gagal'])
        return 1
    lama = None
    if os.path.exists(KELUARAN):
        with open(KELUARAN, encoding='utf-8') as f:
            lama = json.load(f)
    if lama and lama.get('periode') == periode:
        print('Data FIRMS tidak berubah; file tidak ditulis ulang.')
        return 0
    data = {'diperbarui': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
            'pusat': {'lat': PUSAT[0], 'lon': PUSAT[1]}, 'periode': periode}
    with open(KELUARAN, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, separators=(',', ':'))
    print('Ditulis:', KELUARAN, {k: len(v['titik']) for k, v in periode.items()})
    return 0


if __name__ == '__main__':
    sys.exit(main())
