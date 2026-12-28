/* Журнал со стикерами: страницы из старой бумаги, вклеивание пальцем, перелистывание, раскрытие наборов, коллекция.
   Правила и расчёты в album-core.js, рисунки в stickers.js. Данные: settings.album, копию для чужих глаз держит сервер. */
window.HFAlbum = (() => {
  const $ = s => document.querySelector(s), C = HFAlbumCore, S = HFStickers, lib = { list: S.LIST, pieces: S.PIECES.map(p => p.id) };
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches, esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const wait = ms => new Promise(r => setTimeout(r, ms)), buzz = ms => { try { navigator.vibrate?.(ms); } catch {} };
  // конец анимации, но не дольше срока: в скрытой вкладке она может замереть
  const over = (an, ms) => Promise.race([an.finished.catch(() => {}), wait(ms + 400)]);
  const RAR = ['обычный', 'редкий', 'золотой'], EASE = 'cubic-bezier(.22,1,.36,1)';
  const al = () => HF.db.settings.album || (HF.db.settings.album = C.valid({})), saved = () => HF.db.settings.album;
  const waiting = () => { const a = saved(); return a ? Object.keys(a.packs).filter(id => a.packs[id] && !a.open[id]) : []; };
  const owned = a => Object.keys(C.counts(a)).filter(id => S.by[id]).length;

  /* ---------- сохранение и отправка ---------- */
  let sendT = 0;
  function touch() { al().at = Date.now(); HF.save(); badge(); send(); }
  function send(ms = 2500) { clearTimeout(sendT); if (!HFSocial?.me || !saved()) return; sendT = setTimeout(() => { const a = al(); HFSocial.api('/api/album', { method: 'PUT', body: { have: C.counts(a), place: C.glued(a) } }).catch(() => {}); }, ms); }

  /* ---------- за что дают наборы ---------- */
  function facts() {
    const { at } = HFMedals.scan(), t = HF.today(), si = HF.streakInfo(); let norm = 0, meals = 0;
    for (const k of Object.keys(HF.db.days)) { if (k > t) continue; const s = HF.statsOf(k); meals += s.meals; if (k < t && s.meals >= 2 && Math.abs(s.kcal - s.goal) <= s.goal * 0.1) norm++; }
    return { meals, norm, streak: Math.max(si.best, si.count), run: si.count, medals: Object.keys({ ...at, ...(HF.db.settings.medals || {}) }), pic: !!saved() && C.hasPic(saved(), lib.pieces) };
  }
  function check() {
    if (!HF.db) return; const ids = C.earned(facts()), first = !saved(); if (first && !ids.length) return;
    const a = al(), fresh = ids.filter(id => !(id in a.packs)); if (!fresh.length) return;
    // пришли впервые с длинной историей: подарок и четыре весомых набора, остальное считаем уже прожитым
    Object.assign(a.packs, first || !Object.keys(a.packs).length ? C.start(fresh) : Object.fromEntries(fresh.map(id => [id, 1])));
    touch(); const n = waiting().length; tell(first ? `У вас появился журнал. Внутри ${n} ${C.plural(n, 'набор', 'набора', 'наборов')} стикеров` : `Набор стикеров: ${name(fresh.at(-1)).toLowerCase()}`);
    if (!$('#tab-profile').hidden) renderCard();
    if (view?.own && !vEl().hidden && sel < 0) tray();
  }
  let sayT = 0; const name = id => C.info(id, HFMedals.name).title;
  function tell(text) { clearTimeout(sayT); if (!HF.canHello()) { sayT = setTimeout(() => tell(text), 4000); return; } HF.toast(text, 'Открыть', () => openOwn(), 8000); }
  let timer = 0; const later = (ms = 3000) => { clearTimeout(timer); timer = setTimeout(check, ms); };
  function badge() { const n = waiting().length; document.querySelector('.tabbtn[data-tab="profile"]')?.classList.toggle('has-pack', n > 0); }

  /* ---------- рисуем страницу ---------- */
  const one = (s, i, own) => { const q = S.by[s.s]; if (!q) return ''; const st = `left:${s.x}%;top:${s.y}%;--r:${s.r}deg;--k:${s.k}`, inn = `<img src="${S.src(s.s)}" alt="" draggable="false">${q.r ? `<i class="foil" style="-webkit-mask-image:url('${S.src(s.s)}');mask-image:url('${S.src(s.s)}')"></i>` : ''}`;
    return own ? `<button type="button" class="stk r${q.r}" data-i="${i}" style="${st}" aria-label="${q.name}, наклеен">${inn}</button>` : `<span class="stk r${q.r}" data-n="${s.s}" style="${st}">${inn}</span>`; };
  function page(a, p, { own = false, mini = false, who = '' } = {}) {
    const list = C.glued(a), here = list.map((s, i) => [s, i]).filter(([s]) => s.p === p);
    if (p !== C.PIC_PAGE) return here.map(([s, i]) => one(s, i, own)).join('') + (here.length ? '' : `<p class="pg-hint">${own ? 'Перетащите сюда стикер снизу' : mini === 'own' ? 'Здесь будет ваша картина' : 'Здесь пока пусто'}</p>`);
    const on = new Set(here.map(([s]) => s.s)), full = lib.pieces.every(id => on.has(id));
    return `<div class="pic${full ? ' full' : ''}">${full ? `<img class="pic-all" src="${S.scene()}" alt="Картина «${S.PIC.name}»">` : S.PIECES.map((q, i) => `<span class="pic-s" data-n="${q.id}">${on.has(q.id) ? `<img src="${S.src(q.id)}" alt="Кусочек ${i + 1}">` : `<b>${i + 1}</b>`}</span>`).join('')}</div>
      ${mini && !full ? '' : `<p class="pic-t"><b>${full ? S.PIC.name : 'Картина из девяти кусочков'}</b>${mini ? '' : `<small>${full ? (own ? 'Собрана целиком. Это ваша работа' : `Собрал журнал: ${esc(who)}`) : `Вклеено ${on.size} из 9`}</small>`}</p>`}`;
  }

  /* ---------- большая карточка журнала в профиле ---------- */
  function card(a, o) {
    const n = o.n ?? owned(a), w = o.own ? waiting().length : 0;
    return `<button type="button" class="alb-card" ${o.own ? 'data-album' : `data-ualbum="${o.id}"`} aria-label="Открыть журнал${o.own ? '' : `, ${esc(o.name)}`}">
      <span class="alb-head"><b>${o.own ? 'Мой журнал' : 'Журнал'}</b><small>${n ? `${n} из ${S.total} стикеров` : o.own ? 'Собирайте стикеры за огонёк и дни в норме' : 'Стикеров пока нет'}</small></span>
      <span class="alb-book"><span class="alb-page">${page(a, 0, { mini: o.own ? 'own' : true })}</span><span class="alb-page right">${page(a, C.PIC_PAGE, { mini: true })}</span></span>
      ${w ? `<span class="alb-packs"><img src="${bag(true)}" alt=""><img src="${bag(false)}" alt=""><em>${w}</em></span>` : ''}</button>`;
  }
  function renderCard() { const el = $('#profAlbum'); if (el) el.innerHTML = card(saved() || C.valid({}), { own: true }); }
  const fromServer = x => { const have = x?.have || {}; return C.valid({ open: Object.fromEntries(Object.entries(have).flatMap(([id, n]) => Array.from({ length: Math.ceil(Math.min(n, 90) / 8) }, (_, i) => [`${id}-${i}`, Array(Math.min(8, n - i * 8)).fill(id)]))), place: x?.place }); };
  // чужой журнал: сначала пустая обложка, раскладка приходит следом
  const others = {};
  async function mountUser(el, u) {
    if (!el) return; const ok = () => el.isConnected;
    try { const r = await HFSocial.api(`/api/users/${u.id}/album`); if (!ok()) return; others[u.id] = { a: fromServer(r.album), name: u.name, id: u.id }; el.innerHTML = card(others[u.id].a, { id: u.id, name: u.name }); } catch { if (ok()) el.innerHTML = ''; }
  }

  /* ---------- журнал на весь экран ---------- */
  let view = null, sel = -1, busy = false;   // view: { a, own, p, name }
  const vEl = () => $('#albumView'), pg = () => $('#albPage');
  function openOwn(p = 0) { al(); show({ own: true, p }); }
  function openUser(id) { const u = others[id]; if (u) show({ own: false, p: 0, a: u.a, name: u.name }); }
  function show(v) {
    view = v; sel = -1; busy = false; const el = vEl(); el._back = () => { if (sel >= 0) return pick(-1); HF.closeDialog(el); renderCard(); };
    $('#albTitle').textContent = v.own ? 'Мой журнал' : v.name; el.classList.toggle('own', v.own); draw(); if (el.hidden) { HF.openDialog(el, '#albBack'); if (!still()) $('#albStage').animate([{ transform: 'translateY(40px) rotate(-2deg) scale(.94)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 520, easing: EASE }); }
  }
  const cur = () => view.own ? al() : view.a;
  function draw() {
    const a = cur(); pg().innerHTML = page(a, view.p, { own: view.own, who: view.name }); pg().dataset.p = view.p;
    $('#albNum').textContent = `${view.p + 1} из ${C.PAGES}`; $('#albPrev').disabled = view.p === 0; $('#albNext').disabled = view.p === C.PAGES - 1;
    $('#albCount').textContent = `${owned(a)} из ${S.total}`; $('#albCount').parentElement.hidden = !view.own; if (view.own) tray(); mark();
  }
  function tray() {
    const free = C.loose(al()), w = waiting(), ids = Object.keys(free).filter(id => S.by[id]).sort((x, y) => (view.p === C.PIC_PAGE) * ((S.by[y].set === 'pic') - (S.by[x].set === 'pic')) || S.by[y].r - S.by[x].r);
    $('#albTray').innerHTML = (w.length ? `<button type="button" class="tr-pack" data-pack="${w[0]}" aria-label="Открыть набор стикеров, ждёт ${w.length}"><img src="${bag(C.info(w[0]).big)}" alt=""><em>${w.length}</em></button>` : '')
      + ids.map(id => `<button type="button" class="tr-s" data-s="${id}" aria-label="Наклеить: ${S.by[id].name}"><img src="${S.src(id)}" alt="" draggable="false">${free[id] > 1 ? `<em>${free[id]}</em>` : ''}</button>`).join('')
      + (!w.length && !ids.length ? `<p class="tr-none">${owned(al()) ? 'Все стикеры наклеены. ' : ''}Новые дают за огонёк и дни в норме. <button type="button" data-how>Что ближе всего</button></p>` : '');
  }
  function mark() {
    pg().querySelectorAll('.stk').forEach(e => { const on = +e.dataset.i === sel && view.own; e.classList.toggle('sel', on); e.querySelector('.stk-h')?.remove(); if (on) e.insertAdjacentHTML('beforeend', '<u class="stk-h" aria-hidden="true"><svg><use href="#i-refresh"/></svg></u>'); });
    $('#albTools').hidden = sel < 0; $('#albTray').hidden = sel >= 0 || !view.own;
  }
  // правки ведём по «чистому» списку: то, чего уже нет в наличии, выпадает
  function edit() { const a = al(); a.place = C.glued(a); return a.place; }
  function pick(i) { sel = i; mark(); }
  const elOf = i => pg().querySelector(`.stk[data-i="${i}"]`);
  const paint = i => { const s = al().place[i], e = elOf(i); if (s && e) { e.style.left = s.x + '%'; e.style.top = s.y + '%'; e.style.setProperty('--r', s.r + 'deg'); e.style.setProperty('--k', s.k); } };
  function slap(e) {
    buzz(12); if (still() || !e) return;
    e.firstElementChild.animate([{ transform: 'scale(1.55) rotate(7deg)', filter: 'drop-shadow(0 22px 14px rgba(40,25,5,.4))' }, { transform: 'scale(.93)', filter: 'drop-shadow(0 0 0 rgba(40,25,5,0))', offset: 0.55 }, { transform: 'scale(1.03)', offset: 0.78 }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.3,.1,.3,1)' });
    const r = e.getBoundingClientRect(); puff(r.left + r.width / 2, r.top + r.height / 2, r.width * 0.5, ['#fff6df', '#d9c49a', '#c7ad7c'], 9);
  }
  function puff(x, y, R, colors, n) {
    if (still()) return; const box = document.createElement('div'); box.className = 'puff'; document.body.append(box);
    for (let i = 0; i < n; i++) { const d = document.createElement('i'), a = i / n * 6.283 + Math.random() * 0.5, q = R * (0.9 + Math.random() * 0.9), z = 3 + Math.random() * 5; d.style.cssText = `left:${x}px;top:${y}px;width:${z}px;height:${z}px;background:${colors[i % colors.length]}`; box.append(d);
      d.animate([{ transform: `translate(${Math.cos(a) * R * 0.6}px,${Math.sin(a) * R * 0.6}px)`, opacity: 1 }, { transform: `translate(${Math.cos(a) * q * 1.3}px,${Math.sin(a) * q * 1.3 + 12}px) scale(.3)`, opacity: 0 }], { duration: 480 + Math.random() * 320, easing: EASE, fill: 'forwards' }); }
    setTimeout(() => box.remove(), 900);
  }
  function glue(id, x, y) {
    const L = edit(), q = S.by[id]; if (L.length >= C.PLACE_MAX) { HF.toast('Журнал заполнен. Отклейте что-нибудь'); return; } if (!C.loose(al())[id]) return;
    if (view.p === C.PIC_PAGE) {
      if (q.set !== 'pic') { HF.toast('Здесь собирается картина. Другие стикеры клейте на соседние страницы'); return; }
      if (L.some(s => s.p === view.p && s.s === id)) { HF.toast('Этот кусочек уже на месте'); return; }
      L.push({ s: id, p: view.p, x: 50, y: 50, r: 0, k: 1 }); touch(); draw(); const el = pg().querySelector(`.pic-s[data-n="${id}"] img`);
      if (C.hasPic(al(), lib.pieces)) done(); else if (el) slap(el.parentElement); later(900); return;
    }
    L.push({ s: id, p: view.p, x: Math.round(Math.max(6, Math.min(94, x)) * 10) / 10, y: Math.round(Math.max(5, Math.min(95, y)) * 10) / 10, r: Math.round((Math.random() - 0.5) * 16), k: 1 }); touch(); draw(); slap(elOf(L.length - 1));
  }
  function done() { const im = pg().querySelector('.pic-all'), r = im.getBoundingClientRect(); buzz([20, 40, 60]); if (!still()) im.animate([{ filter: 'brightness(2.2) saturate(.3)', transform: 'scale(1.06)' }, { filter: 'none', transform: 'none' }], { duration: 1200, easing: EASE }); puff(r.left + r.width / 2, r.top + r.height / 2, r.width * 0.55, ['#ec5a3d', '#f6b73c', '#2f62b5', '#3f8f6b'], 34); HF.toast('Картина собрана! За неё большой набор', null, null, 4000); }
  function peel() {
    if (sel < 0) return; const L = edit(), e = elOf(sel), i = sel; sel = -1; const end = () => { L.splice(i, 1); touch(); draw(); };
    if (still() || !e) return end(); e.animate([{ opacity: 1 }, { transform: 'translate(-50%,-90%) rotate(calc(var(--r) + 18deg)) scale(1.15)', opacity: 0 }], { duration: 260, easing: 'ease-in' }).onfinish = end; mark();
  }

  /* ---------- перелистывание ---------- */
  async function turn(d) {
    const to = view.p + d; if (busy || to < 0 || to >= C.PAGES) return; sel = -1;
    if (still()) { view.p = to; draw(); return; }
    busy = true; const st = $('#albStage'), leaf = document.createElement('div'); leaf.className = 'alb-leaf'; leaf.innerHTML = '<div class="alb-page lf"></div><div class="alb-page lb"></div>';
    if (d > 0) { leaf.firstChild.innerHTML = page(cur(), view.p, { own: false, who: view.name }); view.p = to; draw(); } else leaf.firstChild.innerHTML = page(cur(), to, { own: false, who: view.name });
    st.append(leaf); const K = [{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(-70deg) skewY(-3deg)', offset: 0.45 }, { transform: 'rotateY(-178deg)' }];
    await over(leaf.animate(d > 0 ? K : K.slice().reverse().map((k, i) => ({ ...k, offset: [0, 0.55, 1][i] })), { duration: 720, easing: 'cubic-bezier(.45,.05,.3,1)', fill: 'forwards' }), 720);
    if (d < 0) { view.p = to; draw(); } leaf.remove(); busy = false;
  }

  /* ---------- пальцы ---------- */
  function bind() {
    const tr = $('#albTray'), page_ = pg(), stage = $('#albStage'); let ghost = null;
    // из лотка: вверх тянем стикер, вбок листаем лоток; простое нажатие клеит на свободное место
    tr.addEventListener('pointerdown', e => {
      const b = e.target.closest('.tr-s'); if (!b || e.button) return; const id = b.dataset.s, x0 = e.clientX, y0 = e.clientY; let on = false;
      const mv = q => { const dx = q.clientX - x0, dy = q.clientY - y0; if (!on) { if (dy > -10 || Math.abs(dy) < Math.abs(dx)) return; on = true; ghost = document.createElement('img'); ghost.src = S.src(id); ghost.className = 'stk-ghost'; ghost.style.width = page_.clientWidth * 0.3 + 'px'; document.body.append(ghost); b.classList.add('taken'); buzz(8); }
        q.preventDefault(); ghost.style.transform = `translate(${q.clientX}px,${q.clientY - 34}px) translate(-50%,-50%) rotate(${Math.max(-14, Math.min(14, q.movementX || 0))}deg)`; };
      const up = q => { off(); if (!on) return; b._drag = true; setTimeout(() => b._drag = false, 60); b.classList.remove('taken'); const r = page_.getBoundingClientRect(), x = (q.clientX - r.left) / r.width * 100, y = (q.clientY - 34 - r.top) / r.height * 100, g = ghost; ghost = null;
        if (q.type === 'pointerup' && x > -6 && x < 106 && y > -6 && y < 106) { g.remove(); glue(id, x, y); } else { const t = b.getBoundingClientRect(); g.animate([{}, { transform: `translate(${t.left + t.width / 2}px,${t.top + t.height / 2}px) translate(-50%,-50%) scale(.6)`, opacity: 0.4 }], { duration: still() ? 1 : 260, easing: EASE }).onfinish = () => g.remove(); } };
      const off = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); };
      addEventListener('pointermove', mv, { passive: false }); addEventListener('pointerup', up); addEventListener('pointercancel', up);
    });
    tr.addEventListener('click', e => { const p = e.target.closest('[data-pack]'), b = e.target.closest('.tr-s'); if (p) openPack(p.dataset.pack); else if (e.target.closest('[data-how]')) info(); else if (b && !b._drag) { const n = al().place.filter(s => s.p === view.p).length; glue(b.dataset.s, 24 + (n * 27) % 58 + Math.random() * 6, 20 + (Math.floor(n / 2) * 21 + n * 7) % 64); } });
    // на странице: двигаем, крутим и увеличиваем; два пальца работают вместе; по пустому месту листаем
    const P = new Map(); let g = null;
    page_.addEventListener('pointerdown', e => {
      if (busy) return; const t = e.target.closest('.stk'), own = view.own; P.set(e.pointerId, [e.clientX, e.clientY]); try { page_.setPointerCapture(e.pointerId); } catch {}
      if (P.size === 2 && sel >= 0 && own) { const [a, b] = [...P.values()], s = al().place[sel]; g = { two: true, d: Math.hypot(a[0] - b[0], a[1] - b[1]), a: Math.atan2(b[1] - a[1], b[0] - a[0]), k: s.k, r: s.r }; return; }
      if (own && t) { edit(); let i = +t.dataset.i; const h = e.target.closest('.stk-h'); if (i !== sel) pick(i); const s = al().place[i]; if (!s) { sel = -1; draw(); return; } const r = t.getBoundingClientRect(), c = [r.left + r.width / 2, r.top + r.height / 2];
        g = h ? { h: true, c, d: Math.hypot(e.clientX - c[0], e.clientY - c[1]), a: Math.atan2(e.clientY - c[1], e.clientX - c[0]), k: s.k, r: s.r } : { x: e.clientX, y: e.clientY, sx: s.x, sy: s.y }; t.classList.add('lift'); return; }
      g = { swipe: true, x: e.clientX, y: e.clientY, n: t?.dataset.n };
    });
    page_.addEventListener('pointermove', e => {
      if (!P.has(e.pointerId) || !g) return; P.set(e.pointerId, [e.clientX, e.clientY]); if (g.swipe) return; const s = al().place[sel]; if (!s) return; const r = page_.getBoundingClientRect();
      if (g.two || g.h) { let d, a; if (g.two) { if (P.size < 2) return; const [p, q] = [...P.values()]; d = Math.hypot(p[0] - q[0], p[1] - q[1]); a = Math.atan2(q[1] - p[1], q[0] - p[0]); } else { d = Math.hypot(e.clientX - g.c[0], e.clientY - g.c[1]); a = Math.atan2(e.clientY - g.c[1], e.clientX - g.c[0]); }
        s.k = Math.round(Math.max(0.5, Math.min(2.2, g.k * d / Math.max(12, g.d))) * 100) / 100; let deg = g.r + (a - g.a) * 57.2958; deg = ((deg + 180) % 360 + 360) % 360 - 180; s.r = Math.round(Math.abs(deg) < 4 ? 0 : deg); }
      else { s.x = Math.round(Math.max(3, Math.min(97, g.sx + (e.clientX - g.x) / r.width * 100)) * 10) / 10; s.y = Math.round(Math.max(3, Math.min(97, g.sy + (e.clientY - g.y) / r.height * 100)) * 10) / 10; g.moved = true; }
      paint(sel);
    });
    const end = e => {
      if (!P.delete(e.pointerId) || !g) return; if (P.size) { g = null; return; } const q = g; g = null; pg().querySelectorAll('.lift').forEach(x => x.classList.remove('lift'));
      if (q.swipe) { const dx = e.clientX - q.x; if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(e.clientY - q.y)) turn(dx < 0 ? 1 : -1); else if (sel >= 0) pick(-1); else if (q.n && S.by[q.n]) HF.toast(`${S.by[q.n].name}, ${RAR[S.by[q.n].r]} стикер`); return; }
      if (q.moved || q.h || q.two) { touch(); buzz(6); }
    };
    page_.addEventListener('pointerup', end); page_.addEventListener('pointercancel', end);
    page_.addEventListener('click', e => { const t = e.target.closest('button.stk'); if (t && e.detail === 0) pick(+t.dataset.i); });   // с клавиатуры
    page_.addEventListener('keydown', e => { if (sel < 0) return; const s = edit()[sel], d = { ArrowLeft: ['x', -2], ArrowRight: ['x', 2], ArrowUp: ['y', -2], ArrowDown: ['y', 2] }[e.key]; if (d && s) { e.preventDefault(); s[d[0]] = Math.max(3, Math.min(97, s[d[0]] + d[1])); paint(sel); touch(); } else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); peel(); } });
    $('#albPrev').onclick = () => turn(-1); $('#albNext').onclick = () => turn(1); $('#albBack').onclick = () => { sel = -1; vEl()._back(); }; $('#albInfo').onclick = info;
    $('#albPeel').onclick = peel; $('#albDone').onclick = () => pick(-1);
    $('#albUp').onclick = () => { const L = edit(), [s] = L.splice(sel, 1); L.push(s); sel = L.length - 1; touch(); draw(); };
    stage.addEventListener('dragstart', e => e.preventDefault());
  }

  /* ---------- коллекция: что есть, чего нет и как получить ---------- */
  function info() {
    const a = al(), have = C.counts(a), f = facts(), w = waiting(), sw = C.swapPlan(a, lib), n = owned(a);
    const cell = s => `<li class="${have[s.id] ? '' : 'no'} r${s.r}"><span><img src="${S.src(s.id)}" alt="" loading="lazy">${have[s.id] > 1 ? `<em>×${have[s.id]}</em>` : ''}</span><b>${s.name}</b>${s.r ? `<small>${RAR[s.r]}</small>` : ''}</li>`;
    $('#albInfoBody').innerHTML = `<p class="ci-big"><b>${n}</b> из ${S.total}</p>
      ${w.length ? `<button type="button" class="btn btn-primary btn-block" id="ciOpen">Открыть набор (${w.length})</button>` : ''}
      <h3 class="h3">Ближайшие наборы</h3><ul class="ci-next">${C.next(f).map(x => `<li><img src="${bag(C.info(x.id).big)}" alt=""><div><b>${name(x.id)}</b><span class="ci-bar"><u style="width:${Math.max(3, x.have / x.need * 100)}%"></u></span><small>${C.info(x.id).big ? 'Большой набор: 5 стикеров, один редкий' : 'Набор: 3 стикера'}. Осталось ${C.days(Math.max(1, x.need - x.have))}</small></div></li>`).join('')}</ul>
      <p class="sub">Ещё набор даётся за каждую новую медаль. День в норме: от 2 приёмов пищи и калории в пределах 10% от нормы.</p>
      <div class="ci-swap"><div><b>Обменять повторки</b><small>${C.SWAP} лишних стикера на один новый. ${sw.miss.length ? `Свободных повторок: ${sw.extra}` : 'Вся коллекция уже у вас'}</small></div><button type="button" class="btn btn-ghost btn-sm" id="ciSwap" ${sw.can ? '' : 'disabled'}>Обменять</button></div>
      ${Object.entries(S.SETS).map(([k, t]) => { const L = S.LIST.filter(s => s.set === k); return `<h3 class="h3">${t} <small>${L.filter(s => have[s.id]).length} из ${L.length}</small></h3><ul class="ci-grid">${L.map(cell).join('')}</ul>`; }).join('')}
      <h3 class="h3">Картина «${S.PIC.name}» <small>${lib.pieces.filter(id => have[id]).length} из 9</small></h3><ul class="ci-grid">${S.PIECES.map(cell).join('')}</ul>`;
    if ($('#ciOpen')) $('#ciOpen').onclick = () => { HF.closeDialog($('#albInfoSheet')); openPack(w[0]); };
    $('#ciSwap').onclick = () => { const p = C.swapPlan(al(), lib); if (!p.can) return; const got = p.miss[Math.floor(Math.random() * p.miss.length)]; al().swaps[Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36)] = { o: p.give, n: got }; touch(); HF.closeDialog($('#albInfoSheet')); reveal([got], new Set([got]), 'Обмен повторок', false, true); };
    HF.openDialog($('#albInfoSheet'));
  }

  /* ---------- бумажный пакетик ---------- */
  const bags = {};
  function bag(big) {
    return bags[big] ||= 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 330"><defs><pattern id="d" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(32)"><circle cx="3" cy="3" r="1.300" fill="#1f2a44"/></pattern><clipPath id="k"><path d="M4 4H236V326H4Z"/></clipPath></defs>
      <g clip-path="url(#k)"><rect width="240" height="330" fill="${big ? '#2f62b5' : '#ec5a3d'}"/><g fill="${big ? '#4f82cf' : '#f6b73c'}">${[...Array(12)].map((_, i) => { const a = i / 12 * 6.283, q = x => `${(120 + Math.cos(x) * 320).toFixed(0)} ${(178 + Math.sin(x) * 320).toFixed(0)}`; return `<path d="M120 178L${q(a)}L${q(a + 0.26)}Z"/>`; }).join('')}</g>
      <rect x="150" width="90" height="330" fill="url(#d)" opacity=".16"/><circle cx="120" cy="178" r="72" fill="#fff4dc" stroke="#1f2a44" stroke-width="5"/><path d="M124 118C138 142 168 156 162 192C158 218 142 228 120 228C98 228 80 216 80 192C80 172 95 166 98 146C107 152 110 162 110 170C121 156 127 138 124 118Z" fill="${big ? '#f6b73c' : '#ec5a3d'}" stroke="#1f2a44" stroke-width="5" stroke-linejoin="round"/><path d="M122 168C132 184 146 190 141 208C137 220 130 223 120 223C108 223 99 216 100 203C101 192 109 190 112 180C117 184 117 188 117 192C121 184 124 178 122 168Z" fill="${big ? '#fff4dc' : '#f6b73c'}"/>
      <rect x="22" y="58" width="196" height="38" rx="5" fill="#1f2a44"/><text x="120" y="85" text-anchor="middle" font-family="-apple-system,system-ui,sans-serif" font-size="25" font-weight="800" letter-spacing="2" fill="#fff4dc">СТИКЕРЫ</text><rect x="64" y="264" width="112" height="28" rx="14" fill="#fff4dc" stroke="#1f2a44" stroke-width="4"/><text x="120" y="284" text-anchor="middle" font-family="-apple-system,system-ui,sans-serif" font-size="17" font-weight="800" fill="#1f2a44">${big ? '5 штук' : '3 штуки'}</text>
      <g stroke="#1f2a44" stroke-width="2" opacity=".35">${[...Array(29)].map((_, i) => `<path d="M${8 + i * 8} 4V28M${8 + i * 8} 304V326"/>`).join('')}</g></g><path d="M4 4H236V326H4Z" fill="none" stroke="#1f2a44" stroke-width="5" stroke-linejoin="round"/></svg>`);
  }
  const zig = (() => { let up = '0 0,100% 0', dn = ''; for (let i = 0; i <= 24; i++) { const y = 13.4 + (i % 2 ? 1.1 : -0.7) + Math.sin(i * 2.7) * 0.5; dn += `${dn ? ',' : ''}${(i / 24 * 100).toFixed(1)}% ${y.toFixed(1)}%`; } const L = dn.split(','); return { top: `polygon(${up},${L.slice().reverse().join(',')})`, body: `polygon(${L.join(',')},100% 100%,0 100%)` }; })();

  /* ---------- раскрытие набора ---------- */
  function openPack(id) {
    const a = al(); if (!a.packs[id] || a.open[id]) return; const inf = C.info(id, HFMedals.name), had = C.counts(a), got = C.roll(inf.big, had, lib);
    a.open[id] = got; touch();   // записываем сразу: закрыл приложение на середине, стикеры всё равно твои
    reveal(got, new Set(got.filter(s => !had[s])), inf.title, inf.big);
  }
  let run = 0;
  function reveal(ids, fresh, title, big, noBag) {
    const el = $('#packView'), my = ++run; el._back = () => finish(); $('#pkTitle').textContent = title; $('#pkHint').textContent = noBag ? '' : 'Проведите по верхнему краю, чтобы открыть'; $('#pkActs').innerHTML = noBag ? '' : '<button type="button" class="btn pk-btn" id="pkTear">Открыть</button>';
    $('#pkStage').innerHTML = `<div class="pk-cards"></div>${noBag ? '' : `<div class="pk-bag${still() ? '' : ' idle'}"><i class="pk-glow"></i><img class="pk-body" src="${bag(big)}" alt="Набор стикеров" draggable="false" style="clip-path:${zig.body}"><img class="pk-top" src="${bag(big)}" alt="" draggable="false" style="clip-path:${zig.top}"></div>`}`;
    if (el.hidden) HF.openDialog(el, '#pkClose'); if (noBag) { spill(); return; }
    const b = $('.pk-bag'), top = $('.pk-top'), glow = $('.pk-glow'); let x0 = null, open = false;
    const tear = (t, dir = 1) => { top.style.transformOrigin = dir > 0 ? '100% 13%' : '0% 13%'; top.style.transform = `translateY(${-t * 14}px) rotate(${dir * t * 13}deg)`; glow.style.opacity = t; };
    const go = async dir => { if (open) return; open = true; b.classList.remove('idle'); buzz([10, 30, 18]); $('#pkActs').innerHTML = ''; $('#pkHint').textContent = '';
      if (!still()) { top.animate([{ transform: top.style.transform || 'none' }, { transform: `translate(${dir * 190}px,-210px) rotate(${dir * 120}deg)`, opacity: 0 }], { duration: 620, easing: 'cubic-bezier(.2,.6,.4,1)', fill: 'forwards' }); glow.style.opacity = 1; await over(b.animate([{ transform: 'none' }, { transform: 'scale(1.05,.95) translateY(8px)' }, { transform: 'scale(.97,1.05) translateY(-10px)' }, { transform: 'none' }], { duration: 380, easing: 'ease-out' }), 380); glow.style.opacity = 0; } if (my === run) spill(b); };
    b.onpointerdown = e => { x0 = e.clientX; try { b.setPointerCapture(e.pointerId); } catch {} };
    b.onpointermove = e => { if (open) return; const r = b.getBoundingClientRect(); if (x0 === null) return; const d = (e.clientX - x0) / (r.width * 0.72); tear(Math.min(1, Math.abs(d)), Math.sign(d) || 1); if (Math.abs(d) > 0.06) b.classList.remove('idle'); if (Math.abs(d) >= 1) go(Math.sign(d)); };
    b.onpointerup = b.onpointercancel = () => { x0 = null; if (!open) { tear(0); if (!still()) b.classList.add('idle'); } };
    $('#pkTear').onclick = () => go(1);

    async function spill(bagEl) {
      const st = $('#pkStage'), box = $('.pk-cards'), W = st.clientWidth, H = st.clientHeight, n = ids.length, rows = n === 1 ? [1] : n === 3 ? [1, 2] : [2, 1, 2];
      const cw = Math.min(n === 1 ? 210 : 158, (W - 44) / 2, (H - 12 * (rows.length + 1)) / rows.length / 1.22), ch = cw * 1.22, gap = Math.min(16, (H - ch * rows.length) / (rows.length + 1)), y0 = (H - ch * rows.length - gap * (rows.length - 1)) / 2; let i = 0;
      const spots = rows.flatMap((c, r) => [...Array(c)].map((_, j) => ({ x: W / 2 + (j - (c - 1) / 2) * (cw + 16), y: y0 + ch / 2 + r * (ch + gap), t: (Math.random() - 0.5) * 9 })));
      box.innerHTML = ids.map((id, i) => { const q = S.by[id], s = spots[i]; return `<button type="button" class="pk-card r${q.r}" data-c="${i}" aria-label="Перевернуть стикер ${i + 1}" style="width:${cw}px;height:${ch}px;left:${s.x - cw / 2}px;top:${s.y - ch / 2}px;--t:${s.t.toFixed(1)}deg"><span class="pk-in"><span class="pk-b"><svg viewBox="0 0 60 60" aria-hidden="true"><path d="M32 6C38 18 52 24 49 41C47 52 40 56 30 56C20 56 11 51 11 40C11 31 18 28 19 19C24 22 25 26 25 30C30 24 33 15 32 6Z"/></svg></span><span class="pk-f"><span class="pk-pic"><img src="${S.src(id)}" alt="">${q.r ? `<i class="foil" style="-webkit-mask-image:url('${S.src(id)}');mask-image:url('${S.src(id)}')"></i>` : ''}</span><b>${q.name}</b><small>${fresh.has(id) ? 'новый' : 'повторка'}${q.r ? `<span class="rar">, ${RAR[q.r]}</span>` : ''}</small></span></span></button>`; }).join('');
      const cards = [...box.children], mouth = H * 0.36;
      if (!still()) {
        cards.forEach((c, i) => { const s = spots[i], dx = W / 2 - s.x, k = (i - (n - 1) / 2);
          c.animate([{ transform: `translate(${dx}px,${mouth - s.y + 40}px) scale(.35) rotate(0deg)`, opacity: 0 }, { transform: `translate(${dx * 0.55 + k * 26}px,${-s.y - ch * 0.1}px) scale(.9) rotate(${k * 34 + 20}deg)`, opacity: 1, offset: 0.36, easing: 'cubic-bezier(.55,.05,.85,.6)' }, { transform: `rotate(calc(var(--t) + ${k * 5}deg)) scale(1.02,.95) translateY(6px)`, offset: 0.76, easing: 'ease-out' }, { transform: `translateY(-14px) rotate(calc(var(--t) - 3deg))`, offset: 0.88, easing: 'ease-in' }, { transform: 'rotate(var(--t))' }], { duration: 1150, delay: 90 * i, easing: 'cubic-bezier(.15,.7,.4,1)', fill: 'backwards' }); });
        bagEl?.animate([{ transform: 'none' }, { transform: `translateY(${H}px) rotate(-9deg)` }], { duration: 620, delay: 260, easing: 'cubic-bezier(.6,0,.9,.5)', fill: 'forwards' });
        await wait(1150 + 90 * n); if (my !== run) return;
      }
      bagEl?.remove(); let left = n; $('#pkHint').textContent = n > 1 ? 'Нажмите на стикер, чтобы перевернуть' : ''; if (n > 1) $('#pkActs').innerHTML = '<button type="button" class="btn pk-btn" id="pkAll">Перевернуть все</button>';
      const flip = c => { if (c.classList.contains('on')) return; c.classList.add('on'); const id = ids[+c.dataset.c], q = S.by[id], r = c.getBoundingClientRect(); c.setAttribute('aria-label', `${q.name}, ${RAR[q.r]}, ${fresh.has(id) ? 'новый' : 'повторка'}`); buzz(q.r ? [12, 40, 24] : 10);
        if (!still()) { c.animate([{ transform: 'rotate(var(--t)) scale(1)' }, { transform: `rotate(0deg) scale(${q.r ? 1.2 : 1.1})`, offset: 0.45 }, { transform: 'rotate(var(--t)) scale(1)' }], { duration: q.r ? 760 : 520, easing: EASE }); if (q.r) setTimeout(() => puff(r.left + r.width / 2, r.top + r.height / 2, r.width * 0.62, q.r === 2 ? ['#f6b73c', '#fff4dc', '#f0c14b'] : ['#8fc6dd', '#f4b6a4', '#f6b73c', '#fff4dc'], q.r === 2 ? 30 : 18), 230); }
        if (!--left) setTimeout(end, still() ? 0 : 520); };
      const end = () => { if (my !== run) return; const w = waiting(); $('#pkHint').textContent = fresh.size ? '' : 'Повторки тоже клеятся в журнал, а три лишних меняются на новый';
        $('#pkActs').innerHTML = `<button type="button" class="btn pk-btn" id="pkGo">Вклеить в журнал</button>${w.length ? `<button type="button" class="btn pk-btn2" id="pkNext">Следующий набор (${w.length})</button>` : ''}`; $('#pkGo').onclick = finish; if ($('#pkNext')) $('#pkNext').onclick = () => openPack(waiting()[0]); $('#pkGo').focus({ preventScroll: true }); };
      cards.forEach(c => c.onclick = () => flip(c)); if (n === 1) { await wait(still() ? 0 : 200); flip(cards[0]); } else $('#pkAll').onclick = async () => { $('#pkAll')?.remove(); for (const c of cards) if (!c.classList.contains('on')) { flip(c); if (!still()) await wait(260); } };
    }
  }
  function finish() { run++; HF.closeDialog($('#packView')); $('#pkStage').innerHTML = ''; if (vEl().hidden) openOwn(0); else draw(); renderCard(); }

  document.addEventListener('click', e => { const u = e.target.closest('[data-ualbum]'); if (e.target.closest('[data-album]')) openOwn(); else if (u) openUser(u.dataset.ualbum); });
  addEventListener('DOMContentLoaded', () => { bind(); $('#pkClose').onclick = finish; });
  return { check, later, renderCard, mountUser, openOwn, openPack, badge, send, merge: C.merge, valid: C.valid };
})();
