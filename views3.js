// Importation map (country outlines, routes, spread over time) and how importations shift between routes and regions.
for (const id of ['countries_geo', 'world_shapes',
  'mroutes_absolute_BuenosAires', 'mroutes_absolute_Adelaide', 'mroutes_absolute_Akita', 'mroutes_absolute_Munich', 'mroutes_absolute_Nairobi', 'mroutes_absolute_StLouis',
  'mroutes_per100k_BuenosAires', 'mroutes_per100k_Adelaide', 'mroutes_per100k_Akita', 'mroutes_per100k_Munich', 'mroutes_per100k_Nairobi', 'mroutes_per100k_StLouis',
  'geo_absolute_BuenosAires', 'geo_absolute_Adelaide', 'geo_absolute_Akita', 'geo_absolute_Munich', 'geo_absolute_Nairobi', 'geo_absolute_StLouis',
  'geo_per100k_BuenosAires', 'geo_per100k_Adelaide', 'geo_per100k_Akita', 'geo_per100k_Munich', 'geo_per100k_Nairobi', 'geo_per100k_StLouis']) {
  dash.loader(id, { description: 'Turns the file\'s columns into rows. A country missing for a scenario was never reached and imported nothing.', fn: ({ answer }) => {
    const { columns, data, meta } = answer; const n = data[0].length, rows = new Array(n);
    for (let i = 0; i < n; i++) { const r = {}; for (let j = 0; j < columns.length; j++) r[columns[j]] = data[j][i]; rows[i] = r; }
    return { data: rows, columns, meta };
  } });
}

const csGeoId = (p) => `geo_${p.trigger}_${p.place}`;
const csGeoIdx = {};
const csGeo = (p) => {
  const id = csGeoId(p), d = dash.data(id);
  if (d.status !== 'ok') return null;
  let c = csGeoIdx[id];
  if (!c || c.rows !== d.data) {
    const m = new Map();
    for (const r of d.data) { let a = m.get(r.sid); if (!a) m.set(r.sid, (a = new Map())); a.set(r.country, r); }
    csGeoIdx[id] = c = { rows: d.data, m };
  }
  return c.m;
};
let csShapeCache = {};
const csShapes = () => {
  const d = dash.data('world_shapes');
  if (d.status !== 'ok') return null;
  if (csShapeCache.rows !== d.data) csShapeCache = { rows: d.data, feats: d.data.map((r) => ({ country: r.country, name: r.name, inModel: !!r.in_model, geo: JSON.parse(r.geometry) })) };
  return csShapeCache.feats;
};
// Share of runs that had reached a country by day t: share reached x a piecewise-linear arrival distribution through its quartiles.
const csReachBy = (v, t) => {
  if (!v || !(v.reached > 0)) return 0;
  const q2 = v.arrival ?? v.arr_q25 ?? v.arr_q75;
  if (q2 == null) return 0;
  const q1 = v.arr_q25 ?? q2, q3 = v.arr_q75 ?? q2;
  const xs = [Math.max(0, q1 - (q2 - q1)), q1, q2, q3, q3 + (q3 - q2)], ys = [0, 0.25, 0.5, 0.75, 1];
  if (t >= xs[4]) return v.reached;
  if (t < xs[0]) return 0;
  for (let i = 1; i < 5; i++) if (t < xs[i]) return v.reached * (ys[i - 1] + ((ys[i] - ys[i - 1]) * (t - xs[i - 1])) / Math.max(1e-9, xs[i] - xs[i - 1]));
  return v.reached;
};
const CS_MAP_DAYS = 150; // the days the runs saved importations for
const CS_ARC_DAYS = 5; // days a route takes to draw on the map, from its destination's median arrival day
// A route as a gentle curve across the flat map (never round the back of it, as a great circle over the date line
// would), bending to the left of travel so the two directions of a pair stay apart.
const csArcPath = (proj, centre) => (d) => {
  const [x1, y1] = proj(centre.get(d.source)), [x2, y2] = proj(centre.get(d.target));
  const k = 0.18, cx = (x1 + x2) / 2 + (y2 - y1) * k, cy = (y1 + y2) / 2 - (x2 - x1) * k;
  return `M${x1},${y1}Q${cx},${cy} ${x2},${y2}`;
};
let csMapTimer = null, csMapDay = 60;
const CS_MAP_ROUTES = 60; // routes per scenario in the mroutes files (MAP_ROUTES in dashboard_data.py)

