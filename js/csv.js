/* Lie Detector: CSV reading, and turning text cells into numbers and dates. */
(function (G) {
  'use strict';
  const LD = G.LD = G.LD || {checks: {}};
  function sniff(line) {
    let best = ',', n = -1;
    for (const d of [',', ';', '\t']) { const k = line.split(d).length; if (k > n) { n = k; best = d; } }
    return best;
  }
  /** RFC 4180 reader: quotes, doubled quotes, CRLF, a BOM, and comma, semicolon or tab separators */
  LD.parseCsv = function (text) {
    text = String(text).replace(/^﻿/, '');
    const delim = sniff(text.split(/\r?\n/, 1)[0] || '');
    const rows = [];
    let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c;
      } else if (c === '"') q = true;
      else if (c === delim) { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); cell = '';
        if (row.length > 1 || row[0].trim() !== '') rows.push(row);
        row = [];
      } else cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); if (row.length > 1 || row[0].trim() !== '') rows.push(row); }
    if (!rows.length) return {header: [], rows: []};
    const header = rows[0].map(h => h.trim());
    return {header, rows: rows.slice(1).map(r => { const o = {}; header.forEach((h, i) => { o[h] = (r[i] === undefined ? '' : r[i]).trim(); }); return o; })};
  };
  /** "$1,234.50", "(12.5)", "1 000" → a number. Anything else → NaN. */
  LD.num = function (s) {
    if (typeof s === 'number') return s;
    let t = String(s === undefined || s === null ? '' : s).trim();
    if (!t) return NaN;
    const neg = /^\(.*\)$/.test(t);
    t = t.replace(/[()$€£\s,]/g, '').replace(/^−/, '-');
    if (!/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(t)) return NaN;
    return neg ? -Number(t) : Number(t);
  };
  const pad = n => (n < 10 ? '0' : '') + n;
  /** "2026-05-28", "2026-05-28 10:00:38", "2026-05-28T10:00:38Z", "5/28/2026" → {date, ms, hasTime}. Bad → null. */
  LD.parseTime = function (s, timeCell) {
    const t = String(s === undefined || s === null ? '' : s).trim();
    let y, mo, d, rest = '';
    let m = t.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T ](.*))?$/);
    if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; rest = m[4] || ''; } else {
      m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[T ](.*))?$/);
      if (!m) return null;
      mo = +m[1]; d = +m[2]; y = +m[3]; rest = m[4] || '';
    }
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    const clock = (timeCell ? String(timeCell).trim() : rest).match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?/);
    const ms = Date.UTC(y, mo - 1, d, clock ? +clock[1] : 0, clock ? +clock[2] : 0, clock && clock[3] ? +clock[3] : 0);
    return {date: y + '-' + pad(mo) + '-' + pad(d), ms, hasTime: !!clock};
  };
  LD.dayMs = iso => { const p = iso.split('-'); return Date.UTC(+p[0], +p[1] - 1, +p[2]); };
  LD.isoDay = ms => { const x = new Date(ms); return x.getUTCFullYear() + '-' + pad(x.getUTCMonth() + 1) + '-' + pad(x.getUTCDate()); };
})(typeof globalThis !== 'undefined' ? globalThis : this);
