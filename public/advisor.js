// Healthy Fit — ИИ-советник по питанию: «Что дальше сегодня» на главном экране и «Разбор месяца» в «Прогрессе».
// Цифры считаем здесь, по всему дневнику (сервер видит только последние дни), и отправляем модели компактной сводкой.
// Совет кэшируется: показываем последний, а «Обновить» предлагаем, когда в дневнике что-то изменилось.
(() => {
  'use strict';
  const HF = window.HF; if (!HF) return;
  const $ = s => document.querySelector(s);
  const S = () => window.HFSocial;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const r5 = n => Math.round((+n || 0) / 5) * 5, r0 = n => Math.round(+n || 0);
  const hm = t => { const d = new Date(t); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  const WD = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
  const SWEET_DRINK = /кола|cola|пепси|лимонад|сок|нектар|энергетик|газировк|холодный чай|морс|компот|смузи|молочный коктейль|латте|капучино|раф|фраппучино/i;
  const ALCO = /пив|вин[оаеу]|водк|коньяк|виски|ром\b|джин|текил|ликёр|ликер|шампан|игрист|сидр|коктейл/i;

  const db = () => HF.db;
  const keyBack = n => { const d = new Date(); return HF.keyOf(new Date(d.getFullYear(), d.getMonth(), d.getDate() - n)); };
  const dayOf = k => db().days[k];
  const totals = k => { const d = dayOf(k); return d ? d.meals.reduce((a, m) => { const t = HF.mealTotals(m.items); for (const x in a) a[x] += t[x] || 0; return a; }, { kcal: 0, p: 0, f: 0, c: 0 }) : { kcal: 0, p: 0, f: 0, c: 0 }; };
  const itemsOf = m => (m.items || []).map(i => ({ name: i.name, g: r0(i.grams), kcal: r0(i.grams * i.kcal_100 / 100), p: r0(i.grams * i.p_100 / 100) }));

  function profileFacts() {
    const p = db().profile, s = db().settings, w = db().weights;
    return { sex: p.sex === 'f' ? 'female' : 'male', age: p.age, height: p.height, weight: w.at(-1)?.kg || p.weight, target: p.target || null,
      goal_type: p.goal, purpose: p.purpose || null, goal_date: p.goalDate || null,
      norm: { kcal: s.goal, p: s.p, f: s.f, c: s.c, water_ml: s.waterGoal } };
  }
  // что человек обычно ест — чтобы советник предлагал его же продукты с его же порциями
  function frequentFoods(days = 30) {
    const m = new Map();
    for (let i = 0; i < days; i++) for (const meal of dayOf(keyBack(i))?.meals || []) for (const it of meal.items || []) {
      const k = String(it.name || '').toLowerCase().trim(); if (!k) continue;
      const e = m.get(k) || { name: it.name, n: 0, g: 0, kcal_100: it.kcal_100, p_100: it.p_100 };
      e.n++; e.g += +it.grams || 0; m.set(k, e);
    }
    return [...m.values()].sort((a, b) => b.n - a.n).slice(0, 15)
      .map(e => ({ name: e.name, times: e.n, usual_g: r5(e.g / e.n), kcal_100: r0(e.kcal_100), p_100: Math.round(e.p_100 * 10) / 10 }));
  }
  function todayFacts() {
    const k = HF.today(), t = totals(k), d = dayOf(k), goal = db().settings.goal + HF.actKcal(k), s = db().settings;
    return { scope: 'today', now: hm(Date.now()), weekday: WD[new Date().getDay()], profile: profileFacts(),
      day_goal_kcal_with_activity: goal, activity_kcal: HF.actKcal(k),
      eaten: { kcal: r0(t.kcal), p: r0(t.p), f: r0(t.f), c: r0(t.c) },
      left: { kcal: r0(goal - t.kcal), p: r0(s.p - t.p), f: r0(s.f - t.f), c: r0(s.c - t.c) },
      water_ml: d?.water || 0,
      meals: (d?.meals || []).map(m => ({ time: hm(m.time), type: m.type, items: itemsOf(m) })),
      yesterday: (() => { const y = keyBack(1), ty = totals(y); return dayOf(y)?.meals?.length ? { kcal: r0(ty.kcal), p: r0(ty.p), goal: db().settings.goal + HF.actKcal(y) } : null; })(),
      frequent_foods: frequentFoods() };
  }
  function monthFacts() {
    const s = db().settings, days = [], src = new Map();
    let lateKcal = 0, allKcal = 0, sweet = 0, alco = 0;
    for (let i = 29; i >= 0; i--) {
      const k = keyBack(i), d = dayOf(k); if (!d?.meals?.length) { days.push({ date: k, wd: WD[new Date(k + 'T12:00').getDay()], logged: false }); continue; }
      const t = totals(k), goal = s.goal + HF.actKcal(k), times = d.meals.map(m => m.time).sort((a, b) => a - b);
      for (const m of d.meals) for (const it of m.items || []) {
        const kc = (+it.grams || 0) * (+it.kcal_100 || 0) / 100, nm = String(it.name || '').toLowerCase();
        allKcal += kc; if (new Date(m.time).getHours() >= 21) lateKcal += kc;
        if (ALCO.test(nm)) alco += kc; else if (it.role === 'drink' && SWEET_DRINK.test(nm)) sweet += kc;
        const e = src.get(nm) || { name: it.name, kcal: 0, n: 0 }; e.kcal += kc; e.n++; src.set(nm, e);
      }
      days.push({ date: k, wd: WD[new Date(k + 'T12:00').getDay()], logged: true, kcal: r0(t.kcal), goal, p: r0(t.p), f: r0(t.f), c: r0(t.c),
        meals: d.meals.length, first: hm(times[0]), last: hm(times.at(-1)), water: d.water || 0, act: HF.actKcal(k) });
    }
    const L = days.filter(d => d.logged), full = L.filter(d => d.meals >= 2);
    const avg = (a, f) => a.length ? r0(a.reduce((x, d) => x + f(d), 0) / a.length) : null;
    const wk = full.filter(d => d.wd === 'сб' || d.wd === 'вс'), wdays = full.filter(d => !(d.wd === 'сб' || d.wd === 'вс'));
    const w = db().weights.filter(x => x.date >= keyBack(45));
    const balance = full.reduce((x, d) => x + d.kcal - d.goal, 0);
    return { scope: 'month', profile: profileFacts(), days,
      summary: { logged_days: L.length, full_days: full.length, in_norm_days: full.filter(d => Math.abs(d.kcal - d.goal) <= d.goal * 0.1).length,
        avg_kcal: avg(full, d => d.kcal), avg_goal: avg(full, d => d.goal), avg_protein_g: avg(full, d => d.p), protein_norm_g: s.p,
        avg_kcal_weekend: avg(wk, d => d.kcal), avg_kcal_weekdays: avg(wdays, d => d.kcal),
        late_kcal_share_pct: allKcal ? r0(lateKcal / allKcal * 100) : 0, sweet_drinks_kcal: r0(sweet), alcohol_kcal: r0(alco),
        avg_water_ml: avg(L, d => d.water), balance_kcal: r0(balance), balance_as_kg: Math.round(balance / 7700 * 10) / 10 },
      top_sources: [...src.values()].sort((a, b) => b.kcal - a.kcal).slice(0, 8).map(e => ({ name: e.name, kcal: r0(e.kcal), share_pct: allKcal ? r0(e.kcal / allKcal * 100) : 0, times: e.n })),
      weights: w.map(x => ({ date: x.date, kg: x.kg })), frequent_foods: frequentFoods() };
  }
  // «подпись» данных: изменилась — показываем «Обновить»
  const sig = scope => scope === 'today' ? (() => { const k = HF.today(), t = totals(k); return `${k}|${dayOf(k)?.meals?.length || 0}|${r0(t.kcal)}|${dayOf(k)?.water || 0}`; })()
    : `${keyBack(0)}|${[...Array(30)].reduce((a, _, i) => a + (dayOf(keyBack(i))?.meals?.length || 0), 0)}`;
  const cacheKey = scope => 'hf.advice.' + scope;
  const getCache = scope => { try { return JSON.parse(localStorage.getItem(cacheKey(scope)) || 'null'); } catch { return null; } };
  const busy = { today: false, month: false };

  async function load(scope) {
    if (busy[scope]) return; busy[scope] = true; paint(scope);
    try {
      const facts = scope === 'today' ? todayFacts() : monthFacts();
      const r = await S().api('/api/advice', { method: 'POST', body: { scope, facts } });
      try { localStorage.setItem(cacheKey(scope), JSON.stringify({ sig: sig(scope), day: HF.today(), r })); } catch {}
    } catch (e) { HF.toast(e.message || 'Советник не ответил'); }
    busy[scope] = false; paint(scope);
  }

  function paint(scope) {
    const box = $(scope === 'today' ? '#advToday' : '#advMonth'); if (!box) return;
    const me = S()?.me, c = getCache(scope), fresh = c && (scope === 'month' ? c.day === HF.today() || Date.now() - c.r.at < 3 * 864e5 : c.day === HF.today());
    const title = scope === 'today' ? 'Советник на сегодня' : 'Разбор месяца';
    const head = `<div class="adv-head"><span class="adv-ico" aria-hidden="true">✨</span><div><h2 class="h2">${title}</h2>
      <p class="sub">${fresh ? `ИИ · ${hm(c.r.at)}${c.day !== HF.today() ? ` · ${new Date(c.r.at).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })}` : ''}` : scope === 'today' ? 'Что съесть дальше, чтобы закрыть день в норме' : 'Что мешает результату и что изменить в первую очередь'}</p></div></div>`;
    if (!me) { box.innerHTML = head + `<button class="btn btn-ghost btn-sm adv-btn" data-adv-login>Войти, чтобы получить совет</button>`; box.querySelector('[data-adv-login]').onclick = () => HF.showTab('chats'); return; }
    if (busy[scope]) { box.innerHTML = head + `<div class="adv-load" role="status"><i></i><i></i><i></i><span>Смотрю ваш ${scope === 'today' ? 'день' : 'месяц'}…</span></div>`; return; }
    if (!fresh) {
      const empty = scope === 'today' ? false : [...Array(30)].filter((_, i) => dayOf(keyBack(i))?.meals?.length).length < 3;
      box.innerHTML = head + (empty ? `<p class="sub adv-note">Запишите еду хотя бы за 3 дня — тогда разбор будет по делу.</p>` : '') +
        `<button class="btn btn-primary adv-btn" data-adv-go>${scope === 'today' ? 'Получить совет' : 'Разобрать месяц'}</button>`;
      box.querySelector('[data-adv-go]').onclick = () => load(scope); return;
    }
    const r = c.r, changed = c.sig !== sig(scope);
    box.innerHTML = head + `<p class="adv-sum">${esc(r.summary)}</p>
      ${r.meal ? `<div class="adv-meal"><p class="adv-meal-h">🍽 На ${esc(r.meal.when || 'следующий приём')}${r.meal.kcal ? ` · ≈${r.meal.kcal} ккал${r.meal.p ? `, ${r.meal.p} г белка` : ''}` : ''}</p>
        <ul>${r.meal.items.map(i => `<li><span>${esc(i.name)}</span><b>${i.grams ? i.grams + ' г' : ''}</b></li>`).join('')}</ul></div>` : ''}
      <ol class="adv-tips">${r.tips.map(t => `<li>${t.title ? `<b>${esc(t.title)}</b>` : ''}<p>${esc(t.text)}</p></li>`).join('')}</ol>
      <button class="btn ${changed ? 'btn-primary' : 'btn-ghost'} btn-sm adv-btn" data-adv-go>${changed ? 'Обновить — в дневнике новые записи' : 'Обновить совет'}</button>`;
    box.querySelector('[data-adv-go]').onclick = () => load(scope);
  }

  window.HFAdvisor = { render: () => paint('today'), renderMonth: () => paint('month'), todayFacts, monthFacts };
})();
