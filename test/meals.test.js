import test from 'node:test';
import assert from 'node:assert/strict';
import '../public/calc.js';
const { itemTotals, mealTotals, dayStats, scaleMeal, setPortion } = globalThis.HFCalc;
const food = { grams: 101, p_100: 10, c_100: 20, f_100: 5, fat: 'none' };

test('дробная порция обратима и не теряет маленький ингредиент', () => {
  const items = [food, { ...food, grams: 1 }].map(x => ({ ...x }));
  for (const p of [.25, .75, .5, .25, 1]) setPortion(items, p);
  assert.deepEqual(items.map(i => i.grams), [101, 1]);
  assert.ok(scaleMeal(items, 204));
  setPortion(items, .5);
  assert.deepEqual(items.map(i => i.grams), [101, 1]);
  assert.equal(scaleMeal(items, NaN), false);
  assert.equal(scaleMeal([], 200), false);
});

test('масло учитывается пропорционально полной порции, без двойного подсчёта', () => {
  const dish = { ...food, grams: 500, fat: 'heavy' };
  const full = itemTotals(dish);
  assert.equal(full.f, 45);
  setPortion([dish], .25);
  for (const [k,v] of Object.entries(itemTotals(dish))) assert.equal(v, full[k] / 4);
  for (const role of ['drink', 'sauce']) assert.equal(itemTotals({ ...dish, role }).f, 6.25);
});

test('дневник суммирует до округления, сохраняет старую цель и нулевую норму', () => {
  const meal = { items: [{ ...food, grams: 1 }] };
  const db = { settings: { goal: 2400 }, days: { d: { plan: { goal: 1900, p: 0 }, meals: [meal, meal, meal] } } };
  assert.equal(dayStats(db,'d').goal,1900);
  assert.equal(dayStats(db,'d').pGoal,0);
  assert.equal(Math.round(dayStats(db,'d').kcal),5);
  db.days.d.meals.pop();
  assert.equal(dayStats(db,'d').kcal,3.3);
  assert.equal(dayStats(db,'other').kcal,0);
  assert.equal(mealTotals([{ ...food, grams: 100, kcal_100: 170 }]).kcal,170);
});

import { preferences, dueReminder, monthScores } from '../server/habits.js';
test('напоминания учитывают местное время, недавние записи, лимит воды и выбор человека', () => {
  const now = 1765812000000;
  const pref = preferences({ meals:true, water:true });
  const due = (minute, d = {}) => dueReminder(pref, minute, d, 2000, now);
  assert.equal(dueReminder(preferences(),750,{},2000,now), null);
  assert.equal(due(750).kind,'meal1');
  assert.equal(due(756, { meals:[{time:now-60000}] }), null);
  assert.equal(due(760,{meals:[{time:now-3*3600000}]}).kind,'meal1');
  assert.equal(due(630, { water:2000 }),null);
  assert.equal(due(630, { waterAt:now-3600000 }),null);
  assert.equal(due(960).kind,'water4');
  assert.equal(due(300),null);
  assert.equal(due(1325),null);
  assert.equal(preferences({times:['03:00']}).times[0],'08:30');
});
test('доска разделяет месяцы, не поощряет голодание и игнорирует будущие даты', () => {
  const day = kcal => ({ meals:[{items:[{grams:400,kcal_100:kcal/4}]}] });
  const data = {days:{'2026-10-31':day(1900), '2026-11-01':day(300), '2026-11-02':day(2200), '2026-11-03':day(2000)}};
  assert.deepEqual([...monthScores(data,'2026-11-02',globalThis.HFCalc)],[
    ['2026-11',{hits:1,logged:2}],['2026-10',{hits:1,logged:1}],
  ]);
});
