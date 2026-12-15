import { test, before, after } from 'node:test';
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let data, server, origin;
const requests = [];
const mock = createServer(async (req, res) => {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  const b = JSON.parse(raw);
  requests.push(b);
  const primary = b.model.startsWith('openai');
  if (raw.includes('timeout') || (primary && raw.includes('slow'))) return;
  const content = b.messages[0].content.includes('помощник дневника') ? 'Проверьте порции. Добавьте пропущенные напитки.' : raw.includes('empty') && primary ? '{}' : JSON.stringify({
    items: [{ name: 'Блин', grams: '0,25 кг', p_100: 6, f_100: 10, c_100: 18, kcal_100: 186 }],
  });
  res.end(JSON.stringify({ choices: [{ message: { content } }] }));
});
before(async () => {
  data = await mkdtemp(join(tmpdir(), 'healthy-'));
  mock.listen(0, '127.0.0.1'); await once(mock, 'listening');
  const port = createServer().listen(0, '127.0.0.1'); await once(port, 'listening');
  const n = port.address().port; port.close(); await once(port,'close');
  origin = 'http://127.0.0.1:' + n;
  server = spawn(process.execPath, ['server/server.js'], {
    env: { PORT: String(n), COOKIE_SECURE: '0', DATA_DIR: data, AI_BASE_URL: 'http://127.0.0.1:' + mock.address().port,
      AI_HEDGE_MS: '100', AI_TIMEOUT_MS: '650', PROXYAPI_KEY: 'test', COACH_DELAY_MS: '600000' },
    stdio: ['ignore','pipe','inherit'],
  });
  await Promise.race([once(server.stdout,'data'), once(server,'exit').then(() => { throw Error('server exited'); })]);
});
after(async () => {
  if (server?.exitCode === null) { server.kill(); await once(server, 'exit'); }
  mock.closeAllConnections(); mock.close();
  if (data) await rm(data, { force: true, recursive: true });
});
async function api(path, body, cookie = '', method = body ? 'POST' : 'GET') {
  const r = await fetch(origin + '/api/' + path, { method, headers: { 'Content-Type': 'application/json', cookie },
    body: JSON.stringify(body), signal: AbortSignal.timeout(3000) });
  return { status: r.status, data: await r.json(), cookie: r.headers.get('set-cookie')?.split(';')[0] };
}
test('ИИ учитывает второй ракурс и явно указанный вес', async () => {
  const image = 'data:image/jpeg;base64,AAAA';
  const r = await api('analyze', { caption: 'Блин 132,5 г', image, side: image });
  assert.equal(r.data.items[0].grams,132.5);
  assert.equal(requests.at(-1).messages.at(-1).content.filter(x => x.type === 'image_url').length,2);
});
test('пустой ответ и зависшая основная модель вызывают резерв', async () => {
  for (const caption of ['empty','slow']) {
    const r = await api('analyze',{ caption });
    assert.equal(r.data.fallback,true);
    assert.equal(r.data.items[0].grams,250);
  }
});
test('если обе модели молчат, сервер прекращает ожидание', async () => {
  assert.equal((await api('analyze',{ caption:'timeout' })).status,504);
});

test('сводка, видимость доски и помидоры для друзей', async () => {
  const register = username => api('auth/register', {username,name:username,password:'sandbox'});
  const a = await register('user_a'), b = await register('user_b');
  const aid = a.data.me.id, bid = b.data.me.id;
  const date = new Date(Date.now() - 2*86400000).toISOString().slice(0,10);
  const month = date.slice(0,7);
  const board = async scope => (await api('leaderboard?month='+month+'&scope='+scope,undefined,b.cookie)).data.rows;
  const prefs = (user, board, tomato = true) => api('habits',{ board, tomato },user.cookie,'PUT');
  const tomato = () => api('friends/'+aid+'/tomato',{},b.cookie);
  const day = { meals:[{items:[{grams:500,kcal_100:400}]}] };
  const sync = days => api('sync',{ days, profile:{purpose:'личная цель'} },a.cookie,'PUT');
  assert.equal((await sync({ [date]:day })).status,200);
  assert.deepEqual(await board('all'),[]);
  assert.equal((await prefs(a,'friends')).status,200);
  assert.deepEqual(await board('friends'),[]);
  assert.equal((await tomato()).status,403);
  await api('friends/'+aid,{},b.cookie);await api('friends/'+bid,{},a.cookie);
  assert.deepEqual(await board('friends'), [{id:aid,name:'user_a',hits:1,logged:1}]);
  assert.deepEqual(await board('all'),[]);
  await prefs(a,'public',false);
  assert.equal((await tomato()).status,403);
  assert.equal((await board('all')).length,1);
  await prefs(a,'public');
  assert.equal((await tomato()).status,200);
  assert.equal((await tomato()).status,429);
  await sync({});
  assert.deepEqual(await board('all'),[]);
  const today = new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Moscow'}).format(new Date());
  await sync({[today]:{plan:{goal:1850,p:0},meals:[{items:[{grams:250,g0:500,fat:'heavy',kcal_100:100}]}]}});
  const summary = (await api('users/'+aid,undefined,b.cookie)).data.user.summary;
  assert.equal(summary.kcal,340);
  assert.equal(summary.goal,1850);
  assert.equal(summary.pGoal,0);
});
test('помощник отправляет только числа за выбранный период и требует вход', async () => {
  const { cookie } = await api('auth/register', {username:'coachtest',name:'Test',password:'sandbox'});
  for (const days of [1,30]) {
    const facts = { days, logged:days, kcal:1900, p:100, f:60, c:240, goal:2000, pGoal:120, lightDays:0, waterDays:1 };
    assert.equal((await api('advice',facts)).status,401);
    const r = await api('advice',{...facts,secret:'ignore'},cookie);
    assert.match(r.data.tip,/Проверьте/);
    assert.deepEqual(JSON.parse(requests.at(-1).messages[1].content),facts);
  }
});
test('офлайн-комплект имеет версию и все ресурсы доступны', async () => {
  const sw = await (await fetch(origin + '/sw.js')).text();
  assert.match(sw, /hf-shell-[0-9a-f]{20}/);
  const files = [...sw.match(/const files = \[([^\]]+)\]/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
  const html = await (await fetch(origin)).text();
  for (const [, path] of html.matchAll(/<script defer src="(.+?)"/g)) assert.ok(files.includes(path));
  for (const path of files) {
    const r = await fetch(origin+path);assert.equal(r.status,200);await r.arrayBuffer();
  }
});
