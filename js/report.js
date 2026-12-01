/* Lie Detector: the report. Pure strings, so it renders the same in the browser and headless. Everything from a file is escaped. */
(function (G) {
  'use strict';
  const LD = G.LD = G.LD || {checks: {}};
  const esc = x => String(x === undefined || x === null ? '' : x).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c])).replace(/−\$/g, '−\u2060$');   // a word joiner keeps "−$7.30" on one line
  LD.esc = esc;
  function seedOf(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function rng(seed) { let a = seed; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  /** one pen trace. PASS is a calm line, WARN trembles, FAIL throws the needle. Same check, same trace, every time. */
  LD.tracePath = function (id, status) {
    const r = rng(seedOf(id)), W = 600, mid = 30, step = 6, spikeAt = 340 + Math.floor(r() * 160), pts = [];
    for (let x = 0; x <= W; x += step) {
      const calm = Math.sin(x / 37) * 1.4 + (r() - 0.5) * 1.6;
      let y = calm;
      if (status === 'WARN') y = calm * 1.5 + (r() - 0.5) * 11 * (0.5 + 0.5 * Math.sin(x / 90));
      if (status === 'FAIL') {
        const d = Math.abs(x - spikeAt);
        if (d <= 36) { const sign = (x / step) % 2 ? 1 : -1; y = sign * (28 - d * 0.62) + (r() - 0.5) * 2; } else y = calm * 1.4;
      }
      pts.push(x + ' ' + (mid + Math.max(-29, Math.min(29, y))).toFixed(1));
    }
    return 'M' + pts.join('L');
  };
  const WORD = {PASS: 'Pass', WARN: 'Warning', FAIL: 'Fail'};
  function channel(c, i, h) {
    return '<section class="ch s-' + c.status.toLowerCase() + '">' +
      '<div class="pen"><span class="no">' + (i + 1) + '</span>' +
      '<svg viewBox="0 0 600 60" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path d="' + LD.tracePath(c.id, c.status) + '"/></svg></div>' +
      '<div class="read"><' + h + ' class="ct">' + esc(c.title) + '</' + h + '><p class="st">' + WORD[c.status] + (c.core ? '' : '') + '</p></div>' +
      '<p class="say">' + esc(c.sentence) + '</p>' +
      '<dl>' + c.evidence.map(e => '<div><dt>' + esc(e[0]) + '</dt><dd>' + esc(e[1]) + '</dd></div>').join('') + '</dl></section>';
  }
  /** the report body, without the page around it. opt.level is the verdict's heading level: 1 on its own page, 2 or 3 inside another page, so the outline stays in order. */
  LD.renderReport = function (res, opt) {
    const lv = (opt && opt.level) || 1, H = 'h' + lv, H2 = 'h' + (lv + 1), s = res.summary, f = LD.fmt, cls = res.verdict === LD.VERDICTS.LYING ? 'lying' : res.verdict === LD.VERDICTS.UNPROVEN ? 'unproven' : 'survives';
    const what = s.kind === 'trades' ? f.int(s.n) + ' trades in ' + f.int(s.symbols) + (s.symbols === 1 ? ' symbol' : ' symbols') : f.int(s.n) + ' days';
    const fig = [['Result in your file', f.money(s.reportedNet)], ['After the cost floor', f.money(s.netAfterFloor)], [s.kind === 'trades' ? 'Profit factor by trade' : 'Profit factor by day', f.n(s.pf, 3)]];
    if (s.kind === 'trades') fig.push(['Profit factor by day', f.n(s.dailyPf, 3)]);
    return '<article class="report v-' + cls + '">' +
      '<header class="hero"><p class="case">' + esc(what) + ', ' + esc(s.start) + ' to ' + esc(s.end) + (s.dataSource ? ', data from ' + esc(s.dataSource) : '') + '</p>' +
      '<' + H + ' class="verdict" tabindex="-1">' + esc(res.verdict.label) + '</' + H + '>' + (res.say || [res.verdict.line]).map(x => '<p class="line">' + esc(x) + '</p>').join('') +
      '<dl class="fig">' + fig.map(x => '<div><dt>' + esc(x[0]) + '</dt><dd>' + esc(x[1]) + '</dd></div>').join('') + '</dl></header>' +
      '<div class="strip">' + res.checks.map((c, i) => channel(c, i, H2)).join('') + '</div>' +
      (res.notes.length ? '<section class="notes"><' + H2 + ' class="nt">About your data</' + H2 + '><ul>' + res.notes.map(n => '<li>' + esc(n) + '</li>').join('') + '</ul></section>' : '') +
      '<section class="notes"><' + H2 + ' class="nt">How the verdict works</' + H2 + '><p>A fail on costs, look-ahead or LLM contamination makes it likely lying: each is evidence of a problem. A sample too small to tell from zero, any other fail, or any warning leaves it unproven. A check that could not run counts as a warning, never a pass.</p></section>' +
      '<section class="notes"><' + H2 + ' class="nt">What this tool cannot see</' + H2 + '><ul><li>Market impact: what your own orders do to the price. The file does not show trade size against the stock\'s volume, so the cost floor covers only commission and spread.</li>' +
      '<li>Days left out of the file. If the worst days were dropped or swapped for ordinary ones, a self-consistent file shows no trace of them.</li></ul></section>' +
      '<footer class="legal">' + esc(LD.FOOTER) + '</footer></article>';
  };
  /** a complete HTML file: one document, its own styles, no scripts, nothing to load. opt: {level, title, intro}. intro is trusted HTML set above the report, never text from a file. */
  LD.reportDocument = function (res, opt) {
    const o = opt || {};
    return '<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
      '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'">' +
      '<title>' + esc(o.title || 'Backtest report: ' + res.verdict.label) + '</title><style>' + LD.REPORT_CSS + '</style></head><body class="paper"><main>' + (o.intro || '') + LD.renderReport(res, o) + '</main></body></html>\n';
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
