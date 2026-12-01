/* Lie Detector: turning a mapped CSV into trades or a daily series. */
(function (G) {
  'use strict';
  const LD = G.LD = G.LD || {checks: {}};
  const sideOf = s => { const t = String(s).toLowerCase(); return /short|sell|^s$/.test(t) ? -1 : /long|buy|^l$|^b$/.test(t) ? 1 : 0; };

  function fromTrades(rows, map) {
    const trades = [], bad = [];
    rows.forEach((r, i) => {
      const side = sideOf(r[map.side]), qty = Math.abs(LD.num(r[map.qty])), ep = LD.num(r[map.entry_price]), xp = LD.num(r[map.exit_price]);
      const et = LD.parseTime(r[map.entry_time]), xt = LD.parseTime(r[map.exit_time]);
      if (!side || !(qty > 0) || !(ep > 0) || !(xp > 0) || !et || !xt) { bad.push(i + 2); return; }
      const fromPrices = side * (xp - ep) * qty, logged = map.pnl ? LD.num(r[map.pnl]) : NaN;
      const fee = map.fees ? LD.num(r[map.fees]) : NaN;
      const sig = map.signal_time ? LD.parseTime(r[map.signal_time]) : null;
      trades.push({symbol: r[map.symbol], side, qty, entryPrice: ep, exitPrice: xp, entryMs: et.ms, exitMs: xt.ms, entryDate: et.date, exitDate: xt.date,
        pnl: isNaN(logged) ? fromPrices : logged, pnlSource: isNaN(logged) ? 'prices' : 'logged', pricePnl: fromPrices, fees: isNaN(fee) ? 0 : Math.abs(fee),
        signalMs: sig ? sig.ms : null});
    });
    return {trades, bad};
  }

  /** A broker or bot fill log. Lots pair first-in first-out, and each closing fill becomes one trade. */
  function fromFills(rows, map) {
    const fills = [], bad = [];
    rows.forEach((r, i) => {
      const t = LD.parseTime(r[map.date], map.time ? r[map.time] : ''), q = Math.abs(LD.num(r[map.qty])), p = LD.num(r[map.price]);
      const act = String(r[map.action]).toUpperCase();
      const dir = /SELL|SHORT/.test(act) ? -1 : /BUY|COVER/.test(act) ? 1 : 0;
      if (!t || !(q > 0) || !(p > 0) || !dir) { bad.push(i + 2); return; }
      const logged = map.pnl ? LD.num(r[map.pnl]) : NaN, fee = map.fees ? LD.num(r[map.fees]) : NaN;
      fills.push({symbol: r[map.symbol], dir, q, p, t, logged, fee: isNaN(fee) ? 0 : Math.abs(fee), order: i, opensShort: /SHORT/.test(act)});
    });
    fills.sort((a, b) => a.t.ms - b.t.ms || a.order - b.order);
    const book = {}, trades = [];
    let orphan = 0;
    for (const f of fills) {
      const lots = book[f.symbol] = book[f.symbol] || [];
      let rem = f.q, matched = 0, cost = 0, first = null, firstDir = 0, fees = f.fee;
      while (rem > 1e-9 && lots.length && lots[0].dir !== f.dir) {
        const l = lots[0], m = Math.min(rem, l.q);
        matched += m; cost += m * l.p; fees += l.fee * m / l.q0; l.q -= m; rem -= m;
        if (!first) { first = l.t; firstDir = l.dir; }
        if (l.q <= 1e-9) lots.shift();
      }
      const hasLogged = !isNaN(f.logged);
      // In a log that records P&L, a plain SELL is an exit. If nothing is left to close, the opening fill is not in this file:
      // that is a missing entry, not a new short.
      const exitOnly = hasLogged && f.dir < 0 && !f.opensShort;
      if (!matched && exitOnly) {
        orphan++;
        trades.push({symbol: f.symbol, side: 1, qty: f.q, entryPrice: f.p, exitPrice: f.p, entryMs: f.t.ms, exitMs: f.t.ms, entryDate: f.t.date, exitDate: f.t.date,
          pnl: f.logged, pnlSource: 'logged', pricePnl: NaN, fees, signalMs: null, orphan: true});
        continue;
      }
      if (rem > 1e-9 && !exitOnly) lots.push({dir: f.dir, q: rem, q0: rem, p: f.p, t: f.t, fee: f.fee});
      if (matched) {
        const ep = cost / matched, pricePnl = firstDir * (f.p - ep) * matched;
        trades.push({symbol: f.symbol, side: firstDir, qty: matched, entryPrice: ep, exitPrice: f.p, entryMs: first.ms, exitMs: f.t.ms, entryDate: first.date, exitDate: f.t.date,
          pnl: hasLogged ? f.logged : pricePnl, pnlSource: hasLogged ? 'logged' : 'prices', pricePnl, fees, signalMs: null});
      }
    }
    let open = 0;
    for (const s in book) open += book[s].length;
    return {trades, bad, orphan, open};
  }

  function fromDaily(rows, map, mode) {
    const days = [], bad = [];
    rows.forEach((r, i) => {
      const t = LD.parseTime(r[map.date]), v = LD.num(r[mode === 'equity' ? map.equity : map.pnl]);
      if (!t || isNaN(v)) { bad.push(i + 2); return; }
      days.push({date: t.date, v});
    });
    days.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
    if (mode === 'daily_pnl') return {daily: days.map(d => ({date: d.date, pnl: d.v, ret: null})), bad, capital: null};
    const daily = [];
    for (let i = 1; i < days.length; i++) daily.push({date: days[i].date, pnl: days[i].v - days[i - 1].v, ret: days[i - 1].v ? days[i].v / days[i - 1].v - 1 : 0});
    return {daily, bad, capital: days.length ? days[0].v : null};
  }

  /** → {kind: 'trades'|'daily', mode, trades, daily, start, end, symbols, notes, hasFees, capital} */
  LD.buildDataset = function (parsed, mode, map) {
    const notes = [];
    let ds;
    if (mode === 'trades' || mode === 'fills') {
      const b = mode === 'trades' ? fromTrades(parsed.rows, map) : fromFills(parsed.rows, map);
      if (b.bad.length) notes.push(b.bad.length + ' rows could not be read and were left out (first: line ' + b.bad[0] + ').');
      if (b.open) notes.push(b.open + ' opening fills never closed in this file, so they are not counted as trades.');
      if (b.orphan) notes.push(b.orphan + ' closing fills had no opening fill in this file. Their logged P&L is counted, but their entry is unknown.');
      const exits = b.trades.map(t => t.exitDate).sort(), entries = b.trades.map(t => t.entryDate).sort();
      ds = {kind: 'trades', mode, trades: b.trades, start: entries[0] || null, end: exits[exits.length - 1] || null, hasFees: !!map.fees, capital: null,
        symbols: Array.from(new Set(b.trades.map(t => t.symbol))).sort(), bad: b.bad.length};
      const logged = b.trades.filter(t => t.pnlSource === 'logged' && !isNaN(t.pricePnl));
      if (logged.length) {
        const a = LD.stats.sum(logged.map(t => t.pnl)), p = LD.stats.sum(logged.map(t => t.pricePnl)), fees = LD.stats.sum(logged.map(t => t.fees));
        ds.logVsPrices = {logged: a, prices: p};
        const off = q => Math.abs(a - q) > 0.05 * Math.max(Math.abs(a), Math.abs(q), 1);
        // §131: a logged P&L may be net of the fees column (as checks/costs.js reads it when costs are included)
        if (off(p) && (!map.fees || off(p - fees)))
          notes.push('The logged P&L (' + LD.fmt.money(a) + ') does not match what the entry and exit prices imply (' + LD.fmt.money(p) + '). This report uses the logged figure. Find out why they differ before trusting either.');
      }
    } else {
      const b = fromDaily(parsed.rows, map, mode);
      if (b.bad.length) notes.push(b.bad.length + ' rows could not be read and were left out (first: line ' + b.bad[0] + ').');
      ds = {kind: 'daily', mode, trades: [], daily: b.daily, start: b.daily.length ? b.daily[0].date : null, end: b.daily.length ? b.daily[b.daily.length - 1].date : null,
        hasFees: false, capital: b.capital, symbols: [], bad: b.bad.length};
    }
    ds.notes = notes;
    return ds;
  };

  /** daily net P&L from trades, by exit date, with empty trading days filled in as zero */
  LD.dailyFromTrades = function (trades, assetClass) {
    const by = {};
    for (const t of trades) by[t.exitDate] = (by[t.exitDate] || 0) + t.net;
    const dates = Object.keys(by).sort();
    if (!dates.length) return [];
    const out = [], every = assetClass === 'crypto', last = LD.dayMs(dates[dates.length - 1]);
    for (let ms = LD.dayMs(dates[0]); ms <= last; ms += 86400000) {
      const iso = LD.isoDay(ms), wd = new Date(ms).getUTCDay();
      if (iso in by || every || (wd !== 0 && wd !== 6)) out.push({date: iso, pnl: by[iso] || 0, ret: null});
    }
    return out;
  };

  /** the most money the strategy had in the market at once: the stand-in for capital when none is given */
  LD.peakNotional = function (trades) {
    const ev = [];
    for (const t of trades) { const n = t.qty * t.entryPrice; ev.push([t.entryMs, n]); ev.push([t.exitMs + 1, -n]); }
    ev.sort((a, b) => a[0] - b[0]);
    let cur = 0, peak = 0;
    for (const e of ev) { cur += e[1]; if (cur > peak) peak = cur; }
    return peak;
  };

  LD.periodsPerYear = assetClass => assetClass === 'crypto' ? 365 : 252;

  const group = s => s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const money = x => {
    if (x === null || x === undefined || isNaN(x)) return 'n/a';
    const p = Math.abs(x).toFixed(2).split('.');
    return (x < 0 ? '−$' : '$') + group(p[0]) + '.' + p[1];
  };
  LD.fmt = {
    money,
    pct: (x, d) => x === null || x === undefined || isNaN(x) ? 'n/a' : (x * 100).toFixed(d === undefined ? 1 : d).replace('-', '−') + ' %',
    n: (x, d) => x === null || x === undefined || isNaN(x) ? 'n/a' : !isFinite(x) ? '∞' : Number(x).toFixed(d === undefined ? 2 : d).replace('-', '−'),
    int: x => x === null || x === undefined || isNaN(x) ? 'n/a' : !isFinite(x) ? '∞' : group(String(Math.round(x))),
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
