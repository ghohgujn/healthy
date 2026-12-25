/* Огонёк серии: чем дольше держитесь, тем он сильнее и другого цвета. Медали — за месяцы без срыва.
   Рисунок один (три слоя пламени), ступень меняет цвет, «языки» по бокам, искры и ореол. */
window.HFFlame = (() => {
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const TIERS = [
    { from: 1, name: 'Искра', c: ['#e9a13b', '#f6c667', '#fdebc0'], t: 'Начало положено — главное не дать ей погаснуть.' },
    { from: 3, name: 'Огонёк', c: ['#ee7623', '#fba540', '#fee09a'], t: 'Три дня подряд — это уже не случайность.' },
    { from: 7, name: 'Пламя', c: ['#e2432a', '#fb7d36', '#ffd584'], t: 'Целая неделя. Привычка начала схватываться.' },
    { from: 14, name: 'Жар', c: ['#d3235f', '#ff6458', '#ffc7a6'], t: 'Две недели — большинство бросает раньше.' },
    { from: 30, name: 'Синее пламя', c: ['#2a63e0', '#58a8ff', '#d9eeff'], t: 'Синий огонь самый горячий. Месяц без срыва!' },
    { from: 60, name: 'Фиолетовое пламя', c: ['#6f36e2', '#ac7bff', '#eadfff'], t: 'Два месяца. Это уже ваш образ жизни.' },
    { from: 100, name: 'Золотое пламя', c: ['#b57b0c', '#efbd3a', '#fff4cb'], t: 'Сто дней. Таких людей единицы.' },
    { from: 200, name: 'Изумрудное пламя', c: ['#0b8a5e', '#3ed298', '#d8ffeb'], t: 'Двести дней. Вас уже не остановить.' },
    { from: 365, name: 'Космическое пламя', c: ['#5636cf', '#d052dd', '#a4f0ff'], t: 'Год. Выше огня не бывает.' },
  ];
  const MEDALS = [
    { days: 30, n: '1', name: 'Первый месяц', c: ['#2a63e0', '#bcd9ff'] }, { days: 60, n: '2', name: 'Два месяца', c: ['#6f36e2', '#ddcbff'] },
    { days: 90, n: '3', name: 'Три месяца', c: ['#c2255c', '#ffc6d8'] }, { days: 180, n: '6', name: 'Полгода', c: ['#0b8a5e', '#b6f1d6'] },
    { days: 270, n: '9', name: 'Девять месяцев', c: ['#c4571a', '#ffd3b0'] }, { days: 365, n: '12', name: 'Год', c: ['#a06c05', '#ffe49a'] },
  ];
  const plural = (n, a, b, c) => { const m = n % 10, h = n % 100; return m === 1 && h !== 11 ? a : m >= 2 && m <= 4 && (h < 12 || h > 14) ? b : c; };
  const days = n => `${n} ${plural(n, 'день', 'дня', 'дней')}`;
  const level = n => { let i = -1; TIERS.forEach((t, j) => { if (n >= t.from) i = j; }); return i; };
  const range = i => TIERS[i + 1] ? `${TIERS[i].from}–${days(TIERS[i + 1].from - 1)}` : `от ${days(TIERS[i].from)}`;

  // у каждого слоя три позы с одинаковым набором команд — между ними браузер переливает форму
  const OUT = ['M32 3C34 16 51 23 51 43C51 56 43 65 32 65C21 65 13 56 13 43C13 33 19 28 21 19C25 23 27 27 27 31C31 24 33 14 32 3Z',
    'M36 5C35 18 52 25 50 44C49 57 43 65 32 65C21 65 13 57 14 44C14 34 17 30 18 21C23 24 26 28 27 32C32 26 36 16 36 5Z',
    'M29 4C33 17 49 22 51 42C52 56 43 65 32 65C21 65 12 56 13 42C14 32 21 27 24 18C26 23 27 27 27 31C30 25 31 15 29 4Z'];
  const MID = ['M32 25C34 34 43 38 43 49C43 58 38 63 32 63C26 63 21 58 21 49C21 41 30 36 32 25Z', 'M34 26C34 35 43 40 42 50C41 58 38 63 32 63C26 63 21 58 22 50C22 42 32 37 34 26Z', 'M30 25C34 34 42 37 43 48C44 58 38 63 32 63C26 63 20 58 21 48C22 41 29 36 30 25Z'];
  const CORE = ['M32 43C33 47 38 49 38 55C38 60 35 62 32 62C29 62 26 60 26 55C26 50 31 48 32 43Z', 'M33 42C33 47 38 50 37 55C37 60 35 62 32 62C29 62 26 60 27 55C27 50 32 48 33 42Z', 'M31 43C33 47 37 49 38 55C38 60 35 62 32 62C29 62 26 60 26 55C26 51 30 48 31 43Z'];
  const EASE = 'calcMode="spline" keyTimes="0;.33;.66;1" keySplines=".45 0 .55 1;.45 0 .55 1;.45 0 .55 1"';
  const layer = (P, fill, dur, live) => `<path d="${P[0]}" fill="${fill}">${live ? `<animate attributeName="d" values="${P[0]};${P[1]};${P[2]};${P[0]}" dur="${dur}s" repeatCount="indefinite" ${EASE}/>` : ''}</path>`;
  const tongue = (x, y, k, fill, dur, live) => `<path transform="translate(${x} ${y}) scale(${k})" fill="${fill}" d="M0 0C1 6 8 9 8 17C8 23 4 26 0 26C-4 26 -8 23 -8 17C-8 11 -1 7 0 0Z">${live ? `<animateTransform attributeName="transform" type="scale" additive="sum" values="1 1;.86 1.14;1.06 .92;1 1" dur="${dur}s" repeatCount="indefinite" ${EASE}/>` : ''}</path>`;
  function svg(n, { live = true, cls = '', big = false } = {}) {
    const i = level(n), on = i >= 0, c = on ? TIERS[i].c : ['var(--color-rule-strong)', 'var(--color-paper-3)', 'var(--color-card)'];
    live = live && on && !calm.matches;
    let extra = '', back = '';
    if (big && on) {
      if (i >= 4) back += `<circle cx="32" cy="42" r="30" fill="none" stroke="${c[1]}" stroke-width="1.2" stroke-dasharray="3 7" stroke-linecap="round" opacity=".7">${live ? '<animateTransform attributeName="transform" type="rotate" from="0 32 42" to="360 32 42" dur="24s" repeatCount="indefinite"/>' : ''}</circle>`;
      if (live) for (let k = 0; k < 3 + i; k++) { const x = 14 + (k * 23) % 38, d = 1.7 + (k * 7 % 5) * 0.28;
        extra += `<circle cx="${x}" cy="40" r="${k % 3 ? 1.1 : 1.7}" fill="${c[k % 2 + 1 - (k % 2)]}" opacity="0"><animate attributeName="cy" values="44;${-2 - (k * 5) % 9}" dur="${d}s" begin="${(k * 0.37).toFixed(2)}s" repeatCount="indefinite"/><animate attributeName="cx" values="${x};${x + (k % 2 ? 4 : -4)};${x}" dur="${d}s" begin="${(k * 0.37).toFixed(2)}s" repeatCount="indefinite"/><animate attributeName="opacity" values="0;.95;0" dur="${d}s" begin="${(k * 0.37).toFixed(2)}s" repeatCount="indefinite"/></circle>`; }
    }
    if (i >= 2) back += tongue(16, 37, 1.02, c[1], 1.3, live) + tongue(48, 39, 0.95, c[1], 1.5, live);
    return `<svg class="hf-flame ${cls}" viewBox="${big ? '-4 -6 72 82' : '4 0 56 68'}" aria-hidden="true">${back}${layer(OUT, c[0], 1.9, live)}${layer(MID, c[1], 1.5, live)}${layer(CORE, c[2], 1.2, live)}${extra}</svg>`;
  }

  /* медаль: форма усложняется с рангом, по ней изредка проходит свет */
  const poly = (n, r, r2, off = -90) => Array.from({ length: r2 ? n * 2 : n }, (_, i) => { const a = (off + i * 360 / (r2 ? n * 2 : n)) * Math.PI / 180, q = r2 && i % 2 ? r2 : r; return `${(32 + q * Math.cos(a)).toFixed(1)},${(32 + q * Math.sin(a)).toFixed(1)}`; }).join(' ');
  const SHAPE = [() => '<circle cx="32" cy="32" r="28"/>', () => `<polygon points="${poly(8, 29, 0, -67.5)}"/>`, () => `<polygon points="${poly(6, 30)}"/>`, () => `<polygon points="${poly(10, 30, 25)}"/>`, () => `<polygon points="${poly(12, 30, 24)}"/>`, () => `<polygon points="${poly(16, 31, 25)}"/>`];
  let uid = 0;
  function medal(i, got, live = true) {
    const m = MEDALS[i], id = `md${++uid}`, sh = SHAPE[i](), a = got ? m.c[0] : 'var(--color-paper-3)', b = got ? m.c[1] : 'var(--color-paper-2)', ink = got ? m.c[0] : 'var(--color-muted)';
    return `<svg class="hf-medal" viewBox="0 0 64 64" aria-hidden="true"><defs><clipPath id="${id}">${sh}</clipPath></defs><g fill="${a}" stroke="${a}" stroke-width="2" stroke-linejoin="round">${sh}</g>
      <circle cx="32" cy="32" r="20.5" fill="${b}"/><circle cx="32" cy="32" r="17.5" fill="none" stroke="${ink}" stroke-width="1" stroke-dasharray="1 3.2" stroke-linecap="round" opacity=".6"/>
      <text x="32" y="35" text-anchor="middle" font-size="19" font-weight="600" fill="${ink}" letter-spacing="-.8">${m.n}</text><text x="32" y="43.500" text-anchor="middle" font-size="6.400" font-weight="500" fill="${ink}">мес</text>
      ${got && live && !calm.matches ? `<g clip-path="url(#${id})"><rect x="-30" y="-10" width="13" height="90" fill="#fff" opacity=".42" transform="rotate(24)"><animate attributeName="x" values="-30;96;96" keyTimes="0;.22;1" dur="${4.5 + i * 0.6}s" repeatCount="indefinite"/></rect></g>` : ''}</svg>`;
  }
  const earned = best => MEDALS.filter(m => best >= m.days).length;
  // ряд медалей в профиле: полученные и следующая — серая, с обратным отсчётом
  function medalRow(best, count, own) {
    const n = earned(best), next = MEDALS[n];
    if (!own && !n) return '';
    const left = next ? next.days - count : 0;
    return `<div class="medals">${MEDALS.slice(0, n).map((m, i) => `<button type="button" class="md" data-medal="${i}" aria-label="Медаль «${m.name}»">${medal(i, true)}</button>`).join('')}${
      own && next ? `<button type="button" class="md md-next" data-medal="${n}" aria-label="Следующая медаль «${next.name}», осталось ${days(left)}">${medal(n, false)}<small>ещё ${left} дн.</small></button>` : ''}</div>`;
  }

  const $ = s => document.querySelector(s);
  const pct = (a, b) => Math.round(Math.max(0, Math.min(1, a / b)) * 100);
  function open() {
    const s = HF.streakInfo(), i = level(s.count), t = TIERS[i], next = TIERS[i + 1], base = t ? t.from : 0, box = $('#flameBody');
    $('#flameTitle').textContent = s.count ? 'Ваш огонёк' : 'Огонёк пока не горит';
    box.innerHTML = `<div class="fl-hero">${svg(s.count, { big: true, cls: 'fl-big' })}<p class="fl-num"><b>${s.count}</b> ${plural(s.count, 'день', 'дня', 'дней')} подряд</p>
        <p class="fl-name" ${t ? `style="--fc:${t.c[0]};--fl:${t.c[1]}"` : ''}>${t ? t.name : 'Погас'}</p>
        <p class="sub">${t ? t.t : 'Запишите любую еду — и он загорится.'} ${s.count && !s.todayDone ? '<b>Сегодня ещё не засчитан: запишите еду до полуночи.</b>' : ''}</p></div>
      ${next ? `<div class="fl-next"><div class="fl-row"><span>${svg(next.from, { live: false })}<span>До ступени «${next.name}»</span></span><b>${days(next.from - s.count)}</b></div><span class="fl-track"><i style="width:${Math.max(4, pct(s.count - base, next.from - base))}%;background:${(t || next).c[1]}"></i></span></div>` : ''}
      <h3 class="h3">Как он растёт</h3>
      <ol class="fl-list">${TIERS.map((x, j) => `<li class="${j === i ? 'now' : ''} ${j > i ? 'lock' : ''}">${svg(x.from, { live: j === i })}<span><b>${x.name}</b><small>${range(j)}</small></span><em>${j === i ? 'сейчас' : s.best >= x.from ? 'был' : ''}</em></li>`).join('')}</ol>
      <h3 class="h3">Медали за месяцы</h3>
      <p class="sub">Держитесь месяц — медаль остаётся в профиле навсегда, даже если серия потом прервётся. Рекорд: ${days(s.best)}.</p>
      <ul class="fl-medals">${MEDALS.map((m, j) => `<li class="${s.best >= m.days ? '' : 'lock'}">${medal(j, s.best >= m.days)}<b>${m.name}</b><small>${s.best >= m.days ? 'получена' : days(m.days)}</small></li>`).join('')}</ul>
      <p class="sub fl-rule">День засчитан, если записан хотя бы один приём пищи. За каждые 7 дней даётся заморозка: она сама закроет один пропуск. ${s.freezes ? `Сейчас в запасе: ${s.freezes}.` : ''}</p>`;
    HF.openDialog($('#flameSheet'));
  }
  function openMedal(i, name) { const m = MEDALS[i]; HF.toast(`«${m.name}» — ${name ? `${name}: ` : ''}${days(m.days)} подряд`); }

  /* приветствие: раз в день при входе и сразу, когда открылась новая ступень или медаль */
  const KEY = 'hf.hello';
  function hello(why) {
    const s = HF.streakInfo(); if (!s.count || !HF.canHello()) return false;
    const i = level(s.count), t = TIERS[i], md = why === 'medal' ? MEDALS[earned(s.best) - 1] : null, next = TIERS[i + 1], g = HF.goalInfo();
    const say = md ? `Медаль «${md.name}» теперь в вашем профиле` : why === 'tier' ? `Новый огонёк: ${t.name.toLowerCase()}` : s.todayDone ? 'Вы молодец, сегодня уже засчитан' : 'Вы молодец. Запишите еду — и будет ' + days(s.count + 1);
    $('#helloBody').innerHTML = `<div class="hl-fire" style="--fc:${t.c[1]}">${md ? medal(MEDALS.indexOf(md), true) : svg(s.count, { big: true })}</div>
      <p class="hl-num"><b id="helloNum">0</b><span>${plural(s.count, 'день', 'дня', 'дней')} подряд</span></p><p class="hl-say">${say}</p>
      ${next ? `<p class="hl-next">Ещё ${days(next.from - s.count)} — и откроется «${next.name}»</p>` : ''}
      ${g.purpose ? '<div class="hl-goal"><small>Ради чего</small><b></b><span></span></div>' : ''}`;
    if (g.purpose) { $('#helloBody .hl-goal b').textContent = g.purpose; $('#helloBody .hl-goal span').textContent = g.when; }
    HF.openDialog($('#helloSheet'), '#helloGo'); HF.tween($('#helloNum'), s.count, 1100);
    try { localStorage.setItem(KEY, HF.today()); } catch {}
    return true;
  }
  function daily() { let d = ''; try { d = localStorage.getItem(KEY) || ''; } catch {} if (d !== HF.today()) hello(); }
  document.addEventListener('click', e => { const b = e.target.closest('[data-medal]'); if (b) openMedal(+b.dataset.medal); if (e.target.closest('[data-flame]')) open(); });
  return { TIERS, MEDALS, level, svg, medal, medalRow, earned, open, hello, daily, days };
})();
