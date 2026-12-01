/* Check 6: survivorship. When the universe was picked, and whether anything in it ever died. */
(function (G) {
  'use strict';
  const LD = G.LD = G.LD || {checks: {}};
  LD.checks.survivorship = {
    id: 'survivorship', title: 'Survivorship', core: false,
    run(ctx) {
      const f = LD.fmt, a = ctx.answers, syms = ctx.ds.symbols, list = ctx.delisted;
      const evidence = [['Universe picked', a.universe === 'before' ? 'before the test period' : a.universe === 'after' ? 'after the test period' : 'not answered'], ['Symbols traded', f.int(syms.length)]];
      let dead = null;
      if (list) { const s = new Set(list.map(x => String(x).trim().toUpperCase())); dead = syms.filter(x => s.has(String(x).toUpperCase())).length; evidence.push(['Traded symbols on your delisting list', f.int(dead)]); }
      const data = {dead};
      if (a.universe === 'after') return {status: 'FAIL', sentence: 'The symbols were picked after the test period, so the losers that died along the way were never in the test.', evidence, data};
      if (a.universe !== 'before') return {status: 'WARN', sentence: 'You did not say when the symbols were picked. If that was after the test period, the result is inflated.', evidence, data};
      if (list && dead === 0 && syms.length >= 5) return {status: 'WARN', sentence: 'Every one of the ' + f.int(syms.length) + ' symbols is still trading today. A real universe from that time would include some that died.', evidence, data};
      return {status: 'PASS', sentence: 'The symbols were picked before the test period started.', evidence, data};
    },
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
