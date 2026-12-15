(() => {
  'use strict';

  /* ---------- storage ---------- */
  const KEY = 'healthyfit.v1';
  const DEFAULTS = { goal: 2000, p: 120, f: 65, c: 230, glass: 250, waterGoal: 2000, model: 'fast' };
  const CFG = window.KBJU_CONFIG || {};
  const PROFILE0 = { name: '', avatar: '', sex: 'm', age: 25, height: 175, weight: 75, target: 0, bodyFat: 0, activity: 'light', goal: 'lose_healthy', configured: false };
  let db = { settings: { ...DEFAULTS }, days: {}, profile: { ...PROFILE0 }, weights: [], tomb: [], owner: null };

  const clamp = (v, lo, hi) => { const n = +v; return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : lo; };   // импорт и чужие данные — без отрицательных граммов и Infinity
  function validDb(d) {
    if (!d || typeof d !== 'object' || !d.days || typeof d.days !== 'object') return null;
    const days = {};
    for (const [k, v] of Object.entries(d.days)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !v || typeof v !== 'object') continue;
      const meals = (Array.isArray(v.meals) ? v.meals : []).filter(m => m && Array.isArray(m.items)).map(m => ({
        id: String(m.id || Math.random().toString(36).slice(2)), time: +m.time || Date.parse(k), type: String(m.type || 'Приём пищи'),
        name: String(m.name || 'Блюдо'), thumb: typeof m.thumb === 'string' && m.thumb.startsWith('data:image/') ? m.thumb : '', ...(m.th ? { th: 1 } : {}),
        model: String(m.model || ''), portion: Math.max(0.1, Math.min(1, +m.portion || 1)), ...(+m.upd > 0 ? { upd: +m.upd } : {}),
        items: m.items.filter(i => i && typeof i === 'object').map(i => ({
          name: String(i.name || 'Продукт'), role: ['food', 'drink', 'sauce'].includes(i.role) ? i.role : 'food',
          fat: ['none', 'light', 'heavy', 'included'].includes(i.fat) ? i.fat : 'none',
          grams: clamp(i.grams, 0, 5000), kcal_100: clamp(i.kcal_100, 0, 900), p_100: clamp(i.p_100, 0, 100), f_100: clamp(i.f_100, 0, 100), c_100: clamp(i.c_100, 0, 100),
          ...(+i.g0 > 0 ? { g0: +i.g0 } : {}),
        })),
      }));
      const acts = (Array.isArray(v.acts) ? v.acts : []).filter(a => a && HFCalc.ACTIVITIES[a.type]).map(a => ({
        id: String(a.id || Math.random().toString(36).slice(2)), type: a.type, level: Math.max(0, Math.min(2, +a.level || 0)),
        min: Math.max(5, Math.min(600, +a.min || 30)) }));
      days[k] = { meals, ...(v.plan && typeof v.plan === 'object' ? { plan: v.plan } : {}), water: clamp(v.water, 0, 20000), ...(+v.waterAt > 0 ? { waterAt: +v.waterAt } : {}), acts, steps: Math.max(0, Math.min(100000, +v.steps || 0)), stepsAt: +v.stepsAt || 0 };
    }
    const pr = d.profile && typeof d.profile === 'object' ? d.profile : {};
    const profile = { ...PROFILE0, ...pr, name: String(pr.name || '').slice(0, 30),
      avatar: typeof pr.avatar === 'string' && pr.avatar.startsWith('data:image/') ? pr.avatar : '' };
    delete profile.avaIdb;
    const weights = (Array.isArray(d.weights) ? d.weights : []).filter(w => w && /^\d{4}-\d{2}-\d{2}$/.test(w.date) && +w.kg > 20 && +w.kg < 400).map(w => ({ date: w.date, kg: +w.kg, at: +w.at || 0 }));
    const health = {};
    if (d.health && typeof d.health === 'object') for (const [k, v] of Object.entries(d.health)) if (/^\d{4}-\d{2}-\d{2}$/.test(k) && v) health[k] = { steps: +v.steps || 0, active_kcal: +v.active_kcal || 0 };
    const tomb = (Array.isArray(d.tomb) ? d.tomb : []).map(String).slice(-1000);
    const settings = { ...DEFAULTS, ...(d.settings && typeof d.settings === 'object' ? d.settings : {}) };
    for (const k of ['goal', 'p', 'f', 'c', 'glass', 'waterGoal']) {
      const min = ['p', 'f', 'c'].includes(k) ? 0 : 1;
      settings[k] = Number.isFinite(+settings[k]) && +settings[k] >= min ? +settings[k] : DEFAULTS[k];
    }
    return { settings, days, profile, weights, health, tomb, owner: d.owner || null };
  }
  /* Хранение на телефоне.
     localStorage (~5 МБ на сайт) — только цифры дневника: граммы, КБЖУ, вода, настройки. Это десятки КБ даже за годы.
     Превью блюд и аватарка — в IndexedDB (там сотни МБ): раньше они лежали в localStorage и через пару недель с фото
     память заканчивалась. В памяти приложения превью на месте (m.thumb), в localStorage вместо него отметка th: 1. */
  const media = (() => {
    let dbp = null, ok = 'indexedDB' in window;
    const open = () => dbp ||= new Promise((res, rej) => { const r = indexedDB.open('hf-media', 1); r.onupgradeneeded = () => r.result.createObjectStore('m'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); r.onblocked = () => rej(new Error('Хранилище занято')); });
    const tx = async (mode, fn) => { const d = await open(); return new Promise((res, rej) => { const t = d.transaction('m', mode), st = t.objectStore('m'), out = fn(st); t.oncomplete = () => res(out?.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); }); };
    return {
      get ok() { return ok; },
      put: (k, v) => tx('readwrite', st => st.put(v, k)).then(() => true).catch(() => { ok = false; return false; }),
      recent: keys => tx('readonly', st => {
        const out = {};
        for (const k of keys) {
          const req = st.get(k);
          req.onsuccess = () => { if (req.result) out[k] = req.result; };
        }
        return { result: out };
      }).catch(() => ({})),
      all: () => tx('readonly', st => { const out = {}; const c = st.openCursor(); c.onsuccess = () => { const cur = c.result; if (cur) { out[cur.key] = cur.value; cur.continue(); } }; return { get result() { return out; } }; }).catch(() => ({})),
      forget: ids => tx('readwrite', st => { for (const id of ids) st.delete('t:' + id); }).catch(() => {}),
      clear: () => tx('readwrite', st => st.clear()).catch(() => {}),
    };
  })();
  const inIdb = new Set();   // что уже лежит в IndexedDB — не переписываем каждый раз

  try { const raw = localStorage.getItem(KEY); if (raw) db = validDb(JSON.parse(raw)) || db; } catch { /* in-memory */ }
  // подгружаем превью и аватар из IndexedDB и разносим по записям; старые дневники с фото внутри — переносим туда при первом сохранении
  // Дневник показывает неделю, копия использует последние 30 дней. Старые фото читаем только при экспорте.
  const recentKeys = ['avatar'];
  for (const d of Object.values(db.days)) for (const m of d.meals) {
    if (m.th && m.time >= Date.now() - 31 * 864e5) recentKeys.push('t:' + m.id);
  }
  const hydratedP = media.recent(recentKeys).then(all => {
    for (const d of Object.values(db.days)) for (const m of d.meals) {
      const k = 't:' + m.id;
      if (all[k]) { inIdb.add(k); if (!m.thumb) m.thumb = all[k]; m.th = 1; }
    }
    if (all['avatar']) { inIdb.add('avatar'); if (!db.profile.avatar) db.profile.avatar = all['avatar']; }
    if (db.tomb.length) media.forget(db.tomb);
    if (inIdb.size) render();
    let raw = ''; try { raw = localStorage.getItem(KEY) || ''; } catch {}
    if (raw.length > 400_000 && raw.includes('data:image/')) save(false);   // перенос старого «толстого» дневника
  });
  function packDb() {
    // копия для localStorage: без картинок; новые картинки уходят в IndexedDB
    const out = { ...db, profile: { ...db.profile }, days: {} };
    for (const [k, d] of Object.entries(db.days)) out.days[k] = { ...d, meals: d.meals.map(m => {
      if (!m.thumb) return m.th ? m : { ...m };
      const key = 't:' + m.id;
      if (media.ok && !inIdb.has(key)) { inIdb.add(key); media.put(key, m.thumb).then(okk => { if (!okk) inIdb.delete(key); }); }
      return media.ok ? { ...m, thumb: '', th: 1 } : m;
    }) };
    if (db.profile.avatar && media.ok) { if (!inIdb.has('avatar') || lastAva !== db.profile.avatar) { inIdb.add('avatar'); lastAva = db.profile.avatar; media.put('avatar', db.profile.avatar); } out.profile.avatar = ''; out.profile.avaIdb = 1; }
    return out;
  }
  let lastAva = '';
  function save(sync = true) {
    // Цель и исходные данные для бонуса фиксируются для каждого дня с записями.
    const { goal, p, f, c, waterGoal } = db.settings;
    const { weight, activity, height, age, bodyFat, sex } = db.profile;
    const date = today();
    for (const [key, d] of Object.entries(db.days)) {
      if ((key === date || !d.plan) && (d.meals.length || d.acts?.length || d.steps || d.water)) {
        d.plan = { goal, p, f, c, waterGoal, weight, activity, height, age, bodyFat, sex };
      }
    }
    let ok = true;
    try { localStorage.setItem(KEY, JSON.stringify(packDb())); }
    catch {
      // IndexedDB недоступен и место кончилось — без старых превью в локальной копии (в облаке и в памяти они остаются)
      try { const p = packDb(), cutoff = Date.now() - 7 * 864e5; for (const d of Object.values(p.days)) d.meals = d.meals.map(m => m.time < cutoff ? { ...m, thumb: '' } : m); localStorage.setItem(KEY, JSON.stringify(p)); }
      catch { ok = false; }
    }
    if (sync) window.HFSocial?.onSave();   // в облако — в любом случае, даже если телефон не смог записать у себя
    return ok;
  }
  // сюда почти не попадаем: если телефон всё же не смог записать — запись не потеряна, она в облаке и в открытом приложении
  const STORAGE_FULL = 'Память телефона заполнена. Проверьте копию в профиле до закрытия.';

  /* ---------- helpers ---------- */
  const $ = s => document.querySelector(s);
  const pad = n => String(n).padStart(2, '0');
  const keyOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = () => keyOf(new Date());
  const day = k => { const d = (db.days[k] ||= { meals: [], water: 0 }); d.acts ||= []; d.steps ||= 0; return d; };
  const statsOf = k => HFCalc.dayStats(db, k);
  const actKcal = k => statsOf(k).bonus;
  const r0 = n => Math.round(n);
  /* полноразмерные фото блюд (для ленты в хорошем качестве) — в IndexedDB, не в localStorage */
  const photos = (() => {
    let dbp = null;
    const open = () => dbp ||= new Promise((res, rej) => { const r = indexedDB.open('hf-photos', 1); r.onupgradeneeded = () => r.result.createObjectStore('p'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); r.onblocked = () => rej(new Error('Хранилище занято')); });
    const tx = async (mode, fn) => { const d = await open(); return new Promise((res, rej) => { const t = d.transaction('p', mode), st = t.objectStore('p'), out = fn(st); t.oncomplete = () => res(out?.result); t.onerror = () => rej(t.error); }); };
    return {
      put: (id, data) => tx('readwrite', st => st.put({ data, at: Date.now() }, id)).catch(() => {}),
      get: id => tx('readonly', st => st.get(id)).then(v => v?.data || '').catch(() => ''),
      // старше 30 дней — удаляем, чтобы не копить
      clear: () => tx('readwrite', st => st.clear()).catch(() => {}),
      prune: () => tx('readwrite', st => { const c = st.openCursor(); c.onsuccess = () => { const cur = c.result; if (!cur) return; if (Date.now() - cur.value.at > 30 * 864e5) cur.delete(); cur.continue(); }; }).catch(() => {}),
    };
  })();
  setTimeout(() => photos.prune(), 5000);
  // «надгробия» удалённых записей, чтобы синхронизация с другим устройством не воскрешала их
  const bury = id => { (db.tomb ||= []).push(String(id)); if (db.tomb.length > 1000) db.tomb.splice(0, db.tomb.length - 1000); };
  const unbury = id => { db.tomb = (db.tomb || []).filter(x => x !== String(id)); };
  // Слияние дневников двух устройств: записи объединяются по id, удалённые не возвращаются, вода и шаги — максимум.
  function mergeDb(local, remote) {
    const out = validDb(local), rem = validDb(remote); if (!rem) return out;
    const tomb = new Set([...(out.tomb || []), ...(rem.tomb || [])]);
    const have = new Set(); for (const d of Object.values(out.days)) { d.meals.forEach(m => have.add(m.id)); d.acts.forEach(a => have.add(a.id)); }
    for (const [k, rd] of Object.entries(rem.days)) {
      const d = (out.days[k] ||= { meals: [], water: 0, acts: [], steps: 0 });
      if (!d.plan && rd.plan) d.plan = rd.plan;
      for (const m of rd.meals) {
        if (tomb.has(m.id)) continue;
        if (!have.has(m.id)) { d.meals.push(m); have.add(m.id); continue; }
        // одна и та же запись правилась на двух устройствах — берём более позднюю правку
        const i = d.meals.findIndex(x => x.id === m.id);
        if (i >= 0 && (m.upd || 0) > (d.meals[i].upd || 0)) d.meals[i] = { ...m, thumb: m.thumb || d.meals[i].thumb };
        else if (i >= 0 && !d.meals[i].thumb && m.thumb) d.meals[i].thumb = m.thumb;   // фото с другого устройства, а у нас его нет
      }
      for (const a of rd.acts) if (!have.has(a.id) && !tomb.has(a.id)) { d.acts.push(a); have.add(a.id); }
      // вода: побеждает последнее изменение (так её можно и уменьшить); у старых записей без отметки — максимум
      if (d.waterAt || rd.waterAt) { if ((rd.waterAt || 0) > (d.waterAt || 0)) { d.water = rd.water; d.waterAt = rd.waterAt; } }
      else d.water = Math.max(d.water, rd.water);
      if ((rd.stepsAt || 0) > (d.stepsAt || 0)) { d.steps = rd.steps; d.stepsAt = rd.stepsAt; }
      else if (!d.stepsAt) d.steps = Math.max(d.steps || 0, rd.steps || 0);
    }
    for (const d of Object.values(out.days)) { d.meals = d.meals.filter(m => !tomb.has(m.id)); d.acts = d.acts.filter(a => !tomb.has(a.id)); }
    const wd = new Map(out.weights.map(w => [w.date, w]));
    for (const w of rem.weights) if (!wd.has(w.date) || w.at > wd.get(w.date).at) wd.set(w.date, w);
    out.weights = [...wd.values()];
    out.health = { ...rem.health, ...out.health };
    out.weights.sort((a, b) => a.date.localeCompare(b.date));
    if ((!out.profile.configured && rem.profile.configured) || (+rem.settings.updated || 0) > (+out.settings.updated || 0)) {
      out.profile = rem.profile; Object.assign(out.settings, rem.settings);
    }
    out.settings.bestStreak = Math.max(+local.settings?.bestStreak || 0, +rem.settings.bestStreak || 0);
    if (out.weights.at(-1)?.at) out.profile.weight = out.weights.at(-1).kg;
    out.tomb = [...tomb].slice(-1000);
    return out;
  }
  const API = (CFG.apiBase || '').replace(/\/$/, '') + '/api/analyze';
  let selected = today();
  let lastToday = selected;

  const mealType = date => { const h = date.getHours(); return h < 11 ? 'Завтрак' : h < 16 ? 'Обед' : h < 21 ? 'Ужин' : 'Перекус'; };

  /* ---------- nutrition math (totals are computed here, never by the model) ---------- */
  const { itemTotals, mealTotals } = HFCalc;
  const dayTotals = statsOf;

  function setRing(el, frac) {
    const len = 2 * Math.PI * +el.getAttribute('r');
    el.style.strokeDasharray = `${len}`;
    el.style.strokeDashoffset = `${len * (1 - Math.max(0, Math.min(1, frac)))}`;
    el.classList.toggle('ring-zero', !(frac > 0.004));   // пустое кольцо без «точки» от скруглённого конца
  }

  /* ---------- render ---------- */
  const WD = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
  function renderWeek() {
    const box = $('#week'); box.innerHTML = '';
    const now = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i), k = keyOf(d);
      const b = document.createElement('button');
      b.className = 'day' + (db.days[k]?.meals?.length ? ' has' : '');
      b.innerHTML = `<span class="day-w">${i === 0 ? 'Сег' : WD[d.getDay()]}</span><span class="day-n">${d.getDate()}</span>`;
      b.setAttribute('aria-label', d.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' }));
      if (k === selected) b.setAttribute('aria-current', 'date');
      b.onclick = () => { selected = k; render(); };
      box.appendChild(b);
    }
  }

  function renderSummary() {
    const t = dayTotals(selected), { bonus, goal } = t, left = goal - r0(t.kcal);
    $('#actLine').hidden = !bonus; $('#actLine').textContent = `+${bonus} ккал за активность (≈)`;
    $('#setupBanner').hidden = db.profile.configured;
    const num = $('#calLeft');
    tween(num, Math.abs(left)); num.classList.toggle('over', left < 0);
    $('#calTitle').textContent = left < 0 ? 'ккал сверх цели' : 'ккал осталось';
    $('#calEaten').textContent = `съедено ${r0(t.kcal)} из ${goal}`;
    setRing($('#calRing'), t.kcal / goal);
    for (const [m, goal] of [['p', t.pGoal], ['f', t.fGoal], ['c', t.cGoal]]) {
      const card = document.querySelector(`.macro[data-m="${m}"]`);
      card.querySelector('.macro-val').innerHTML = `<b>${r0(t[m])}</b>/${goal} г`;
      setRing(card.querySelector('.ring-fg'), goal ? t[m] / goal : 0);
    }
  }

  const GLASS = 'M3 3h22l-2.6 30.2a3 3 0 0 1-3 2.8H8.6a3 3 0 0 1-3-2.8z';
  // Вода — SVG-атрибутами (SMIL): уровень и «плеск» поверхности остаются строго внутри стакана в любом браузере.
  // mode: 'full' | 'empty' | 'pour' (наливается) | 'drain' (выливается)
  const WAVE_A = 'M0 13q3.5-3 7 0t7 0 7 0 7 0v3H0z', WAVE_B = 'M0 13q3.5 3 7 0t7 0 7 0 7 0v3H0z', WAVE_F = 'M0 13q3.5-1 7 0t7 0 7 0 7 0v3H0z';
  function glassSvg(i, mode = 'empty', delay = 0) {
    const up = mode === 'full' || mode === 'drain', D = mode === 'pour' ? 1.6 : 0.8, sp = 'calcMode="spline" keyTimes="0;1" keySplines=".35 0 .25 1"';
    const lvl = mode === 'pour' ? `<animate attributeName="y" values="38;12" dur="${D}s" begin="indefinite" fill="freeze" ${sp} data-d="${delay}"/><animate attributeName="height" values="0;26" dur="${D}s" begin="indefinite" fill="freeze" ${sp} data-d="${delay}"/>`
      : mode === 'drain' ? `<animate attributeName="y" values="12;38" dur="${D}s" begin="indefinite" fill="freeze" ${sp}/><animate attributeName="height" values="26;0" dur="${D}s" begin="indefinite" fill="freeze" ${sp}/>` : '';
    const surf = mode === 'pour' ? `<animateTransform attributeName="transform" type="translate" values="0 26;0 0" dur="${D}s" begin="indefinite" fill="freeze" ${sp} data-d="${delay}"/>
        <animate attributeName="d" values="${WAVE_A};${WAVE_B};${WAVE_A};${WAVE_B};${WAVE_F}" dur="${D + 0.6}s" begin="indefinite" fill="freeze" data-d="${delay}"/>`
      : mode === 'drain' ? `<animateTransform attributeName="transform" type="translate" values="0 0;0 26" dur="${D}s" begin="indefinite" fill="freeze" ${sp}/>` : '';
    const y0 = up ? 12 : 38, h0 = up ? 26 : 0, t0 = up ? '0 0' : '0 26';
    return `<svg viewBox="0 0 28 38" aria-hidden="true"><defs><clipPath id="gc${i}"><path d="${GLASS}"/></clipPath></defs>
      <path class="g-body" d="${GLASS}"/>
      <g clip-path="url(#gc${i})"><rect class="g-water" x="0" y="${y0}" width="28" height="${h0}">${lvl}</rect><path class="g-wave" d="${up ? WAVE_F : WAVE_A}" transform="translate(${t0})">${surf}</path></g>
      <path class="g-shine" d="M8.2 10l1.3 17"/><path class="g-plus" d="M14 17v8M10 21h8"/><path class="g-out" d="${GLASS}"/></svg>`;
  }
  let waterPrev = null;   // что было нарисовано в прошлый раз — чтобы налить/вылить только изменившиеся стаканы
  function renderWater() {
    const s = { ...db.settings, waterGoal: statsOf(selected).waterGoal }, ml = day(selected).water;
    const count = Math.min(16, Math.max(6, Math.ceil(s.waterGoal / s.glass)));
    const filled = Math.floor(ml / s.glass + 1e-6), shown = Math.min(filled, count);
    const prev = waterPrev && waterPrev.day === selected ? waterPrev.shown : shown; waterPrev = { day: selected, shown };
    $('#waterText').textContent = `${ml} / ${s.waterGoal} мл · стакан ${s.glass}`;
    $('#waterMinus').disabled = ml <= 0;
    $('#waterBarFill').style.transform = `scaleX(${Math.min(1, ml / s.waterGoal)})`;
    const box = $('#glasses'); box.innerHTML = '';
    for (let i = 0; i < count; i++) {
      const b = document.createElement('button');
      const full = i < shown;
      const mode = full && i >= prev ? 'pour' : !full && i < prev ? 'drain' : full ? 'full' : 'empty';
      b.className = 'glass' + (full ? ' full' : i === shown ? ' next' : '') + (mode === 'pour' ? ' pour' : mode === 'drain' ? ' drain' : '');
      b.innerHTML = glassSvg(i, mode, (i - prev) * 0.28) + (i === count - 1 && filled > count ? `<span class="glass-extra">+${filled - count}</span>` : '');
      b.setAttribute('aria-label', full ? (i === shown - 1 ? `Убрать стакан, выпито ${filled}` : `Оставить ${i + 1} стакан(а)`) : `Выпито ${i + 1} стакан(а)`);
      b.onclick = () => {
        if (full && (i === shown - 1 || filled > count)) setWater(ml - s.glass); // last full glass, or over goal → minus one
        else if (full) setWater((i + 1) * s.glass);                     // tap an earlier full glass → set to it
        else { setWater(Math.max(ml, (i + 1) * s.glass)); try { navigator.vibrate?.(10); } catch {} }   // tap an empty glass → fill up to it
      };
      box.appendChild(b);
    }
    // анимации SVG запускаем вручную: иначе вставленные позже они считаются «уже прошедшими»
    box.querySelectorAll('animate, animateTransform').forEach(a => { try { a.beginElementAt(+(a.getAttribute('data-d') || 0)); } catch {} });
  }
  function setWater(ml) {
    const target = selected, prev = day(target).water;
    if (ml < prev) setTimeout(() => toast(`Вода: ${Math.max(0, Math.round(ml))} мл`, 'Вернуть', () => { day(target).water = prev; day(target).waterAt = Date.now(); save(); render(); }), 0);
    day(selected).water = Math.max(0, Math.min(10000, Math.round(ml))); day(selected).waterAt = Date.now();
    if (!save()) toast(STORAGE_FULL, null, null, 6000);
    renderWater();
  }

  let freshMeal = null;   // только что добавленный приём — подсвечиваем в списке
  const PORTIONS = [[1, '100%'], [0.75, '75%'], [0.5, '50%'], [0.25, '25%']];   // «Сколько съели»
  function renderMeals() {
    const list = $('#mealList'); list.innerHTML = '';
    const meals = day(selected).meals.slice().sort((a, b) => a.time - b.time);
    $('#mealsEmpty').hidden = meals.length > 0;
    $('#shareDay').hidden = meals.filter(m => m.thumb).length < 2;
    for (const m of meals) {
      const t = mealTotals(m.items), li = document.createElement('li'), b = document.createElement('button');
      b.className = 'meal';
      const time = new Date(m.time).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
      b.innerHTML = `${m.thumb ? '<img alt="">' : '<span class="ph"></span>'}
        <span><span class="meal-top"><span class="meal-title"></span><span class="meal-time"></span></span>
        <span class="meal-kcal">${r0(t.kcal)} ккал${(m.portion || 1) < 1 ? `<span class="meal-portion">съедено ${Math.round(m.portion * 100)}%</span>` : ''}</span>
        <span class="meal-macros"><span style="--c:var(--color-protein)">Б ${r0(t.p)}</span><span style="--c:var(--color-fat)">Ж ${r0(t.f)}</span><span style="--c:var(--color-carb)">У ${r0(t.c)}</span></span></span>`;
      if (m.thumb) b.querySelector('img').src = m.thumb;
      b.querySelector('.meal-title').textContent = m.name;
      b.querySelector('.meal-time').textContent = `${m.type} · ${time}`;
      b.onclick = () => openMeal(m);
      if (m.id === freshMeal) { li.classList.add('fresh'); freshMeal = null; setTimeout(() => { const y = li.getBoundingClientRect().top - innerHeight * 0.3; if (li.isConnected && !stack.length && Math.abs(y) > 40) scrollBy({ top: y, behavior: 'smooth' }); }, 350); }   // показать, куда легла запись (выше всплывающей подсказки)
      li.appendChild(b); list.appendChild(li);
    }
  }

  // рисуем только то, что сейчас на экране; остальное — при переходе на вкладку (showTab вызывает render)
  function render() { renderTop(); if (tab === 'today') { renderWeek(); renderSummary(); renderWater(); renderMeals(); } if (tab === 'activity') renderActivity(); if (tab === 'profile') renderProfile(); }

  /* ---------- dialogs: focus trap + scroll lock ---------- */
  const stack = [];
  function setInert() {
    // страховка: окна, которые уже скрыты, из стека убираем
    for (let i = stack.length - 1; i >= 0; i--) if (stack[i].el.hidden) stack.splice(i, 1);
    if (!stack.length) document.body.style.overflow = '';
    const top = stack[stack.length - 1]?.el;
    const onb = document.querySelector('#onb'), onbOpen = onb && !onb.hidden;
    for (const el of [document.querySelector('.app'), document.querySelector('.tabbar'), ...document.querySelectorAll('.sheet-wrap, .cam, .chat, .uview')]) if (el) el.inert = (!!top && el !== top && !el.contains(top)) || (onbOpen && !top);
  }
  function openDialog(el, focusSel) {
    // повторное открытие уже открытого окна не должно дублировать запись — иначе после закрытия экран «замерзал»
    const i = stack.findIndex(s => s.el === el);
    if (i >= 0) { stack.push(stack.splice(i, 1)[0]); el.style.zIndex = String(21 + stack.length * 2); el.hidden = false; setInert(); return; }
    stack.push({ el, back: document.activeElement });
    // каждое новое окно — поверх предыдущего (публикация из профиля друга, профиль из чата и т.д.)
    el.style.zIndex = String(21 + stack.length * 2);
    document.querySelector('#toast.show')?.classList.add('top');   // уже показанный тост не должен закрывать новое окно
    el.hidden = false; document.body.style.overflow = 'hidden'; setInert();
    (el.querySelector(focusSel || '[data-close]:not(.scrim), button') || el).focus();
  }
  function closeDialog(el) {
    const i = stack.findIndex(s => s.el === el); if (i < 0) return;
    const [{ back }] = stack.splice(i, 1);
    el.hidden = true; el.style.zIndex = ''; if (!stack.length) document.body.style.overflow = ''; setInert();
    if (el === sheet) abortAnalysis();
    back?.focus?.();
  }
  // закрыть все окна, кроме разбора блюда и камеры (их состояние жалко терять)
  function closeOverlays() { for (const { el } of [...stack].reverse()) if (el !== sheet && el !== camEl) closeDialog(el); }
  document.querySelectorAll('.sheet-wrap').forEach(w => w.addEventListener('click', e => { if (e.target.closest('[data-close]')) closeDialog(w); }));
  document.addEventListener('keydown', e => {
    const top = stack[stack.length - 1]; if (!top) return;
    if (e.key === 'Escape') { top.el === camEl ? closeCamera() : closeDialog(top.el); return; }
    if (e.key !== 'Tab') return;
    const f = [...top.el.querySelectorAll('button, input, summary, [tabindex]:not([tabindex="-1"])')].filter(x => !x.disabled && x.offsetParent !== null);
    if (!f.length) return;
    if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
  });

  /* ---------- images ---------- */
  function loadImage(file) {
    return new Promise((res, rej) => {
      const url = URL.createObjectURL(file), img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); res(img); };
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('img')); };
      img.src = url;
    });
  }
  function toJpeg(src, w, h, max, q) {
    const s = Math.min(1, max / Math.max(w, h)), c = document.createElement('canvas');
    c.width = Math.round(w * s); c.height = Math.round(h * s);
    const ctx = c.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', q);
  }

  function capture(src, w, h) {
    let image = toJpeg(src, w, h, 1600, .89);
    if (image.length > 950000) image = toJpeg(src, w, h, 1280, .83);
    if (!image.startsWith('data:image/jpeg;')) throw new Error('Пустой кадр');
    return [image, toJpeg(src, w, h, 320, .72)];
  }

  /* ---------- camera ---------- */
  const camEl = $('#cam'), video = $('#camVideo');
  const cam = { stream: null, torch: false, seq: 0 };

  async function startStream() {
    if (cam.stream && cam.stream.getVideoTracks().some(t => t.readyState === 'live')) return;
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error(), { name: 'Unsupported' });
    const seq = ++cam.seq;
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
    });
    if (seq !== cam.seq || camEl.hidden || document.hidden) { stream.getTracks().forEach(t => t.stop()); return; }
    cam.stream = stream; video.srcObject = stream;
    const track = stream.getVideoTracks()[0], caps = track.getCapabilities?.() || {};
    track.addEventListener('ended', () => { if (cam.stream === stream) { stopStream(); showResume(); } });
    if (caps.focusMode?.includes('continuous')) track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
    try {
      await Promise.race([video.play(), new Promise((_, reject) => setTimeout(() => reject(new Error('Нет кадра')), 5000))]);
      await new Promise(resolve => setTimeout(resolve, 350));
    } catch (e) { if (seq !== cam.seq) return; throw e; }
    if (seq !== cam.seq) return;
    if (!video.videoWidth || video.readyState < 2) throw new Error('Нет кадра');
    $('#camResume').hidden = true; $('#camShutter').disabled = false;
    $('#camTorch').hidden = !caps.torch; cam.torch = false; $('#camTorch').setAttribute('aria-pressed', 'false');
  }
  function stopStream() {
    cam.seq++; cam.stream?.getTracks().forEach(t => t.stop());
    cam.stream = null; video.srcObject = null;
  }
  // iOS не запоминает разрешение на камеру для сайтов и приложений с экрана «Домой» — спрашивает при
  // каждом запуске. Если доступа сейчас нет, открываем системный выбор «Снять фото / Медиатека»: он работает без всяких запросов.
  // На iPhone системная камера сама выбирает объектив и фокус. Вызов должен быть в обработчике касания.
  const iOSDevice = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  async function openCamera() {
    if (iOSDevice) { $('#photoInput').click(); return; }   // системное меню: «Снять фото» или «Медиатека»
    camEl.classList.remove('shot'); $('#camFrozen').hidden = true; $('#camFallback').hidden = true; $('#camResume').hidden = true;
    $('#camShutter').disabled = true; video.hidden = false; $('.cam-frame').hidden = false;
    $('#camHint').textContent = 'Снимите всю тарелку при хорошем свете, положите рядом вилку';
    openDialog(camEl, '#camClose');
    try { await startStream(); }
    catch (e) {
      stopStream(); video.hidden = true; $('.cam-frame').hidden = true; $('#camShutter').disabled = true;
      $('#camHint').textContent = '';
      $('#camFbText').textContent = e.name === 'NotAllowedError'
        ? 'Доступ к камере запрещён. Разрешите его в настройках браузера для этого сайта или снимите фото обычной камерой.'
        : e.name === 'NotFoundError' ? 'Камера не найдена. Выберите фото из галереи.'
        : 'Встроенная камера здесь недоступна. Снимите фото камерой телефона или выберите из галереи.';
      $('#camFallback').hidden = false; $('#camNative').focus();
    }
  }
  function showResume() { $('#camResume').hidden = false; $('#camShutter').disabled = true; $('#camResume').focus(); }
  $('#camResume').onclick = () => startStream().catch(() => openCamera());
  function closeCamera() { stopStream(); closeDialog(camEl); }

  $('#camClose').onclick = closeCamera;
  $('#camGallery').onclick = () => $('#photoInput').click();
  $('#nativeShot').onclick = $('#camNative').onclick = () => $('#cameraInput').click();
  $('#camTorch').onclick = async () => {
    const track = cam.stream?.getVideoTracks()[0]; if (!track) return;
    try { cam.torch = !cam.torch; await track.applyConstraints({ advanced: [{ torch: cam.torch }] }); }
    catch { cam.torch = false; }
    $('#camTorch').setAttribute('aria-pressed', String(cam.torch));
  };
  $('#camShutter').onclick = () => {
    const w = video.videoWidth, h = video.videoHeight;
    if (!w || !h) { toast('Камера ещё запускается'); return; }
    let image, thumb;
    try { [image, thumb] = capture(video, w, h); }
    catch { toast('Нет кадра. Попробуйте камеру телефона.'); return; }
    $('#camShutter').disabled = true;
    const fl = document.createElement('div'); fl.className = 'flash'; camEl.appendChild(fl); setTimeout(() => fl.remove(), 300);
    $('#camFrozen').src = image; $('#camFrozen').hidden = false; camEl.classList.add('shot');
    stopStream();
    const shot = cam.seq;
    setTimeout(() => { if (shot === cam.seq && !camEl.hidden) { closeDialog(camEl); startAnalysis(image, thumb); } }, 180);
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { if (cam.stream) stopStream(); return; }
    if (!camEl.hidden && !camEl.classList.contains('shot') && $('#camFallback').hidden && !cam.stream) showResume();
    rollDay(); render();
  });

  async function onFile(e) {
    const file = e.target.files && e.target.files[0]; e.target.value = '';
    if (!file) return;
    let img;
    try { img = await loadImage(file); } catch { toast('Не удалось открыть фото. Попробуйте JPEG или PNG.'); return; }
    if (!camEl.hidden) closeCamera();
    try { startAnalysis(...capture(img, img.naturalWidth, img.naturalHeight)); }
    catch { toast('Не удалось обработать фото. Выберите другой снимок.'); }
  }
  $('#photoInput').addEventListener('change', onFile);
  $('#cameraInput').addEventListener('change', onFile);

  /* ---------- analysis ---------- */
  const sheet = $('#mealSheet');
  let draft = null, inflight = null, reqSeq = 0;

  function sheetMode(editing) {
    $('#refine').hidden = editing; $('#deleteMeal').hidden = !editing;
    $('#saveMeal').textContent = editing ? 'Сохранить' : 'Добавить в дневник';
  }
  function showState(state) {
    sheet.querySelector('.sheet-body').scrollTop = 0;
    $('#sideShot').hidden = !draft.image || draft.editing || draft.model === 'Вручную';
    $('#sideShot').textContent = draft.side ? 'Заменить фото сбоку' : '+ Фото сбоку для оценки высоты';
    $('#restoreDraft').hidden = $('#returnDraft').hidden = !draft.items.length;
    $('#manualFail').hidden = $('#manualWait').hidden = !!draft.items.length;
    $('#mealLoading').hidden = state !== 'loading';
    $('#mealError').hidden = state !== 'error';
    $('#mealResult').hidden = state !== 'result';
    $('#mealFoot').hidden = state !== 'result';
  }
  function abortAnalysis() { inflight?.abort(); inflight = null; reqSeq++; }

  // фото, текст или голос: без фото нейросеть считает по описанию
  function startAnalysis(image, thumb, text = '', source = 'photo') {
    draft = { image, thumb, items: [], question: '', options: [], caption: text, editing: false, day: selected, source };
    $('#caption').value = image ? '' : text; sheetMode(false);
    $('#reanalyze').classList.toggle('ready', !image && !!text); resetChips(); resetMass();
    if (image || thumb) $('#mealPhoto').src = image || thumb; else $('#mealPhoto').removeAttribute('src');
    $('#photoSrc').querySelector('span').textContent = source === 'voice' ? 'Записано голосом' : 'Записано текстом';
    $('#photoSrc').querySelector('use').setAttribute('href', source === 'voice' ? '#i-mic' : '#i-pen');
    $('#retakeBtn').lastChild.textContent = image ? 'Переснять' : 'Изменить описание';
    openDialog(sheet, '#cancelAnalyze');
    analyze();
  }

  const DEMO = {
    model: 'Демо-режим', confidence: 'medium', question: 'Гречка с маслом?', options: ['Без масла', 'Немного', 'Много'],
    items: [
      { name: 'Гречка отварная', role: 'food', fat: 'none', grams: 180, kcal_100: 110, p_100: 4.2, f_100: 1.1, c_100: 21.3 },
      { name: 'Котлета куриная', role: 'food', fat: 'included', grams: 95, kcal_100: 190, p_100: 16, f_100: 11, c_100: 7 },
      { name: 'Огурец', role: 'food', fat: 'none', grams: 60, kcal_100: 15, p_100: 0.8, f_100: 0.1, c_100: 2.8 },
    ],
  };

  async function analyze() {
    abortAnalysis();
    const my = ++reqSeq, ctrl = new AbortController(), d = draft;
    inflight = ctrl;
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; ctrl.abort(); }, 33000);
    const steps = [[0, d.image ? 'Отправляю фото…' : 'Читаю описание…'], [2500, 'Оцениваю состав и вес…'],
      [7000, 'Жду ответ. Если знаете КБЖУ, их можно ввести вручную.'], [16000, 'Ответ задерживается. Можно отменить запрос.']];
    const stepTimers = steps.map(([ms, text]) => setTimeout(() => { if (my === reqSeq) $('#loadingHint').textContent = text; }, ms));
    const slow = { clear: () => stepTimers.forEach(clearTimeout) };
    // без фото: вместо крутилки показываем, что именно сказал человек — видно, что считаем его слова
    $('#think').hidden = !!d.image; $('.scan').hidden = !d.image;
    if (!d.image) $('#thinkQuote').textContent = `«${(d.caption || '').slice(0, 160)}${(d.caption || '').length > 160 ? '…' : ''}»`;
    showState('loading');
    try {
      let data;
      if (CFG.demo) {
        await new Promise((res, rej) => { const t = setTimeout(res, 1400); ctrl.signal.addEventListener('abort', () => { clearTimeout(t); rej(Object.assign(new Error(), { name: 'AbortError' })); }); });
        data = JSON.parse(JSON.stringify(DEMO));
      } else {
        const r = await fetch(API, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctrl.signal,
          body: JSON.stringify({ image: d.image, side: d.side, caption: d.caption, model: db.settings.model }),
        });
        data = await r.json().catch(() => { throw new Error('Ответ прервался. Попробуйте ещё раз.'); });
        if (!r.ok) throw new Error(data.error || 'Сервер не ответил. Попробуйте ещё раз.');
      }
      if (my !== reqSeq || d !== draft) return; // stale response
      if (!data.items || !data.items.length) throw new Error(d.image ? 'Не вижу еды на фото. Сфотографируйте тарелку сверху, целиком.' : 'Не нашёл еды в описании. Напишите блюда и примерное количество.');
      // Если уточнение меняет состав, оставляем возможность вернуться к ручным правкам.
      if (d.items.length) {
        const { previous, ...before } = d;
        d.previous = before;
      }
      Object.assign(d, { resultCaption: d.caption, resultSide: d.side, items: data.items, partial: !!data.partial, ai: JSON.parse(JSON.stringify(data.items)), question: data.question || '', options: data.options || [], model: data.model, confidence: data.confidence });
      if (!d.weighed) d.lockedMass = data.specified || null;
      if (d.lockedMass) HFCalc.scaleMeal(d.items, d.lockedMass);
      HFCalc.setPortion(d.items, d.portion ||= 1);
      renderDraft(); showState('result'); $('#saveMeal').focus({ preventScroll: true });
    } catch (err) {
      if (my !== reqSeq || d !== draft) return;
      if (err.name === 'AbortError' && !timedOut) return;
      $('#mealErrorText').textContent = timedOut ? 'Нейросеть отвечает слишком долго. Попробуйте ещё раз или переснимите.'
        : navigator.onLine === false ? 'Нет интернета. Проверьте подключение.' : err.message;
      showState('error'); $('#retryBtn').focus();
    } finally { clearTimeout(timer); slow.clear(); if (inflight === ctrl) inflight = null; }
  }
  $('#sideShot').onclick = () => $('#sideInput').click();
  $('#sideInput').onchange = async e => {
    const file = e.target.files[0], d = draft; e.target.value = '';
    if (!file) return;
    try {
      const img = await loadImage(file);
      if (draft !== d || sheet.hidden || inflight) return;
      d.side = toJpeg(img, img.naturalWidth, img.naturalHeight, 1024, .82);
      d.caption = $('#caption').value.trim(); analyze();
    } catch { toast('Не удалось прочитать второй снимок'); }
  };
  $('#undoAnalysis').onclick = () => {
    if (!draft.previous) return;
    draft = draft.previous;
    $('#caption').value = draft.resultCaption || ''; draft.caption = $('#caption').value;
    draft.side = draft.resultSide; markChips(); showState('result'); renderDraft();
  };
  $('#restoreDraft').onclick = $('#returnDraft').onclick = () => {
    abortAnalysis(); draft.side = draft.resultSide; showState('result'); renderDraft();
  };
  $('#cancelAnalyze').onclick = () => closeDialog(sheet);
  $('#retryBtn').onclick = analyze;
  $('#retakeBtn').onclick = () => { const d = draft; closeDialog(sheet); if (d.image) openCamera(); else openTextEntry(d.source, d.caption); };
  $('#reanalyze').onclick = () => {
    const v = $('#caption').value.trim();
    if (!draft.image && !v) { $('#caption').focus(); return; }
    draft.caption = v; analyze();
  };
  const chips = [...$('#refineChips').querySelectorAll('button')];
  function resetChips() {
    chips.forEach(b => {
      b.classList.remove('used'); b.setAttribute('aria-pressed', 'false');
      b.hidden = b.dataset.set === 'plate' && !draft.image;
    });
  }
  function markChips() {
    const parts = $('#caption').value.toLowerCase().split(/,\s*/);
    for (const b of chips) {
      const used = parts.includes(b.textContent);
      b.classList.toggle('used', used); b.setAttribute('aria-pressed', String(used));
    }
    $('#reanalyze').classList.toggle('ready', !!$('#caption').value.trim());
  }
  for (const b of chips) b.onclick = () => {
    const input = $('#caption'), set = chips.filter(x => x.dataset.set === b.dataset.set).map(x => x.textContent);
    const parts = input.value.split(/,\s+/).map(x => x.trim()).filter(x => x && !set.includes(x.toLowerCase()));
    if (!b.classList.contains('used')) parts.push(b.textContent);
    input.value = parts.join(', '); markChips();
  };
  $('#caption').addEventListener('input', markChips);
  $('#caption').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('#reanalyze').click(); } });

  const decimal = el => Number(el.value.trim().replace(',', '.'));
  const fmtGrams = n => String(Math.round(n * 100) / 100).replace('.', ',');
  function resetMass() {
    $('#pieceCalc').open = false; $('#pieces').value = $('#pieceGrams').value = '';
  }
  function applyMass(g) {
    if (!(g >= .01 && g <= 5000) || !HFCalc.scaleMeal(draft.items, g * draft.portion, draft.portion)) {
      toast('Укажите вес от 0,01 до 5000 г'); renderTotals(); return;
    }
    draft.weighed = true; draft.lockedMass = g; renderDraft();
  }
  $('#fullGrams').onchange = e => applyMass(decimal(e.target));
  $('#fullGrams').onfocus = e => e.target.select();
  $('#fullGrams').onkeydown = e => { if (e.key === 'Enter') e.target.blur(); };
  $('#applyPieces').onclick = () => {
    const n = decimal($('#pieces')), g = decimal($('#pieceGrams'));
    if (!Number.isInteger(n) || n <= 0 || !(g > 0)) return toast('Введите количество и массу одной штуки');
    applyMass(n * g);
  };
  const form = $('#labelForm');
  function editLabel(index = -1, standalone = false) {
    const origin = standalone ? null : draft;
    const it = origin?.items[index];
    form.reset(); $('#labelError').textContent = '';
    for (const el of form.elements) if (el.name && it) el.value = el.name === 'product' ? it.name : fmtGrams(it[el.name]);
    form.onsubmit = e => {
      e.preventDefault();
      const f = form.elements, name = f.product.value.trim(), grams = decimal(f.grams);
      const [k, p, fat, c] = ['kcal_100', 'p_100', 'f_100', 'c_100'].map(key => decimal(f[key]));
      if (!name || !(grams > 0 && grams <= 5000 && k >= 0 && k <= 900 && p >= 0 && fat >= 0 && c >= 0 && p + fat + c <= 101)) {
        $('#labelError').textContent = 'Проверьте название, вес и КБЖУ на 100 г.'; return;
      }
      closeDialog($('#labelSheet'));
      if (!origin) {
        draft = { day: selected, items: [], portion: 1, editing: false, model: 'Вручную', thumb: '' };
        $('#photoSrc span').textContent = 'Вручную'; $('#mealPhoto').removeAttribute('src'); resetMass();
        sheetMode(false); $('#refine').hidden = true; openDialog(sheet, '#saveMeal');
      } else if (draft !== origin || sheet.hidden) return;
      abortAnalysis();
      const row = { name, grams, g0: grams / (draft.portion || 1), role: it?.role || 'food', fat: 'included', kcal_100: k, p_100: p, f_100: fat, c_100: c };
      if (it) draft.items[index] = row; else draft.items.push(row);
      draft.name = ''; draft.weighed = false; draft.lockedMass = null;
      if (!draft.model) { draft.model = 'Вручную'; $('#refine').hidden = true; }
      showState('result'); renderDraft();
    };
    openDialog($('#labelSheet'), 'input');
  }
  $('#manualMeal').onclick = () => editLabel(-1, true);
  $('#manualAdd').onclick = () => editLabel();
  $('#manualWait').onclick = $('#manualFail').onclick = () => {
    abortAnalysis();
    if (draft.items.length) { showState('result'); renderDraft(); return; }
    $('#mealErrorText').textContent = 'Можно повторить расчёт или ввести данные с упаковки.';
    showState('error'); editLabel();
  };

  const FAT_LABEL = { none: 'без масла', light: 'немного масла', heavy: 'много масла' };
  const FAT_NEXT = { none: 'light', light: 'heavy', heavy: 'none' };
  const capFirst = s => s.charAt(0).toUpperCase() + s.slice(1);
  const titleOf = items => capFirst(items.filter(i => i.role !== 'sauce').map(i => i.name).slice(0, 3).join(', ') || 'Блюдо');

  function renderDraft() {
    $('#mealName').textContent = draft.editing && draft.name ? draft.name : titleOf(draft.items);
    const conf = { low: 'низкая', medium: 'средняя', high: 'высокая' }[draft.confidence] || '';
    $('#undoAnalysis').hidden = !draft.previous;
    $('#mealMeta').textContent = [draft.model, conf && `уверенность ${conf}`].filter(Boolean).join(' · ');
    $('#confNote').hidden = !(draft.confidence === 'low' && !draft.editing);
    $('#confNote').textContent = draft.partial ? 'Получена только часть ответа. Проверьте состав.' : 'Проверьте вес и состав блюда.';
    renderPortion();
    renderTotals();

    const q = $('#question');
    q.hidden = !(draft.question && draft.options.length) || draft.editing;
    if (!q.hidden) {
      $('#qText').textContent = draft.question;
      const box = $('#qOptions'); box.innerHTML = '';
      draft.options.forEach(o => {
        const c = document.createElement('button');
        c.className = 'chip'; c.textContent = o;
        c.onclick = () => { draft.caption = [$('#caption').value.trim(), `${draft.question} — ${o}`].filter(Boolean).join('. '); $('#caption').value = draft.caption; analyze(); };
        box.appendChild(c);
      });
    }

    const ul = $('#items'); ul.innerHTML = '';
    draft.items.forEach((it, idx) => {
      const li = document.createElement('li'); li.className = 'item'; li.style.setProperty('--k', idx);
      const fatBtn = it.fat === 'included' ? '<span>жир в составе</span>'
        : `<button class="fat-tag" data-fat>${FAT_LABEL[it.fat]}</button>`;
      li.innerHTML = `<div><p class="item-name"></p><p class="item-sub"><span class="ikcal"></span>${fatBtn}</p></div>
        <div class="stepper"><button data-d="-1" aria-label="Меньше на 10 грамм"><svg><use href="#i-minus"/></svg></button>
        <input inputmode="decimal" enterkeyhint="done" aria-label="Граммы"><button data-d="1" aria-label="Больше на 10 грамм"><svg><use href="#i-plus"/></svg></button></div>
        <button class="link-btn" data-edit>Изменить КБЖУ</button><button class="item-del" data-del>Убрать</button>`;
      li.querySelector('.item-name').textContent = it.name;
      const input = li.querySelector('input'), fb = li.querySelector('[data-fat]');
      li.querySelector('[data-edit]').onclick = () => editLabel(idx);
      const upd = (g, changed = true) => {
        if (changed && Number.isFinite(g)) {
          it.grams = Math.max(0, Math.min(5000, g)); it.g0 = it.grams / (draft.portion || 1); draft.lockedMass = null; draft.weighed = false;
        }
        input.value = fmtGrams(it.grams);
        li.querySelector('.ikcal').textContent = `${r0(itemTotals(it).kcal)} ккал`;
        if (fb) { fb.textContent = FAT_LABEL[it.fat]; fb.setAttribute('aria-label', `Масло: ${FAT_LABEL[it.fat]}. Нажмите, чтобы изменить`); }
        if (changed) renderTotals();
      };
      upd(it.grams, false);
      li.querySelectorAll('[data-d]').forEach(b => b.onclick = () => upd(it.grams + (it.grams < 50 ? 5 : 10) * +b.dataset.d));
      input.addEventListener('change', () => upd(input.value.trim() ? decimal(input) : it.grams));
      input.addEventListener('focus', () => input.select());
      fb?.addEventListener('click', () => { it.fat = FAT_NEXT[it.fat]; upd(it.grams); });
      li.querySelector('[data-del]').onclick = () => {
        const current = draft;
        const [removed] = draft.items.splice(idx, 1); draft.lockedMass = null; draft.weighed = false; draft.name = ''; renderDraft();
        toast(`Убрано: ${removed.name}`, 'Вернуть', () => { if (current !== draft) return; draft.items.splice(idx, 0, removed); renderDraft(); });
      };
      ul.appendChild(li);
    });

  }
  // анимированный счётчик: цифры «докручиваются» до нового значения
  function tween(el, to) {
    cancelAnimationFrame(el._raf);
    const from = Number(el.textContent) || 0;
    if (from === to || matchMedia('(prefers-reduced-motion: reduce)').matches) { el.textContent = r0(to); return; }
    const t0 = performance.now(), D = 420;
    const step = t => { const k = Math.min(1, (t - t0) / D), e = 1 - (1 - k) ** 3; el.textContent = r0(from + (to - from) * e); if (k < 1) el._raf = requestAnimationFrame(step); };
    el._raf = requestAnimationFrame(step);
  }
  function renderTotals() {
    const grams = draft.items.reduce((a, i) => a + i.grams, 0);
    $('#fullGrams').value = fmtGrams(grams / (draft.portion || 1));
    $('#massHint').textContent = draft.lockedMass ? 'Вес задан вручную' : draft.model === 'Вручную' ? 'По вашим данным' : 'Оценка · исправьте по весам';
    $('#scaleNote').hidden = draft.items.length < 2;
    $('#portionLbl').textContent = 'Съедено · ' + fmtGrams(grams) + ' г';
    $('#shareMeal').disabled = $('#saveMeal').disabled = !grams;
    const t = mealTotals(draft.items);
    tween($('#tKcal'), t.kcal); tween($('#tP'), t.p); tween($('#tF'), t.f); tween($('#tC'), t.c);
  }
  /* «Сколько съели»: не доел — выбираешь долю, граммы всех продуктов пересчитываются от полной порции */
  function renderPortion() {
    const box = $('#portion'); if (!box) return;
    const cur = draft.portion || 1;
    box.innerHTML = PORTIONS.map(([v, l]) => `<button role="radio" aria-checked="${Math.abs(cur - v) < 0.01}" data-portion="${v}">${l}</button>`).join('');
    box.querySelectorAll('[data-portion]').forEach(b => b.onclick = () => setPortion(+b.dataset.portion));
  }
  function setPortion(p) {
    const old = draft.portion || 1;
    HFCalc.setPortion(draft.items, p, old);
    $('#items').classList.remove('rescale'); draft.portion = p; renderDraft();
    void $('#items').offsetWidth; $('#items').classList.add('rescale');
  }

  // Запись блюда в дневник (новое — добавляем, открытое из дневника — сохраняем правки). Возвращает запись или null.
  function commitDraft(quiet) {
    if (!draft.items.some(i => i.grams > 0)) return null;
    if (draft.editing) {
      const m = day(draft.day).meals.find(x => x.id === draft.id);
      if (!m) { toast('Запись уже удалена'); return null; }
      m.name = draft.name || titleOf(draft.items); m.items = draft.items.map(i => ({ ...i }));
      m.portion = draft.portion || 1; m.upd = Date.now();
      const ok = save(); closeDialog(sheet); render();
      if (!quiet) toast(ok ? 'Сохранено' : STORAGE_FULL, null, null, ok ? 2200 : 6000);
      return ok ? { meal: m, isNew: false } : null;
    }
    const now = new Date(), target = draft.day;
    const time = target === today() ? now : new Date(`${target}T${pad(now.getHours())}:${pad(now.getMinutes())}:00`);
    const meal = { id: Math.random().toString(36).slice(2), time: time.getTime(), type: mealType(time), name: titleOf(draft.items),
      thumb: draft.thumb, items: draft.items.map(i => ({ ...i })), model: draft.model || '', portion: draft.portion || 1 };
    day(target).meals.push(meal); freshMeal = meal.id;
    if (draft.image) photos.put(meal.id, draft.image);
    Object.assign(draft, { editing: true, id: meal.id });   // повторное нажатие не создаст дубль
    const ok = save();
    closeDialog(sheet); render();
    if (!ok) { toast(STORAGE_FULL, null, null, 7000); return null; }
    if (!quiet) toast(`Добавлено · ${r0(mealTotals(meal.items).kcal)} ккал`, 'Отменить', () => {
      day(target).meals = day(target).meals.filter(x => x.id !== meal.id); bury(meal.id); save(); render();
    });
    return { meal, isNew: true };
  }
  $('#saveMeal').onclick = () => commitDraft(false);

  function openMeal(m) {
    abortAnalysis();
    draft = { id: m.id, name: m.name, thumb: m.thumb, items: m.items.filter(i => i && typeof i === 'object').map(i => ({ ...i })), editing: true, day: selected, model: m.model, question: '', options: [], portion: m.portion || 1 };
    if (m.thumb) $('#mealPhoto').src = m.thumb; else $('#mealPhoto').removeAttribute('src');
    resetMass(); $('#photoSrc span').textContent = m.model === 'Вручную' ? 'Вручную' : 'Из дневника';
    const current = draft;
    photos.get(m.id).then(image => { if (image && current === draft && !sheet.hidden) { current.image = image; $('#mealPhoto').src = image; } });
    sheetMode(true); renderDraft(); showState('result'); openDialog(sheet, '#saveMeal');
  }
  $('#deleteMeal').onclick = () => {
    const target = draft.day, d = day(target), idx = d.meals.findIndex(x => x.id === draft.id); if (idx < 0) return;
    const [removed] = d.meals.splice(idx, 1); bury(removed.id); save(); closeDialog(sheet); render();
    toast('Приём пищи удалён', 'Вернуть', () => { day(target).meals.splice(idx, 0, removed); unbury(removed.id); save(); render(); });
  };

  /* ---------- water ---------- */
  $('#waterPlus').onclick = () => setWater(day(selected).water + db.settings.glass);
  $('#waterMinus').onclick = () => setWater(day(selected).water - db.settings.glass);

  /* ---------- settings ---------- */
  const settingsSheet = $('#settingsSheet');
  const numFields = { goalKcal: 'goal', goalP: 'p', goalF: 'f', goalC: 'c', glassMl: 'glass', waterGoal: 'waterGoal' };
  function openSettings(focusSel) {
    for (const [id, k] of Object.entries(numFields)) $('#' + id).value = db.settings[k];
    document.querySelectorAll('input[name="model"]').forEach(r => { r.checked = r.value === db.settings.model; });
    openDialog(settingsSheet, focusSel);
  }
  $('#openSettings').onclick = () => openSettings();
  const profilePage = name => window.HFPosts ? window.HFPosts.selectProfile(name) : showTab('profile');
  $('#editGoal').onclick = () => profilePage('params');
  $('#stepCard').onclick = () => profilePage('progress');
  $('#savePurpose').onclick = () => {
    delete $('#purpose').dataset.dirty;
    db.profile.purpose = $('#purpose').value.trim().slice(0, 90);
    db.settings.updated = Date.now();
    toast(save() ? 'Цель сохранена' : STORAGE_FULL); render();
  };
  function smallStep() {
    const t = today(), now = new Date(), days = [];
    for (let i = 6; i >= 0; i--) {
      const k = keyOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() - i));
      days.push(!!db.days[k]?.meals?.length);
    }
    const count = days.filter(Boolean).length, goal = [1,3,5,7].find(n => n > count);
    const step = days[6] ? 'Шаг на сегодня сделан' : 'Сегодня запишите один приём пищи';
    const progress = count === 7 ? 'Все 7 дней с записями' : `За неделю ${count} из 7 · ближайшая отметка — ${goal}`;
    $('#stepCard').hidden = selected !== t;
    $('#stepDots').innerHTML = days.map(on => `<i class="${on ? 'done' : ''}"></i>`).join('');
    $('#whyToday').textContent = db.profile.purpose || (days[6] ? 'Первый шаг сегодня сделан' : 'Запишите один приём пищи');
    $('#stepToday').textContent = db.profile.purpose ? step : count ? progress : 'Задайте личную цель в профиле';
    $('#stepProgress').textContent = step + '. ' + progress + '. Пропуск не стирает предыдущие шаги.';
    if (document.activeElement !== $('#purpose') && !$('#purpose').dataset.dirty) $('#purpose').value = db.profile.purpose || '';
  }
  $('#purpose').oninput = () => { $('#purpose').dataset.dirty = '1'; };
  $('#setupBanner').onclick = () => window.HFOnboarding ? window.HFOnboarding.open() : showTab('profile');
  for (const [id, k] of Object.entries(numFields)) {
    $('#' + id).addEventListener('change', e => {
      const el = e.target, v = Math.round(parseFloat(el.value));
      if (!Number.isFinite(v) || v < +el.min || v > +el.max) { el.value = db.settings[k]; toast(`Допустимо от ${el.min} до ${el.max}`); return; }
      db.settings[k] = v; if (k !== 'glass') db.settings.manualGoal = true; db.settings.updated = Date.now();
      if (!save()) toast(STORAGE_FULL, null, null, 6000);
      render();
    });
  }
  document.querySelectorAll('input[name="model"]').forEach(r => r.addEventListener('change', () => { db.settings.model = r.value; save(); }));

  $('#exportBtn').onclick = async () => {
    const current = db;
    const all = await media.all();
    if (current !== db) return toast('Дневник обновился. Повторите экспорт.');
    const copy = validDb(current);
    for (const d of Object.values(copy.days)) for (const m of d.meals) if (m.th && !m.thumb) m.thumb = all['t:' + m.id] || '';
    const blob = new Blob([JSON.stringify(copy)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `healthy-fit-${today()}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  $('#importBtn').onclick = () => $('#importInput').click();
  $('#importInput').addEventListener('change', async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    let next;
    try { next = validDb(JSON.parse(await f.text())); } catch { next = null; }
    if (!next) { toast('Файл не похож на экспорт дневника'); return; }
    const prev = db; db = next; save(); render();
    const n = Object.values(next.days).reduce((a, d) => a + d.meals.length, 0);
    toast(`Дневник загружен: ${n} приёмов пищи`, 'Отменить', () => { db = prev; save(); render(); }, 8000);
  });

  /* ---------- toast ---------- */
  let toastTimer;
  function toast(text, actionLabel, action, ms) {
    const t = $('#toast'); t.innerHTML = '';
    const s = document.createElement('span'); s.textContent = text; t.appendChild(s);
    if (actionLabel) { const b = document.createElement('button'); b.textContent = actionLabel; b.onclick = () => { action(); t.classList.remove('show'); }; t.appendChild(b); }
    t.classList.toggle('top', stack.length > 0 || !document.querySelector('#onb')?.hidden);
    t.classList.add('show'); clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), ms || (actionLabel ? 5000 : 2200));
  }


  /* ================= v3: tabs ================= */
  let tab = 'today';
  const tabTrail = [];   // история вкладок для «назад»
  function showTab(name, fromBack) {
    if (!['today', 'activity', 'feed', 'chats', 'profile'].includes(name)) return;
    if (!fromBack && name !== tab) { tabTrail.push(tab); if (tabTrail.length > 20) tabTrail.shift(); }
    tab = name;
    for (const t of ['today', 'activity', 'feed', 'chats', 'profile']) $('#tab-' + t).hidden = t !== name;
    setInert();
    // «Активность» живёт внутри «Сегодня»: подсвечиваем ту же кнопку внизу
    const navName = name === 'activity' ? 'today' : name;
    document.querySelectorAll('.day-seg [data-goto]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.goto === name)));
    window.HFSocial?.onTab(name);
    document.querySelectorAll('.tabbtn').forEach(b => { if (b.dataset.tab === navName) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    window.scrollTo(0, 0);
    render();
  }
  document.querySelectorAll('.tabbtn').forEach(b => b.onclick = () => showTab(b.dataset.tab));
  $('#avatarBtn').onclick = () => showTab('profile');
  document.querySelectorAll('.day-seg [data-goto]').forEach(b => b.onclick = () => showTab(b.dataset.goto));
  $('#actLine').style.cursor = 'pointer'; $('#actLine').onclick = () => showTab('activity');
  $('#streakChip').onclick = () => showTab('profile');

  /* ================= v3: streak ================= */
  // День засчитывается, если записан хотя бы один приём пищи. Пропуск закрывается «заморозкой»:
  // 1 заморозка за каждые 7 дней серии, не больше 2. Сегодня не ломает серию до полуночи.
  function streakInfo() {
    const logged = k => (db.days[k]?.meals?.length || 0) > 0;
    const back = (d, n) => keyOf(new Date(d.getFullYear(), d.getMonth(), d.getDate() - n));
    const now = new Date(), t = today();
    let count = 0, freezes = 0, used = 0, i = logged(t) ? 0 : 1;
    const marks = {};
    for (; i < 3650; i++) {
      const k = back(now, i);
      if (logged(k)) { count++; marks[k] = 'on'; if (count % 7 === 0 && freezes < 2) freezes++; continue; }
      if (freezes > 0 && count > 0 && logged(back(now, i + 1))) { freezes--; used++; marks[k] = 'frz'; continue; }
      break;
    }
    // заморозки «вперёд» считаются по хронологии; для простоты берём запас, накопленный к концу
    const best = Math.max(count, db.settings.bestStreak || 0);
    if (best !== db.settings.bestStreak) { db.settings.bestStreak = best; save(); }
    const risk = count > 0 && !logged(t) && now.getHours() >= 17;
    return { count, best, freezes, used, marks, todayDone: logged(t), risk };
  }
  function renderTop() {
    const s = streakInfo(), chip = $('#streakChip');
    $('#streakNum').textContent = s.count;
    chip.classList.toggle('on', s.count > 0 && s.todayDone);
    chip.classList.toggle('risk', s.risk);
    chip.setAttribute('aria-label', `Серия: ${s.count} дн.${s.risk ? ' Запишите еду сегодня, чтобы не потерять' : ''}`);
    paintAvatar($('#avatarTop')); smallStep();
  }
  function paintAvatar(el) {
    const p = db.profile;
    if (p.avatar) { el.style.backgroundImage = `url("${p.avatar}")`; el.textContent = ''; }
    else { el.style.backgroundImage = ''; el.textContent = (p.name || '').trim().charAt(0).toUpperCase() || '·'; }
  }
  const plural = (n, a, b, c) => { const m = n % 10, h = n % 100; return m === 1 && h !== 11 ? a : m >= 2 && m <= 4 && (h < 12 || h > 14) ? b : c; };

  /* ================= v3: activity calendar ================= */
  let calMonth = new Date(); calMonth.setDate(1);
  let actDay = today();
  const ACT_ICON = { gym: 'i-bolt', street: 'i-bolt', hiit: 'i-bolt', martial: 'i-bolt' };
  function renderActivity() {
    const y = calMonth.getFullYear(), m = calMonth.getMonth();
    $('#calMonth').textContent = calMonth.toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' }).replace(' г.', '');
    const first = new Date(y, m, 1), shift = (first.getDay() + 6) % 7, t = today();
    const grid = $('#calGrid'); grid.innerHTML = '';
    let monthKcal = 0, monthDays = 0, monthMin = 0;
    for (let i = 0; i < 42; i++) {
      const d = new Date(y, m, 1 - shift + i), k = keyOf(d);
      if (i >= 35 && d.getMonth() !== m) break;
      const acts = db.days[k]?.acts || [];
      const kcal = acts.length ? acts.reduce((a, x) => a + HFCalc.activityKcal(x.type, x.level, x.min, db.days[k]?.plan?.weight || db.profile.weight || 75), 0) : 0;
      if (d.getMonth() === m && acts.length) { monthDays++; monthKcal += kcal; monthMin += acts.reduce((a, x) => a + x.min, 0); }
      const b = document.createElement('button');
      b.className = 'cday' + (d.getMonth() !== m ? ' out' : '') + (k > t ? ' future' : '') + (acts.length ? ' done' + (kcal >= 300 ? ' lvl2' : '') : '') + (k === t ? ' today' : '');
      b.textContent = d.getDate();
      b.setAttribute('aria-label', d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }) + (acts.length ? `, тренировок: ${acts.length}` : ''));
      b.setAttribute('aria-selected', String(k === actDay));
      b.disabled = k > t;
      b.onclick = () => { actDay = k; renderActivity(); };
      grid.appendChild(b);
    }
    $('#calStats').innerHTML = `<div><b>${monthDays}</b><span>${plural(monthDays, 'день', 'дня', 'дней')} с тренировкой</span></div>
      <div><b>${String(Math.round(monthMin / 60 * 10) / 10).replace('.', ',')}</b><span>${monthMin < 120 && monthMin % 60 === 0 ? plural(monthMin / 60, 'час', 'часа', 'часов') : monthMin === 0 ? 'часов' : 'ч'}</span></div><div><b>≈${monthKcal}</b><span>ккал</span></div>`;
    const dd = new Date(actDay + 'T12:00');
    $('#dayActTitle').textContent = actDay === t ? 'Сегодня' : dd.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' }).replace(/^./, c => c.toUpperCase());
    const list = $('#actList'); list.innerHTML = '';
    const dayObj = day(actDay);
    if (!dayObj.acts.length) list.innerHTML = '<li class="act-empty">Нет тренировок. Нажмите «Тренировка», чтобы отметить.</li>';
    dayObj.acts.forEach(a => {
      const def = HFCalc.ACTIVITIES[a.type], li = document.createElement('li'), b = document.createElement('button');
      b.className = 'act-item';
      b.innerHTML = `<span class="act-ico"><svg><use href="#${ACT_ICON[a.type] || 'i-flame'}"/></svg></span><span><b></b><small>${HFCalc.INTENSITY[a.level]} · ${a.min} мин</small></span><span class="act-kcal">≈${HFCalc.activityKcal(a.type, a.level, a.min, dayObj.plan?.weight || db.profile.weight || 75)} ккал</span>`;
      b.querySelector('b').textContent = def.label;
      b.onclick = () => openAct(a);
      li.appendChild(b); list.appendChild(li);
    });
    const hd = (db.health || {})[actDay] || {};
    const st = $('#stepsInput'); if (document.activeElement !== st) { st.value = dayObj.steps || ''; st.placeholder = hd.steps ? String(hd.steps) : '0'; }
    const stepsUsed = dayObj.steps || hd.steps || 0;
    $('#stepsKcal').textContent = (stepsUsed ? `≈${HFCalc.stepsKcal(stepsUsed, dayObj.plan?.weight || db.profile.weight || 75)} ккал` : 'не учтены') + (hd.active_kcal ? ` · «Здоровье»: ${Math.round(hd.active_kcal)} ккал активности` : hd.steps && !dayObj.steps ? ' · из «Здоровья»' : '');
  }
  $('#calPrev').onclick = () => { calMonth.setMonth(calMonth.getMonth() - 1); renderActivity(); };
  $('#calNext').onclick = () => { const n = new Date(calMonth); n.setMonth(n.getMonth() + 1); if (n <= new Date()) { calMonth = n; renderActivity(); } };
  $('#stepsInput').addEventListener('change', e => {
    const v = Math.max(0, Math.min(100000, Math.round(+e.target.value || 0)));
    day(actDay).steps = v; day(actDay).stepsAt = Date.now(); save(); render();
  });

  // activity sheet
  const actSheet = $('#actSheet');
  let actDraft = null;
  const DURS = [20, 30, 45, 60, 90];
  function openAct(existing) {
    const last = db.settings.lastAct || { type: 'gym', level: 1, min: 60 };
    actDraft = existing ? { ...existing, editing: true } : { id: Math.random().toString(36).slice(2), type: last.type, level: last.level, min: last.min, editing: false };
    $('#actDelete').hidden = !existing; $('#actSave').textContent = existing ? 'Сохранить' : 'Отметить';
    renderActSheet(); openDialog(actSheet, '#actSave');
  }
  function renderActSheet() {
    const box = $('#actTypes'); box.innerHTML = '';
    for (const [k, a] of Object.entries(HFCalc.ACTIVITIES)) {
      const b = document.createElement('button');
      b.className = 'act-type'; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(k === actDraft.type));
      b.innerHTML = `<span></span>`; b.firstChild.textContent = a.label;
      b.onclick = () => { actDraft.type = k; renderActSheet(); };
      box.appendChild(b);
    }
    const hints = HFCalc.ACTIVITIES[actDraft.type].hint.split(' / ');
    $('#actHint').textContent = hints.length === 3 ? `· ${hints[actDraft.level]}` : `· ${HFCalc.ACTIVITIES[actDraft.type].hint}`;
    const seg = $('#actIntensity'); seg.innerHTML = '';
    HFCalc.INTENSITY.forEach((label, i) => {
      const b = document.createElement('button'); b.textContent = label; b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(i === actDraft.level)); b.onclick = () => { actDraft.level = i; renderActSheet(); };
      seg.appendChild(b);
    });
    const chips = $('#actDurChips'); chips.innerHTML = '';
    DURS.forEach(m => {
      const c = document.createElement('button'); c.className = 'chip'; c.textContent = m; c.setAttribute('role', 'radio');
      c.setAttribute('aria-checked', String(m === actDraft.min)); c.onclick = () => { actDraft.min = m; renderActSheet(); };
      chips.appendChild(c);
    });
    const inp = $('#actDur'); if (document.activeElement !== inp) inp.value = actDraft.min;
    $('#actKcal').textContent = `≈ ${HFCalc.activityKcal(actDraft.type, actDraft.level, actDraft.min, db.profile.weight || 75)}`;
  }
  $('#actDur').addEventListener('input', e => { const v = Math.round(+e.target.value); if (v >= 5 && v <= 600) { actDraft.min = v; renderActSheet(); } });
  $('#actSave').onclick = () => {
    const d = day(actDay), rec = { id: actDraft.id, type: actDraft.type, level: actDraft.level, min: actDraft.min };
    const i = d.acts.findIndex(x => x.id === rec.id);
    if (i >= 0) d.acts[i] = rec; else d.acts.push(rec);
    db.settings.lastAct = { type: rec.type, level: rec.level, min: rec.min };
    const ok = save(); closeDialog(actSheet); render();
    toast(ok ? `${HFCalc.ACTIVITIES[rec.type].label} · ≈${HFCalc.activityKcal(rec.type, rec.level, rec.min, db.profile.weight || 75)} ккал` : STORAGE_FULL);
  };
  $('#actDelete').onclick = () => {
    const d = day(actDay), i = d.acts.findIndex(x => x.id === actDraft.id); if (i < 0) return;
    const [rm] = d.acts.splice(i, 1); bury(rm.id); save(); closeDialog(actSheet); render();
    toast('Тренировка удалена', 'Вернуть', () => { d.acts.splice(i, 0, rm); unbury(rm.id); save(); render(); });
  };
  $('#addActBtn').onclick = () => openAct(null);

  /* ================= v3: profile ================= */
  const GOAL_ORDER = ['lose_healthy', 'lose_fast', 'maintain', 'gain_lean'];
  function renderProfile() {
    const p = db.profile;
    paintAvatar($('#avatarBig'));
    const ni = $('#nameInput'); if (document.activeElement !== ni) ni.value = p.name;

    const s = streakInfo(), now = new Date(), wd = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
    const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
    let dots = '';
    for (let i = 0; i < 7; i++) {
      const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i), k = keyOf(d);
      const cls = s.marks[k] === 'on' || (k === today() && s.todayDone) ? 'on' : s.marks[k] === 'frz' ? 'frz' : '';
      dots += `<span><i class="${cls}">${cls === 'on' ? '<svg width="14" height="14" style="color:var(--color-on-ink)"><use href="#i-flame"/></svg>' : ''}</i>${wd[i]}</span>`;
    }
    const msg = s.count === 0 ? 'Запишите приём пищи — начнётся серия.'
      : s.todayDone ? `Сегодня засчитан. Рекорд — ${s.best} ${plural(s.best, 'день', 'дня', 'дней')}.`
      : s.risk ? `Серия сгорит в полночь — запишите хотя бы один приём пищи.`
      : `Запишите еду сегодня, чтобы продолжить серию.`;
    $('#streakCard').innerHTML = `<svg class="flame"><use href="#i-flame"/></svg><div><b>${s.count} ${plural(s.count, 'день', 'дня', 'дней')}</b><p>${msg}${s.freezes ? ` Заморозок в запасе: ${s.freezes}.` : ''}</p></div><div class="streak-dots">${dots}</div>`;

    const safe = HFCalc.safety(p);
    const gg = $('#goalGrid'); gg.innerHTML = '';
    for (const k of GOAL_ORDER) {
      const g = HFCalc.GOALS[k], b = document.createElement('button');
      const blocked = !safe.deficitAllowed && k.startsWith('lose');
      b.className = 'goal'; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(p.goal === k));
      if (blocked) b.setAttribute('aria-disabled', 'true');
      b.innerHTML = '<b></b><small></small>'; b.querySelector('b').textContent = g.label; b.querySelector('small').textContent = g.hint;
      b.onclick = () => { if (blocked) { toast('Дефицит не рекомендуется: ' + safe.reasons.join(', ')); return; } p.goal = k; applyProfile(); };
      gg.appendChild(b);
    }
    document.querySelectorAll('[data-sex]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.sex === p.sex)));
    const fields = { pAge: 'age', pHeight: 'height', pWeight: 'weight', pTarget: 'target', pFat: 'bodyFat' };
    for (const [id, k] of Object.entries(fields)) { const el = $('#' + id); if (document.activeElement !== el) el.value = p[k] || ''; }
    const al = $('#actLevel'); al.innerHTML = '';
    for (const [k, a] of Object.entries(HFCalc.ACTIVITY)) {
      const b = document.createElement('button'); b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(p.activity === k));
      b.innerHTML = '<span></span><small></small>'; b.firstChild.textContent = a.label; b.lastChild.textContent = a.hint;
      b.onclick = () => { p.activity = k; applyProfile(); };
      al.appendChild(b);
    }
    renderPlan(); renderStats();
  }
  function renderPlan() {
    const p = db.profile, t = HFCalc.targets(p), kc = t.p * 4 + t.f * 9 + t.c * 4;
    const pct = v => Math.round(v / kc * 100);
    let eta = '';
    if (t.weeks) {
      const d1 = new Date(Date.now() + t.weeksRange[0] * 7 * 864e5), d2 = new Date(Date.now() + t.weeksRange[1] * 7 * 864e5);
      const f = d => d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
      eta = `<div><b>${f(d1)} – ${f(d2)}</b><span>цель ${p.target} кг (прогноз)</span></div>`;
    }
    $('#planCard').innerHTML = `
      <div class="plan-top"><h2 class="h2">Ваша норма</h2><span class="sub">${HFCalc.GOALS[t.goal].label}</span></div>
      <p class="plan-kcal">${t.kcal} <span class="sub">ккал в день</span></p>
      <div class="plan-bar" aria-hidden="true"><i style="width:${pct(t.p * 4)}%;background:var(--color-protein)"></i><i style="width:${pct(t.f * 9)}%;background:var(--color-fat)"></i><i style="width:${pct(t.c * 4)}%;background:var(--color-carb)"></i></div>
      <div class="plan-legend"><span><b>${t.p} г</b>белки</span><span><b>${t.f} г</b>жиры</span><span><b>${t.c} г</b>углеводы</span></div>
      <div class="plan-meta">
        <div><b>${t.bmr}</b><span>базовый обмен</span></div><div><b>${t.tdee}</b><span>расход без тренировок</span></div>
        <div><b>${fmtKg(t.weeklyKg)} кг</b><span>в неделю</span></div><div><b>${(t.water / 1000).toFixed(1).replace('.', ',')} л</b><span>воды</span></div>
        ${eta}<div><b>${t.bmi}</b><span>ИМТ</span></div>
      </div>
      ${planNotes(t, p)}
      ${t.safety.reasons.length ? `<p class="plan-warn">Без дефицита: ${t.safety.reasons.join(', ')}. Посоветуйтесь с врачом.</p>` : ''}
      <p class="sub small">Формула ${p.bodyFat ? 'Каннингема (по % жира)' : 'Миффлина — Сан Жеора'}. Тренировки и шаги сверх обычных добавляются к норме в свой день. Через 2–3 недели сверьте с трендом веса.</p>`;
  }
  function fmtKg(v) { return (v > 0 ? '+' : v < 0 ? '−' : '') + String(Math.abs(v)).replace('.', ','); }
  function planNotes(t, p) {
    const n = [];
    if (t.targetConflict) n.push(`Цель ${p.target} кг ${p.target > p.weight ? 'выше' : 'ниже'} текущего веса — ${p.target > p.weight ? 'выберите «Набор мышц»' : 'выберите снижение'} или поправьте цель.`);
    if (t.limited) n.push('Темп ограничен безопасным минимумом калорий — реальная скорость ниже, чем у выбранной цели.');
    return n.map(x => `<p class="plan-warn">${x}</p>`).join('');
  }
  window.HFPlanNotes = planNotes; window.HFfmtKg = fmtKg;
  function applyProfile() {
    const p = db.profile, t = HFCalc.targets(p);
    p.configured = true; db.settings.manualGoal = false; db.settings.updated = Date.now();
    Object.assign(db.settings, { goal: t.kcal, p: t.p, f: t.f, c: t.c, waterGoal: t.water });
    if (!save()) toast(STORAGE_FULL);
    render();
  }
  $('#nameInput').addEventListener('change', e => { db.profile.name = e.target.value.trim().slice(0, 30); save(); render(); });
  document.querySelectorAll('[data-sex]').forEach(b => b.onclick = () => { db.profile.sex = b.dataset.sex; applyProfile(); });
  const LIMITS = { pAge: ['age', 14, 99], pHeight: ['height', 120, 230], pWeight: ['weight', 30, 300], pTarget: ['target', 0, 300], pFat: ['bodyFat', 0, 60] };
  for (const [id, [k, lo, hi]] of Object.entries(LIMITS)) {
    $('#' + id).addEventListener('change', e => {
      const raw = e.target.value.trim().replace(',', '.'), v = raw === '' ? 0 : +raw;
      if (!Number.isFinite(v) || (v !== 0 && (v < lo || v > hi)) || ((k === 'age' || k === 'height' || k === 'weight') && !v)) {
        e.target.value = db.profile[k] || ''; toast(`Допустимо от ${lo || 1} до ${hi}`); return;
      }
      db.profile[k] = Math.round(v * 10) / 10;
      if (k === 'weight') logWeight(db.profile.weight, false);
      applyProfile();
    });
  }
  $('#avatarInput').addEventListener('change', async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try {
      const img = await loadImage(f), s = Math.min(img.naturalWidth, img.naturalHeight), c = document.createElement('canvas');
      c.width = c.height = 192;
      c.getContext('2d').drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, 192, 192);
      db.profile.avatar = c.toDataURL('image/jpeg', 0.8);
      if (!save()) toast(STORAGE_FULL); render();
    } catch { toast('Не удалось открыть фото'); }
  });

  /* weight */
  function logWeight(kg, announce = true) {
    const t = today(), i = db.weights.findIndex(w => w.date === t);
    const entry = { date: t, kg, at: Date.now() };
    if (i >= 0) db.weights[i] = entry; else db.weights.push(entry);
    db.weights.sort((a, b) => a.date.localeCompare(b.date));
    if (announce) { db.profile.weight = kg; if (db.profile.configured && !db.settings.manualGoal) applyProfile(); else { save(); render(); } toast(`Записано: ${kg} кг`); }
  }
  const lastKg = () => db.weights.length ? db.weights[db.weights.length - 1].kg : +db.profile.weight || 0;
  // поле веса заранее заполнено последним значением: обычно нужно лишь чуть поправить кнопками ±0,1
  const wIn = () => $('#weighInput');
  wIn().oninput = () => { wIn().dataset.dirty = '1'; };
  const bumpW = d => { wIn().dataset.dirty = '1'; const v = (+String(wIn().value).replace(',', '.') || lastKg() || 70) + d; wIn().value = (Math.round(v * 10) / 10).toFixed(1); };
  $('#weighMinus').onclick = () => bumpW(-0.1); $('#weighPlus').onclick = () => bumpW(0.1);
  $('#weighBtn').onclick = () => {
    const v = +String(wIn().value).replace(',', '.');
    if (!(v >= 30 && v <= 300)) { toast('Введите вес от 30 до 300 кг'); wIn().focus(); return; }
    delete wIn().dataset.dirty; logWeight(Math.round(v * 10) / 10);
  };

  /* ---------- прогресс: аналитика за 7 / 30 дней ----------
     Метрики, которые реально показывают движение к цели:
     • дни в норме калорий (±10% от цели с учётом активности) — главный показатель дисциплины;
     • среднее ккал в день против цели и отклонение от цели по записям;
     • белок в % от нормы — сохраняет мышцы при похудении; вода в % от нормы;
     • дни с записями и серия — регулярность; тренировки и активные ккал;
     • вес: тренд, изменение за период и путь до цели. */
  let statDays = 7;
  function periodStats(n) {
    const now = new Date(), rows = [];
    for (let i = n - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i), k = keyOf(d);
      const t = statsOf(k);
      rows.push({ ...t, k, d, logged: t.meals > 0, acts: t.workouts, act: t.bonus, today: i === 0 });
    }
    const done = rows.filter(r => r.logged && !r.today);
    const avg = (arr, f) => arr.length ? arr.reduce((a, r) => a + f(r), 0) / arr.length : 0;
    const inNorm = done.filter(r => Math.abs(r.kcal - r.goal) <= r.goal * 0.1).length;
    const balance = done.reduce((a, r) => a + (r.kcal - r.goal), 0);

    const w = HFCalc.weightTrend(db.weights.slice(-120)), from = keyOf(rows[0].d);
    const wIn = w.filter(x => x.date >= from), wFirst = wIn[0] || null, wLast = w[w.length - 1] || null;
    return {
      n, rows, logged: rows.filter(r => r.logged).length, done: done.length, inNorm,
      avgKcal: Math.round(avg(done, r => r.kcal)), avgGoal: Math.round(avg(done.length ? done : rows, r => r.goal)),
      protein: Math.round(avg(done.filter(r => r.pGoal > 0), r => r.p / r.pGoal) * 100), water: Math.round(avg(rows.filter(r => r.water > 0), r => r.water / r.waterGoal) * 100),
      workouts: rows.reduce((a, r) => a + r.acts, 0), actKcal: Math.round(rows.reduce((a, r) => a + r.act, 0)),
      balance: Math.round(balance),
      wNow: wLast?.trend ?? null, wDelta: wFirst && wLast && wIn.length > 1 ? Math.round((wLast.trend - wFirst.trend) * 10) / 10 : null,
      streak: streakInfo().count,
    };
  }
  const sgn = v => (v > 0 ? '+' : v < 0 ? '−' : '') + String(Math.abs(v)).replace('.', ',');
  function statInsight(st) {
    if (!st.logged) return { tone: 'idle', title: 'Начните с одного приёма пищи', text: 'Сфотографируйте или наговорите, что съели, — и здесь появится ваш прогресс.' };
    if (!st.done) return { tone: 'good', title: 'Есть первая запись', text: 'Сегодняшний день появится в среднем завтра. Пока можно проверить порции и добавить недостающие записи.' };
    const parts = [], norm = st.done ? st.inNorm / st.done : 0;
    let tone = norm >= 0.7 ? 'good' : norm >= 0.4 ? 'mid' : 'low';
    const title = norm >= 0.7 ? 'Отличный темп — так держать' : norm >= 0.4 ? 'Хорошо идёте, есть куда расти' : 'Записи помогают увидеть привычки';
    if (st.done) parts.push(`${st.inNorm} из ${st.done} ${plural(st.done, 'дня', 'дней', 'дней')} в норме калорий`);
    if (st.wDelta !== null) parts.push(`тренд веса ${sgn(st.wDelta)} кг`);
    if (st.protein && st.protein < 80) parts.push(`в записях в среднем ${st.protein}% цели по белку`);
    if (st.logged < st.n * 0.6) parts.push(`записаны ${st.logged} из ${st.n} дней`);
    return { tone, title, text: parts.join(' · ') + '.' };
  }
  function renderStats() {
    if (!$('#stGrid')) return;
    const st = periodStats(statDays), ins = statInsight(st), p = db.profile;
    document.querySelectorAll('#stPeriod [data-days]').forEach(b => b.setAttribute('aria-checked', String(+b.dataset.days === statDays)));
    $('#stInsight').className = `st-insight tone-${ins.tone}`;
    $('#stInsight').innerHTML = `<b></b><p></p>`; $('#stInsight b').textContent = ins.title; $('#stInsight p').textContent = ins.text;
    // вес
    const kg = lastKg(); if (document.activeElement !== wIn() && !wIn().dataset.dirty && kg) wIn().value = (+kg).toFixed(1);
    const todayW = db.weights.find(w => w.date === today());
    $('#wNow').textContent = st.wNow ? `Тренд ${String(st.wNow).replace('.', ',')} кг${st.wDelta !== null ? ` · ${sgn(st.wDelta)} кг за ${statDays} дн.` : ''}` : 'Записывайте утром натощак, 2–3 раза в неделю';
    $('#weighBtn').textContent = todayW ? `Обновить вес за сегодня · ${String(todayW.kg).replace('.', ',')} кг` : 'Записать вес за сегодня';
    const start = db.weights[0]?.kg, tgt = +p.target;
    if (tgt && start && kg && Math.abs(start - tgt) > 0.2) {
      const pct = Math.max(0, Math.min(1, (start - kg) / (start - tgt)));
      $('#wGoal').hidden = false;
      $('#wGoal').innerHTML = `<div class="wg-track"><i style="width:${Math.round(pct * 100)}%"></i></div><p><span>Старт ${String(start).replace('.', ',')}</span><b>${Math.round(pct * 100)}% пути</b><span>Цель ${String(tgt).replace('.', ',')}</span></p>`;
    } else $('#wGoal').hidden = true;
    // плитки
    const tile = (cls, label, val, sub, k) => `<div class="st-tile ${cls}"><p class="st-lbl">${label}</p><p class="st-val">${val}</p>${k != null ? `<div class="st-meter"><i style="width:${Math.max(0, Math.min(100, k))}%"></i></div>` : ''}<p class="st-sub">${sub}</p></div>`;
    const dl = st.avgKcal - st.avgGoal;
    $('#stGrid').innerHTML = [
      tile('t-norm', 'В норме калорий', `${st.inNorm}<small>/${st.done || 0}</small>`, 'дней ±10% от цели', st.done ? st.inNorm / st.done * 100 : 0),
      tile('t-kcal', 'Среднее в день', `${st.avgKcal || '—'}<small> ккал</small>`, st.done ? `${dl > 0 ? '+' : dl < 0 ? '−' : ''}${Math.abs(dl)} к цели ${st.avgGoal}` : 'нет полных дней', null),
      tile('t-bal', 'Отклонение от цели', `${st.balance > 0 ? '+' : st.balance < 0 ? '−' : ''}${Math.abs(st.balance).toLocaleString('ru-RU')}<small> ккал</small>`, 'по записям прошлых дней', null),
      tile('t-prot', 'Белок', `${st.protein || 0}<small>%</small>`, `от нормы ${db.settings.p} г`, st.protein),
      tile('t-days', 'Регулярность', `${st.logged}<small>/${st.n}</small>`, `дней с записями · серия ${st.streak}`, st.logged / st.n * 100),
      tile('t-water', 'Вода', `${st.water || 0}<small>%</small>`, 'по дням с записями воды', st.water),
      tile('t-act', 'Активность', `${st.workouts}<small> ${plural(st.workouts, 'трен.', 'трен.', 'трен.')}</small>`, `${st.actKcal} активных ккал`, null),
    ].join('');
    renderWeight(st.rows[0].k); renderWeekBars(st.rows); renderAdvice();
  }
  document.querySelectorAll('#stPeriod [data-days]').forEach(b => b.onclick = () => { statDays = +b.dataset.days; renderStats(); });
  function renderWeight(from) {
    const box = $('#wChart'), pts = HFCalc.weightTrend(db.weights.slice(-120)).filter(x => x.date >= from && x.date <= today());
    if (pts.length < 2) { box.innerHTML = `<p class="wchart-empty">Для графика нужны два измерения за выбранный период.</p>`; return; }
    const W = 320, H = 150, pl = 30, pr = 8, pt = 10, pb = 20;
    const vals = pts.flatMap(p => [p.kg, p.trend]);
    let lo = Math.floor(Math.min(...vals) - 0.5), hi = Math.ceil(Math.max(...vals) + 0.5); if (hi - lo < 2) { hi += 1; lo -= 1; }
    const t0 = Date.parse(pts[0].date), t1 = Date.parse(pts[pts.length - 1].date) || t0 + 1;
    const x = d => pl + (Date.parse(d) - t0) / Math.max(1, t1 - t0) * (W - pl - pr), y = v => pt + (hi - v) / (hi - lo) * (H - pt - pb);
    const ticks = [lo, Math.round((lo + hi) / 2 * 10) / 10, hi];
    const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.date).toFixed(1)} ${y(p.trend).toFixed(1)}`).join(' ');
    const area = line + ` L${x(pts[pts.length - 1].date).toFixed(1)} ${H - pb} L${x(pts[0].date).toFixed(1)} ${H - pb} Z`;
    const f = d => new Date(d + 'T12:00').toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
    const last = pts[pts.length - 1], first = pts[0], diff = Math.round((last.trend - first.trend) * 10) / 10;
    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="График веса: тренд ${last.trend} кг">
      ${ticks.map(v => `<line class="w-grid" x1="${pl}" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}"/><text class="w-lbl" x="${pl - 6}" y="${y(v) + 3}" text-anchor="end">${v}</text>`).join('')}
      ${db.profile.target && db.profile.target >= lo && db.profile.target <= hi ? `<line class="w-goal" x1="${pl}" x2="${W - pr}" y1="${y(db.profile.target)}" y2="${y(db.profile.target)}"/>` : ''}
      <path class="w-area" d="${area}" opacity="0.7"/>
      ${pts.map(p => `<circle class="w-dot" cx="${x(p.date).toFixed(1)}" cy="${y(p.kg).toFixed(1)}" r="2.5"/>`).join('')}
      <path class="w-trend" d="${line}"/>
      <text class="w-lbl" x="${pl}" y="${H - 4}">${f(first.date)}</text><text class="w-lbl" x="${W - pr}" y="${H - 4}" text-anchor="end">${f(last.date)}</text>
      </svg>`;
  }
  function renderWeekBars(days) {
    const box = $('#weekBars'), n = days.length;
    const rows = days.map((r, i) => ({ ...r, eaten: r.kcal, lbl: n <= 7 ? WD[r.d.getDay()] : (i % 5 === 4 ? String(r.d.getDate()) : '') }));
    const range = $('#barPick');
    range.max = n - 1; range.value = n - 1;
    const select = i => {
      const r = rows[i]; range.value = i;
      $('#barReadout').textContent = r.k.slice(5).split('-').reverse().join('.') + (r.logged ? ` · ${r0(r.kcal)} из ${r.goal} ккал · Б ${r0(r.p)} · Ж ${r0(r.f)} · У ${r0(r.c)}` : ' · нет записей еды');
      [...box.children].forEach((el, idx) => el.classList.toggle('picked', idx === i));
    };
    range.oninput = () => select(+range.value);
    const max = Math.max(...rows.map(r => Math.max(r.eaten, r.goal))) * 1.1 || 1;
    $('#barsTitle').textContent = n <= 7 ? 'Калории за неделю' : 'Калории за 30 дней';
    box.classList.toggle('dense', n > 7);
    box.innerHTML = rows.map(r => `<div class="bar" title="${Math.round(r.eaten)} из ${r.goal} ккал"><div class="bar-col"><i class="${r.eaten > r.goal * 1.1 ? 'over' : r.eaten && Math.abs(r.eaten - r.goal) <= r.goal * 0.1 ? 'ok' : ''}" style="height:${r.eaten / max * 100}%"></i><b style="bottom:${r.goal / max * 100}%"></b></div><span>${r.lbl}</span></div>`).join('');
    [...box.children].forEach((el, i) => el.onclick = () => select(i)); select(n - 1);
    box.setAttribute('aria-label', `Калории за ${n} дней: ` + rows.filter(r => r.eaten).map(r => `${r.k.slice(5)} ${Math.round(r.eaten)}`).join(', '));
  }

  let adviceDays = 1, adviceSeq = 0, adviceKey;
  function renderAdvice() {
    const rows = periodStats(adviceDays).rows.filter(r => r.logged);
    const avg = key => Math.round(rows.reduce((a, r) => a + r[key], 0) / (rows.length || 1));
    const facts = { days: adviceDays, logged: rows.length, kcal: avg('kcal'), p: avg('p'), f: avg('f'), c: avg('c'), goal: avg('goal'), pGoal: avg('pGoal'),
      lightDays: rows.filter(r => r.meals === 1).length, waterDays: rows.filter(r => r.water > 0).length };
    const key = JSON.stringify([db.owner, facts]);
    if (key === adviceKey) return;
    adviceKey = key; const seq = ++adviceSeq;
    const button = $('#aiAdvice'), note = $('#adviceNote'), advice = $('#adviceText');
    const daily = adviceDays === 1;
    $('#adviceFacts').textContent = rows.length ? (daily ? 'Сегодня' : `Среднее за дни с едой (${rows.length}/30)`) +
      ` · ${facts.kcal} из ${facts.goal} ккал · Б ${facts.p} · Ж ${facts.f} · У ${facts.c} г` : 'За период нет записей еды';
    advice.textContent = !rows.length ? 'Запишите первое блюдо. Для упаковки можно ввести данные с этикетки.' :
      facts.lightDays > rows.length / 2 ? 'В большинстве записанных дней есть только один приём пищи. Проверьте, все ли блюда отмечены, прежде чем сравнивать с целью.' :
      facts.p < facts.pGoal * .8 ? 'В записях мало белка относительно цели. Проверьте состав блюд. Вариант для следующего приёма пищи — йогурт без добавок или фасоль в салате.' :
      facts.waterDays < rows.length / 2 ? 'Вода редко отмечена. Попробуйте записывать её одновременно с едой.' :
      'Сохраните вес привычной порции по кухонным весам и сравните с оценкой по фото.';
    if (daily && facts.lightDays) advice.textContent = 'Пока записан один приём пищи. Уточните вес порции и проверьте, учтены ли соусы и напитки.';
    button.disabled = false; button.hidden = !rows.length;
    note.textContent = rows.length ? 'По кнопке ИИ получит только сводные цифры за период.' : '';
    button.onclick = async () => {
      if (!window.HFSocial?.me) { note.textContent = 'Для совета ИИ войдите в аккаунт.'; return; }
      button.disabled = true; note.textContent = 'Подбираю совет…';
      try {
        const r = await window.HFSocial.api('/api/advice', { method: 'POST', body: facts });
        if (seq !== adviceSeq) return;
        if (!r.tip) throw Error();
        advice.textContent = r.tip; note.textContent = 'Совет ИИ по вашим записям. Дневник может быть неполным.';
      } catch { if (seq === adviceSeq) note.textContent = 'ИИ сейчас недоступен. Выше — подсказка по дневнику.'; }
      finally { if (seq === adviceSeq) button.disabled = false; }
    };
  }
  document.querySelectorAll('#advicePeriod button').forEach(b => b.onclick = () => {
    adviceDays = +b.dataset.span;
    document.querySelectorAll('#advicePeriod button').forEach(x => x.setAttribute('aria-checked', String(x === b)));
    renderAdvice();
  });

  $('#shareMeal').onclick = async () => {
    const d = draft;
    // в ленту и друзьям — полное фото (1024 px); для блюда из дневника берём сохранённое, иначе миниатюру
    const image = d.image || (d.id ? await photos.get(d.id) : '') || d.thumb;
    // отправили другу или в профиль — блюдо сразу засчитывается в дневник
    window.HFSocial?.shareMeal({ name: $('#mealName').textContent, thumb: d.thumb, image, items: d.items.map(i => ({ ...i })), totals: mealTotals(d.items),
      onSent: () => draft === d && !sheet.hidden ? commitDraft(true) : null });
  };
  // мультипост «мой день»: все блюда дня с фото — каруселью в одной публикации
  $('#shareDay').onclick = async () => {
    const meals = day(selected).meals.filter(m => m.thumb).sort((a, b) => a.time - b.time).slice(0, 10);
    if (meals.length < 2) return;
    const images = await Promise.all(meals.map(async m => (await photos.get(m.id)) || m.thumb));
    const tm = ts => new Date(ts).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
    const dt = selected === today() ? '' : ' · ' + new Date(selected + 'T12:00').toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
    window.HFSocial?.shareMeal({ day: true, name: `Мой день${dt}`, thumb: meals[0].thumb, thumbs: meals.map(m => m.thumb), images,
      meals: meals.map(m => { const t = mealTotals(m.items); return { title: m.name, kcal: t.kcal, p: t.p, f: t.f, c: t.c, time: tm(m.time) }; }),
      items: [], totals: dayTotals(selected) });
  };
  /* ---------- диктовка (Web Speech API) ----------
     Safari и Chrome распознают русскую речь сами; если браузер не умеет — подсказываем микрофон на клавиатуре. */
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec = null;
  function dictate(input, { onState } = {}) {
    if (rec) { rec.stop(); return; }
    if (!SR) { input.focus(); toast('Голосовой ввод: нажмите 🎤 на клавиатуре телефона'); return; }
    const r = rec = new SR(); r.lang = 'ru-RU'; r.interimResults = true; r.continuous = true;
    const base = input.value.trim(); let finalText = '';
    r.onresult = e => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) { const t = e.results[i][0].transcript; if (e.results[i].isFinal) finalText += t; else interim += t; }
      input.value = [base, (finalText + interim).trim()].filter(Boolean).join(base ? ', ' : '');
      input.dispatchEvent(new Event('input'));
    };
    r.onerror = e => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') toast('Нет доступа к микрофону. Можно надиктовать кнопкой 🎤 на клавиатуре'); else if (e.error === 'no-speech') toast('Ничего не услышал — попробуйте ещё раз'); };
    r.onend = () => { if (rec === r) rec = null; onState?.(false); };
    try { r.start(); onState?.(true); } catch { rec = null; onState?.(false); }
  }
  const stopDictation = () => { try { rec?.stop(); } catch {} };
  const micState = btn => on => { btn.classList.toggle('on', on); btn.setAttribute('aria-pressed', String(on)); };
  $('#captionMic').onclick = () => dictate($('#caption'), { onState: on => { micState($('#captionMic'))(on); if (!on && $('#caption').value.trim()) $('#reanalyze').classList.add('ready'); } });

  /* ---------- еда голосом ----------
     Состояния: «слушаю» (красная кнопка-стоп, бегущая волна, таймер) и «пауза» (микрофон, текст можно править).
     Остановить можно в любой момент: интерфейс переключается сразу, не дожидаясь ответа распознавания. */
  const voiceSheet = $('#voiceSheet'), vsIn = $('#vsInput'), vsWave = $('#vsWave');
  vsWave.innerHTML = Array.from({ length: 28 }, (_, i) => `<i style="--k:${(Math.sin(i * 1.7) + 1.4) / 2.4};--t:${640 + (i * 97) % 420}ms"></i>`).join('');
  const V = { rec: null, on: false, t0: 0, timer: null, kill: null, src: 'voice' };
  const vsUpd = () => { const has = vsIn.value.trim().length > 1; $('#vsGo').disabled = !has; $('#vsClear').disabled = !vsIn.value; $('#vsHint').hidden = has || V.on;
    vsIn.style.height = 'auto'; vsIn.style.height = Math.min(200, Math.max(84, vsIn.scrollHeight)) + 'px'; };
  vsIn.addEventListener('input', vsUpd);
  function vsState(on, status) {
    V.on = on; voiceSheet.classList.toggle('listening', on);
    const main = $('#vsMain'); main.querySelector('use').setAttribute('href', on ? '#i-stop' : '#i-mic');
    main.setAttribute('aria-label', on ? 'Остановить запись' : vsIn.value.trim() ? 'Продолжить говорить' : 'Говорить');
    $('#vsStatus').textContent = status || (on ? 'Слушаю… нажмите, чтобы остановить' : vsIn.value.trim() ? 'Проверьте текст и нажмите «Посчитать»' : 'Нажмите на микрофон и говорите');
    clearInterval(V.timer);
    if (on) { V.t0 = Date.now(); $('#vsTime').textContent = '0:00';
      V.timer = setInterval(() => { const s = (Date.now() - V.t0) / 1000; $('#vsTime').textContent = `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`; if (s > 90) vsStop(); }, 250); }
    vsUpd();
  }
  function vsStart() {
    if (!SR) { vsState(false, 'В этом браузере нет распознавания речи — нажмите 🎤 на клавиатуре и надиктуйте'); vsIn.focus(); return; }
    if (V.rec) return;
    const r = V.rec = new SR(); r.lang = 'ru-RU'; r.interimResults = true; r.continuous = true;
    const base = vsIn.value.trim(); let fin = '';
    r.onresult = e => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) { const t = e.results[i][0].transcript; if (e.results[i].isFinal) fin += t; else interim += t; }
      vsIn.value = [base, (fin + interim).trim()].filter(Boolean).join(base ? ', ' : ''); vsUpd();
      voiceSheet.classList.remove('speaking'); void voiceSheet.offsetWidth; voiceSheet.classList.add('speaking');   // волна «вспыхивает» на каждое слово
    };
    r.onerror = e => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') vsState(false, 'Нет доступа к микрофону. Разрешите его или надиктуйте кнопкой 🎤 на клавиатуре');
      else if (e.error === 'no-speech') vsState(false, 'Ничего не услышал — нажмите и говорите ещё раз'); };
    r.onend = () => { clearTimeout(V.kill); if (V.rec === r) { V.rec = null; if (V.on) vsState(false); } };
    try { r.start(); vsState(true); try { navigator.vibrate?.(12); } catch {} } catch { V.rec = null; vsState(false, 'Не удалось включить микрофон — попробуйте ещё раз'); }
  }
  function vsStop() {
    const r = V.rec; vsState(false);   // кнопка реагирует сразу
    if (!r) return;
    try { r.stop(); } catch {}
    clearTimeout(V.kill); V.kill = setTimeout(() => { try { r.abort(); } catch {} if (V.rec === r) V.rec = null; }, 1200);   // iOS иногда «зависает» на stop
  }
  function openVoice(text = '', autostart = true) {
    vsIn.value = text; vsState(false); vsUpd();
    openDialog(voiceSheet, '#vsMain');
    if (autostart) setTimeout(vsStart, 280);
  }
  const openTextEntry = (mode, text) => openVoice(text, !text);
  $('#vsMain').onclick = () => V.on ? vsStop() : vsStart();
  $('#vsClear').onclick = () => { vsIn.value = ''; vsUpd(); if (!V.on) vsState(false); };
  $('#vsGo').onclick = () => { vsStop(); const t = vsIn.value.trim(); if (t.length < 2) return; closeDialog(voiceSheet); startAnalysis(null, '', t, 'voice'); };
  vsIn.addEventListener('focus', () => { if (V.on) vsStop(); });   // начал править руками — запись останавливаем
  voiceSheet.addEventListener('click', e => { if (e.target.closest('[data-close]')) vsStop(); });
  new MutationObserver(() => { if (voiceSheet.hidden) vsStop(); }).observe(voiceSheet, { attributes: true, attributeFilter: ['hidden'] });

  /* ---------- кнопка камеры: тап — фото, удержание — капля «Голосом» ----------
     Из кнопки вверх «вытекает» капля и отрывается, как желток от белка. Ведёшь палец к ней и отпускаешь — запись голосом.
     Отпустил на месте — капля остаётся, по ней можно просто тапнуть. */
  {
    const fab = $('#openCamera'), goo = $('#fabGoo'), vb = $('#fabVoice');
    let hold = null, open = false, hot = false, suppressClick = false;
    const setHot = v => { if (hot === v) return; hot = v; vb.classList.toggle('hot', v); if (v) try { navigator.vibrate?.(8); } catch {} };
    const show = () => { open = true; goo.classList.add('open'); vb.classList.add('open'); fab.classList.add('radial-on'); vb.tabIndex = 0; vb.setAttribute('aria-hidden', 'false'); try { navigator.vibrate?.(14); } catch {} };
    const hide = () => { open = false; goo.classList.remove('open'); vb.classList.remove('open'); fab.classList.remove('radial-on'); vb.tabIndex = -1; vb.setAttribute('aria-hidden', 'true'); setHot(false); };
    const pick = () => { hide(); openVoice(); };
    const hit = (x, y) => { const r = vb.querySelector('.fv-ico').getBoundingClientRect(); return r.width > 0 && Math.hypot(x - (r.left + r.width / 2), y - (r.top + r.height / 2)) < 44; };
    fab.addEventListener('pointerdown', e => {
      if (e.button) return;
      if (open) { if (e.pointerType !== 'mouse') { hide(); suppressClick = true; setTimeout(() => { suppressClick = false; }, 500); } return; }
      document.documentElement.classList.add('no-select');   // долгое нажатие не выделяет текст на экране
      hold = { t: setTimeout(() => { hold.long = true; show(); }, 280) };
      try { fab.setPointerCapture(e.pointerId); } catch {}
    });
    // дотянулся пальцем до микрофона — сразу выбираем, отпускать не нужно
    fab.addEventListener('pointermove', e => {
      if (!hold?.long) return;
      if (hit(e.clientX, e.clientY)) { clearTimeout(hold.t); hold = null; document.documentElement.classList.remove('no-select');
        suppressClick = true; setTimeout(() => { suppressClick = false; }, 500); setHot(true); setTimeout(pick, 120); }
    });
    fab.addEventListener('pointerup', e => {
      document.documentElement.classList.remove('no-select');
      if (!hold) return; clearTimeout(hold.t); const h = hold; hold = null;
      if (!h.long) {                             // короткий тап — камера (на касаниях click подавлен ради жеста, открываем сами)
        if (e.pointerType !== 'mouse') { suppressClick = true; setTimeout(() => { suppressClick = false; }, 500); if (open) hide(); else openCamera(); }
        return;
      }
      suppressClick = true; setTimeout(() => { suppressClick = false; }, 400);
      if (hit(e.clientX, e.clientY)) pick();
    });
    fab.addEventListener('pointercancel', () => { document.documentElement.classList.remove('no-select'); if (hold) { clearTimeout(hold.t); hold = null; } });
    fab.addEventListener('contextmenu', e => e.preventDefault());
    // iOS: без этого движение пальца от кнопки прокручивает страницу и обрывает жест (pointercancel) — микрофон не выбрать
    fab.addEventListener('touchstart', e => { if (e.touches.length === 1) e.preventDefault(); }, { passive: false });
    fab.addEventListener('touchmove', e => { if (e.cancelable) e.preventDefault(); }, { passive: false });
    fab.onclick = () => { if (suppressClick) return; if (open) { hide(); return; } openCamera(); };
    vb.onclick = pick;
    document.addEventListener('pointerdown', e => { if (open && !e.target.closest('#fabVoice, #openCamera')) hide(); }, true);
    document.addEventListener('keydown', e => { if (open && e.key === 'Escape') hide(); });
    try { if (!localStorage.getItem('hf.fabHint2')) setTimeout(() => { if (!stack.length && tab === 'today' && $('#onb')?.hidden !== false) { toast('Удерживайте камеру — можно записать еду голосом'); localStorage.setItem('hf.fabHint2', '1'); } }, 2500); } catch {}
  }

  /* ---------- «Назад»: закрыть верхнее окно или вернуться на прошлую вкладку ---------- */
  // У окна может быть свой обработчик (чат останавливает опрос, камера — поток): el._back()
  function goBack() {
    const top = stack[stack.length - 1];
    if (top) { const el = top.el; el === camEl ? closeCamera() : el._back ? el._back() : closeDialog(el); return true; }
    while (tabTrail.length) { const prev = tabTrail.pop(); if (prev !== tab) { showTab(prev, true); return true; } }
    return false;
  }
  const canBack = () => stack.length > 0 || tabTrail.some(t => t !== tab);
  // Safari: системный свайп «назад» ловим через одну «пустую» запись истории.
  // Запись ставим только когда есть куда возвращаться и не прямо в popstate: Safari в это время
  // доигрывает анимацию жеста, и экран «залипал» на секунду-две.
  let armed = false;
  const arm = () => { if (!armed && canBack()) { try { history.pushState({ hf: 1 }, ''); armed = true; } catch {} } };
  for (const ev of ['click', 'touchend']) addEventListener(ev, () => { if (!armed) setTimeout(arm, 0); }, { capture: true, passive: true });
  window.addEventListener('popstate', () => {
    armed = false;
    if (!goBack()) { history.back(); return; }   // уже на главном экране — даём уйти со страницы как обычно
    setTimeout(arm, 450);   // есть куда ещё возвращаться — новую запись ставим после анимации жеста
  });

  /* ---------- жесты по горизонтали ----------
     Открыто окно (чат, профиль, шторка): свайп вправо с любого места = «назад», окно едет за пальцем.
     Окон нет: свайп влево/вправо листает вкладки по порядку нижнего меню — Сегодня · Активность · Лента · Чаты · Профиль.
     В браузере от самых краёв не перехватываем: там системные жесты Safari «назад/вперёд». */
  const standaloneApp = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const TAB_ORDER = ['today', 'activity', 'feed', 'chats', 'profile'];
  {
    const hint = document.createElement('div'); hint.className = 'edge-back'; hint.innerHTML = '<svg><use href="#i-back"/></svg>'; document.body.appendChild(hint);
    const SKIP = 'input, textarea, select, [contenteditable], .composer, .comment-form, .cam, .stepper, .rec-bar, .fab, .fab-voice, [data-noswipe]';
    // ближайшая лента, которая сама листается вбок (друзья, карусель, подсказки); пока ей есть куда листать — жест её
    const hScroller = el => { for (; el && el !== document.body; el = el.parentElement) if (el.scrollWidth > el.clientWidth + 8 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return el; return null; };
    const canScrollX = (sc, dx) => dx < 0 ? sc.scrollLeft + sc.clientWidth < sc.scrollWidth - 2 : sc.scrollLeft > 2;
    const tabEl = n => $('#tab-' + n);
    let g = null;
    const reset = () => { hint.style.cssText = ''; hint.classList.remove('on'); };
    addEventListener('touchstart', e => {
      g = null; if (e.touches.length > 1) return;
      const t = e.touches[0], tg = e.target;
      if (!standaloneApp && t.clientX < 18) return;   // левый край — системный «назад» Safari
      if (tg.closest?.(SKIP)) return;
      if (document.querySelector('#onb:not([hidden]), .fab-goo.open')) return;
      for (let i = stack.length - 1; i >= 0; i--) if (stack[i].el.hidden) stack.splice(i, 1);   // «зависшие» закрытые окна не должны блокировать листание
      const top = stack[stack.length - 1]?.el;
      // несохранённый результат распознавания свайпом не закрываем: случайный жест стоил бы повторного запроса к нейросети
      if (top?.id === 'mealSheet' && draft && !draft.editing) return;
      const sc = hScroller(tg);
      if (top) g = { mode: 'back', sc, x: t.clientX, y: t.clientY, t: performance.now(), dx: 0, lock: 0, el: top.matches('.chat, .uview') ? top : null };
      else g = { mode: 'tabs', sc, x: t.clientX, y: t.clientY, t: performance.now(), dx: 0, lock: 0, el: tabEl(tab), i: TAB_ORDER.indexOf(tab) };
    }, { passive: true });
    addEventListener('touchmove', e => {
      if (!g) return; const t = e.touches[0], dx = t.clientX - g.x, dy = t.clientY - g.y;
      if (!g.lock) {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
        if (Math.abs(dy) >= Math.abs(dx) || (g.mode === 'back' && dx <= 0)) { g = null; return; }   // вертикально (прокрутка) — не наше
        if (g.sc && canScrollX(g.sc, dx)) { g = null; return; }   // лента под пальцем ещё листается — пусть листается она
        g.lock = 1; if (g.el) g.el.style.transition = 'none';
      }
      if (e.cancelable) e.preventDefault();
      if (g.mode === 'back') {
        g.dx = Math.max(0, dx);
        if (g.el) { g.el.style.transform = `translate3d(${g.dx}px,0,0)`; g.el.style.boxShadow = '-8px 0 24px oklch(0% 0 0 / 0.12)'; }
        const k = Math.min(1, g.dx / 90); hint.style.cssText = `opacity:${k};transform:translate(${Math.min(g.dx, 90) * 0.5}px,-50%) scale(${0.6 + 0.4 * k})`; hint.classList.toggle('on', g.dx > 80);
        return;
      }
      // вкладки: содержимое едет за пальцем; у крайней вкладки — «резинка»
      const next = TAB_ORDER[g.i + (dx < 0 ? 1 : -1)];
      g.dx = dx; const shown = next ? dx * 0.55 : dx * 0.12;
      if (g.el) { g.el.style.transform = `translate3d(${shown}px,0,0)`; g.el.style.opacity = String(1 - Math.min(0.5, Math.abs(shown) / 500)); }
    }, { passive: false });
    const end = () => {
      if (!g) return; const { mode, el, dx, lock, i } = g, v = Math.abs(dx) / Math.max(1, performance.now() - g.t); g = null; reset();
      if (!lock) return;
      const go = Math.abs(dx) > 64 || (v > 0.35 && Math.abs(dx) > 30);
      if (mode === 'tabs') {
        const next = go ? TAB_ORDER[i + (dx < 0 ? 1 : -1)] : null;
        if (!el) { if (next) showTab(next); return; }
        el.style.transition = 'transform 160ms cubic-bezier(.4,0,1,1), opacity 160ms linear';
        if (!next) { el.style.transform = ''; el.style.opacity = ''; setTimeout(() => { el.style.transition = ''; }, 170); return; }
        const dir = dx < 0 ? -1 : 1;
        el.style.transform = `translate3d(${dir * 40}%,0,0)`; el.style.opacity = '0';
        try { navigator.vibrate?.(6); } catch {}
        setTimeout(() => {
          el.style.transition = el.style.transform = el.style.opacity = '';
          showTab(next);
          const ne = tabEl(next); if (!ne) return;
          ne.style.transition = 'none'; ne.style.transform = `translate3d(${-dir * 30}%,0,0)`; ne.style.opacity = '0';
          requestAnimationFrame(() => requestAnimationFrame(() => {
            ne.style.transition = 'transform 260ms cubic-bezier(.2,.8,.2,1), opacity 200ms ease-out'; ne.style.transform = ''; ne.style.opacity = '';
            setTimeout(() => { ne.style.transition = ''; }, 280);
          }));
        }, 150);
        return;
      }
      if (!el) { if (go && dx > 0) goBack(); return; }
      el.style.transition = 'transform 200ms cubic-bezier(.2,.8,.2,1)';
      if (go && dx > 0) {
        el.style.transform = 'translate3d(100%,0,0)';
        setTimeout(() => { goBack(); el.style.transform = el.style.transition = el.style.boxShadow = ''; }, 190);
      } else { el.style.transform = ''; setTimeout(() => { el.style.transition = el.style.boxShadow = ''; }, 210); }
    };
    addEventListener('touchend', end); addEventListener('touchcancel', end);
  }

  /* ---------- шторки: «ручка» сверху и закрытие взмахом вниз ---------- */
  document.querySelectorAll('.sheet-wrap > .sheet').forEach(sh => {
    if (!sh.querySelector('.grabber')) sh.insertAdjacentHTML('afterbegin', '<span class="grabber" aria-hidden="true"></span>');
    const wrap = sh.parentElement;
    let y0 = null, x0 = 0, t0 = 0, dy = 0, scroller = null, drag = false;
    sh.addEventListener('touchstart', e => {
      if ((wrap === sheet && !draft?.editing) || e.target.closest('input, textarea, .stepper, .share-row, .chips')) { y0 = null; return; }
      const t = e.touches[0]; y0 = t.clientY; x0 = t.clientX; t0 = performance.now(); dy = 0; drag = false;
      scroller = e.target.closest('.sheet-body, .post-body, .uv-scroll');
    }, { passive: true });
    sh.addEventListener('touchmove', e => {
      if (y0 == null) return; const t = e.touches[0]; const d = t.clientY - y0;
      if (!drag) {
        if (Math.abs(t.clientX - x0) > Math.abs(d)) { y0 = null; return; }        // горизонтальный жест (свайп комментария) — не наш
        if (d <= 6 || (scroller && scroller.scrollTop > 0)) { if (d < -6) y0 = null; return; }
        drag = true; sh.style.transition = 'none';
      }
      dy = Math.max(0, d); sh.style.transform = `translateY(${dy}px)`;
      const sc = wrap.querySelector('.scrim'); if (sc) sc.style.opacity = String(1 - Math.min(0.7, dy / 400));
      if (e.cancelable) e.preventDefault();
    }, { passive: false });
    sh.addEventListener('touchend', () => {
      if (y0 == null || !drag) { y0 = null; return; }
      const v = dy / Math.max(1, performance.now() - t0), sc = wrap.querySelector('.scrim');
      sh.style.transition = 'transform 220ms cubic-bezier(.2,.8,.2,1)';
      if (dy > 140 || v > 0.7) {
        sh.style.transform = 'translateY(100%)';
        setTimeout(() => { closeDialog(wrap); sh.style.transform = ''; sh.style.transition = ''; if (sc) sc.style.opacity = ''; }, 200);
      } else { sh.style.transform = ''; if (sc) sc.style.opacity = ''; setTimeout(() => { sh.style.transition = ''; }, 230); }
      y0 = null; drag = false;
    });
  });

  // Safari в браузере игнорирует user-scalable=no — гасим жест «щипок» сами
  for (const ev of ['gesturestart', 'gesturechange']) document.addEventListener(ev, e => e.preventDefault(), { passive: false });

  /* ---------- клавиатура на телефоне ----------
     iOS не сжимает экран под клавиатуру для закреплённых окон — поле ввода оказывается под ней.
     Берём видимую область (visualViewport) и подгоняем под неё чат и нижние панели. */
  const vv = window.visualViewport;
  function syncViewport() {
    if (!vv || vv.height < 120) return;   // защита от «нулевой» высоты при загрузке
    const root = document.documentElement, kb = Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop));
    root.style.setProperty('--vvh', `${Math.round(vv.height)}px`);
    root.style.setProperty('--vvt', `${Math.round(vv.offsetTop)}px`);
    // клавиатура бывает только при фокусе в поле: после возврата из другого приложения iOS отдаёт
    // «старые» размеры, и без этой проверки нижнее меню оставалось спрятанным
    const a0 = document.activeElement, typing = a0 && (/^(INPUT|TEXTAREA|SELECT)$/.test(a0.tagName) || a0.isContentEditable);
    const open = kb > 80 && typing; root.classList.toggle('kb-open', open);
    if (open) {
      // поле, в котором печатают, держим в поле зрения; ленту чата — у последнего сообщения
      const a = document.activeElement;
      if (a && /^(INPUT|TEXTAREA)$/.test(a.tagName)) requestAnimationFrame(() => a.scrollIntoView({ block: 'nearest' }));
      const sc = document.querySelector('#chat:not([hidden]) .chat-scroll'); if (sc && sc.scrollHeight - sc.scrollTop - sc.clientHeight < 160) sc.scrollTop = sc.scrollHeight;
    }
  }
  if (vv) { vv.addEventListener('resize', syncViewport); vv.addEventListener('scroll', syncViewport); syncViewport(); }
  // возврат в приложение: пересчитываем размеры, снимаем «залипшую» клавиатуру и прокрутку страницы
  const resume = () => {
    syncViewport(); setTimeout(syncViewport, 350);
    // WebKit иногда не перерисовывает закреплённое меню после возврата из другого приложения — перерисуем сами
    const tb = document.querySelector('.tabbar'); if (tb) { tb.style.display = 'none'; void tb.offsetHeight; tb.style.display = ''; }
  };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) resume(); });
  addEventListener('pageshow', resume); addEventListener('focus', resume);
  document.addEventListener('focusout', () => setTimeout(syncViewport, 120));
  // фокус в поле внутри окна — iOS любит прокрутить саму страницу; возвращаем её на место
  document.addEventListener('focusin', e => { if (e.target.closest?.('.chat, .sheet-wrap, .uview')) setTimeout(() => { if (scrollY && stack.length) scrollTo(0, 0); syncViewport(); }, 60); });

  window.HF = { photos, media, get hydrated() { return hydratedP; }, goBack, closeOverlays, renderStats, get draft() { return draft; }, mealTitle: () => $('#mealName').textContent, setInert, get db() { return db; }, set db(v) { db = v; }, validDb, mergeDb, save, day, mealTotals, openDialog, closeDialog, toast, render, streakInfo, keyOf, today, showTab, loadImage, paintAvatar, actKcal };

  /* ---------- day rollover ---------- */
  function rollDay() {
    const t = today();
    if (t !== lastToday) {
      if (actDay === lastToday) { actDay = t; calMonth = new Date(t.slice(0,7) + '-01T12:00'); }
      if (selected === lastToday) selected = t;
      lastToday = t; return true;
    }
    return false;
  }
  setInterval(() => { if (rollDay()) render(); }, 60000);

  render();
  window.dispatchEvent(new Event('hf-ready'));
})();
