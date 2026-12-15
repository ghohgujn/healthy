// Время — минуты с местной полуночи. Уведомления о еде и воде включаются отдельно.
export const defaults = {
  meals: false, water: false, evening: true, tomato: true, board: 'off',
  times: ['08:30', '12:30', '19:00', '10:30', '16:00'],
};
const minutes = time => +time.slice(0, 2) * 60 + +time.slice(3);
export function preferences(input) {
  const out = { ...defaults };
  for (const key of ['meals', 'water', 'evening', 'tomato']) if (typeof input?.[key] === 'boolean') out[key] = input[key];
  if (['off','friends','public'].includes(input?.board)) out.board = input.board;
  out.times = defaults.times.map((time,i) => {
    const v = input?.times?.[i];
    return typeof v === 'string' && /^(0[7-9]|1\d|20|21):[0-5]\d$/.test(v) ? v : time;
  });
  return out;
}

export function dueReminder(pref, minute, day, waterGoal, now) {
  if (minute < 420 || minute >= 1320) return null;
  const recent = (at, min) => at > 0 && at <= now && now - at < min * 60000;
  for (const [i, time] of pref.times.entries()) {
    const lag = minute - minutes(time);
    if (lag < 0 || lag >= 15) continue;
    if (i < 3) {
      if (!pref.meals || day.meals?.some(m => recent(m.time, 150))) continue;
      return { kind: 'meal' + i, body: 'Если уже поели, добавьте блюдо в дневник. Можно фото или голосом.' };
    }
    if (!pref.water || day.water >= waterGoal || recent(day.waterAt, 90)) continue;
    return { kind: 'water' + i, body: 'Хочется пить? Сделайте перерыв на воду и отметьте стакан.' };
  }
  return null;
}

// На доску попадают только суммарные результаты. Снижение калорий ниже коридора очков не даёт.
export function monthScores(data, today, calc) {
  const months = new Map();
  for (const date of Object.keys(data.days || {}).sort().reverse().slice(0, 400)) {
    if (date > today || !/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(Date.parse(date)) ||
        new Date(date).toISOString().slice(0,10) !== date) continue;
    const d = calc.dayStats(data, date);
    if (!d.meals || !(d.goal > 0) || !(d.kcal > 0)) continue;
    const month = date.slice(0,7);
    const score = months.get(month) || { logged: 0, hits: 0 };
    score.logged++;
    if (Math.abs(d.kcal - d.goal) <= d.goal * .1) score.hits++;
    months.set(month, score);
  }
  return months;
}