// The world under the data: sphere, graticule, every outline in grey, the model's countries ready to be coloured
// (`over`; small countries without an outline as dots), borders on top and the source country outlined.
const csWorld = (wrap, shapes, cs, srcCountry, aria) => {
  const W = Math.max(280, wrap.clientWidth);
  const proj = d3.geoEqualEarth().fitWidth(W - 2, { type: 'Sphere' });
  const path = d3.geoPath(proj);
  const H = Math.ceil(path.bounds({ type: 'Sphere' })[1][1]) + 2;
  const svg = d3.select(wrap).append('svg').attr('width', W).attr('height', H).attr('role', 'img').attr('aria-label', aria);
  svg.append('path').attr('d', path({ type: 'Sphere' })).style('fill', 'none').style('stroke', 'var(--cds-chart-grid)');
  svg.append('path').attr('d', path(d3.geoGraticule10())).style('fill', 'none').style('stroke', 'var(--cds-chart-grid)').attr('stroke-opacity', 0.4);
  svg.append('g').selectAll('path').data(shapes).join('path').attr('d', (f) => path(f.geo))
    .style('fill', 'var(--cds-chart-grid)').attr('fill-opacity', 0.55).style('stroke', 'var(--color-panel)').attr('stroke-width', 0.5);
  const over = svg.append('g').selectAll('path').data(shapes.filter((f) => f.inModel)).join('path').attr('d', (f) => path(f.geo));
  // Borders over the fill, and the source country outlined on top.
  svg.append('g').style('pointer-events', 'none').selectAll('path').data(shapes).join('path').attr('d', (f) => path(f.geo))
    .style('fill', 'none').style('stroke', 'var(--color-bg)').attr('stroke-width', 0.7);
  const srcShape = shapes.find((f) => f.country === srcCountry);
  if (srcShape) svg.append('path').attr('d', path(srcShape.geo)).style('fill', 'none').style('stroke', 'var(--color-fg)').attr('stroke-width', 1.6).style('pointer-events', 'none');
  const shapeSet = new Set(shapes.map((f) => f.country));
  const small = cs.filter((c) => !shapeSet.has(c.country)).map((c) => ({ c, xy: proj([c.lon, c.lat]) })).filter((d) => d.xy);
  const dotsBase = svg.append('g').selectAll('circle').data(small).join('circle').attr('cx', (d) => d.xy[0]).attr('cy', (d) => d.xy[1]).attr('r', 3)
    .style('fill', 'var(--cds-chart-grid)').style('stroke', 'var(--color-panel)').attr('stroke-width', 0.5);
  const dots = svg.append('g').selectAll('circle').data(small).join('circle').attr('cx', (d) => d.xy[0]).attr('cy', (d) => d.xy[1]).attr('r', 3)
    .style('pointer-events', 'none');
  return { svg, proj, over, dots, dotsBase };
};

