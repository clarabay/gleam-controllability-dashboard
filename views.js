// Loaders: each file stores its columns side by side ({columns, data, meta}); these turn them into rows.
dash.loader('outcomes', { description: 'Turns the file\'s columns into rows.', fn: ({ answer }) => {
  const { columns, data, meta } = answer; const n = data[0].length, rows = new Array(n);
  for (let i = 0; i < n; i++) { const r = {}; for (let j = 0; j < columns.length; j++) r[columns[j]] = data[j][i]; rows[i] = r; }
  return { data: rows, columns, meta };
} });
dash.loader('weekly', { description: 'Turns the file\'s columns into rows.', fn: ({ answer }) => {
  const { columns, data, meta } = answer; const n = data[0].length, rows = new Array(n);
  for (let i = 0; i < n; i++) { const r = {}; for (let j = 0; j < columns.length; j++) r[columns[j]] = data[j][i]; rows[i] = r; }
  return { data: rows, columns, meta };
} });
dash.loader('routes', { description: 'Turns the file\'s columns into rows.', fn: ({ answer }) => {
  const { columns, data, meta } = answer; const n = data[0].length, rows = new Array(n);
  for (let i = 0; i < n; i++) { const r = {}; for (let j = 0; j < columns.length; j++) r[columns[j]] = data[j][i]; rows[i] = r; }
  return { data: rows, columns, meta };
} });
dash.loader('regions', { description: 'Turns the file\'s columns into rows.', fn: ({ answer }) => {
  const { columns, data, meta } = answer; const n = data[0].length, rows = new Array(n);
  for (let i = 0; i < n; i++) { const r = {}; for (let j = 0; j < columns.length; j++) r[columns[j]] = data[j][i]; rows[i] = r; }
  return { data: rows, columns, meta };
} });

dash.calc('by_source', {
  inputs: ['outcomes'],
  title: 'Global-outbreak probability by source',
  description: 'For the chosen trigger type and outbreak definition: the share of runs with a global outbreak with no intervention (strategy A with no travel reduction changes nothing), and the lowest share any strategy, reduction and threshold reaches, at its mildest setting (smallest reduction, then highest threshold).',
  fn: (outcomes) => {
    const p = dash.params();
    const col = `${p.measure}_${p.cutoff}`;
    const by = new Map();
    for (const r of outcomes) {
      if (r.trigger !== p.trigger) continue;
      let o = by.get(r.place);
      if (!o) by.set(r.place, (o = { place: r.place, country: r.country, baseline: null, lowest: null, lowest_strategy: null, lowest_cut: null, lowest_threshold: null }));
      const v = r[col];
      if (r.strategy === 'A' && r.cut === 0 && r.threshold === 0) o.baseline = v;
      const better = o.lowest === null || v < o.lowest - 1e-9 ||
        (Math.abs(v - o.lowest) < 1e-9 && (r.cut < o.lowest_cut || (r.cut === o.lowest_cut && r.threshold > o.lowest_threshold)));
      if (better) Object.assign(o, { lowest: v, lowest_strategy: r.strategy, lowest_cut: r.cut, lowest_threshold: r.threshold });
    }
    return [...by.values()];
  },
});

dash.calc('imp_kpis', {
  inputs: ['outcomes'],
  title: 'Importation network: selected scenario and comparison',
  description: 'Importations (infected travellers arriving in another country over the first 150 days, mean per run) for the selected scenario and the comparison, and how they split between the seed country and other exporters.',
  fn: (outcomes) => {
    const p = dash.params();
    const pick = (s, c) => outcomes.find((r) => r.trigger === p.trigger && r.place === p.place && r.strategy === s && r.cut === Number(c) && r.threshold === Number(p.threshold));
    return [['selected', p.strategy, p.cut], ['comparison', p.cmp_strategy, p.cmp_cut]].map(([which, s, c]) => {
      const r = pick(s, c);
      if (!r) return { which, scenario: null, imp_total: null, from_seed_share: null, routes_used: null, exporters_used: null, top_hub: null, top_hub_share: null };
      return {
        which, scenario: r.scenario, imp_total: r.imp_total,
        from_seed_share: r.imp_total ? r.imp_from_seed / r.imp_total : null,
        routes_used: r.routes_used, exporters_used: r.exporters_used,
        top_hub: r.top_hub || null, top_hub_share: r.imp_total && r.top_hub ? r.top_hub_imp / r.imp_total : null,
      };
    });
  },
});

const csPctAxis = (v) => (v === 0 || v >= 0.01 ? d3.format('.0%')(v) : d3.format('.1~%')(v));
const csLogProb = () => dash.params().prob_scale === 'symlog';

