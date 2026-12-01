/* Check 8: concentration. How much of the result comes from a handful of trades or one symbol. */
(function (G) {
  'use strict';
  const LD = G.LD = G.LD || {checks: {}};
  LD.checks.concentration = {
    id: 'concentration', title: 'Concentration', core: false,
    run(ctx) {
      const S = LD.stats, f = LD.fmt, trades = ctx.ds.kind === 'trades';
      const xs = (trades ? ctx.ds.trades.map(t => t.net) : ctx.daily.map(d => d.pnl)).slice().sort((a, b) => b - a), unit = trades ? 'trades' : 'days', one = trades ? 'trade' : 'day';
      const total = S.sum(xs), base = total > 0 ? total : S.sum(xs.filter(x => x > 0)), basis = total > 0 ? 'net result' : 'gross profit';
      if (!(base > 0)) return {status: 'WARN', sentence: 'Nothing here made money, so there is no profit to measure.', evidence: [['Net result', f.money(total)]], data: {}};
      const top1 = xs[0] / base, top5sum = S.sum(xs.slice(0, 5)), top5 = top5sum / base, without = total - top5sum;
      let topSym = null, symShare = null;
      if (trades && ctx.ds.symbols.length > 1) {
        const by = {};
        for (const t of ctx.ds.trades) by[t.symbol] = (by[t.symbol] || 0) + t.net;
        topSym = Object.keys(by).sort((a, b) => by[b] - by[a])[0];
        symShare = by[topSym] / base;
      }
      const evidence = [['Best single ' + one, f.pct(top1, 0) + ' of ' + basis], ['Top 5 ' + unit, f.pct(top5, 0) + ' of ' + basis], ['Net without the top 5', f.money(without)]];
      if (topSym !== null) evidence.push(['Top symbol', topSym + ', ' + f.pct(symShare, 0) + ' of ' + basis]);
      const data = {top1, top5, without, topSym, symShare};
      if (top1 >= 0.5) return {status: 'FAIL', sentence: 'One ' + one + ' made ' + f.pct(top1, 0) + ' of the ' + basis + '. Without it there is no story.', evidence, data};
      if (top5 >= 0.8) return {status: 'FAIL', sentence: 'Five ' + unit + ' made ' + f.pct(top5, 0) + ' of the ' + basis + '.', evidence, data};
      if (top5 >= 0.5 || without <= 0) return {status: 'WARN', sentence: 'The top five ' + unit + ' carry this result: ' + f.pct(top5, 0) + ' of the ' + basis + ', leaving ' + f.money(without) + ' without them.', evidence, data};
      if (symShare !== null && symShare >= 0.5) return {status: 'WARN', sentence: topSym + ' alone made ' + f.pct(symShare, 0) + ' of the ' + basis + '.', evidence, data};
      return {status: 'PASS', sentence: 'The result is spread out: the top five ' + unit + ' made ' + f.pct(top5, 0) + ' of the ' + basis + '.', evidence, data};
    },
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
