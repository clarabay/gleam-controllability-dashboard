// A small stand-in for the dashboard runtime the page scripts were written for (the `dash` object):
// data files are fetched on first use and turned into rows by the page's loaders, calcs are recomputed when their
// inputs or the parameters change, and every drawing in a visible section is redrawn after any change.
(() => {
  const FILES = window.CS_DATA_FILES || {}; // dataset id -> URL (written by the build script)
  const DEFAULTS = window.CS_DEFAULT_PARAMS || {};
  const params = { ...DEFAULTS };
  const loaders = {}, calcs = {}, draws = {}, onData = [];
  const store = {}, calcCache = {};

  let pending = false;
  const schedule = () => {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => { pending = false; run(); });
  };

  const load = (id) => {
    if (store[id]) return;
    const url = FILES[id];
    if (!url) { store[id] = { status: 'missing', data: [] }; return; }
    store[id] = { status: 'loading', data: [] };
    fetch(url)
      .then((r) => { if (!r.ok) throw new Error(`${r.status} ${r.statusText}: ${url}`); return r.json(); })
      .then((answer) => {
        const out = loaders[id] ? loaders[id].fn({ answer, items: [answer], args: {} }) : answer;
        const rows = Array.isArray(out) ? out : out.data;
        store[id] = { status: 'ok', data: rows, columns: out.columns || (rows[0] ? Object.keys(rows[0]) : []), meta: out.meta };
      })
      .catch((e) => { console.error(e); store[id] = { status: 'error', data: [], message: String(e) }; })
      .finally(schedule);
  };

  const calcData = (id) => {
    const c = calcs[id];
    const ins = c.inputs.map((i) => window.dash.data(i));
    const bad = ins.find((d) => d.status !== 'ok');
    if (bad) return { status: bad.status, data: null };
    const key = JSON.stringify(params), cached = calcCache[id];
    if (cached && cached.key === key && cached.ins.every((d, i) => d === ins[i].data)) return cached.res;
    let res;
    try { res = { status: 'ok', data: c.fn(...ins.map((d) => d.data)) }; } catch (e) { console.error(id, e); res = { status: 'error', data: null }; }
    calcCache[id] = { key, ins: ins.map((d) => d.data), res };
    return res;
  };

  const run = () => {
    for (const f of onData) { try { f(); } catch (e) { console.error(e); } }
    for (const [name, fns] of Object.entries(draws)) {
      document.querySelectorAll(`[data-draw="${name}"]`).forEach((el) => {
        if (el.closest('[hidden]')) return; // drawings in hidden tabs wait until they are shown
        for (const f of fns) { try { f(el); } catch (e) { console.error(name, e); } }
      });
    }
  };

  window.dash = {
    colors: ['var(--cs-c0)', 'var(--cs-c1)', 'var(--cs-c2)', 'var(--cs-c3)', 'var(--cs-c4)', 'var(--cs-c5)', 'var(--cs-c6)', 'var(--cs-c7)'],
    loader(id, o) { loaders[id] = o; },
    calc(id, o) { calcs[id] = o; },
    data(id) { if (calcs[id]) return calcData(id); load(id); return store[id]; },
    draw(name, fn) { if (typeof fn === 'function') (draws[name] ||= []).push(fn); else schedule(); },
    onData(fn) { onData.push(fn); schedule(); },
    params() { return { ...params }; },
    setParams(upd) { Object.assign(params, upd); schedule(); },
    resetParams() { for (const k of Object.keys(params)) delete params[k]; Object.assign(params, DEFAULTS); schedule(); },
    setLink(name) { history.replaceState(null, '', `#${name}`); },
    refresh() {},
  };

  // Redraw when a tab is shown or hidden, and when the window width changes.
  new MutationObserver((muts) => {
    if (muts.some((m) => m.target.classList && m.target.classList.contains('cs-section'))) schedule();
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['hidden'], subtree: true });
  let width = window.innerWidth;
  window.addEventListener('resize', () => { if (window.innerWidth !== width) { width = window.innerWidth; schedule(); } });
  document.addEventListener('DOMContentLoaded', schedule);
})();