// ---- Headline and findings ----
const csRow = (el) => {
  const d = dash.data('by_source');
  if (d.status !== 'ok' || !d.data) return null;
  const place = (el.dataset.where || '').split('=')[1] || CS.p().place;
  return d.data.find((r) => r.place === place) || null;
};
const csSkel = (el, id) => { if (dash.data(id).status !== 'loading') el.classList.remove('dash-skeleton'); };
dash.draw('lead-place', (el) => { el.textContent = CS.placeName[CS.p().place] || CS.p().place; });
dash.draw('lead-def', (el) => { el.textContent = CS.defLabel(CS.p()); });
dash.draw('lead-base', (el) => {
  el.dataset.where = `place=${CS.p().place}`; csSkel(el, 'by_source');
  const r = csRow(el); el.textContent = r ? CS.pct(r.baseline) : '—';
});
dash.draw('lead-low', (el) => {
  el.dataset.where = `place=${CS.p().place}`; csSkel(el, 'by_source');
  const r = csRow(el); el.textContent = r ? CS.pct(r.lowest) : '—';
});
dash.draw('lead-how', (el) => {
  csSkel(el, 'by_source');
  const r = csRow(el), t = CS.p().trigger;
  el.textContent = r && r.lowest_strategy ? `${CS.sname(r.lowest_strategy)}, ${r.lowest_cut}% travel reduction, threshold ${CS.thLabel(t, r.lowest_threshold)}` : '—';
});
dash.draw('threshold-select', (sel) => {
  const o = CS.outcomes(), p = CS.p();
  const list = o ? CS.thresholds(o, p.trigger, p.place) : [p.threshold];
  sel.replaceChildren(...list.map((h) => new Option(CS.thLabel(p.trigger, h) + (p.trigger === 'per100k' && !CS.COMMON100K.includes(h) ? ' *' : ''), String(h))));
  sel.value = String(p.threshold);
});

// ---- Outbreak risk (heatmaps or line plots) ----
const csScenarioTip = (o, p, r) => {
  const rows = [];
  for (const ms of ['pb', 'pc']) {
    const v = r[CS.col(p, ms)], [lo, hi] = CS.wilson(v, r.runs);
    rows.push([ms === 'pb' ? `> ${p.cutoff}% of basins` : `> ${p.cutoff}% of countries`, `${CS.pct1(v)} (${CS.pct1(lo)}–${CS.pct1(hi)})`]);
  }
  rows.push(['Prevented vs. twin', CS.pct1(r[`pav_${p.measure}_${p.cutoff}`])]);
  rows.push(['First intervention, median day', r.action_q50 == null ? 'none' : String(r.action_q50)]);
  rows.push(['Runs', String(r.runs)]);
  return rows;
};
dash.draw('heat', (el) => {
  if (CS.notReady(el, CS.status('outcomes'))) return;
  const o = CS.outcomes(), p = CS.p(), col = CS.col(p), ths = CS.thresholds(o, p.trigger, p.place);
  el.replaceChildren();
  if (dash.params().heat_view === 'lines') {
    const op = (k) => 0.2 + (0.8 * k) / (CS.CUTS.length - 1);
    el.append(CS.legend(CS.CUTS.map((c, k) => ({ label: `${c}% reduction`, color: CS.color(0), opacity: op(k) }))));
    const grid = CS.div('cs-panels'); el.append(grid);
    const panels = CS.STRATS.map(() => { const d = CS.div('cs-panel'); grid.append(d); return d; });
    panels.forEach((panel, i) => {
      const s = CS.STRATS[i];
      const series = CS.CUTS.map((c, k) => ({ label: `${c}% reduction`, color: CS.color(0), opacity: op(k), width: s === p.strategy && c === p.cut ? 3 : 1.5, tip: CS.probTip,
        pts: ths.map((h) => { const r = CS.get(o, p.trigger, p.place, s, c, h); if (!r) return null; const [lo, hi] = CS.wilson(r[col], r.runs); return { y: r[col], lo, hi }; }) }));
      CS.lines(panel, { title: CS.sname(s), legend: false, xs: ths, xFmt: (h) => CS.thShort(p.trigger, h), tipTitle: (h) => `Threshold ${CS.thLabel(p.trigger, h)}`,
        xTitle: p.trigger === 'per100k' ? 'Threshold per 100k' : 'Threshold (cases)', series, height: 220, dots: false, y: { max: 1, log: csLogProb(), fmt: csPctAxis, title: 'Global outbreak' },
        aria: `${CS.sname(s)}: share of runs with a global outbreak by trigger threshold, one line per travel reduction` });
    });
    return;
  }
  el.append(CS.ramp('Share of runs with a global outbreak'));
  const grid = CS.div('cs-heat-grid'); el.append(grid);
  const panels = CS.STRATS.map((s) => { const d = CS.div('cs-heat-panel'); d.append(CS.div('cs-heat-title', CS.sname(s))); grid.append(d); return d; });
  panels.forEach((panel, i) => {
    const s = CS.STRATS[i], wrap = CS.div('cs-plot'); panel.append(wrap);
    CS.grid(wrap, {
      noText: true, rowTitle: 'Travel reduction', colTitle: p.trigger === 'per100k' ? 'Threshold per 100k' : 'Threshold (cases)', rows: CS.CUTS.map((c) => `${c}%`), cols: ths.map((h) => CS.thShort(p.trigger, h)),
      aria: `${CS.sname(s)}: share of runs with a global outbreak by travel reduction (rows) and trigger threshold (columns)`,
      cell: (ri, ci) => {
        const c = CS.CUTS[ri], h = ths[ci], r = CS.get(o, p.trigger, p.place, s, c, h);
        if (!r) return null;
        return { v: r[col], sel: s === p.strategy && c === p.cut && h === p.threshold, title: `${CS.sname(s)} · ${c}% reduction · ${CS.thLabel(p.trigger, h)}`,
          tip: csScenarioTip(o, p, r), click: () => dash.setParams({ strategy: s, cut: c, threshold: h }) };
      },
    });
  });
});

