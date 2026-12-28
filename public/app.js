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
        model: String(m.model || ''), portion: Math.max(0.1, Math.min(1, +m.portion || 1)), ...(+m.upd > 0 ? { upd: +m.upd } : {}), ...(m.grp ? { grp: String(m.grp).slice(0, 24) } : {}),
        items: m.items.map(i => ({
          name: String(i.name || 'Продукт'), role: ['food', 'drink', 'sauce'].includes(i.role) ? i.role : 'food',
          fat: ['none', 'light', 'heavy', 'included'].includes(i.fat) ? i.fat : 'none',
          grams: clamp(i.grams, 0, 5000), kcal_100: clamp(i.kcal_100, 0, 900), p_100: clamp(i.p_100, 0, 100), f_100: clamp(i.f_100, 0, 100), c_100: clamp(i.c_100, 0, 100),
          ...(+i.g0 > 0 ? { g0: +i.g0 } : {}), ...(+i.ai_g > 0 ? { ai_g: clamp(i.ai_g, 0, 5000) } : {}),
        })),
      }));
      const acts = (Array.isArray(v.acts) ? v.acts : []).filter(a => a && HFCalc.ACTIVITIES[a.type]).map(a => ({
        id: String(a.id || Math.random().toString(36).slice(2)), type: a.type, level: Math.max(0, Math.min(2, +a.level || 0)),
        min: Math.max(5, Math.min(600, +a.min || 30)) }));
      days[k] = { meals, water: clamp(v.water, 0, 20000), ...(+v.waterAt > 0 ? { waterAt: +v.waterAt } : {}), acts, steps: Math.max(0, Math.min(100000, +v.steps || 0)) };
    }
    const pr = d.profile && typeof d.profile === 'object' ? d.profile : {};
    const profile = { ...PROFILE0, ...pr, name: String(pr.name || '').slice(0, 30),
      avatar: typeof pr.avatar === 'string' && pr.avatar.startsWith('data:image/') ? pr.avatar : '' };
    delete profile.avaIdb;
    const weights = (Array.isArray(d.weights) ? d.weights : []).filter(w => w && /^\d{4}-\d{2}-\d{2}$/.test(w.date) && +w.kg > 20 && +w.kg < 400).map(w => ({ date: w.date, kg: +w.kg }));
    const health = {};
    if (d.health && typeof d.health === 'object') for (const [k, v] of Object.entries(d.health)) if (/^\d{4}-\d{2}-\d{2}$/.test(k) && v) health[k] = { steps: +v.steps || 0, active_kcal: +v.active_kcal || 0 };
    const tomb = (Array.isArray(d.tomb) ? d.tomb : []).map(String).slice(-1000);
    return { settings: { ...DEFAULTS, ...(d.settings && typeof d.settings === 'object' ? d.settings : {}) }, days, profile, weights, health, tomb, owner: d.owner || null };
  }
  /* Хранение на телефоне.
     localStorage (~5 МБ на сайт) — только цифры дневника: граммы, КБЖУ, вода, настройки. Это десятки КБ даже за годы.
     Превью блюд и аватарка — в IndexedDB (там сотни МБ): раньше они лежали в localStorage и через пару недель с фото
     память заканчивалась. В памяти приложения превью на месте (m.thumb), в localStorage вместо него отметка th: 1. */
  const media = (() => {
    let dbp = null, ok = 'indexedDB' in window;
    const open = () => dbp ||= new Promise((res, rej) => { const r = indexedDB.open('hf-media', 1); r.onupgradeneeded = () => r.result.createObjectStore('m'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    const tx = async (mode, fn) => { const d = await open(); return new Promise((res, rej) => { const t = d.transaction('m', mode), st = t.objectStore('m'), out = fn(st); t.oncomplete = () => res(out?.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); }); };
    return {
      get ok() { return ok; },
      put: (k, v) => tx('readwrite', st => st.put(v, k)).then(() => true).catch(() => { ok = false; return false; }),
      all: () => tx('readonly', st => { const out = {}; const c = st.openCursor(); c.onsuccess = () => { const cur = c.result; if (cur) { out[cur.key] = cur.value; cur.continue(); } }; return { get result() { return out; } }; }).catch(() => ({})),
      del: k => tx('readwrite', st => st.delete(k)).catch(() => {}),
      clear: () => tx('readwrite', st => st.clear()).catch(() => {}),
    };
  })();
  const inIdb = new Set();   // что уже лежит в IndexedDB — не переписываем каждый раз
  let hydrated = false;
  try { const raw = localStorage.getItem(KEY); if (raw) db = validDb(JSON.parse(raw)) || db; } catch { /* in-memory */ }
  // подгружаем превью и аватар из IndexedDB и разносим по записям; старые дневники с фото внутри — переносим туда при первом сохранении
  const hydratedP = media.all().then(all => {
    const live = new Set();
    for (const d of Object.values(db.days)) for (const m of d.meals) {
      const k = 't:' + m.id; live.add(k);
      if (all[k]) { inIdb.add(k); if (!m.thumb) m.thumb = all[k]; m.th = 1; }
    }
    if (all['avatar']) { inIdb.add('avatar'); if (!db.profile.avatar) db.profile.avatar = all['avatar']; }
    hydrated = true;
    for (const k of Object.keys(all)) if (k.startsWith('t:') && !live.has(k)) media.del(k);   // удалённые записи — убираем их фото
    render(); window.HFSocial?.onHydrated?.();
    let raw = ''; try { raw = localStorage.getItem(KEY) || ''; } catch {}
    if (raw.length > 400_000) save();   // перенос старого «толстого» дневника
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
  function save() {
    let ok = true;
    try { localStorage.setItem(KEY, JSON.stringify(packDb())); }
    catch {
      // IndexedDB недоступен и место кончилось — без старых превью в локальной копии (в облаке и в памяти они остаются)
      try { const p = packDb(), cutoff = Date.now() - 7 * 864e5; for (const d of Object.values(p.days)) d.meals = d.meals.map(m => m.time < cutoff ? { ...m, thumb: '' } : m); localStorage.setItem(KEY, JSON.stringify(p)); }
      catch { ok = false; }
    }
    window.HFMedals?.later(2600);   // новая медаль покажется сама, когда экран свободен
    window.HFAlbum?.later();     // за огонёк и дни в норме дают наборы стикеров
    window.HFSocial?.onSave();   // в облако — в любом случае, даже если телефон не смог записать у себя
    return ok;
  }
  // сюда почти не попадаем: если телефон всё же не смог записать — запись не потеряна, она в облаке и в открытом приложении
  const STORAGE_FULL = 'Память телефона заполнена, запись сохранена в облаке';

  /* ---------- helpers ---------- */
  const $ = s => document.querySelector(s);
  const pad = n => String(n).padStart(2, '0');
  const keyOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = () => keyOf(new Date());
  const day = k => { const d = (db.days[k] ||= { meals: [], water: 0 }); d.acts ||= []; d.steps ||= 0; return d; };
  const actKcal = k => { const d = day(k), h = (db.health || {})[k] || {};
    return HFCalc.dayBonus(db.profile, d.acts, d.steps || h.steps || 0, h.active_kcal || 0).kcal; };
  const r0 = n => Math.round(n);
  /* полноразмерные фото блюд (для ленты в хорошем качестве) — в IndexedDB, не в localStorage */
  const photos = (() => {
    let dbp = null;
    const open = () => dbp ||= new Promise((res, rej) => { const r = indexedDB.open('hf-photos', 1); r.onupgradeneeded = () => r.result.createObjectStore('p'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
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
    const out = validDb(JSON.parse(JSON.stringify(local))), rem = validDb(remote); if (!rem) return out;
    const tomb = new Set([...(out.tomb || []), ...(rem.tomb || [])]);
    const have = new Set(); for (const d of Object.values(out.days)) { d.meals.forEach(m => have.add(m.id)); d.acts.forEach(a => have.add(a.id)); }
    for (const [k, rd] of Object.entries(rem.days)) {
      const d = (out.days[k] ||= { meals: [], water: 0, acts: [], steps: 0 });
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
      d.steps = Math.max(d.steps || 0, rd.steps || 0);
    }
    for (const d of Object.values(out.days)) { d.meals = d.meals.filter(m => !tomb.has(m.id)); d.acts = d.acts.filter(a => !tomb.has(a.id)); }
    const wd = new Set(out.weights.map(w => w.date)); for (const w of rem.weights) if (!wd.has(w.date)) out.weights.push(w);
    out.weights.sort((a, b) => a.date.localeCompare(b.date));
    if (!out.profile.configured && rem.profile.configured) { out.profile = rem.profile; Object.assign(out.settings, rem.settings); }
    out.settings.bestStreak = Math.max(out.settings.bestStreak || 0, rem.settings?.bestStreak || 0);
    // медали с двух телефонов складываются, дата берётся самая ранняя
    const md = { ...(rem.settings?.medals || {}) }; for (const [id, k] of Object.entries(out.settings.medals || {})) md[id] = md[id] && md[id] < k ? md[id] : k; if (Object.keys(md).length) out.settings.medals = md;
    // журнал: наборы складываются, раскладка стикеров берётся та, что новее
    if (local.settings?.album || rem.settings?.album) out.settings.album = HFAlbumCore.merge(local.settings?.album, rem.settings?.album);
    out.tomb = [...tomb].slice(-1000);
    return out;
  }
  const API = (CFG.apiBase || '').replace(/\/$/, '') + '/api/analyze';
  let selected = today();
  let lastToday = selected;

  const mealType = date => { const h = date.getHours(); return h < 11 ? 'Завтрак' : h < 16 ? 'Обед' : h < 21 ? 'Ужин' : 'Перекус'; };

  /* ---------- nutrition math (totals are computed here, never by the model) ---------- */
  const FAT_SHARE = { none: 0, light: 0.03, heavy: 0.08, included: 0 };
  const FAT_CAP = { light: 10, heavy: 20 };   // граммы масла на продукт: 8% от тарелки супа — это 30+ г, нереально
  function itemTotals(it) {
    // Trust the model's kcal; use Atwater only when kcal is missing (ethanol and sweeteners break 4/4/9).
    const k = it.kcal_100 > 0 ? it.kcal_100 : 4 * it.p_100 + 4 * it.c_100 + 9 * it.f_100;
    const noAdd = it.role === 'drink' || it.role === 'sauce';   // в напиток и в соус/масло «масло сверху» не добавляем
    const g = it.grams / 100, addFat = noAdd ? 0 : Math.min(it.grams * (FAT_SHARE[it.fat] || 0), FAT_CAP[it.fat] || 0);
    return { kcal: k * g + addFat * 9, p: it.p_100 * g, f: it.f_100 * g + addFat, c: it.c_100 * g };
  }
  const sum = (list, fn) => list.reduce((a, x) => { const t = fn(x); a.kcal += t.kcal; a.p += t.p; a.f += t.f; a.c += t.c; return a; }, { kcal: 0, p: 0, f: 0, c: 0 });
  const mealTotals = items => sum(items, itemTotals);
  const dayTotals = k => sum(day(k).meals, m => mealTotals(m.items));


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

  // нажали на кольцо или на белки/жиры/углеводы: в центре круга на пару секунд их остаток вместо калорий
  let macroPick = '', macroTimer = 0;
  const MACRO_OF = { p: 'белка', f: 'жиров', c: 'углеводов' };
  function pickMacro(m) {
    clearTimeout(macroTimer); macroPick = m === macroPick ? '' : m; window.HFRings?.pick(macroPick); renderSummary();
    if (macroPick) macroTimer = setTimeout(() => { macroPick = ''; window.HFRings?.pick(''); renderSummary(); }, 3500);
  }
  document.querySelectorAll('.mc').forEach(b => { b.onclick = () => pickMacro(b.dataset.m); });
  document.querySelectorAll('.rings-lbl span').forEach(b => { b.onclick = () => pickMacro(b.dataset.m); });
  $('#calOrb').addEventListener('click', e => { const m = window.HFRings?.at(e); if (m || macroPick) pickMacro(m || macroPick); });
  function renderSummary() {
    const s = db.settings, t = dayTotals(selected), bonus = actKcal(selected), goal = s.goal + bonus, left = goal - t.kcal;
    $('#actLine').hidden = !bonus; $('#actLine').textContent = `+${bonus} ккал за активность (≈)`;
    $('#setupBanner').hidden = db.profile.configured;
    $('#calEaten').textContent = `Съедено ${r0(t.kcal)} из ${goal}`;
    const goals = { p: s.p, f: s.f, c: s.c + Math.round(bonus / 4) }, fr = {};
    for (const m in goals) {
      const b = document.querySelector(`.mc[data-m="${m}"]`), d = r0(goals[m] - t[m]);
      fr[m] = goals[m] ? t[m] / goals[m] : 0;
      b.querySelector('.mc-v').textContent = r0(t[m]); b.querySelector('small').textContent = `/ ${goals[m]} г`; b.querySelector('u').style.transform = `scaleX(${Math.min(1, fr[m])})`; b.classList.toggle('over', d < 0);
      b.setAttribute('aria-pressed', String(macroPick === m));
    }
    const v = macroPick ? r0(goals[macroPick] - t[macroPick]) : left, num = $('#calLeft');
    tween(num, Math.abs(v)); num.classList.toggle('over', v < 0);
    $('#calTitleTxt').textContent = macroPick ? `г ${MACRO_OF[macroPick]} ${v < 0 ? 'лишних' : 'осталось'}` : v < 0 ? 'ккал сверх цели' : 'ккал осталось';
    window.HFRings?.set($('#calOrb'), goal ? t.kcal / goal : 0, fr);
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
    const s = db.settings, ml = day(selected).water;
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
    const prev = day(selected).water;
    if (ml < prev) setTimeout(() => toast(`Вода: ${Math.max(0, Math.round(ml))} мл`, 'Вернуть', () => setWater(prev)), 0);
    day(selected).water = Math.max(0, Math.min(10000, Math.round(ml))); day(selected).waterAt = Date.now();
    if (!save()) toast(STORAGE_FULL, null, null, 6000);
    renderWater();
  }

  let freshMeal = null;   // только что добавленный приём — подсвечиваем в списке
  const PORTIONS = [[1, '100%'], [0.75, '75%'], [0.5, '50%'], [0.25, '25%']];   // «Сколько съели»
  // калории от камеры летят в шар: видно, куда легла еда. Только если шар на экране
  function flyFood() {
    const orb = $('#calOrb').getBoundingClientRect(), fab = $('#openCamera').getBoundingClientRect();
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || !orb.width || orb.top < 0 || orb.bottom > innerHeight - 60) return false;
    const x0 = fab.left + fab.width / 2, y0 = fab.top + fab.height / 2, x1 = orb.left + orb.width / 2, y1 = orb.top + orb.height / 2;
    for (let i = 0; i < 14; i++) {
      const p = document.createElement('i'); p.className = 'fly-bit'; p.style.left = `${x0}px`; p.style.top = `${y0}px`; document.body.appendChild(p);
      const dx = x1 - x0, dy = y1 - y0, side = (i % 2 ? 1 : -1) * (30 + (i * 37) % 90);
      p.animate([{ transform: 'translate(-50%,-50%) scale(.4)', opacity: 0 }, { transform: `translate(calc(-50% + ${dx * 0.35 + side}px), calc(-50% + ${dy * 0.45}px)) scale(1.3)`, opacity: 1, offset: 0.45 }, { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(.3)`, opacity: 0.9 }],
        { duration: 760 + (i * 53) % 260, delay: i * 28, easing: 'cubic-bezier(.45,.05,.35,1)', fill: 'both' }).finished.then(() => p.remove(), () => p.remove());
    }
    setTimeout(() => { window.HFRings?.burst(); }, 860);
    return true;
  }
  function renderMeals() {
    const list = $('#mealList'); list.innerHTML = '';
    const meals = day(selected).meals.slice().sort((a, b) => a.time - b.time);
    $('#mealsEmpty').hidden = meals.length > 0;
    const pics = [...new Set(meals.map(m => m.thumb).filter(Boolean))];
    $('#shareDay').hidden = pics.length < 2;
    $('#dsPics').innerHTML = pics.slice(0, 3).map(() => '<img alt="">').join(''); $('#dsPics').querySelectorAll('img').forEach((im, i) => { im.src = pics[i]; });
    for (const m of meals) {
      const t = mealTotals(m.items), li = document.createElement('li'), b = document.createElement('button');
      b.className = 'meal';
      const time = new Date(m.time).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
      b.innerHTML = `${m.thumb ? '<img alt="">' : `<span class="ph" aria-hidden="true"><svg><use href="#i-${MEAL_ICO[m.type] || 'dinner'}"/></svg></span>`}
        <span class="meal-main"><span class="meal-title"></span><span class="meal-time"></span></span>
        <span class="meal-kcal"><b>${r0(t.kcal)}</b><span class="sr-only"> ккал, белки ${r0(t.p)}, жиры ${r0(t.f)}, углеводы ${r0(t.c)}</span></span>`;
      if (m.thumb) b.querySelector('img').src = m.thumb;
      b.querySelector('.meal-title').textContent = m.name;
      b.querySelector('.meal-time').textContent = `${m.type}, ${time}${(m.portion || 1) < 1 ? `, съедено ${Math.round(m.portion * 100)}%` : ''}`;
      b.onclick = () => openMeal(m);
      if (m.id === freshMeal) { li.classList.add('fresh'); freshMeal = null; setTimeout(() => { const y = li.getBoundingClientRect().top - innerHeight * 0.3; if (Math.abs(y) > 40) scrollBy({ top: y, behavior: 'smooth' }); }, flyFood() ? 1300 : 350); }   // показать, куда легла запись (выше всплывающей подсказки)
      li.appendChild(b); list.appendChild(li);
    }
  }

  // рисуем только то, что сейчас на экране; остальное — при переходе на вкладку (showTab вызывает render)
  function render() { renderTop(); if (tab === 'today') { renderWeek(); renderGoal(); renderSummary(); renderWater(); renderMeals(); } if (tab === 'activity') renderActivity(); if (tab === 'profile') renderProfile(); }

  /* ---------- цель «ради чего» + кайдзен ----------
     Человек бросает, когда не видит прогресса и забывает, ради чего старается. Поэтому на главном экране:
     1) его настоящая цель («Таиланд в июне») и сколько осталось — дней и % пути по весу;
     2) один маленький шаг (кайдзен): одна привычка за раз. Сделал её 5 дней из 7 — открывается следующая.
     Ступени лёгкие в начале — первые «победы» видны уже в первую неделю. */
  // now(k) — сколько сделано сегодня [сделано, нужно]; go — что сделать прямо сейчас
  const KAIZEN = [
    { title: 'Записать хотя бы один приём пищи', done: k => statsOf(k).meals >= 1, now: k => [statsOf(k).meals, 1], go: 'food' },
    { title: 'Записать завтрак, обед и ужин', done: k => statsOf(k).meals >= 3, now: k => [statsOf(k).meals, 3], go: 'food' },
    { title: 'Выпить 6 стаканов воды', done: k => (db.days[k]?.water || 0) >= 1500, now: k => [Math.floor((db.days[k]?.water || 0) / 250), 6], go: 'water' },
    { title: 'Белок: хотя бы 80% нормы', done: k => { const s = statsOf(k); return s.meals > 0 && s.p >= db.settings.p * 0.8; }, now: k => [r0(statsOf(k).p), Math.ceil(db.settings.p * 0.8)], go: 'food' },
    { title: 'День в норме калорий (±10%)', done: k => { const s = statsOf(k); return s.meals >= 2 && Math.abs(s.kcal - s.goal) <= s.goal * 0.1; }, now: k => { const s = statsOf(k); return [r0(s.kcal), r0(s.goal * 0.9)]; }, go: 'food' },
    { title: '7 000 шагов или тренировка', done: k => (db.days[k]?.acts?.length || 0) > 0 || stepsOf(k) >= 7000, now: k => [stepsOf(k), 7000], go: 'act' },
    { title: 'Держать всё вместе: еда, вода, норма', done: k => KAIZEN[1].done(k) && KAIZEN[2].done(k) && KAIZEN[4].done(k), now: k => [[1, 2, 4].filter(i => KAIZEN[i].done(k)).length, 3], go: 'food' },
  ];
  const stepsOf = k => Math.max(db.days[k]?.steps || 0, db.health?.[k]?.steps || 0);
  const KZ_GO = { food: ['i-camera', 'Сфотографировать еду'], water: ['i-plus', 'Добавить стакан воды'], act: ['i-plus', 'Отметить тренировку или шаги'] };
  $('#kzGo').onclick = () => { const g = $('#kzGo').dataset.go; if (g === 'water') { selected = today(); setWater(day(selected).water + db.settings.glass); } else if (g === 'act') showTab('activity'); else { selected = today(); openCamera(); } };
  // без побочных эффектов: day(k) создал бы пустые дни в дневнике
  function statsOf(k) { if (!db.days[k]) return { kcal: 0, p: 0, f: 0, c: 0, meals: 0, goal: db.settings.goal }; const t = dayTotals(k); return { ...t, meals: new Set(db.days[k].meals.map(m => m.grp || m.id)).size, goal: db.settings.goal + actKcal(k) }; }
  const lastDays = n => { const now = new Date(); return Array.from({ length: n }, (_, i) => keyOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() - (n - 1 - i)))); };
  function kaizen() {
    const z = db.settings.kaizen ||= { level: 0, since: '' };   // первая ступень засчитывает и прошлые дни — первые «победы» видны сразу
    const week = lastDays(7), step = KAIZEN[Math.min(z.level, KAIZEN.length - 1)];
    const marks = week.map(k => k >= z.since && step.done(k));
    // ступень пройдена: 5 из 7 дней с момента, как её открыли (не раньше чем через 5 дней)
    if (z.level < KAIZEN.length - 1 && marks.filter(Boolean).length >= 5) {
      z.level++; z.since = today(); save();
      setTimeout(() => { toast(`Новый уровень! Шаг ${z.level + 1}: ${KAIZEN[z.level].title.toLowerCase()}`, null, null, 5000); $('#goalBox').classList.add('level-up'); setTimeout(() => $('#goalBox').classList.remove('level-up'), 700); }, 400);
      return kaizen();
    }
    return { z, step, marks, week };
  }
  function goalInfo() {
    const p = db.profile; let when = '';
    if (p.goalDate) { const d = Math.ceil((Date.parse(p.goalDate + 'T00:00') - Date.parse(today() + 'T00:00')) / 864e5); if (d >= 0) when = d === 0 ? 'сегодня!' : `через ${d} ${pluralRu(d, 'день', 'дня', 'дней')}`; }
    // % пути по весу: от первого взвешивания к последнему (сглаженный тренд отстаёт на недели и прячет прогресс)
    const tgt = +p.target, ws = db.weights, start = ws[0]?.kg, kg = ws.length >= 2 ? ws.at(-1).kg : null; let pct = null, left = '';
    if (tgt && start && kg && Math.abs(start - tgt) >= 0.5) { pct = Math.max(0, Math.min(100, Math.round((start - kg) / (start - tgt) * 100))); if (pct < 100) left = String(Math.round(Math.abs(kg - tgt) * 10) / 10).replace('.', ','); }
    // взвешивание раз в неделю: чаще вес скачет из-за воды, реже человек теряет связь с целью
    const n = ws.length ? Math.round((Date.parse(today() + 'T12:00Z') - Date.parse(ws.at(-1).date + 'T12:00Z')) / 864e5) : -1;
    const weigh = n >= 7 ? `Взвеситься: прошло ${n} ${pluralRu(n, 'день', 'дня', 'дней')}` : n < 0 && tgt ? 'Записать первый вес' : '';
    return { purpose: (p.purpose || '').trim(), when, pct, left, weigh, weighDays: n };
  }
  function renderGoal() {
    const p = db.profile, { z, step, marks } = kaizen(), { purpose, when, pct, left, weigh, weighDays } = goalInfo(), box = $('#goalBox'), k = today();
    box.classList.toggle('empty-goal', !purpose);
    $('#gcLbl').textContent = purpose ? 'Ради чего' : 'Ваша цель'; $('#gcWhen').hidden = !when; $('#gcWhen').textContent = when;
    $('#gcTitle').textContent = purpose || 'Ради чего вы стараетесь?';
    const tgt = +p.target;
    $('#gcSub').textContent = pct !== null ? left ? `Пройдено ${pct}%, до цели ${left}\u00a0кг` : 'Цель достигнута!'
      : !purpose ? 'Напишите её, и будете видеть каждый раз, как откроете приложение' : !tgt ? 'Укажите вес-цель, и покажем, сколько пройдено' : 'Запишите вес 2 раза, и покажем, сколько пройдено';
    const fc = forecast(); $('#gcFc').hidden = fc.state !== 'ok' || fc.source !== 'weights'; if (!$('#gcFc').hidden) $('#gcFc').firstElementChild.textContent = `С вашим темпом: к ${dayLong(fc.date)}`;
    $('#gcBar').hidden = !purpose; box.style.setProperty('--go', `${Math.max(3, Math.min(95, pct ?? 0))}%`);
    // к цели идёт ваш огонёк
    const fire = streakInfo(), mk = $('#gcMark'), fk = `${HFFlame.level(fire.count)}`; if (mk.dataset.fk !== fk) { mk.dataset.fk = fk; mk.innerHTML = HFFlame.flame(fire.count); }
    let skip = ''; try { skip = localStorage.getItem('hf.weighSkip') || ''; } catch {}
    $('#weighDue').hidden = !weigh || skip > k; $('#wdTitle').textContent = weighDays >= 7 ? 'Пора взвеситься' : 'Запишите первый вес'; $('#wdSub').textContent = weighDays >= 7 ? `Прошло ${weighDays} ${pluralRu(weighDays, 'день', 'дня', 'дней')}. Лучше утром натощак` : 'От него посчитаем путь к цели';
    // шаг на сегодня
    const done = step.done(k), [have, need] = step.now(k), on = marks.filter(Boolean).length, fr = done ? 1 : Math.min(0.96, need ? have / need : 0);
    const wasDone = box.dataset.kz === `${k}:${z.level}:0` && done; box.dataset.kz = `${k}:${z.level}:${+done}`;
    $('#gcLevel').textContent = done ? (purpose ? 'Сделано. Вы на шаг ближе' : 'Сделано на сегодня') : `Шаг ${z.level + 1} из ${KAIZEN.length} на сегодня`;
    $('#gcStep').textContent = step.title;
    $('#kzNum').innerHTML = done ? '<svg aria-hidden="true"><use href="#i-check"/></svg>' : need >= 1000 ? `${Math.floor(fr * 100)}%` : `${Math.min(have, need)}/${need}`;
    const c = 2 * Math.PI * 19; $('#kzRing').style.strokeDasharray = c; $('#kzRing').style.strokeDashoffset = c * (1 - fr);
    $('#kz').classList.toggle('done', done); if (wasDone) { $('#kz').classList.remove('just'); void $('#kz').offsetWidth; $('#kz').classList.add('just'); }
    const [ic, lbl] = KZ_GO[step.go]; $('#kzGo').hidden = done; $('#kzGo').dataset.go = step.go; $('#kzGo').innerHTML = `<svg aria-hidden="true"><use href="#${ic}"/></svg>`; $('#kzGo').setAttribute('aria-label', lbl);
    $('#gcDots').innerHTML = marks.map((on, i) => `<i class="${on ? 'on' : ''}${i === 6 ? ' today' : ''}"></i>`).join('') + `<em>${on} из 5 дней</em>`;
  }
  const pluralRu = (n, a, b, c) => { const m = n % 10, h = n % 100; return m === 1 && h !== 11 ? a : m >= 2 && m <= 4 && (h < 10 || h >= 20) ? b : c; };
  $('#goalCard').onclick = () => {
    $('#gsPurpose').value = db.profile.purpose || ''; $('#gsDate').value = db.profile.goalDate || ''; $('#gsTarget').value = db.profile.target || '';
    const { z, marks } = kaizen();
    $('#kzList').innerHTML = KAIZEN.map((x, i) => `<li class="${i < z.level ? 'done' : i === z.level ? 'now' : ''}"><i>${i < z.level ? '<svg aria-hidden="true"><use href="#i-check"/></svg>' : i + 1}</i><span>${x.title}</span>${i === z.level ? `<em>${marks.filter(Boolean).length} из 5</em>` : ''}</li>`).join('');
    $('#gsDate').min = today(); openDialog($('#goalSheet'), '#gsPurpose');
  };
  $('#gsIdeas').querySelectorAll('.chip').forEach(c => c.onclick = () => { $('#gsPurpose').value = c.textContent.replace(/^\S+\s/, ''); $('#gsPurpose').focus(); });
  $('#gsSave').onclick = () => {
    const t = +String($('#gsTarget').value).replace(',', '.');
    if ($('#gsTarget').value && !(t >= 30 && t <= 300)) { toast('Вес-цель: от 30 до 300 кг'); return; }
    db.profile.purpose = $('#gsPurpose').value.trim().slice(0, 60);
    db.profile.goalDate = /^\d{4}-\d{2}-\d{2}$/.test($('#gsDate').value) ? $('#gsDate').value : '';
    if ($('#gsTarget').value) db.profile.target = Math.round(t * 10) / 10;
    save(); closeDialog($('#goalSheet')); render(); toast(db.profile.purpose ? 'Цель теперь на самом верху, увидите её сразу' : 'Сохранено');
  };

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
    // закрытие тоже плавное: окно уезжает вниз и гаснет — копия без id, оригинал скрыт сразу (логика окон не ждёт анимацию)
    const sh = el.classList.contains('sheet-wrap') && el.querySelector('.sheet');
    if (sh && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const r = sh.getBoundingClientRect();
      if (r.height) {
        const g = sh.cloneNode(true); g.querySelectorAll('[id]').forEach(n => n.removeAttribute('id')); g.removeAttribute('id');
        Object.assign(g.style, { position: 'fixed', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', margin: 0, zIndex: 150, pointerEvents: 'none', animation: 'none' });
        const sc = document.createElement('div'); sc.className = 'scrim'; Object.assign(sc.style, { position: 'fixed', inset: 0, zIndex: 149, pointerEvents: 'none', animation: 'none' });
        document.body.append(sc, g);
        const o = { duration: 200, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' };
        g.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateY(48px)', opacity: 0 }], o).finished.then(() => g.remove(), () => g.remove());
        sc.animate([{ opacity: 1 }, { opacity: 0 }], o).finished.then(() => sc.remove(), () => sc.remove());
      }
    }
    el.hidden = true; el.style.zIndex = ''; if (!stack.length) document.body.style.overflow = ''; setInert();
    if (el === sheet) { abortAnalysis(); clearTimeout(rerunT); offerRestore(); }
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
  // Уменьшение в несколько шагов по ~½: одно резкое сжатие 4032 → 1280 px даёт «мыло» и ступеньки на краях
  function toJpeg(src, w, h, max, q) {
    const s = Math.min(1, max / Math.max(w, h)), tw = Math.round(w * s), th = Math.round(h * s);
    let cur = src, cw = w, ch = h;
    while (cw / 2 >= tw * 1.05) {
      const c = document.createElement('canvas'); c.width = Math.round(cw / 2); c.height = Math.round(ch / 2);
      const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(cur, 0, 0, c.width, c.height);
      cur = c; cw = c.width; ch = c.height;
    }
    const c = document.createElement('canvas'); c.width = tw; c.height = th;
    const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(cur, 0, 0, tw, th);
    return c.toDataURL('image/jpeg', q);
  }
  // Фото для нейросети: 1024 px, качество 0,85 — резко и быстро грузится (~150–250 КБ)
  const PHOTO_PX = 1024, PHOTO_Q = 0.85;
  const photoPair = (src, w, h) => [toJpeg(src, w, h, PHOTO_PX, PHOTO_Q), toJpeg(src, w, h, 320, 0.7)];
  // Резкость кадра: дисперсия лапласиана по уменьшенной серой копии — чем больше, тем чётче края
  function sharpness(src, w, h) {
    const W = 160, H = Math.max(1, Math.round(h * W / w)), c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(src, 0, 0, W, H);
    const d = x.getImageData(0, 0, W, H).data, g = new Float32Array(W * H);
    for (let i = 0; i < W * H; i++) g[i] = d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11;
    let sum = 0, sq = 0, n = 0;
    for (let y = 1; y < H - 1; y++) for (let x0 = 1; x0 < W - 1; x0++) {
      const i = y * W + x0, l = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - W] - g[i + W];
      sum += l; sq += l * l; n++;
    }
    return n ? sq / n - (sum / n) ** 2 : 0;
  }

  /* ---------- camera ---------- */
  const camEl = $('#cam'), video = $('#camVideo');
  const cam = { stream: null, torch: false, starting: false };

  async function startStream() {
    if (cam.stream && cam.stream.getVideoTracks().some(t => t.readyState === 'live')) return;
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error(), { name: 'Unsupported' });
    cam.stream = await navigator.mediaDevices.getUserMedia({
      audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 2560 }, height: { ideal: 1920 } },
    });
    video.srcObject = cam.stream;
    await video.play().catch(() => {});
    const track = cam.stream.getVideoTracks()[0];
    track.addEventListener('ended', () => { if (!camEl.hidden && !camEl.classList.contains('shot')) { cam.stream = null; showResume(); } });
    $('#camResume').hidden = true; $('#camShutter').disabled = false;
    const caps = track.getCapabilities ? track.getCapabilities() : {};
    // постоянный автофокус, если камера умеет (Android); иначе кадр может застыть с фокусом «на бесконечность»
    if (caps.focusMode?.includes('continuous')) track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
    $('#camTorch').hidden = !caps.torch; cam.torch = false; $('#camTorch').setAttribute('aria-pressed', 'false');
  }
  function stopStream() {
    cam.stream?.getTracks().forEach(t => t.stop());
    cam.stream = null; video.srcObject = null;
  }
  // iPhone: камера браузера (getUserMedia) берёт только широкий объектив без макро и плохо фокусируется вблизи —
  // тарелка выходит мыльной. Системная камера iOS сама переключает объективы и фокус, фото полного разрешения.
  // Открываем её напрямую; вызов обязан быть синхронным в обработчике касания, иначе iOS его заблокирует.
  const iOSDevice = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  async function openCamera() {
    // iPhone: поле без capture — iOS сам показывает меню «Снять фото / Медиатека / Выбрать файл» (системная камера + галерея)
    if (iOSDevice) { $('#photoInput').value = ''; $('#photoInput').click(); return; }
    camEl.classList.remove('shot'); $('#camFrozen').hidden = true; $('#camFallback').hidden = true; $('#camResume').hidden = true;
    $('#camShutter').disabled = false; video.hidden = false; $('.cam-frame').hidden = false;
    $('#camHint').textContent = 'Вся тарелка в кадре, снимайте сверху';
    openDialog(camEl, '#camShutter');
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
  $('#camNative').onclick = () => $('#cameraInput').click();
  $('#camTorch').onclick = async () => {
    const track = cam.stream?.getVideoTracks()[0]; if (!track) return;
    try { cam.torch = !cam.torch; await track.applyConstraints({ advanced: [{ torch: cam.torch }] }); }
    catch { cam.torch = false; }
    $('#camTorch').setAttribute('aria-pressed', String(cam.torch));
  };
  // Снимок: где можно — настоящее фото с сенсора (ImageCapture, Android Chrome: полное разрешение и автофокус).
  // Иначе — серия из 4 кадров за ~0,3 с и самый резкий из них: дрожание руки в момент нажатия больше не смазывает фото.
  async function grabPhoto() {
    const track = cam.stream?.getVideoTracks()[0];
    if (track && 'ImageCapture' in window) {
      try {
        const blob = await Promise.race([new ImageCapture(track).takePhoto(), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 2500))]);
        const img = await loadImage(blob);
        return photoPair(img, img.naturalWidth, img.naturalHeight);
      } catch { /* не вышло — берём лучший кадр из видео */ }
    }
    const w = video.videoWidth, h = video.videoHeight;
    let best = null, bestScore = -1;
    for (let i = 0; i < 4; i++) {
      if (i) await new Promise(r => setTimeout(r, 90));
      const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(video, 0, 0, w, h);
      const score = sharpness(c, w, h); if (score > bestScore) { bestScore = score; best = c; }
    }
    return photoPair(best, w, h);
  }
  $('#camShutter').onclick = async () => {
    const w = video.videoWidth, h = video.videoHeight;
    if (!w || !h) { toast('Камера ещё запускается'); return; }
    if ($('#camShutter').disabled) return;
    $('#camShutter').disabled = true;
    const fl = document.createElement('div'); fl.className = 'flash'; camEl.appendChild(fl); setTimeout(() => fl.remove(), 300);
    let image, thumb;
    try { [image, thumb] = await grabPhoto(); }
    catch { $('#camShutter').disabled = false; toast('Не удалось снять. Попробуйте ещё раз.'); return; }
    if (camEl.hidden) return;   // окно камеры закрыли, пока снимали
    $('#camFrozen').src = thumb; $('#camFrozen').hidden = false; camEl.classList.add('shot');
    stopStream();
    setTimeout(() => { closeDialog(camEl); startAnalysis(image, thumb); }, 180);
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
    startAnalysis(...photoPair(img, img.naturalWidth, img.naturalHeight));
  }
  $('#photoInput').addEventListener('change', onFile);
  $('#cameraInput').addEventListener('change', onFile);

  /* ---------- analysis ---------- */
  const sheet = $('#mealSheet');
  let draft = null, inflight = null, reqSeq = 0, rerunT = 0;
  /* Несколько блюд за один приём пищи. Каждое блюдо — свой draft (фото, продукты, «съели», уточнения),
     table — все блюда этого приёма, draft — то, что открыто сейчас. В дневник они ложатся отдельными записями
     с общим grp: калории, доля съеденного и удаление у каждого свои, а приём пищи — один. */
  let table = [];
  const ready = () => table.filter(d => d.items.length);
  function showDish(d) {
    draft = d; clearTimeout(rerunT); $('#mealResult').classList.remove('busy'); $('#refineChips').classList.remove('soon');
    if (d.dirty) queueRerun();   // уточнение нажали, но посчитать не успели
    if (d.thumb) $('#mealPhoto').src = d.thumb; else $('#mealPhoto').removeAttribute('src');
    $('#photoSrc').querySelector('span').textContent = d.source === 'voice' ? 'Записано голосом' : 'Записано текстом';
    $('#photoSrc').querySelector('use').setAttribute('href', d.source === 'voice' ? '#i-mic' : '#i-pen');
    $('#retakeBtn').lastChild.textContent = d.image ? 'Переснять' : 'Изменить описание';
    $('#caption').value = d.words || '';
  }
  // выбросить открытое блюдо (отменили, не распозналось, удалили); true — есть другие, показали соседнее
  function leaveDish() {
    abortAnalysis();
    const i = table.indexOf(draft); if (i >= 0) table.splice(i, 1);
    const next = table[Math.min(Math.max(i, 0), table.length - 1)]; if (!next) return false;
    showDish(next); sheetMode(false); renderDraft(); showState('result'); return true;
  }
  // окно закрыли, не сохранив, — посчитанное не теряется
  function offerRestore() {
    if (!draft || draft.editing || !ready().length) return;
    const d = draft, t = table;
    toast('Блюдо не сохранено', 'Вернуть', () => {
      if (!sheet.hidden && draft && !draft.editing && table !== t) {   // уже снимают новое — прежние блюда встают рядом
        const back = t.filter(x => x.items.length && !table.includes(x)); table.unshift(...back);
        if (draft.items.length) { sheetMode(false); renderDraft(); } return;
      }
      table = t; const x = d.items.length ? d : ready()[0]; table = ready(); showDish(x); sheetMode(false); renderDraft(); showState('result'); $('#mealResult').classList.remove('busy'); openDialog(sheet, '#saveMeal'); }, 6000);
  }
  function renderDishBar() {
    const bar = $('#dishBar'); bar.hidden = table.length < 2 || draft.editing;
    if (bar.hidden) { bar.innerHTML = ''; return; }
    bar.innerHTML = table.map((d, i) => `<button type="button" class="dish-chip" data-i="${i}" aria-pressed="${d === draft}"><span>${esc(dishName(d))}</span><b>${r0(mealTotals(d.items).kcal)}</b></button>`).join('');
    bar.querySelectorAll('[data-i]').forEach(b => b.onclick = () => {
      if (table[+b.dataset.i] === draft || waitRerun()) return;
      showDish(table[+b.dataset.i]); sheetMode(false); renderDraft();
    });
    const on = bar.querySelector('[aria-pressed="true"]');   // двигаем только саму полоску, а не всё окно
    if (on) bar.scrollLeft = on.offsetLeft - (bar.clientWidth - on.offsetWidth) / 2;
  }
  const dishName = d => d.dish || titleOf(d.items);

  const dishBtns = hide => { $('#addDishBtn').hidden = $('#addDishWords').hidden = hide; };
  function sheetMode(editing) {
    $('#refineBox').hidden = editing; dishBtns(editing); $('#deleteMeal').hidden = !editing && table.length < 2;
    $('#deleteMeal').setAttribute('aria-label', editing ? 'Удалить приём пищи' : 'Убрать это блюдо');
    $('#saveLbl').textContent = editing ? 'Сохранить' : 'Добавить';
    $('#whenPick').hidden = true; $('#mealWhen').setAttribute('aria-expanded', 'false');
    $('#addItemForm').hidden = true; $('#addItemBtn').hidden = false;
  }
  function showState(state) {
    $('#mealLoading').hidden = state !== 'loading';
    $('#mealError').hidden = state !== 'error';
    $('#mealResult').hidden = state !== 'result';
    $('#mealFoot').hidden = state !== 'result';
  }
  function abortAnalysis() { inflight?.abort(); inflight = null; reqSeq++; }

  // фото, текст или голос: без фото нейросеть считает по описанию
  function startAnalysis(image, thumb, text = '', source = 'photo') {
    // окно с уже посчитанным блюдом открыто под камерой — значит, это ещё одно блюдо того же приёма
    const more = !sheet.hidden && draft && !draft.editing && ready().length > 0, first = more ? table[0] : null;
    table = more ? ready() : [];
    const d = { image, thumb, items: [], question: '', options: [], caption: text, editing: false, day: first?.day || selected, time: first?.time, type: first?.type, source };
    table.push(d); showDish(d); sheetMode(false);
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

  /* Память порций: сколько человек на самом деле ест того или иного блюда.
     Берём только продукты, где он заметно поправил граммы ИИ, — это его подтверждённый вес полной порции.
     Самое свежее значение по каждому названию, до 20 названий: модель использует их как подсказку. */
  function portionHistory() {
    const cut = Date.now() - 120 * 864e5, seen = new Map();
    const meals = Object.values(db.days).flatMap(d => d.meals).filter(m => m.time >= cut).sort((a, b) => b.time - a.time);
    for (const m of meals) for (const it of m.items) {
      if (seen.size >= 20) break;
      const key = it.name.trim().toLowerCase(); if (!it.ai_g || seen.has(key)) continue;
      const full = it.g0 || it.grams / (m.portion || 1);
      if (Math.abs(full - it.ai_g) < Math.max(10, it.ai_g * 0.15)) continue;
      seen.set(key, { name: it.name, g: Math.round(full) });
    }
    return [...seen.values()];
  }

  async function analyze() {
    abortAnalysis();
    const my = ++reqSeq, ctrl = new AbortController(), d = draft, t0 = performance.now();
    inflight = ctrl;
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; ctrl.abort(); }, 52000);   // сервер сам ждёт до 42 с (с запасной моделью) + загрузка фото
    // этапы ожидания: человек видит, что работа идёт, а не «зависло»
    const steps = !d.image ? [[0, 'Читаю описание…'], [1500, 'Подбираю продукты и порции…'], [5000, 'Считаю КБЖУ…'], [12000, 'Почти готово…'], [16000, 'Долго думает, подключаю запасную нейросеть…'], [26000, 'Ещё немного…']] : [[0, 'Отправляю фото…'], [1200, 'Смотрю на тарелку…'], [3500, 'Определяю продукты…'], [7000, 'Оцениваю граммы и жирность…'], [12000, 'Почти готово…'], [16000, 'Долго думает, подключаю запасную нейросеть…'], [26000, 'Ещё немного…']];
    const stepTimers = steps.map(([ms, text]) => setTimeout(() => { if (my === reqSeq) $('#loadingHint').textContent = text; }, ms));
    const slow = { clear: () => stepTimers.forEach(clearTimeout) };
    // без фото: вместо крутилки показываем, что именно сказал человек — видно, что считаем его слова
    $('#think').hidden = !!d.image; $('.scan').hidden = !d.image;
    if (!d.image) $('#thinkQuote').textContent = `«${(d.caption || '').slice(0, 160)}${(d.caption || '').length > 160 ? '…' : ''}»`;
    // пересчёт с уточнениями: результат остаётся на экране, поверх — мягкое «пересчитываю», без прыжка на экран загрузки
    const rerun = d.items.length > 0 && !$('#mealResult').hidden;
    // при пересчёте граммы, которые человек поправил сам, и добавленное вручную не теряются
    const full = i => Math.round(i.g0 || i.grams / (d.portion || 1)), fixed = rerun ? d.items.filter(i => i.own && !i.add) : [];
    const weights = [fixed.length && `Вес точно: ${fixed.map(i => `${i.name} ${full(i)} г`).join(', ')}`,
      rerun && d.items.some(i => i.fatOwn && !i.add) && `Масло точно: ${d.items.filter(i => i.fatOwn && !i.add).map(i => `${i.name}: ${FAT_LABEL[i.fat]}`).join(', ')}`,
      rerun && d.gone?.length && `Этого нет: ${d.gone.map(i => i.name).join(', ')}`].filter(Boolean).join('. ').slice(0, 260);
    if (rerun) { $('#mealResult').classList.add('busy'); $('#saveMeal').disabled = true; }
    else {
      showState('loading');
      // полоса ожидания: быстро до ~60% за 8 с, дальше медленно — честно показывает, что работа идёт
      const f = $('#loadFill'); f.style.transition = 'none'; f.style.width = '0%'; void f.offsetWidth;
      f.style.transition = 'width 8s cubic-bezier(.2,.7,.3,1)'; f.style.width = '62%';
      setTimeout(() => { if (my === reqSeq) { f.style.transition = 'width 30s linear'; f.style.width = '94%'; } }, 8000);
    }
    try {
      let data;
      if (CFG.demo) {
        await new Promise((res, rej) => { const t = setTimeout(res, 1400); ctrl.signal.addEventListener('abort', () => { clearTimeout(t); rej(Object.assign(new Error(), { name: 'AbortError' })); }); });
        data = JSON.parse(JSON.stringify(DEMO));
      } else {
        const body = JSON.stringify({ image: d.image, caption: [d.caption, weights].filter(Boolean).join('. '), model: db.settings.model, history: portionHistory(), plate: +db.settings.plate || 0, only: d.only || '' });
        // Мобильный интернет рвёт отправку фото («Load failed» в Safari, «Failed to fetch» в Chrome) — это не ответ сервера.
        // Повторяем сами до 2 раз с паузой, пока не вышло время: человек не должен нажимать «Повторить».
        let r;
        for (let attempt = 0; ; attempt++) {
          try { r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctrl.signal, body }); break; }
          catch (e) {
            if (e.name === 'AbortError' || attempt >= 2 || performance.now() - t0 > 30000) { e.net = true; throw e; }
            if (my === reqSeq) $('#loadingHint').textContent = 'Связь прервалась, отправляю ещё раз…';
            await new Promise(res => setTimeout(res, 1200 * (attempt + 1)));
            if (ctrl.signal.aborted) throw Object.assign(new Error(), { name: 'AbortError' });
          }
        }
        data = await r.json().catch(() => ({}));
        if (!r.ok) throw Object.assign(new Error(data.error || 'Сервер не ответил. Попробуйте ещё раз.'), { status: r.status });
      }
      if (my !== reqSeq || d !== draft) return; // stale response
      if (!data.items || !data.items.length) throw new Error(d.image ? 'Не вижу еды на фото. Сфотографируйте тарелку сверху, целиком.' : 'Не нашёл еды в описании. Напишите блюда и примерное количество.');
      for (const it of data.items) it.ai_g = it.grams;   // исходная оценка ИИ: по ней видно, насколько человек её поправил
      $('#mealResult').classList.remove('busy');
      const got = { ai: JSON.parse(JSON.stringify(data.items)), model: data.model, confidence: data.confidence };
      if (rerun) {
        const p = d.portion || 1;
        // нейросеть могла вернуть и соседние блюда с того же фото — они уже посчитаны отдельно
        const only = String(d.only || '').toLowerCase(), hit = only ? data.items.filter(i => String(i.dish || '').toLowerCase() === only) : [];
        if (hit.length) data.items = hit;
        for (const it of data.items) delete it.dish;
        // «Курица» после «жареное» приходит как «Курица жареная»: сначала точное имя, потом первое слово
        const name = i => i.name.trim().toLowerCase().replace(/ё/g, 'е'), word = i => name(i).split(/[\s,]+/)[0].slice(0, 5);
        // убранное человеком не возвращаем: по точному имени, а по первому слову — только если такого слова нет среди оставшихся
        for (const g of d.gone || []) {
          const t = data.items.find(i => name(i) === name(g)) || (d.items.some(i => word(i) === word(g)) ? null : data.items.find(i => word(i) === word(g)));
          if (t && data.items.length > 1) data.items.splice(data.items.indexOf(t), 1);
        }
        for (const m of d.items.filter(i => i.fatOwn)) {
          const t = data.items.find(i => name(i) === name(m)) || data.items.find(i => word(i) === word(m));
          if (t && t.fat !== 'included') Object.assign(t, { fat: m.fat, fatOwn: true });
        }
        const free = new Set(data.items), mine = d.items.filter(i => i.own), left = [];
        const keep = (t, m) => { free.delete(t); Object.assign(t, { grams: full(m), ai_g: m.ai_g, own: true, ...(m.add ? { add: true } : {}) }); };
        for (const m of mine) { const t = [...free].find(i => name(i) === name(m)); if (t) keep(t, m); else left.push(m); }
        for (const m of left) { const t = [...free].find(i => word(i) === word(m)); if (t) keep(t, m); else if (m.add) data.items.push({ ...m, grams: full(m) }); }
        if ([...free].some(i => i.role !== 'drink')) d.scale = 1;   // часть продуктов нейросеть взвесила заново — «больше» к ним уже не относится
        for (const it of data.items) { it.g0 = it.grams; it.grams = Math.round(it.grams * p); }
        Object.assign(d, got, { items: data.items, question: d.asked ? '' : data.question || '', options: data.options || [], dirty: false, done: { hints: { ...d.hints }, asked: d.asked } });
      } else {
        // на фото или в рассказе несколько блюд — раскладываем каждое отдельно
        const groups = new Map();
        for (const it of data.items) { const k = String(it.dish || '').trim() || 'Блюдо', id = k.toLowerCase(); if (!groups.has(id)) groups.set(id, { dish: k, items: [] }); groups.get(id).items.push(it); }
        const list = [...groups.values()], about = String(data.about || '').trim().toLowerCase();
        const q = groups.get(about) || list.slice().sort((a, b) => mealTotals(b.items).kcal - mealTotals(a.items).kcal)[0];
        const made = list.map((g, i) => Object.assign(i ? { ...d } : d, got, { items: g.items, dish: g.dish === 'Блюдо' ? '' : g.dish, portion: 1, scale: 1, hints: {}, ai: got.ai.filter(x => (String(x.dish || '').trim() || 'Блюдо').toLowerCase() === g.dish.toLowerCase()),
          only: list.length > 1 ? g.dish : '', question: g === q ? data.question || '' : '', options: g === q ? data.options || [] : [] }));
        for (const it of data.items) delete it.dish;
        table.splice(table.indexOf(d) + 1, 0, ...made.slice(1));
        if (list.length > 1) toast(`Нашёл ${list.length} ${list.length < 5 ? 'блюда' : 'блюд'}, посчитал каждое отдельно`, null, null, 3500);
        sheetMode(false);
      }
      renderDraft(); showState('result'); if (rerun && d.saveAfter) { d.saveAfter = false; commitDraft(false); } else if (rerun) toast('Пересчитано с уточнениями'); else $('#saveMeal').focus({ preventScroll: true });
    } catch (err) {
      if (my !== reqSeq || d !== draft) return;
      if (err.name === 'AbortError' && !timedOut) return;
      // сбой, который сервер мог не увидеть (обрыв связи, таймаут на телефоне), — в журнал сервера, чтобы знать настоящую долю ошибок
      try {
        fetch('/api/clientlog', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', keepalive: true,
          body: JSON.stringify({ where: 'analyze', msg: `${timedOut ? 'timeout' : err.net ? 'network' : 'http ' + (err.status || '?')} ${Math.round(performance.now() - t0)}ms ${d.image ? Math.round(d.image.length * 0.75 / 1024) + 'KB' : 'text'} online=${navigator.onLine} ${String(err.message || '').slice(0, 120)}` }) });
      } catch {}
      if (rerun) { $('#mealResult').classList.remove('busy'); Object.assign(d, { dirty: false, saveAfter: false, hints: { ...d.done?.hints }, asked: d.done?.asked }); renderDraft(); toast(timedOut ? 'Нейросеть не успела, оставили прежний расчёт' : err.message || 'Не получилось пересчитать'); return; }
      $('#mealErrorText').textContent = timedOut ? 'Нейросеть отвечает слишком долго. Попробуйте ещё раз или переснимите.'
        : navigator.onLine === false ? 'Нет интернета. Проверьте подключение.'
        : err.net ? 'Связь со смартфона обрывается. Попробуйте ещё раз: фото уже готово.' : err.message;
      showState('error'); $('#retryBtn').focus();
    } finally { clearTimeout(timer); slow.clear(); if (inflight === ctrl) inflight = null; }
  }
  $('#cancelAnalyze').onclick = () => { if (!leaveDish()) closeDialog(sheet); };
  $('#manualBtn').onclick = () => { const d = draft; if (!leaveDish()) closeDialog(sheet); openTextEntry('text', d?.image ? '' : d?.caption || ''); };
  $('#retryBtn').onclick = analyze;
  $('#retakeBtn').onclick = () => { const d = draft; if (!leaveDish()) closeDialog(sheet); if (d.image) openCamera(); else openTextEntry(d.source, d.caption); };
  $('#reanalyze').onclick = () => {
    const v = $('#caption').value.trim();
    if (!draft.image && !v) { $('#caption').focus(); return; }
    draft.dirty = true; runRerun();
  };
  $('#addDishBtn').onclick = () => { if (!waitRerun()) openCamera(); };
  $('#addDishWords').onclick = () => { if (!waitRerun()) openVoice(); };   // на iPhone камера системная, кнопки «Словами» в ней нет
  $('#camWords').onclick = () => { closeCamera(); openVoice(); };
  // всё, что человек уточнил: исходное описание, ответ на вопрос, подсказки кнопками и свои слова
  const noteOf = d => [d.image ? '' : d.base ??= d.caption, d.asked, Object.values(d.hints || {}).filter(Boolean).join(', '), d.words].filter(Boolean).join('. ').slice(0, 420);
  // нажали подсказку — пересчёт начнётся сам; пауза собирает несколько нажатий подряд в один запрос
  function queueRerun() {
    clearTimeout(rerunT); const d = draft; d.dirty = true;
    $('#refineChips').classList.add('soon');
    rerunT = setTimeout(() => { if (d === draft && !sheet.hidden) runRerun(); }, 1100);
  }
  function runRerun() {
    clearTimeout(rerunT); $('#refineChips').classList.remove('soon');
    draft.words = $('#caption').value.trim(); draft.caption = noteOf(draft); analyze();
  }
  // уточнение ещё не посчитано: начинаем сразу и просим подождать, иначе оно молча потерялось бы
  function waitRerun(text = 'Секунду, досчитываю уточнение') {
    const busy = $('#mealResult').classList.contains('busy');
    if (!busy && draft?.dirty) runRerun(); else if (!busy) return false;
    toast(text); return true;
  }
  /* ---------- умные уточнения под блюдо ----------
     Раньше: 6 одинаковых подсказок для любого блюда в прокрутке, и каждая требовала пересчёта нейросетью.
     Теперь группы под то, что на тарелке, выбор — одним тапом, внутри группы — один вариант:
     • сразу, без нейросети: порция (×0,75 / ×1,3 / ×1,6), масло, без хлеба/соуса, объём напитка;
     • подсказкой для пересчёта: на воде/молоке, как приготовлено, заправка, сахар, домашнее/кафе. */
  const RX = {
    porridge: /каш|овсян|пшён|пшен|манн/i,
    meat: /мяс|куриц|курин|котлет|свинин|говядин|индейк|стейк|шашлык|фарш|тефтел|рыб|лосос|сёмг|семг|треск|минтай|филе|бедр|крыл|голен|грудк/i,
    salad: /салат|оливье|винегрет|цезарь|шуба/i,
    hot: /кофе|капучино|латте|американо|чай\b|чай |какао|раф/i,
    bread: /хлеб|батон|лаваш|булк|тост|багет|лепёшк|лепешк/i,
    dumpl: /пельмен|вареник|манты|хинкал/i,
  };
  const HINTS = [
    { id: 'porr', lbl: 'Каша', test: n => RX.porridge.test(n), opts: ['на воде', 'на молоке'] },
    { id: 'cook', lbl: 'Приготовлено', test: n => RX.meat.test(n), opts: ['жареное', 'варёное', 'на гриле', 'запечённое'] },
    { id: 'dress', lbl: 'Заправка', test: n => RX.salad.test(n), opts: ['с майонезом', 'со сметаной', 'с маслом', 'без заправки'] },
    { id: 'sugar', lbl: 'Сахар', extra: true, test: n => RX.hot.test(n), opts: ['без сахара', '1 ложка сахара', '2 ложки сахара'] },
    { id: 'milk', lbl: 'Молоко', test: n => RX.hot.test(n), opts: ['без молока', 'с молоком', 'на растительном'] },
    { id: 'dumpl', lbl: 'Подача', extra: true, test: n => RX.dumpl.test(n), opts: ['со сметаной', 'с маслом', 'без всего'] },
  ];
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const SCALE = [[0.75, 'меньше'], [1, 'как есть'], [1.3, 'больше'], [1.6, 'много']];
  const FAT_OPTS = [['none', 'без масла'], ['light', 'немного'], ['heavy', 'много']];
  const DRINK_ML = [200, 330, 500];
  // добавки с известным весом: сахар, сметана, масло — считаем сразу, без нейросети
  const EXTRA = {
    '1 ложка сахара': { name: 'Сахар', grams: 5, kcal_100: 399, p_100: 0, f_100: 0, c_100: 99.8 },
    '2 ложки сахара': { name: 'Сахар', grams: 10, kcal_100: 399, p_100: 0, f_100: 0, c_100: 99.8 },
    'со сметаной': { name: 'Сметана 15%', grams: 30, kcal_100: 162, p_100: 2.6, f_100: 15, c_100: 3 },
    'с маслом': { name: 'Масло сливочное', grams: 10, kcal_100: 748, p_100: 0.5, f_100: 82.5, c_100: 0.8 },
  };
  const EXTRA_RX = { sugar: /^сахар([\s,-]|$)/i, dumpl: /^(сметан|масло слив)/i };
  const full0 = i => i.g0 || i.grams / (draft.portion || 1);   // граммы полной порции
  function setHint(h, o) {
    draft.hints ||= {};
    if (h.extra) {
      const had = draft.added?.[h.id] === o, p = draft.portion || 1, rx = EXTRA_RX[h.id], hid = (draft.hid ||= {}), x = EXTRA[o];
      // своё прошлое — убрать, найденное нейросетью — вернуть; потом применить новый выбор
      draft.items = [...draft.items.filter(i => !(i.add && rx.test(i.name))), ...(hid[h.id] || []).map(i => ({ ...i, grams: Math.round(full0(i) * p) }))]; hid[h.id] = [];
      if (!had) {
        const seen = draft.items.filter(i => rx.test(i.name));
        const already = x && h.id === 'dumpl' && seen.some(i => i.name.slice(0, 6) === x.name.slice(0, 6));   // сметана уже посчитана с фото
        if (!already && (!x || h.id === 'sugar')) { hid[h.id] = seen.map(i => ({ ...i, g0: full0(i) })); draft.items = draft.items.filter(i => !seen.includes(i)); }
        if (x && !already) draft.items.push({ ...x, role: 'sauce', fat: 'included', own: true, add: true, ai_g: x.grams, g0: x.grams, grams: Math.round(x.grams * p) });
      }
      (draft.added ||= {})[h.id] = had ? undefined : o;
      renderDraft(); return;
    }
    draft.hints[h.id] = draft.hints[h.id] === o ? undefined : o;
    renderChips(); queueRerun();
  }
  function scaleAll(f) {
    const cur = draft.scale || 1, k = f / cur;
    draft.items.forEach(i => { if (i.role === 'drink') return; i.grams = Math.round(i.grams * k); i.g0 = i.grams / (draft.portion || 1); i.own = true; });
    draft.scale = f; renderDraft(); void $('#items').offsetWidth; $('#items').classList.add('rescale');
  }
  // кнопки перерисовываются после нажатия — фокус остаётся на той же кнопке
  function keepFocus(box, draw) {
    const a = document.activeElement, sel = box.contains(a) ? [...a.attributes].filter(x => x.name.startsWith('data-')).map(x => `[${x.name}="${CSS.escape(x.value)}"]`).join('') : '';
    draw(); if (sel) box.querySelector(sel)?.focus({ preventScroll: true });
  }
  function renderChips() {
    const box = $('#refineChips'); if (!box || !draft) return;
    const names = draft.items.map(i => i.name).join(' · ');
    const foods = draft.items.filter(i => i.role !== 'drink' && i.role !== 'sauce');
    const oily = foods.filter(i => i.fat !== 'included');
    const drinks = draft.items.filter(i => i.role === 'drink' && !/вода|water/i.test(i.name));
    const bread = draft.items.filter(i => RX.bread.test(i.name)), sauce = draft.items.filter(i => i.role === 'sauce');
    const row = (lbl, chips, live, seg) => `<div class="rc-row${seg ? ' rc-seg' : ''}" role="group" aria-label="${lbl}"><span class="rc-lbl">${lbl}${live ? '' : '<i aria-hidden="true">✦</i>'}</span><div class="rc-chips">${chips}</div></div>`;
    const chip = (attrs, text, on) => `<button type="button" ${attrs} aria-pressed="${!!on}" class="${on ? 'used' : ''}">${esc(text)}</button>`;
    const rows = [];
    if (foods.length) rows.push(row('На тарелке', SCALE.map(([f, l]) => chip(`data-scale="${f}"`, l, Math.abs((draft.scale || 1) - f) < 0.01)).join(''), true, true));
    const askFat = draft.question && draft.options?.length && !draft.editing && /масл|жир/i.test(draft.question);   // об этом уже спросила нейросеть — второй раз не спрашиваем
    if (oily.length && !askFat) { const all = oily.every(i => i.fat === oily[0].fat) ? oily[0].fat : ''; rows.push(row('Масло', FAT_OPTS.map(([v, l]) => chip(`data-fatall="${v}"`, l, all === v)).join(''), true, true)); }
    if (drinks.length) { const g = drinks.length === 1 ? Math.round(drinks[0].g0 || drinks[0].grams / (draft.portion || 1)) : 0; rows.push(row('Напиток', DRINK_ML.map(ml => chip(`data-ml="${ml}"`, `${ml} мл`, g === ml)).join(''), true, true)); }
    if (bread.length || sauce.length) rows.push(row('Убрать', (bread.length ? chip('data-drop="bread"', 'без хлеба') : '') + (sauce.length ? chip('data-drop="sauce"', 'без соуса') : ''), true));
    if (!draft.editing) {
      const fit = HINTS.filter(h => h.test(names)).sort((a, b) => !!b.extra - !!a.extra).slice(0, 2);
      for (const h of fit.filter(h => h.extra)) rows.push(row(h.lbl, h.opts.map(o => chip(`data-hint="${h.id}" data-o="${esc(o)}"`, o, draft.added?.[h.id] === o)).join(''), true));
      const ai = fit.filter(h => !h.extra);
      for (const h of ai) rows.push(row(h.lbl, h.opts.map(o => chip(`data-hint="${h.id}" data-o="${esc(o)}"`, o, draft.hints?.[h.id] === o)).join(''), false));
      if (ai.length || (draft.question && draft.options?.length)) rows.push('<p class="rc-note"><i>✦</i> пересчитает нейросеть, около 5 секунд</p>');
    }
    keepFocus(box, () => { box.innerHTML = rows.join(''); });
    box.querySelectorAll('[data-scale]').forEach(b => b.onclick = () => scaleAll(+b.dataset.scale));
    box.querySelectorAll('[data-fatall]').forEach(b => b.onclick = () => { oily.forEach(i => { i.fat = b.dataset.fatall; i.fatOwn = true; }); renderDraft(); });
    box.querySelectorAll('[data-ml]').forEach(b => b.onclick = () => { drinks.forEach(i => { i.grams = Math.round(+b.dataset.ml * (draft.portion || 1)); i.g0 = +b.dataset.ml; i.own = true; }); renderDraft(); });
    box.querySelectorAll('[data-drop]').forEach(b => b.onclick = () => {
      const gone = b.dataset.drop === 'bread' ? bread : sauce, before = draft.items.slice();
      const d = draft; d.items = d.items.filter(i => !gone.includes(i)); d.gone = [...(d.gone || []), ...gone]; renderDraft();
      toast(b.dataset.drop === 'bread' ? 'Хлеб убран' : 'Соус убран', 'Вернуть', () => { d.items = [...d.items, ...gone.filter(i => !d.items.includes(i))].sort((a, b) => (before.indexOf(a) + 1 || 99) - (before.indexOf(b) + 1 || 99)); d.gone = d.gone.filter(i => !gone.includes(i)); if (table.includes(d)) d === draft ? renderDraft() : renderTotals(); });
    });
    box.querySelectorAll('[data-hint]').forEach(b => b.onclick = () => setHint(HINTS.find(h => h.id === b.dataset.hint), b.dataset.o));
  }
  const goState = () => { $('#reanalyze').hidden = !$('#caption').value.trim(); $('#reanalyze').classList.toggle('ready', !$('#reanalyze').hidden); };
  $('#caption').addEventListener('input', () => { clearTimeout(rerunT); goState(); });
  $('#caption').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('#reanalyze').click(); } });

  const FAT_LABEL = { none: 'без масла', light: 'немного масла', heavy: 'много масла' };
  const FAT_NEXT = { none: 'light', light: 'heavy', heavy: 'none' };
  const capFirst = s => s.charAt(0).toUpperCase() + s.slice(1);
  const titleOf = items => capFirst(items.filter(i => i.role !== 'sauce').map(i => i.name).slice(0, 3).join(', ') || 'Блюдо');

  function renderDraft() {
    $('#mealName').textContent = draft.editing && draft.name ? draft.name : dishName(draft);
    renderWhen();
    $('#confNote').hidden = !(draft.confidence === 'low' && !draft.editing);
    renderPortion();
    renderTotals();
    renderChips(); goState();

    const q = $('#question');
    q.hidden = !(draft.question && draft.options.length) || draft.editing;
    if (!q.hidden) {
      $('#qText').innerHTML = `${esc(draft.question)} <i aria-hidden="true">✦</i>`;
      const box = $('#qOptions'); box.innerHTML = '';
      draft.options.forEach(o => {
        const c = document.createElement('button');
        c.className = 'chip'; c.textContent = o;
        c.onclick = () => { box.querySelectorAll('.chip').forEach(x => x.setAttribute('aria-pressed', String(x === c))); draft.asked = `${draft.question} ${o}`; if (/масл|жир/i.test(draft.question)) draft.items.forEach(i => delete i.fatOwn); queueRerun(); };
        box.appendChild(c);
      });
    }

    const ul = $('#items'); ul.innerHTML = '';
    draft.items.forEach((it, idx) => {
      const li = document.createElement('li'); li.className = 'item'; li.style.setProperty('--k', idx);
      const fatBtn = it.fat === 'included' || it.role === 'drink' || it.role === 'sauce' ? ''
        : `<button class="fat-tag" data-fat type="button"></button>`;
      li.innerHTML = `<div class="item-main"><p class="item-name"></p><p class="item-sub"><span class="ikcal"></span>${fatBtn}</p></div>
        <button class="item-x" data-del type="button"><svg aria-hidden="true"><use href="#i-x"/></svg></button>
        <div class="stepper"><button data-d="-1" type="button" aria-label="Меньше"><svg><use href="#i-minus"/></svg></button>
        <label class="g-field"><input inputmode="numeric" pattern="[0-9]*" enterkeyhint="done" aria-label="Граммы"><span>${it.role === 'drink' ? 'мл' : 'г'}</span></label>
        <button data-d="1" type="button" aria-label="Больше"><svg><use href="#i-plus"/></svg></button></div>`;
      li.querySelector('.item-name').textContent = it.name;
      li.querySelector('[data-del]').setAttribute('aria-label', `Убрать: ${it.name}`);
      const input = li.querySelector('input'), fb = li.querySelector('[data-fat]');
      const upd = g => {
        it.grams = Math.max(0, Math.min(2000, Math.round(g))); input.value = r0(it.grams); it.g0 = it.grams / (draft.portion || 1);
        const t = itemTotals(it);
        li.querySelector('.ikcal').textContent = `${r0(t.kcal)} ккал · Б ${r0(t.p)}`;
        if (fb) { fb.textContent = FAT_LABEL[it.fat]; fb.setAttribute('aria-label', `Масло: ${FAT_LABEL[it.fat]}. Нажмите, чтобы изменить`); }
        renderTotals();
      };
      upd(it.grams);
      // шаг зависит от веса: мелочь — по 5 г, обычная порция — по 10, большая — по 25; удержание — повтор с ускорением
      const stepOf = g => g < 50 ? 5 : g < 300 ? 10 : 25;
      li.querySelectorAll('[data-d]').forEach(b => {
        let rep = 0, n = 0;
        const once = () => { it.own = true; upd(it.grams + stepOf(it.grams) * +b.dataset.d); };
        const stop = () => { clearTimeout(rep); rep = 0; };
        b.addEventListener('pointerdown', () => { n = 0; const loop = () => { once(); n++; rep = setTimeout(loop, n < 4 ? 260 : 90); }; rep = setTimeout(() => { b.dataset.held = '1'; loop(); }, 380); });
        ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => b.addEventListener(ev, stop));
        b.addEventListener('click', () => { if (b.dataset.held) { delete b.dataset.held; return; } once(); });
      });
      input.addEventListener('change', () => { it.own = true; upd(parseFloat(input.value.replace(',', '.')) || 0); });
      input.addEventListener('focus', () => input.select());
      input.addEventListener('keydown', e => { if (e.key === 'Enter') input.blur(); });
      fb?.addEventListener('click', () => { it.fat = FAT_NEXT[it.fat]; it.fatOwn = true; upd(it.grams); renderChips(); });
      li.querySelector('[data-del]').onclick = () => {
        li.classList.add('leaving');
        setTimeout(() => {
          const d = draft, i = d.items.indexOf(it); if (i < 0) return;
          const [removed] = draft.items.splice(i, 1), was = draft.dish; (d.gone ||= []).push(removed); if (removed.role === 'food') draft.dish = ''; renderDraft();   // «Гречка с котлетой» без котлеты — уже не она
          toast(`Убрано: ${removed.name}`, 'Вернуть', () => { d.items.splice(i, 0, removed); d.gone = d.gone.filter(x => x !== removed); d.dish = was; if (table.includes(d)) d === draft ? renderDraft() : renderTotals(); });
        }, 180);
      };
      ul.appendChild(li);
    });
    $('#saveMeal').disabled = !(draft.editing ? draft.items.length : ready().length);
  }
  // анимированный счётчик: цифры «докручиваются» до нового значения
  function tween(el, to, ms = 700) {
    const from = +el.dataset.v || 0; el.dataset.v = to;
    if (from === to || matchMedia('(prefers-reduced-motion: reduce)').matches) { el.textContent = r0(to); return; }
    const t0 = performance.now(), D = ms;
    cancelAnimationFrame(el._raf);
    const step = t => { const k = Math.min(1, (t - t0) / D), e = 1 - (1 - k) ** 3; el.textContent = r0(from + (to - from) * e); if (k < 1) el._raf = requestAnimationFrame(step); };
    el._raf = requestAnimationFrame(step);
  }
  function renderTotals() {
    const t = mealTotals(draft.items);
    tween($('#tKcal'), t.kcal); tween($('#tP'), t.p); tween($('#tF'), t.f); tween($('#tC'), t.c);
    // полоска БЖУ: доля калорий от белков, жиров и углеводов
    const kp = t.p * 4, kf = t.f * 9, kc = t.c * 4, all = kp + kf + kc || 1, bar = $('#macBar');
    if (bar) { bar.children[0].style.flexGrow = kp / all; bar.children[1].style.flexGrow = kf / all; bar.children[2].style.flexGrow = kc / all; }
    renderDishBar();
    const all_ = draft.editing ? [draft] : ready(), n = all_.length;
if (!draft.editing) $('#saveLbl').textContent = n > 1 ? innerWidth < 360 ? `Добавить ${n}` : `Добавить ${n} ${n < 5 ? 'блюда' : 'блюд'}` : 'Добавить';
    $('#saveMeal').classList.toggle('two', n > 1);
    $('#saveKcal').textContent = n ? `${r0(all_.reduce((a, d) => a + mealTotals(d.items).kcal, 0))} ккал` : '';
  }

  /* когда съели: приём пищи и время — по умолчанию сейчас; можно поправить в один тап */
  const MEAL_TYPES = ['Завтрак', 'Обед', 'Ужин', 'Перекус'];
  const MEAL_ICO = { 'Завтрак': 'breakfast', 'Обед': 'lunch', 'Ужин': 'dinner', 'Перекус': 'snack' };
  function renderWhen() {
    const t = draft.time ? new Date(draft.time) : new Date(), type = draft.type || mealType(t);
    $('#mealWhenTxt').textContent = `${type} · ${pad(t.getHours())}:${pad(t.getMinutes())}${draft.day && draft.day !== today() ? ` · ${new Date(draft.day + 'T12:00').toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })}` : ''}`;
    $('#whenType').innerHTML = MEAL_TYPES.map(x => `<button role="radio" type="button" aria-checked="${x === type}" data-type="${x}"><svg aria-hidden="true"><use href="#i-${MEAL_ICO[x]}"/></svg>${x}</button>`).join('');
    $('#mealWhenIco').setAttribute('href', `#i-${MEAL_ICO[type] || 'dinner'}`);
    $('#whenTime').value = `${pad(t.getHours())}:${pad(t.getMinutes())}`;
    $('#whenType').querySelectorAll('[data-type]').forEach(b => b.onclick = () => { for (const d of draft.editing ? [draft] : table) d.type = b.dataset.type; renderWhen(); });
  }
  $('#mealWhen').onclick = () => { const open = $('#whenPick').hidden; $('#whenPick').hidden = !open; $('#mealWhen').setAttribute('aria-expanded', String(open)); };
  $('#whenTime').addEventListener('change', () => {
    const [h, m] = $('#whenTime').value.split(':').map(Number); if (!(h >= 0)) return;
    const base = new Date(`${draft.day || today()}T12:00`); base.setHours(h, m, 0, 0);
    for (const d of draft.editing ? [draft] : table) d.time = base.getTime(); renderWhen();
  });

  /* «Добавить продукт»: нейросеть пропустила хлеб или соус — дописываем словами, считается только добавленное */
  $('#addItemBtn').onclick = () => { $('#addItemBtn').hidden = true; dishBtns(true); $('#addItemForm').hidden = false; $('#addItemInput').value = ''; $('#addItemInput').focus(); };
  $('#addItemForm').onsubmit = async e => {
    e.preventDefault();
    const text = $('#addItemInput').value.trim(), d = draft; if (text.length < 2) { $('#addItemInput').focus(); return; }
    const go = $('#addItemGo'); if (go.disabled) return; go.disabled = true; go.textContent = 'Считаю…';
    try {
      let items;
      if (CFG.demo) items = [{ name: capFirst(text), role: 'food', fat: 'included', grams: 50, kcal_100: 250, p_100: 8, f_100: 5, c_100: 40 }];
      else {
        const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ caption: text, model: db.settings.model, history: portionHistory() }) });
        const data = await r.json().catch(() => ({})); if (!r.ok) throw new Error(data.error || 'Не получилось посчитать');
        items = data.items || [];
      }
      if (!table.includes(d)) return;
      if (!items.length) throw new Error('Не понял, что добавить. Напишите, например: «хлеб 2 куска»');
      for (const it of items) { it.ai_g = it.g0 = it.grams; it.grams = Math.round(it.grams * (d.portion || 1)); it.own = it.add = true; delete it.dish; }
      d.items.push(...items);
      if (d === draft) { renderDraft(); $('#addItemForm').hidden = true; $('#addItemBtn').hidden = false; dishBtns(d.editing); } else renderTotals();
      toast(`Добавлено: ${items.map(i => i.name).join(', ')}`);
    } catch (err) { toast(err.message); }
    finally { go.disabled = false; go.textContent = 'Добавить'; }
  };
  /* «Сколько съели»: не доел — выбираешь долю, граммы всех продуктов пересчитываются от полной порции */
  function renderPortion() {
    const box = $('#portion'); if (!box) return;
    const cur = draft.portion || 1;
    keepFocus(box, () => { box.innerHTML = PORTIONS.map(([v, l]) => `<button role="radio" aria-checked="${Math.abs(cur - v) < 0.01}" data-portion="${v}">${l}</button>`).join(''); });
    box.querySelectorAll('[data-portion]').forEach(b => b.onclick = () => setPortion(+b.dataset.portion));
  }
  function setPortion(p) {
    const old = draft.portion || 1;
    draft.items.forEach(i => { const g0 = i.g0 || i.grams / old; i.g0 = g0; i.grams = Math.round(g0 * p); });
    $('#items').classList.remove('rescale'); draft.portion = p; renderDraft();
    void $('#items').offsetWidth; $('#items').classList.add('rescale');
  }

  // Запись блюда в дневник (новое — добавляем, открытое из дневника — сохраняем правки). Возвращает запись или null.
  function commitDraft(quiet) {
    if (draft.editing) {
      const m = day(draft.day).meals.find(x => x.id === draft.id);
      if (m) { m.items = draft.items.map(({ own, add, dish, fatOwn, ...i }) => i); m.portion = draft.portion || 1; m.upd = Date.now(); if (draft.type) m.type = draft.type; if (draft.time) m.time = draft.time; }
      const ok = save(); closeDialog(sheet); render();
      if (!quiet) toast(ok ? 'Сохранено' : STORAGE_FULL, null, null, ok ? 2200 : 6000);
      return ok ? { meal: m, isNew: false } : null;
    }
    const now = new Date(), target = draft.day;
    const time = draft.time ? new Date(draft.time) : target === today() ? now : new Date(`${target}T${pad(now.getHours())}:${pad(now.getMinutes())}:00`);
    const was = streakInfo(), list = ready(), uid = () => Math.random().toString(36).slice(2), grp = list.length > 1 ? uid() : '';
    if (!list.length) return null;
    const made = list.map((d, i) => {
      const m = { id: uid(), time: time.getTime() + i, type: d.type || mealType(time), name: dishName(d), thumb: d.thumb,
        items: d.items.map(({ own, add, dish, fatOwn, ...i }) => i), model: d.model || '', portion: d.portion || 1, ...(grp ? { grp } : {}) };
      day(target).meals.push(m); if (d.image) photos.put(m.id, d.image);
      return m;
    });
    const meal = made[list.indexOf(draft)] || made[0]; freshMeal = made[0].id;
    draft.editing = true; list.forEach((d, i) => Object.assign(d, { editing: true, id: made[i].id }));   // повторное нажатие не создаст дубль
    const ok = save();
    closeDialog(sheet); render();
    if (!ok) { toast(STORAGE_FULL, null, null, 7000); return null; }
    const cur = streakInfo(), why = cur.count > was.count && HFFlame.level(cur.count) > HFFlame.level(was.count) ? 'tier' : '';
    if (cur.count > was.count) { const ch = $('#streakChip'); ch.classList.remove('flare'); void ch.offsetWidth; ch.classList.add('flare'); }
    if (why) setTimeout(() => HFFlame.hello(why), 2100);
    if (!quiet) toast(`Добавлено${made.length > 1 ? ` блюд: ${made.length}` : ''} · ${r0(made.reduce((a, m) => a + mealTotals(m.items).kcal, 0))} ккал`, 'Отменить', () => {
      const ids = new Set(made.map(m => m.id));
      day(target).meals = day(target).meals.filter(x => !ids.has(x.id)); ids.forEach(bury); save(); render();
    });
    return { meal, isNew: true };
  }
  $('#saveMeal').onclick = () => {
    if ($('#addItemGo').disabled) { toast('Секунду, считаю добавленный продукт'); return; }
    if (!draft.editing && waitRerun('Досчитываю уточнение и сохраняю…')) { draft.saveAfter = true; return; }
    commitDraft(false);
  };

  function openMeal(m) {
    abortAnalysis(); clearTimeout(rerunT); $('#mealResult').classList.remove('busy'); $('#refineChips').classList.remove('soon');
    draft = { id: m.id, name: m.name, thumb: m.thumb, items: m.items.map(i => ({ ...i })), editing: true, day: selected, model: m.model, question: '', options: [], portion: m.portion || 1, type: m.type, time: m.time };
    table = [draft]; $('#caption').value = '';
    if (m.thumb) $('#mealPhoto').src = m.thumb; else $('#mealPhoto').removeAttribute('src');
    sheetMode(true); renderDraft(); showState('result'); openDialog(sheet, '#saveMeal');
  }
  $('#deleteMeal').onclick = () => {
    if (!draft.editing) {   // ещё не в дневнике: убираем одно блюдо из этого приёма
      const d = draft, i = table.indexOf(d); if (!leaveDish()) return;
      toast(`Убрано: ${d.dish || titleOf(d.items)}`, 'Вернуть', () => { if (sheet.hidden || draft.editing) return; table.splice(i, 0, d); showDish(d); sheetMode(false); renderDraft(); });
      return;
    }
    const d = day(draft.day), idx = d.meals.findIndex(x => x.id === draft.id); if (idx < 0) return;
    const [removed] = d.meals.splice(idx, 1); bury(removed.id); save(); closeDialog(sheet); render();
    toast('Приём пищи удалён', 'Вернуть', () => { d.meals.splice(idx, 0, removed); unbury(removed.id); save(); render(); });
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
  $('#editGoal').onclick = () => showTab('profile');
  $('#setupBanner').onclick = () => window.HFOnboarding ? window.HFOnboarding.open() : showTab('profile');
  for (const [id, k] of Object.entries(numFields)) {
    $('#' + id).addEventListener('change', e => {
      const el = e.target, v = Math.round(parseFloat(el.value));
      if (!Number.isFinite(v) || v < +el.min || v > +el.max) { el.value = db.settings[k]; toast(`Допустимо от ${el.min} до ${el.max}`); return; }
      db.settings[k] = v;
      if (!save()) toast(STORAGE_FULL, null, null, 6000);
      render();
    });
  }
  document.querySelectorAll('input[name="model"]').forEach(r => r.addEventListener('change', () => { db.settings.model = r.value; save(); }));

  $('#exportBtn').onclick = () => {
    const blob = new Blob([JSON.stringify(db)], { type: 'application/json' });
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
    if (name === 'profile' && !fromBack) { renderStats(); HFCharts.replay(); }
  }
  document.querySelectorAll('.tabbtn').forEach(b => b.onclick = () => showTab(b.dataset.tab));
  $('#avatarBtn').onclick = () => showTab('profile');
  document.querySelectorAll('.day-seg [data-goto]').forEach(b => b.onclick = () => showTab(b.dataset.goto));
  $('#actLine').style.cursor = 'pointer'; $('#actLine').onclick = () => showTab('activity');
  
  /* ================= v3: streak ================= */
  // День засчитывается, если записан хотя бы один приём пищи. Пропуск закрывается «заморозкой»:
  // 1 заморозка за каждые 7 дней серии, не больше 2. Сегодня не ломает серию до полуночи.
  // самая длинная серия в истории (без заморозок) — чтобы медали не пропадали на новом телефоне
  let longCache = { n: -1, v: 0 };
  function longest() {
    const ks = Object.keys(db.days).filter(k => db.days[k]?.meals?.length).sort(); if (ks.length === longCache.n) return longCache.v;
    let v = 0, run = 0, prev = 0; for (const k of ks) { const t = Date.parse(k + 'T12:00Z') / 864e5; run = t - prev === 1 ? run + 1 : 1; prev = t; v = Math.max(v, run); }
    longCache = { n: ks.length, v }; return v;
  }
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
    const best = Math.max(count, db.settings.bestStreak || 0, longest());
    if (best !== db.settings.bestStreak) { db.settings.bestStreak = best; save(); }
    const risk = count > 0 && !logged(t) && now.getHours() >= 17;
    return { count, best, freezes, used, marks, todayDone: logged(t), risk };
  }
  function renderTop() {
    const s = streakInfo(), chip = $('#streakChip');
    $('#streakNum').textContent = s.count;
    const fk = `${s.todayDone ? s.count : -s.count}`; if (chip.dataset.fk !== fk) { chip.dataset.fk = fk; $('#streakFire').innerHTML = HFFlame.flame(s.count, { live: s.todayDone || s.risk }); }
    chip.classList.toggle('on', s.count > 0 && s.todayDone);
    chip.classList.toggle('risk', s.risk);
    chip.setAttribute('aria-label', `Огонёк серии: ${s.count} дн. Нажмите, чтобы узнать, как он растёт.${s.risk ? ' Запишите еду сегодня, чтобы не потерять' : ''}`);
    paintAvatar($('#avatarTop'));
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
  const ACT_ICON = { gym: 'i-dumbbell', street: 'i-dumbbell', run: 'i-steps', walk: 'i-steps', bike: 'i-bike', swim: 'i-waves', hiit: 'i-timer', martial: 'i-bolt', team: 'i-ball', yoga: 'i-leaf', dance: 'i-music' };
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
      const kcal = acts.length ? acts.reduce((a, x) => a + HFCalc.activityKcal(x.type, x.level, x.min, db.profile.weight || 75), 0) : 0;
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
      b.innerHTML = `<span class="act-ico"><svg aria-hidden="true"><use href="#${ACT_ICON[a.type] || 'i-pulse'}"/></svg></span><span><b></b><small>${HFCalc.INTENSITY[a.level]} · ${a.min} мин</small></span><span class="act-kcal">≈${HFCalc.activityKcal(a.type, a.level, a.min, db.profile.weight || 75)} ккал</span>`;
      b.querySelector('b').textContent = def.label;
      b.onclick = () => openAct(a);
      li.appendChild(b); list.appendChild(li);
    });
    const hd = (db.health || {})[actDay] || {};
    const st = $('#stepsInput'); if (document.activeElement !== st) { st.value = dayObj.steps || ''; st.placeholder = hd.steps ? String(hd.steps) : '0'; }
    const stepsUsed = dayObj.steps || hd.steps || 0;
    $('#stepsKcal').textContent = (stepsUsed ? `≈${HFCalc.stepsKcal(stepsUsed, db.profile.weight || 75)} ккал` : 'не учтены') + (hd.active_kcal ? ` · «Здоровье»: ${Math.round(hd.active_kcal)} ккал активности` : hd.steps && !dayObj.steps ? ' · из «Здоровья»' : '');
  }
  $('#calPrev').onclick = () => { calMonth.setMonth(calMonth.getMonth() - 1); renderActivity(); };
  $('#calNext').onclick = () => { const n = new Date(calMonth); n.setMonth(n.getMonth() + 1); if (n <= new Date()) { calMonth = n; renderActivity(); } };
  $('#stepsInput').addEventListener('change', e => {
    const v = Math.max(0, Math.min(100000, Math.round(+e.target.value || 0)));
    day(actDay).steps = v; save(); render();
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
      b.innerHTML = `<svg aria-hidden="true"><use href="#${ACT_ICON[k] || 'i-pulse'}"/></svg><span></span>`; b.lastChild.textContent = a.label;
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
      dots += `<span><i class="${cls}">${cls === 'on' ? '<svg width="14" height="14" style="color:var(--color-on-primary)"><use href="#i-flame"/></svg>' : ''}</i>${wd[i]}</span>`;
    }
    const msg = s.count === 0 ? 'Запишите приём пищи, и начнётся серия.'
      : s.todayDone ? `Сегодня засчитан. Рекорд: ${s.best} ${plural(s.best, 'день', 'дня', 'дней')}.`
      : s.risk ? `Серия сгорит в полночь. Запишите хотя бы один приём пищи.`
      : `Запишите еду сегодня, чтобы продолжить серию.`;
    $('#streakCard').innerHTML = `${HFFlame.flame(s.count, { cls: 'flame' })}<div><b>${s.count} ${plural(s.count, 'день', 'дня', 'дней')}</b><p>${msg}${s.freezes ? ` Заморозок в запасе: ${s.freezes}.` : ''}</p></div><div class="streak-dots">${dots}</div>`;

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
      eta = `<div><b>${f(d1)} - ${f(d2)}</b><span>цель ${p.target} кг (прогноз)</span></div>`;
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
      <p class="sub small">Формула ${p.bodyFat ? 'Каннингема (по % жира)' : 'Миффлина-Сан Жеора'}. Тренировки и шаги сверх обычных добавляются к норме в свой день. Через 2-3 недели сверьте с трендом веса.</p>`;
  }
  function fmtKg(v) { return (v > 0 ? '+' : v < 0 ? '−' : '') + String(Math.abs(v)).replace('.', ','); }
  function planNotes(t, p) {
    const n = [];
    if (t.targetConflict) n.push(`Цель ${p.target} кг ${p.target > p.weight ? 'выше' : 'ниже'} текущего веса, ${p.target > p.weight ? 'выберите «Набор мышц»' : 'выберите снижение'} или поправьте цель.`);
    if (t.limited) n.push('Темп ограничен безопасным минимумом калорий, реальная скорость ниже, чем у выбранной цели.');
    return n.map(x => `<p class="plan-warn">${x}</p>`).join('');
  }
  window.HFPlanNotes = planNotes; window.HFfmtKg = fmtKg;
  function applyProfile() {
    const p = db.profile, t = HFCalc.targets(p);
    p.configured = true;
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
    if (i >= 0) db.weights[i].kg = kg; else db.weights.push({ date: t, kg });
    db.weights.sort((a, b) => a.date.localeCompare(b.date));
    if (announce) { db.profile.weight = kg; applyProfile(); toast(`Записано: ${kg} кг`); }
  }
  const lastKg = () => db.weights.length ? db.weights[db.weights.length - 1].kg : +db.profile.weight || 0;
  // поле веса заранее заполнено последним значением: обычно нужно лишь чуть поправить кнопками ±0,1
  const wIn = () => $('#weighInput');
  const bumpW = d => { const v = (+String(wIn().value).replace(',', '.') || lastKg() || 70) + d; wIn().value = (Math.round(v * 10) / 10).toFixed(1); };
  $('#weighMinus').onclick = () => bumpW(-0.1); $('#weighPlus').onclick = () => bumpW(0.1);
  $('#weighBtn').onclick = () => {
    const v = +String(wIn().value).replace(',', '.');
    if (!(v >= 30 && v <= 300)) { toast('Введите вес от 30 до 300 кг'); wIn().focus(); return; }
    logWeight(Math.round(v * 10) / 10); save(); renderStats();
  };

  /* ---------- прогресс: аналитика за 7 / 30 дней ----------
     Метрики, которые реально показывают движение к цели:
     • дни в норме калорий (±10% от цели с учётом активности) — главный показатель дисциплины;
     • среднее ккал в день против цели и накопленный баланс → расчётное изменение веса (7700 ккал ≈ 1 кг);
     • белок в % от нормы — сохраняет мышцы при похудении; вода в % от нормы;
     • дни с записями и серия — регулярность; тренировки и активные ккал;
     • вес: тренд, изменение за период и путь до цели. */
  let statDays = 7;
  function periodStats(n) {
    const now = new Date(), s = db.settings, rows = [];
    for (let i = n - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i), k = keyOf(d), dd = db.days[k];
      const logged = (dd?.meals?.length || 0) > 0, t = dd ? dayTotals(k) : { kcal: 0, p: 0, f: 0, c: 0 }, goal = s.goal + actKcal(k);
      rows.push({ k, d, logged, kcal: t.kcal, p: t.p, goal, water: dd?.water || 0, acts: dd?.acts?.length || 0, act: actKcal(k), today: i === 0 });
    }
    // сегодняшний день ещё не закончился — в средние и «в норме» берём только завершённые дни с записями (плюс сегодня, если он уже набран)
    const done = rows.filter(r => r.logged && (!r.today || r.kcal >= r.goal * 0.7));
    const avg = (arr, f) => arr.length ? arr.reduce((a, r) => a + f(r), 0) / arr.length : 0;
    const inNorm = done.filter(r => Math.abs(r.kcal - r.goal) <= r.goal * 0.1).length;
    const balance = done.reduce((a, r) => a + (r.kcal - r.goal), 0);
    const pGoal = s.p || 1, wGoal = s.waterGoal || 2000;
    const w = HFCalc.weightTrend(db.weights.slice(-120)), from = keyOf(rows[0].d);
    const wIn = w.filter(x => x.date >= from), wFirst = wIn[0] || null, wLast = w[w.length - 1] || null;
    return {
      n, rows, logged: rows.filter(r => r.logged).length, done: done.length, inNorm,
      avgKcal: Math.round(avg(done, r => r.kcal)), avgGoal: Math.round(avg(done.length ? done : rows, r => r.goal)),
      protein: Math.round(avg(done, r => r.p) / pGoal * 100), water: Math.round(avg(rows.filter(r => !r.today || r.water), r => Math.min(1.5, r.water / wGoal)) * 100),
      workouts: rows.reduce((a, r) => a + r.acts, 0), actKcal: Math.round(rows.reduce((a, r) => a + r.act, 0)),
      balance: Math.round(balance), estKg: Math.round(balance / 7700 * 10) / 10,
      wNow: wLast?.trend ?? null, wDelta: wFirst && wLast && wIn.length > 1 ? Math.round((wLast.trend - wFirst.trend) * 10) / 10 : null,
      streak: streakInfo().count,
    };
  }
  const sgn = v => (v > 0 ? '+' : v < 0 ? '−' : '') + String(Math.abs(v)).replace('.', ',');
  function statInsight(st) {
    const goal = db.profile.goal || '', lose = goal.startsWith('lose'), gain = goal.startsWith('gain');
    if (!st.logged) return { tone: 'idle', title: 'Начните с одного приёма пищи', text: 'Сфотографируйте или наговорите, что съели, и здесь появится ваш прогресс.' };
    const parts = [], norm = st.done ? st.inNorm / st.done : 0;
    let tone = norm >= 0.7 ? 'good' : norm >= 0.4 ? 'mid' : 'low';
    const title = norm >= 0.7 ? 'Отличный темп, так держать' : norm >= 0.4 ? 'Хорошо идёте, есть куда расти' : 'Пора вернуться в ритм';
    if (st.done) parts.push(`${st.inNorm} из ${st.done} ${plural(st.done, 'дня', 'дней', 'дней')} в норме калорий`);
    if (st.balance && st.done >= 2) parts.push(`по расчёту ${st.estKg ? `${sgn(st.estKg)} кг` : 'вес на месте'}${lose && st.balance < 0 ? ', в сторону цели' : gain && st.balance > 0 ? ', в сторону цели' : ''}`);
    if (st.wDelta !== null) parts.push(`по весам ${sgn(st.wDelta)} кг`);
    if (st.protein && st.protein < 80) parts.push(`белка не хватает: в среднем ${st.protein}% нормы`);
    if (st.logged < st.n * 0.6) parts.push(`записаны ${st.logged} из ${st.n} дней, пропуски сбивают картину`);
    return { tone, title, text: parts.join(' · ') + '.' };
  }
  function renderStats() {
    if (!$('#stGrid')) return;
    const st = periodStats(statDays), ins = statInsight(st), p = db.profile;
    document.querySelectorAll('#stPeriod [data-days]').forEach(b => b.setAttribute('aria-checked', String(+b.dataset.days === statDays)));
    $('#stInsight').className = `st-insight tone-${ins.tone}`;
    $('#stInsight').innerHTML = `<b></b><p></p>`; $('#stInsight b').textContent = ins.title; $('#stInsight p').textContent = ins.text;
    // вес
    const kg = lastKg(); if (document.activeElement !== wIn() && !wIn().value && kg) wIn().value = (+kg).toFixed(1);
    const todayW = db.weights.find(w => w.date === today());
    $('#wNow').textContent = st.wNow ? `Тренд ${String(st.wNow).replace('.', ',')} кг${st.wDelta !== null ? ` · ${sgn(st.wDelta)} кг за ${statDays} дн.` : ''}` : 'Записывайте утром натощак, 2-3 раза в неделю';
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
      tile('t-kcal', 'Среднее в день', `${st.avgKcal || '0'}<small> ккал</small>`, st.done ? `${dl > 0 ? '+' : dl < 0 ? '−' : ''}${Math.abs(dl)} к цели ${st.avgGoal}` : 'нет полных дней', null),
      tile('t-bal', 'Баланс', `${st.balance > 0 ? '+' : st.balance < 0 ? '−' : ''}${Math.abs(st.balance).toLocaleString('ru-RU')}<small> ккал</small>`, st.done >= 2 ? `≈ ${sgn(st.estKg)} кг по расчёту` : 'нужно 2+ дня', null),
      tile('t-prot', 'Белок', `${st.protein || 0}<small>%</small>`, `от нормы ${db.settings.p} г`, st.protein),
      tile('t-days', 'Регулярность', `${st.logged}<small>/${st.n}</small>`, `дней с записями · серия ${st.streak}`, st.logged / st.n * 100),
      tile('t-water', 'Вода', `${st.water || 0}<small>%</small>`, 'в среднем от нормы', st.water),
      tile('t-act', 'Активность', `${st.workouts}<small> ${plural(st.workouts, 'трен.', 'трен.', 'трен.')}</small>`, `${st.actKcal} активных ккал`, null),
    ].join('');
    renderForecast(); renderWeight(); renderWeekBars(); renderSplit(st); renderWeekdays(); window.HFAdvisor?.renderMonth();
  }
  document.querySelectorAll('#stPeriod [data-days]').forEach(b => b.onclick = () => { statDays = +b.dataset.days; renderStats(); });
  // вес: свой период (взвешивания редкие — 7 дней мало), точки нажимаются, ошибочные записи можно удалить
  let wRange = 90;
  const fmtD = d => new Date(d + 'T12:00').toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
  const kgS = v => String(Math.round(v * 10) / 10).replace('.', ',');
  function renderWeight() {
    const box = $('#wChart');
    document.querySelectorAll('#wRange [data-wr]').forEach(b => b.setAttribute('aria-checked', String(+b.dataset.wr === wRange)));
    const from = wRange ? keyOf(new Date(Date.now() - wRange * 864e5)) : '';
    const all = HFCalc.weightTrend(db.weights.slice(-400)), pts = all.filter(p => p.date >= from);
    $('#wList').innerHTML = db.weights.slice().reverse().slice(0, 60).map(w => `<li><span>${fmtD(w.date)}</span><b>${kgS(w.kg)} кг</b><button class="icon-btn" data-wdel="${w.date}" aria-label="Удалить вес за ${fmtD(w.date)}"><svg><use href="#i-x"/></svg></button></li>`).join('') || '<li class="sub">Пока нет записей</li>';
    $('#wList').querySelectorAll('[data-wdel]').forEach(b => b.onclick = () => {
      const i = db.weights.findIndex(w => w.date === b.dataset.wdel); if (i < 0) return;
      const [gone] = db.weights.splice(i, 1); save(); renderStats();
      toast(`Удалено: ${kgS(gone.kg)} кг за ${fmtD(gone.date)}`, 'Вернуть', () => { db.weights.push(gone); db.weights.sort((a, b) => a.date.localeCompare(b.date)); save(); renderStats(); });
    });
    if (pts.length < 2) { box.innerHTML = `<p class="wchart-empty">${all.length >= 2 ? 'За этот период меньше двух взвешиваний. Выберите период длиннее.' : 'Записывайте вес утром натощак 2-3 раза в неделю, и покажем тренд без скачков воды.'}</p>`; $('#wDetail').textContent = ''; return; }
    const last = pts.at(-1), first = pts[0], fc = forecast();
    const say = q => {
      if (q.future) { $('#wDetail').innerHTML = `<b>${fmtD(q.date)}: около ${kgS(q.trend)} кг</b> · скорее всего от ${kgS(q.lo)} до ${kgS(q.hi)}`; return; }
      const diff = Math.round((q.trend - first.trend) * 10) / 10;
      $('#wDetail').innerHTML = `<b>${fmtD(q.date)}: ${kgS(q.kg)} кг</b> · тренд ${kgS(q.trend)}${q !== first ? ` · ${diff <= 0 ? '−' : '+'}${kgS(Math.abs(diff))} кг с ${fmtD(first.date)}` : ''}`;
    };
    HFCharts.weight(box, { pts, fc, target: +db.profile.target || 0, fmt: d => fmtD(d).replace(/\.$/, ''), kg: kgS, onPick: say,
      label: `График веса: от ${kgS(first.trend)} до ${kgS(last.trend)} кг${fc.state === 'ok' ? `, прогноз: ${kgS(+db.profile.target)} кг примерно ${fmtD(fc.date)}` : ''}` });
    say(last);
  }
  // прогноз до цели: дата, разброс, темп и сравнение с датой, которую человек поставил сам
  function forecast() {
    const p = db.profile, t = HFCalc.targets(p);
    return HFCalc.forecast({ weights: db.weights, target: +p.target, height: +p.height, planWeekly: t.weeklyKg, today: today(), goalDate: p.goalDate || '' });
  }
  const dayLong = d => new Date(d + 'T12:00').toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', ...(d.slice(0, 4) !== today().slice(0, 4) && Date.parse(d) - Date.now() > 300 * 864e5 ? { year: 'numeric' } : {}) });
  function renderForecast() {
    const el = $('#wFc'), f = forecast(), p = db.profile, tgt = kgS(+p.target || 0); el.hidden = f.state === 'none'; if (el.hidden) return;
    const pace = f.source === 'weights' ? `По вашим взвешиваниям сейчас ${sgn(f.measured)} кг в неделю.` : 'Это расчёт по плану калорий. Взвесьтесь 3 раза за 2 недели, и посчитаю по вашему весу.';
    let big = '', small = '', note = '';
    if (f.state === 'ok') {
      big = `${tgt} кг к ${dayLong(f.date)}`; small = `Скорее всего между ${dayLong(f.early)} и ${dayLong(f.late)}. ${pace}`;
      if (f.capped) note = 'Сейчас вес уходит быстрее обычного, так бывает из-за воды. Для прогноза беру более спокойный темп.';
      if (p.goalDate && f.need) note = f.inTime ? `Успеваете к своей дате, ${dayLong(p.goalDate)}.` : f.needSafe ? `Чтобы успеть к ${dayLong(p.goalDate)}, нужно ${sgn(f.need)} кг в неделю.` : `К ${dayLong(p.goalDate)} пришлось бы менять вес слишком быстро. Лучше сдвинуть дату.`;
    } else if (f.state === 'done') { big = 'Цель достигнута'; small = `Сейчас по тренду ${kgS(f.now)} кг. Можно поставить новую цель или держать вес.`; }
    else if (f.state === 'unsafe') { big = 'Прогноз не строю'; small = `Цель ${tgt} кг ниже здорового веса для вашего роста. Лучше поправить её в параметрах.`; }
    else if (f.state === 'far') { big = 'До цели больше двух лет'; small = `${pace} Попробуйте взять цель поближе.`; }
    else { big = Math.abs(f.measured || 0) < 0.05 || f.measured === null ? 'Вес пока стоит на месте' : 'Вес идёт в другую сторону'; small = `${f.source === 'weights' ? pace : 'План калорий сейчас не ведёт к цели.'}${f.planWeeks ? ` Если держать план калорий, до цели около ${f.planWeeks} нед.` : ''}`; }
    el.innerHTML = '<b></b><p></p><p class="w-note"></p>'; el.children[0].textContent = big; el.children[1].textContent = small; el.children[2].textContent = note; el.children[2].hidden = !note;
  }
  document.querySelectorAll('#wRange [data-wr]').forEach(b => b.onclick = () => { wRange = +b.dataset.wr; renderWeight(); });

  // столбики: калории / БЖУ / белок / вода; 90 дней по неделям (среднее за дни с записями); нажатие показывает день
  let barsM = 'kcal', barSel = null;
  const BAR_META = { kcal: ['Калории', 'ккал'], mac: ['БЖУ', 'ккал'], p: ['Белок', 'г'], water: ['Вода', 'мл'] };
  const spc = v => Math.round(v).toLocaleString('ru-RU');
  function renderWeekBars() {
    const now = new Date(), box = $('#weekBars'), wd = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'], n = statDays, s = db.settings, m = barsM, u = BAR_META[m][1];
    document.querySelectorAll('#barsMetric [data-m]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.m === m)));
    let rows = [];
    for (let i = n - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i), k = keyOf(d), dd = db.days[k], food = (dd?.meals?.length || 0) > 0, t = food ? dayTotals(k) : { kcal: 0, p: 0, f: 0, c: 0 };
      const goal = m === 'kcal' || m === 'mac' ? s.goal + actKcal(k) : m === 'p' ? s.p : s.waterGoal, v = m === 'p' ? t.p : m === 'water' ? dd?.water || 0 : m === 'mac' ? t.p * 4 + t.f * 9 + t.c * 4 : t.kcal;
      rows.push({ k, d, i, v, goal, p: t.p, f: t.f, c: t.c, logged: m === 'water' ? v > 0 : food });
    }
    const mean = (L, q) => L.length ? L.reduce((a, r) => a + r[q], 0) / L.length : 0;
    // в среднее не берём сегодня, если день ещё не набран
    const full = rows.filter(r => r.logged && (r.i || r.v >= r.goal * 0.7)), avg = Object.fromEntries(['v', 'goal', 'p', 'f', 'c'].map(q => [q, mean(full, q)]));
    const weekly = n > 30;
    if (weekly) {
      const wk = [];
      for (let j = rows.length % 7; j < rows.length; j += 7) {
        const ch = rows.slice(j, j + 7), L = ch.filter(r => r.logged);
        wk.push({ k: ch[0].k, k2: ch.at(-1).k, week: true, logged: L.length > 0, nLogged: L.length, v: mean(L, 'v'), p: mean(L, 'p'), f: mean(L, 'f'), c: mean(L, 'c'), goal: mean(L.length ? L : ch, 'goal') });
      }
      rows = wk;
    }
    rows.forEach((r, j) => r.lbl = weekly ? (j % 4 === 0 ? fmtD(r.k).replace(/\.$/, '') : '') : n <= 7 ? wd[r.d.getDay()] : (r.i % 5 === 0 ? String(r.d.getDate()) : ''));
    const color = r => m === 'p' ? '--color-protein' : m === 'water' ? '--color-water' : r.v > r.goal * 1.1 ? '--color-danger' : r.v >= r.goal * 0.9 ? '--color-ok' : '--bar-low';
    const segs = r => m === 'mac' ? [{ v: r.c * 4, c: '--color-carb' }, { v: r.f * 9, c: '--color-fat' }, { v: r.p * 4, c: '--color-protein' }] : [{ v: r.v, c: color(r) }];
    $('#barsTitle').textContent = `${BAR_META[m][0]} ${n <= 7 ? 'за неделю' : weekly ? 'по неделям' : 'за 30 дней'}`;
    const key = (c, t) => `<span><i style="background:var(${c})"></i>${t}</span>`;
    $('#barsKey').innerHTML = (m === 'mac' ? key('--color-protein', 'белки') + key('--color-fat', 'жиры') + key('--color-carb', 'углеводы') : m === 'kcal' ? key('--color-ok', 'в норме') + key('--color-danger', 'больше') + key('--bar-low', 'меньше') : '') + '<span><i class="ln"></i>норма</span>';
    box.className = `bars${n > 7 ? ' dense' : ''}${weekly ? ' weekly' : ''}${box.classList.contains('play') ? ' play' : ''}`;
    if (!rows.some(r => r.k === barSel)) barSel = null;
    HFCharts.bars(box, rows.map(r => ({ k: r.k, lbl: r.lbl, segs: segs(r), goal: r.goal, aria: `${weekly ? `Неделя с ${fmtD(r.k)}` : fmtD(r.k)}: ${Math.round(r.v)} ${u}` })), { sel: barSel, onSel: k => { barSel = barSel === k ? null : k; renderWeekBars(); } });
    // крупная цифра: среднее за период, а если нажали на столбик, то этот день
    const sel = rows.find(r => r.k === barSel), q = sel || avg, any = sel ? sel.logged : full.length;
    $('#barsBig').innerHTML = !any ? '<b>Нет записей</b>' : m === 'mac' ? ['p:Белки', 'f:Жиры', 'c:Углеводы'].map(z => { const [a, b] = z.split(':'); return `<span class="mg"><b>${Math.round(q[a])}</b> г<small>${b}<br>норма ${s[a]}</small></span>`; }).join('')
      : `<b>${spc(q.v)}</b> ${u} <small>${sel && !sel.week ? '' : 'в среднем, '}норма ${spc(q.goal)}</small>`;
    $('#barsBig').classList.toggle('mac', m === 'mac' && !!any);
    $('#barsDetail').innerHTML = !sel ? 'Нажмите на столбик, и покажем день' : sel.week ? `<b>${fmtD(sel.k)} - ${fmtD(sel.k2)}</b> · записи ${sel.nLogged} из 7 дней`
      : `<b>${wd[sel.d.getDay()]}, ${fmtD(sel.k)}</b>${sel.logged ? ` · <a href="#" data-goday="${sel.k}">открыть день</a>` : ''}`;
    $('#barsDetail').querySelector('[data-goday]')?.addEventListener('click', e => { e.preventDefault(); selected = e.target.dataset.goday; showTab('today'); render(); });
    box.setAttribute('aria-label', `${BAR_META[m][0]} за ${n} дней`);
  }
  // где набираются калории: доля каждого приёма пищи за период
  function renderSplit(st) {
    const L = st.rows.filter(r => r.logged && (!r.today || r.kcal >= r.goal * 0.7)), by = Object.fromEntries(MEAL_TYPES.map(t => [t, 0])), card = $('#splitCard');
    for (const r of L) for (const m of db.days[r.k].meals) by[MEAL_TYPES.includes(m.type) ? m.type : mealType(new Date(m.time))] += mealTotals(m.items).kcal;
    const all = Object.values(by).reduce((a, v) => a + v, 0); card.hidden = L.length < 2 || !all; if (card.hidden) return;
    const top = MEAL_TYPES.reduce((a, t) => by[t] > by[a] ? t : a), pc = Math.round(by[top] / all * 100);
    $('#splitSub').textContent = `${{ 'Завтрак': 'На завтрак', 'Обед': 'На обед', 'Ужин': 'На ужин', 'Перекус': 'На перекусы' }[top]} приходится ${pc}% калорий`;
    HFCharts.split($('#mealSplit'), MEAL_TYPES.map(t => ({ name: t, v: by[t], top: t === top, text: `${spc(by[t] / L.length)} ккал` })));
  }
  // дни недели за 8 недель: в какие дни обычно выходит больше или меньше нормы
  function renderWeekdays() {
    const { rows } = periodStats(56), L = rows.filter(r => r.logged && !r.today), box = $('#wdBars'), txt = $('#wdText');
    box.hidden = L.length < 10; if (box.hidden) { txt.textContent = `Покажу, в какие дни вы едите больше нормы. Нужно 10 дней с записями, пока есть ${L.length}.`; return; }
    const names = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'], full = ['понедельникам', 'вторникам', 'средам', 'четвергам', 'пятницам', 'субботам', 'воскресеньям'];
    const D = names.map((name, i) => { const q = L.filter(r => (r.d.getDay() + 6) % 7 === i), v = q.length ? q.reduce((a, r) => a + r.kcal - r.goal, 0) / q.length : 0, g = q.length ? q.reduce((a, r) => a + r.goal, 0) / q.length : 1; return { name, i, v: Math.round(v / 10) * 10, over: v > g * 0.1, none: !q.length }; });
    const hi = D.reduce((a, r) => r.v > a.v ? r : a);
    txt.textContent = hi.over ? `По ${full[hi.i]} обычно на ${spc(hi.v)} ккал больше нормы` : hi.v > 0 ? 'Все дни близко к норме или ниже' : 'Во все дни вы укладываетесь в норму';
    HFCharts.around(box, D.map(r => ({ name: r.name, v: r.v, over: r.over, none: r.none, text: r.none ? '' : r.v ? sgn(r.v) : '0' })));
  }
  document.querySelectorAll('#barsMetric [data-m]').forEach(b => b.onclick = () => { barsM = b.dataset.m; renderWeekBars(); });

  // быстрая запись веса с главного экрана — без похода в профиль
  function openWeigh() {
    const kg = lastKg(), tw = db.weights.find(w => w.date === today());
    $('#wsInput').value = kg ? (+kg).toFixed(1) : '';
    const prev = db.weights.filter(w => w.date < today()).at(-1);
    $('#wsHint').textContent = tw ? `Сегодня уже записано ${kgS(tw.kg)} кг, можно поправить.` : prev ? `Прошлый раз: ${kgS(prev.kg)} кг, ${fmtD(prev.date).replace(/\.$/, '')}. Утром натощак цифры честнее.` : 'Утром, натощак, после туалета: так цифры честнее.';
    openDialog($('#weighSheet'), '#wsInput');
  }
  const bumpWs = d => { const v = (+String($('#wsInput').value).replace(',', '.') || lastKg() || 70) + d; $('#wsInput').value = (Math.round(v * 10) / 10).toFixed(1); };
  $('#wsMinus').onclick = () => bumpWs(-0.1); $('#wsPlus').onclick = () => bumpWs(0.1);
  $('#wsSave').onclick = () => {
    const v = +String($('#wsInput').value).replace(',', '.');
    if (!(v >= 30 && v <= 300)) { toast('Введите вес от 30 до 300 кг'); $('#wsInput').focus(); return; }
    const prev = db.weights.filter(w => w.date < today()).at(-1);
    logWeight(Math.round(v * 10) / 10, false); db.profile.weight = Math.round(v * 10) / 10; applyProfile(); save();
    closeDialog($('#weighSheet')); render();
    const d = prev ? Math.round((v - prev.kg) * 10) / 10 : 0;
    toast(prev && d ? `Записано: ${kgS(v)} кг (${d < 0 ? '−' : '+'}${kgS(Math.abs(d))} с ${fmtD(prev.date)}). Один день не показатель, смотрим тренд` : `Записано: ${kgS(v)} кг`);
  };
  $('#wdGo').onclick = openWeigh;
  $('#wdLater').onclick = () => { const d = new Date(); d.setDate(d.getDate() + 2); try { localStorage.setItem('hf.weighSkip', keyOf(d)); } catch {} $('#weighDue').hidden = true; toast('Напомню через пару дней'); };
  document.addEventListener('click', e => { if (e.target.closest('[data-weigh]')) { closeDialog($('#helloSheet')); openWeigh(); } });
  $('#gcFc').onclick = () => { showTab('profile'); $('#profTabs [data-ptab="progress"]')?.click(); setTimeout(() => $('.st-weight').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }), 60); };
  const gw = $('#gcWeigh');
  gw.addEventListener('click', e => { e.stopPropagation(); openWeigh(); });
  gw.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); openWeigh(); } });

  $('#shareMeal').onclick = async () => {
    if (!draft.editing && waitRerun()) return;
    const d = draft;
    // в ленту и друзьям — полное фото (1024 px); для блюда из дневника берём сохранённое, иначе миниатюру
    const image = d.image || (d.id ? await photos.get(d.id) : '') || d.thumb;
    // отправили другу или в профиль — блюдо сразу засчитывается в дневник
    window.HFSocial?.shareMeal({ name: $('#mealName').textContent, thumb: d.thumb, image, items: d.items.map(i => ({ ...i })), totals: mealTotals(d.items),
      onSent: () => draft === d && !sheet.hidden ? commitDraft(true) : null });
  };
  // мультипост «мой день»: все блюда дня с фото — каруселью в одной публикации
  $('#shareDay').onclick = async () => {
    const meals = day(selected).meals.filter((m, i, a) => m.thumb && a.findIndex(x => x.thumb === m.thumb) === i).sort((a, b) => a.time - b.time).slice(0, 10);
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
    r.onerror = e => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') toast('Нет доступа к микрофону. Можно надиктовать кнопкой 🎤 на клавиатуре'); else if (e.error === 'no-speech') toast('Ничего не услышал. Попробуйте ещё раз'); };
    r.onend = () => { if (rec === r) rec = null; onState?.(false); };
    try { r.start(); onState?.(true); } catch { rec = null; onState?.(false); }
  }
  const stopDictation = () => { try { rec?.stop(); } catch {} };
  const abortDictation = () => { const r = rec; if (!r) return; rec = null; try { r.abort(); } catch {} };   // без досылки результата
  const micState = btn => on => { btn.classList.toggle('on', on); btn.setAttribute('aria-pressed', String(on)); };
  $('#captionMic').onclick = () => dictate($('#caption'), { onState: on => { micState($('#captionMic'))(on); if (!on) $('#caption').dispatchEvent(new Event('input')); } });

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
    if (!SR) { vsState(false, 'В этом браузере нет распознавания речи. Нажмите 🎤 на клавиатуре и надиктуйте'); vsIn.focus(); return; }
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
      else if (e.error === 'no-speech') vsState(false, 'Ничего не услышал. Нажмите и говорите ещё раз'); };
    r.onend = () => { clearTimeout(V.kill); if (V.rec === r) { V.rec = null; if (V.on) vsState(false); } };
    try { r.start(); vsState(true); try { navigator.vibrate?.(12); } catch {} } catch { V.rec = null; vsState(false, 'Не удалось включить микрофон. Попробуйте ещё раз'); }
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
    try { if (!localStorage.getItem('hf.fabHint2')) setTimeout(() => { if (!stack.length && tab === 'today' && $('#onb')?.hidden !== false) { toast('Удерживайте камеру, и можно записать еду голосом'); localStorage.setItem('hf.fabHint2', '1'); } }, 2500); } catch {}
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
      if (e.target.closest('input, textarea, .stepper, .share-row, .chips')) { y0 = null; return; }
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

  window.HF = { statsOf, stepsOf, openWeigh, startAnalysis, dictate, abortDictation, openVoice, photos, media, get hydrated() { return hydratedP; }, goBack, closeOverlays, renderStats, get draft() { return draft; }, mealTitle: () => $('#mealName').textContent, setInert, get db() { return db; }, set db(v) { db = v; }, validDb, mergeDb, save, day, mealTotals, openDialog, closeDialog, toast, render, streakInfo, keyOf, today, showTab, loadImage, paintAvatar, actKcal, tween, goalInfo,
    canHello: () => !stack.length && tab === 'today' && !document.hidden && $('#onb')?.hidden !== false };

  /* ---------- day rollover ---------- */
  function rollDay() {
    const t = today();
    if (t !== lastToday) { if (selected === lastToday) selected = t; lastToday = t; return true; }
    return false;
  }
  setInterval(() => { if (rollDay()) render(); }, 60000);

  render();
  document.documentElement.classList.add('first-in'); setTimeout(() => document.documentElement.classList.remove('first-in'), 1400);
  // приветствие с огоньком: раз в день, когда дневник загружен; повторно — если приложение вернули на следующий день
  const greet = ms => setTimeout(() => HFFlame.daily(), ms);
  Promise.resolve(hydratedP).then(() => greet(900), () => greet(900));
  Promise.resolve(hydratedP).catch(() => {}).then(() => document.fonts?.load('700 40px Onest', 'Я1')).catch(() => {}).then(() => { HFMedals.later(3000); HFAlbum.badge(); HFAlbum.later(4500); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (rollDay()) render(); greet(500); } });
})();
