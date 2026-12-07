// Epidemic curves (source country or world) and paired effects.
for (const id of ['epi_absolute_BuenosAires', 'epi_absolute_Adelaide', 'epi_absolute_Akita', 'epi_absolute_Munich', 'epi_absolute_Nairobi', 'epi_absolute_StLouis',
  'epi_per100k_BuenosAires', 'epi_per100k_Adelaide', 'epi_per100k_Akita', 'epi_per100k_Munich', 'epi_per100k_Nairobi', 'epi_per100k_StLouis']) {
  dash.loader(id, { description: 'Turns the file\'s columns into rows. A week missing for a scenario had no new infections.', fn: ({ answer }) => {
    const { columns, data, meta } = answer; const n = data[0].length, rows = new Array(n);
    for (let i = 0; i < n; i++) { const r = {}; for (let j = 0; j < columns.length; j++) r[columns[j]] = data[j][i]; rows[i] = r; }
    return { data: rows, columns, meta };
  } });
}

dash.calc('paired_sel', {
  inputs: ['outcomes'],
  title: 'Selected scenario against no intervention, run by run',
  description: 'Each run of the selected scenario compared with the run of the same seed without intervention (Targeted Travel Restrictions Only with no reduction changes nothing). Prevented: past the outbreak cutoff without intervention but not with it. Infections in millions.',
  fn: (outcomes) => {
    const p = dash.params();
    const r = outcomes.find((o) => o.trigger === p.trigger && o.place === p.place && o.strategy === p.strategy && o.cut === Number(p.cut) && o.threshold === Number(p.threshold));
    if (!r) return [];
    return [{ scenario: r.scenario, prevented: r[`pav_${p.measure}_${p.cutoff}`], added: r[`padd_${p.measure}_${p.cutoff}`],
      averted_q50: r.averted_q50, averted_mean: r.averted_mean, p_fewer: r.p_fewer, rel_red_q50: r.rel_red_q50 }];
  },
});

const csEpiId = (p) => `epi_${p.trigger}_${p.place}`;
const csEpiIndex = {};
const csEpi = (p) => {
  const id = csEpiId(p), d = dash.data(id);
  if (d.status !== 'ok') return null;
  let c = csEpiIndex[id];
  if (!c || c.rows !== d.data) {
    const m = new Map();
    for (const r of d.data) { let a = m.get(r.sid); if (!a) m.set(r.sid, (a = new Map())); a.set(r.week, r); }
    csEpiIndex[id] = c = { rows: d.data, m };
  }
  return c.m;
};
const CS_WEEKS = d3.range(1, 106); // 730 days: weeks 1-104 and two days of week 105
const csEpiReady = (el, p) => {
  el.dataset.source = `${csEpiId(p)} outcomes`;
  return !CS.notReady(el, CS.status('outcomes', csEpiId(p)));
};
const csScale = () => false; // the Summary curves are always on a linear scale
const csDayX = (d) => (d + 3) / 7;
const ZERO = { src_mean: 0, src_q05: 0, src_q25: 0, src_q50: 0, src_q75: 0, src_q95: 0, world_mean: 0 };

// World: every strategy on one chart, with the no-intervention curve; medians (and the selected strategy's middle 50%)
// where the file has world quantiles, otherwise means.
const csOverlay = (el, pre) => {
  const p = CS.p();
  if (!csEpiReady(el, p)) return;
  const o = CS.outcomes(), E = csEpi(p);
  const hasQ = (dash.data(csEpiId(p)).columns || []).includes(`${pre}_q50`);
  const mid = hasQ ? `${pre}_q50` : `${pre}_mean`, stat = hasQ ? 'median' : 'mean', where = pre === 'src' ? 'the source country' : 'the world';
  const curve = (r, f) => { const w = r ? E.get(r.sid) : null; return CS_WEEKS.map((k) => (r ? { y: (w && w.get(k) ? w.get(k)[f] : 0) || 0 } : null)); };
  const series = [];
  const sel = CS.get(o, p.trigger, p.place, p.strategy, p.cut, p.threshold);
  if (hasQ && sel) {
    const w = E.get(sel.sid);
    series.push({ label: `${CS.sname(p.strategy)}, middle 50% of runs`, tipLabel: 'Selected, middle 50%', color: CS.color(CS.STRATS.indexOf(p.strategy)), area: true, opacity: 0.2,
      tip: (q) => `${CS.num(q.lo)}–${CS.num(q.hi)}`,
      pts: CS_WEEKS.map((k) => { const a = (w && w.get(k)) || {}; return { y: a[`${pre}_q50`] || 0, lo: a[`${pre}_q25`] || 0, hi: a[`${pre}_q75`] || 0 }; }) });
  }
  CS.STRATS.forEach((s, i) => series.push({ label: CS.sname(s), tipLabel: CS.sshort(s), color: CS.color(i), width: s === p.strategy ? 3 : 1.5,
    pts: curve(CS.get(o, p.trigger, p.place, s, p.cut, p.threshold), mid) }));
  const base = CS.get(o, p.trigger, p.place, 'A', 0, p.threshold);
  if (base) series.push({ label: `No intervention (${stat})`, color: 'var(--color-fg)', dashed: true, width: 1.8, pts: curve(base, mid) });
  const b = sel && sel.action_q25 != null ? [csDayX(sel.action_q25), csDayX(sel.action_q75)] : null;
  CS.lines(el, { xs: CS_WEEKS, xLinear: true, xFmt: (k) => String(k), tipTitle: (k) => `Week ${k}`, xTitle: 'Run week', series, dots: false, height: 340,
    y: { fmt: CS.num, title: 'New infections per week' }, band: b, vline: sel && sel.action_q50 != null ? csDayX(sel.action_q50) : null,
    extraLegend: b ? [{ label: `First intervention, ${CS.sname(p.strategy)} (median day, middle half of runs)`, color: 'var(--cds-chart-muted)', block: true }] : [],
    aria: `Weekly new infections in ${where} (${stat} over runs), one line per strategy, and with no intervention` });
};
dash.draw('epi-panels', (el) => csOverlay(el, dash.params().epi_where === 'src' ? 'src' : 'world'));
// Two-button toggles: <button data-set-param="name" data-value="v">
(() => {
  document.querySelectorAll('[data-set-param]').forEach((b) => b.addEventListener('click', () => dash.setParams({ [b.dataset.setParam]: b.dataset.value })));
  dash.onData(() => {
    const p = dash.params();
    document.querySelectorAll('[data-set-param]').forEach((b) => {
      const on = String(p[b.dataset.setParam] ?? ({ epi_where: 'world', ar_which: 'selected' }[b.dataset.setParam] ?? '')) === b.dataset.value;
      b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', String(on));
    });
  });
})();

