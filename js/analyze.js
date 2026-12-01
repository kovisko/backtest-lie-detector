/* Lie Detector: runs the ten checks and decides the verdict. */
(function (G) {
  'use strict';
  const LD = G.LD = G.LD || {checks: {}};
  LD.CHECK_ORDER = ['costs', 'power', 'multiple_testing', 'benchmark', 'lookahead', 'survivorship', 'contamination', 'concentration', 'oos', 'luck'];
  LD.FOOTER = 'Analytics only. Not investment advice. Passing these checks does not mean a strategy will make money.';
  LD.VERDICTS = {
    LYING: {label: 'LIKELY LYING', line: 'At least one check that decides this verdict failed. Treat this backtest as false until that is fixed.'},
    UNPROVEN: {label: 'UNPROVEN', line: 'Nothing here proves it false, but this backtest has not earned your trust yet.'},
    SURVIVES: {label: 'SURVIVES BASIC CHECKS', line: 'It passed all ten checks. That means only that these ten lies were not found.'},
  };
  /** any FAIL among costs, contamination, look-ahead → LIKELY LYING. Any other FAIL or any WARN → UNPROVEN (v0.4, §132: a sample-size FAIL alone is no longer an accusation). */
  LD.overall = function (checks) {
    if (checks.some(c => c.core && c.status === 'FAIL')) return LD.VERDICTS.LYING;
    if (checks.some(c => c.status !== 'PASS')) return LD.VERDICTS.UNPROVEN;
    return LD.VERDICTS.SURVIVES;
  };
  /** §112 CONFIRM-LANE ENTRY BAR. A sweep candidate may enter the confirm lane only if its deflated Sharpe is at least 0.80 with N = every variant tried in the sweep, and it still beats QQQ
      with its single best year removed. Reading: the best calendar year is the strategy's own, by compounded return on the benchmark's calendar; that year's days go from both series; "beats" means
      a higher annualised Sharpe at rf 0 on the days left. An unanswered N or a missing benchmark is not eligible, never unknown. {eligible, dsr, N, bestYear, sharpeExBest, benchExBest, why} */
  LD.CONFIRM_BAR = 0.80;
  LD.confirmEligible = function (ctx, checks) {
    const S = LD.stats, mt = checks.find(c => c.id === 'multiple_testing').data || {}, no = (why, more) => Object.assign({eligible: false, dsr: mt.dsr === undefined ? null : mt.dsr, N: LD.num(ctx.answers.variants) >= 1 ? mt.N : null, bestYear: null, sharpeExBest: null, benchExBest: null, why}, more);
    if (!(LD.num(ctx.answers.variants) >= 1)) return no('the number of variants was not given');
    if (!(mt.dsr >= 0)) return no('there is no deflated Sharpe');
    if (!ctx.benchmark || !ctx.benchmark.length) return no('no benchmark was given');
    const al = LD.alignBenchmark(LD.bookDaily(ctx).daily, ctx.benchmark, ctx.capital), years = {};
    al.dates.forEach((d, i) => { const y = d.slice(0, 4); years[y] = (years[y] === undefined ? 1 : years[y]) * (1 + al.strat[i]); });
    const list = Object.keys(years).sort();
    if (list.length < 2) return no('the test covers fewer than two calendar years');
    const bestYear = list.reduce((a, y) => years[y] > years[a] ? y : a, list[0]), keep = al.dates.map(d => d.slice(0, 4) !== bestYear), ann = Math.sqrt(ctx.ppy);
    const sharpe = xs => { const v = xs.filter((_, i) => keep[i]), sd = S.sd(v); return sd > 0 ? S.mean(v) / sd * ann : NaN; };
    const sharpeExBest = sharpe(al.strat), benchExBest = sharpe(al.mkt), bar = mt.dsr >= LD.CONFIRM_BAR, beats = sharpeExBest > benchExBest;
    const why = bar && beats ? 'clears both parts of the bar' : (bar ? '' : 'deflated Sharpe is below ' + LD.CONFIRM_BAR.toFixed(2)) + (!bar && !beats ? ' and ' : '') + (beats ? '' : 'it does not beat the benchmark with ' + bestYear + ' removed');
    return {eligible: bar && beats, dsr: mt.dsr, N: mt.N, bestYear, sharpeExBest, benchExBest, why};
  };
  /** v0.4 (§132): a curve that is the benchmark (beta within 0.05 of 1, R² ≥ 0.98, alpha at most 1 % a year) claims no edge, so it is UNPROVEN whatever else fails, and the headline
      says so. Alpha by size, not by its t-stat: an exact copy's t-stat is rounding noise. */
  LD.isBenchmarkCopy = function (checks, ppy) {
    const d = (checks.find(c => c.id === 'benchmark') || {}).data || {};
    return d.r2 >= 0.98 && Math.abs(d.beta - 1) <= 0.05 && d.alpha * ppy <= 0.01;
  };
  /** the sentences under the verdict. Under SURVIVES, a position size that is not given, or above LD.IMPACT_PCT % of the daily volume, adds that impact was not checked: the file cannot show it. */
  LD.IMPACT_PCT = 1;
  LD.verdictSay = function (verdict, answers, checks) {
    const size = LD.num(answers.sizeOfVolume);
    const say = [verdict === LD.VERDICTS.UNPROVEN && LD.isBenchmarkCopy(checks, LD.periodsPerYear(answers.assetClass)) ? 'This is the benchmark, not a strategy: there is no edge to judge.' : verdict.line];
    if (verdict === LD.VERDICTS.SURVIVES && !(size >= 0 && size <= LD.IMPACT_PCT)) say.push('Market impact was not checked.');
    return say;
  };
  LD.defaultAnswers = () => ({assetClass: 'us_equity', costsIncluded: '', dataSource: '', universe: '', variants: '', isEnd: '', oosStart: '', usesLlm: '', llmModel: '', capital: '', turnoverPerYear: '', sharpeVarianceAnnual: '', sizeOfVolume: ''});
  /** input: {text | parsed, mode?, map?, answers, benchmarkText?, barsText?, delistedText?, costs?, prices?, luck?}. prices: a full table for headless runs; luck: {sims, resamples, block, seed}. */
  LD.analyze = function (input) {
    const answers = Object.assign(LD.defaultAnswers(), input.answers || {});
    const parsed = input.parsed || LD.parseCsv(input.text);
    const det = input.mode ? {mode: input.mode, map: input.map} : LD.detectColumns(parsed.header);
    const ds = LD.buildDataset(parsed, det.mode, det.map);
    if ((ds.kind === 'trades' && !ds.trades.length) || (ds.kind === 'daily' && !ds.daily.length)) throw new Error('No usable rows were found. Check the column mapping.');
    const asReported = ds.kind === 'trades' ? ds.trades.map(t => t.pnl) : ds.daily.map(d => d.pnl);
    const givenCap = LD.num(answers.capital);
    const capital = givenCap > 0 ? givenCap : ds.capital > 0 ? ds.capital : ds.kind === 'trades' ? LD.peakNotional(ds.trades) : NaN;
    const ctx = {ds, answers, costs: Object.assign({}, LD.COST_DEFAULTS[answers.assetClass] || LD.COST_DEFAULTS.other, input.costs || {}), ppy: LD.periodsPerYear(answers.assetClass), capital,
      capitalInferred: !(givenCap > 0) && !(ds.capital > 0), benchmark: input.benchmarkText ? LD.parseBenchmark(input.benchmarkText) : null, bars: input.barsText ? LD.parseBars(input.barsText) : null,
      delisted: input.delistedText ? String(input.delistedText).split(/[\s,;]+/).filter(Boolean) : null, prices: input.prices || null, luck: input.luck || null};
    const notes = ds.notes.slice();
    if (input.benchmarkText && !ctx.benchmark) notes.push('The benchmark file needs a date column and a close column, so it was ignored.');
    if (input.barsText && !ctx.bars) notes.push('The bar file needs date, high, low and close columns, so it was ignored.');
    const checks = LD.CHECK_ORDER.map(id => { const c = LD.checks[id]; return Object.assign({id, title: c.title, core: c.core}, c.run(ctx)); });
    const p = LD.stats.profitFactor(asReported), byDay = {};
    if (ds.kind === 'trades') for (const t of ds.trades) byDay[t.exitDate] = (byDay[t.exitDate] || 0) + t.pnl;
    const dailyPf = LD.stats.profitFactor(ds.kind === 'trades' ? Object.keys(byDay).map(k => byDay[k]) : asReported);
    const summary = {kind: ds.kind, mode: ds.mode, n: asReported.length, start: ds.start, end: ds.end, reportedNet: LD.stats.sum(asReported), pf: p.pf, gp: p.gp, gl: p.gl, dailyPf: dailyPf.pf,
      netAfterFloor: LD.stats.sum(ctx.daily.map(d => d.pnl)), symbols: ds.symbols.length, dataSource: answers.dataSource};
    const verdict = LD.isBenchmarkCopy(checks, ctx.ppy) ? LD.VERDICTS.UNPROVEN : LD.overall(checks);
    return {verdict, say: LD.verdictSay(verdict, answers, checks), checks, summary, notes, answers, confirm: LD.confirmEligible(ctx, checks)};
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