// The selected scenario against the comparison: routes whose importations changed most, as importations per run
// or as a share of all importations (mode 'share', which shows traffic moving between routes even when every route
// shrinks), and the change in each country's median arrival day (nearly every country is reached in the same
// share of runs over the whole run, so when it is reached is what changes). Each scenario's file keeps its CS_MAP_ROUTES
// busiest routes, so a route outside one scenario's list counts as 0 there (it was below that list's smallest).
const csMapChange = (el, p, sel, cmp, G, R, cs, shapes, nRoutes, mode) => {
  const share = mode !== 'count';
  const A = G.get(sel.sid) || new Map(), B = G.get(cmp.sid) || new Map();
  const moreC = CS.color(1), lessC = CS.color(0);
  const arr = (m, code) => { const v = m.get(code); return v && v.reached > 0 && v.arrival != null ? v.arrival : null; };
  const dArr = (code) => { if (code === sel.country) return 0; const a = arr(A, code), b = arr(B, code); return a == null || b == null ? 0 : a - b; };
  const maxD = d3.max(cs, (c) => Math.abs(dArr(c.country))) || 0;
  const shade = (d) => (!maxD || Math.abs(d) < 0.5 ? 0 : 0.12 + (0.88 * Math.abs(d)) / maxD);
  const later = (code) => dArr(code) > 0;

  const centre = new Map(cs.map((c) => [c.country, [c.lon, c.lat]]));
  const listA = R.get(sel.sid) || [], listB = R.get(cmp.sid) || [];
  const per = (row) => (share ? (row.imp_total > 0 ? 1 / row.imp_total : 0) : 1); // importations per run -> chosen unit
  const kA = per(sel), kB = per(cmp);
  const floor = (l, k) => (l.length >= CS_MAP_ROUTES ? d3.min(l, (d) => d.mean) * k : 0);
  const fA = floor(listA, kA), fB = floor(listB, kB);
  const byKey = new Map();
  for (const d of listA) byKey.set(`${d.source}>${d.target}`, { source: d.source, target: d.target, a: d.mean * kA, b: null });
  for (const d of listB) {
    const e = byKey.get(`${d.source}>${d.target}`);
    if (e) e.b = d.mean * kB; else byKey.set(`${d.source}>${d.target}`, { source: d.source, target: d.target, a: null, b: d.mean * kB });
  }
  const fmt = share ? (x) => `${d3.format('.1f')(x * 100)}%` : CS.num;
  const fmtD = share ? (x) => `${d3.format('.1f')(Math.abs(x) * 100)}%` : (x) => CS.num(Math.abs(x));
  const routes = [...byKey.values()].map((e) => ({ ...e, delta: (e.a ?? 0) - (e.b ?? 0) }))
    .filter((e) => e.delta !== 0 && centre.has(e.source) && centre.has(e.target))
    .sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta)).slice(0, nRoutes);

  el.replaceChildren();
  el.append(CS.scenBox(CS.scenHead(p))); // which scenario is which, as in the change charts below
  const leg = CS.div('cs-legend');
  leg.append(Object.assign(document.createElement('b'), { textContent: 'Selected scenario against the comparison' }));
  leg.append(CS.legend([{ label: share ? 'Larger share of importations / earlier arrival' : 'More importations / earlier arrival', color: moreC },
    { label: share ? 'Smaller share / later arrival' : 'Fewer / later arrival', color: lessC }]));
  leg.append(Object.assign(document.createElement('span'), { textContent: `Lines: change in ${share ? 'a route’s share of all importations' : 'importations per run on a route'}, wider for more. Countries: change in median arrival day, darker for bigger (up to ${Math.round(maxD)} days).` }));
  el.append(leg);
  const wrap = CS.div('cs-plot'); el.append(wrap);
  const { svg, proj, over, dots, dotsBase } = csWorld(wrap, shapes, cs, sel.country,
    'World map: change in each country\'s median arrival day, and the routes whose importations changed most, selected scenario against the comparison');
  over.style('fill', (f) => (later(f.country) ? lessC : moreC)).attr('fill-opacity', (f) => shade(dArr(f.country)));
  dots.style('fill', (d) => (later(d.c.country) ? lessC : moreC)).attr('fill-opacity', (d) => shade(dArr(d.c.country)));

  const wid = d3.scaleSqrt().domain([0, d3.max(routes, (d) => Math.abs(d.delta)) || 1]).range([0.6, 5]);
  const arc = csArcPath(proj, centre), ordered = routes.slice().reverse(); // biggest changes on top
  svg.append('g').style('pointer-events', 'none').selectAll('path').data(ordered).join('path').attr('d', arc)
    .style('fill', 'none').style('stroke', (d) => (d.delta > 0 ? moreC : lessC)).attr('stroke-width', (d) => wid(Math.abs(d.delta)))
    .attr('stroke-opacity', 0.85).attr('stroke-linecap', 'round');
  const hits = svg.append('g').selectAll('path').data(ordered).join('path').attr('d', arc)
    .style('fill', 'none').style('stroke', 'transparent').attr('stroke-width', 9).style('pointer-events', 'stroke').style('cursor', 'default');

  const tip = CS.tip(wrap);
  const both = (fa, fb) => `${fa} vs ${fb}`;
  const showCountry = (ev, code) => {
    const [px, py] = d3.pointer(ev, wrap);
    const a = A.get(code) || { reached: 0, imports: 0 }, b = B.get(code) || { reached: 0, imports: 0 };
    const day = (v) => (v.reached > 0 && v.arrival != null ? String(Math.round(v.arrival)) : '—');
    const d = dArr(code);
    tip.show(px, py, `${code === sel.country ? `${code} (source)` : code}: selected vs comparison`, [
      { label: 'Median arrival day', value: both(day(a), day(b)) },
      ...(Math.abs(d) >= 0.5 ? [{ label: 'Change', value: `${Math.round(Math.abs(d))} days ${d > 0 ? 'later' : 'earlier'}` }] : []),
      { label: 'Runs reaching it', value: both(CS.pct(a.reached), CS.pct(b.reached)) },
      { label: 'Importations per run', value: both(CS.num(a.imports), CS.num(b.imports)) }]);
  };
  over.on('pointermove', (ev, f) => showCountry(ev, f.country)).on('pointerleave', () => tip.hide());
  dotsBase.on('pointermove', (ev, d) => showCountry(ev, d.c.country)).on('pointerleave', () => tip.hide());
  const val = (v, f) => (v != null ? fmt(v) : `under ${fmt(f)}`);
  hits.on('pointermove', (ev, d) => {
    const [px, py] = d3.pointer(ev, wrap);
    tip.show(px, py, `${d.source} → ${d.target}: ${share ? 'share of importations' : 'importations per run'}`, [
      { label: 'Selected', value: val(d.a, fA) },
      { label: 'Comparison', value: val(d.b, fB) },
      { label: 'Change', value: `${d.delta > 0 ? '+' : '−'}${fmtD(d.delta)}` },
      ...(d.a == null || d.b == null ? [{ label: `“Under”: not among that scenario’s ${CS_MAP_ROUTES} busiest routes`, value: '' }] : [])]);
  }).on('pointerleave', () => tip.hide());
};

