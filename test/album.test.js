import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cleanAlbum } from '../server/album.js';
const load = f => readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8');
const mod = { exports: {} }; new Function('module', load('album-core.js'))(mod); const A = mod.exports;
const w = {}; new Function('window', load('stickers.js'))(w); const S = w.HFStickers, lib = { list: S.LIST, pieces: S.PIECES.map(p => p.id) };
const seq = s => () => (s = (s * 16807) % 2147483647) / 2147483647;

test('наборы: первый день в норме, неделя, огонёк, медали', () => {
  assert.deepEqual(A.earned({ meals: 0, norm: 0, streak: 0 }), []);
  assert.deepEqual(A.earned({ meals: 3, norm: 1, streak: 3, medals: ['first', 'n1', 's30', 'w7'] }), ['hi', 'n1', 'f3', 'm-w7']);
  const L = A.earned({ meals: 9, norm: 8, streak: 31 }); for (const id of ['n3', 'n7', 'f7', 'f14', 'f21', 'f28', 'f30']) assert.ok(L.includes(id), id); assert.equal(new Set(L).size, L.length);
});
test('старым пользователям на старте не больше пяти наборов', () => {
  const p = A.start(A.earned({ meals: 99, norm: 40, streak: 87, medals: ['w7', 'w30', 'a10'] })); assert.equal(Object.values(p).filter(Boolean).length, 5); assert.equal(p.hi, 1);
});
test('в наборе 3 или 5 разных стикеров, в большом есть редкий и кусочек картины', () => {
  const rnd = seq(42), r = Object.fromEntries(S.LIST.map(s => [s.id, s.r]));
  for (let i = 0; i < 400; i++) { const a = A.roll(false, {}, lib, rnd), b = A.roll(true, {}, lib, rnd);
    assert.equal(a.length, 3); assert.equal(b.length, 5); assert.equal(new Set(b).size, 5); assert.ok(b.some(id => r[id] >= 1)); assert.ok(b.some(id => lib.pieces.includes(id))); assert.ok([...a, ...b].every(id => S.by[id])); }
});
test('повторки случаются, но коллекция собирается', () => {
  const rnd = seq(7), have = {}; let n = 0, dup = 0; while (Object.keys(have).length < S.total && n < 400) { n++; for (const id of A.roll(n % 3 === 0, have, lib, rnd)) { if (have[id]) dup++; have[id] = (have[id] || 0) + 1; } }
  assert.ok(dup > 5); assert.ok(n > 10 && n < 120, String(n));
});
test('обмен забирает только свободные повторки', () => {
  const a = A.valid({ open: { hi: ['match', 'match', 'camp', 'camp'], n1: ['match', 'fish', 'whale'] }, place: [] }); const p = A.swapPlan(a, lib); assert.equal(p.extra, 3); assert.ok(p.can); assert.deepEqual(p.give.slice().sort(), ['camp', 'match', 'match']);
  a.swaps.x = { o: p.give, n: 'sun' }; const c = A.counts(a); assert.equal(c.match, 1); assert.equal(c.camp, 1); assert.equal(c.sun, 1); assert.equal(A.swapPlan(a, lib).can, false);
});
test('наклеить можно только то, что есть', () => {
  const a = A.valid({ open: { hi: ['match'] }, place: [{ s: 'match', p: 0, x: 10, y: 10 }, { s: 'match', p: 0, x: 20, y: 20 }, { s: 'sun', p: 0, x: 1, y: 1 }] }); assert.equal(A.glued(a).length, 1); assert.deepEqual(A.loose(a), {});
});
test('два телефона: наборы складываются, раскладка берётся последняя', () => {
  const m = A.merge({ packs: { hi: 1 }, open: { hi: ['match'] }, place: [{ s: 'match', p: 0, x: 1, y: 1 }], at: 5 }, { packs: { hi: 1, n1: 1 }, open: { n1: ['fish'] }, place: [{ s: 'fish', p: 0, x: 9, y: 9 }], at: 9 });
  assert.deepEqual(Object.keys(m.open).sort(), ['hi', 'n1']); assert.equal(m.place[0].s, 'fish');
});
test('картина собрана, когда все девять кусочков наклеены на своей странице', () => {
  const a = A.valid({ open: { a: lib.pieces.slice(0, 5), b: lib.pieces.slice(5) }, place: lib.pieces.map(s => ({ s, p: A.PIC_PAGE, x: 5, y: 5 })) }); assert.ok(A.hasPic(a, lib.pieces)); a.place.pop(); assert.ok(!A.hasPic(a, lib.pieces));
});
test('сервер чистит журнал: чужое, лишнее и мусор не проходят', () => {
  const c = cleanAlbum({ have: { match: 2, '<b>': 1, sun: 'x', fish: 1e9 }, place: [{ s: 'match', p: 0, x: 500, y: -4, r: 9999, k: 90, evil: '<script>' }, { s: 'match', p: 9, x: 5, y: 5 }, { s: 'match', p: 0, x: 5, y: 5 }, { s: 'whale', p: 0, x: 5, y: 5 }, null, 'x'], note: 'привет' });
  assert.equal(c.place.length, 2); assert.deepEqual(c.place[0], { s: 'match', p: 0, x: 100, y: 0, r: 360, k: 2.2 }); assert.equal(c.have.fish, 999); assert.deepEqual(Object.keys(c), ['have', 'place']); assert.ok(!('<b>' in c.have));
  assert.deepEqual(cleanAlbum(null), { have: {}, place: [] }); assert.equal(cleanAlbum({ have: { match: 500 }, place: Array(500).fill({ s: 'match' }) }).place.length, 90);
});
