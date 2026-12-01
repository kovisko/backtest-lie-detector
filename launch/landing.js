/* The landing page's demo. It runs the same checks as the app, in this page, on the synthetic fixtures in demo_data.generated.js. No network code here, and the page's CSP forbids any. */
(function () {
  'use strict';
  const LD = window.LD, $ = id => document.getElementById(id);
  /** the hero's pen: calm, then one throw of the needle. Decoration only, hidden from screen readers. */
  function needle() {
    $('needle').innerHTML = '<svg viewBox="0 0 600 60" preserveAspectRatio="none" focusable="false"><path d="' + LD.tracePath('needle', 'FAIL') + '"/></svg>';
  }
  function input(d) {
    const x = {text: d.csv, answers: d.answers};
    if (d.bars) x.barsText = d.bars;
    if (d.benchmark) x.benchmarkText = d.benchmark;
    if (d.delisted) x.delistedText = d.delisted;
    return x;
  }
  function run(d, button) {
    const status = $('demo-status'), out = $('demo-out');
    document.querySelectorAll('#demos button').forEach(b => b.removeAttribute('aria-current'));
    button.setAttribute('aria-current', 'true');
    status.textContent = 'Running the ten checks on "' + d.title + '".';
    out.textContent = '';
    setTimeout(() => {
      const r = LD.analyze(input(d));
      const caught = d.check ? r.checks.find(c => c.id === d.check) : null;
      const note = d.check ? 'Planted lie: ' + d.title.toLowerCase() + '. The ' + caught.title + ' check says ' + caught.status.toLowerCase() + '.' : 'Nothing was planted in this file, and the report still does not call it good. It is a random walk.';
      out.innerHTML = '<p class="demo-note"></p>' + LD.renderReport(r, {level: 3});
      out.querySelector('.demo-note').textContent = note + ' This file is made up. It is not a real result.';
      status.textContent = 'Done. Verdict: ' + r.verdict.label.toLowerCase() + '.';
      out.querySelector('.verdict').focus();
    }, 30);
  }
  function init() {
    const list = $('demos');
    LD.DEMOS.forEach(d => {
      const li = document.createElement('li'), b = document.createElement('button'), t = document.createElement('strong'), p = document.createElement('span');
      b.type = 'button';
      t.textContent = d.title;
      p.textContent = d.planted;
      b.append(t, p);
      b.addEventListener('click', () => run(d, b));
      li.appendChild(b);
      list.appendChild(li);
      if (location.hash === '#demo-' + d.id) run(d, b);
    });
    needle();
  }
  init();
})();