dash.draw('map', (el) => {
  if (csMapTimer) { csMapTimer.stop(); csMapTimer = null; }
  const p = CS.p(), prm = dash.params(), gid = csGeoId(p);
  const rid = `mroutes_${p.trigger}_${p.place}`, nRoutes = Number(prm.map_routes ?? 30);
  el.dataset.source = `${gid} ${rid} countries_geo world_shapes outcomes`;
  if (CS.notReady(el, CS.status('outcomes', 'countries_geo', 'world_shapes', rid, gid))) return;
  const o = CS.outcomes(), G = csGeo(p), R = CS.bySid(rid), pr = CS.pair(o, p), shapes = csShapes();
  const cs = dash.data('countries_geo').data;
  if (prm.map_which === 'change') {
    if (!pr.sel || !pr.cmp) return CS.message(el, 'One of the two scenarios was not run.');
    return csMapChange(el, p, pr.sel, pr.cmp, G, R, cs, shapes, nRoutes, prm.map_change || 'share');
  }
  const r = pr.sel;
  if (!r) return CS.message(el, 'This scenario was not run.');
  const metric = prm.map_metric || 'spread';
  const vals = G.get(r.sid) || new Map();
  const fillC = CS.color(0), seedC = CS.color(2), othC = CS.color(4);
  const maxArr = d3.max(cs, (c) => { const v = vals.get(c.country); return v && v.reached > 0 && c.country !== r.country ? v.arrival : null; }) || 1;
  const maxImp = d3.max(cs, (c) => (vals.get(c.country) || {}).imports) || 1;
  const level = (code, day) => {
    const v = vals.get(code);
    if (metric === 'spread') return csReachBy(v, day);
    if (!v) return 0;
    if (metric === 'reached') return v.reached || 0;
    if (metric === 'arrival') return v.reached > 0 && v.arrival != null ? 0.12 + 0.88 * (1 - v.arrival / (maxArr * 1.05)) : 0;
    return v.imports > 0 ? 0.12 + 0.88 * Math.sqrt(v.imports / maxImp) : 0;
  };

  el.replaceChildren();
  const leg = CS.div('cs-legend');
  leg.append(Object.assign(document.createElement('b'), { textContent: {
    spread: 'Colour: share of runs that had reached the country by the day shown',
    reached: 'Colour: share of runs reaching the country',
    arrival: 'Colour: median arrival day',
    imports: 'Colour: importations per run',
  }[metric] }));
  const key = (label, op) => { const s = document.createElement('span'); s.append(CS.swatch({ color: op ? fillC : 'var(--cds-chart-grid)', block: true, opacity: op || 1 }), document.createTextNode(label)); leg.append(s); };
  if (metric === 'reached' || metric === 'spread') { key('no runs', 0); key('half of runs', 0.5); key('all runs', 1); }
  else if (metric === 'arrival') { key('never reached', 0); key(`late (day ${Math.round(maxArr)})`, 0.2); key('early', 1); }
  else { key('none', 0); key('few importations', 0.3); key(`most (${CS.num(maxImp)} per run)`, 1); }
  leg.append(CS.legend([{ label: `Route from ${r.country}`, color: seedC }, { label: 'Route from another country', color: othC }]));
  el.append(leg);

  let dayLabel = null, countLabel = null, slider = null, button = null;
  if (metric === 'spread') {
    const bar = CS.div('cs-play');
    button = document.createElement('button'); button.type = 'button'; button.textContent = 'Play';
    slider = Object.assign(document.createElement('input'), { type: 'range', min: '0', max: String(CS_MAP_DAYS), step: '1', value: String(csMapDay) });
    slider.setAttribute('aria-label', 'Day of the run');
    const lab = document.createElement('span'); lab.append('Day ', (dayLabel = document.createElement('b')), ' · countries past their median arrival: ', (countLabel = document.createElement('b')));
    bar.append(button, slider, lab); el.append(bar);
  }

  const wrap = CS.div('cs-plot'); el.append(wrap);
  const { svg, proj, over, dots, dotsBase } = csWorld(wrap, shapes, cs, r.country,
    `World map: ${metric === 'spread' ? 'share of runs that had reached each country by the chosen day' : metric === 'reached' ? 'share of runs reaching each country' : metric === 'arrival' ? 'median arrival day by country' : 'importations by country'}, with the busiest routes for infected travellers`);
  over.style('fill', fillC);
  dots.style('fill', fillC);

  const centre = new Map(cs.map((c) => [c.country, [c.lon, c.lat]]));
  const routes = (R.get(r.sid) || []).slice(0, nRoutes).filter((d) => centre.has(d.source) && centre.has(d.target));
  const wid = d3.scaleSqrt().domain([0, d3.max(routes, (d) => d.mean) || 1]).range([0.4, nRoutes > 30 ? 4 : 5]);
  const arcs = svg.append('g').style('pointer-events', 'none').selectAll('path').data(routes.slice().reverse()).join('path')
    .attr('d', csArcPath(proj, centre))
    .style('fill', 'none').style('stroke', (d) => (d.source === r.country ? seedC : othC)).attr('stroke-width', (d) => wid(d.mean))
    .attr('stroke-opacity', nRoutes > 30 ? 0.6 : 0.8).attr('stroke-linecap', 'round');

  const paint = (day) => {
    over.attr('fill-opacity', (f) => level(f.country, day));
    if (metric === 'spread') {
      // Each route draws from its source toward its destination over CS_ARC_DAYS, starting on the destination's
      // median arrival day (among the runs that reach it): per-route timing is not in the export, only each route's total.
      arcs.each(function (d) {
        const L = this.__csLen ?? (this.__csLen = this.getTotalLength());
        const v = vals.get(d.target);
        const t0 = v && v.reached > 0 ? (v.arrival ?? v.arr_q25 ?? v.arr_q75) : null;
        const f = t0 == null ? 0 : Math.max(0, Math.min(1, (day - t0) / CS_ARC_DAYS));
        this.setAttribute('stroke-dasharray', `${L} ${L}`);
        this.setAttribute('stroke-dashoffset', String(L * (1 - f)));
      });
    }
    dots.attr('fill-opacity', (d) => level(d.c.country, day));
    if (dayLabel) {
      dayLabel.textContent = String(Math.round(day));
      countLabel.textContent = String(cs.filter((c) => { const md = csMedianDay(vals.get(c.country)); return md != null && md <= day; }).length);
    }
  };
  paint(csMapDay);
  if (slider) {
    const stop = () => { if (csMapTimer) { csMapTimer.stop(); csMapTimer = null; } button.textContent = 'Play'; };
    slider.addEventListener('input', () => { stop(); csMapDay = Number(slider.value); paint(csMapDay); });
    button.addEventListener('click', () => {
      if (csMapTimer) return stop();
      if (csMapDay >= CS_MAP_DAYS) csMapDay = 0;
      button.textContent = 'Pause';
      csMapTimer = d3.interval(() => {
        csMapDay = Math.min(CS_MAP_DAYS, csMapDay + 1);
        slider.value = String(csMapDay); paint(csMapDay);
        if (csMapDay >= CS_MAP_DAYS) stop();
      }, 60);
    });
  }

  const tip = CS.tip(wrap);
  const show = (ev, code) => {
    const [px, py] = d3.pointer(ev, wrap);
    const v = vals.get(code) || { reached: 0, arrival: null, imports: 0 };
    const rows = [['Runs reaching it', CS.pct(v.reached)],
      ['Arrival day, middle half', v.reached > 0 && v.arrival != null ? `${Math.round(v.arr_q25 ?? v.arrival)}–${Math.round(v.arr_q75 ?? v.arrival)} (median ${Math.round(v.arrival)})` : '—'],
      ['Importations per run', CS.num(v.imports)]];
    if (metric === 'spread') rows.unshift([`Reached by day ${Math.round(csMapDay)}`, CS.pct(csReachBy(v, csMapDay))]);
    tip.show(px, py, code === r.country ? `${code} (source country)` : code, rows.map(([label, value]) => ({ label, value })));
  };
  over.on('pointermove', (ev, f) => show(ev, f.country)).on('pointerleave', () => tip.hide());
  dotsBase.on('pointermove', (ev, d) => show(ev, d.c.country)).on('pointerleave', () => tip.hide());
});

