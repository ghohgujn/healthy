// Напоминания записать еду и выпить воды — по распорядку самого человека.
// Исследования: напоминания, привязанные к привычному времени человека, дают заметно больше записей,
// чем рассылка в фиксированный час (CHI 2024, «contextual notifications»), а лучший момент — сразу после
// привычного приёма пищи. Поэтому: смотрим, когда человек обычно записывает завтрак, обед и ужин,
// и напоминаем через 45 минут после этого времени — только если в этом окне сегодня ничего не записано.
// Если и через полтора часа пусто — Фит предлагает просто наговорить голосом: примерно лучше, чем ничего.
// Вечером, если день почти пустой, — последняя попытка «наговорите весь день одной фразой».
// Вода — 5 раз в день, только если отстаёт от нормы. Всего не больше 12 в день, с 22:00 до 08:00 тишина.

const clocks = new Map();
export function localMinute(t, tz) {
  let f = clocks.get(tz || '');
  if (!f) {
    try { f = new Intl.DateTimeFormat('en-GB', { timeZone: tz || undefined, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }); }
    catch { f = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }); }
    if (clocks.size < 600) clocks.set(tz || '', f);
  }
  const p = Object.fromEntries(f.formatToParts(new Date(t)).map(x => [x.type, x.value]));
  return +p.hour * 60 + +p.minute;
}

// окна приёмов пищи (минуты от полуночи) и время по умолчанию, пока своих данных мало
export const WINDOWS = [[300, 660], [660, 960], [960, 1320]];
export const DEFAULT_TIMES = [540, 810, 1170];   // 9:00, 13:30, 19:30
const QUIET_FROM = 1320, QUIET_TO = 480;          // 22:00 — 08:00
const AFTER = 45, SLOT = 40;                      // через 45 мин после привычного времени, окно отправки 40 мин (тик — 10 мин)
const NUDGE = 90;                                 // повтор «наговорите голосом» — ещё через полтора часа
const EVENING = 1275;                             // 21:15 — «день почти пустой»
const WATER = [[630, 0.15], [750, 0.3], [870, 0.45], [990, 0.6], [1140, 0.8]];   // 10:30 … 19:00 — доля нормы к этому часу

const WEIGH = 500;                                // 8:20, до завтрака

// нейросеть любит длинные тире, а в приложении их нет: диапазон пишем через дефис, вставку через запятую
export const plainDash = s => String(s ?? '').replace(/\s*[—–]\s*(?=\d)(?<=\d\s*[—–]\s*)/g, '-').replace(/^\s*[—–]\s*/gm, '').replace(/([.!?:;,])\s*[—–]\s*/g, '$1 ').replace(/\s+[—–]\s+/g, ', ').replace(/[—–]/g, '-');

const median = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); };

// привычное время каждого приёма: медиана за последние дни, если записей в окне хотя бы 3
export function usualMealTimes(days, tz, today) {
  const per = WINDOWS.map(() => []);
  for (const [date, d] of Object.entries(days || {})) {
    if (date === today) continue;
    for (const m of Array.isArray(d?.meals) ? d.meals : []) {
      if (!(+m?.time > 0)) continue;
      const min = localMinute(+m.time, tz), i = WINDOWS.findIndex(([a, b]) => min >= a && min < b);
      if (i >= 0) per[i].push(min);
    }
  }
  return per.map((list, i) => list.length >= 3 ? median(list) : DEFAULT_TIMES[i]);
}

const MEAL_TEXT = [
  'Записали завтрак? 📸 Одно фото, и граммы с КБЖУ готовы.',
  'Как обед? Сфотографируйте или наговорите: 10 секунд, и день под контролем.',
  'Ужин уже был? Запишите его, так итоги дня будут честными 🌙',
];
const MEAL_NAME = ['завтрак', 'обед', 'ужин'];
const NUDGE_TEXT = [
  'Забыли записать завтрак? Не страшно, нажмите и просто скажите, что ели. Примерно лучше, чем ничего 🎙️',
  'Обед так и не записан. Скажите голосом одну фразу: «гречка с курицей и салат», остальное посчитаю я 🎙️',
  'Ужин не записан. 10 секунд голосом, и день закрыт. Лучше примерно, чем пустой день 🎙️',
];
const EVENING_TEXT = 'Сегодня почти ничего не записано. Наговорите весь день одной фразой, я разложу по приёмам и посчитаю 🎙️';
const WEIGH_TEXT = 'Пора взвеситься ⚖️ Лучше сейчас, натощак. Один раз в неделю, и путь к цели виден честно.';
const WATER_TEXT = [
  'Время стакана воды 💧 Отметьте его в дневнике.',
  'Пора выпить воды 💧 Один стакан, и отметка в дневнике.',
  'Вода отстаёт от нормы 💧 Выпейте стакан и отметьте.',
  'Полдня позади, а воды меньше половины 💧 Стакан прямо сейчас.',
  'До нормы воды ещё далеко 💧 Пара стаканов до вечера, и готово.',
];

