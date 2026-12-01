/* Check 4: benchmark. Net result against buy-and-hold, the beta and alpha split, and up versus down markets. */
(function (G) {
  'use strict';
  const LD = G.LD = G.LD || {checks: {}};
  LD.parseBenchmark = function (text) {
    const p = LD.parseCsv(text), d = LD.pickColumn(p.header, 'date'), c = LD.pickColumn(p.header, 'close');
    if (!d || !c) return null;
    const out = [];
    for (const r of p.rows) { const t = LD.parseTime(r[d]), v = LD.num(r[c]); if (t && v > 0) out.push({date: t.date, close: v}); }
    return out.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
  };
  /** both series on the benchmark's calendar. Strategy P&L on a non-benchmark day rolls into the next benchmark day. */
  LD.alignBenchmark = function (daily, bench, capital) {
    const start = daily[0].date, end = daily[daily.length - 1].date, inRange = bench.filter(b => b.date >= start && b.date <= end);
    const strat = [], mkt = [], dates = [];
    if (inRange.length < 2) return {strat, mkt, dates, first: null, last: null};
    let k = 0;
    while (k < daily.length && daily[k].date <= inRange[0].date) k++;
    for (let i = 1; i < inRange.length; i++) {
      let carry = 0, compound = 1, useRet = false;
      while (k < daily.length && daily[k].date <= inRange[i].date) {
        const d = daily[k++];
        if (d.ret !== null) { useRet = true; compound *= 1 + d.ret; } else carry += d.pnl;
      }
      strat.push(useRet ? compound - 1 : carry / capital);
      mkt.push(inRange[i].close / inRange[i - 1].close - 1);
      dates.push(inRange[i].date);
    }
    return {strat, mkt, dates, first: inRange[0], last: inRange[inRange.length - 1]};
  };
  LD.checks.benchmark = {
    id: 'benchmark', title: 'Benchmark', core: false,
    run(ctx) {
      const S = LD.stats, f = LD.fmt;
      if (!ctx.benchmark || !ctx.benchmark.length) return {status: 'WARN', sentence: 'No benchmark was given, so this could not be compared with simply holding the market.', evidence: [['Benchmark', 'not given']], data: {}};
      const book = LD.bookDaily(ctx), al = LD.alignBenchmark(book.daily, ctx.benchmark, ctx.capital), n = al.strat.length;
      if (n < 20) return {status: 'WARN', sentence: 'The benchmark overlaps only ' + n + ' days of this test, which is too few to compare.', evidence: [['Days in common', f.int(n)]], data: {n}};
      const compounded = book.daily[0].ret !== null;
      const stratTotal = compounded ? al.strat.reduce((p, r) => p * (1 + r), 1) - 1 : S.sum(al.strat);
      const mktTotal = al.last.close / al.first.close - 1, o = S.ols(al.mkt, al.strat);
      const up = [], down = [];
      al.mkt.forEach((m, i) => { (m >= 0 ? up : down).push(al.strat[i] - m); });
      const exUp = S.mean(up), exDown = S.mean(down), betaPart = o.beta * S.sum(al.mkt), alphaPart = o.alpha * n;
      const evidence = [['Strategy, same dates', f.pct(stratTotal)], ['Buy and hold', f.pct(mktTotal)], ['Capital used', f.money(ctx.capital) + (ctx.capitalInferred ? ' (peak in the market)' : '')], ['Beta', f.n(o.beta)],
        ['From market exposure', f.pct(betaPart)], ['From alpha', f.pct(alphaPart)], ['Alpha t-stat', f.n(o.tAlpha)], ['Daily excess, up days', f.pct(exUp, 3)], ['Daily excess, down days', f.pct(exDown, 3)], ['Days compared', f.int(n)]];
      if (book.marked) evidence.push(['Counted as', LD.COUNTED_MARKED]);
      const data = {n, stratTotal, mktTotal, beta: o.beta, alpha: o.alpha, tAlpha: o.tAlpha, r2: o.r2, exUp, exDown, betaPart, alphaPart, basis: book.basis};
      if (stratTotal <= mktTotal) {
        if (o.tAlpha >= 2) return {status: 'WARN', sentence: 'It made less than buy and hold (' + f.pct(stratTotal) + ' against ' + f.pct(mktTotal) + '), though with little market exposure.', evidence, data};
        return {status: 'FAIL', sentence: 'Simply holding the benchmark did better: ' + f.pct(mktTotal) + ' against ' + f.pct(stratTotal) + '.', evidence, data};
      }
      if (exUp > 0 && exDown < 0 && o.tAlpha < 2) return {status: 'FAIL', sentence: 'It beats the benchmark only when the market rises, and gives it back when it falls. That is market exposure (beta ' + f.n(o.beta) + '), not skill.', evidence, data};
      if (o.tAlpha < 2) return {status: 'WARN', sentence: 'It beat the benchmark, but the part not explained by the market is too small to tell from noise (alpha t = ' + f.n(o.tAlpha) + ').', evidence, data};
      return {status: 'PASS', sentence: 'It beat buy and hold (' + f.pct(stratTotal) + ' against ' + f.pct(mktTotal) + '), and most of that is not market exposure.', evidence, data};
    },
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
