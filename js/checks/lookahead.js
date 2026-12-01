/* Check 5: look-ahead hints. Fills at the exact bar extreme, entries before the signal, same-bar close entries, numbers too good for the sample. */
(function (G) {
  'use strict';
  const LD = G.LD = G.LD || {checks: {}};
  const same = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));
  LD.parseBars = function (text) {
    const p = LD.parseCsv(text), h = p.header, c = {s: LD.pickColumn(h, 'symbol'), d: LD.pickColumn(h, 'date'), hi: LD.pickColumn(h, 'high'), lo: LD.pickColumn(h, 'low'), cl: LD.pickColumn(h, 'close'), op: LD.pickColumn(h, 'open')};
    if (!c.d || !c.hi || !c.lo || !c.cl) return null;
    const out = {};
    for (const r of p.rows) {
      const t = LD.parseTime(r[c.d]);
      if (t) out[(c.s ? r[c.s] : '*') + '|' + t.date] = {high: LD.num(r[c.hi]), low: LD.num(r[c.lo]), close: LD.num(r[c.cl]), open: c.op ? LD.num(r[c.op]) : NaN};
    }
    return out;
  };
  /** → {tested, extreme, closeEntries, entries} */
  LD.barHits = function (trades, bars) {
    let tested = 0, extreme = 0, closeEntries = 0, entries = 0;
    for (const t of trades) {
      const eb = bars[t.symbol + '|' + t.entryDate] || bars['*|' + t.entryDate], xb = bars[t.symbol + '|' + t.exitDate] || bars['*|' + t.exitDate];
      if (eb) {
        tested++; entries++;
        if (same(t.entryPrice, t.side > 0 ? eb.low : eb.high)) extreme++;
        if (same(t.entryPrice, eb.close)) closeEntries++;
      }
      if (xb) { tested++; if (same(t.exitPrice, t.side > 0 ? xb.high : xb.low)) extreme++; }
    }
    return {tested, extreme, closeEntries, entries};
  };
  LD.checks.lookahead = {
    id: 'lookahead', title: 'Look-ahead', core: true,
    run(ctx) {
      const S = LD.stats, f = LD.fmt, trades = ctx.ds.trades, evidence = [], fails = [], warns = [], n = trades.length;
      let fillTests = 0;
      if (ctx.bars && n) {
        const h = LD.barHits(trades, ctx.bars), share = h.tested ? h.extreme / h.tested : 0, cl = h.entries ? h.closeEntries / h.entries : 0;
        fillTests++;
        evidence.push(['Fills at the best price of the bar', f.int(h.extreme) + ' of ' + f.int(h.tested) + ' (' + f.pct(share, 0) + ')'], ['Entries at the bar close', f.int(h.closeEntries) + ' of ' + f.int(h.entries)]);
        if (h.tested >= 10 && share >= 0.25) fails.push(f.pct(share, 0) + ' of fills landed on the exact best price of the bar. Nobody can do that without seeing the bar first.');
        else if (h.tested >= 10 && share >= 0.1) warns.push(f.pct(share, 0) + ' of fills landed on the exact best price of the bar, which is more than chance.');
        if (h.entries >= 10 && cl >= 0.5) warns.push(f.pct(cl, 0) + ' of entries happened at the bar close. If the signal used that same close, it could not have been traded there.');
      }
      if (trades.some(t => t.signalMs !== null)) {
        fillTests++;
        const early = trades.filter(t => t.signalMs !== null && t.entryMs < t.signalMs).length;
        evidence.push(['Entries before their signal', f.int(early)]);
        if (early) fails.push(f.int(early) + ' entries happened before their own signal time.');
      }
      if (n) {
        const wins = trades.filter(t => t.net > 0).length / n;
        evidence.push(['Win rate', f.pct(wins)]);
        if (n >= 100 && wins >= 0.97) fails.push('A ' + f.pct(wins, 0) + ' win rate over ' + f.int(n) + ' trades is not believable.');
        else if (n >= 30 && wins >= 0.9) warns.push('A ' + f.pct(wins, 0) + ' win rate is unusually high. Check that exits were not chosen with hindsight.');
      }
      const book = LD.bookDaily(ctx), xs = book.daily.map(d => d.ret === null ? d.pnl : d.ret), sdv = S.sd(xs), sharpe = sdv > 0 ? S.mean(xs) / sdv * Math.sqrt(ctx.ppy) : NaN;
      evidence.push(['Sharpe, annualised', f.n(sharpe)]);
      if (book.marked) evidence.push(['Counted as', LD.COUNTED_MARKED]);
      if (xs.length >= 60 && sharpe >= 6) fails.push('A Sharpe of ' + f.n(sharpe) + ' is not believable for a strategy like this.');
      else if (xs.length >= 60 && sharpe >= 3) warns.push('A Sharpe of ' + f.n(sharpe) + ' is high enough to suspect the test saw the future.');
      const data = {fails: fails.length, warns: warns.length, fillTests, sharpe, basis: book.basis};
      if (fails.length) return {status: 'FAIL', sentence: fails[0], evidence, data};
      if (warns.length) return {status: 'WARN', sentence: warns[0], evidence, data};
      if (!fillTests) return {status: 'WARN', sentence: 'The numbers look plausible, but without bar data or signal times the fills themselves could not be tested.', evidence, data};
      return {status: 'PASS', sentence: 'Fills and timing show no sign that the test saw the future.', evidence, data};
    },
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