// Where the six sources are (Compare sources): each source's airport, coordinates from data/OAG_coordinates_FINAL.csv,
// in the colour of its line in that tab's charts; the selected source larger and its country outlined. Click to select.
const CS_SRC_XY = { BuenosAires: [-58.535833, -34.822222, 'EZE'], Adelaide: [138.530556, -34.945, 'ADL'], Akita: [140.218611, 39.615556, 'AXT'],
  Munich: [11.786111, 48.353889, 'MUC'], Nairobi: [36.927778, -1.319167, 'NBO'], StLouis: [-90.37, 38.748611, 'STL'] };
const CS_SHORT_NAME = { USA: 'United States', ARE: 'UAE', GBR: 'United Kingdom', SGP: 'Singapore', HKG: 'Hong Kong' }; // short, or missing from the map shapes
dash.draw('src-map', (el) => {
  if (CS.notReady(el, CS.status('outcomes', 'countries_geo', 'world_shapes'))) return;
  const shapes = csShapes(), cs = dash.data('countries_geo').data, p = CS.p(), o = CS.outcomes();
  el.classList.remove('dash-skeleton');
  el.replaceChildren();
  const grid = CS.div('cs-srcmap-grid'), wrap = CS.div('cs-plot'), side = CS.div('cs-srcmap-side');
  grid.append(wrap, side); el.append(grid); // the table's column is in place before the map measures its width
  // No intervention is the same scenario at every threshold; one not run at the selected threshold takes the first.
  const base = (k) => CS.get(o, p.trigger, k, 'A', 0, p.threshold) || CS.get(o, p.trigger, k, 'A', 0, CS.thresholds(o, p.trigger, k)[0]);
  const idx = new Map(CS.PLACES.map(([, , c], i) => [c, i])), selC = (CS.PLACES.find(([k]) => k === p.place) || [])[2];
  const { svg, proj, over, dots } = csWorld(wrap, shapes, cs, selC, 'World map of the six outbreak sources, each at its airport');
  over.style('fill', (f) => (idx.has(f.country) ? CS.srcColor(idx.get(f.country)) : 'none')).attr('fill-opacity', 0.35).style('pointer-events', 'none');
  dots.style('fill', 'none');
  const name = new Map(shapes.map((f) => [f.country, f.name]));
  const pts = CS.PLACES.map(([k, city, c], i) => ({ k, city, c, i, code: CS_SRC_XY[k][2], xy: proj(CS_SRC_XY[k]), sel: k === p.place }));
  const g = svg.append('g').selectAll('g').data(pts).join('g').attr('transform', (d) => `translate(${d.xy[0]},${d.xy[1]})`).style('cursor', 'pointer');
  g.append('circle').attr('r', (d) => (d.sel ? 7 : 5)).style('fill', (d) => CS.srcColor(d.i))
    .style('stroke', (d) => (d.sel ? 'var(--color-fg)' : 'var(--color-panel)')).attr('stroke-width', (d) => (d.sel ? 2 : 1));
  const right = (d) => d.xy[0] > +svg.attr('width') * 0.8; // labels near the right edge go left of their dot
  g.append('text').attr('x', (d) => (right(d) ? -10 : 10)).attr('text-anchor', (d) => (right(d) ? 'end' : 'start')).attr('dy', '0.32em').text((d) => `${d.city} (${d.code})`).style('fill', 'var(--color-fg)').style('font-size', '12px')
    .style('font-weight', (d) => (d.sel ? 600 : 400)).style('paint-order', 'stroke').style('stroke', 'var(--color-panel)').attr('stroke-width', 3);
  const tip = CS.tip(wrap);
  g.on('pointermove', (ev, d) => {
    const [px, py] = d3.pointer(ev, wrap), r = base(d.k);
    tip.show(px, py, `${d.city}, ${name.get(d.c) || d.c}`, [{ label: 'Airport', value: d.code },
      ...(r ? [{ label: 'Global outbreak with no intervention', value: CS.pct(r[CS.col(p)]) }] : []),
      { label: d.sel ? 'The selected source' : 'Click to select this source', value: '' }]);
  }).on('pointerleave', () => tip.hide()).on('click', (ev, d) => dash.setParams({ place: d.k }));

  // Beside the map: each source with no intervention. Rows select the source, like the dots.
  const pop = new Map(cs.map((c) => [c.country, c.pop]));
  const table = document.createElement('table'); table.className = 'cs-srctable';
  const head = table.createTHead().insertRow();
  for (const h of ['Source', 'Country population', 'Global outbreak, no intervention', 'Global outbreak, selected', 'Biggest other exporter'])
    head.append(Object.assign(document.createElement('th'), { textContent: h }));
  const body = table.createTBody();
  for (const d of pts) {
    const r = base(d.k), tr = body.insertRow();
    tr.className = d.sel ? 'cs-sel-row' : ''; tr.title = d.sel ? 'The selected source' : 'Click to select this source';
    const c0 = tr.insertCell(), sw = Object.assign(document.createElement('span'), { className: 'cs-swatch' });
    sw.style.background = CS.srcColor(d.i);
    c0.append(sw, `${d.city} `, Object.assign(document.createElement('small'), { textContent: d.c }));
    tr.insertCell().textContent = pop.get(d.c) ? d3.format('.3~s')(pop.get(d.c)).replace('G', 'B') : '—';
    const rs = CS.get(o, p.trigger, d.k, p.strategy, p.cut, p.threshold);
    tr.insertCell().textContent = r ? CS.pct(r[CS.col(p)]) : '—';
    tr.insertCell().textContent = rs ? CS.pct(rs[CS.col(p)]) : 'not run';
    tr.insertCell().textContent = r && r.top_hub ? CS_SHORT_NAME[r.top_hub] || name.get(r.top_hub) || r.top_hub : '—';
    tr.addEventListener('click', () => dash.setParams({ place: d.k }));
  }
  side.append(table, CS.div('cs-note', `Global outbreak: share of the 500 runs, by the definition below, with no intervention and in the selected scenario (${CS.sname(p.strategy)}, ${p.cut}% travel reduction, threshold ${CS.thLabel(p.trigger, p.threshold)}). Biggest other exporter, with no intervention: the country besides the source that sends out the most infected travellers over the first 150 days.`));
});

