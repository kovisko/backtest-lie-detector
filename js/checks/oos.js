/* Check 9: out-of-sample decay. The same metrics before and after the split date. */
(function (G) {
  'use strict';
  const LD = G.LD = G.LD || {checks: {}};
  LD.sliceMetrics = function (xs) {
    const S = LD.stats, sd = S.sd(xs), p = S.profitFactor(xs);
    return {n: xs.length, net: S.sum(xs), mean: S.mean(xs), sharpe: sd > 0 ? S.mean(xs) / sd : NaN, pf: p.pf, win: xs.length ? xs.filter(x => x > 0).length / xs.length : NaN};
  };
  LD.checks.oos = {
    id: 'oos', title: 'Out of sample', core: false,
    run(ctx) {
      const a = ctx.answers, f = LD.fmt, isEnd = LD.parseTime(a.isEnd), oosStart = LD.parseTime(a.oosStart);
      if (!isEnd) return {status: 'WARN', sentence: 'No split date was given, so nothing shows how this behaves on data it was not tuned on.', evidence: [['Split date', 'not given']], data: {}};
      const start = oosStart ? oosStart.date : null, trades = ctx.ds.kind === 'trades', unit = trades ? 'trades' : 'days', one = trades ? 'trade' : 'day';
      const rows = trades ? ctx.ds.trades.map(t => ({d: t.exitDate, x: t.net})) : ctx.daily.map(d => ({d: d.date, x: d.pnl}));
      const inS = rows.filter(r => r.d <= isEnd.date).map(r => r.x), out = rows.filter(r => start ? r.d >= start : r.d > isEnd.date).map(r => r.x);
      const A = LD.sliceMetrics(inS), B = LD.sliceMetrics(out);
      const evidence = [['In sample', f.int(A.n) + ' ' + unit + ', mean ' + f.money(A.mean) + ', PF ' + f.n(A.pf)], ['Out of sample', f.int(B.n) + ' ' + unit + ', mean ' + f.money(B.mean) + ', PF ' + f.n(B.pf)],
        ['Win rate', f.pct(A.win, 0) + ' then ' + f.pct(B.win, 0)], ['Net', f.money(A.net) + ' then ' + f.money(B.net)]];
      const data = {is: A, oos: B};
      if (B.n < 2) return {status: 'WARN', sentence: 'Almost nothing falls after the split date, so there is no out-of-sample test.', evidence, data};
      if (B.mean <= 0 && A.mean > 0) return {status: 'FAIL', sentence: 'It made ' + f.money(A.mean) + ' per ' + one + ' in sample and ' + f.money(B.mean) + ' out of sample. The edge did not survive new data.', evidence, data};
      if (B.mean <= 0) return {status: 'FAIL', sentence: 'It lost money both in and out of sample.', evidence, data};
      if (B.n < 30) return {status: 'WARN', sentence: 'Only ' + f.int(B.n) + ' ' + unit + ' fall after the split date, which is too few to judge.', evidence, data};
      if (A.sharpe > 0 && B.sharpe < 0.5 * A.sharpe) return {status: 'WARN', sentence: 'It stayed positive, but the risk-adjusted result fell by more than half out of sample.', evidence, data};
      return {status: 'PASS', sentence: 'The result held up out of sample: ' + f.money(B.mean) + ' per ' + one + ' against ' + f.money(A.mean) + ' before.', evidence, data};
    },
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
