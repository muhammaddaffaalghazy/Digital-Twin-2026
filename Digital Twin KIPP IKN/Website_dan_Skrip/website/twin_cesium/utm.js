// UTM zona 50S <-> WGS84 (seri Kruger), sama dengan script Python bangunan_ke_3d.py
const UTM = (() => {
  const a = 6378137.0, f = 1 / 298.257223563, k0 = 0.9996, lon0 = 117 * Math.PI / 180;
  const FE = 500000, FN = 10000000;
  const n = f / (2 - f);
  const A = a / (1 + n) * (1 + n * n / 4 + n ** 4 / 64);
  const al = [n / 2 - 2 * n * n / 3 + 5 * n ** 3 / 16, 13 * n * n / 48 - 3 * n ** 3 / 5, 61 * n ** 3 / 240];
  const be = [n / 2 - 2 * n * n / 3 + 37 * n ** 3 / 96, n * n / 48 + n ** 3 / 15, 17 * n ** 3 / 480];
  const de = [2 * n - 2 * n * n / 3 - 2 * n ** 3, 7 * n * n / 3 - 8 * n ** 3 / 5, 56 * n ** 3 / 15];
  const c = 2 * Math.sqrt(n) / (1 + n);
  function fwd(lonDeg, latDeg) {
    const phi = latDeg * Math.PI / 180, lam = lonDeg * Math.PI / 180 - lon0;
    const t = Math.sinh(Math.atanh(Math.sin(phi)) - c * Math.atanh(c * Math.sin(phi)));
    const xi_ = Math.atan2(t, Math.cos(lam)), eta_ = Math.atanh(Math.sin(lam) / Math.sqrt(1 + t * t));
    let xi = xi_, eta = eta_;
    for (let j = 0; j < 3; j++) {
      xi += al[j] * Math.sin(2 * (j + 1) * xi_) * Math.cosh(2 * (j + 1) * eta_);
      eta += al[j] * Math.cos(2 * (j + 1) * xi_) * Math.sinh(2 * (j + 1) * eta_);
    }
    return [FE + k0 * A * eta, FN + k0 * A * xi];
  }
  function inv(e, nn) {
    const xi = (nn - FN) / (k0 * A), eta = (e - FE) / (k0 * A);
    let xi_ = xi, eta_ = eta;
    for (let j = 0; j < 3; j++) {
      xi_ -= be[j] * Math.sin(2 * (j + 1) * xi) * Math.cosh(2 * (j + 1) * eta);
      eta_ -= be[j] * Math.cos(2 * (j + 1) * xi) * Math.sinh(2 * (j + 1) * eta);
    }
    const chi = Math.asin(Math.sin(xi_) / Math.cosh(eta_));
    let phi = chi;
    for (let j = 0; j < 3; j++) phi += de[j] * Math.sin(2 * (j + 1) * chi);
    const lam = lon0 + Math.atan2(Math.sinh(eta_), Math.cos(xi_));
    return [lam * 180 / Math.PI, phi * 180 / Math.PI];
  }
  return { fwd, inv };
})();
if (typeof module !== 'undefined') module.exports = UTM;
