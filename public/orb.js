/* Живой шар калорий: кольцо из трёх прядей, как волна диктофона, а внутри переливается шёлк (шейдер silk в gl.js).
   Чем больше съедено, тем живее он течёт и сильнее расходятся пряди; на 100% кольцо расщепляется на искры.
   Рисуем на canvas: 40 кадров/с, пауза вне экрана, при открытом окне и в фоне; «меньше движения» — один неподвижный кадр. */
(() => {
  const S = 144, C = S / 2, R = 60, RI = 47, TAU = Math.PI * 2;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let cv, x, f = 0, goal = 0, raf = 0, seen = true, last = 0, kick = 0, dpr = 1, flow = 4, pal = {}, palAt = -1e9;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const sparks = [];
  const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  function palette(t) {
    if (t - palAt < 900) return; palAt = t;
    pal = { track: css('--color-paper-2'), a: css('--orb-a'), b: css('--orb-b'), c: css('--orb-c'), hot: css('--orb-hot'), s1: css('--silk-1'), s2: css('--silk-2'), s3: css('--silk-3'), s4: css('--silk-4') };
  }
  const at = (r, a) => [C + Math.cos(a) * r, C + Math.sin(a) * r];
  function strand(k, t, amp, color, w) {
    const len = Math.min(1, f) * TAU, n = Math.max(2, Math.ceil(len / 0.07)); if (len < 0.02) return;
    x.beginPath();
    for (let i = 0; i <= n; i++) {
      const u = i / n, a = -Math.PI / 2 + u * len;
      const env = f >= 1 ? 1 : Math.min(1, u * 5) * Math.min(1, (1 - u) * 6);          // концы собраны, середина дышит
      const wob = Math.sin(a * (3 + k) + t * (1.1 + k * 0.45) + k * 2.1) * 0.65 + Math.sin(a * (5 + k * 2) - t * (1.7 - k * 0.3)) * 0.35;
      const [px, py] = at(R + wob * amp * env, a); i ? x.lineTo(px, py) : x.moveTo(px, py);
    }
    x.strokeStyle = color; x.lineWidth = w; x.lineCap = x.lineJoin = 'round'; x.stroke();
  }
  function draw(ms, dt) {
    palette(ms); const t = ms / 1000, full = Math.min(1, f), over = f > 1.1;
    x.clearRect(0, 0, S, S);
    // внутри: переливающийся шёлк. Чем больше съедено, тем живее течёт; после 110% в него вплетается тёплый цвет
    const px = Math.round(RI * 2 * dpr), sc = 1 + kick * 0.035 * Math.sin(t * 16) + 0.012 * Math.sin(t * 1.7), d = RI * 2 * sc;
    if (!window.HFGL?.flat('silk', x, px, px, { t: calm.matches ? 4 : flow, fill: full, hot: over ? 1 : 0, a: HFGL.rgb(pal.s1), b: HFGL.rgb(pal.s2), c: HFGL.rgb(pal.s3), d: HFGL.rgb(over ? pal.hot : pal.s4) }, C - d / 2, C - d / 2, d, d)) {
      const g = x.createLinearGradient(C - RI, C - RI, C + RI, C + RI); g.addColorStop(0, pal.s2); g.addColorStop(0.55, pal.s3); g.addColorStop(1, pal.s1); x.fillStyle = g; x.beginPath(); x.arc(C, C, RI, 0, TAU); x.fill();
    }
    // кольцо
    x.beginPath(); x.arc(C, C, R, 0, TAU); x.strokeStyle = pal.track; x.lineWidth = 7; x.stroke();
    const amp = 1.2 + 2.6 * full + (f >= 1 ? 1.4 + 1.2 * Math.sin(t * 1.4) : 0) + kick * 5;
    strand(2, t, amp, over ? pal.hot : pal.c, 3); strand(1, t, amp, pal.b, 3.4); strand(0, t, amp * 0.8, pal.a, 4);
    // искры: летят с конца линии, а у полного кольца — отовсюду
    if (!calm.matches && f > 0.01 && Math.random() < (f >= 1 ? 0.5 : 0.16) + kick) {
      const a = f >= 1 ? rnd(0, TAU) : -Math.PI / 2 + full * TAU; const [px, py] = at(R, a);
      sparks.push({ x: px, y: py, vx: Math.cos(a) * rnd(2, 9) - Math.sin(a) * rnd(3, 14), vy: Math.sin(a) * rnd(2, 9) + Math.cos(a) * rnd(3, 14), l: 1, c: Math.random() < 0.3 ? pal.c : pal.b });
      if (sparks.length > 46) sparks.shift();
    }
    for (let i = sparks.length; i--;) { const p = sparks[i]; p.l -= dt * 0.9; if (p.l <= 0) { sparks.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; x.globalAlpha = p.l; x.fillStyle = p.c; x.beginPath(); x.arc(p.x, p.y, 1.5 * p.l + 0.3, 0, TAU); x.fill(); }
    x.globalAlpha = 1;
  }
  function loop(ms) {
    raf = 0; if (!seen || document.hidden) return;
    raf = requestAnimationFrame(loop);
    if (ms - last < 24 || document.body.style.overflow === 'hidden') return;
    const dt = Math.min(0.05, (ms - last) / 1000); last = ms;
    f += (goal - f) * Math.min(1, dt * 2.6); if (Math.abs(goal - f) < 0.002) f = goal;
    kick *= Math.exp(-dt * 2.4); if (kick < 0.004) kick = 0;
    flow += dt * (1 + kick * 5); draw(ms, dt);
  }
  function wake() { if (!cv) return; if (calm.matches) { f = goal; draw(performance.now(), 0); return; } if (!raf) raf = requestAnimationFrame(loop); }
  function init(el) {
    cv = el; const d = dpr = Math.min(3, devicePixelRatio || 1); cv.width = cv.height = S * d; x = cv.getContext('2d'); if (!x) { cv = null; return; } x.scale(d, d);
    new IntersectionObserver(e => { seen = e[0].isIntersecting; if (seen) wake(); }).observe(cv);
    document.addEventListener('visibilitychange', wake); calm.addEventListener?.('change', wake);
    cv.addEventListener('pointerdown', () => { kick = 1; wake(); });
  }
  window.HFOrb = { set(el, v) { if (!cv) init(el); goal = Math.max(0, Math.min(1.5, v || 0)); wake(); }, burst() { if (!calm.matches) { kick = 1; wake(); } },
    get state() { return { f, goal, kick, sparks: sparks.length, running: !!raf }; } };
})();
