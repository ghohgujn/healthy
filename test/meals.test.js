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