// ---- Sources ----
const csBySource = (el, o, p, xs, rowAt, val, tip, y, xFmt, tipTitle, xTitle, aria, xScale) => {
  const series = [], missing = [];
  CS.PLACES.forEach(([k], i) => {
    const pts = xs.map((x) => { const r = rowAt(k, x); return r ? val(r) : null; });
    if (pts.every((q) => !q || q.y == null)) missing.push(CS.placeName[k]);
    else series.push({ label: CS.placeName[k], color: CS.srcColor(i), width: k === p.place ? 3.2 : 1.6, pts, tip });
  });
  if (!series.length) return CS.message(el, 'No source was run at this setting.');
  CS.lines(el, { xs, xScale, xFmt, tipTitle, xTitle, series, y, aria });
  if (missing.length) el.append(Object.assign(document.createElement('p'), { className: 'cs-msg', textContent: `Not run at this setting: ${missing.join(', ')}.` }));
};
dash.draw('src-lines', (el) => {
  if (CS.notReady(el, CS.status('outcomes'))) return;
  const o = CS.outcomes(), p = CS.p(), col = CS.col(p), ax = CS.xAxis(el, o, p, CS.PLACES.map(([k]) => k));
  csBySource(el, o, p, ax.xs, (k, x) => ax.at(k, p.strategy, x),
    (r) => { const [lo, hi] = CS.wilson(r[col], r.runs); return { y: r[col], lo, hi }; }, CS.probTip,
    { max: 1, log: csLogProb(), fmt: csPctAxis, title: 'Global outbreak' }, ax.xFmt, ax.tipTitle, ax.xTitle,
    `Share of runs with a global outbreak against ${ax.name}, one line per source, ${CS.sname(p.strategy)}`, ax.xScale);
});
dash.draw('src-metric', (el) => {
  if (CS.notReady(el, CS.status('outcomes'))) return;
  const o = CS.outcomes(), p = CS.p(), m = el.dataset.metric, ax = CS.xAxis(el, o, p, CS.PLACES.map(([k]) => k));
  const atX = (k, x) => ax.at(k, p.strategy, x), axArgs = [ax.xFmt, ax.tipTitle, ax.xTitle];
  if (m === 'action') {
    // Only the thresholds run for every source, so each one compares all six.
    const ths = CS.thresholds(o, p.trigger, CS.PLACES[0][0]).filter((h) => CS.PLACES.every(([k]) => CS.thresholds(o, p.trigger, k).includes(h)));
    return csBySource(el, o, p, ths, (k, h) => CS.get(o, p.trigger, k, p.strategy, p.cut, h),
      (r) => (r.action_q50 == null ? null : { y: r.action_q50, lo: r.action_q25, hi: r.action_q75 }), (q) => `day ${q.y} (middle half ${q.lo}–${q.hi})`,
      { fmt: d3.format('d'), title: 'Day of the run' }, (h) => CS.thShort(p.trigger, h), (h) => `Threshold ${CS.thLabel(p.trigger, h)}`, CS.thTitle(p.trigger),
      'Median day the first intervention switched on, by threshold, one line per source', dash.params().xs_src_action || 'log');
  }
  return csBySource(el, o, p, ax.xs, atX, (r) => ({ y: r.imp_total }), (q) => CS.num(q.y), { log: true, fmt: CS.num, title: 'Importations per run' }, ...axArgs,
    `Importations per run by ${ax.name}, one line per source`, ax.xScale); // imports
});
// The strategies box: what each strategy does, with a bar in the colour its lines have in the charts.
const CS_STRAT_DO = {
  A: 'Once its cases pass the threshold, the source country reduces flights in and out by the travel reduction.',
  B: 'Targeted restrictions, plus the source country mitigates transmission to R0 0.8.',
  C: 'Targeted restrictions and source mitigation, plus every country reduces flights across its borders and mitigates to R0 0.8 once its own cases pass the threshold.',
  D: 'Once the source country passes the threshold, every flight route in the world is reduced by the travel reduction.',
  E: 'Blanket restrictions, plus the source country mitigates to R0 0.8.',
  F: 'Blanket restrictions and source mitigation, plus every country mitigates to R0 0.8 once its own cases pass the threshold.',
};
// Words for a chart's x axis in its box's heading and note: data-form name (travel reduction), plural, or other (the
// one held at its selected value).
dash.draw('x-name', (el) => {
  const th = dash.params()[CS.xKey(el)] === 'threshold', f = el.dataset.form;
  el.textContent = f === 'other' ? (th ? 'travel reduction' : 'threshold') : f === 'plural' ? (th ? 'trigger thresholds' : 'travel reductions') : th ? 'trigger threshold' : 'travel reduction';
});
dash.draw('strat-list', (el) => {
  el.replaceChildren(...CS.STRATS.map((s, i) => {
    const li = document.createElement('li'); li.style.borderLeftColor = CS.color(i);
    li.append(Object.assign(document.createElement('b'), { textContent: CS.sname(s) }), CS_STRAT_DO[s]);
    return li;
  }));
});
dash.draw('src-profile', (el) => {
  const m = el.dataset.metric;
  if (CS.notReady(el, m === 'cases' ? CS.status('outcomes', 'countries_geo') : CS.status('outcomes'))) return;
  const o = CS.outcomes(), p = CS.p(), per100k = p.trigger === 'per100k', sel = dash.params().src_profile_view === 'selected';
  // No intervention: Targeted Travel Restrictions Only with no reduction. Days use the selected threshold's runs; the rest are the same at every
  // threshold. The selected scenario: its strategy, reduction and threshold, so a source not run at that threshold drops out.
  const rows = CS.PLACES.map(([k, city], i) => ({ k, city, i, r: sel ? CS.get(o, p.trigger, k, p.strategy, p.cut, p.threshold) : CS.get(o, p.trigger, k, 'A', 0, m === 'days' ? p.threshold : 0) }))
    .filter((d) => d.r && (m !== 'days' || d.r.action_q50 != null));
  const pop = m === 'cases' ? new Map(dash.data('countries_geo').data.map((c) => [c.country, c.pop])) : null;
  const small = (v) => (v >= 10 ? CS.num(v) : d3.format('.2~f')(v));
  const spec = {
    exported_mean: { v: (r) => r.exported_mean, fmt: CS.num, x: 'Travellers per run (mean)' },
    days: { v: (r) => r.action_q50, fmt: d3.format('d'), x: 'Day of the run (median)',
      tip: (r) => [['Middle half of runs', `day ${r.action_q25}–${r.action_q75}`], ['Runs that passed it', CS.pct(r.p_action)]] },
    cases: per100k
      ? { v: (r) => (p.threshold * pop.get(r.country)) / 1e5, fmt: small, x: 'Cases in the source country',
          tip: (r) => [['Population', CS.num(pop.get(r.country))]] }
      : { v: (r) => (p.threshold / pop.get(r.country)) * 1e5, fmt: small, x: 'Cases per 100k in the source country',
          tip: (r) => [['Population', CS.num(pop.get(r.country))]] },
  }[m];
  CS.hbars(el, { rows: rows.map((d) => ({ label: d.city, parts: [{ v: spec.v(d.r), color: CS.srcColor(d.i) }],
    tip: [[CS.placeName[d.k], spec.fmt(spec.v(d.r))], ...(spec.tip ? spec.tip(d.r) : [])] })),
    fmt: spec.fmt, xTitle: spec.x, aria: `Each source ${sel ? 'in the selected scenario' : 'without intervention'}: ${m}` });
});
dash.draw('src-profile-head', (el) => {
  const p = CS.p();
  el.textContent = dash.params().src_profile_view === 'selected'
    ? `in the selected scenario (${CS.sname(p.strategy)}, ${p.cut}% travel reduction, threshold ${CS.thLabel(p.trigger, p.threshold)})` : 'without intervention';
});
dash.draw('src-grid', (el) => {
  if (CS.notReady(el, CS.status('outcomes'))) return;
  const o = CS.outcomes(), p = CS.p(), col = CS.col(p);
  el.replaceChildren();
  const wrap = CS.div('cs-plot'); el.append(wrap);
  CS.grid(wrap, {
    top: true, ch: 42, rows: CS.STRATS.map(CS.sshort), cols: CS.PLACES.map(([k]) => CS.CODES[k]), // tall rows: as high as the line chart beside it
    aria: `Share of runs with a global outbreak for each strategy and source at ${p.cut}% reduction and threshold ${CS.thLabel(p.trigger, p.threshold)}`,
    cell: (ri, ci) => {
      const k = CS.PLACES[ci][0], s = CS.STRATS[ri], r = CS.get(o, p.trigger, k, s, p.cut, p.threshold);
      if (!r) return { v: null, title: `${CS.placeName[k]} · ${CS.sname(s)}`, tip: [['', 'not run at this threshold']] };
      return { v: r[col], sel: k === p.place && s === p.strategy, title: `${CS.placeName[k]} · ${CS.sname(s)}`, tip: csScenarioTip(o, p, r),
        click: () => CS.set({ place: k, strategy: s }) };
    },
  });
});

