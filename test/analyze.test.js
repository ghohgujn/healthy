// Распознавание с подставной нейросетью: блюда раздельно, уточнение одного блюда, граммы человека не теряются
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let ai, srv, base, dir, reply, asked;
const item = (dish, name, grams, kcal_100 = 100) => ({ dish, name, role: 'food', fat: 'included', grams, kcal_100, p_100: 5, f_100: 4, c_100: 11 });
const listen = s => new Promise(r => s.listen(0, '127.0.0.1', () => r(s.address().port)));
const post = async body => { const r = await fetch(`${base}/api/analyze`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json() }; };

before(async () => {
  ai = http.createServer(async (q, r) => { let b = ''; for await (const c of q) b += c; asked = JSON.parse(b); r.setHeader('content-type', 'application/json'); r.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(reply) }, finish_reason: 'stop' }], usage: {} })); });
  const aiPort = await listen(ai), tmp = http.createServer(), port = await listen(tmp); await new Promise(r => tmp.close(r));
  dir = mkdtempSync(join(tmpdir(), 'hf-')); base = `http://127.0.0.1:${port}`;
  srv = spawn(process.execPath, ['--no-warnings', 'server/server.js'], { env: { ...process.env, PORT: port, DATA_DIR: dir, PROXYAPI_KEY: 'test', AI_BASE_URL: `http://127.0.0.1:${aiPort}` }, stdio: 'ignore' });
  for (let i = 0; i < 60; i++) { try { await fetch(base); return; } catch { await new Promise(r => setTimeout(r, 100)); } }
  throw new Error('сервер не запустился');
});
after(() => { srv?.kill(); ai?.close(); if (dir) rmSync(dir, { recursive: true, force: true }); });

test('два блюда с одинаковым хлебом остаются раздельными', async () => {
  reply = { items: [item('Борщ', 'Борщ', 300, 50), item('Борщ', 'Хлеб', 30), item('Плов', 'Плов', 250, 180), item('Плов', 'Хлеб', 30)], about: 'Плов', question: 'Какое мясо?', options: ['Баранина', 'Курица'] };
  const { status, body } = await post({ caption: 'борщ и плов с хлебом' });
  assert.equal(status, 200); assert.equal(body.items.length, 4);
  assert.deepEqual(body.items.map(i => i.dish), ['Борщ', 'Борщ', 'Плов', 'Плов']); assert.equal(body.about, 'Плов');
});
test('повтор продукта внутри одного блюда складывается', async () => {
  reply = { items: [item('Борщ', 'Хлеб', 30), item('Борщ', 'Хлеб', 30)] };
  const { body } = await post({ caption: 'хлеб' }); assert.equal(body.items.length, 1); assert.equal(body.items[0].grams, 60);
});
test('уточнение одного блюда доходит до нейросети и очищается от тегов', async () => {
  reply = { items: [item('Борщ', 'Борщ', 300, 50)] };
  await post({ caption: 'борщ', only: '<b>Борщ</b>' });
  assert.match(String(asked.messages.at(-1).content), /<only> ?b ?Борщ ?\/b ?<\/only>/);
});
test('старый ответ без поля dish не ломается', async () => {
  reply = { items: [{ name: 'Рис', grams: 150, kcal_100: 120, p_100: 3, f_100: 0.3, c_100: 26 }] };
  const { body } = await post({ caption: 'рис' }); assert.equal(body.items[0].dish, ''); assert.equal(body.items[0].grams, 150);
});