// Across travel reductions: what each reduction buys. From the per-country arrival days (geo files) and the
// importation totals (outcomes); the source country itself is left out of the arrival measures.
// A country's median arrival day over all runs: the day by which half of all runs have reached it, runs that never
// reach it counting as never (null when fewer than half reach it at all). The inverse of csReachBy.
const csMedianDay = (v) => {
  if (!v || !(v.reached >= 0.5)) return null;
  const q2 = v.arrival ?? v.arr_q25 ?? v.arr_q75;
  if (q2 == null) return null;
  const q1 = v.arr_q25 ?? q2, q3 = v.arr_q75 ?? q2;
  const xs = [Math.max(0, q1 - (q2 - q1)), q1, q2, q3, q3 + (q3 - q2)], ys = [0, 0.25, 0.5, 0.75, 1];
  const f = 0.5 / v.reached; // the share of the runs that reach it needed to make half of all runs
  for (let i = 1; i < 5; i++) if (f <= ys[i]) return xs[i - 1] + ((xs[i] - xs[i - 1]) * (f - ys[i - 1])) / (ys[i] - ys[i - 1]);
  return xs[4];
};
const csCutReady = (el) => {
  const p = CS.p(), gid = csGeoId(p);
  el.dataset.source = `${gid} outcomes`;
  if (CS.notReady(el, CS.status('outcomes', gid))) return null;
  const o = CS.outcomes(), G = csGeo(p);
  return { p, at: (s, c) => CS.get(o, p.trigger, p.place, s, c, p.threshold), vals: (r) => G.get(r.sid) || new Map() };
};
// The selected strategy at the selected reduction against no intervention (Targeted Travel Restrictions Only with no
// reduction, each run's no-intervention twin), as figures.
dash.draw('cut-stats', (el) => {
  const ctx = csCutReady(el);
  if (!ctx) return;
  const { p, at, vals } = ctx;
  const r = at(p.strategy, p.cut), b = at('A', 0);
  if (!r || !b) return CS.message(el, 'This scenario was not run.');
  const pctChange = (v) => (v >= 0.995 && v < 1 ? d3.format('.2~%')(v) : d3.format('.0%')(v)); // 99.97%, not a rounded 100%
  const rel = (x, x0) => (r.sid === b.sid ? 'the no-intervention scenario'
    : x0 > 0 ? `${pctChange(Math.abs(1 - x / x0))} ${x <= x0 ? 'decrease' : 'increase'} from no intervention` : '');
  const hub = (q) => (q.imp_total > 0 ? 1 - q.imp_from_seed / q.imp_total : 0);
  const items = [
    ['Infected travellers leaving the source, per run', CS.num(r.exported_mean), rel(r.exported_mean, b.exported_mean)],
    ['Importations into other countries, per run', CS.num(r.imp_total), rel(r.imp_total, b.imp_total)],
    ['Exported by countries other than the source', d3.format('.0%')(hub(r)), `${d3.format('.0%')(hub(b))} with no intervention`],
  ];
  el.replaceChildren(...items.map(([label, big, sub]) => {
    const box = CS.div('cs-kpi');
    box.append(Object.assign(document.createElement('span'), { className: 'cs-label', textContent: label }),
      Object.assign(document.createElement('span'), { className: 'cs-big', textContent: big }),
      Object.assign(document.createElement('span'), { className: 'cs-sub', textContent: sub }));
    return box;
  }));
});

