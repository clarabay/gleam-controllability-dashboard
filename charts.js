// Shared helpers: parameters, lookups and the chart drawers used by views.js.
(() => {
  const CS = (window.CS = {});
  CS.PLACES = [['BuenosAires', 'Buenos Aires', 'ARG'], ['Adelaide', 'Adelaide', 'AUS'], ['Akita', 'Akita', 'JPN'],
    ['Munich', 'Munich', 'DEU'], ['Nairobi', 'Nairobi', 'KEN'], ['StLouis', 'St. Louis', 'USA']];
  CS.placeName = Object.fromEntries(CS.PLACES.map(([k, n, c]) => [k, `${n} (${c})`]));
  CS.STRATS = ['A', 'B', 'C', 'D', 'E', 'F'];
  CS.SNAMES = {
    A: 'Targeted Travel Restrictions Only', B: 'Targeted Travel Restrictions + Source Mitigation',
    C: 'Targeted Travel Restrictions + Global Mitigation', D: 'Blanket Travel Restrictions Only',
    E: 'Blanket Travel Restrictions + Source Mitigation', F: 'Blanket Travel Restrictions + Global Mitigation',
  };
  CS.SSHORT = { A: 'Targeted only', B: 'Targeted + source', C: 'Targeted + global', D: 'Blanket only', E: 'Blanket + source', F: 'Blanket + global' };
  CS.sname = (s) => CS.SNAMES[s] || s;
  CS.sshort = (s) => CS.SSHORT[s] || s;
  CS.CODES = { BuenosAires: 'EZE', Adelaide: 'ADL', Akita: 'AXT', Munich: 'MUC', Nairobi: 'NBO', StLouis: 'STL' };
  CS.CUTS = [0, 25, 50, 75, 85, 90, 95, 99];
  CS.CUTOFFS = [1, 2, 3, 5, 10, 15, 20, 25, 30, 40, 50];
  CS.COMMON100K = [0, 0.1, 0.3, 0.5, 1, 2.5, 5, 7.5, 10];
  CS.color = (i) => dash.colors[i % dash.colors.length];
  // Sources have their own colours, none of them a strategy's: teal, brick, olive, brown, slate and grey (style.css).
  CS.srcColor = (i) => `var(--cs-s${i % 6})`;

  CS.p = () => {
    const p = dash.params();
    return {
      trigger: p.trigger || 'per100k', measure: p.measure || 'pb', cutoff: Number(p.cutoff ?? 5),
      place: p.place || 'BuenosAires', strategy: p.strategy || 'C', cut: Number(p.cut ?? 90),
      threshold: Number(p.threshold ?? 1), cmpStrategy: p.cmp_strategy || 'A', cmpCut: Number(p.cmp_cut ?? 0),
    };
  };
  CS.col = (p, measure) => `${measure || p.measure}_${p.cutoff}`;
  CS.defLabel = (p, measure) => `more than ${p.cutoff}% of ${(measure || p.measure) === 'pb' ? 'basins infected' : 'countries reached'}`;
  CS.key = (t, pl, s, c, h) => `${t}|${pl}|${s}|${+c}|${+h}`;

  let oc = {};
  CS.outcomes = () => {
    const d = dash.data('outcomes');
    if (d.status !== 'ok') return null;
    if (oc.rows !== d.data) {
      const m = new Map(), th = {};
      for (const r of d.data) {
        m.set(CS.key(r.trigger, r.place, r.strategy, r.cut, r.threshold), r);
        (th[r.trigger + '|' + r.place] ||= new Set()).add(+r.threshold);
      }
      for (const k in th) th[k] = [...th[k]].sort((a, b) => a - b);
      oc = { rows: d.data, m, th };
    }
    return oc;
  };
  CS.get = (o, t, pl, s, c, h) => o.m.get(CS.key(t, pl, s, c, h));
  CS.thresholds = (o, t, pl) => o.th[t + '|' + pl] || [];
  CS.pair = (o, p) => ({
    sel: CS.get(o, p.trigger, p.place, p.strategy, p.cut, p.threshold),
    cmp: CS.get(o, p.trigger, p.place, p.cmpStrategy, p.cmpCut, p.threshold),
  });
  const sidCache = {};
  CS.bySid = (id) => {
    const d = dash.data(id);
    if (d.status !== 'ok') return null;
    let c = sidCache[id];
    if (!c || c.rows !== d.data) {
      const m = new Map();
      for (const r of d.data) { let a = m.get(r.sid); if (!a) m.set(r.sid, (a = [])); a.push(r); }
      sidCache[id] = c = { rows: d.data, m };
    }
    return c.m;
  };
  CS.status = (...ids) => {
    for (const id of ids) { const s = dash.data(id).status; if (s !== 'ok') return s; }
    return 'ok';
  };
  // Change parameters, keeping the threshold one that was run for the source and trigger type.
  CS.set = (upd) => {
    const cur = CS.p();
    const next = { ...cur, ...('trigger' in upd ? { trigger: upd.trigger } : {}), ...('place' in upd ? { place: upd.place } : {}) };
    if (('trigger' in upd || 'place' in upd) && !('threshold' in upd)) {
      let h = cur.threshold;
      if (upd.trigger && upd.trigger !== cur.trigger) h = upd.trigger === 'per100k' ? 1 : 100;
      const o = CS.outcomes();
      const list = o ? CS.thresholds(o, next.trigger, next.place) : [];
      if (list.length && !list.includes(h)) h = list.reduce((a, b) => (Math.abs(b - h) < Math.abs(a - h) ? b : a));
      upd = { ...upd, threshold: h };
    }
    dash.setParams(upd);
  };

  CS.wilson = (p, n, z = 1.96) => {
    if (!n || p == null) return [null, null];
    const d = 1 + (z * z) / n, c = (p + (z * z) / (2 * n)) / d;
    const h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
    return [Math.max(0, c - h), Math.min(1, c + h)];
  };
  CS.pct = (v) => (v == null || isNaN(v) ? '—' : v > 0 && v < 0.005 ? '<1%' : v < 1 && v > 0.995 ? '>99%' : d3.format('.0%')(v));
  CS.pct1 = (v) => (v == null || isNaN(v) ? '—' : d3.format('.1%')(v));
  CS.pctShort = (v) => (v == null ? '' : v === 0 ? '0' : v < 0.005 ? '<1' : v > 0.995 && v < 1 ? '>99' : String(Math.round(v * 100)));
  CS.probTip = (pt) => `${CS.pct1(pt.y)} (${CS.pct1(pt.lo)}–${CS.pct1(pt.hi)})`; // 95% Wilson interval
  CS.num = (v) => (v == null || isNaN(v) ? '—' : Math.abs(v) >= 10000 ? d3.format('.3~s')(v) : Math.abs(v) >= 10 ? d3.format(',.0f')(v) : v === 0 ? '0' : d3.format('.2~r')(v));
  CS.thLabel = (t, h) => (t === 'per100k' ? `${h} per 100k` : `${d3.format(',')(h)} cases`);
  CS.thShort = (t, h) => (t === 'per100k' ? String(h) : d3.format(',')(h));
  CS.thTitle = (t) => (t === 'per100k' ? 'Trigger threshold (cases per 100k)' : 'Trigger threshold (cases)');
  // The x axis of the charts that run across scenarios, chosen in each chart's box (parameter x_<box id>): every travel
  // reduction at the selected threshold, or every threshold at the selected reduction (those run for all the given
  // sources). at(place, strategy, x).
  // The box's X scale menu (parameter xs_<box id>): linear (the default), log or even steps.
  CS.xKey = (el) => `x_${(el.closest('.cs-card')?.id || '').replace(/-/g, '_')}`;
  CS.xAxis = (el, o, p, places = [p.place]) => {
    const xScale = dash.params()[`xs_${CS.xKey(el).slice(2)}`] || 'linear';
    if (dash.params()[CS.xKey(el)] === 'threshold') {
      const xs = CS.thresholds(o, p.trigger, places[0]).filter((h) => places.every((k) => CS.thresholds(o, p.trigger, k).includes(h)));
      return { xs, xScale, at: (k, s, h) => CS.get(o, p.trigger, k, s, p.cut, h), xFmt: (h) => CS.thShort(p.trigger, h),
        tipTitle: (h) => `Threshold ${CS.thLabel(p.trigger, h)}`, xTitle: CS.thTitle(p.trigger), name: 'trigger threshold' };
    }
    return { xs: CS.CUTS, xScale, at: (k, s, c) => CS.get(o, p.trigger, k, s, c, p.threshold), xFmt: (c) => `${c}%`,
      tipTitle: (c) => `${c}% travel reduction`, xTitle: 'Travel reduction', name: 'travel reduction' };
  };

  // A rotated axis title longer than the plot is tall: smaller type, down to 9px, then cut with an ellipsis (full text on hover).
  CS.fitTitle = (t, room) => {
    const node = t.node(), full = node.textContent, w = node.getComputedTextLength();
    if (!w || w <= room) return;
    const size = parseFloat(getComputedStyle(node).fontSize) || 12, fit = Math.max(9, Math.floor((size * room) / w));
    node.style.fontSize = `${fit}px`;
    let txt = full;
    while (node.getComputedTextLength() > room && txt.length > 4) { txt = txt.slice(0, -2); node.textContent = `${txt.trimEnd()}…`; }
    if (txt !== full) t.append('title').text(full);
  };
  // An x position for each category of o.xs: o.xScale 'linear' or 'log' (symlog, so 0 fits) draws the values to scale,
  // anything else gives every value an equal step. Returns the position function and its labels' overlap check.
  CS.xPos = (o, range) => {
    if (o.xScale === 'linear' || o.xScale === 'log') {
      const x = o.xScale === 'log' ? d3.scaleSymlog().constant(d3.min(o.xs.filter((v) => v > 0)) || 1) : d3.scaleLinear();
      x.domain(d3.extent(o.xs)).range(range);
      return (v) => x(v);
    }
    const x = d3.scalePoint().domain(o.xs.map(String)).range(range);
    return (v) => x(String(v));
  };
  // Hide x labels that would overlap the one before them, always keeping the last.
  CS.thinLabels = (sel) => {
    const nodes = sel.nodes(), box = (n) => { const w = n.getComputedTextLength(), cx = +n.getAttribute('x'); return [cx - w / 2, cx + w / 2]; };
    const lastL = nodes.length ? box(nodes[nodes.length - 1])[0] : Infinity;
    let last = -Infinity;
    nodes.forEach((n, i) => {
      const [l, r] = box(n), isLast = i === nodes.length - 1;
      if (l < last + 6 || (!isLast && r > lastL - 6)) n.setAttribute('visibility', 'hidden'); else last = r;
    });
  };
  // The colour scale of CS.grid's cells: a 0-100% ramp in the first colour, as the cells shade it, and the
  // 'not run' grey.
  CS.ramp = (title) => {
    const d = CS.div('cs-ramp'), W = 220, H = 10, id = `cs-ramp-${Math.random().toString(36).slice(2)}`;
    d.append(CS.div('cs-ramp-title', title));
    const svg = d3.select(d).append('svg').attr('width', W + 32).attr('height', H + 18).attr('role', 'img').attr('aria-label', `${title}: colour scale from 0% to 100%`);
    const g = svg.append('defs').append('linearGradient').attr('id', id);
    g.append('stop').attr('offset', '0%').style('stop-color', CS.color(0)).style('stop-opacity', 0.06);
    g.append('stop').attr('offset', '100%').style('stop-color', CS.color(0)).style('stop-opacity', 1);
    svg.append('rect').attr('x', 16).attr('width', W).attr('height', H).attr('rx', 2).attr('fill', `url(#${id})`);
    svg.append('g').attr('class', 'cs-axis').selectAll('text').data([0, 0.25, 0.5, 0.75, 1]).join('text')
      .attr('x', (v) => 16 + v * W).attr('y', H + 14).attr('text-anchor', 'middle').text(d3.format('.0%'));
    const na = CS.div('cs-ramp-na'); na.append(Object.assign(document.createElement('span'), { className: 'cs-ramp-na-box' }), 'Not run');
    d.append(na);
    return d;
  };
  CS.div = (cls, text) => { const d = document.createElement('div'); if (cls) d.className = cls; if (text != null) d.textContent = text; return d; };
  CS.message = (el, text) => { el.classList.remove('dash-skeleton'); el.replaceChildren(); const p = document.createElement('p'); p.className = 'cs-msg'; p.textContent = text; el.append(p); };
  // true when the chart cannot draw yet; shows a placeholder or a failure message in its place
  CS.notReady = (el, st) => {
    if (st === 'loading') { el.replaceChildren(); el.classList.add('dash-skeleton'); return true; }
    el.classList.remove('dash-skeleton');
    if (st !== 'ok') { CS.message(el, st === 'error' ? 'This chart’s data failed to load.' : '—'); return true; }
    return false;
  };
  CS.swatch = (it) => {
    const i = document.createElement('i');
    i.className = 'cs-sw' + (it.dashed ? ' dashed' : '') + (it.block ? ' block' : '');
    if (it.block) i.style.background = it.color; else i.style.borderTopColor = it.color;
    if (it.opacity != null) i.style.opacity = String(it.opacity);
    return i;
  };
  CS.legend = (items) => {
    const d = CS.div('cs-legend');
    for (const it of items) { const s = document.createElement('span'); s.append(CS.swatch(it), document.createTextNode(it.label)); d.append(s); }
    return d;
  };
  CS.tip = (wrap) => {
    const t = CS.div('cs-tip'); t.hidden = true; wrap.append(t);
    return {
      show(x, y, title, rows) {
        t.replaceChildren(CS.div('cs-tip-h', title));
        for (const r of rows) {
          const line = CS.div('cs-tip-r');
          if (r.color) line.append(CS.swatch(r));
          const a = document.createElement('span'); a.textContent = r.label;
          const b = document.createElement('b'); b.textContent = r.value;
          line.append(a, b); t.append(line);
        }
        t.hidden = false;
        const W = wrap.clientWidth, tw = t.offsetWidth, th = t.offsetHeight;
        let left = x + 14; if (left + tw > W) left = Math.max(0, x - tw - 14);
        let top = y - th - 10; if (top < 0) top = y + 14;
        t.style.left = left + 'px'; t.style.top = top + 'px';
      },
      hide() { t.hidden = true; },
    };
  };
  CS.logTicks = (lo, max) => { const t = [0]; for (let v = lo; v <= max * 1.0001; v *= 10) t.push(v); return t; };

  // Line chart. o: {xs, xLinear, xFmt, tipTitle, xTitle, series:[{label,color,dashed,width,pts:[{y,lo,hi}|null], tip}],
  //   y:{log, max, fmt, title}, band:[x0,x1], vline, extraLegend, dots, height, aria}
  CS.lines = (el, o) => {
    el.classList.remove('dash-skeleton');
    el.replaceChildren();
    if (o.legend !== false) el.append(CS.legend([...o.series.filter((s) => !s.noLegend).map((s) => ({ label: s.label, color: s.color, dashed: s.dashed, block: s.area, opacity: s.opacity != null && !s.area ? s.opacity : null })), ...(o.extraLegend || [])]));
    if (o.title) el.append(CS.div('cs-heat-title', o.title));
    const wrap = CS.div('cs-plot'); el.append(wrap);
    const W = Math.max(160, wrap.clientWidth || el.clientWidth), H = o.height || 230;
    const svg = d3.select(wrap).append('svg').attr('width', W).attr('height', H).attr('role', 'img').attr('aria-label', o.aria);
    const vals = o.series.flatMap((s) => s.pts.filter(Boolean).flatMap((p) => [p.y, p.hi ?? p.y])).filter((v) => v != null && isFinite(v));
    const ymax = o.y.max ?? (d3.max(vals) || 1);
    let y, ticks;
    if (o.y.log) {
      const pos = vals.filter((v) => v > 0);
      const lo = Math.pow(10, Math.floor(Math.log10(Math.max(1e-3, d3.min(pos) || 1))));
      const top = Math.pow(10, Math.ceil(Math.log10(Math.max(ymax, lo * 10))));
      y = d3.scaleSymlog().constant(lo).domain([0, top]);
      ticks = CS.logTicks(lo, top);
      if (ticks.length > 7) ticks = ticks.filter((v, i) => v === 0 || i % 2 === ticks.length % 2);
    } else {
      y = d3.scaleLinear().domain([Math.min(0, d3.min(vals) ?? 0), ymax]); // below 0 only when a value is
      if (o.y.max == null) y.nice();
      ticks = y.ticks(5);
    }
    const gy = svg.append('g').attr('class', 'cs-axis');
    const labels = gy.selectAll('text').data(ticks).join('text').text(o.y.fmt);
    const lw = d3.max(labels.nodes(), (n) => n.getComputedTextLength()) || 24;
    const m = { l: lw + 12 + (o.y.title ? 18 : 0), r: 14, t: 8, b: o.xTitle ? 42 : 26 };
    y.range([H - m.b, m.t]);
    gy.selectAll('line').data(ticks).join('line').attr('class', 'cs-gridline').attr('x1', m.l).attr('x2', W - m.r).attr('y1', (d) => y(d)).attr('y2', (d) => y(d));
    labels.attr('x', m.l - 6).attr('y', (d) => y(d)).attr('dy', '0.32em').attr('text-anchor', 'end');
    let lastY = Infinity; // hide tick labels closer than 14px to the one below (a log scale bunches them near 0)
    labels.each(function (d) { const py = y(d); if (lastY - py < 14) this.setAttribute('visibility', 'hidden'); else lastY = py; });
    const x = o.xLinear ? d3.scaleLinear().domain(d3.extent(o.xs)).range([m.l + 4, W - m.r]) : null;
    const X = o.xLinear ? (v) => x(v) : CS.xPos(o, [m.l + 10, W - m.r - 6]);
    const gx = svg.append('g').attr('class', 'cs-axis');
    gx.append('line').attr('class', 'cs-axisline').attr('x1', m.l).attr('x2', W - m.r).attr('y1', H - m.b).attr('y2', H - m.b);
    const xt = o.xLinear ? x.ticks(Math.max(2, Math.floor((W - m.l) / 55))).filter(Number.isInteger) : o.xs;
    CS.thinLabels(gx.selectAll('text').data(xt).join('text').attr('x', X).attr('y', H - m.b + 16).attr('text-anchor', 'middle').text(o.xFmt));
    if (o.xTitle) svg.append('text').attr('class', 'cs-axis-title').attr('x', (m.l + W - m.r) / 2).attr('y', H - 6).attr('text-anchor', 'middle').text(o.xTitle);
    const yTitle = (o.y && o.y.title) || o.yTitle;
    if (yTitle) CS.fitTitle(svg.append('text').attr('class', 'cs-axis-title').attr('transform', `translate(11,${(m.t + H - m.b) / 2}) rotate(-90)`).attr('text-anchor', 'middle').text(yTitle), H - m.b - m.t);
    if (o.band && o.band[0] != null) {
      const b0 = Math.max(X(o.xs[0]), X(o.band[0])), b1 = Math.min(X(o.xs[o.xs.length - 1]), X(o.band[1]));
      if (b1 >= b0) svg.append('rect').attr('x', b0).attr('y', m.t).attr('width', Math.max(2, b1 - b0)).attr('height', H - m.b - m.t).style('fill', 'var(--cds-chart-muted)').attr('fill-opacity', 0.35);
    }
    if (o.vline != null) svg.append('line').attr('class', 'cs-ref').attr('x1', X(o.vline)).attr('x2', X(o.vline)).attr('y1', m.t).attr('y2', H - m.b);
    for (const s of o.series) {
      const pts = o.xs.map((xv, i) => (s.pts[i] && s.pts[i].y != null && isFinite(s.pts[i].y) ? { x: xv, ...s.pts[i] } : null));
      if (s.area) { // a filled band from lo to hi, no line
        const ar = d3.area().defined((d) => d && d.lo != null && d.hi != null).x((d) => X(d.x)).y0((d) => y(d.lo)).y1((d) => y(d.hi));
        svg.append('path').attr('d', ar(pts)).style('fill', s.color).attr('fill-opacity', s.opacity ?? 0.18).attr('stroke', 'none');
        continue;
      }
      const line = d3.line().defined((d) => d).x((d) => X(d.x)).y((d) => y(d.y));
      svg.append('path').attr('d', line(pts)).attr('fill', 'none').style('stroke', s.color).attr('stroke-width', s.width || 2)
        .attr('stroke-dasharray', s.dashed ? '5 4' : null).attr('stroke-linejoin', 'round').attr('stroke-opacity', s.opacity ?? 1);
      if (o.dots !== false) svg.append('g').selectAll('circle').data(pts.filter(Boolean)).join('circle')
        .attr('cx', (d) => X(d.x)).attr('cy', (d) => y(d.y)).attr('r', s.width > 2 ? 3 : 2.2).style('fill', s.color).attr('fill-opacity', s.opacity ?? 1);
    }
    const tip = CS.tip(wrap);
    const focus = svg.append('line').attr('class', 'cs-focus').attr('y1', m.t).attr('y2', H - m.b).style('visibility', 'hidden');
    svg.append('rect').attr('x', m.l).attr('y', 0).attr('width', Math.max(0, W - m.l - m.r)).attr('height', H - m.b).attr('fill', 'transparent')
      .on('pointermove', (ev) => {
        const [px, py] = d3.pointer(ev);
        const i = d3.minIndex(o.xs, (v) => Math.abs(X(v) - px));
        const xv = o.xs[i];
        focus.attr('x1', X(xv)).attr('x2', X(xv)).style('visibility', 'visible');
        tip.show(X(xv), py, (o.tipTitle || o.xFmt)(xv), o.series.map((s) => {
          const pt = s.pts[i];
          return { label: s.tipLabel || s.label, color: s.color, dashed: s.dashed, value: pt && pt.y != null ? (s.tip || ((q) => o.y.fmt(q.y)))(pt) : (pt && pt.note) || 'not run' };
        }));
      })
      .on('pointerleave', () => { focus.style('visibility', 'hidden'); tip.hide(); });
  };

  // Horizontal bars, one row each, stacked parts. o: {rows:[{label, parts:[{v,color}], tip:[[label,value]]}], fmt, legend, aria}
  CS.hbars = (el, o) => {
    el.classList.remove('dash-skeleton');
    el.replaceChildren();
    if (o.legend) el.append(CS.legend(o.legend));
    const wrap = CS.div('cs-plot'); el.append(wrap);
    const W = Math.max(220, wrap.clientWidth || el.clientWidth), rh = 20, m = { t: 2, b: 2 };
    const H = m.t + m.b + rh * o.rows.length + (o.xTitle ? 18 : 0);
    const svg = d3.select(wrap).append('svg').attr('width', W).attr('height', H).attr('role', 'img').attr('aria-label', o.aria);
    if (o.xTitle) svg.append('text').attr('class', 'cs-axis-title').attr('x', W / 2).attr('y', H - 4).attr('text-anchor', 'middle').text(o.xTitle);
    const lab = svg.append('g').attr('class', 'cs-axis').selectAll('text').data(o.rows).join('text').text((d) => d.label);
    const lw = Math.min(W * 0.5, d3.max(lab.nodes(), (n) => n.getComputedTextLength()) || 0);
    const vals = svg.append('g').attr('class', 'cs-axis').selectAll('text').data(o.rows).join('text').text((d) => o.fmt(d3.sum(d.parts, (q) => q.v)));
    const vw = d3.max(vals.nodes(), (n) => n.getComputedTextLength()) || 0;
    const l = lw + 10, r = vw + 10;
    const max = d3.max(o.rows, (d) => d3.sum(d.parts, (q) => q.v)) || 1;
    const x = d3.scaleLinear().domain([0, max]).range([0, Math.max(20, W - l - r)]);
    lab.attr('x', l - 6).attr('y', (d, i) => m.t + i * rh + rh / 2).attr('dy', '0.32em').attr('text-anchor', 'end');
    vals.attr('x', (d) => l + x(d3.sum(d.parts, (q) => q.v)) + 4).attr('y', (d, i) => m.t + i * rh + rh / 2).attr('dy', '0.32em');
    const g = svg.append('g').selectAll('g').data(o.rows).join('g').attr('transform', (d, i) => `translate(${l},${m.t + i * rh + 3})`);
    g.each(function (d) {
      let acc = 0;
      for (const q of d.parts) {
        d3.select(this).append('rect').attr('x', x(acc)).attr('width', Math.max(q.v > 0 ? 1 : 0, x(q.v))).attr('height', rh - 6).attr('rx', 2).style('fill', q.color);
        acc += q.v;
      }
    });
    const tip = CS.tip(wrap);
    g.append('rect').attr('x', -l).attr('y', -3).attr('width', W).attr('height', rh).attr('fill', 'transparent')
      .on('pointermove', (ev, d) => { const [px, py] = d3.pointer(ev, wrap); tip.show(px, py, d.label, d.tip.map(([label, value]) => ({ label, value }))); })
      .on('pointerleave', () => tip.hide());
  };

  // 100% stacked areas. o: {xs, xFmt, xTitle, tipTitle, keys:[{key,label,color}], value(key, i) -> share, aria, height}
  CS.stack = (el, o) => {
    el.classList.remove('dash-skeleton');
    el.replaceChildren();
    el.append(CS.legend(o.keys.map((k) => ({ label: k.label, color: k.color, block: true }))));
    const wrap = CS.div('cs-plot'); el.append(wrap);
    const W = Math.max(240, wrap.clientWidth || el.clientWidth), H = o.height || 240, m = { l: o.yTitle ? 62 : 44, r: 12, t: 8, b: 42 };
    const data = o.xs.map((xv, i) => { const d = { x: xv }; for (const k of o.keys) d[k.key] = Math.max(0, o.value(k.key, i) || 0); return d; });
    const series = d3.stack().keys(o.keys.map((k) => k.key))(data);
    const X = CS.xPos(o, [m.l + 6, W - m.r - 6]);
    const y = d3.scaleLinear().domain([0, o.abs ? d3.max(series[series.length - 1], (d) => d[1]) || 1 : 1]).range([H - m.b, m.t]); // o.abs: counts, not shares
    if (o.abs) y.nice();
    const svg = d3.select(wrap).append('svg').attr('width', W).attr('height', H).attr('role', 'img').attr('aria-label', o.aria);
    const gy = svg.append('g').attr('class', 'cs-axis');
    const ticks = o.abs ? y.ticks(5) : [0, 0.25, 0.5, 0.75, 1];
    gy.selectAll('line').data(ticks).join('line').attr('class', 'cs-gridline').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y).attr('y2', y);
    gy.selectAll('text').data(ticks).join('text').attr('x', m.l - 6).attr('y', y).attr('dy', '0.32em').attr('text-anchor', 'end').text(o.abs ? CS.num : d3.format('.0%'));
    const color = new Map(o.keys.map((k) => [k.key, k.color]));
    svg.append('g').selectAll('path').data(series).join('path').style('fill', (s) => color.get(s.key)).attr('fill-opacity', 0.85)
      .style('stroke', 'var(--color-panel)').attr('stroke-width', 0.5)
      .attr('d', d3.area().x((d) => X(d.data.x)).y0((d) => y(d[0])).y1((d) => y(d[1])));
    const gx = svg.append('g').attr('class', 'cs-axis');
    CS.thinLabels(gx.selectAll('text').data(o.xs).join('text').attr('x', X).attr('y', H - m.b + 16).attr('text-anchor', 'middle').text(o.xFmt));
    if (o.xTitle) svg.append('text').attr('class', 'cs-axis-title').attr('x', (m.l + W - m.r) / 2).attr('y', H - 6).attr('text-anchor', 'middle').text(o.xTitle);
    const yTitle = (o.y && o.y.title) || o.yTitle;
    if (yTitle) CS.fitTitle(svg.append('text').attr('class', 'cs-axis-title').attr('transform', `translate(11,${(m.t + H - m.b) / 2}) rotate(-90)`).attr('text-anchor', 'middle').text(yTitle), H - m.b - m.t);
    const tip = CS.tip(wrap);
    const focus = svg.append('line').attr('class', 'cs-focus').attr('y1', m.t).attr('y2', H - m.b).style('visibility', 'hidden');
    svg.append('rect').attr('x', m.l).attr('width', Math.max(0, W - m.l - m.r)).attr('height', H - m.b).attr('fill', 'transparent')
      .on('pointermove', (ev) => {
        const [px, py] = d3.pointer(ev);
        const i = d3.minIndex(o.xs, (v) => Math.abs(X(v) - px)), xv = o.xs[i];
        focus.attr('x1', X(xv)).attr('x2', X(xv)).style('visibility', 'visible');
        const tot = d3.sum(o.keys, (k) => data[i][k.key]);
        tip.show(X(xv), py, (o.tipTitle || o.xFmt)(xv), o.keys.slice().reverse().map((k) => ({ label: k.label, color: k.color, block: true,
          value: o.abs ? `${CS.num(data[i][k.key])} (${d3.format('.1%')(tot > 0 ? data[i][k.key] / tot : 0)})` : d3.format('.1%')(data[i][k.key]) })));
      })
      .on('pointerleave', () => { focus.style('visibility', 'hidden'); tip.hide(); });
  };

  // Probability grid. o: {rows:[labels], cols:[labels], cell(ri, ci) -> {v, sel, tip:[[label,value]], title, click} | null, aria, rowW}
  CS.grid = (wrap, o) => {
    const W = Math.max(150, wrap.clientWidth), ch = o.ch || 20;
    const svg = d3.select(wrap).append('svg').attr('role', 'img').attr('aria-label', o.aria);
    const rl = svg.append('g').attr('class', 'cs-axis').selectAll('text').data(o.rows).join('text').text((d) => d);
    const lw = d3.max(rl.nodes(), (n) => n.getComputedTextLength()) || 20;
    const m = { l: lw + 8 + (o.rowTitle ? 16 : 0), r: 2, t: o.top ? 18 : 2, b: (o.top ? 4 : 22) + (o.colTitle ? 16 : 0) };
    const cw = (W - m.l - m.r) / o.cols.length, H = m.t + ch * o.rows.length + m.b;
    svg.attr('width', W).attr('height', H);
    rl.attr('x', m.l - 6).attr('y', (d, i) => m.t + i * ch + ch / 2).attr('dy', '0.32em').attr('text-anchor', 'end');
    const cl = svg.append('g').attr('class', 'cs-axis').selectAll('text').data(o.cols).join('text').text((d) => d)
      .attr('x', (d, i) => m.l + (i + 0.5) * cw).attr('y', o.top ? 12 : H - 6 - (o.colTitle ? 16 : 0)).attr('text-anchor', 'middle');
    if (o.colTitle) svg.append('text').attr('class', 'cs-axis-title').attr('x', m.l + (W - m.l - m.r) / 2).attr('y', H - 4).attr('text-anchor', 'middle').text(o.colTitle);
    if (o.rowTitle) svg.append('text').attr('class', 'cs-axis-title').attr('transform', `translate(10,${m.t + (ch * o.rows.length) / 2}) rotate(-90)`).attr('text-anchor', 'middle').text(o.rowTitle);
    let last = -Infinity;
    cl.each(function () {
      const w = this.getComputedTextLength(), cx = +this.getAttribute('x');
      if (cx - w / 2 < last + 4) this.setAttribute('visibility', 'hidden'); else last = cx + w / 2;
    });
    const cells = [];
    o.rows.forEach((_, ri) => o.cols.forEach((__, ci) => { const c = o.cell(ri, ci); if (c) cells.push({ ri, ci, ...c }); }));
    const g = svg.append('g').selectAll('g').data(cells).join('g').attr('transform', (d) => `translate(${m.l + d.ci * cw},${m.t + d.ri * ch})`)
      .style('cursor', (d) => (d.click ? 'pointer' : null));
    g.append('rect').attr('width', Math.max(1, cw - 1)).attr('height', ch - 1).attr('rx', 2)
      .style('fill', (d) => (d.v == null ? 'var(--cds-chart-grid)' : CS.color(0))).attr('fill-opacity', (d) => (d.v == null ? 0.4 : 0.06 + 0.94 * d.v));
    if (!o.noText && cw >= 24) g.append('text').attr('class', 'cs-cell').attr('x', cw / 2).attr('y', ch / 2).attr('dy', '0.32em').attr('text-anchor', 'middle')
      .style('fill', (d) => (d.v != null && d.v > 0.55 ? 'var(--color-bg)' : 'var(--color-fg)')).text((d) => CS.pctShort(d.v));
    const sel = cells.find((d) => d.sel);
    if (sel) svg.append('rect').attr('class', 'cs-sel').attr('x', m.l + sel.ci * cw).attr('y', m.t + sel.ri * ch).attr('width', Math.max(1, cw - 1)).attr('height', ch - 1).attr('rx', 2);
    const tip = CS.tip(wrap);
    g.on('pointerenter', (ev, d) => tip.show(m.l + (d.ci + 0.5) * cw, m.t + d.ri * ch, d.title, d.tip.map(([label, value]) => ({ label, value }))))
      .on('pointerleave', () => tip.hide())
      .on('click', (ev, d) => d.click && d.click());
  };
})();
