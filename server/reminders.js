// Напоминания записать еду и выпить воды — по распорядку самого человека.
// Исследования: напоминания, привязанные к привычному времени человека, дают заметно больше записей,
// чем рассылка в фиксированный час (CHI 2024, «contextual notifications»), а лучший момент — сразу после
// привычного приёма пищи. Поэтому: смотрим, когда человек обычно записывает завтрак, обед и ужин,
// и напоминаем через 45 минут после этого времени — только если в этом окне сегодня ничего не записано.
// Не больше 5 в день (3 еды + 2 воды), с 22:00 до 08:00 тишина.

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
const WATER = [[690, 0.3], [990, 0.6]];           // 11:30 — хотя бы 30% нормы, 16:30 — 60%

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
  'Записали завтрак? 📸 Одно фото — и граммы с КБЖУ готовы.',
  'Как обед? Сфотографируйте или наговорите — 10 секунд, и день под контролем.',
  'Ужин уже был? Запишите его — так итоги дня будут честными 🌙',
];
const WATER_TEXT = ['Время стакана воды 💧 Отметьте его в дневнике.', 'Вода отстаёт от нормы 💧 Выпейте стакан и отметьте.'];

// Какое напоминание пора отправить сейчас (или null). sent(kind) — отправляли ли уже сегодня.
export function dueReminder({ minute, now, tz, day, usual, waterGoal, prefs, sent }) {
  if (minute >= QUIET_FROM || minute < QUIET_TO) return null;
  const meals = Array.isArray(day?.meals) ? day.meals : [];
  const recentMeal = meals.some(m => +m?.time > 0 && now - m.time < 90 * 60_000);
  if (prefs.meals) for (let i = 0; i < 3; i++) {
    const at = usual[i] + AFTER;
    if (minute < at || minute >= at + SLOT || at >= QUIET_FROM || sent('meal' + i)) continue;
    // записи без времени (старые копии) считаем «уже записал», чтобы не напоминать зря
    const inWindow = meals.some(m => !(+m?.time > 0) || (() => { const x = localMinute(+m.time, tz); return x >= WINDOWS[i][0] && x < WINDOWS[i][1]; })());
    if (inWindow || recentMeal) continue;
    return { kind: 'meal' + i, body: MEAL_TEXT[i] };
  }
  if (prefs.water) for (let i = 0; i < WATER.length; i++) {
    const [at, share] = WATER[i];
    if (minute < at || minute >= at + SLOT || sent('water' + i)) continue;
    const water = +day?.water || 0, waterAt = +day?.waterAt || 0;
    if (water >= waterGoal * share || (waterAt && now - waterAt < 60 * 60_000)) continue;
    return { kind: 'water' + i, body: WATER_TEXT[i] };
  }
  return null;
}

export const PREFS_DEFAULT = { meals: true, water: true, tomato: true, board: true };
export function cleanPrefs(v) {
  const out = { ...PREFS_DEFAULT };
  for (const k of Object.keys(PREFS_DEFAULT)) if (typeof v?.[k] === 'boolean') out[k] = v[k];
  return out;
}
