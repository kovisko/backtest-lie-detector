/* Check 10: luck (spec amendment v0.1, A2).
   (a) The random-entry null. The trades are split into tracks, each a run of trades that never overlap. Each simulation deals every track's trades out again in random
   order with random flat gaps, so a track keeps its entries, its holding times and its time in the market exactly. Each trade keeps its instrument, side, dollar size and costs.
   (b) A stationary block bootstrap of the strategy's own daily returns. Both are seeded: the same seed gives the same numbers. */
(function (G) {
  'use strict';
  const LD = G.LD = G.LD || {checks: {}};
  LD.LUCK_DEFAULTS = {sims: 10000, resamples: 10000, block: 10, seed: 20261106};
  const MONTH = 21, YEAR = 252;

  /** mulberry32: small, fast, and the same on every machine */
  LD.rng = function (seed) {
    let a = seed | 0;
    return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  };

  function sharpe(x, n, ppy) {
    let s = 0, q = 0;
    for (let i = 0; i < n; i++) s += x[i];
    const m = s / n;
    for (let i = 0; i < n; i++) q += (x[i] - m) * (x[i] - m);
    const sd = Math.sqrt(q / (n - 1));
    return sd > 0 ? m / sd * Math.sqrt(ppy) : 0;
  }
  LD.sharpeOf = sharpe;

  /** trades → tracks: each trade goes on the first track that is free when it starts */
  function tracksOf(items) {
    const order = items.map((_, i) => i).sort((p, q) => items[p].a - items[q].a || items[p].b - items[q].b), ends = [], tracks = [];
    for (const i of order) {
      let k = ends.findIndex(e => e <= items[i].a);
      if (k < 0) { k = ends.length; ends.push(0); tracks.push([]); }
      ends[k] = items[i].b;
      tracks[k].push(i);
    }
    return tracks.map(t => Int32Array.from(t));
  }

  function exposureOf(spans, D) {
    const on = new Uint8Array(D);
    for (const s of spans) for (let d = s[0]; d <= s[1]; d++) on[d] = 1;
    let n = 0;
    for (let d = 0; d < D; d++) n += on[d];
    return n / D;
  }

  /** the null itself. → {sharpes (sorted), exposure, tracks, freedom, redrawn, skipped} */
  LD.randomEntryNull = function (trades, grid, opt, ppy, capital) {
    const D = grid.dates.length, L = 2 * D, names = Array.from(new Set(trades.map(t => t.symbol))), col = {};
    names.forEach((s, i) => { col[s] = i; });
    const C = names.map(s => grid.close[s]), O = names.map(s => grid.open[s]);
    const items = trades.map(t => {
      const a = LD.slotOf(grid, t.entryMs, t.entryDate), b = Math.max(a, LD.slotOf(grid, t.exitMs, t.exitDate));
      return {a, b, hold: b - a, parity: a & 1, k: col[t.symbol], side: t.side, size: t.qty * t.entryPrice, cost: isNaN(t.pricePnl) ? t.cost : t.pricePnl - t.net};
    });
    const n = items.length, tracks = tracksOf(items), rand = LD.rng(opt.seed), pnl = new Float64Array(D), ret = new Float64Array(D), out = new Float64Array(opt.sims);
    const keep = tracks.map(t => { let h = 0; for (const i of t) h += items[i].hold; const free = L - 1 - h; return {free, even: free - t.length >= 0}; });
    let redrawn = 0, skipped = 0, expSum = 0, expN = 0;
    const w = new Float64Array(n + 2), px = (k, s) => s & 1 ? C[k][s >> 1] : O[k][s >> 1];
    for (let sim = 0; sim < opt.sims; sim++) {
      pnl.fill(0);
      const spans = sim < 200 ? [] : null;
      for (let g = 0; g < tracks.length; g++) {
        const tr = tracks[g], K = tr.length, room = keep[g].even ? keep[g].free - K : keep[g].free;
        for (let i = K - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)), x = tr[i]; tr[i] = tr[j]; tr[j] = x; }
        let sum = 0;
        for (let i = 0; i <= K; i++) { w[i] = -Math.log(1 - rand()); sum += w[i]; }
        let pos = Math.floor(room * w[0] / sum);
        for (let i = 0; i < K; i++) {
          const it = items[tr[i]];
          let a = pos;
          if (keep[g].even && (a & 1) !== it.parity) a++;
          const b = Math.min(a + it.hold, L - 1);
          let k = it.k, side = it.side, p0 = px(k, a);
          if (!(p0 > 0)) {                                  // this instrument had not started trading yet: take another from the same book
            for (let tries = 0; tries < 20 && !(p0 > 0); tries++) { const o = items[Math.floor(rand() * n)]; k = o.k; side = o.side; p0 = px(k, a); }
            if (p0 > 0) redrawn++;
          }
          const da = a >> 1, db = b >> 1;
          pnl[da] -= it.cost / 2;
          pnl[db] -= it.cost / 2;
          if (p0 > 0) {
            const q = side * it.size / p0, c = C[k], p1 = px(k, b);
            if (da === db) pnl[da] += q * (p1 - p0);
            else {
              pnl[da] += q * (c[da] - p0);
              for (let d = da + 1; d < db; d++) pnl[d] += q * (c[d] - c[d - 1]);
              pnl[db] += q * (p1 - c[db - 1]);
            }
            if (spans) spans.push([da, db]);
          } else skipped++;
          pos = b + Math.floor(room * w[i + 1] / sum);
        }
      }
      out[sim] = sharpe(LD.returnsOnEquity(pnl, capital, ret), D, ppy);
      if (spans) { expSum += exposureOf(spans, D); expN++; }
    }
    out.sort();
    let free = 0, total = 0;
    keep.forEach(k => { free += k.free; total += L; });
    return {sharpes: out, exposure: expN ? expSum / expN : NaN, tracks: tracks.length, freedom: total ? free / total : 0, redrawn: redrawn / opt.sims, skipped: skipped / opt.sims};
  };

  const quantile = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(p * sorted.length)))];
  /** the share of the null at or below x, ties split evenly, as a percentile */
  LD.percentileOf = function (sorted, x) {
    let below = 0, same = 0;
    for (let i = 0; i < sorted.length; i++) { if (sorted[i] < x) below++; else if (sorted[i] === x) same++; else break; }
    return 100 * (below + same / 2) / sorted.length;
  };

  /** stationary bootstrap (Politis & Romano 1994): blocks of random length, mean `block`, wrapping round the end. → the 5 % and 1 % worst outcomes */
  LD.blockBootstrap = function (returns, opt) {
    const n = returns.length, N = opt.resamples, rand = LD.rng(opt.seed + 1), stop = 1 / opt.block, m1 = new Float64Array(N), y1 = new Float64Array(N);
    for (let s = 0; s < N; s++) {
      let i = Math.floor(rand() * n), g = 1;
      for (let d = 0; d < YEAR; d++) {
        if (d && rand() < stop) i = Math.floor(rand() * n);
        else if (d) i = (i + 1) % n;
        g *= 1 + returns[i];
        if (d === MONTH - 1) m1[s] = g - 1;
      }
      y1[s] = g - 1;
    }
    m1.sort();
    y1.sort();
    return {month: {p5: quantile(m1, 0.05), p1: quantile(m1, 0.01)}, year: {p5: quantile(y1, 0.05), p1: quantile(y1, 0.01)}};
  };

  function returnsOf(ctx, port) {
    if (ctx.ds.kind !== 'trades') {
      const r = ctx.daily.map(d => d.ret === null ? (ctx.capital > 0 ? d.pnl / ctx.capital : NaN) : d.ret);
      return r.some(isNaN) ? null : r;
    }
    return ctx.capital > 0 ? Array.from(LD.returnsOnEquity(port.series, ctx.capital)) : null;
  }

  LD.checks.luck = {
    id: 'luck', title: 'Luck', core: false,
    run(ctx) {
      const f = LD.fmt, opt = Object.assign({}, LD.LUCK_DEFAULTS, ctx.luck || {}), trades = ctx.ds.kind === 'trades', port = trades ? LD.portfolioDaily(ctx) : null;
      const rets = returnsOf(ctx, port), boot = rets && rets.length >= MONTH ? LD.blockBootstrap(rets, opt) : null;
      const data = {sims: 0, seed: opt.seed, block: opt.block, resamples: boot ? opt.resamples : 0, percentile: null, worst: boot, basis: port ? port.basis : 'daily'};
      const evidence = [];
      const worstRows = () => boot ? [['Worst 5 % of months', f.pct(boot.month.p5)], ['Worst 1 % of months', f.pct(boot.month.p1)], ['Worst 5 % of years', f.pct(boot.year.p5)], ['Worst 1 % of years', f.pct(boot.year.p1)]]
        : [['Worst-case outcomes', 'n/a (' + (rets ? 'too few days' : 'no capital figure') + ')']];
      const cannot = why => ({status: 'WARN', sentence: 'The random-entry test could not run. ' + why, evidence: worstRows(), data: Object.assign(data, {reason: why})});
      if (!trades) return cannot('An equity curve does not show when positions were entered. Upload the trades and a bar file with every trading day.');
      if (ctx.ds.trades.length < 2) return cannot('It needs at least two trades.');
      const g = LD.gridFor(ctx);
      if (!g.grid) return cannot(g.reason);
      const real = LD.sharpeOf(LD.returnsOnEquity(port.marked, ctx.capital), port.marked.length, ctx.ppy), nul = LD.randomEntryNull(ctx.ds.trades, g.grid, opt, ctx.ppy, ctx.capital), p = LD.percentileOf(nul.sharpes, real);
      const realExp = (() => { const sp = ctx.ds.trades.map(t => [LD.slotOf(g.grid, t.entryMs, t.entryDate) >> 1, LD.slotOf(g.grid, t.exitMs, t.exitDate) >> 1]); return exposureOf(sp, g.grid.dates.length); })();
      Object.assign(data, {sims: opt.sims, percentile: p, realSharpe: real, nullMedian: quantile(nul.sharpes, 0.5), null95: quantile(nul.sharpes, 0.95), null99: quantile(nul.sharpes, 0.99),
        realExposure: realExp, nullExposure: nul.exposure, tracks: nul.tracks, freedom: nul.freedom, redrawn: nul.redrawn, skipped: nul.skipped, hasOpen: g.grid.hasOpen});
      evidence.push(['Net Sharpe of this result', f.n(real)], ['Random entries, median Sharpe', f.n(data.nullMedian)], ['Random entries, 95th percentile', f.n(data.null95)], ['Percentile of this result', f.n(p, 1)],
        ['Simulations', f.int(opt.sims) + ', seed ' + opt.seed], ['Time in the market', f.pct(realExp, 0) + ' real, ' + f.pct(nul.exposure, 0) + ' simulated']);
      for (const r of worstRows()) evidence.push(r);
      const say = 'It beat ' + f.n(p, 1) + ' % of ' + f.int(opt.sims) + ' random-entry copies with the same instruments, holding times, time in the market and costs';
      if (p < 80) return {status: 'FAIL', sentence: say + '. Entries at random dates do this well too often to credit the rule.', evidence, data};
      if (p < 95) return {status: 'WARN', sentence: say + ', short of the 95th percentile.', evidence, data};
      return {status: 'PASS', sentence: say + '. That rules out this one kind of luck, and nothing else.', evidence, data};
    },
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
