/* Круг дня: три кольца (белки, жиры, углеводы), а внутри калории: шёлк (шейдер silk в gl.js) разрастается от центра.
   Площадь шёлка = доля съеденных калорий. Нажатие наклоняет круг к пальцу, новая еда пускает по кольцам блик и искры.
   Рисуем на canvas: 40 кадров/с, пауза вне экрана, при открытом окне и в фоне; «меньше движения» — неподвижный кадр.
   Здесь же наклон телефона (HFTilt): от него слегка поворачиваются круг и медали. Никуда не отправляется. */
(() => {
  const S = 300, C = S / 2, W = 15, RAD = { p: 140, f: 120, c: 100 }, KEYS = ['p', 'f', 'c'], RI = 84, TAU = Math.PI * 2, TOP = -Math.PI / 2;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), rnd = (a, b) => a + Math.random() * (b - a);
  let cv, x, dpr = 1, raf = 0, seen = true, last = 0, palAt = -1e9, pal = {}, flow = 4, kick = 0, pick = '', kcal = 0, kcalTo = 0, born = 0;
  const rings = Object.fromEntries(KEYS.map(k => [k, { f: 0, to: 0, v: 0, hold: 0, dim: 1, w: 1 }])), sparks = [], glints = [];
  const lean = { x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0 };

  // ---------- наклон телефона ----------
  let tilt = 0, live = false, asked = false;
  function onTilt(e) {
    if (e.beta === null || e.gamma === null) return; live = true;
    const q = Math.PI / 180, upright = !(screen.orientation?.angle ?? window.orientation ?? 0);
    tilt = upright ? clamp(Math.atan2(Math.cos(e.beta * q) * Math.sin(e.gamma * q), Math.max(0.5, Math.abs(Math.sin(e.beta * q)))), -0.6, 0.6) : 0;
  }
  const listen = () => { removeEventListener('deviceorientation', onTilt); addEventListener('deviceorientation', onTilt); };
  // Android отдаёт данные сразу; iPhone просит разрешение, спрашиваем, только когда человек сам тронул круг
  function askTilt() {
    if (asked || live || calm.matches || typeof DeviceOrientationEvent === 'undefined' || typeof DeviceOrientationEvent.requestPermission !== 'function') return;
    asked = true; DeviceOrientationEvent.requestPermission().then(r => { if (r === 'granted') listen(); }, () => {});
  }
  listen();
  window.HFTilt = { get value() { return tilt; } };

  // ---------- рисунок ----------
  function palette(ms) {
    if (ms - palAt < 900) return; palAt = ms;
    const st = getComputedStyle(document.documentElement), g = n => st.getPropertyValue(n).trim();
    pal = { p: g('--color-protein'), f: g('--color-fat'), c: g('--color-carb'), s1: g('--silk-1'), s2: g('--silk-2'), s3: g('--silk-3'), s4: g('--silk-4'), hot: g('--silk-hot') };
  }
  const arc = (r, a, b) => { x.beginPath(); x.arc(C, C, r, a, b); };
  function ring(k) {
    const o = rings[k], r = RAD[k], f = Math.max(0, o.f), w = W * o.w;
    x.lineCap = 'round'; x.strokeStyle = pal[k]; x.lineWidth = w;
    x.globalAlpha = 0.15 * o.dim; arc(r, 0, TAU); x.stroke();
    if (f < 0.004) { x.globalAlpha = 1; return; }
    x.globalAlpha = o.dim;
    const end = TOP + f * TAU;
    arc(r, TOP, TOP + Math.min(1, f) * TAU); x.stroke();
    if (f > 1) {   // второй круг: тень под концом, чтобы был виден перехлёст
      const hx = C + Math.cos(end) * r, hy = C + Math.sin(end) * r;
      x.save(); x.beginPath(); x.arc(C, C, r + w / 2, 0, TAU); x.arc(C, C, r - w / 2, 0, TAU, true); x.clip();
      x.shadowColor = 'rgba(0,0,0,.45)'; x.shadowBlur = 9 * dpr; x.shadowOffsetX = -Math.sin(end) * 4 * dpr; x.shadowOffsetY = Math.cos(end) * 4 * dpr;
      x.fillStyle = pal[k]; x.beginPath(); x.arc(hx, hy, w / 2, 0, TAU); x.fill(); x.restore();
      x.globalAlpha = o.dim; arc(r, end - Math.min(0.9, (f - 1) * TAU + 0.35), end); x.stroke();
    }
    x.globalAlpha = 1;
  }
  function silk(ms) {
    const t = ms / 1000, f = Math.max(0, kcal), full = Math.min(1, f), over = f > 1.1, px = Math.round(RI * 2 * dpr);
    const paint = () => {
      if (window.HFGL?.flat('silk', x, px, px, { t: calm.matches ? 4 : flow, fill: full, hot: over ? 1 : 0, a: HFGL.rgb(pal.s1), b: HFGL.rgb(pal.s2), c: HFGL.rgb(pal.s3), d: HFGL.rgb(over ? pal.hot : pal.s4) }, C - RI, C - RI, RI * 2, RI * 2)) return;
      const g = x.createLinearGradient(C - RI, C - RI, C + RI, C + RI); g.addColorStop(0, pal.s2); g.addColorStop(0.55, pal.s3); g.addColorStop(1, pal.s1); x.fillStyle = g; x.beginPath(); x.arc(C, C, RI, 0, TAU); x.fill();
    };
    x.globalAlpha = 0.2; paint(); x.globalAlpha = 1;
    if (full < 0.01) return;
    const r = RI * Math.sqrt(full), amp = full >= 1 ? 0 : Math.min(5, r * 0.09, (RI - r) * 0.7) * (1 + kick);
    x.save(); x.beginPath();
    for (let i = 0; i <= 72; i++) {
      const a = i / 72 * TAU, q = calm.matches ? 0 : t, rr = r + amp * (Math.sin(a * 2 + q * 0.8) * 0.6 + Math.sin(a * 3 - q * 1.1) * 0.4);
      x.lineTo(C + Math.cos(a) * rr, C + Math.sin(a) * rr);
    }
    x.clip(); paint(); x.restore();
  }
  function draw(ms, dt) {
    palette(ms); x.clearRect(0, 0, S, S); silk(ms); KEYS.forEach(ring);
    for (let i = glints.length; i--;) {
      const g = glints[i], o = rings[g.k], len = Math.min(1, o.f); g.t += dt; const u = g.t / 0.8;
      if (u >= 1) { glints.splice(i, 1); if (len > 0.03) spray(g.k); continue; } if (u < 0) continue;
      const a = TOP + len * TAU * (1 - (1 - u) ** 2), tail = Math.min(0.5, len * TAU * 0.3);
      x.strokeStyle = '#fff'; x.lineWidth = W * 0.4; x.lineCap = 'round'; x.globalAlpha = 0.75 * Math.sin(u * Math.PI); arc(RAD[g.k], Math.max(TOP, a - tail), a); x.stroke();
    }
    for (let i = sparks.length; i--;) {
      const p = sparks[i]; p.l -= dt * 1.5; if (p.l <= 0) { sparks.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.97; p.vy *= 0.97; x.globalAlpha = p.l; x.fillStyle = pal[p.k]; x.beginPath(); x.arc(p.x, p.y, 2.6 * p.l + 0.4, 0, TAU); x.fill();
    }
    x.globalAlpha = 1;
  }
  function spray(k) {
    const a = TOP + Math.min(1, rings[k].f) * TAU, r = RAD[k];
    for (let i = 0; i < 9; i++) { const d = a + rnd(-0.5, 1.9), v = rnd(20, 75); sparks.push({ k, x: C + Math.cos(a) * r, y: C + Math.sin(a) * r, vx: Math.cos(d) * v, vy: Math.sin(d) * v, l: 1 }); }
  }
  function step(ms, dt) {
    kcal += (kcalTo - kcal) * Math.min(1, dt * 2.6); if (Math.abs(kcalTo - kcal) < 0.002) kcal = kcalTo;
    KEYS.forEach((k, i) => {
      const o = rings[k]; if (ms - born < i * 110) return;                     // при входе кольца стартуют друг за другом
      o.v += ((o.to - o.f) * 46 - o.v * 10.5) * dt; o.f += o.v * dt; if (Math.abs(o.to - o.f) < 0.0008 && Math.abs(o.v) < 0.002) { o.f = o.to; o.v = 0; }
      const on = !pick || pick === k; o.dim += ((on ? 1 : 0.28) - o.dim) * Math.min(1, dt * 9); o.w += ((pick === k ? 1.22 : 1) - o.w) * Math.min(1, dt * 11);
    });
    kick *= Math.exp(-dt * 2.4); if (kick < 0.004) kick = 0;
    flow += dt * (1 + kick * 5);
    for (const a of ['x', 'y']) { const v = 'v' + a, goal = lean['t' + a] + (a === 'x' ? tilt * 16 : 0); lean[v] += ((goal - lean[a]) * 130 - lean[v] * 11) * dt; lean[a] += lean[v] * dt; }
    cv.style.transform = Math.abs(lean.x) + Math.abs(lean.y) < 0.05 ? '' : `perspective(700px) rotateY(${lean.x.toFixed(2)}deg) rotateX(${(-lean.y).toFixed(2)}deg)`;
  }
  function loop(ms) {
    raf = 0; if (!seen || document.hidden) return;
    raf = requestAnimationFrame(loop);
    if (ms - last < 24 || document.body.style.overflow === 'hidden') return;
    const dt = Math.min(0.04, (ms - last) / 1000); last = ms; step(ms, dt); draw(ms, dt);
  }
  function still() { kcal = kcalTo; glints.length = sparks.length = 0; for (const k of KEYS) { const o = rings[k], on = !pick || pick === k; o.f = o.to; o.v = 0; o.dim = on ? 1 : 0.28; o.w = pick === k ? 1.22 : 1; } palAt = -1e9; draw(performance.now(), 0); }
  function wake() { if (!cv) return; if (calm.matches) { cv.style.transform = ''; still(); return; } if (!raf) raf = requestAnimationFrame(loop); }
  function init(el) {
    cv = el; dpr = Math.min(3, devicePixelRatio || 1); cv.width = cv.height = S * dpr; x = cv.getContext('2d'); if (!x) { cv = null; return; }
    x.scale(dpr, dpr); born = performance.now();
    new IntersectionObserver(e => { seen = e[0].isIntersecting; if (seen) wake(); }).observe(cv);
    document.addEventListener('visibilitychange', wake); calm.addEventListener?.('change', wake);
    matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => { palAt = -1e9; wake(); });
    const off = () => { lean.tx = lean.ty = 0; };
    cv.addEventListener('pointerdown', e => { const r = cv.getBoundingClientRect(); lean.tx = clamp((e.clientX - r.left) / r.width - 0.5, -0.5, 0.5) * 26; lean.ty = clamp((e.clientY - r.top) / r.height - 0.5, -0.5, 0.5) * 26; kick = Math.max(kick, 0.6); wake(); });
    for (const n of ['pointerup', 'pointercancel', 'pointerleave']) cv.addEventListener(n, off);
    cv.addEventListener('click', askTilt);
  }
  window.HFRings = {
    set(el, k, macros) { if (!cv) init(el); kcalTo = clamp(k || 0, 0, 1.5); for (const m of KEYS) rings[m].to = clamp(macros[m] || 0, 0, 1.9); wake(); },
    pick(k) { pick = k || ''; if (k && !calm.matches) glints.push({ k, t: 0 }); wake(); },
    // какое кольцо под пальцем; пусто — центр или промах
    at(e) { const r = cv.getBoundingClientRect(), d = Math.hypot(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2) / r.width * S; return KEYS.find(k => Math.abs(d - RAD[k]) <= 10) || ''; },
    burst() { if (calm.matches) return; kick = 1; KEYS.forEach((k, i) => glints.push({ k, t: -i * 0.09 })); wake(); },
    get state() { return { kcal, pick, running: !!raf, lean: [lean.x, lean.y], sparks: sparks.length, rings: KEYS.map(k => +rings[k].f.toFixed(3)) }; }
  };
})();
