/* Check 7: LLM contamination. A model cannot be tested on a period it may have read about in training. */
(function (G) {
  'use strict';
  const LD = G.LD = G.LD || {checks: {}};
  const key = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  LD.findModel = function (name) {
    const k = key(name), t = LD.MODEL_CUTOFFS;
    if (!k || !t) return null;
    return t.models.find(m => key(m.name) === k || key(m.id) === k) || null;
  };
  /** a cutoff stated as a month counts through that month's last day, the harsher reading */
  LD.cutoffEnd = function (c) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(c)) return c;
    const p = c.split('-');
    return LD.isoDay(Date.UTC(+p[0], +p[1], 0));
  };
  LD.checks.contamination = {
    id: 'contamination', title: 'LLM contamination', core: true,
    run(ctx) {
      const a = ctx.answers, ds = ctx.ds, f = LD.fmt;
      if (a.usesLlm === 'no') return {status: 'PASS', sentence: 'The strategy uses no language model, so this does not apply.', evidence: [['Uses an LLM', 'no']], data: {}};
      if (a.usesLlm !== 'yes') return {status: 'WARN', sentence: 'You did not say whether the strategy uses a language model.', evidence: [['Uses an LLM', 'not answered']], data: {}};
      const m = LD.findModel(a.llmModel), evidence = [['Model', a.llmModel || 'not named'], ['Test period', ds.start + ' to ' + ds.end]];
      if (!m) return {status: 'WARN', sentence: 'The cutoff for this model is not in our table, so the test period could not be checked against it.', evidence, data: {}};
      const end = LD.cutoffEnd(m.cutoff);
      evidence.push(['Training cutoff', m.cutoff_text], ['Source', m.source]);
      const data = {cutoff: end};
      if (ds.end <= end) return {status: 'FAIL', sentence: 'The whole test period ends before ' + m.name + "'s training cutoff (" + m.cutoff_text + '). The model may already know what happened next.', evidence, data};
      if (ds.start <= end) {
        const span = LD.dayMs(ds.end) - LD.dayMs(ds.start), seen = (LD.dayMs(end) - LD.dayMs(ds.start)) / span;
        data.seen = seen;
        return {status: 'WARN', sentence: f.pct(seen, 0) + ' of the test period falls before ' + m.name + "'s training cutoff (" + m.cutoff_text + '). Only the part after it is a clean test.', evidence, data};
      }
      return {status: 'PASS', sentence: 'The whole test period comes after ' + m.name + "'s training cutoff (" + m.cutoff_text + ').', evidence, data};
    },
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
