// waktu_cuaca.js: WAKTU & CUACA bersama untuk Peta (MapLibre) dan Twin (Cesium), supaya tampilan & perilaku identik.
// Isi: slider jam (WITA) + tanggal, posisi matahari (algoritma SunCalc), efek cuaca layar (hujan, badai, kabut, mendung)
//      dari data per jam Open-Meteo atau pilihan manual. Pencahayaan & bayangan 3D dikerjakan oleh adapter tiap mesin peta.
// Adapter A: { wadah(): elemen peta yang ditutup efek, matahari(info): atur cahaya & bayangan }
//   info = { aktif, bayangan, az (derajat dari utara searah jarum jam), alt (derajat di atas horizon), date }
(function () {
  'use strict';
  const WC = window.WaktuCuaca = {};
  const WITA = 8 * 60;                                    // UTC+8 dalam menit
  const KUNCI = 'kipp-waktu-cuaca';                       // keadaan dibawa saat pindah tab (iframe dimuat ulang)

  // ======================= POSISI MATAHARI (SunCalc, V. Agafonkin, lisensi BSD-2) =======================
  const rad = Math.PI / 180, e = rad * 23.4397;
  function posisiMatahari(date, lat, lon) {
    const d = date.valueOf() / 864e5 - 0.5 + 2440588 - 2451545;
    const M = rad * (357.5291 + 0.98560028 * d);
    const L = M + rad * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M)) + rad * 102.9372 + Math.PI;
    const dec = Math.asin(Math.sin(e) * Math.sin(L)), ra = Math.atan2(Math.sin(L) * Math.cos(e), Math.cos(L));
    const H = rad * (280.16 + 360.9856235 * d) - rad * -lon - ra, phi = rad * lat;
    const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi));   // dari selatan ke barat
    const alt = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H));
    return { az: (az / rad + 180) % 360, alt: alt / rad };
  }
  WC.posisiMatahari = posisiMatahari;

  // ======================= KEADAAN =======================
  const kiniWita = () => { const t = new Date(Date.now() + WITA * 60e3); return { tanggal: t.toISOString().slice(0, 10), menit: t.getUTCHours() * 60 + t.getUTCMinutes() }; };
  const awal = { aktif: false, bayangan: true, cuaca: 'mati', live: true, terlipat: false, ...kiniWita() };
  let S = awal;
  try { S = { ...awal, ...JSON.parse(sessionStorage.getItem(KUNCI) || '{}') }; } catch (_) { }
  if (S.live) Object.assign(S, kiniWita());
  const simpan = () => { try { const { aktif, bayangan, cuaca, live, terlipat, tanggal, menit } = S; sessionStorage.setItem(KUNCI, JSON.stringify({ aktif, bayangan, cuaca, live, terlipat, tanggal, menit })); } catch (_) { } };
  const tanggalJam = (tgl, menit) => { const [y, m, d] = tgl.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d) + (menit - WITA) * 60e3); };
  const fmtJam = m => String(Math.floor(m / 60) % 24).padStart(2, '0') + '.' + String(m % 60).padStart(2, '0');
  const angka = (v, d = 0) => Number(v).toLocaleString('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d });

  // ======================= DATA CUACA PER JAM (Open-Meteo, tanpa API key) =======================
  // Kode cuaca WMO yang dipakai Open-Meteo
  function deskWmo(k) {
    return k === 0 ? 'cerah' : k === 1 ? 'cerah berawan' : k === 2 ? 'berawan sebagian' : k === 3 ? 'mendung'
      : k === 45 || k === 48 ? 'berkabut' : k >= 51 && k <= 57 ? 'gerimis' : k === 61 || k === 80 ? 'hujan ringan'
      : k === 63 || k === 81 ? 'hujan sedang' : k === 65 || k === 82 ? 'hujan lebat' : k === 66 || k === 67 ? 'hujan beku'
      : k >= 95 ? 'badai petir' : k >= 71 && k <= 86 ? 'salju' : 'kode ' + k;
  }
  let cuaca = null, memuat = false;
  async function muatCuaca() {
    if (memuat || (cuaca && !cuaca.gagal && Date.now() - cuaca.waktu < 15 * 60e3)) return;
    memuat = true;
    const { lat, lon } = CONFIG.pusat;
    const v = 'precipitation,cloud_cover,weather_code,visibility,wind_speed_10m,wind_direction_10m';
    try {
      const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=${v}&past_days=3&forecast_days=4&timezone=Asia%2FMakassar`);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json(), h = j.hourly, idx = {};
      h.time.forEach((t, i) => idx[t] = i);              // "2026-12-16T14:00" (WITA)
      cuaca = { waktu: Date.now(), h, idx };
    } catch (err) { console.warn('cuaca', err); cuaca = { gagal: err.message, waktu: Date.now() }; }
    memuat = false; segarkan();
  }
  // cuaca pada jam terpilih (jam bulat terdekat ke bawah)
  function cuacaJam() {
    if (!cuaca || cuaca.gagal) return null;
    const kunci = `${S.tanggal}T${String(Math.floor(S.menit / 60)).padStart(2, '0')}:00`, i = cuaca.idx[kunci];
    if (i === undefined) return { luar: true };
    const g = n => cuaca.h[n] ? cuaca.h[n][i] : null;
    return { jam: kunci.slice(11), hujan: g('precipitation'), awan: g('cloud_cover'), kode: g('weather_code'), jarak: g('visibility'), angin: g('wind_speed_10m'), arah: g('wind_direction_10m') };
  }
  // efek visual (0..1) dari mode cuaca
  function efek() {
    const m = S.cuaca;
    if (m === 'hujan') return { hujan: 0.5, badai: false, kabut: 0, awan: 0.8, angin: 10 };
    if (m === 'badai') return { hujan: 1, badai: true, kabut: 0.15, awan: 1, angin: 30 };
    if (m === 'kabut') return { hujan: 0, badai: false, kabut: 0.75, awan: 0.6, angin: 3 };
    if (m !== 'live') return { hujan: 0, badai: false, kabut: 0, awan: 0, angin: 0 };
    const c = cuacaJam();
    if (!c || c.luar) return { hujan: 0, badai: false, kabut: 0, awan: 0, angin: 0 };
    const kodeHujan = (c.kode >= 51 && c.kode <= 67) || (c.kode >= 80 && c.kode <= 82) || c.kode >= 95;
    // intensitas: 20 mm/jam (batas "sangat lebat" BMKG, perlu verifikasi) = penuh; ada hujan = minimal 0,15
    let hujan = Math.min(1, (c.hujan || 0) / 20);
    if ((c.hujan || 0) > 0.05 || kodeHujan) hujan = Math.max(hujan, 0.15);
    const kabut = (c.kode === 45 || c.kode === 48) ? 0.7 : (Number.isFinite(c.jarak) && c.jarak < 2000 ? (2000 - c.jarak) / 2000 * 0.7 : 0);
    return { hujan, badai: c.kode >= 95, kabut, awan: (c.awan || 0) / 100, angin: c.angin || 0 };
  }

  // ======================= CSS =======================
  const css = `
  .wc-dock { position: absolute; bottom: 16px; left: calc(50% + 135px); transform: translateX(-50%); z-index: 15; width: 410px;
    background: rgba(255,255,255,.96); border-radius: 14px; box-shadow: 0 4px 18px rgba(0,0,0,.14); padding: 9px 12px 10px;
    font-size: 12px; color: #1f2937; backdrop-filter: blur(6px); transition: left .25s ease; }
  body.sidebar-tutup .wc-dock { left: 50%; }
  .wc-kepala { display: flex; align-items: center; gap: 8px; cursor: pointer; user-select: none; }
  .wc-kepala b { font-size: 12px; }
  .wc-ring { margin-left: auto; color: #4b5563; font-size: 11.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .wc-lipat { border: none; background: none; cursor: pointer; color: #6b7280; font-size: 12px; padding: 0 2px; transition: transform .2s; }
  .wc-dock.terlipat .wc-lipat { transform: rotate(180deg); }
  .wc-dock.terlipat .wc-isi { display: none; }
  .wc-isi { margin-top: 8px; }
  .wc-baris { display: flex; align-items: center; gap: 7px; margin-bottom: 8px; }
  .wc-main { width: 28px; height: 28px; border-radius: 50%; border: 1px solid #d9dee3; background: #fff; cursor: pointer; font-size: 11px; flex-shrink: 0; color: #1b5e3a; }
  .wc-main.jalan { background: #1b5e3a; color: #fff; border-color: #1b5e3a; }
  .wc-slider { flex: 1; -webkit-appearance: none; appearance: none; height: 8px; border-radius: 99px; outline: none; cursor: pointer; }
  .wc-slider::-webkit-slider-thumb { -webkit-appearance: none; width: 16px; height: 16px; border-radius: 50%; background: #fff; border: 2px solid #1b5e3a; box-shadow: 0 1px 3px rgba(0,0,0,.3); }
  .wc-slider::-moz-range-thumb { width: 13px; height: 13px; border-radius: 50%; background: #fff; border: 2px solid #1b5e3a; }
  .wc-jam { font-weight: 700; font-variant-numeric: tabular-nums; min-width: 66px; text-align: right; }
  .wc-chip { border: 1px solid #d9dee3; background: #fff; border-radius: 99px; padding: 4px 10px; font-size: 11.5px; cursor: pointer; font-family: inherit; color: #1f2937; }
  .wc-chip.aktif { background: #e8f3ed; border-color: #1b5e3a; color: #1b5e3a; font-weight: 600; }
  .wc-tgl { width: 122px; border: 1px solid #d9dee3; border-radius: 8px; padding: 3px 5px; font-size: 11.5px; font-family: inherit; color: #1f2937; }
  .wc-sw { display: flex; align-items: center; gap: 6px; cursor: pointer; font-size: 12px; }
  .wc-sw input { display: none; }
  .wc-sw i { width: 30px; height: 17px; background: #d1d5db; border-radius: 99px; position: relative; transition: background .2s; flex-shrink: 0; }
  .wc-sw i::after { content: ""; position: absolute; top: 2px; left: 2px; width: 13px; height: 13px; background: #fff; border-radius: 50%; transition: transform .2s; box-shadow: 0 1px 2px rgba(0,0,0,.2); }
  .wc-sw input:checked + i { background: #1b5e3a; }
  .wc-sw input:checked + i::after { transform: translateX(13px); }
  .wc-sw.mati { opacity: .45; cursor: not-allowed; }
  .wc-seg { display: flex; background: #fff; border: 1px solid #e5e7eb; border-radius: 9px; padding: 3px; gap: 3px; margin-bottom: 8px; }
  .wc-seg button { flex: 1; border: none; background: none; border-radius: 6px; padding: 5px 0; font-size: 11.5px; cursor: pointer; color: #374151; font-family: inherit; }
  .wc-seg button.aktif { background: #1b5e3a; color: #fff; font-weight: 600; }
  .wc-info { font-size: 11px; color: #4b5563; line-height: 1.5; }
  .wc-info b { color: #1f2937; font-weight: 600; }
  .wc-lapis { position: absolute; pointer-events: none; z-index: 5; overflow: hidden; }
  .wc-lapis > * { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; transition: opacity .6s ease; }
  .wc-kilat { background: #f3f6ff; transition: none !important; }
  `;

  // ======================= LAPISAN EFEK LAYAR =======================
  let A = null, lapis, eMalam, eAwan, eKabut, kanvas, eKilat, ctx, tetes = [], loop = null, tLalu = 0, kilatBerikut = 0, ef = efek();
  function posisikanLapis() {
    const el = A.wadah(); if (!el || !lapis) return;
    const r = el.getBoundingClientRect();
    Object.assign(lapis.style, { left: r.left + scrollX + 'px', top: r.top + scrollY + 'px', width: r.width + 'px', height: r.height + 'px' });
    if (kanvas.width !== Math.round(r.width) || kanvas.height !== Math.round(r.height)) { kanvas.width = Math.round(r.width); kanvas.height = Math.round(r.height); }
  }
  function warnaLangit(alt) {           // warna & opasitas tirai senja/malam menurut tinggi matahari
    if (alt > 6) return ['255,160,80', 0];
    if (alt > -1) return ['255,160,80', 0.14 * (6 - alt) / 7];
    if (alt > -8) return ['16,24,58', 0.2 + 0.3 * (-1 - alt) / 7];
    return ['16,24,58', 0.5];
  }
  function gambarHujan(t) {
    loop = null;
    const dt = Math.min(50, t - (tLalu || t)); tLalu = t;
    const W = kanvas.width, H = kanvas.height;
    ctx.clearRect(0, 0, W, H);
    const n = Math.round(ef.hujan * 420 * (W * H) / 1.5e6);
    while (tetes.length < n) tetes.push({ x: Math.random() * W, y: Math.random() * H, p: 10 + Math.random() * 14, v: 0.9 + Math.random() * 0.6 });
    tetes.length = n;
    const miring = Math.min(0.45, ef.angin / 60);
    ctx.strokeStyle = `rgba(205,218,236,${0.35 + 0.25 * ef.hujan})`; ctx.lineWidth = 1; ctx.beginPath();
    for (const d of tetes) {
      d.y += d.v * dt * 1.1; d.x += d.v * dt * 1.1 * miring;
      if (d.y > H) { d.y = -d.p; d.x = Math.random() * (W + 200) - 100; }
      if (d.x > W) d.x -= W;
      ctx.moveTo(d.x, d.y); ctx.lineTo(d.x - d.p * miring, d.y - d.p);
    }
    ctx.stroke();
    if (ef.badai && t > kilatBerikut) {          // kilat: kilatan ganda singkat tiap 3–9 detik
      kilatBerikut = t + 3000 + Math.random() * 6000;
      const kilat = (o, s) => setTimeout(() => { eKilat.style.opacity = o; }, s);
      kilat(0.55, 0); kilat(0, 70); kilat(0.4, 140); kilat(0, 260);
    }
    if (ef.hujan > 0 || ef.badai) loop = requestAnimationFrame(gambarHujan);
    else ctx.clearRect(0, 0, W, H);
  }
  function terapkanEfek(info) {
    ef = efek();
    const [w, o] = info.aktif ? warnaLangit(info.alt) : ['0,0,0', 0];
    eMalam.style.background = `rgb(${w})`; eMalam.style.opacity = o;
    eAwan.style.opacity = Math.min(0.3, ef.awan * 0.14 + ef.hujan * 0.1 + (ef.badai ? 0.06 : 0));
    eKabut.style.opacity = ef.kabut;
    kanvas.style.opacity = ef.hujan > 0 ? 1 : 0;
    if ((ef.hujan > 0 || ef.badai) && !loop) { tLalu = 0; loop = requestAnimationFrame(gambarHujan); }
  }

  // ======================= DOCK =======================
  let dock, q;
  function info() {
    const date = tanggalJam(S.tanggal, S.menit), p = posisiMatahari(date, CONFIG.pusat.lat, CONFIG.pusat.lon);
    return { aktif: S.aktif, bayangan: S.bayangan, az: p.az, alt: p.alt, date };
  }
  // terbit/terbenam (tinggi −0,833°) dan warna jalur slider siang/malam untuk tanggal terpilih
  let cacheHari = {};
  function hari(tgl) {
    if (cacheHari.tgl === tgl) return cacheHari;
    const alt = [];
    for (let m = 0; m <= 1440; m += 5) alt.push(posisiMatahari(tanggalJam(tgl, m), CONFIG.pusat.lat, CONFIG.pusat.lon).alt);
    let terbit = null, terbenam = null;
    for (let i = 1; i < alt.length; i++) {
      if (alt[i - 1] < -0.833 && alt[i] >= -0.833 && terbit === null) terbit = (i - 1) * 5 + 5 * (-0.833 - alt[i - 1]) / (alt[i] - alt[i - 1]);
      if (alt[i - 1] >= -0.833 && alt[i] < -0.833) terbenam = (i - 1) * 5 + 5 * (alt[i - 1] + 0.833) / (alt[i - 1] - alt[i]);
    }
    const stop = [];
    for (let m = 0; m <= 1440; m += 60) {
      const a = alt[m / 5], c = a > 6 ? '#f6c453' : a > -1 ? '#f0955a' : a > -8 ? '#5b6b9a' : '#1f2a4d';
      stop.push(`${c} ${(m / 1440 * 100).toFixed(1)}%`);
    }
    return (cacheHari = { tgl, terbit, terbenam, jalur: `linear-gradient(to right, ${stop.join(',')})` });
  }
  function teksCuaca() {
    if (S.cuaca === 'mati') return 'Efek cuaca mati.';
    if (S.cuaca !== 'live') return `Efek <b>${S.cuaca}</b> (pilihan manual, bukan data).`;
    if (!cuaca) return 'Memuat cuaca per jam dari Open-Meteo…';
    if (cuaca.gagal) return `Cuaca Open-Meteo gagal dimuat (${cuaca.gagal}); efek tidak ditampilkan.`;
    const c = cuacaJam();
    if (!c || c.luar) return 'Jam ini di luar rentang data Open-Meteo (3 hari lalu s.d. 3 hari ke depan); efek tidak ditampilkan.';
    return `Open-Meteo ${c.jam.replace(':', '.')} WITA: <b>${deskWmo(c.kode)}</b> · hujan ${angka(c.hujan || 0, 1)} mm/jam · awan ${angka(c.awan || 0)}%` +
      (Number.isFinite(c.jarak) ? ` · jarak pandang ${angka(c.jarak / 1000, 1)} km` : '') + ` · angin ${angka(c.angin || 0)} km/jam`;
  }
  let jadwal = null;
  function segarkan() {
    if (jadwal) return;
    jadwal = requestAnimationFrame(() => {
      jadwal = null;
      const i = info(), h = hari(S.tanggal);
      q('#wcJam').value = S.menit; q('#wcJam').style.background = h.jalur;
      q('#wcJamTeks').textContent = fmtJam(S.menit) + ' WITA';
      q('#wcTgl').value = S.tanggal;
      q('#wcKini').classList.toggle('aktif', S.live);
      q('#wcMat').checked = S.aktif; q('#wcBay').checked = S.bayangan; q('#wcBay').disabled = !S.aktif;
      q('#wcBayL').classList.toggle('mati', !S.aktif);
      dock.querySelectorAll('#wcCuaca button').forEach(b => b.classList.toggle('aktif', b.dataset.c === S.cuaca));
      dock.classList.toggle('terlipat', S.terlipat);
      const siang = i.alt > -0.833;
      q('#wcRingkas').textContent = `${fmtJam(S.menit)} WITA · ${siang ? '☀ ' + angka(i.alt) + '°' : '☾ malam'}${S.cuaca !== 'mati' ? ' · ' + (S.cuaca === 'live' ? (cuacaJam() && !cuacaJam().luar ? deskWmo(cuacaJam().kode) : 'cuaca live') : S.cuaca) : ''}`;
      q('#wcInfo').innerHTML =
        `Matahari: azimut <b>${angka(i.az)}°</b> · tinggi <b>${angka(i.alt, 1)}°</b>` +
        (h.terbit !== null ? ` · terbit ${fmtJam(Math.round(h.terbit))} · terbenam ${fmtJam(Math.round(h.terbenam))} WITA` : '') +
        (!S.aktif ? '<br>Nyalakan <b>Matahari</b> agar cahaya & bayangan 3D mengikuti jam.' : !siang ? '<br>Matahari di bawah horizon: tanpa bayangan.' : '') +
        `<br>${teksCuaca()}`;
      if (S.cuaca === 'live') muatCuaca();
      posisikanLapis(); terapkanEfek(i);
      try { A.matahari(i); } catch (err) { console.warn('matahari', err); }
      simpan();
    });
  }
  WC.segarkan = segarkan;

  let timerMain = null, timerLive = null;
  function main(v) {
    clearInterval(timerMain); timerMain = null;
    q('#wcMain').classList.toggle('jalan', v); q('#wcMain').textContent = v ? '❚❚' : '▶';
    if (v) { S.live = false; timerMain = setInterval(() => { S.menit = (S.menit + 10) % 1440; segarkan(); }, 120); }   // 24 jam ≈ 17 detik
  }
  function ikutJam() { if (S.live) { Object.assign(S, kiniWita()); segarkan(); } }

  WC.init = function (adapter) {
    if (WC._siap) return; WC._siap = true; A = adapter;
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    lapis = document.createElement('div'); lapis.className = 'wc-lapis';
    lapis.innerHTML = '<div class="wc-malam"></div><div class="wc-awan" style="background:#46505f"></div>' +
      '<div class="wc-kabut" style="background:linear-gradient(to bottom, rgba(226,229,233,.95), rgba(226,229,233,.45))"></div><canvas></canvas><div class="wc-kilat"></div>';
    document.body.appendChild(lapis);
    [eMalam, eAwan, eKabut, kanvas, eKilat] = lapis.children; ctx = kanvas.getContext('2d');
    dock = document.createElement('div'); dock.className = 'wc-dock'; dock.id = 'wcDock';
    dock.innerHTML = `
      <div class="wc-kepala" id="wcKepala"><span>🌤</span><b>Waktu & Cuaca</b><span class="wc-ring" id="wcRingkas"></span><button class="wc-lipat" title="Lipat / buka">▾</button></div>
      <div class="wc-isi">
        <div class="wc-baris"><button class="wc-main" id="wcMain" title="Putar jam (24 jam ≈ 17 detik)">▶</button>
          <input type="range" class="wc-slider" id="wcJam" min="0" max="1435" step="5" title="Jam (WITA)">
          <span class="wc-jam" id="wcJamTeks"></span></div>
        <div class="wc-baris"><input type="date" class="wc-tgl" id="wcTgl" title="Tanggal">
          <button class="wc-chip" id="wcKini" title="Ikuti jam sekarang">Sekarang</button>
          <label class="wc-sw" title="Cahaya 3D mengikuti posisi matahari pada jam terpilih"><input type="checkbox" id="wcMat"><i></i>Matahari</label>
          <label class="wc-sw" id="wcBayL" title="Bayangan bangunan"><input type="checkbox" id="wcBay"><i></i>Bayangan</label></div>
        <div class="wc-seg" id="wcCuaca">${[['mati', 'Mati'], ['live', 'Live'], ['hujan', 'Hujan'], ['badai', 'Badai'], ['kabut', 'Kabut']].map(([c, t]) => `<button data-c="${c}" title="${c === 'live' ? 'Efek mengikuti data per jam Open-Meteo pada jam terpilih' : c === 'mati' ? 'Tanpa efek cuaca' : 'Contoh efek ' + t.toLowerCase() + ' (manual)'}">${t}</button>`).join('')}</div>
        <div class="wc-info" id="wcInfo"></div>
      </div>`;
    document.body.appendChild(dock);
    q = s => dock.querySelector(s);
    q('#wcKepala').onclick = () => { S.terlipat = !S.terlipat; segarkan(); };
    q('#wcJam').oninput = ev => { main(false); S.live = false; S.menit = +ev.target.value; segarkan(); };
    q('#wcTgl').onchange = ev => { if (ev.target.value) { S.live = false; S.tanggal = ev.target.value; segarkan(); } };
    q('#wcKini').onclick = () => { main(false); S.live = true; Object.assign(S, kiniWita()); segarkan(); };
    q('#wcMain').onclick = () => main(!timerMain);
    q('#wcMat').onchange = ev => { S.aktif = ev.target.checked; segarkan(); };
    q('#wcBay').onchange = ev => { S.bayangan = ev.target.checked; segarkan(); };
    dock.querySelectorAll('#wcCuaca button').forEach(b => b.onclick = () => { S.cuaca = b.dataset.c; segarkan(); });
    addEventListener('resize', posisikanLapis);
    new ResizeObserver(posisikanLapis).observe(A.wadah());
    timerLive = setInterval(ikutJam, 30e3);
    segarkan();
  };
  WC.keadaan = () => ({ ...S });
})();