// ---- Importations ----
dash.draw('kpi', (el) => {
  const d = dash.data('imp_kpis');
  if (d.status !== 'loading') el.classList.remove('dash-skeleton');
  const which = (el.dataset.where || '').split('=')[1];
  const row = d.status === 'ok' && d.data ? d.data.find((r) => r.which === which) : null;
  const f = el.dataset.field, v = row ? row[f] : null;
  el.textContent = v == null ? '—' : f === 'top_hub' ? v : /share/.test(f) ? CS.pct(v) : f === 'imp_total' ? CS.num(v) : d3.format(',')(v);
});
const csWeekly = (field, aria) => (el) => {
  if (CS.notReady(el, CS.status('outcomes', 'weekly'))) return;
  const o = CS.outcomes(), w = CS.bySid('weekly'), p = CS.p(), { sel, cmp } = CS.pair(o, p);
  if (!sel) return CS.message(el, 'The selected scenario was not run.');
  const rs = w.get(sel.sid) || [], rc = cmp ? w.get(cmp.sid) || [] : [];
  const xs = d3.range(1, (d3.max(rs, (r) => r.week) || 22) + 1);
  // With per-run quantiles in the file (world_weekly export): median and middle 50% of runs; otherwise the mean.
  const q = rs.length && rs[0][`${field}_q50`] != null;
  const at = (rows, f) => { const m = new Map(rows.map((r) => [r.week, r])); return xs.map((k) => (m.has(k) ? { y: m.get(k)[f ?? field] } : null)); };
  const qband = (rows) => { const m = new Map(rows.map((r) => [r.week, r])); return xs.map((k) => { const r = m.get(k); return r ? { y: r[`${field}_q50`], lo: r[`${field}_q25`], hi: r[`${field}_q75`] } : null; }); };
  const series = q
    ? [{ label: 'Selected, middle 50% of runs', color: CS.color(0), area: true, opacity: 0.25, pts: qband(rs), tip: (b) => `${CS.num(b.lo)}–${CS.num(b.hi)}` },
      { label: `Selected median: ${CS.sname(p.strategy)}, ${p.cut}% reduction`, color: CS.color(0), width: 2.4, pts: at(rs, `${field}_q50`) }]
    : [{ label: `Selected mean: ${CS.sname(p.strategy)}, ${p.cut}% reduction`, color: CS.color(0), width: 2.4, pts: at(rs) }];
  if (cmp) series.push({ label: `Comparison ${q ? 'median' : 'mean'}: ${CS.sname(p.cmpStrategy)}, ${p.cmpCut}% reduction`, color: CS.color(1), dashed: true, pts: at(rc, q ? `${field}_q50` : field) });
  const dayX = (d) => (d + 3) / 7; // week k holds days 7k-6 to 7k
  const band = sel.action_q25 != null ? [dayX(sel.action_q25), dayX(sel.action_q75)] : null;
  CS.lines(el, { xs, xLinear: true, xFmt: (k) => String(k), tipTitle: (k) => `Week ${k}`, xTitle: 'Run week', series, dots: false,
    y: { log: true, fmt: CS.num, title: 'Importations per week' }, band, vline: sel.action_q50 != null ? dayX(sel.action_q50) : null, aria,
    extraLegend: band ? [{ label: 'First intervention, selected (median, middle half of runs)', color: 'var(--cds-chart-muted)', block: true }] : [] });
};
dash.draw('imp-weekly', csWeekly('imports', 'Importations per week, selected scenario and comparison'));
// The scenario a comparison chart shows, named above it.
const csScenLabel = (p, which) => {
  const [s, c] = which === 'comparison' ? [p.cmpStrategy, p.cmpCut] : [p.strategy, p.cut];
  return `${which === 'comparison' ? 'Comparison' : 'Selected'}: ${s === 'A' && c === 0 ? 'no intervention' : `${CS.sname(s)}, ${c}% travel reduction`}`;
};
dash.draw('routes', (el) => {
  if (CS.notReady(el, CS.status('outcomes', 'routes'))) return;
  const o = CS.outcomes(), R = CS.bySid('routes'), p = CS.p(), pr = CS.pair(o, p);
  const r = el.dataset.which === 'comparison' ? pr.cmp : pr.sel;
  if (!r) return CS.message(el, 'This scenario was not run.');
  const rows = (R.get(r.sid) || []).slice(0, 15);
  if (!rows.length) return CS.message(el, 'No infected traveller crossed a border in these runs.');
  const seedC = CS.color(2), othC = CS.color(4);
  CS.hbars(el, {
    rows: rows.map((d) => ({ label: `${d.source} → ${d.target}`, parts: [{ v: d.mean, color: d.source === r.country ? seedC : othC }],
      tip: [['Mean per run', CS.num(d.mean)], ['Share of importations', CS.pct1(r.imp_total ? d.mean / r.imp_total : null)], ['Runs with any', CS.pct(d.share_any)]] })),
    fmt: CS.num, xTitle: 'Importations per run (mean, first 150 days)', aria: 'Busiest routes for infected travellers',
    legend: [{ label: `From ${r.country} (seed country)`, color: seedC, block: true }, { label: 'From another country', color: othC, block: true }],
  });
  el.prepend(CS.div('cs-scen', csScenLabel(p, el.dataset.which)));
});
// Selected scenario against the comparison, as one chart: the routes or destination regions that changed most, bars
// to the right (orange) where the selected scenario has more and to the left (blue) where it has less. In share of
// importations by default, which shows traffic moving between routes even when every route shrinks.
// The selected and comparison scenarios as [tag, name] pairs, and the box that shows them above a chart or map.
CS.scenHead = (p) => ['selected', 'comparison'].map((w) => { const t = csScenLabel(p, w), i = t.indexOf(': '); return [t.slice(0, i), t.slice(i + 2).replace(/^./, (c) => c.toUpperCase())]; });
CS.scenBox = (head) => {
  const box = CS.div('cs-scen-box');
  box.append(...head.map(([tag, name]) => {
    const d = CS.div('cs-scen');
    d.append(Object.assign(document.createElement('span'), { className: 'cs-scen-tag', textContent: tag }), Object.assign(document.createElement('span'), { textContent: name }));
    return d;
  }));
  return box;
};
const csDiverge = (el, o) => {
  el.classList.remove('dash-skeleton');
  el.replaceChildren();
  if (o.head) el.append(CS.scenBox(o.head)); // [['Selected', 'scenario'], ...]: a tag, then the scenario
  if (o.legend) el.append(CS.legend(o.legend));
  const wrap = CS.div('cs-plot'); el.append(wrap);
  const W = Math.max(260, wrap.clientWidth || el.clientWidth), rh = 20, top = 2, H = top + rh * o.rows.length + 24;
  const svg = d3.select(wrap).append('svg').attr('width', W).attr('height', H).attr('role', 'img').attr('aria-label', o.aria);
  const lab = svg.append('g').attr('class', 'cs-axis').selectAll('text').data(o.rows).join('text').text((d) => d.label);
  const lw = Math.min(W * 0.4, d3.max(lab.nodes(), (n) => n.getComputedTextLength()) || 0) + 10;
  const vw = d3.max(o.rows, (d) => o.fmt(d.v).length) * 6.5 + 8; // room for the value at either end
  const lo = Math.min(0, d3.min(o.rows, (d) => d.v)), hi = Math.max(0, d3.max(o.rows, (d) => d.v));
  const x = d3.scaleLinear().domain(lo === hi ? [-1, 1] : [lo, hi]).range([lw + vw, W - vw]); // the values' own range, zero inside it
  lab.attr('x', lw - 6).attr('y', (d, i) => top + i * rh + rh / 2).attr('dy', '0.32em').attr('text-anchor', 'end');
  const g = svg.append('g').selectAll('g').data(o.rows).join('g').attr('transform', (d, i) => `translate(0,${top + i * rh})`);
  g.append('rect').attr('x', (d) => Math.min(x(0), x(d.v))).attr('y', 3).attr('width', (d) => Math.max(1, Math.abs(x(d.v) - x(0)))).attr('height', rh - 6).attr('rx', 2)
    .style('fill', (d) => (d.v >= 0 ? o.posC : o.negC));
  g.append('text').attr('class', 'cs-axis').attr('x', (d) => (d.v >= 0 ? x(d.v) + 4 : x(d.v) - 4)).attr('y', rh / 2).attr('dy', '0.32em')
    .attr('text-anchor', (d) => (d.v >= 0 ? 'start' : 'end')).text((d) => o.fmt(d.v));
  svg.append('line').attr('class', 'cs-ref').attr('x1', x(0)).attr('x2', x(0)).attr('y1', top).attr('y2', top + rh * o.rows.length);
  svg.append('text').attr('class', 'cs-axis-title').attr('x', (lw + vw + W - vw) / 2).attr('y', H - 5).attr('text-anchor', 'middle').text(o.xTitle);
  const tip = CS.tip(wrap);
  g.append('rect').attr('x', 0).attr('y', 0).attr('width', W).attr('height', rh).attr('fill', 'transparent')
    .on('pointermove', (ev, d) => { const [px, py] = d3.pointer(ev, wrap); tip.show(px, py, d.label, d.tip.map(([label, value]) => ({ label, value }))); })
    .on('pointerleave', () => tip.hide());
};
dash.draw('cmp-change', (el) => {
  const routes = el.dataset.metric === 'routes', src = routes ? 'routes' : 'regions';
  if (CS.notReady(el, CS.status('outcomes', src))) return;
  const o = CS.outcomes(), p = CS.p(), pr = CS.pair(o, p), R = CS.bySid(src);
  if (!pr.sel || !pr.cmp) return CS.message(el, 'One of the two scenarios was not run.');
  const share = (dash.params().map_change || 'share') !== 'count';
  const values = (r) => {
    const list = R.get(r.sid) || [];
    const pairs = list.map((d) => (routes ? [`${d.source} → ${d.target}`, d.mean] : [d.region, d.from_seed + d.from_other]));
    const total = routes ? r.imp_total : d3.sum(pairs, (d) => d[1]);
    return new Map(pairs.map(([k, v]) => [k, share ? (total > 0 ? v / total : 0) : v]));
  };
  const A = values(pr.sel), B = values(pr.cmp);
  const rows = [...new Set([...A.keys(), ...B.keys()])].map((k) => { const a = A.get(k), b = B.get(k); return { label: k, a, b, v: (a ?? 0) - (b ?? 0) }; })
    .filter((d) => d.v !== 0).sort((x, y) => Math.abs(y.v) - Math.abs(x.v)).slice(0, routes ? 15 : 12);
  if (!rows.length) return CS.message(el, 'No importations in either scenario.');
  const fmt = share ? (v) => `${v > 0 ? '+' : '−'}${d3.format('.1f')(Math.abs(v) * 100)}%` : (v) => `${v > 0 ? '+' : '−'}${CS.num(Math.abs(v))}`;
  const val = (v) => (v == null ? 'not among its 25 busiest' : share ? d3.format('.1%')(v) : CS.num(v));
  for (const d of rows) d.tip = [['Selected', val(d.a)], ['Comparison', val(d.b)], ['Change', fmt(d.v)]];
  csDiverge(el, { rows, fmt, posC: CS.color(1), negC: CS.color(0),
    head: CS.scenHead(p),
    legend: [{ label: share ? 'Larger share in the selected scenario' : 'More in the selected scenario', color: CS.color(1), block: true },
      { label: share ? 'Smaller share' : 'Fewer', color: CS.color(0), block: true }],
    xTitle: share ? 'Change in share of all importations (%)' : 'Change in importations per run (mean, first 150 days)',
    aria: `Change in importations by ${routes ? 'route' : 'destination region'}, selected scenario against the comparison` });
});
dash.draw('regions', (el) => {
  if (CS.notReady(el, CS.status('outcomes', 'regions'))) return;
  const o = CS.outcomes(), G = CS.bySid('regions'), p = CS.p(), pr = CS.pair(o, p);
  const r = el.dataset.which === 'comparison' ? pr.cmp : pr.sel;
  if (!r) return CS.message(el, 'This scenario was not run.');
  const both = [...(G.get(pr.sel ? pr.sel.sid : -1) || []), ...(G.get(pr.cmp ? pr.cmp.sid : -1) || [])];
  const order = d3.rollups(both, (v) => d3.sum(v, (d) => d.from_seed + d.from_other), (d) => d.region).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).map(([k]) => k);
  const mine = new Map((G.get(r.sid) || []).map((d) => [d.region, d]));
  if (!order.length) return CS.message(el, 'No infected traveller crossed a border in these runs.');
  const seedC = CS.color(2), othC = CS.color(4);
  CS.hbars(el, {
    rows: order.map((k) => { const d = mine.get(k) || { from_seed: 0, from_other: 0 };
      return { label: k, parts: [{ v: d.from_seed, color: seedC }, { v: d.from_other, color: othC }],
        tip: [[`From ${r.country}`, CS.num(d.from_seed)], ['From other countries', CS.num(d.from_other)]] }; }),
    fmt: CS.num, xTitle: 'Importations per run (mean, first 150 days)', aria: 'Importations by destination region',
    legend: [{ label: `From ${r.country} (seed country)`, color: seedC, block: true }, { label: 'From another country', color: othC, block: true }],
  });
  el.prepend(CS.div('cs-scen', csScenLabel(p, el.dataset.which)));
});
dash.draw('net', (el) => {
  if (CS.notReady(el, CS.status('outcomes'))) return;
  const o = CS.outcomes(), p = CS.p(), metric = el.dataset.metric;
  const val = {
    imp_total: (r) => ({ y: r.imp_total }),
    hub_share: (r) => ({ y: r.imp_total > 0 ? 1 - r.imp_from_seed / r.imp_total : null }),
    routes_used: (r) => ({ y: r.routes_used }),
  }[metric];
  const pctY = metric === 'hub_share';
  const series = CS.STRATS.map((s, i) => ({ label: CS.sname(s), tipLabel: CS.sshort(s), color: CS.color(i), width: s === p.strategy ? 3.2 : 1.6, tip: (q) => (pctY ? CS.pct1(q.y) : CS.num(q.y)),
    pts: CS.CUTS.map((c) => { const r = CS.get(o, p.trigger, p.place, s, c, p.threshold); return r ? val(r) : null; }) }));
  CS.lines(el, { xs: CS.CUTS, xFmt: (c) => `${c}%`, tipTitle: (c) => `${c}% travel reduction`, xTitle: 'Travel reduction', series, height: 210,
    y: pctY ? { max: 1, fmt: d3.format('.0%'), title: 'Share of importations' }
      : { log: metric === 'imp_total', fmt: CS.num, title: metric === 'imp_total' ? 'Importations per run' : 'Routes in use' }, aria: `${metric} by travel reduction, one line per strategy` });
});

