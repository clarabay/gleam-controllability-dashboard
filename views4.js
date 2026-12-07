// Summary map: each country's cumulative attack rate (mean over runs) by week, animated over the run.
for (const id of ['ar_absolute_BuenosAires', 'ar_absolute_Adelaide', 'ar_absolute_Akita', 'ar_absolute_Munich', 'ar_absolute_Nairobi', 'ar_absolute_StLouis',
  'ar_per100k_BuenosAires', 'ar_per100k_Adelaide', 'ar_per100k_Akita', 'ar_per100k_Munich', 'ar_per100k_Nairobi', 'ar_per100k_StLouis']) {
  dash.loader(id, { description: 'Turns the file\'s columns into rows. A country missing for a scenario had no infections.', fn: ({ answer }) => {
    const { columns, data, meta } = answer; const n = data[0].length, rows = new Array(n);
    for (let i = 0; i < n; i++) { const r = {}; for (let j = 0; j < columns.length; j++) r[columns[j]] = data[j][i]; rows[i] = r; }
    return { data: rows, columns, meta };
  } });
}

const csArId = (p) => `ar_${p.trigger}_${p.place}`;
const csArIdx = {};
const csAr = (p) => {
  const id = csArId(p), d = dash.data(id);
  if (d.status !== 'ok') return null;
  let c = csArIdx[id];
  if (!c || c.rows !== d.data) {
    const m = new Map();
    for (const r of d.data) { let a = m.get(r.sid); if (!a) m.set(r.sid, (a = new Map())); a.set(r.country, r); }
    csArIdx[id] = c = { rows: d.data, m };
  }
  return c.m;
};
// Cumulative attack rate by week t: the final mean attack rate times a piecewise-linear curve through the weeks
// at which 10, 25, 50, 75 and 90% of it was reached (extended to 0 and 100% at the same slopes).
const csArAt = (v, t) => {
  if (!v || !(v.ar > 0)) return 0;
  const xs = [Math.max(0, v.w10 - (v.w25 - v.w10) * (0.1 / 0.15)), v.w10, v.w25, v.w50, v.w75, v.w90, v.w90 + (v.w90 - v.w75) * (0.1 / 0.15)];
  const ys = [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1];
  if (t <= xs[0]) return 0;
  if (t >= xs[6]) return v.ar;
  for (let i = 1; i < 7; i++) if (t < xs[i]) return v.ar * (ys[i - 1] + ((ys[i] - ys[i - 1]) * (t - xs[i - 1])) / Math.max(1e-9, xs[i] - xs[i - 1]));
  return v.ar;
};
let csArShapeCache = {}; // each page script has its own scope, so the outlines are parsed here too
const csArShapes = () => {
  const d = dash.data('world_shapes');
  if (d.status !== 'ok') return null;
  if (csArShapeCache.rows !== d.data) csArShapeCache = { rows: d.data, feats: d.data.map((r) => ({ country: r.country, name: r.name, inModel: !!r.in_model, geo: JSON.parse(r.geometry) })) };
  return csArShapeCache.feats;
};
const CS_AR_WEEKS = 52; // the map runs to the end of the first year
let csArTimer = null, csArWeek = 30;