// Who exports the importations and how widely. Who: a stack, at the selected strategy, of importations flown from the
// source country and from the other countries the outbreak has reached, as shares or per run. How widely: routes and
// countries in use (an infected traveller in at least 5% of runs), a line per strategy.
const CS_NET = { routes: ['routes_used', 'Routes in use'], exporters: ['exporters_used', 'Exporting countries'] };
dash.draw('imp-width', (el) => {
  if (CS.notReady(el, CS.status('outcomes'))) return;
  const o = CS.outcomes(), p = CS.p(), metric = dash.params().net_metric || 'share', { at, name, ...xs } = CS.xAxis(el, o, p);
  if (CS_NET[metric]) {
    const [col, title] = CS_NET[metric];
    const series = CS.STRATS.map((s, i) => ({ label: CS.sname(s), tipLabel: CS.sshort(s), color: CS.color(i), width: s === p.strategy ? 3.2 : 1.6,
      pts: xs.xs.map((x) => { const r = at(p.place, s, x); return r ? { y: r[col] } : null; }) }));
    return CS.lines(el, { ...xs, series, height: 240, y: { fmt: d3.format(','), title }, aria: `${title}, by strategy and ${name}` });
  }
  const share = metric !== 'count';
  const scen = xs.xs.map((x) => at(p.place, p.strategy, x));
  if (!scen.some((r) => r && r.imp_total > 0)) return CS.message(el, 'No importations at these settings.');
  const country = (scen.find(Boolean) || {}).country || 'the source';
  const keys = [{ key: 'seed', label: `Exported by the source country (${country})`, color: CS.color(0) },
    { key: 'other', label: 'Exported by other countries', color: CS.color(1) }];
  CS.stack(el, { ...xs, yTitle: share ? 'Share of importations' : 'Importations per run', keys, abs: !share,
    value: (k, i) => { const r = scen[i]; if (!r || !(r.imp_total > 0)) return 0;
      const v = k === 'seed' ? r.imp_from_seed : r.imp_total - r.imp_from_seed; return share ? v / r.imp_total : v; },
    aria: `Importations exported by the source country and by other countries, by ${name} at the selected strategy` });
});
dash.draw('region-shift', (el) => {
  if (CS.notReady(el, CS.status('outcomes', 'regions'))) return;
  const o = CS.outcomes(), G = CS.bySid('regions'), p = CS.p(), { at, name, ...xs } = CS.xAxis(el, o, p);
  const scen = xs.xs.map((x) => at(p.place, p.strategy, x));
  const share = scen.map((r) => {
    const m = new Map(), rows = r ? G.get(r.sid) || [] : [], tot = d3.sum(rows, (d) => d.from_seed + d.from_other);
    if (tot > 0) for (const d of rows) m.set(d.region, (d.from_seed + d.from_other) / tot);
    return m;
  });
  const maxBy = new Map();
  share.forEach((m) => m.forEach((v, k) => maxBy.set(k, Math.max(maxBy.get(k) || 0, v))));
  const top = [...maxBy].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k]) => k);
  if (!top.length) return CS.message(el, 'No importations at these settings.');
  const keys = top.map((k, i) => ({ key: k, label: k, color: CS.color(i) })).concat([{ key: 'other', label: 'All other regions', color: 'var(--cds-chart-muted)' }]);
  CS.stack(el, { ...xs, yTitle: 'Share of importations', keys,
    value: (k, i) => { const m = share[i]; if (!m.size) return 0; return k === 'other' ? 1 - top.reduce((s, t) => s + (m.get(t) || 0), 0) : m.get(k) || 0; },
    aria: 'Share of importations landing in each region, by travel reduction' });
});
