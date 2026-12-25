import { test } from 'node:test';
import assert from 'node:assert/strict';
import { usualMealTimes, dueReminder, DEFAULT_TIMES, cleanPrefs, plainDash } from '../server/reminders.js';

const TZ = 'Europe/Moscow';
const at = (date, hh, mm) => Date.parse(`${date}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00+03:00`);
const prefs = cleanPrefs({});
const base = { tz: TZ, usual: DEFAULT_TIMES, waterGoal: 2000, prefs };

test('привычное время — медиана по прошлым дням, при малом числе записей — по умолчанию', () => {
  const days = {};
  for (const d of ['2026-12-10', '2026-12-11', '2026-12-12']) days[d] = { meals: [{ time: at(d, 8, 0) }, { time: at(d, 14, 30) }] };
  const u = usualMealTimes(days, TZ, '2026-12-16');
  assert.equal(u[0], 480);          // 8:00
  assert.equal(u[1], 870);          // 14:30
  assert.equal(u[2], DEFAULT_TIMES[2]);   // ужинов не было — 19:30 по умолчанию
});

test('напоминает про обед через 45 минут после привычного времени, если обед не записан', () => {
  const now = at('2026-12-16', 14, 20);
  const r = dueReminder({ ...base, minute: 860, now, day: { meals: [{ time: at('2026-12-16', 9, 0) }] }, sent: () => false });
  assert.equal(r.kind, 'meal1');
});

test('не напоминает, если обед уже записан, если уже отправляли и ночью', () => {
  const now = at('2026-12-16', 14, 20);
  assert.equal(dueReminder({ ...base, minute: 860, now, day: { meals: [{ time: at('2026-12-16', 12, 0) }] }, sent: () => false }), null);
  assert.equal(dueReminder({ ...base, minute: 860, now, day: { meals: [] }, sent: k => k === 'meal1' }), null);
  assert.equal(dueReminder({ ...base, minute: 23 * 60, now, day: { meals: [] }, sent: () => false }), null);
});

test('вода: напоминает, только если отстаёт от нормы и давно не отмечал', () => {
  const now = at('2026-12-16', 12, 40), w = { ...base, prefs: { ...prefs, meals: false }, minute: 760, now, sent: () => false };
  assert.equal(dueReminder({ ...w, day: { water: 250 } }).kind, 'water1');   // 12:30 — к этому часу 30% нормы
  assert.equal(dueReminder({ ...w, day: { water: 800 } }), null);
  assert.equal(dueReminder({ ...w, day: { water: 250, waterAt: now - 20 * 60_000 } }), null);
});

test('выключенные напоминания не приходят', () => {
  const now = at('2026-12-16', 14, 20);
  assert.equal(dueReminder({ ...base, prefs: { ...prefs, meals: false, water: false }, minute: 860, now, day: {}, sent: () => false }), null);
});

test('приём так и не записан — через полтора часа Фит предлагает голос, один раз', () => {
  const now = at('2026-12-16', 15, 50);
  const day = { meals: [{ time: at('2026-12-16', 9, 0) }] };
  // обед по умолчанию 13:30 → напоминание 14:15, голосом — 15:45
  const r = dueReminder({ ...base, minute: 950, now, day, sent: k => k === 'meal1' });
  assert.equal(r.kind, 'nudge1'); assert.equal(r.voice, true);
  assert.equal(dueReminder({ ...base, minute: 950, now, day, sent: k => k === 'meal1' || k === 'nudge1' }), null);
  assert.equal(dueReminder({ ...base, minute: 950, now, day, sent: () => false }), null);   // первого напоминания не было — не догоняем
});

test('вечером почти пустой день — «наговорите весь день»', () => {
  const now = at('2026-12-16', 21, 20), w = { ...base, prefs: { ...prefs, water: false }, minute: 1280, now };
  const one = { meals: [{ time: at('2026-12-16', 9, 0) }] };
  assert.equal(dueReminder({ ...w, day: one, sent: k => k !== 'evening' }).kind, 'evening');   // про ужин писали больше часа назад
  assert.equal(dueReminder({ ...w, day: one, sent: () => true }), null);                         // уже отправляли
  assert.equal(dueReminder({ ...w, day: { meals: [...one.meals, { time: at('2026-12-16', 14, 0) }] }, sent: k => k !== 'evening' }), null);
  // ужин обычно в 20:00 → напоминание в 20:45, «день пустой» в 21:20 было бы через 35 минут — не шлём
  assert.equal(dueReminder({ ...w, usual: [540, 810, 1200], day: one, sent: k => k !== 'evening' }), null);
});

test('вес: раз в неделю утром, не каждый день и только если давно не записан', () => {
  const now = at('2026-12-16', 8, 25), w = { ...base, minute: 505, now, day: {}, today: '2026-12-16', sent: () => false }, last = d => ({ weights: [{ date: '2026-11-01', kg: 80 }, { date: d, kg: 79 }] });
  assert.equal(dueReminder({ ...w, ...last('2026-12-09') }).kind, 'weigh');                 // прошло 7 дней
  assert.equal(dueReminder({ ...w, ...last('2026-12-02') }).url, '/?weigh=1');              // 14 дней: повтор через неделю
  assert.equal(dueReminder({ ...w, ...last('2026-12-08') }), null);                         // 8 дней: вчера уже писали
  assert.equal(dueReminder({ ...w, ...last('2026-12-14') }), null);
  assert.equal(dueReminder({ ...w, weights: [] }), null);
  assert.equal(dueReminder({ ...w, ...last('2026-12-09'), sent: k => k === 'weigh' }), null);
  assert.equal(dueReminder({ ...w, ...last('2026-12-09'), prefs: { ...prefs, weigh: false } }), null);
  assert.equal(dueReminder({ ...w, ...last('2026-12-09'), minute: 700 }), null);
});

test('ответы нейросети без длинных тире', () => {
  assert.equal(plainDash('1–2 ложки'), '1-2 ложки'); assert.equal(plainDash('100 — 150 г'), '100-150 г');
  assert.equal(plainDash('Белка мало — добавьте творог'), 'Белка мало, добавьте творог');
  assert.equal(plainDash('Готово. — Ужин'), 'Готово. Ужин'); assert.equal(plainDash('— Суп'), 'Суп'); assert.equal(plainDash(null), ''); assert.equal(plainDash('7-up и кола'), '7-up и кола');
});
