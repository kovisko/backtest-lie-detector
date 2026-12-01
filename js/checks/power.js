/* Check 2: sample size and power. t-stat against the t ≥ 3 hurdle; required sample n ≈ (3.34 · sd / cost)².
   Amendment v0.1, A1: when positions overlap, the sample is days of the whole book, never trades, because overlapping trades are not independent. */
(function (G) {
  'use strict';
  const LD = G.LD = G.LD || {checks: {}};
  /** required n for a per-trade sd and a per-trade cost: n = (3.34·R)², R = sd ÷ cost */
  LD.requiredN = (sd, cost) => cost > 0 ? Math.pow(3.34 * sd / cost, 2) : null;
  LD.checks.power = {
    id: 'power', title: 'Sample size', core: false,   // v0.4 (§132): a fail alone is UNPROVEN, as with luck
    run(ctx) {
      const S = LD.stats, f = LD.fmt, trades = ctx.ds.kind === 'trades';
      const port = trades ? LD.portfolioDaily(ctx) : null, byDay = !!(port && port.overlap);
      const xs = byDay ? port.series : trades ? ctx.ds.trades.map(t => t.net) : ctx.daily.map(d => d.pnl), unit = trades && !byDay ? 'trades' : 'days';
      const dayCost = byDay && xs.length ? S.sum(ctx.ds.trades.map(x => x.cost || 0)) / xs.length : null, cost = byDay ? dayCost : ctx.avgCost;
      const n = xs.length, mean = S.mean(xs), sd = S.sd(xs), t = S.tstat(xs), need = cost ? LD.requiredN(sd, cost) : null;
      const evidence = [['Sample', f.int(n) + ' ' + unit], ['Mean', f.money(mean)], ['Standard deviation', f.money(sd)], ['t-stat', f.n(t)], ['Sample needed', need === null ? 'n/a (no cost figure)' : f.int(need) + ' ' + unit]];
      if (byDay) evidence.push(['Counted as', port.basis === 'marked' ? 'days of the whole book, marked at the close, because positions overlap' : 'trades grouped by exit day, because positions overlap and there are no full daily prices']);
      const data = {n, mean, sd, t, need, basis: byDay ? port.basis : trades ? 'trades' : 'daily', overlap: port ? port.overlap : null};
      if (n < 2 || !(sd > 0)) return {status: 'FAIL', sentence: 'There is too little data to measure anything.', evidence, data};
      const more = Math.max(n * Math.pow(3 / t, 2), need || 0);   // t grows with √n at the same average and spread
      if (t < 2) return {status: 'FAIL', sentence: 'At t = ' + f.n(t) + ', this result cannot be told apart from zero. ' + (t > 0 ? 'At this average and spread, it would take about ' + f.int(more) + ' ' + unit + ' (' + f.n(more / n, 1) + ' times this sample) to clear the hurdle of 3.' : 'The average is not above zero, so more data of the same kind would not help.'), evidence, data};
      if (t < 3) return {status: 'WARN', sentence: 'At t = ' + f.n(t) + ', this is below the hurdle of 3 that a tested strategy should clear.', evidence, data};
      if (need !== null && n < need) return {status: 'WARN', sentence: 'The t-stat clears 3, but the noise is large against the costs, and ' + f.int(n) + ' ' + unit + ' is short of the ' + f.int(need) + ' needed.', evidence, data};
      return {status: 'PASS', sentence: 'With ' + f.int(n) + ' ' + unit + ' and t = ' + f.n(t) + ', the sample is large enough to take the average seriously.', evidence, data};
    },
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
