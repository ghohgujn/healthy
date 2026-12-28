import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const mod = { exports: {} }; new Function('module', 'window', readFileSync(new URL('../public/calc.js', import.meta.url), 'utf8'))(mod, undefined);
const { forecast, weightTrend } = mod.exports;
const add = (d, n) => new Date(Date.parse(d + 'T12:00Z') + n * 864e5).toISOString().slice(0, 10);
const line = (start, kg, week, n, gap) => Array.from({ length: n }, (_, i) => ({ date: add(start, i * gap), kg: kg + week / 7 * gap * i }));
const base = { target: 78, height: 178, planWeekly: -0.4, today: '2026-12-28' };

test('ровное снижение 0,5 кг в неделю даёт дату и разброс вокруг неё', () => {
  const f = forecast({ ...base, weights: line('2026-11-30', 88, -0.5, 9, 3) });
  assert.equal(f.state, 'ok'); assert.equal(f.source, 'weights'); assert.ok(Math.abs(f.rate + 0.5) < 0.06, String(f.rate));
  assert.ok(f.early < f.date && f.date < f.late); assert.ok(f.weeks > 14 && f.weeks < 21, String(f.weeks));
});
test('мало взвешиваний: темп из плана калорий', () => {
  const f = forecast({ ...base, weights: [{ date: '2026-12-20', kg: 88 }] });
  assert.equal(f.source, 'plan'); assert.equal(f.state, 'ok'); assert.equal(f.rate, -0.4); assert.equal(Math.round(f.weeks), 25);
});
test('вес идёт в другую сторону: даты нет', () => {
  const f = forecast({ ...base, weights: line('2026-11-30', 85, 0.4, 5, 7) });
  assert.equal(f.state, 'away'); assert.ok(f.planWeeks > 0); assert.equal(f.date, undefined);
});
test('быстрый старт не разгоняет прогноз больше 1% в неделю', () => {
  const f = forecast({ ...base, weights: line('2026-12-07', 95, -2.5, 4, 7) });
  assert.equal(f.capped, true); assert.ok(Math.abs(f.rate) <= f.now * 0.01 + 0.01);
});
test('цель ниже здорового веса: прогноз не строим', () => {
  assert.equal(forecast({ ...base, target: 52, weights: line('2026-11-30', 60, -0.5, 5, 7) }).state, 'unsafe');
});
test('цель достигнута, пусто и слишком далеко', () => {
  assert.equal(forecast({ ...base, target: 86, weights: line('2026-11-30', 88, -0.6, 5, 7) }).state, 'done');
  assert.equal(forecast({ ...base, weights: [] }).state, 'none');
  assert.equal(forecast({ ...base, target: 70, weights: line('2026-11-30', 100, -0.1, 5, 7) }).state, 'far');
});
test('дата человека: сколько нужно в неделю и безопасно ли это', () => {
  const w = line('2026-11-30', 88, -0.5, 5, 7);
  const ok = forecast({ ...base, weights: w, goalDate: '2027-06-10' }); assert.equal(ok.inTime, true); assert.equal(ok.needSafe, true);
  const bad = forecast({ ...base, weights: w, goalDate: '2027-01-20' }); assert.equal(bad.inTime, false); assert.equal(bad.needSafe, false);
});
test('тренд не отстаёт при редких взвешиваниях, а при ежедневных прежний', () => {
  const rare = weightTrend([{ date: '2026-11-16', kg: 88 }, { date: '2026-12-06', kg: 86 }, { date: '2026-12-17', kg: 84.6 }]).at(-1).trend; assert.ok(rare < 85.6, String(rare));
  assert.deepEqual(weightTrend([{ date: '2026-12-01', kg: 80 }, { date: '2026-12-02', kg: 81 }]).map(x => x.trend), [80, 80.1]);
});