// Какое напоминание пора отправить сейчас (или null). sent(kind) — отправляли ли уже сегодня.
export function dueReminder({ minute, now, tz, day, usual, waterGoal, prefs, sent, today, weights }) {
  if (minute >= QUIET_FROM || minute < QUIET_TO) return null;
  const meals = Array.isArray(day?.meals) ? day.meals : [];
  // вес: раз в неделю утром. Не взвесился в этот день, напомним ещё через неделю, а не каждый день подряд
  if (prefs.weigh && minute >= WEIGH && minute < WEIGH + SLOT && !sent('weigh')) {
    const last = (Array.isArray(weights) ? weights : []).map(w => String(w?.date || '')).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort().at(-1);
    const n = last && today ? Math.round((Date.parse(today + 'T12:00Z') - Date.parse(last + 'T12:00Z')) / 864e5) : 0;
    if (n >= 7 && n % 7 === 0) return { kind: 'weigh', body: WEIGH_TEXT, url: '/?weigh=1' };
  }
  const recentMeal = meals.some(m => +m?.time > 0 && now - m.time < 90 * 60_000);
  if (prefs.meals) for (let i = 0; i < 3; i++) {
    const at = usual[i] + AFTER;
    if (minute < at || minute >= at + SLOT || at >= QUIET_FROM || sent('meal' + i)) continue;
    // записи без времени (старые копии) считаем «уже записал», чтобы не напоминать зря
    const inWindow = meals.some(m => !(+m?.time > 0) || (() => { const x = localMinute(+m.time, tz); return x >= WINDOWS[i][0] && x < WINDOWS[i][1]; })());
    if (inWindow || recentMeal) continue;
    return { kind: 'meal' + i, body: MEAL_TEXT[i] };
  }
  if (prefs.meals) for (let i = 0; i < 3; i++) {
    // второй заход: про обычное напоминание уже писали, а приём так и не записан — предлагаем голос
    const at = usual[i] + AFTER + NUDGE;
    if (minute < at || minute >= at + SLOT || at >= QUIET_FROM || !sent('meal' + i) || sent('nudge' + i)) continue;
    const inWindow = meals.some(m => !(+m?.time > 0) || (() => { const x = localMinute(+m.time, tz); return x >= WINDOWS[i][0] && x < WINDOWS[i][1]; })());
    if (inWindow || recentMeal) continue;
    return { kind: 'nudge' + i, body: NUDGE_TEXT[i], voice: true, meal: MEAL_NAME[i] };
  }
  // меньше чем через час после напоминания про ужин второй пуш не шлём
  const afterDinner = sent('meal2') && minute - (usual[2] + AFTER) < 60;
  if (prefs.meals && minute >= EVENING && minute < EVENING + SLOT && !sent('evening') && !afterDinner && meals.length < 2 && !recentMeal)
    return { kind: 'evening', body: EVENING_TEXT, voice: true };
  if (prefs.water) for (let i = 0; i < WATER.length; i++) {
    const [at, share] = WATER[i];
    if (minute < at || minute >= at + SLOT || sent('water' + i)) continue;
    const water = +day?.water || 0, waterAt = +day?.waterAt || 0;
    if (water >= waterGoal * share || (waterAt && now - waterAt < 60 * 60_000)) continue;
    return { kind: 'water' + i, body: WATER_TEXT[i] };
  }
  return null;
}

export const PREFS_DEFAULT = { meals: true, water: true, weigh: true, tomato: true, board: true };
export function cleanPrefs(v) {
  const out = { ...PREFS_DEFAULT };
  for (const k of Object.keys(PREFS_DEFAULT)) if (typeof v?.[k] === 'boolean') out[k] = v[k];
  return out;
}
