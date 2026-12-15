import { test } from 'node:test';
import assert from 'node:assert/strict';
import { usualMealTimes, dueReminder, DEFAULT_TIMES, cleanPrefs } from '../server/reminders.js';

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
  const now = at('2026-12-16', 11, 40);
  assert.equal(dueReminder({ ...base, prefs: { ...prefs, meals: false }, minute: 700, now, day: { water: 250 }, sent: () => false }).kind, 'water0');
  assert.equal(dueReminder({ ...base, prefs: { ...prefs, meals: false }, minute: 700, now, day: { water: 800 }, sent: () => false }), null);
  assert.equal(dueReminder({ ...base, prefs: { ...prefs, meals: false }, minute: 700, now, day: { water: 250, waterAt: now - 20 * 60_000 }, sent: () => false }), null);
});

test('выключенные напоминания не приходят', () => {
  const now = at('2026-12-16', 14, 20);
  assert.equal(dueReminder({ ...base, prefs: { ...prefs, meals: false, water: false }, minute: 860, now, day: {}, sent: () => false }), null);
});
