/* Огонёк серии: чем дольше держитесь, тем он сильнее и другого цвета. Здесь ступени, окно огонька и приветствие. */
window.HFFlame = (() => {
  const TIERS = [
    { from: 1, name: 'Искра', c: ['#e9a13b', '#f6c667', '#fdebc0'], t: 'Начало положено, главное не дать ей погаснуть.' },
    { from: 3, name: 'Огонёк', c: ['#ee7623', '#fba540', '#fee09a'], t: 'Три дня подряд, это уже не случайность.' },
    { from: 7, name: 'Пламя', c: ['#e2432a', '#fb7d36', '#ffd584'], t: 'Целая неделя. Привычка начала схватываться.' },
    { from: 14, name: 'Жар', c: ['#d3235f', '#ff6458', '#ffc7a6'], t: 'Две недели. Большинство бросает раньше.' },
    { from: 30, name: 'Синее пламя', c: ['#2a63e0', '#58a8ff', '#d9eeff'], t: 'Синий огонь самый горячий. Месяц без срыва!' },
    { from: 60, name: 'Фиолетовое пламя', c: ['#6f36e2', '#ac7bff', '#eadfff'], t: 'Два месяца. Это уже ваш образ жизни.' },
    { from: 100, name: 'Золотое пламя', c: ['#b57b0c', '#efbd3a', '#fff4cb'], t: 'Сто дней. Таких людей единицы.' },
    { from: 200, name: 'Изумрудное пламя', c: ['#0b8a5e', '#3ed298', '#d8ffeb'], t: 'Двести дней. Вас уже не остановить.' },
    { from: 365, name: 'Космическое пламя', c: ['#5636cf', '#d052dd', '#a4f0ff'], t: 'Год. Выше огня не бывает.' },
  ];
  const plural = (n, a, b, c) => { const m = n % 10, h = n % 100; return m === 1 && h !== 11 ? a : m >= 2 && m <= 4 && (h < 12 || h > 14) ? b : c; };
  const days = n => `${n} ${plural(n, 'день', 'дня', 'дней')}`;
  const level = n => { let i = -1; TIERS.forEach((t, j) => { if (n >= t.from) i = j; }); return i; };
  const range = i => TIERS[i + 1] ? `${TIERS[i].from}-${days(TIERS[i + 1].from - 1)}` : `от ${days(TIERS[i].from)}`;

  // пламя рисует gl.js: одно тело, без отдельных лепестков
  const flame = (n, { live = true, cls = '', big = false } = {}) => `<hf-fire class="hf-flame ${cls}" tier="${level(n)}" ${live ? 'live' : ''} ${big ? 'big' : ''}></hf-fire>`;

  const $ = s => document.querySelector(s);
  const pct = (a, b) => Math.round(Math.max(0, Math.min(1, a / b)) * 100);
  function open() {
    const s = HF.streakInfo(), i = level(s.count), t = TIERS[i], next = TIERS[i + 1], base = t ? t.from : 0, box = $('#flameBody');
    $('#flameTitle').textContent = s.count ? 'Ваш огонёк' : 'Огонёк пока не горит';
    box.innerHTML = `<div class="fl-hero">${flame(s.count, { big: true, cls: 'fl-big' })}<p class="fl-num"><b>${s.count}</b> ${plural(s.count, 'день', 'дня', 'дней')} подряд</p>
        <p class="fl-name" ${t ? `style="--fc:${t.c[0]};--fl:${t.c[1]}"` : ''}>${t ? t.name : 'Погас'}</p>
        <p class="sub">${t ? t.t : 'Запишите любую еду, и он загорится.'} ${s.count && !s.todayDone ? '<b>Сегодня ещё не засчитан: запишите еду до полуночи.</b>' : ''}</p></div>
      ${next ? `<div class="fl-next"><div class="fl-row"><span>${flame(next.from, { live: false })}<span>До ступени «${next.name}»</span></span><b>${days(next.from - s.count)}</b></div><span class="fl-track"><i style="width:${Math.max(4, pct(s.count - base, next.from - base))}%;background:${(t || next).c[1]}"></i></span></div>` : ''}
      <h3 class="h3">Как он растёт</h3>
      <ol class="fl-list">${TIERS.map((x, j) => `<li class="${j === i ? 'now' : ''} ${j > i ? 'lock' : ''}">${flame(x.from, { live: j === i })}<span><b>${x.name}</b><small>${range(j)}</small></span><em>${j === i ? 'сейчас' : s.best >= x.from ? 'был' : ''}</em></li>`).join('')}</ol>
      <button type="button" class="fl-all" data-medals><span>${HFMedals.el('s30', s.best >= 30)}${HFMedals.el('s180', s.best >= 180)}${HFMedals.el('s365', s.best >= 365)}</span><span><b>Медали</b><small>За месяцы подряд и другие достижения</small></span><svg aria-hidden="true"><use href="#i-chev"/></svg></button>
      <p class="sub fl-rule">День засчитан, если записан хотя бы один приём пищи. За каждые 7 дней даётся заморозка: она сама закроет один пропуск. ${s.freezes ? `Сейчас в запасе: ${s.freezes}.` : ''}</p>`;
    HF.openDialog($('#flameSheet'));
  }
  /* приветствие: раз в день при входе и сразу, когда открылась новая ступень или медаль */
  const KEY = 'hf.hello';
  // подбадриваем каждый день по-новому; слова зависят от серии и от того, сколько пройдено до цели
  const CHEER = ['Вы молодец! Огонь горит, цель всё ближе.', 'Каждый день огня приближает вас к цели.', 'Ещё один день, и вы сильнее, чем вчера.', 'Вы держитесь. Это и есть результат.', 'Маленький шаг сегодня, большая перемена потом.', 'Огонь держится на вас. Продолжаем!', 'Вы уже дальше, чем те, кто не начал.'];
  function hello(why, id) {
    const s = HF.streakInfo(), md = why === 'medal'; if ((!s.count && !md) || !HF.canHello()) return false;
    const t = TIERS[Math.max(0, level(s.count))], next = TIERS[level(s.count) + 1], g = HF.goalInfo(), left = next ? next.from - s.count : 0;
    const say = md ? `Новая медаль: ${HFMedals.name(id)}` : why === 'tier' ? `Новый огонёк: ${t.name.toLowerCase()}` : CHEER[Math.floor(Date.now() / 864e5) % CHEER.length];
    const sub = md ? 'Она уже в вашем профиле. Покрутите её пальцем' : s.todayDone ? (next ? `Сегодня засчитан. Ещё ${days(left)}, и откроется «${next.name}»` : 'Сегодня засчитан') : `Запишите еду сегодня, и будет ${days(s.count + 1)}`;
    const togo = [g.left ? `осталось ${g.left} кг` : '', g.when].filter(Boolean).join(', ');
    $('#helloBody').innerHTML = `<div class="hl-fire ${md ? 'hl-medal' : ''}" style="--fc:${t.c[1]}">${md ? HFMedals.el(id, true, 'hi spin') : flame(s.count, { big: true })}</div>
      ${md ? '' : `<p class="hl-num"><b id="helloNum">0</b><span>${plural(s.count, 'день', 'дня', 'дней')} подряд</span></p>`}<p class="hl-say">${say}</p><p class="hl-next">${sub}</p>
      ${g.purpose ? `<div class="hl-goal"><small>Вы идёте к цели</small><b></b>${g.pct !== null ? `<span class="hl-path" style="--go:${Math.max(4, Math.min(94, g.pct))}%"><i></i><u>${flame(Math.max(1, s.count))}</u><s></s></span>` : ''}<span>${g.pct !== null ? `Пройдено ${g.pct}%${togo ? `, ${togo}` : ''}` : togo}</span></div>` : ''}
      ${!md && g.weigh ? `<button type="button" class="btn btn-ghost hl-weigh" data-weigh><svg aria-hidden="true"><use href="#i-scales"/></svg>${g.weigh}</button>` : ''}`;
    if (g.purpose) $('#helloBody .hl-goal b').textContent = g.purpose;
    HF.openDialog($('#helloSheet'), '#helloGo'); if (!md) HF.tween($('#helloNum'), s.count, 1100);
    try { localStorage.setItem(KEY, HF.today()); } catch {}
    return true;
  }
  function daily() { let d = ''; try { d = localStorage.getItem(KEY) || ''; } catch {} if (d !== HF.today()) hello(); }
  document.addEventListener('click', e => { if (e.target.closest('[data-flame]')) open(); });
  return { TIERS, level, flame, open, hello, daily, days };
})();
