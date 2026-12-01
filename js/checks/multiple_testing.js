/* Check 3: multiple testing. Deflated Sharpe Ratio: Bailey & López de Prado, J. Portfolio Management 40(5), 2014. */
(function (G) {
  'use strict';
  const LD = G.LD = G.LD || {checks: {}};
  const EULER = 0.5772156649015329;
  /** expected maximum Sharpe of N trials with true Sharpe zero and variance V across trials (per-period units) */
  LD.sr0 = (N, V) => {
    if (N <= 1) return 0;
    const Z = LD.stats.normInv;
    return Math.sqrt(V) * ((1 - EULER) * Z(1 - 1 / N) + EULER * Z(1 - 1 / (N * Math.E)));
  };
  /** every Sharpe here is per period, not annualised. kurt is not excess: 3 for normal returns. */
  LD.dsr = ({sr, T, skew, kurt, N, V}) => {
    const s0 = LD.sr0(N, V), den = Math.sqrt(1 - skew * sr + (kurt - 1) / 4 * sr * sr);
    return {sr0: s0, dsr: LD.stats.normCdf((sr - s0) * Math.sqrt(T - 1) / den)};
  };
  LD.checks.multiple_testing = {
    id: 'multiple_testing', title: 'Variants tried', core: false,
    run(ctx) {
      const S = LD.stats, f = LD.fmt, book = LD.bookDaily(ctx), xs = book.daily.map(d => d.ret === null ? d.pnl : d.ret), T = xs.length, ppy = ctx.ppy;
      const sd = S.sd(xs), sr = S.mean(xs) / sd, skew = S.skew(xs), kurt = S.kurt(xs);
      const given = LD.num(ctx.answers.variants), answered = given >= 1, N = answered ? Math.floor(given) : 1;
      const vAnn = LD.num(ctx.answers.sharpeVarianceAnnual), V = vAnn > 0 ? vAnn / ppy : 1 / T;
      if (!(T > 2) || !(sd > 0)) return {status: 'FAIL', sentence: 'There are too few days to compute a Sharpe ratio.', evidence: [['Days', f.int(T)]], data: {}};
      const r = LD.dsr({sr, T, skew, kurt, N, V}), ann = Math.sqrt(ppy);
      const evidence = [['Sharpe, annualised', f.n(sr * ann)], ['Variants tried', answered ? f.int(N) : 'not answered'], ['Best Sharpe expected from luck alone', f.n(r.sr0 * ann)],
        ['Skewness', f.n(skew)], ['Kurtosis', f.n(kurt)], ['Days', f.int(T)], ['Deflated Sharpe', f.n(r.dsr, 3)]];
      if (book.marked) evidence.push(['Counted as', LD.COUNTED_MARKED]);
      const data = {sr, T, skew, kurt, N, V, sr0: r.sr0, dsr: r.dsr, srAnnual: sr * ann, basis: book.basis};
      if (!answered) return {status: 'WARN', sentence: 'You did not say how many variants you tried, so this result cannot be corrected for them.', evidence, data};
      if (r.dsr < 0.5) return {status: 'FAIL', sentence: 'After ' + f.int(N) + ' variants, luck alone would give a best Sharpe near ' + f.n(r.sr0 * ann) + ', and this one is ' + f.n(sr * ann) + '.', evidence, data};
      if (r.dsr < 0.95) return {status: 'WARN', sentence: 'After correcting for ' + f.int(N) + ' variants, confidence that the true Sharpe is above zero is ' + f.pct(r.dsr, 0) + ', short of 95 %.', evidence, data};
      return {status: 'PASS', sentence: 'After correcting for ' + f.int(N) + (N === 1 ? ' variant' : ' variants') + ', confidence that the true Sharpe is above zero is ' + f.pct(r.dsr, 0) + '.', evidence, data};
    },
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
