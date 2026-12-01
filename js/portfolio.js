/* Lie Detector: the portfolio view of a trade list (spec amendment v0.1, A1). Do positions overlap, and what did the book make each day?
   A day has two slots: 2i is the open of day i, 2i + 1 its close. A trade starts and ends on a slot, so open-to-close and overnight trades stay what they are. */
(function (G) {
  'use strict';
  const LD = G.LD = G.LD || {checks: {}};
  const NOON = 12 * 3600000, DAY = 86400000;

  /** true if any two trades are open at once. A trade that exits exactly when the next enters does not overlap it. */
  LD.overlaps = function (trades) {
    const s = trades.slice().sort((a, b) => a.entryMs - b.entryMs);
    let end = -Infinity;
    for (const t of s) {
      if (t.entryMs < end) return true;
      if (t.exitMs > end) end = t.exitMs;
    }
    return false;
  };

  function finish(dates, open, close, hasOpen) {
    const index = {};
    dates.forEach((d, i) => { index[d] = i; });
    for (const s in close) {
      const c = close[s], o = open[s];
      for (let i = 0; i < c.length; i++) {
        const prev = i ? c[i - 1] : NaN;
        if (isNaN(c[i])) c[i] = prev;                       // a day with no print stays at the last close
        if (isNaN(o[i])) o[i] = isNaN(prev) ? c[i] : prev;  // with no open, the last close stands in for it
      }
    }
    return {dates, index, open, close, hasOpen};
  }

  /** a dense price table from a bars file, or {grid: null, reason} when the file does not cover every traded name on every day */
  LD.gridFromBars = function (bars, trades, start, end) {
    if (!bars) return {grid: null, reason: 'No bar file was given.'};
    const rows = {}, seen = {};
    for (const k in bars) {
      const cut = k.lastIndexOf('|'), s = k.slice(0, cut), d = k.slice(cut + 1);
      if (d < start || d > end) continue;
      seen[d] = 1;
      (rows[s] = rows[s] || []).push([d, bars[k]]);
    }
    const dates = Object.keys(seen).sort();
    let weekdays = 0;
    for (let ms = LD.dayMs(start); ms <= LD.dayMs(end); ms += DAY) { const w = new Date(ms).getUTCDay(); if (w !== 0 && w !== 6) weekdays++; }
    if (dates.length < 0.9 * weekdays) return {grid: null, reason: 'The bar file has ' + dates.length + ' days for a span of about ' + weekdays + '. This check needs every trading day.'};
    const shared = rows['*'] || null, index = {};
    dates.forEach((d, i) => { index[d] = i; });
    const open = {}, close = {};
    let hasOpen = false;
    const names = Array.from(new Set(trades.map(t => t.symbol)));
    for (const s of names) {
      const r = rows[s] || shared;
      if (!r) return {grid: null, reason: 'The bar file has no rows for ' + s + '.'};
      const c = new Float64Array(dates.length).fill(NaN), o = new Float64Array(dates.length).fill(NaN);
      let lo = Infinity, hi = -1;
      for (const x of r) {
        const i = index[x[0]];
        c[i] = x[1].close;
        if (x[1].open > 0) { o[i] = x[1].open; hasOpen = true; }
        if (i < lo) lo = i;
        if (i > hi) hi = i;
      }
      if (r.length < 0.95 * (hi - lo + 1)) return {grid: null, reason: 'The bar file covers only ' + r.length + ' of ' + (hi - lo + 1) + ' days for ' + s + '. This check needs every trading day.'};
      close[s] = c; open[s] = o;
    }
    return {grid: finish(dates, open, close, hasOpen), reason: ''};
  };

  /** the same table from {dates, symbols, open: [[...]], close: [[...]]}, one row per symbol, null for no print. For headless runs too big for a CSV. */
  LD.gridFromMatrix = function (m, trades, start, end) {
    const lo = m.dates.findIndex(d => d >= start);
    let hi = m.dates.length - 1;
    while (hi >= 0 && m.dates[hi] > end) hi--;
    if (lo < 0 || hi < lo) return {grid: null, reason: 'The price table does not cover these dates.'};
    const dates = m.dates.slice(lo, hi + 1), pos = {}, open = {}, close = {};
    m.symbols.forEach((s, i) => { pos[s] = i; });
    for (const s of new Set(trades.map(t => t.symbol))) {
      if (!(s in pos)) return {grid: null, reason: 'The price table has no rows for ' + s + '.'};
      const c = new Float64Array(dates.length), o = new Float64Array(dates.length), mc = m.close[pos[s]], mo = m.open[pos[s]];
      for (let i = 0; i < dates.length; i++) { const a = mc[lo + i], b = mo[lo + i]; c[i] = a === null ? NaN : a; o[i] = b === null ? NaN : b; }
      close[s] = c; open[s] = o;
    }
    return {grid: finish(dates, open, close, true), reason: ''};
  };

  /** built once per run */
  LD.gridFor = function (ctx) {
    if (ctx._grid) return ctx._grid;
    const trades = ctx.ds.trades;
    ctx._grid = ctx.prices ? LD.gridFromMatrix(ctx.prices, trades, ctx.ds.start, ctx.ds.end) : LD.gridFromBars(ctx.bars, trades, ctx.ds.start, ctx.ds.end);
    return ctx._grid;
  };

  /** the slot of a moment: the first trading day on or after it, open before noon and close after */
  LD.slotOf = function (grid, ms, date) {
    let i = grid.index[date];
    if (i === undefined) { i = grid.dates.findIndex(d => d >= date); if (i < 0) i = grid.dates.length - 1; }
    return 2 * i + (((ms % DAY) + DAY) % DAY >= NOON ? 1 : 0);
  };

  /** the book's net P&L each day, marked at the close. Costs land half on entry day, half on exit day. The total equals the sum of t.net. */
  LD.markToMarket = function (trades, grid) {
    const pnl = new Float64Array(grid.dates.length);
    for (const t of trades) {
      const a = LD.slotOf(grid, t.entryMs, t.entryDate) >> 1, b = LD.slotOf(grid, t.exitMs, t.exitDate) >> 1;
      if (isNaN(t.pricePnl)) { pnl[b] += t.net; continue; }
      const q = t.side * t.qty, c = grid.close[t.symbol], rest = (t.net - t.pricePnl) / 2;
      if (a === b) pnl[a] += t.pricePnl;
      else {
        pnl[a] += q * (c[a] - t.entryPrice);
        for (let d = a + 1; d < b; d++) pnl[d] += q * (c[d] - c[d - 1]);
        pnl[b] += q * (t.exitPrice - c[b - 1]);
      }
      pnl[a] += rest;
      pnl[b] += rest;
    }
    return pnl;
  };

  /** dollars a day → returns on the running equity. Dividing by starting capital would overstate every day of a book that has grown.
      With no capital figure the dollars stay dollars: a Sharpe is unchanged by a fixed scale. */
  LD.returnsOnEquity = function (pnl, capital, out) {
    const r = out || new Float64Array(pnl.length);
    if (!(capital > 0)) { for (let i = 0; i < pnl.length; i++) r[i] = pnl[i]; return r; }
    const floor = capital * 0.01;
    let e = capital;
    for (let i = 0; i < pnl.length; i++) { r[i] = pnl[i] / e; e += pnl[i]; if (e < floor) e = floor; }
    return r;
  };

  /** A1. {overlap, basis, series}. basis 'marked' is the book at the close each day. Without full prices the fallback is 'exit_day':
      trades clustered by the day they closed. Either way an overlapping book is counted in days, never in trades. */
  LD.portfolioDaily = function (ctx) {
    if (ctx._port) return ctx._port;
    const trades = ctx.ds.trades, overlap = LD.overlaps(trades), g = trades.length ? LD.gridFor(ctx) : {grid: null, reason: ''};
    const series = g.grid ? Array.from(LD.markToMarket(trades, g.grid)) : null;
    ctx._port = {overlap, basis: series ? 'marked' : 'exit_day', series: series || (ctx.daily || []).map(d => d.pnl), marked: series, reason: g.reason};
    return ctx._port;
  };

  /** §111 ruling 3. The days that the deflated Sharpe, the benchmark and the look-ahead Sharpe read. When positions overlap and full prices exist, that is the whole book marked at the close,
      every day included, as returns on running equity. Exit-day P&L overstates an overlapping book. Everything else keeps ctx.daily. {daily, basis, marked} */
  LD.bookDaily = function (ctx) {
    if (ctx._book) return ctx._book;
    const port = ctx.ds.kind === 'trades' ? LD.portfolioDaily(ctx) : null;
    if (!port || !port.overlap || !port.marked) return (ctx._book = {daily: ctx.daily, basis: port ? (port.overlap ? 'exit_day' : 'trades') : 'daily', marked: false});
    const r = ctx.capital > 0 ? LD.returnsOnEquity(port.marked, ctx.capital) : null, dates = LD.gridFor(ctx).grid.dates;
    return (ctx._book = {daily: dates.map((date, i) => ({date, pnl: port.marked[i], ret: r ? r[i] : null})), basis: 'marked', marked: true});
  };
  LD.COUNTED_MARKED = 'every day of the whole book, marked at the close, because positions overlap';
})(typeof globalThis !== 'undefined' ? globalThis : this);
