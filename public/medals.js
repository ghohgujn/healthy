/* Медали: объёмный металл с эмалью (рисует gl.js), правила получения, витрина, просмотр и полка в профиле.
   Полученная медаль остаётся навсегда: дата хранится в settings.medals. Медали про вес видит только хозяин. */
window.HFMedals = (() => {
  const TAU = Math.PI * 2, $ = s => document.querySelector(s);
  const M = { gold: [1, 0.80, 0.40], silver: [0.93, 0.95, 0.98], bronze: [0.95, 0.64, 0.44], rose: [1, 0.76, 0.67], steel: [0.70, 0.75, 0.82] };

  /* ---------- контуры: r(θ), θ от оси X против часовой ---------- */
  const poly = (n, p, off = Math.PI / 2, k = 1) => a => { let s = 0; for (let i = 0; i < n; i++) s += Math.pow(Math.max(0, Math.cos(a - off - (i + 0.5) * TAU / n)), p); return k * Math.pow(s, -1 / p) * Math.cos(Math.PI / n * 0.62); };
  const wave = (n, d, k = 0.96) => a => k - d + d * Math.cos(n * (a - Math.PI / 2));
  const petal = (n, d) => a => 0.985 - d * Math.pow(1 - Math.abs(Math.cos(n / 2 * (a - Math.PI / 2))), 1.6);
  const SHAPE = {
    round: () => 0.94, hex: poly(6, 22, Math.PI / 2, 1.02), oct: poly(8, 26, Math.PI / 2, 1), soft: poly(4, 7, Math.PI / 4, 0.98), gem: poly(5, 16, Math.PI / 2, 1.02),
    flower: petal(8, 0.13), scallop: petal(16, 0.07), star: wave(9, 0.055), sun: wave(24, 0.032), tri: poly(3, 5, -Math.PI / 2, 0.98),
    drop: a => { const R = 0.80, f = Math.acos(R), d = Math.sqrt(Math.pow(Math.atan2(Math.sin(a - Math.PI / 2), Math.cos(a - Math.PI / 2)), 2) + 0.012); return d < f ? R / Math.cos(f - d) : R; },
    shield: a => { const F = [[90, 0.80], [28, 0.90], [152, 0.90], [-12, 0.86], [192, 0.86], [-44, 0.84], [224, 0.84]]; let s = 0; for (const [q, d] of F) s += Math.pow(Math.max(0, Math.cos(a - q * Math.PI / 180)) / d, 18); return Math.pow(s, -1 / 18); },
  };

  for (const k in SHAPE) { const f = SHAPE[k]; let mx = 0; for (let i = 0; i < 360; i++) mx = Math.max(mx, f(i / 360 * TAU)); const q = (k === 'round' ? 0.93 : k === 'tri' ? 1.02 : 0.98) / mx; SHAPE[k] = a => f(a) * q; }   // все формы одного размера и не вылезают за холст

  /* ---------- рисунок: H — рельеф (белое = металл), C — цвет эмали; центр (0,0), край поля ≈ 0,75 ---------- */
  const radial = (C, a, b, y = -0.25) => { const g = C.createRadialGradient(0, y, 0.05, 0, 0, 0.95); g.addColorStop(0, a); g.addColorStop(1, b); C.fillStyle = g; C.fillRect(-1.1, -1.1, 2.2, 2.2); };
  const low = 'rgb(34,34,34)';   // едва заметный узор под эмалью: рельеф есть, металла нет
  const rays = (H, n, r0 = 0.1, w = 0.5) => { H.fillStyle = low; for (let i = 0; i < n; i++) { const a = i / n * TAU, d = Math.PI / n * w; H.beginPath(); H.moveTo(Math.cos(a - d) * r0, Math.sin(a - d) * r0); H.lineTo(Math.cos(a - d) * 1.2, Math.sin(a - d) * 1.2); H.lineTo(Math.cos(a + d) * 1.2, Math.sin(a + d) * 1.2); H.lineTo(Math.cos(a + d) * r0, Math.sin(a + d) * r0); H.fill(); } };
  const rings = (H, step, w) => { H.strokeStyle = low; H.lineWidth = w; for (let r = step; r < 0.95; r += step) { H.beginPath(); H.arc(0, 0, r, 0, TAU); H.stroke(); } };
  const ripples = (H, n, amp) => { H.strokeStyle = low; H.lineWidth = 0.03; for (let j = -n; j <= n; j++) { H.beginPath(); for (let x = -1; x <= 1.01; x += 0.04) H.lineTo(x, j * 0.13 + Math.sin(x * 7 + j * 0.9) * amp); H.stroke(); } };
  const rosette = (H, n, r) => { H.strokeStyle = low; H.lineWidth = 0.022; for (let i = 0; i < n; i++) { const a = i / n * TAU; H.beginPath(); H.arc(Math.cos(a) * r, Math.sin(a) * r, r, 0, TAU); H.stroke(); } };
  const white = H => { H.fillStyle = H.strokeStyle = '#fff'; };
  const txt = (H, s, y, px, w = 700, max = 1.3) => { H.font = `${w} ${px * 100}px Onest, system-ui, sans-serif`; H.textAlign = 'center'; H.textBaseline = 'alphabetic'; H.save(); H.scale(0.01, 0.01); const m = H.measureText(s), k = Math.min(1, max * 100 / m.width); H.scale(k, k); H.fillText(s, 0, (y * 100 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2 * k) / k); H.restore(); };
  const both = (H, C, fill, draw, lw = 0.045) => { C.fillStyle = fill; C.beginPath(); draw(C); C.fill(); white(H); H.save(); H.globalCompositeOperation = 'source-over'; H.fillStyle = '#000'; H.beginPath(); draw(H); H.fill(); white(H); H.lineWidth = lw; H.stroke(); H.restore(); white(H); };
  const laurel = H => { white(H); for (const s of [-1, 1]) { H.lineWidth = 0.022; H.beginPath(); H.arc(0, 0, 0.61, s > 0 ? 0.42 * Math.PI : 0.58 * Math.PI, s > 0 ? -0.22 * Math.PI : 1.22 * Math.PI, s > 0); H.stroke();
    for (let i = 0; i < 7; i++) { const a = (s > 0 ? 0.40 - i * 0.092 : 0.60 + i * 0.092) * Math.PI; for (const k of [-1, 1]) { H.save(); H.translate(Math.cos(a) * 0.61, Math.sin(a) * 0.61); H.rotate(a + s * (-Math.PI / 2) + k * 0.62); H.beginPath(); H.ellipse(0.07, 0, 0.078, 0.03, 0, 0, TAU); H.fill(); H.restore(); } } } };
  const star5 = (x, cx, cy, r) => { x.moveTo(cx, cy - r); for (let i = 1; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * 0.46 : r; x.lineTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q); } x.closePath(); };
  const month = (n, word, c1, c2, pat) => (H, C) => { radial(C, c1, c2); pat(H); white(H); txt(H, n, -0.09, n.length > 1 ? 0.72 : 0.84); H.fillStyle = '#a0a0a0'; txt(H, word, 0.45, 0.19, 700, 1.02); };
  const feather = (H, C, col, rot, k = 1) => { for (const x of [H, C]) { x.save(); x.rotate(rot); x.scale(k, k); }
    both(H, C, col, x => { x.moveTo(0, 0.44); x.bezierCurveTo(-0.34, 0.20, -0.30, -0.36, 0.05, -0.62); x.bezierCurveTo(0.34, -0.30, 0.30, 0.20, 0, 0.44); });
    H.lineWidth = 0.04; H.beginPath(); H.moveTo(0, 0.66); H.quadraticCurveTo(-0.03, 0, 0.05, -0.5); H.stroke(); H.lineWidth = 0.022; for (let i = 0; i < 6; i++) { const y = 0.26 - i * 0.12, w = 0.18 - Math.abs(i - 2.5) * 0.02; H.beginPath(); H.moveTo(0, y); H.lineTo(w, y - 0.14); H.moveTo(0, y); H.lineTo(-w, y - 0.14); H.stroke(); }
    for (const x of [H, C]) x.restore(); };
  const target = (H, C, c, n) => { [0.66, 0.46, 0.26].forEach((r, i) => both(H, C, i % 2 ? '#fdf3ea' : c, x => x.arc(0, 0, r, 0, TAU), 0.035)); white(H); H.beginPath(); H.arc(0, 0, n ? 0 : 0.085, 0, TAU); H.fill(); };

  const G = { streak: 'Серия', diary: 'Дневник', balance: 'Вода и баланс', move: 'Движение', path: 'Путь к цели' };
  const S = [
    { id: 's30', g: 'streak', days: 30, name: 'Первый месяц', how: '30 дней подряд с записями', shape: 'round', metal: 'silver', art: month('1', 'МЕСЯЦ', '#5b9bff', '#1f3fb4', H => rosette(H, 18, 0.42)) },
    { id: 's60', g: 'streak', days: 60, name: 'Два месяца', how: '60 дней подряд с записями', shape: 'hex', metal: 'silver', art: month('2', 'МЕСЯЦА', '#a77dff', '#4a1fae', H => rings(H, 0.07, 0.03)) },
    { id: 's90', g: 'streak', days: 90, name: 'Три месяца', how: '90 дней подряд с записями', shape: 'flower', metal: 'rose', art: month('3', 'МЕСЯЦА', '#ff7da3', '#a3124c', H => rays(H, 32)) },
    { id: 's180', g: 'streak', days: 180, name: 'Полгода', how: '180 дней подряд с записями', shape: 'scallop', metal: 'gold', bead: 64, art: month('6', 'МЕСЯЦЕВ', '#2fc792', '#065a44', H => rosette(H, 26, 0.36)) },
    { id: 's270', g: 'streak', days: 270, name: 'Девять месяцев', how: '270 дней подряд с записями', shape: 'star', metal: 'gold', bead: 72, art: month('9', 'МЕСЯЦЕВ', '#ffa04d', '#b23c0c', H => ripples(H, 8, 0.05)) },
    { id: 's365', g: 'streak', days: 365, name: 'Год', how: '365 дней подряд с записями', shape: 'sun', metal: 'gold', bead: 96, art: (H, C) => { radial(C, '#5a3fd0', '#130c38'); rays(H, 48, 0.05); laurel(H); txt(H, '1', -0.12, 0.62); txt(H, 'ГОД', 0.30, 0.18, 700, 0.8); } },

    { id: 'first', g: 'diary', name: 'Первое блюдо', how: 'Записать первый приём пищи', shape: 'round', metal: 'bronze', art: (H, C) => { radial(C, '#ffcf87', '#e07a2e'); rays(H, 28, 0.05);
      both(H, C, '#fff6e8', x => { x.moveTo(-0.46, 0.02); x.lineTo(0.46, 0.02); x.bezierCurveTo(0.44, 0.36, 0.24, 0.46, 0, 0.46); x.bezierCurveTo(-0.24, 0.46, -0.44, 0.36, -0.46, 0.02); x.closePath(); }); H.lineWidth = 0.06; for (const q of [-0.2, 0, 0.2]) { H.beginPath(); H.moveTo(q, -0.14); H.bezierCurveTo(q - 0.12, -0.26, q + 0.12, -0.34, q, -0.48); H.stroke(); } H.fillRect(-0.2, 0.45, 0.4, 0.07); } },
    { id: 'm100', g: 'diary', name: 'Сто блюд', how: 'Записать 100 приёмов пищи', shape: 'scallop', metal: 'silver', art: (H, C) => { radial(C, '#ff8f6b', '#b32c1e'); rings(H, 0.075, 0.03); laurel(H); txt(H, '100', 0, 0.42, 700, 0.86); } },
    { id: 'm500', g: 'diary', name: 'Пятьсот блюд', how: 'Записать 500 приёмов пищи', shape: 'star', metal: 'gold', bead: 72, art: (H, C) => { radial(C, '#3a6b56', '#0a2a20'); rays(H, 40, 0.05); laurel(H); txt(H, '500', 0.06, 0.42, 700, 0.86); H.beginPath(); star5(H, 0, -0.42, 0.13); H.fill(); } },
    { id: 'early', g: 'diary', name: 'Жаворонок', how: 'Пять завтраков до 9 утра', shape: 'soft', metal: 'gold', art: (H, C) => { const g = C.createLinearGradient(0, -0.8, 0, 0.8); g.addColorStop(0, '#ff9fb0'); g.addColorStop(0.55, '#ffc46b'); g.addColorStop(0.62, '#2f7fae'); g.addColorStop(1, '#134a78'); C.fillStyle = g; C.fillRect(-1.1, -1.1, 2.2, 2.2);
      both(H, C, '#fff0b8', x => { x.arc(0, 0.18, 0.31, Math.PI, 0); x.closePath(); }); H.lineWidth = 0.06; for (let i = 0; i < 7; i++) { const a = Math.PI + (i + 0.5) * Math.PI / 7; H.beginPath(); H.moveTo(Math.cos(a) * 0.42, 0.18 + Math.sin(a) * 0.42); H.lineTo(Math.cos(a) * 0.60, 0.18 + Math.sin(a) * 0.60); H.stroke(); } H.lineWidth = 0.045; for (const [y, w] of [[0.20, 0.66], [0.34, 0.44], [0.47, 0.24]]) { H.beginPath(); H.moveTo(-w, y); H.lineTo(w, y); H.stroke(); } } },

    { id: 'w7', g: 'balance', name: 'Неделя воды', how: 'Семь дней с нормой воды', shape: 'drop', metal: 'silver', art: (H, C) => { radial(C, '#c9f0ff', '#58b8ee'); both(H, C, '#1f7fd0', x => { x.moveTo(-1, 0.12); for (let q = -1; q <= 1.01; q += 0.05) x.lineTo(q, 0.12 + Math.sin(q * 6.2) * 0.07); x.lineTo(1, 1.1); x.lineTo(-1, 1.1); x.closePath(); }); H.lineWidth = 0.03; H.beginPath(); for (let q = -1; q <= 1.01; q += 0.05) H.lineTo(q, 0.34 + Math.sin(q * 6.2 + 1.4) * 0.05); H.stroke(); txt(H, '7', -0.24, 0.44); } },
    { id: 'w30', g: 'balance', name: 'Океан', how: '30 дней с нормой воды', shape: 'drop', metal: 'gold', bead: 60, art: (H, C) => { radial(C, '#2aa5d8', '#0a2f78'); ripples(H, 8, 0.045); white(H); txt(H, '30', -0.02, 0.56); H.lineWidth = 0.045; for (const y of [0.40, 0.53]) { H.beginPath(); for (let q = -0.36; q <= 0.37; q += 0.04) H.lineTo(q, y + Math.sin(q * 13) * 0.04); H.stroke(); } } },
    { id: 'n1', g: 'balance', name: 'В яблочко', how: 'День ровно в норме калорий, плюс-минус 10%', shape: 'round', metal: 'steel', art: (H, C) => { radial(C, '#ffe3d6', '#ffc0a6'); target(H, C, '#e2452f'); } },
    { id: 'n10', g: 'balance', name: 'Точный расчёт', how: 'Десять дней в норме калорий', shape: 'oct', metal: 'gold', art: (H, C) => { radial(C, '#dff5e6', '#a6dfbb'); target(H, C, '#16804a', 1); txt(H, '10', 0, 0.27, 800, 0.4); } },
    { id: 'p7', g: 'balance', name: 'Белковая неделя', how: 'Семь дней с нормой белка', shape: 'gem', metal: 'rose', art: (H, C) => { radial(C, '#ff9a8a', '#b8323f'); rosette(H, 14, 0.44); both(H, C, '#fffaf2', x => { x.moveTo(0, -0.54); x.bezierCurveTo(0.30, -0.54, 0.44, -0.10, 0.44, 0.12); x.bezierCurveTo(0.44, 0.38, 0.24, 0.52, 0, 0.52); x.bezierCurveTo(-0.24, 0.52, -0.44, 0.38, -0.44, 0.12); x.bezierCurveTo(-0.44, -0.10, -0.30, -0.54, 0, -0.54); }); both(H, C, '#ffb52e', x => x.arc(0, 0.13, 0.20, 0, TAU), 0.035); } },

    { id: 'a10', g: 'move', name: 'В движении', how: 'Десять дней с тренировкой', shape: 'hex', metal: 'gold', art: (H, C) => { radial(C, '#48566b', '#121826'); rays(H, 24, 0.05); both(H, C, '#ffd23e', x => { x.moveTo(0.14, -0.58); x.lineTo(-0.32, 0.08); x.lineTo(-0.04, 0.08); x.lineTo(-0.14, 0.58); x.lineTo(0.32, -0.10); x.lineTo(0.04, -0.10); x.closePath(); }, 0.05); } },
    { id: 'steps', g: 'move', name: '10 000 шагов', how: 'Пройти 10 000 шагов за день', shape: 'soft', metal: 'silver', art: (H, C) => { radial(C, '#9be37a', '#2b8f4c'); ripples(H, 8, 0.03);
      for (const [cx, cy, r] of [[-0.21, 0.16, -0.16], [0.21, -0.16, 0.16]]) { for (const x of [H, C]) { x.save(); x.translate(cx, cy); x.rotate(r); } both(H, C, '#f6ffe9', x => x.ellipse(0, -0.10, 0.145, 0.22, 0, 0, TAU), 0.035); both(H, C, '#f6ffe9', x => x.ellipse(0, 0.26, 0.11, 0.115, 0, 0, TAU), 0.035); for (const x of [H, C]) x.restore(); } } },

    { id: 'kg1', g: 'path', own: true, name: 'Первый килограмм', how: 'На килограмм ближе к цели', shape: 'round', metal: 'rose', art: (H, C) => { radial(C, '#bfe9e4', '#4fa9a6'); rings(H, 0.09, 0.03); feather(H, C, '#f2fffd', 0.5, 0.98); } },
    { id: 'kg5', g: 'path', own: true, name: 'Пять килограммов', how: 'На 5 кг ближе к цели', shape: 'flower', metal: 'gold', art: (H, C) => { radial(C, '#7d6bf0', '#2a1c86'); rays(H, 32, 0.05); white(H); laurel(H); txt(H, '5', -0.08, 0.60); txt(H, 'КГ', 0.34, 0.18, 700, 0.6); } },
    { id: 'kz', g: 'path', name: 'Кайдзен', how: 'Освоить шесть привычек подряд', shape: 'tri', metal: 'gold', art: (H, C) => { radial(C, '#ff8c5a', '#b5261e'); rays(H, 30, 0.02); [0, 1, 2, 3].forEach(i => both(H, C, ['#ffe2b8', '#ffd08a', '#ffbd5c', '#ffa82e'][i], x => x.rect(-0.28 + i * 0.14, 0.24 - (i + 1) * 0.11, 0.14, (i + 1) * 0.11), 0.035)); H.beginPath(); star5(H, 0, -0.36, 0.12); H.fill(); } },
    { id: 'goal', g: 'path', own: true, name: 'Вершина', how: 'Дойти до своего веса', shape: 'shield', metal: 'gold', bead: 80, art: (H, C) => { const g = C.createLinearGradient(0, -0.8, 0, 0.7); g.addColorStop(0, '#2b1f7a'); g.addColorStop(0.6, '#e0568a'); g.addColorStop(1, '#ffb46b'); C.fillStyle = g; C.fillRect(-1.1, -1.1, 2.2, 2.2); rays(H, 36, 0.05);
      both(H, C, '#3c5b9e', x => { x.moveTo(-1.1, 1.2); x.lineTo(-1.1, 0.72); x.lineTo(-0.34, 0.02); x.lineTo(-0.16, 0.20); x.lineTo(0.08, -0.16); x.lineTo(1.1, 0.90); x.lineTo(1.1, 1.2); x.closePath(); }); both(H, C, '#ffffff', x => { x.moveTo(0.08, -0.16); x.lineTo(0.28, 0.05); x.lineTo(0.17, 0.06); x.lineTo(0.09, 0.14); x.lineTo(0.02, 0.06); x.lineTo(-0.06, 0.05); x.closePath(); }, 0.03); H.lineWidth = 0.035; H.beginPath(); H.moveTo(0.08, -0.16); H.lineTo(0.08, -0.50); H.stroke(); both(H, C, '#ff5a45', x => { x.moveTo(0.08, -0.51); x.lineTo(0.34, -0.42); x.lineTo(0.08, -0.32); x.closePath(); }, 0.03); } },
  ];
  const by = Object.fromEntries(S.map(s => [s.id, s]));
  let who = null;   // чья медаль открыта: null — своя
  const got = () => HF.db.settings.medals || {};
  const ruDate = k => { const [y, m, d] = k.split('-'); return `${d}.${m}.${y}`; };
  function spec(id) {
    const s = by[id]; if (!s) return null; const mine = !who, date = mine && got()[id] || '', name = (mine ? HF.db.profile.name : who.name) || '';
    return { ...s, r: SHAPE[s.shape], tint: M[s.metal], stamp: `${date}|${name}`, back: H => { white(H); H.strokeStyle = '#fff'; H.lineWidth = 0.02; H.beginPath(); H.arc(0, 0, 0.66, 0, TAU); H.stroke();
      const L = [[s.name.toUpperCase(), 0.125, 700]]; if (name) L.push([name.slice(0, 22), 0.15, 600]); if (date) L.push([ruDate(date), 0.12, 500]); L.push(['HEALTHY FIT', 0.075, 600]);
      let y = -(L.length - 1) * 0.115; for (const [t, px, w] of L) { txt(H, t, y, px, w, 1.06); y += 0.23; } } };
  }

  /* ---------- правила: какая медаль и в какой день получена ---------- */
  function scan() {
    const db = HF.db, t = HF.today(), ks = Object.keys(db.days).filter(k => k <= t).sort(), at = {}, now = {}, set = (id, have, need, k) => { now[id] = [Math.min(have, need), need]; if (have >= need && !at[id]) at[id] = k; };
    let meals = 0, water = 0, norm = 0, prot = 0, acts = 0, early = 0, steps = 0, run = 0, prev = 0;
    for (const id of ['first', 'm100', 'm500', 'early', 'w7', 'w30', 'n1', 'n10', 'p7', 'a10', 'steps', 'kg1', 'kg5', 'goal']) set(id, 0, { first: 1, m100: 100, m500: 500, early: 5, w7: 7, w30: 30, n1: 1, n10: 10, p7: 7, a10: 10, steps: 10000, kg1: 1, kg5: 5, goal: 100 }[id], t);
    for (const k of ks) {
      const d = db.days[k], s = HF.statsOf(k);
      if (s.meals) { const n = Date.parse(k + 'T12:00Z') / 864e5; run = n - prev === 1 ? run + 1 : 1; prev = n; for (const m of S) if (m.days && run >= m.days && !at[m.id]) at[m.id] = k; }
      meals += s.meals; set('first', meals, 1, k); set('m100', meals, 100, k); set('m500', meals, 500, k);
      if ((d.meals || []).some(m => { const h = new Date(m.time).getHours(); return h >= 4 && h < 9; })) early++; set('early', early, 5, k);
      if (d.water >= (db.settings.waterGoal || 2000)) water++; set('w7', water, 7, k); set('w30', water, 30, k);
      if (k < t && s.meals >= 2 && Math.abs(s.kcal - s.goal) <= s.goal * 0.1) norm++; set('n1', norm, 1, k); set('n10', norm, 10, k);
      if (s.meals && s.p >= db.settings.p) prot++; set('p7', prot, 7, k);
      if (d.acts?.length) acts++; set('a10', acts, 10, k);
      steps = Math.max(steps, HF.stepsOf(k)); set('steps', steps, 10000, k);
    }
    const best = HF.streakInfo(), z = db.settings.kaizen?.level || 0; for (const m of S) if (m.days) { now[m.id] = [Math.min(best.count, m.days), m.days]; if (best.best >= m.days) at[m.id] ||= t; }
    set('kz', z, 6, t);
    const ws = db.weights, st = ws[0]?.kg, tgt = +db.profile.target || 0, dir = tgt && st ? Math.sign(tgt - st) : 0;
    if (dir) for (const w of ws.slice(1)) { const mv = (w.kg - st) * dir; set('kg1', Math.max(0, Math.round(mv * 10) / 10), 1, w.date); set('kg5', Math.max(0, Math.round(mv * 10) / 10), 5, w.date); if (Math.abs(tgt - st) >= 1) set('goal', Math.max(0, Math.round(mv / Math.abs(tgt - st) * 100)), 100, w.date); }
    return { at, now };
  }
  let timer = 0, queue = [];
  function check() {
    if (!HF.db) return []; const { at } = scan(), first = !HF.db.settings.medals, m = (HF.db.settings.medals ||= {}), fresh = Object.keys(at).filter(id => !m[id]);
    if (!fresh.length) { if (first) HF.save(); return []; }
    for (const id of fresh) m[id] = at[id]; HF.save();
    if (!first) { queue.push(...fresh); show(); }   // в первый раз — молча: медали за прошлое просто ждут в профиле
    return fresh;
  }
  function later(ms = 1400) { clearTimeout(timer); timer = setTimeout(check, ms); }
  let waiting = 0;
  function show() { clearTimeout(waiting); if (!queue.length) return; if (HF.canHello()) { const id = queue.pop(); if (HFFlame.hello('medal', id)) queue = queue.filter(q => q !== id); } if (queue.length) waiting = setTimeout(show, 1500); }

  /* ---------- полка в профиле ---------- */
  const MAX = 5, rank = id => S.findIndex(s => s.id === id), weight = id => (by[id].metal === 'gold' ? 100 : by[id].metal === 'silver' ? 50 : 20) + rank(id);
  const mineIds = () => Object.keys(got()).filter(id => by[id]);
  const shelfIds = () => { const g = mineIds(), pins = (HF.db.settings.pins || []).filter(id => g.includes(id)); return pins.concat(g.filter(id => !pins.includes(id)).sort((a, b) => weight(b) - weight(a))); };
  const el = (id, on, extra = '') => `<hf-medal mid="${id}" ${on ? 'got' : ''} ${extra}></hf-medal>`;
  // чужие медали приходят списком id с сервера — берём только известные
  function row(ids, own) {
    const list = ids.filter(id => by[id]);
    if (!own && !list.length) return '';
    if (own && !list.length) return `<button type="button" class="mshelf empty" data-medals>${el('first', false)}<span><b>Медали</b><small>Запишите первое блюдо и получите первую</small></span></button>`;
    const rest = list.length - MAX;
    return `<div class="mshelf">${list.slice(0, MAX).map(id => `<button type="button" class="md" ${own ? `data-medal="${id}"` : `data-umedal="${id}"`} aria-label="Медаль «${by[id].name}»">${el(id, true, 'live')}</button>`).join('')}${own ? `<button type="button" class="md-all" data-medals>${rest > 0 ? `Ещё ${rest}` : 'Все'}</button>` : rest > 0 ? `<span class="md-all">и ещё ${rest}</span>` : ''}</div>`;
  }
  const shelf = () => row(shelfIds(), true);
  const publicIds = () => shelfIds().filter(id => !by[id].own);

  /* ---------- витрина ---------- */
  function gallery() {
    who = null; const g = got(), { now } = scan(), n = mineIds().length;
    $('#medalsBody').innerHTML = `<p class="sub md-sum">Собрано ${n} из ${S.length}. Нажмите на медаль, чтобы рассмотреть её и покрутить.</p>` + Object.entries(G).map(([k, t]) => `<h3 class="h3">${t}</h3><ul class="md-grid">${S.filter(s => s.g === k).map(s => { const on = !!g[s.id], [h, w] = now[s.id] || [0, 1];
      return `<li><button type="button" data-medal="${s.id}" class="${on ? '' : 'lock'}">${el(s.id, on)}<b>${s.name}</b>${on ? `<small>${ruDate(g[s.id])}</small>` : `<i class="md-bar"><u style="width:${Math.round(h / w * 100)}%"></u></i>`}</button></li>`; }).join('')}</ul>`).join('');
    HF.openDialog($('#medalsSheet'));
  }
  const num = v => v.toLocaleString('ru-RU');
  function view(id, person) {
    const s = by[id]; if (!s) return; who = person || null; const on = !!person || !!got()[id], date = !person && got()[id], [h, w] = person ? [1, 1] : scan().now[id] || [0, 1], pins = HF.db.settings.pins || [], pinned = pins.includes(id);
    $('#mvBody').innerHTML = `<div class="mv-stage">${el(id, on, 'hi')}<i class="mv-shadow"></i></div><h2 class="mv-name">${s.name}</h2><p class="mv-how">${s.how}</p>
      ${on ? `<p class="mv-date">${date ? `Получена ${ruDate(date)}` : 'Получена'}</p>` : `<div class="mv-prog"><span class="fl-track"><i style="width:${Math.max(3, Math.round(h / w * 100))}%"></i></span><b>${s.id === 'goal' ? `${h}% пути` : `${num(h)} из ${num(w)}`}</b></div>`}
      <div class="mv-acts"><button type="button" class="btn btn-ghost" id="mvFlip">Перевернуть</button>${on && !person ? `<button type="button" class="btn ${pinned ? 'btn-ghost' : 'btn-primary'}" id="mvPin">${pinned ? 'Убрать с полки' : 'Закрепить в профиле'}</button>` : ''}</div>
      ${s.own && !person ? '<p class="sub mv-own">Эту медаль видите только вы: она про ваш вес</p>' : ''}`;
    $('#mvFlip').onclick = () => $('#mvBody hf-medal').flip();
    if ($('#mvPin')) $('#mvPin').onclick = () => { HF.db.settings.pins = pinned ? pins.filter(p => p !== id) : [id, ...pins.filter(p => p !== id)].slice(0, MAX); HF.save(); HFSocial?.pushProfile?.(); if ($('#profFlame')) $('#profFlame').innerHTML = shelf(); view(id); HF.toast(pinned ? 'Убрана с полки' : 'Закреплена первой на полке'); };
    HF.openDialog($('#medalView'), '#mvFlip');
  }
  document.addEventListener('click', e => {
    const a = e.target.closest('[data-medal]'), u = e.target.closest('[data-umedal]');
    if (a) view(a.dataset.medal); else if (u) view(u.dataset.umedal, { name: u.closest('[data-uname]')?.dataset.uname || '' }); else if (e.target.closest('[data-medals]')) gallery();
  });
  return { S, spec, scan, check, later, row, shelf, publicIds, gallery, view, name: id => by[id]?.name || '', el, count: () => mineIds().length };
})();
