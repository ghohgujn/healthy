// Графики раздела «Прогресс»: вес с прогнозом до цели, столбики по дням, приёмы пищи, дни недели.
// Рисуем сами (SVG и обычные блоки), без библиотек. Оживают один раз, когда график попал на экран; при «меньше движения» стоят сразу готовыми.
(function () {
  'use strict';
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const seen = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('play'); seen.unobserve(e.target); } }), { threshold: 0.25 }) : null;
  const armed = new Set();
  function arm(box, again) {
    armed.add(box);
    if (still() || !seen) { box.classList.add('play'); return; }
    if (again) { box.classList.remove('play'); void box.offsetWidth; }
    if (!box.classList.contains('play')) { seen.unobserve(box); seen.observe(box); }
  }
  // открыли вкладку заново: пусть нарисуется ещё раз
  const replay = () => armed.forEach(b => { if (b.isConnected) arm(b, true); });

  const day = d => Date.parse(d + 'T12:00Z') / 864e5;
  const f1 = n => n.toFixed(1);
  // плавная линия без «перелётов» между точками (монотонный кубический сплайн)
  function smooth(p) {
    if (p.length < 3) return p.map((q, i) => `${i ? 'L' : 'M'}${f1(q[0])} ${f1(q[1])}`).join('');
    const n = p.length, dx = [], m = [], t = [];
    for (let i = 0; i < n - 1; i++) { dx[i] = p[i + 1][0] - p[i][0] || 1e-6; m[i] = (p[i + 1][1] - p[i][1]) / dx[i]; }
    t[0] = m[0]; t[n - 1] = m[n - 2];
    for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : 3 * (dx[i - 1] + dx[i]) / ((2 * dx[i] + dx[i - 1]) / m[i - 1] + (dx[i] + 2 * dx[i - 1]) / m[i]);
    let s = `M${f1(p[0][0])} ${f1(p[0][1])}`;
    for (let i = 0; i < n - 1; i++) s += `C${f1(p[i][0] + dx[i] / 3)} ${f1(p[i][1] + t[i] * dx[i] / 3)} ${f1(p[i + 1][0] - dx[i] / 3)} ${f1(p[i + 1][1] - t[i + 1] * dx[i] / 3)} ${f1(p[i + 1][0])} ${f1(p[i + 1][1])}`;
    return s;
  }

  /* Вес. o: { pts: [{date, kg, trend}], fc: ответ HFCalc.forecast, target, fmt(date), kg(n), onPick(точка) } */
  function weight(box, o) {
    const { pts, fc, target, fmt, kg } = o, W = Math.max(260, box.clientWidth || 320), H = 230, pl = 32, pr = 14, pt = 24, pb = 24;
    const a = day(pts[0].date), b = day(pts.at(-1).date), last = pts.at(-1), go = fc && fc.state === 'ok';
    // будущее показываем в том же масштабе времени; слишком далёкую цель не втискиваем, линия просто уходит вправо
    const end = go ? Math.min(day(fc.late), b + Math.max(45, (b - a) * 1.6)) : b, span = Math.max(1, end - a);
    const dir = go ? Math.sign(fc.rate) : 0, at = (d, r) => last.trend + dir * Math.min(Math.abs(target - last.trend), r * (d - b) / 7);
    const reach = go && day(fc.date) <= end;
    const vals = pts.flatMap(p => [p.kg, p.trend]); if (go) vals.push(at(end, fc.fast));
    const showT = target > 0 && (reach || Math.abs(target - last.trend) < 4 || (go && Math.abs(at(end, fc.fast) - target) < 0.01)); if (showT) vals.push(target);
    let lo = Math.min(...vals), hi = Math.max(...vals); const step = [0.5, 1, 2, 5, 10, 20].find(s => (hi - lo) / s <= 4) || 40;
    lo = Math.floor((lo - step * 0.25) / step) * step; hi = Math.ceil((hi + step * 0.25) / step) * step;
    const x = d => pl + (d - a) / span * (W - pl - pr), y = v => pt + (hi - v) / (hi - lo) * (H - pt - pb);
    const ticks = []; for (let v = lo; v <= hi + 1e-6; v += step) ticks.push(v);
    const line = smooth(pts.map(p => [x(day(p.date)), y(p.trend)])), xb = x(b), base = H - pb;
    // веер прогноза: быстрый и медленный темп, посередине самый вероятный
    const path = r => { const hit = b + Math.abs(target - last.trend) / r * 7; return hit < end ? [[x(hit), y(target)], [x(end), y(target)]] : [[x(end), y(at(end, r))]]; };
    const L = q => q.map(c => `L${f1(c[0])} ${f1(c[1])}`).join('');
    let fut = '';
    if (go) {
      const hit = reach ? [x(day(fc.date)), y(target)] : null, mid = hit ? [hit] : path(fc.mid);
      const anchor = hit && hit[0] > W - 60 ? 'end' : 'middle';
      fut = `<g class="w-future" style="transform-origin:${f1(xb)}px 0"><path class="w-fan" d="M${f1(xb)} ${f1(y(last.trend))}${L(path(fc.fast))}${L(path(Math.max(0.01, fc.slow)).reverse())}Z"/><path class="w-fc" d="M${f1(xb)} ${f1(y(last.trend))}${L(mid)}"/></g>
        ${hit ? `<g class="w-finish"><circle class="w-halo" cx="${f1(hit[0])}" cy="${f1(hit[1])}" r="11"/><circle class="w-flag" cx="${f1(hit[0])}" cy="${f1(hit[1])}" r="5"/><text class="w-lbl w-date" x="${f1(hit[0])}" y="${f1(hit[1] + (dir < 0 ? -14 : 22))}" text-anchor="${anchor}">${fmt(fc.date)}</text></g>` : ''}`;
    }
    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${o.label}">
      <path class="w-area" d="${line}L${f1(xb)} ${base}L${f1(x(a))} ${base}Z"/>
      ${ticks.map(v => `<line class="w-grid" x1="${pl}" x2="${W - pr}" y1="${f1(y(v))}" y2="${f1(y(v))}"/><text class="w-lbl" x="${pl - 8}" y="${f1(y(v) + 4)}" text-anchor="end">${String(Math.round(v * 10) / 10).replace('.', ',')}</text>`).join('')}
      ${showT ? `<line class="w-goal" x1="${pl}" x2="${W - pr}" y1="${f1(y(target))}" y2="${f1(y(target))}"/><text class="w-lbl w-goal-l" x="${pl + 4}" y="${f1(y(target) + (last.trend > target ? 15 : -7))}">цель ${kg(target)}</text>` : ''}
      ${go ? `<line class="w-now" x1="${f1(xb)}" x2="${f1(xb)}" y1="${pt - 6}" y2="${base}"/><text class="w-lbl" x="${f1(xb + 5)}" y="${pt - 10}">прогноз</text>` : ''}
      ${fut}
      ${pts.map((p, i) => `<circle class="w-dot" style="--i:${(i / pts.length).toFixed(2)}" cx="${f1(x(day(p.date)))}" cy="${f1(y(p.kg))}" r="3"/>`).join('')}
      <path class="w-trend" pathLength="1" d="${line}"/>
      <g class="w-cur"><line x1="0" x2="0" y1="${pt}" y2="${base}"/><circle r="5.5"/></g>
      <text class="w-lbl" x="${pl}" y="${H - 5}">${fmt(pts[0].date)}</text>${end - a > 20 && go ? `<text class="w-lbl" x="${W - pr}" y="${H - 5}" text-anchor="end">${fmt(new Date(end * 864e5).toISOString().slice(0, 10))}</text>${xb - pl > 78 && W - pr - xb > 78 ? `<text class="w-lbl" x="${f1(xb)}" y="${H - 5}" text-anchor="middle">${fmt(last.date)}</text>` : ''}` : `<text class="w-lbl" x="${W - pr}" y="${H - 5}" text-anchor="end">${fmt(last.date)}</text>`}
      </svg>`;
    const svg = box.firstElementChild, cur = svg.querySelector('.w-cur');
    const put = (cx, cy) => { cur.style.transform = `translate(${f1(cx)}px, ${f1(cy)}px)`; cur.firstElementChild.setAttribute('transform', `translate(0 ${f1(-cy)})`); };
    put(xb, y(last.trend));
    const pick = e => {
      const r = svg.getBoundingClientRect(), d = a + ((e.clientX - r.left) / r.width * W - pl) / (W - pl - pr) * span;
      cur.classList.add('on');
      if (go && d > b + 1) {
        const D = Math.min(end, Math.round(d)), v = at(D, fc.mid); put(x(D), y(v));
        const q = [at(D, fc.fast), at(D, fc.slow)].sort((m, n) => m - n);
        o.onPick({ date: new Date(D * 864e5).toISOString().slice(0, 10), future: true, trend: v, lo: q[0], hi: q[1] });
      } else { let best = pts[0]; for (const p of pts) if (Math.abs(day(p.date) - d) < Math.abs(day(best.date) - d)) best = p; put(x(day(best.date)), y(best.trend)); o.onPick(best); }
    };
    svg.addEventListener('pointerdown', pick); svg.addEventListener('pointermove', e => { if (e.buttons || e.pointerType === 'touch') pick(e); });
    arm(box, !still());
  }

  /* Столбики. rows: [{ k, lbl, segs: [{ v, c }], goal, aria }]. Те же дни: столбики перетекают в новую высоту, а не рисуются заново. */
  function bars(box, rows, o) {
    const max = Math.max(1, ...rows.map(r => Math.max(r.goal || 0, r.segs.reduce((s, q) => s + q.v, 0)))) * 1.08, key = rows.map(r => r.k).join(), same = box.dataset.key === key;
    const n = Math.max(...rows.map(r => r.segs.length), 1);
    box.style.gridTemplateColumns = `repeat(${rows.length}, minmax(0, 1fr))`;
    if (!same) {
      box.dataset.key = key;
      box.innerHTML = rows.map((r, i) => `<button type="button" class="bar" data-bar="${r.k}" style="--i:${(i / rows.length).toFixed(2)}"><span class="bar-col"><span class="bar-fill"></span><b></b></span><span class="bar-l"></span></button>`).join('');
      box.querySelectorAll('.bar').forEach(b => b.onclick = () => box._sel(b.dataset.bar));
    }
    box._sel = o.onSel;
    rows.forEach((r, i) => {
      const b = box.children[i], fill = b.querySelector('.bar-fill'), sum = r.segs.reduce((s, q) => s + q.v, 0);
      while (fill.children.length < 3) fill.append(document.createElement('i'));
      [...fill.children].forEach((s, j) => { const q = r.segs[j]; s.style.height = `${(q ? q.v : 0) / max * 100}%`; if (q) s.style.background = `var(${q.c})`; });
      fill.classList.toggle('stack', n > 1);
      b.style.setProperty('--y', `${100 - sum / max * 100}%`);
      b.querySelector('b').style.bottom = `${(r.goal || 0) / max * 100}%`; b.querySelector('b').hidden = !r.goal;
      b.querySelector('.bar-l').textContent = r.lbl; b.setAttribute('aria-label', r.aria);
      b.classList.toggle('sel', r.k === o.sel); b.setAttribute('aria-pressed', String(r.k === o.sel));
    });
    box.classList.toggle('has-sel', !!o.sel);
    arm(box, !same && !still());
  }

  /* Горизонтальные полосы: приёмы пищи. rows: [{ name, v, text, top }] */
  function split(box, rows) {
    const max = Math.max(1, ...rows.map(r => r.v)), sig = JSON.stringify(rows); if (box.dataset.sig === sig) return; box.dataset.sig = sig;
    box.innerHTML = rows.map((r, i) => `<div class="hb${r.top ? ' top' : ''}" style="--i:${(i / rows.length).toFixed(2)};--w:${(r.v / max).toFixed(3)}"><span>${r.name}</span><b>${r.text}</b><i><u></u></i></div>`).join('');
    arm(box, !still());
  }

  /* Дни недели: отклонение от нормы, вверх лишнее, вниз недобор. rows: [{ name, v, text, over }] */
  function around(box, rows) {
    const max = Math.max(1, ...rows.map(r => Math.abs(r.v))), sig = JSON.stringify(rows); if (box.dataset.sig === sig) return; box.dataset.sig = sig;
    box.innerHTML = rows.map((r, i) => `<div class="wd${r.v > 0 ? ' up' : ''}${r.over ? ' over' : ''}${r.none ? ' none' : ''}" style="--i:${(i / 7).toFixed(2)};--h:${(Math.abs(r.v) / max * 100).toFixed(1)}%"><div class="wd-u"><em>${r.v > 0 ? r.text : ''}</em><i></i></div><div class="wd-d"><i></i><em>${r.v > 0 ? '' : r.text}</em></div><span>${r.name}</span></div>`).join('');
    arm(box, !still());
  }

  window.HFCharts = { weight, bars, split, around, replay };
})();