dash.draw('armap', (el) => {
  if (csArTimer) { csArTimer.stop(); csArTimer = null; }
  const p = CS.p(), aid = csArId(p);
  el.dataset.source = `${aid} countries_geo world_shapes outcomes`;
  if (CS.notReady(el, CS.status('outcomes', 'countries_geo', 'world_shapes', aid))) return;
  const o = CS.outcomes(), A = csAr(p), shapes = csArShapes(), cs = dash.data('countries_geo').data;
  const none = dash.params().ar_which === 'none';
  const base = CS.get(o, p.trigger, p.place, 'A', 0, p.threshold);
  const r = none ? base : CS.get(o, p.trigger, p.place, p.strategy, p.cut, p.threshold);
  if (!r) return CS.message(el, 'This scenario was not run.');
  const vals = A.get(r.sid) || new Map();
  // One colour scale for every strategy: up to the highest final attack rate without intervention.
  const top = d3.max([...((base && A.get(base.sid)) || vals).values()], (v) => v.ar) || 0.01;
  const pop = new Map(cs.map((c) => [c.country, c.pop]));
  // The dashboard's blue, more opaque for a higher attack rate. The square stretches the top of the scale, so
  // countries near the same high attack rate still differ; the borders drawn over the fill keep neighbours apart.
  const blue = CS.color(0);
  const shade = (a) => 0.1 + 0.9 * Math.pow(Math.min(1, a / top), 2);
  el.replaceChildren();
  const leg = CS.div('cs-legend');
  leg.append(Object.assign(document.createElement('b'), { textContent: 'Colour: share of the country infected so far (mean over runs)' }));
  const key = (label, a) => { const s = document.createElement('span'); s.append(CS.swatch(a == null ? { color: 'var(--cds-chart-grid)', block: true } : { color: blue, block: true, opacity: shade(a) }), document.createTextNode(label)); leg.append(s); };
  key('none', null); key(CS.pct(top * 0.25), top * 0.25); key(CS.pct(top * 0.5), top * 0.5); key(CS.pct(top * 0.75), top * 0.75); key(CS.pct(top), top);
  el.append(leg);
  const bar = CS.div('cs-play');
  const button = document.createElement('button'); button.type = 'button'; button.textContent = 'Play';
  const slider = Object.assign(document.createElement('input'), { type: 'range', min: '0', max: String(CS_AR_WEEKS), step: '1', value: String(csArWeek) });
  slider.setAttribute('aria-label', 'Week of the run');
  const weekLab = document.createElement('b'), worldLab = document.createElement('b');
  const lab = document.createElement('span'); lab.append('Week ', weekLab, ' · world infected so far: ', worldLab);
  bar.append(button, slider, lab); el.append(bar);

  const wrap = CS.div('cs-plot'); el.append(wrap);
  const W = Math.max(280, wrap.clientWidth);
  const proj = d3.geoEqualEarth().fitWidth(W - 2, { type: 'Sphere' });
  const path = d3.geoPath(proj);
  const H = Math.ceil(path.bounds({ type: 'Sphere' })[1][1]) + 2;
  const svg = d3.select(wrap).append('svg').attr('width', W).attr('height', H).attr('role', 'img')
    .attr('aria-label', 'World map of the share of each country infected so far, by week of the run');
  svg.append('path').attr('d', path({ type: 'Sphere' })).style('fill', 'none').style('stroke', 'var(--cds-chart-grid)');
  svg.append('path').attr('d', path(d3.geoGraticule10())).style('fill', 'none').style('stroke', 'var(--cds-chart-grid)').attr('stroke-opacity', 0.4);
  svg.append('g').selectAll('path').data(shapes).join('path').attr('d', (f) => path(f.geo))
    .style('fill', 'var(--cds-chart-grid)').attr('fill-opacity', 0.55).style('stroke', 'var(--color-panel)').attr('stroke-width', 0.5);
  const over = svg.append('g').selectAll('path').data(shapes.filter((f) => f.inModel)).join('path').attr('d', (f) => path(f.geo));
  // Borders over the fill, and the source country outlined on top.
  svg.append('g').style('pointer-events', 'none').selectAll('path').data(shapes).join('path').attr('d', (f) => path(f.geo))
    .style('fill', 'none').style('stroke', 'var(--color-bg)').attr('stroke-width', 0.7);
  const srcShape = shapes.find((f) => f.country === r.country);
  if (srcShape) svg.append('path').attr('d', path(srcShape.geo)).style('fill', 'none').style('stroke', 'var(--color-fg)').attr('stroke-width', 1.6).style('pointer-events', 'none');
  const shapeSet = new Set(shapes.map((f) => f.country));
  const small = cs.filter((c) => !shapeSet.has(c.country)).map((c) => ({ c, xy: proj([c.lon, c.lat]) })).filter((d) => d.xy);
  const dotsBase = svg.append('g').selectAll('circle').data(small).join('circle').attr('cx', (d) => d.xy[0]).attr('cy', (d) => d.xy[1]).attr('r', 3)
    .style('fill', 'var(--cds-chart-grid)').style('stroke', 'var(--color-panel)').attr('stroke-width', 0.5);
  const dots = svg.append('g').style('pointer-events', 'none').selectAll('circle').data(small).join('circle').attr('cx', (d) => d.xy[0]).attr('cy', (d) => d.xy[1]).attr('r', 3).style('stroke', 'var(--color-bg)').attr('stroke-width', 0.6);
  over.style('fill', blue); dots.style('fill', blue);
  const op = (code, t) => { const a = csArAt(vals.get(code), t); return a > 0 ? shade(a) : 0; };
  const totalPop = d3.sum(cs, (c) => c.pop);
  const paint = (t) => {
    over.attr('fill-opacity', (f) => op(f.country, t));
    dots.attr('fill-opacity', (d) => op(d.c.country, t));
    weekLab.textContent = String(t);
    worldLab.textContent = CS.pct1(d3.sum(cs, (c) => csArAt(vals.get(c.country), t) * c.pop) / totalPop);
  };
  paint(csArWeek);
  const stop = () => { if (csArTimer) { csArTimer.stop(); csArTimer = null; } button.textContent = 'Play'; };
  slider.addEventListener('input', () => { stop(); csArWeek = Number(slider.value); paint(csArWeek); });
  button.addEventListener('click', () => {
    if (csArTimer) return stop();
    if (csArWeek >= CS_AR_WEEKS) csArWeek = 0;
    button.textContent = 'Pause';
    csArTimer = d3.interval(() => {
      csArWeek = Math.min(CS_AR_WEEKS, csArWeek + 1);
      slider.value = String(csArWeek); paint(csArWeek);
      if (csArWeek >= CS_AR_WEEKS) stop();
    }, 110);
  });
  const tip = CS.tip(wrap);
  const show = (ev, code) => {
    const [px, py] = d3.pointer(ev, wrap);
    const v = vals.get(code);
    tip.show(px, py, code === r.country ? `${code} (source country)` : code, [
      [`Infected by week ${csArWeek}`, CS.pct1(csArAt(v, csArWeek))],
      [`By week ${CS_AR_WEEKS}`, CS.pct1(csArAt(v, CS_AR_WEEKS))],
      ['By the end of the run (730 days)', CS.pct1(v ? v.ar : 0)],
      ['Half of that reached by', v ? `week ${Math.round(v.w50)}` : '—'],
      ['Population', d3.format('.3~s')(pop.get(code) || 0)],
    ].map(([label, value]) => ({ label, value })));
  };
  over.on('pointermove', (ev, f) => show(ev, f.country)).on('pointerleave', () => tip.hide());
  dotsBase.on('pointermove', (ev, d) => show(ev, d.c.country)).on('pointerleave', () => tip.hide());
});
