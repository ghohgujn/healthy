// Журнал со стикерами: за что дают наборы, что внутри, повторки и слияние двух телефонов. Чистые функции: браузер (window.HFAlbumCore) и тесты (module.exports).
(function (root) {
  'use strict';
  const PLACE_MAX = 90, PAGES = 4, PIC_PAGE = 1, SWAP = 3;
  const BIG_FIRE = [30, 60, 100, 200, 365];
  const plural = (n, a, b, c) => { const m = n % 10, h = n % 100; return m === 1 && h !== 11 ? a : m >= 2 && m <= 4 && (h < 12 || h > 14) ? b : c; };
  const days = n => `${n} ${plural(n, 'день', 'дня', 'дней')}`;
  const obj = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  const okId = s => typeof s === 'string' && /^[a-z0-9]{2,10}$/.test(s);
  const num = (v, lo, hi, d) => Number.isFinite(+v) && v !== null && v !== '' ? Math.max(lo, Math.min(hi, +v)) : d;

  // приводим к виду, с которым не страшно работать: битые данные отбрасываем
  function valid(a) {
    a = obj(a); const out = { packs: {}, open: {}, swaps: {}, place: [], at: num(a.at, 0, 9e15, 0) };
    for (const [k, v] of Object.entries(obj(a.packs)).slice(0, 600)) out.packs[k] = v ? 1 : 0;
    for (const [k, v] of Object.entries(obj(a.open)).slice(0, 600)) if (Array.isArray(v)) out.open[k] = v.filter(okId).slice(0, 8);
    for (const [k, v] of Object.entries(obj(a.swaps)).slice(0, 400)) if (v && Array.isArray(v.o) && okId(v.n)) out.swaps[k] = { o: v.o.filter(okId).slice(0, SWAP), n: v.n };
    out.place = places(a.place); return out;
  }
  const places = p => (Array.isArray(p) ? p : []).filter(s => s && okId(s.s)).slice(0, PLACE_MAX).map(s => ({ s: s.s, p: Math.round(num(s.p, 0, PAGES - 1, 0)), x: Math.round(num(s.x, 0, 100, 50) * 10) / 10, y: Math.round(num(s.y, 0, 100, 50) * 10) / 10, r: Math.round(num(s.r, -360, 360, 0)), k: Math.round(num(s.k, 0.5, 2.2, 1) * 100) / 100 }));

  // сколько каких стикеров есть: из наборов минус отданные повторки плюс полученные за обмен
  function counts(a) {
    const n = {}, up = (id, d) => { n[id] = (n[id] || 0) + d; };
    for (const v of Object.values(a.open)) v.forEach(id => up(id, 1));
    for (const v of Object.values(a.swaps)) { v.o.forEach(id => up(id, -1)); up(v.n, 1); }
    for (const id of Object.keys(n)) if (n[id] <= 0) delete n[id];
    return n;
  }
  // наклеить можно только то, что есть; лишнее (после слияния двух телефонов) не показываем
  function glued(a, have = counts(a)) { const left = { ...have }; return a.place.filter(s => left[s.s] > 0 && left[s.s]--); }
  function loose(a) { const n = counts(a); glued(a).forEach(s => { if (!--n[s.s]) delete n[s.s]; }); return n; }

  function merge(a, b) {
    a = valid(a); b = valid(b); const packs = { ...a.packs }; for (const [k, v] of Object.entries(b.packs)) packs[k] = Math.max(v, packs[k] || 0);
    // один и тот же набор открыли на двух телефонах: остаётся тот, что первым попал в облако
    const top = b.at > a.at ? b : a; return { packs, open: { ...a.open, ...b.open }, swaps: { ...a.swaps, ...b.swaps }, place: top.place, at: top.at };
  }

  /* ---------- за что дают ---------- */
  // o: { meals, norm: дней в норме, streak: лучшая серия, medals: [id], pic: картина собрана }
  function earned(o) {
    const L = []; if (o.meals) L.push('hi');
    if (o.norm >= 1) L.push('n1'); if (o.norm >= 3) L.push('n3'); for (let i = 7; i <= o.norm; i += 7) L.push(`n${i}`);
    if (o.streak >= 3) L.push('f3'); for (let i = 7; i <= o.streak; i += 7) L.push(`f${i}`); BIG_FIRE.forEach(d => { if (o.streak >= d) L.push(`f${d}`); });
    for (const m of o.medals || []) if (m !== 'first' && m !== 'n1' && !/^s\d+$/.test(m)) L.push(`m-${m}`);
    if (o.pic) L.push('pic'); return L;
  }
  function info(id, medalName = () => '') {
    const n = +id.slice(1), k = id[0];
    if (id === 'hi') return { title: 'Подарок для начала', big: true }; if (id === 'pic') return { title: 'Картина собрана', big: true };
    if (id.startsWith('m-')) return { title: `Медаль «${medalName(id.slice(2)) || 'за достижение'}»`, big: false };
    if (k === 'n') return { title: n === 1 ? 'Первый день в норме' : `${days(n)} в норме`, big: n >= 7 };
    return { title: `${days(n)} огня`, big: BIG_FIRE.includes(n) || n === 7 };
  }
  // ближайшие награды с прогрессом
  function next(o) {
    const n = o.norm < 1 ? 1 : o.norm < 3 ? 3 : (Math.floor(o.norm / 7) + 1) * 7, s = o.streak || 0, f = Math.min(s < 3 ? 3 : (Math.floor(s / 7) + 1) * 7, BIG_FIRE.find(d => d > s) || 1e9);
    return [{ id: `f${f}`, have: Math.min(o.run ?? s, f), need: f }, { id: `n${n}`, have: o.norm, need: n }];
  }
  /* первый запуск у тех, кто давно с нами: не вываливаем сразу двадцать наборов, а даём подарок и четыре самых весомых */
  function start(ids) {
    const w = id => id === 'hi' ? 1e6 : (info(id).big ? 1000 : 0) + (+id.slice(1) || 1), keep = new Set(ids.slice().sort((a, b) => w(b) - w(a)).slice(0, 5));
    return Object.fromEntries(ids.map(id => [id, keep.has(id) ? 1 : 0]));
  }

  /* ---------- что внутри ---------- */
  // lib: { list: [{ id, r }], pieces: [id] }; повторки бывают, но того, чего нет, чуть больше
  function roll(big, have, lib, rnd = Math.random) {
    const out = [], pick = a => a[Math.min(a.length - 1, Math.floor(rnd() * a.length))];
    const one = pool => { const free = pool.filter(id => !out.includes(id)), P = free.length ? free : pool, miss = P.filter(id => !have[id]); return miss.length && rnd() < 0.4 ? pick(miss) : pick(P); };
    const size = big ? 5 : 3;
    for (let i = 0; i < size; i++) {
      if (i === 1 && (big || rnd() < 0.6)) { out.push(one(lib.pieces)); continue; }
      const q = rnd(), last = i === size - 1, r = big && last ? (q < 0.25 ? 2 : 1) : q < 0.05 ? 2 : q < 0.25 ? 1 : 0;
      out.push(one(lib.list.filter(s => s.r === r).map(s => s.id)));
    }
    return out;
  }
  // обмен: три лишних (не наклеенных) стикера на один, которого ещё нет
  function swapPlan(a, lib) {
    const have = counts(a), free = loose(a), rar = Object.fromEntries(lib.list.map(s => [s.id, s.r])), extra = [];
    for (const [id, n] of Object.entries(free)) for (let i = 0; i < Math.min(n, have[id] - 1); i++) extra.push(id);
    extra.sort((x, y) => (rar[x] || 0) - (rar[y] || 0) || have[y] - have[x]);
    const miss = [...lib.list.map(s => s.id), ...lib.pieces].filter(id => !have[id]);
    return { extra: extra.length, give: extra.slice(0, SWAP), miss, can: extra.length >= SWAP && miss.length > 0 };
  }
  const hasPic = (a, pieces) => { const on = new Set(glued(a).filter(s => s.p === PIC_PAGE).map(s => s.s)); return pieces.every(id => on.has(id)); };

  const api = { PLACE_MAX, PAGES, PIC_PAGE, SWAP, valid, places, counts, glued, loose, merge, earned, info, next, start, roll, swapPlan, hasPic, plural, days };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.HFAlbumCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
