/* Lie Detector: plain statistics. No dependencies, no network. */
(function (G) {
  'use strict';
  const LD = G.LD = G.LD || {checks: {}};
  const S = LD.stats = {};
  S.sum = a => a.reduce((x, y) => x + y, 0);
  S.mean = a => a.length ? S.sum(a) / a.length : NaN;
  /** sample standard deviation (n − 1) */
  S.sd = a => {
    if (a.length < 2) return NaN;
    const m = S.mean(a);
    return Math.sqrt(a.reduce((s, x) => s + (x - m) * (x - m), 0) / (a.length - 1));
  };
  function moment(a, k) { const m = S.mean(a); return a.reduce((s, x) => s + Math.pow(x - m, k), 0) / a.length; }
  /** skewness, m3 / m2^1.5 */
  S.skew = a => { const v = moment(a, 2); return v > 0 ? moment(a, 3) / Math.pow(v, 1.5) : 0; };
  /** kurtosis, NOT excess: a normal distribution gives 3 (the convention in Bailey & López de Prado) */
  S.kurt = a => { const v = moment(a, 2); return v > 0 ? moment(a, 4) / (v * v) : 3; };
  /** t-stat of the mean against zero */
  S.tstat = a => { const s = S.sd(a); return s > 0 ? S.mean(a) / (s / Math.sqrt(a.length)) : NaN; };
  /** standard normal CDF (Marsaglia 2004 series, double precision) */
  S.normCdf = x => {
    if (x < -8) return 0;
    if (x > 8) return 1;
    let s = x, t = 0, b = x, i = 1;
    const q = x * x;
    while (s !== t) { t = s; i += 2; b *= q / i; s = t + b; }
    return 0.5 + s * Math.exp(-0.5 * q - 0.91893853320467274178);
  };
  /** inverse standard normal CDF (Acklam, polished with Newton steps on normCdf) */
  S.normInv = p => {
    if (!(p > 0 && p < 1)) return p === 0 ? -Infinity : p === 1 ? Infinity : NaN;
    const a = [-3.969683028665376e+01, 2.209460984245205e+02, -2.759285104469687e+02, 1.383577518672690e+02, -3.066479806614716e+01, 2.506628277459239e+00];
    const b = [-5.447609879822406e+01, 1.615858368580409e+02, -1.556989798598866e+02, 6.680131188771972e+01, -1.328068155288572e+01];
    const c = [-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e+00, -2.549732539343734e+00, 4.374664141464968e+00, 2.938163982698783e+00];
    const d = [7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e+00, 3.754408661907416e+00];
    let x, q, r;
    if (p < 0.02425) {
      q = Math.sqrt(-2 * Math.log(p));
      x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
    } else if (p <= 1 - 0.02425) {
      q = p - 0.5; r = q * q;
      x = (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
    } else {
      q = Math.sqrt(-2 * Math.log(1 - p));
      x = -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
    }
    for (let i = 0; i < 2; i++) {
      const e = S.normCdf(x) - p, u = e * Math.sqrt(2 * Math.PI) * Math.exp(x * x / 2);
      x = x - u / (1 + x * u / 2);
    }
    return x;
  };
  /** least squares y = alpha + beta·x, with the t-stat of alpha */
  S.ols = (x, y) => {
    const n = x.length, mx = S.mean(x), my = S.mean(y);
    let sxx = 0, sxy = 0;
    for (let i = 0; i < n; i++) { sxx += (x[i] - mx) * (x[i] - mx); sxy += (x[i] - mx) * (y[i] - my); }
    const beta = sxx > 0 ? sxy / sxx : 0, alpha = my - beta * mx;
    let sse = 0;
    for (let i = 0; i < n; i++) { const e = y[i] - alpha - beta * x[i]; sse += e * e; }
    const s2 = n > 2 ? sse / (n - 2) : NaN;
    const seAlpha = Math.sqrt(s2 * (1 / n + (sxx > 0 ? mx * mx / sxx : 0)));
    let syy = 0;
    for (let i = 0; i < n; i++) syy += (y[i] - my) * (y[i] - my);
    return {alpha, beta, seAlpha, tAlpha: seAlpha > 0 ? alpha / seAlpha : NaN, r2: syy > 0 ? 1 - sse / syy : NaN};
  };
  /** profit factor: gross profit ÷ gross loss */
  S.profitFactor = a => {
    let gp = 0, gl = 0;
    for (const x of a) { if (x > 0) gp += x; else gl -= x; }
    return {gp, gl, pf: gl > 0 ? gp / gl : (gp > 0 ? Infinity : NaN)};
  };
  S.round = (x, d) => { const k = Math.pow(10, d); return Math.round(x * k) / k; };
})(typeof globalThis !== 'undefined' ? globalThis : this);
