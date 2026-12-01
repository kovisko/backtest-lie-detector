/* Lie Detector: guessing what each column means. When a guess is not certain, the app shows the mapping screen. */
(function (G) {
  'use strict';
  const LD = G.LD = G.LD || {checks: {}};
  const norm = h => String(h).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  const NAMES = {
    symbol: ['symbol', 'ticker', 'instrument', 'asset', 'pair', 'market', 'contract'],
    side: ['side', 'direction', 'long_short', 'position'],
    qty: ['qty', 'quantity', 'size', 'shares', 'units', 'volume', 'amount', 'contracts'],
    entry_time: ['entry_time', 'open_time', 'entry_date', 'open_date', 'opened_at', 'entry_timestamp', 'entrytime', 'time_in', 'entered_at', 'buy_time'],
    exit_time: ['exit_time', 'close_time', 'exit_date', 'close_date', 'closed_at', 'exit_timestamp', 'exittime', 'time_out', 'exited_at', 'sell_time'],
    entry_price: ['entry_price', 'open_price', 'avg_entry_price', 'entryprice', 'price_in', 'buy_price', 'open_rate'],
    exit_price: ['exit_price', 'close_price', 'avg_exit_price', 'exitprice', 'price_out', 'sell_price', 'close_rate'],
    fees: ['fees', 'fee', 'commission', 'commissions', 'costs', 'cost'],
    pnl: ['pnl', 'p_l', 'profit', 'profit_abs', 'net_pnl', 'realized_pnl', 'realised_pnl', 'profit_loss', 'pl'],
    signal_time: ['signal_time', 'signal_at', 'signal_timestamp', 'signal_date'],
    action: ['action', 'type', 'order_side', 'transaction'],
    date: ['date', 'day', 'session', 'trade_date', 'timestamp', 'datetime'],
    time: ['time', 'clock', 'fill_time'],
    price: ['price', 'fill_price', 'avg_price', 'exec_price'],
    equity: ['equity', 'balance', 'nav', 'portfolio_value', 'account_value', 'value', 'net_liquidation'],
    close: ['close', 'adj_close', 'adjusted_close', 'adjclose', 'last', 'price'],
    open: ['open'], high: ['high'], low: ['low'],
  };
  const MODES = {
    trades: {need: ['symbol', 'side', 'qty', 'entry_time', 'exit_time', 'entry_price', 'exit_price'], may: ['fees', 'pnl', 'signal_time']},
    fills: {need: ['date', 'action', 'symbol', 'qty', 'price'], may: ['time', 'pnl', 'fees']},
    equity: {need: ['date', 'equity'], may: []},
    daily_pnl: {need: ['date', 'pnl'], may: []},
  };
  LD.MODES = MODES;
  LD.MODE_LABEL = {trades: 'One row per trade', fills: 'One row per fill (a buy or sell log)', equity: 'Daily account equity', daily_pnl: 'Daily profit or loss'};
  LD.FIELD_LABEL = {symbol: 'Symbol', side: 'Side (long or short)', qty: 'Quantity', entry_time: 'Entry time', exit_time: 'Exit time', entry_price: 'Entry price',
    exit_price: 'Exit price', fees: 'Fees', pnl: 'Profit or loss', signal_time: 'Signal time', action: 'Buy or sell', date: 'Date', time: 'Time', price: 'Fill price', equity: 'Account equity'};
  function matchField(header, field) {
    const hits = [];
    for (const h of header) if (NAMES[field].includes(norm(h))) hits.push(h);
    return hits;
  }
  /** → {mode, map, unsure: [fields]}. A non-empty unsure list means the app must show the mapping screen. */
  LD.detectColumns = function (header) {
    let best = null;
    for (const mode of ['trades', 'fills', 'daily_pnl', 'equity']) {
      const spec = MODES[mode], map = {}, unsure = [];
      let found = 0;
      for (const f of spec.need.concat(spec.may)) {
        const hits = matchField(header, f);
        if (hits.length) map[f] = hits[0];
        if (hits.length > 1) unsure.push(f);
        if (hits.length && spec.need.includes(f)) found++;
        if (!hits.length && spec.need.includes(f)) unsure.push(f);
      }
      const score = found / spec.need.length + spec.need.length / 100;
      if (!best || score > best.score) best = {mode, map, unsure, score};
    }
    return best;
  };
  /** one column of a benchmark or bar file. Missing → null. */
  LD.pickColumn = function (header, field) { const h = matchField(header, field); return h.length ? h[0] : null; };
})(typeof globalThis !== 'undefined' ? globalThis : this);