// ---- Controls and tabs ----
(() => {
  document.querySelectorAll('select[data-param]').forEach((sel) => sel.addEventListener('change', () => {
    const v = 'num' in sel.dataset ? Number(sel.value) : sel.value;
    CS.set({ [sel.dataset.param]: v });
  }));
  dash.onData(() => {
    const p = dash.params();
    // Controls shown only for some values of another: data-show-if="name=a|b" (shown for a or b) or "name!=a"
    document.querySelectorAll('[data-show-if]').forEach((el) => {
      const [, name, op, values] = el.dataset.showIf.match(/^(\w+)(!?=)(.*)$/);
      const has = values.split('|').includes(String(p[name] ?? ''));
      el.hidden = op === '=' ? !has : has;
    });
    document.querySelectorAll('select[data-param]').forEach((sel) => {
      if (sel === document.activeElement || sel.dataset.draw) return;
      const v = p[sel.dataset.param];
      if (v != null && [...sel.options].some((op) => op.value === String(v))) sel.value = String(v);
    });
  });
  const ids = ['summary', 'sources', 'importations', 'about'];
  const show = (id) => {
    document.querySelectorAll('.cs-section').forEach((s) => { s.hidden = (s.dataset.group || s.id) !== id; });
    document.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === id)));
    for (const k of ['controls', 'controls-note', 'strategies']) { const e = document.getElementById(k); if (e) e.hidden = id === 'about'; } // no controls on About
  };
  document.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { show(b.dataset.tab); dash.setLink(b.dataset.tab); }));
  const h = location.hash.slice(1) === 'risk' ? 'summary' : location.hash.slice(1); // old links to the Outbreak risk tab
  if (ids.includes(h)) show(h);
  let before = null;
  window.addEventListener('beforeprint', () => {
    if (before) return;
    before = [...document.querySelectorAll('.cs-section')].map((s) => s.hidden);
    document.querySelectorAll('.cs-section').forEach((s) => { s.hidden = false; });
  });
  window.addEventListener('afterprint', () => {
    if (!before) return;
    document.querySelectorAll('.cs-section').forEach((s, i) => { s.hidden = before[i] ?? false; });
    before = null;
  });
})();
