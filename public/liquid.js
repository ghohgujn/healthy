/* Белки, жиры и углеводы — шарики с жидкостью. Уровень = съедено от нормы, поверхность качается от наклона телефона,
   прокрутки, нажатия и новой еды. Плоские цвета, без бликов. Наклон никуда не отправляется: нужен только для рисунка.
   Один цикл на все шарики: 40 кадров/с, пауза вне экрана, при открытом окне и в фоне; «меньше движения» — неподвижный кадр. */
(() => {
  const S = 88, C = 44, CY = 47, R = 35, N = 24, TAU = Math.PI * 2;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const FALL = { p: '#d9695a', f: '#c98a2b', c: '#4b93c9' };
  const balls = new Map(), rnd = (a, b) => a + Math.random() * (b - a);
  let raf = 0, last = 0, tilt = 0, palAt = -1e9, asked = false, live = false, lastY = scrollY;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function palette(ms) {
    if (ms - palAt < 900) return; palAt = ms;
    for (const b of balls.values()) b.color = getComputedStyle(b.cv).getPropertyValue('--c').trim();
  }
  // уровень: 100% — почти до края, чтобы поверхность было видно; больше нормы — до самого верха
  const height = f => f <= 0.004 ? 0 : f <= 1 ? 0.05 + 0.86 * f : Math.min(1, 0.91 + (f - 1) * 0.6);

  function step(b, dt) {
    const before = b.f; b.f += (b.goal - b.f) * Math.min(1, dt * 2.4); if (Math.abs(b.goal - b.f) < 0.002) b.f = b.goal;
    const pour = Math.abs(b.f - before); if (pour > 0.002) b.v[N >> 1] -= pour * 260;
    // наклон — пружина с малым затуханием: жидкость проскакивает и возвращается
    b.w += ((tilt - b.a) * 46 - b.w * 2.7) * dt; b.a = clamp(b.a + b.w * dt, -0.8, 0.8);
    // рябь — цепочка связанных пружин
    for (let k = 0; k < 2; k++) {
      const h = dt / 2;
      for (let i = 0; i < N; i++) { const l = b.h[Math.max(0, i - 1)], r = b.h[Math.min(N - 1, i + 1)]; b.v[i] += ((l + r - 2 * b.h[i]) * 420 - b.h[i] * 26 - b.v[i] * 2.4) * h; }
      for (let i = 0; i < N; i++) b.h[i] = clamp(b.h[i] + b.v[i] * h, -13, 13);
    }
    for (let i = b.drops.length; i--;) { const d = b.drops[i]; d.vy += 210 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.l -= dt; if (d.l <= 0) b.drops.splice(i, 1); }
    if (b.f > 0.12 && b.bub.length < 4 && Math.random() < dt * 0.8) b.bub.push({ x: rnd(-R * 0.6, R * 0.6), y: CY + R, s: rnd(1, 2.2), p: rnd(0, TAU) });
  }
  const surface = (b, dx, t, k) => {
    const j = clamp((dx + R) / (2 * R) * (N - 1), 0, N - 1.001), i = j | 0, rip = b.h[i] + (b.h[i + 1] - b.h[i]) * (j - i);
    return CY + R - 2 * R * height(b.f) - Math.tan(b.a) * dx + rip * (k ? -0.6 : 1) + Math.sin(dx * 0.13 + t * (k ? -1.5 : 1.9) + b.ph + k * 2) * (k ? 2 : 1.5);
  };
  function fill(b, t, k) {
    const x = b.x; x.beginPath(); x.moveTo(C - R - 1, S);
    for (let dx = -R - 1; dx <= R + 1; dx += 2) x.lineTo(C + dx, surface(b, dx, t, k));
    x.lineTo(C + R + 1, S); x.closePath(); x.fill();
  }
  function draw(b, ms, dt) {
    const x = b.x, t = calm.matches ? 0 : ms / 1000;
    x.clearRect(0, 0, S, S); x.fillStyle = x.strokeStyle = FALL[b.m]; if (b.color) { x.fillStyle = b.color; x.strokeStyle = b.color; }
    x.globalAlpha = 0.17; x.beginPath(); x.arc(C, CY, R, 0, TAU); x.fill();
    if (b.f > 0.004) {
      x.save(); x.beginPath(); x.arc(C, CY, R, 0, TAU); x.clip();
      x.globalAlpha = 0.42; fill(b, t, 1); x.globalAlpha = 1; fill(b, t, 0);
      const own = x.fillStyle; x.fillStyle = '#fff';
      for (let i = b.bub.length; i--;) {
        const q = b.bub[i]; q.y -= (9 + q.s * 5) * dt; const px = q.x + Math.sin(t * 2 + q.p) * 1.6, top = surface(b, px, t, 0) + q.s;
        if (q.y < top) { b.bub.splice(i, 1); continue; }
        x.globalAlpha = 0.34; x.beginPath(); x.arc(C + px, q.y, q.s, 0, TAU); x.fill();
      }
      x.fillStyle = own; x.restore();
    }
    for (const d of b.drops) { x.globalAlpha = Math.min(1, d.l * 3); x.beginPath(); x.arc(d.x, d.y, d.s, 0, TAU); x.fill(); }
    x.globalAlpha = 1;
  }
  function loop(ms) {
    raf = 0; const on = [...balls.values()].filter(b => b.seen); if (!on.length || document.hidden) return;
    raf = requestAnimationFrame(loop);
    if (ms - last < 24 || document.body.style.overflow === 'hidden') return;
    const dt = Math.min(0.033, (ms - last) / 1000); last = ms; palette(ms);
    for (const b of on) { step(b, dt); draw(b, ms, dt); }
  }
  function wake() {
    if (calm.matches) { palAt = -1e9; palette(0); for (const b of balls.values()) { b.f = b.goal; b.a = b.w = 0; b.h.fill(0); b.v.fill(0); b.drops = []; b.bub = []; draw(b, 0, 0); } return; }
    if (!raf) raf = requestAnimationFrame(loop);
  }
  function hit(b, power = 1, at = 0) {
    if (calm.matches) return;
    const i = clamp(Math.round((at + R) / (2 * R) * (N - 1)), 1, N - 2);
    for (let k = -2; k <= 2; k++) if (b.v[i + k] !== undefined) b.v[i + k] += (150 - Math.abs(k) * 45) * power;
    b.w += (at > 0 ? 1 : -1) * 2.6 * power;
    if (b.f > 0.03) for (let k = 0; k < 5; k++) b.drops.push({ x: C + at * 0.6 + rnd(-5, 5), y: Math.max(CY - R + 4, surface(b, at, 0, 0)), vx: rnd(-26, 26), vy: rnd(-88, -46) * power, s: rnd(1.2, 2.6), l: rnd(0.4, 0.62) });
    wake();
  }
  // Наклон. Слушаем сразу (Android отдаёт данные без вопросов). Если датчик молчит и нужно разрешение (iPhone) — спрашиваем, когда человек сам тронет шарик.
  function onTilt(e) {
    if (e.beta === null || e.gamma === null) return; live = true;
    const q = Math.PI / 180, upright = !(screen.orientation?.angle ?? window.orientation ?? 0);
    tilt = upright ? clamp(Math.atan2(Math.cos(e.beta * q) * Math.sin(e.gamma * q), Math.max(0.5, Math.abs(Math.sin(e.beta * q)))), -0.6, 0.6) : 0;
  }
  const listen = () => { removeEventListener('deviceorientation', onTilt); addEventListener('deviceorientation', onTilt); };
  function askTilt() {
    if (asked || live || calm.matches || typeof DeviceOrientationEvent === 'undefined' || typeof DeviceOrientationEvent.requestPermission !== 'function') return;
    asked = true; DeviceOrientationEvent.requestPermission().then(r => { if (r === 'granted') listen(); }, () => {});
  }
  listen();
  addEventListener('scroll', () => {
    const d = clamp(scrollY - lastY, -40, 40); lastY = scrollY; if (calm.matches || Math.abs(d) < 2) return;
    for (const b of balls.values()) if (b.seen) { b.w += d * 0.012; b.v[3] += d * 0.7; b.v[N - 4] -= d * 0.7; }
  }, { passive: true });
  document.addEventListener('visibilitychange', wake); calm.addEventListener?.('change', wake);

  function init(cv) {
    const x = cv.getContext('2d'); if (!x) return null;
    const d = Math.min(3, devicePixelRatio || 1), card = cv.closest('.macro'); cv.width = cv.height = S * d; x.scale(d, d);
    const b = { cv, x, m: card.dataset.m, f: 0, goal: 0, a: 0, w: 0, h: new Float32Array(N), v: new Float32Array(N), ph: balls.size * 2.1, drops: [], bub: [], seen: true, color: '' };
    balls.set(cv, b); palAt = -1e9;
    new IntersectionObserver(e => { b.seen = e[0].isIntersecting; if (b.seen) wake(); }).observe(cv);
    card.addEventListener('click', e => { const r = cv.getBoundingClientRect(); hit(b, 1, clamp((e.clientX - r.left) / r.width * S - C, -R * 0.7, R * 0.7)); askTilt(); });
    return b;
  }
  window.HFLiquid = {
    set(cv, v) { const b = balls.get(cv) || init(cv); if (!b) return; b.goal = clamp(v || 0, 0, 1.5); wake(); },
    splash() { let i = 0; for (const b of balls.values()) setTimeout(hit, i++ * 90, b, 1, 0); },
    get state() { return { running: !!raf, tilt, live, balls: [...balls.values()].map(b => ({ m: b.m, f: +b.f.toFixed(3), a: +b.a.toFixed(3), drops: b.drops.length })) }; }
  };
})();
