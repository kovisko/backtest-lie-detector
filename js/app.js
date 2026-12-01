/* Lie Detector: the page. Reads local files with FileReader. There is no network code here, and the page's CSP forbids any. */
(function () {
  'use strict';
  const LD = window.LD, $ = id => document.getElementById(id);
  const st = {primary: null, bench: '', bars: '', result: null, name: 'report'};
  const ANSWERS = ['assetClass', 'costsIncluded', 'dataSource', 'universe', 'variants', 'capital', 'isEnd', 'oosStart', 'usesLlm', 'llmModel', 'turnoverPerYear', 'sharpeVarianceAnnual', 'sizeOfVolume'];
  const readFile = file => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(new Error('This file could not be read: ' + file.name)); r.readAsText(file); });
  function option(sel, value, text) { const o = document.createElement('option'); o.value = value; o.textContent = text; sel.appendChild(o); return o; }
  /** an error that knows which field to send the keyboard to */
  const problem = (message, field) => Object.assign(new Error(message), {field});
  function setCosts() {
    const c = LD.COST_DEFAULTS[$('a_assetClass').value] || LD.COST_DEFAULTS.other;
    $('c_perUnit').value = c.perUnit; $('c_halfSpreadBps').value = c.halfSpreadBps;
  }
  function drawMapping() {
    const p = st.primary, mode = $('m_mode').value, spec = LD.MODES[mode], box = $('m_fields');
    box.textContent = '';
    for (const field of spec.need.concat(spec.may)) {
      const label = document.createElement('label'), sel = document.createElement('select');
      label.textContent = LD.FIELD_LABEL[field] + (spec.need.includes(field) ? '' : ' (optional)');
      sel.dataset.field = field;
      option(sel, '', 'Not in this file');
      p.parsed.header.forEach(h => option(sel, h, h));
      if (p.map[field] && p.parsed.header.includes(p.map[field])) sel.value = p.map[field];
      sel.addEventListener('change', () => { p.map[field] = sel.value; if (!sel.value) delete p.map[field]; });
      label.appendChild(sel);
      box.appendChild(label);
    }
  }
  function loadPrimary(text, name) {
    const parsed = LD.parseCsv(text);
    if (!parsed.header.length || !parsed.rows.length) throw problem('This file has no data rows. Choose a CSV with a header row.', $('f_primary'));
    const det = LD.detectColumns(parsed.header);
    st.primary = {parsed, mode: det.mode, map: det.map};
    st.name = name.replace(/\.[^.]+$/, '');
    $('m_mode').value = det.mode;
    drawMapping();
    const sure = !det.unsure.length;
    $('mapping').hidden = sure;
    $('found').textContent = parsed.rows.length + ' rows found. ' + (sure ? 'Read as: ' + LD.MODE_LABEL[det.mode].toLowerCase() + '.' : 'Some columns were unclear, so please check them below.');
  }
  function answers() {
    const a = {};
    for (const k of ANSWERS) a[k] = $('a_' + k).value;
    if (a.usesLlm !== 'yes') a.llmModel = '';
    return a;
  }
  function show(res) {
    st.result = res;
    $('report').innerHTML = LD.renderReport(res);
    $('intake').hidden = true;
    $('tools').hidden = false;
    document.documentElement.dataset.state = 'done';
    document.title = res.verdict.label + ': Backtest Lie Detector';
    window.scrollTo(0, 0);
    document.querySelector('#report .verdict').focus({preventScroll: true});
  }
  function run(costOverride) {
    const p = st.primary;
    if (!p) throw problem('Choose a results file first.', $('f_primary'));
    const spec = LD.MODES[$('m_mode').value], missing = spec.need.filter(f => !p.map[f]);
    if (missing.length) { $('mapping').hidden = false; throw problem('Tell us which column holds: ' + missing.map(f => LD.FIELD_LABEL[f].toLowerCase()).join(', ') + '.', document.querySelector('#m_fields select[data-field="' + missing[0] + '"]')); }
    show(LD.analyze({parsed: p.parsed, mode: $('m_mode').value, map: p.map, answers: answers(), benchmarkText: st.bench, barsText: st.bars, delistedText: $('a_delisted').value,
      costs: costOverride || {perUnit: LD.num($('c_perUnit').value) || 0, halfSpreadBps: LD.num($('c_halfSpreadBps').value) || 0}}));
  }
  function clearProblem() { $('err').textContent = ''; document.querySelectorAll('[aria-invalid]').forEach(el => { el.removeAttribute('aria-invalid'); el.removeAttribute('aria-errormessage'); }); }
  const guard = fn => {
    try { clearProblem(); fn(); } catch (e) {
      $('err').textContent = e.message;
      if (e.field) { e.field.setAttribute('aria-invalid', 'true'); e.field.setAttribute('aria-errormessage', 'err'); e.field.focus(); }
    }
  };
  function runSample() {
    loadPrimary(LD.SAMPLE.csv, 'sample');
    for (const k in LD.SAMPLE.answers) { const el = $('a_' + k); if (el) el.value = LD.SAMPLE.answers[k]; }
    setCosts();
    run();
  }
  function init() {
    for (const m in LD.MODES) option($('m_mode'), m, LD.MODE_LABEL[m]);
    option($('a_llmModel'), '', 'Not in the list');
    for (const m of LD.MODEL_CUTOFFS.models) option($('a_llmModel'), m.name, m.vendor + ' ' + m.name.replace(/^(Claude|GPT|Gemini|Llama) ?/, x => x));
    setCosts();
    $('a_assetClass').addEventListener('change', setCosts);
    $('a_usesLlm').addEventListener('change', () => { $('l_model').hidden = $('a_usesLlm').value !== 'yes'; });
    $('m_mode').addEventListener('change', () => { if (st.primary) drawMapping(); });
    $('f_primary').addEventListener('change', e => { const f = e.target.files[0]; if (f) readFile(f).then(t => guard(() => loadPrimary(t, f.name)), err => { $('err').textContent = err.message; }); });
    $('f_bench').addEventListener('change', e => { const f = e.target.files[0]; if (f) readFile(f).then(t => { st.bench = t; }, err => { $('err').textContent = err.message; }); });
    $('f_bars').addEventListener('change', e => { const f = e.target.files[0]; if (f) readFile(f).then(t => { st.bars = t; }, err => { $('err').textContent = err.message; }); });
    $('form').addEventListener('submit', e => { e.preventDefault(); guard(() => run()); });
    $('sample').addEventListener('click', () => guard(runSample));
    $('dl_pdf').addEventListener('click', () => window.print());
    $('dl_html').addEventListener('click', () => {
      const url = URL.createObjectURL(new Blob([LD.reportDocument(st.result)], {type: 'text/html'})), a = document.createElement('a');
      a.href = url; a.download = st.name + '_lie_detector_report.html'; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
    $('again').addEventListener('click', () => {
      $('report').textContent = ''; $('tools').hidden = true; $('intake').hidden = false;
      delete document.documentElement.dataset.state;
      document.title = 'Backtest Lie Detector';
      window.scrollTo(0, 0);
      $('f_primary').focus({preventScroll: true});
    });
    if (location.hash === '#sample') guard(runSample);
  }
  init();
})();