dash.draw('inc-weekly', (el) => {
  const p = CS.p();
  if (!csEpiReady(el, p)) return;
  const o = CS.outcomes(), E = csEpi(p), { sel, cmp } = CS.pair(o, p);
  if (!sel) return CS.message(el, 'The selected scenario was not run.');
  const xs = d3.range(1, 23), ws = E.get(sel.sid), wc = cmp ? E.get(cmp.sid) : null, at = (w, k) => (w && w.get(k)) || ZERO;
  const series = [
    { label: 'Selected, middle 50% of runs', color: CS.color(0), area: true, opacity: 0.25, tip: (q) => `${CS.num(q.lo)}–${CS.num(q.hi)}`,
      pts: xs.map((k) => { const a = at(ws, k); return { y: a.src_q50, lo: a.src_q25, hi: a.src_q75 }; }) },
    { label: `Selected median: ${CS.sname(p.strategy)}, ${p.cut}% reduction`, color: CS.color(0), width: 2.4, pts: xs.map((k) => ({ y: at(ws, k).src_q50 })) },
  ];
  if (cmp) series.push({ label: `Comparison median: ${CS.sname(p.cmpStrategy)}, ${p.cmpCut}% reduction`, color: CS.color(1), dashed: true, pts: xs.map((k) => ({ y: at(wc, k).src_q50 })) });
  const b = sel.action_q25 != null ? [csDayX(sel.action_q25), csDayX(sel.action_q75)] : null;
  CS.lines(el, { xs, xLinear: true, xFmt: (k) => String(k), tipTitle: (k) => `Week ${k}`, xTitle: 'Run week', series, dots: false,
    y: { log: true, fmt: CS.num, title: 'New infections per week' }, band: b, vline: sel.action_q50 != null ? csDayX(sel.action_q50) : null,
    extraLegend: b ? [{ label: 'First intervention, selected (median, middle half of runs)', color: 'var(--cds-chart-muted)', block: true }] : [],
    aria: 'New infections per week in the source country: median and middle 50% of runs, selected scenario, and the comparison median' });
});

// ---- Paired effects ----
dash.draw('pair-kpi', (el) => {
  const d = dash.data('paired_sel');
  if (d.status !== 'loading') el.classList.remove('dash-skeleton');
  const r = d.status === 'ok' && d.data && d.data[0];
  const f = el.dataset.field, v = r ? r[f] : null;
  el.textContent = v == null ? '—' : f.startsWith('averted') ? d3.format(',.0f')(v) : CS.pct(v);
});
const csPairLines = (el, val, tip, y, aria) => {
  if (CS.notReady(el, CS.status('outcomes'))) return;
  const o = CS.outcomes(), p = CS.p(), { at, name, ...ax } = CS.xAxis(el, o, p);
  const series = CS.STRATS.map((s, i) => ({ label: CS.sname(s), tipLabel: CS.sshort(s), color: CS.color(i), width: s === p.strategy ? 3.2 : 1.6, tip,
    pts: ax.xs.map((x) => { const r = at(p.place, s, x); return r ? val(r, p) : null; }) }));
  CS.lines(el, { ...ax, series, y, aria: `${aria}, by ${name}` });
};
dash.draw('pair-prevented', (el) => csPairLines(el,
  (r, p) => ({ y: r[`pav_${p.measure}_${p.cutoff}`], added: r[`padd_${p.measure}_${p.cutoff}`] }),
  (q) => `${CS.pct1(q.y)}${q.added ? ` (caused in ${CS.pct1(q.added)})` : ''}`,
  { max: 1, fmt: d3.format('.0%'), title: 'Runs prevented' }, 'Share of runs where the strategy prevented a global outbreak that happened without intervention'));
dash.draw('pair-averted', (el) => csPairLines(el,
  (r) => ({ y: r.averted_q50, lo: r.averted_q25, hi: r.averted_q75 }),
  (q) => `${CS.num(q.y)}M (${CS.num(q.lo)}–${CS.num(q.hi)})`,
  { log: true, fmt: (v) => `${CS.num(v)}M`, title: 'Infections averted per run' }, 'Median infections averted per run, in millions'));
