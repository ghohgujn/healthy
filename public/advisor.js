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

  // Фит — живой помощник: моргает, «думает» во время запроса, радуется ответу
  const MASCOT = `<svg class="fit" viewBox="0 0 64 64" aria-hidden="true"><path class="fit-leaf" d="M33 10c2-6 9-8 14-6-1 6-7 10-14 8z"/><path class="fit-stem" d="M32 14c0-3 1-5 2-6"/>
    <ellipse class="fit-body" cx="32" cy="38" rx="22" ry="21"/><ellipse class="fit-cheek" cx="19" cy="43" rx="4" ry="2.6"/><ellipse class="fit-cheek" cx="45" cy="43" rx="4" ry="2.6"/>
    <g class="fit-eyes"><ellipse cx="24" cy="35" rx="3.2" ry="4"/><ellipse cx="40" cy="35" rx="3.2" ry="4"/></g><path class="fit-mouth" d="M26 45q6 5 12 0"/></svg>`;
  const FIT_IMG = { idle: '/img/fit-idle.webp', think: '/img/fit-think.webp', happy: '/img/fit-happy.webp', sleep: '/img/fit-sleep.webp' };
  const fitPic = state => `<img class="fit fit-pic" src="${FIT_IMG[state]}" alt="" draggable="false" onerror="this.replaceWith(document.createRange().createContextualFragment(window.HFAdvisor.MASCOT))">`;
  // разговор за день: вопросы и ответы, чтобы Фит помнил контекст и можно было пролистать беседу
  const threadKey = scope => 'hf.advice.thread.' + scope;
  const getThread = scope => { try { const t = JSON.parse(localStorage.getItem(threadKey(scope)) || 'null'); return t && (scope === 'month' || t.day === HF.today()) ? t.list : []; } catch { return []; } };
  const pushThread = (scope, ask, r) => { const list = [...getThread(scope), { ask, r }].slice(-6); try { localStorage.setItem(threadKey(scope), JSON.stringify({ day: HF.today(), list })); } catch {} };
  // голос Фита — системный синтез речи
  let sayBtn = null;
  function speak(text, btn) {
    const ss = window.speechSynthesis; if (!ss) return;
    const was = sayBtn; ss.cancel(); was?.classList.remove('on'); sayBtn = null;
    if (was === btn) return;
    const u = new SpeechSynthesisUtterance(String(text).replace(/[\p{Extended_Pictographic}•]/gu, '').replace(/\n+/g, '. '));
    u.lang = 'ru-RU'; u.rate = 1.04; u.pitch = 1.08;
    const ru = ss.getVoices().filter(v => /^ru/i.test(v.lang)); u.voice = ru.find(v => /milena|katya|yandex|google/i.test(v.name)) || ru[0] || null;
    u.onend = u.onerror = () => { btn.classList.remove('on'); if (sayBtn === btn) sayBtn = null; };
    sayBtn = btn; btn.classList.add('on'); ss.speak(u);
  }
  const sayText = r => [r.summary, r.meal ? `На ${r.meal.when || 'следующий приём'}: ${r.meal.items.map(i => `${i.name}${i.grams ? ' ' + i.grams + ' грамм' : ''}`).join(', ')}` : '', ...r.tips.map(t => `${t.title ? t.title + '. ' : ''}${t.text}`)].filter(Boolean).join('\n');
  const QUICK = { today: ['Что съесть дальше?', 'Как добрать белок?', 'Хочу сладкое — можно?', 'Иду в кафе — что выбрать?'],
    month: ['Почему вес стоит?', 'Что мешает больше всего?', 'Как не срываться вечером?'] };
  function greeting(scope) {
    if (scope === 'month') return 'Посмотрю ваш месяц и найду, что даст больше всего результата.';
    const h = new Date().getHours(), k = HF.today(), t = totals(k), goal = db().settings.goal + HF.actKcal(k), left = r0(goal - t.kcal);
    const hi = h < 5 ? 'Доброй ночи' : h < 12 ? 'Доброе утро' : h < 18 ? 'Добрый день' : 'Добрый вечер';
    const n = dayOf(k)?.meals?.length || 0;
    if (!n) return `${hi}! Пока ничего не записано — подскажу, с чего начать день.`;
    if (left > 150) return `${hi}! Осталось ${left} ккал — помогу распределить, чтобы закрыть день в норме.`;
    if (left >= -150) return `${hi}! Вы почти точно в норме — отличный день 👏`;
    return `${hi}! Сегодня +${-left} ккал — без паники, подскажу, как сгладить.`;
  }
  const busy = { today: false, month: false };
  let lastAsk = { today: '', month: '' }, typedAt = { today: 0, month: 0 };

  async function load(scope, ask = '') {
    if (busy[scope]) return; busy[scope] = true; lastAsk[scope] = ask; paint(scope);
    try {
      const facts = scope === 'today' ? todayFacts() : monthFacts();
      const thread = getThread(scope).slice(-3).map(x => ({ q: x.ask, a: x.r.summary }));
      const r = await S().api('/api/advice', { method: 'POST', body: { scope, facts, ask, thread } });
      try { localStorage.setItem(cacheKey(scope), JSON.stringify({ sig: sig(scope), day: HF.today(), r })); } catch {}
      pushThread(scope, ask, r);
      typedAt[scope] = r.at;
    } catch (e) { HF.toast(e.message || 'Советник не ответил'); }
    busy[scope] = false; paint(scope);
  }
  // ответ «печатается»: сначала сводка по буквам, затем советы по одному
  function typeIn(box) {
    const sum = box.querySelector('.adv-sum'); if (!sum || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const full = sum.textContent; sum.textContent = ''; sum.classList.add('typing'); let i = 0;
    const tick = () => { i = Math.min(full.length, i + 2); sum.textContent = full.slice(0, i); if (i < full.length) setTimeout(tick, 14); else sum.classList.remove('typing'); };
    tick();
    box.querySelectorAll('.adv-meal, .adv-tips li, .adv-after').forEach((el, j) => { el.style.animationDelay = `${Math.min(1.6, full.length * 0.007) + j * 0.12}s`; el.classList.add('adv-in'); });
  }

  function paint(scope) {
    const box = $(scope === 'today' ? '#advToday' : '#advMonth'); if (!box) return;
    const me = S()?.me, c = getCache(scope), fresh = c && (scope === 'month' ? c.day === HF.today() || Date.now() - c.r.at < 3 * 864e5 : c.day === HF.today());
    const title = scope === 'today' ? 'Фит · советник' : 'Фит · разбор месяца';
    const h = new Date().getHours(), state = busy[scope] ? 'think' : fresh ? 'happy' : h >= 23 || h < 6 ? 'sleep' : 'idle';
    const head = `<div class="adv-head"><span class="adv-fit is-${state}">${fitPic(state)}</span><div><h2 class="h2">${title}</h2>
      <p class="sub">${busy[scope] ? 'думаю над вашими цифрами…' : fresh ? `ответил в ${hm(c.r.at)}` : 'персональный ИИ-нутрициолог'}</p></div>
      ${scope === 'today' && me ? '<button type="button" class="adv-chat" data-adv-chat aria-label="Открыть чат с Фитом"><svg aria-hidden="true"><use href="#i-chat"/></svg></button>' : ''}</div>`;
    const quick = q => `<div class="adv-quick">${QUICK[scope].map(x => `<button type="button" class="adv-q" data-ask="${esc(x)}">${esc(x)}</button>`).join('')}</div>
      <form class="adv-ask"><input class="input" maxlength="160" placeholder="${scope === 'today' ? 'Спросите своё: можно ли пиццу вечером?' : 'Спросите про свой месяц…'}" aria-label="Свой вопрос советнику" value="${esc(q || '')}"><button class="adv-mic" type="button" aria-label="Спросить голосом" aria-pressed="false"><svg><use href="#i-mic"/></svg></button><button class="adv-send" type="submit" aria-label="Спросить"><svg><use href="#i-send"/></svg></button></form>`;
    const bind = () => {
      box.querySelectorAll('[data-ask]').forEach(b => b.onclick = () => load(scope, b.dataset.ask));
      box.querySelector('[data-adv-go]')?.addEventListener('click', () => load(scope));
      const f = box.querySelector('.adv-ask'); if (f) f.onsubmit = e => { e.preventDefault(); const v = f.querySelector('input').value.trim(); if (v.length >= 3) load(scope, v); else f.querySelector('input').focus(); };
      // голосом: говорите — текст появляется в поле, замолчали — вопрос уходит сам
      const mic = box.querySelector('.adv-mic'), inp = f?.querySelector('input');
      if (mic) mic.onclick = () => HF.dictate?.(inp, { onState: on => { mic.classList.toggle('on', on); mic.setAttribute('aria-pressed', String(on)); f.classList.toggle('dictating', on);
        inp.placeholder = on ? 'Говорите — я слушаю…' : (scope === 'today' ? 'Спросите своё: можно ли пиццу вечером?' : 'Спросите про свой месяц…');
        if (!on && inp.value.trim().length >= 3) load(scope, inp.value.trim()); } });
      box.querySelectorAll('[data-say]').forEach(b => { const x = getThread(scope)[+b.dataset.say] || (c && { r: c.r }); b.onclick = () => x && speak(sayText(x.r), b); });
      box.querySelector('[data-adv-chat]')?.addEventListener('click', () => S()?.route?.('/?fit=1'));
    };
    if (!me) { box.innerHTML = head + `<p class="adv-bubble">${esc(greeting(scope))}</p><button class="btn btn-ghost btn-sm adv-btn" data-adv-login>Войти, чтобы спросить</button>`; box.querySelector('[data-adv-login]').onclick = () => HF.showTab('chats'); return; }
    if (busy[scope]) {
      box.innerHTML = head + (lastAsk[scope] ? `<p class="adv-you">${esc(lastAsk[scope])}</p>` : '') + `<div class="adv-bubble adv-typing" role="status"><i></i><i></i><i></i><span class="sr-only">Думаю…</span></div>`; return;
    }
    if (!fresh) {
      const empty = scope === 'month' && [...Array(30)].filter((_, i) => dayOf(keyBack(i))?.meals?.length).length < 3;
      box.innerHTML = head + `<p class="adv-bubble">${esc(empty ? 'Запишите еду хотя бы за 3 дня — тогда разбор будет по делу. А пока можно спросить что угодно про питание.' : greeting(scope))}</p>
        <button class="btn btn-primary adv-btn" data-adv-go>${scope === 'today' ? 'Дай совет на сегодня' : 'Разобрать месяц'}</button>` + quick('');
      bind(); return;
    }
    const r = c.r, changed = c.sig !== sig(scope);
    const th = getThread(scope), older = th.length && th.at(-1).r.at === r.at ? th.slice(-3, -1) : [];
    const past = older.map(x => `${x.ask ? `<p class="adv-you adv-old">${esc(x.ask)}</p>` : ''}<p class="adv-bubble adv-old">${esc(x.r.summary)}</p>`).join('');
    const sayI = th.length && th.at(-1).r.at === r.at ? th.length - 1 : -1;
    box.innerHTML = head + past + (r.ask ? `<p class="adv-you">${esc(r.ask)}</p>` : '') + `<p class="adv-bubble adv-sum">${esc(r.summary)}</p>
      ${window.speechSynthesis ? `<button type="button" class="msg-say adv-say" data-say="${sayI}" aria-label="Прослушать ответ Фита"><svg aria-hidden="true"><use href="#i-sound"/></svg><span>Прослушать</span></button>` : ''}
      ${r.meal ? `<div class="adv-meal"><p class="adv-meal-h">🍽 На ${esc(r.meal.when || 'следующий приём')}${r.meal.kcal ? ` · ≈${r.meal.kcal} ккал${r.meal.p ? `, ${r.meal.p} г белка` : ''}` : ''}</p>
        <ul>${r.meal.items.map(i => `<li><span>${esc(i.name)}</span><b>${i.grams ? i.grams + ' г' : ''}</b></li>`).join('')}</ul></div>` : ''}
      <ol class="adv-tips">${r.tips.map(t => `<li>${t.title ? `<b>${esc(t.title)}</b>` : ''}<p>${esc(t.text)}</p></li>`).join('')}</ol>
      <div class="adv-after">${changed ? `<button class="btn btn-primary btn-sm adv-btn" data-adv-go>Обновить — в дневнике новые записи</button>` : ''}${quick('')}</div>`;
    bind();
    if (typedAt[scope] === r.at) { typedAt[scope] = 0; typeIn(box); }
  }

  window.HFAdvisor = { render: () => paint('today'), renderMonth: () => paint('month'), todayFacts, monthFacts, MASCOT };
})();
