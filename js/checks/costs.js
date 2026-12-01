/* Check 1: costs. Recompute the result at a realistic cost floor. Sets every trade's .net, which the later checks read. */
(function (G) {
  'use strict';
  const LD = G.LD = G.LD || {checks: {}};
  // Assumptions, not quotes. Every one is editable on the questionnaire and printed on the report.
  LD.COST_DEFAULTS = {
    us_equity: {perUnit: 0.005, halfSpreadBps: 2},
    crypto: {perUnit: 0, halfSpreadBps: 15},
    futures: {perUnit: 1.25, halfSpreadBps: 1},
    forex: {perUnit: 0, halfSpreadBps: 1},
    other: {perUnit: 0.005, halfSpreadBps: 5},
  };
  /** cost of one round trip: commission on both sides, plus half the spread on both sides */
  LD.floorCost = (t, c) => 2 * c.perUnit * t.qty + c.halfSpreadBps / 1e4 * t.qty * (t.entryPrice + t.exitPrice);
  LD.checks.costs = {
    id: 'costs', title: 'Costs', core: true,
    run(ctx) {
      const ds = ctx.ds, a = ctx.answers, c = ctx.costs, f = LD.fmt, included = a.costsIncluded === 'yes';
      const floorText = 'Commission $' + c.perUnit + ' per unit per side, half-spread ' + f.n(c.halfSpreadBps, 1) + ' bps per side';
      let gross = 0, cost = 0, verified = true;
      if (ds.kind === 'trades') {
        for (const t of ds.trades) {
          const floor = LD.floorCost(t, c);
          if (ds.hasFees) { t.gross = included && t.pnlSource === 'logged' ? t.pnl + t.fees : t.pnl; t.cost = Math.max(t.fees, floor); }
          else if (included) { t.gross = t.pnl + floor; t.cost = floor; verified = false; }
          else { t.gross = t.pnl; t.cost = floor; }
          t.net = t.gross - t.cost;
          gross += t.gross; cost += t.cost;
        }
        ctx.avgCost = ds.trades.length ? cost / ds.trades.length : null;
        ctx.daily = LD.dailyFromTrades(ds.trades, a.assetClass);
      } else {
        const turnover = LD.num(a.turnoverPerYear), drag = turnover > 0 && ctx.capital > 0 ? turnover * ctx.capital / ctx.ppy * 2 * c.halfSpreadBps / 1e4 : null;
        ctx.daily = ds.daily.map(d => {
          const dayCost = drag === null ? 0 : drag, g = included ? d.pnl + dayCost : d.pnl, n = g - dayCost;
          gross += g; cost += dayCost;
          return {date: d.date, pnl: n, ret: d.ret === null ? null : d.ret - (d.pnl - n) / (ctx.capital || 1)};
        });
        ctx.avgCost = drag;
        if (drag === null) return {status: 'WARN', sentence: 'An equity curve does not show individual trades, so costs could not be recomputed. Add your yearly turnover, or upload trades.',
          evidence: [['Result in the file', f.money(gross)], ['Costs included?', a.costsIncluded || 'not answered']], data: {gross, cost: 0, net: gross, eaten: null}};
      }
      const net = gross - cost, eaten = gross > 0 ? cost / gross : null;
      const evidence = [['Gross result', f.money(gross)], ['Cost floor', f.money(cost)], ['Share of gross eaten', eaten === null ? 'n/a' : f.pct(eaten)], ['Net result', f.money(net)]];
      if (ctx.avgCost !== null) evidence.push([ds.kind === 'trades' ? 'Average cost per round trip' : 'Average cost per day', f.money(ctx.avgCost)]);
      evidence.push(['Floor used', floorText]);
      const data = {gross, cost, net, eaten};
      if (gross <= 0) return {status: 'FAIL', sentence: 'This loses ' + f.money(-gross) + ' before any cost is charged. There is nothing for costs to eat.', evidence, data};
      if (net <= 0) return {status: 'FAIL', sentence: 'Costs eat the whole result: ' + f.money(gross) + ' gross becomes ' + f.money(net) + ' at a realistic floor.', evidence, data};
      if (eaten >= 0.5) return {status: 'WARN', sentence: 'It stays positive, but costs eat ' + f.pct(eaten, 0) + ' of the gross, so a small rise in costs would end it.', evidence, data};
      if (!verified) return {status: 'WARN', sentence: 'You said costs are included, but the file has no fee column, so this could not be confirmed.', evidence, data};
      return {status: 'PASS', sentence: 'It stays positive after a realistic cost floor, which eats ' + f.pct(eaten, 0) + ' of the gross.', evidence, data};
    },
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
