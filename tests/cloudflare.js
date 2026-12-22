// اختبار شامل على محرك Cloudflare الحقيقي (workerd) مع خادم تيليجرام وهمي: npm run test:cloudflare
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const TOKEN = '123:TEST';
const SECRET = createHash('sha256').update(`webhook:${TOKEN}`).digest('hex');
const [PORT, TG_PORT] = [8791, 8792];
const BASE = `http://127.0.0.1:${PORT}`;
const calls = [];
const files = {};
const members = new Set();

// ── تيليجرام وهمي ──
const telegram = createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks);
  const [, bot, method] = req.url.split('/');
  if (bot === 'file') return res.end(files[req.url.split('/').at(-1)]);
  const reply = (status, data) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(data));
  if (bot !== `bot${TOKEN}`) return reply(401, { ok: false, error_code: 401, description: 'Unauthorized' });
  const multipart = req.headers['content-type']?.startsWith('multipart/');
  const p = multipart ? { raw } : JSON.parse(raw);
  calls.push({ method, ...p });
  const fail = (code, description) => reply(code, { ok: false, error_code: code, description });
  if (method === 'getChatMember') {
    if (p.user_id === 1) return reply(200, { ok: true, result: { status: 'creator' } });
    if (p.user_id === 999) return reply(200, { ok: true, result: { status: 'administrator' } });
    if (!members.has(p.user_id)) return fail(400, 'Bad Request: PARTICIPANT_ID_INVALID');
    return reply(200, { ok: true, result: { status: 'member' } });
  }
  const results = {
    getMe: { id: 999, username: 'jyry_bot' }, getChat: { id: -100, linked_chat_id: -200 }, getFile: { file_path: p.file_id },
  };
  reply(200, { ok: true, result: results[method] ?? true });
});
await new Promise((r) => telegram.listen(TG_PORT, r));

// ── Cloudflare محلي ──
const data = mkdtempSync(join(tmpdir(), 'jyry-cf-'));
let worker;
async function start() {
  let log = '';
  worker = spawn('node_modules/.bin/wrangler', ['dev', '--port', PORT, '--persist-to', data, '--test-scheduled',
    '--var', `BOT_TOKEN:${TOKEN}`, '--var', `TELEGRAM_API:http://127.0.0.1:${TG_PORT}`],
  { detached: true, env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true' } });
  for (const s of [worker.stdout, worker.stderr]) s.on('data', (d) => { log += d; });
  worker.log = () => log;
  for (let i = 0; i < 120; i++) {
    if (await fetch(BASE).then((r) => r.ok, () => false)) return;
    await sleep(250);
  }
  throw new Error(`wrangler did not start:\n${log}`);
}
const stop = () => new Promise((r) => { worker.once('exit', r); process.kill(-worker.pid, 'SIGTERM'); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(check, what) {
  for (let i = 0; i < 60; i++) { if (check()) return; await sleep(100); }
  throw new Error(`timeout: ${what}\n${worker.log()}`);
}

let updateId = 0;
const post = (body, secret = SECRET) => fetch(`${BASE}/telegram`, {
  method: 'POST', body: JSON.stringify(body), headers: { 'x-telegram-bot-api-secret-token': secret },
});
const person = (id) => ({ id, first_name: `S${id}`, username: `user${id}` });
const say = (id, m) => post({ update_id: ++updateId,
  message: { from: person(id), chat: { id, type: 'private' }, ...(typeof m === 'string' ? { text: m } : m) } });
const press = (id, d) => post({ update_id: ++updateId,
  callback_query: { id: 'q', from: person(id), data: d, message: { message_id: 1, chat: { id, type: 'private' } } } });
const texts = (id) => calls.filter((c) => c.chat_id === id && c.text).map((c) => c.text);
const last = (id) => texts(id).at(-1) ?? '';
const inDays = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10).split('-').reverse().join('.');

async function register(id, size) {
  members.add(id);
  await say(id, '/start');
  await press(id, 'lang:ar');
  await say(id, `u${id}@gmail.com`);
  if (/دولة<\/b> ستمتحن/.test(last(id))) await press(id, 'bx');
  await say(id, 'العراق - أربيل');
  await say(id, { web_app_data: { data: inDays(20) } });
  files[`f${id}`] = Buffer.concat([Buffer.from(`%PDF-1.7 ${id}`), Buffer.alloc(size, 7)]);
  await say(id, { document: { file_id: `f${id}`, file_unique_id: `u${id}`, file_name: 'Prüfungseinladung.pdf', mime_type: 'application/pdf', file_size: size } });
  assert.match(last(id), /راجع طلبك/);
  await press(id, 'submit');
}

try {
  await start();
  assert.match(await (await fetch(BASE)).text(), /تاريخ امتحان الكتابة/);                 // صندوق التاريخ
  assert.match(await (await fetch(`${BASE}/setup`)).text(), /البوت يعمل/);
  const hook = calls.find((c) => c.method === 'setWebhook');
  assert.equal(hook.url, `${BASE}/telegram`);
  assert.equal(hook.secret_token, SECRET);
  assert.equal((await post({ update_id: 1 }, 'wrong')).status, 403);
  assert.equal((await fetch(`${BASE}/other`)).status, 404);
  console.log('ok - الإعداد والحماية');

  await say(1, '/admin');
  assert.match(last(1), /فحص الإعدادات/);
  assert.ok(!last(1).includes('❌'), last(1));
  const t = Date.now();
  await register(5, 9.9 * 1024 * 1024);                                                    // أكبر ملف مسموح تقريباً
  console.log(`ok - رحلة طالب كاملة مع ملف 9.9MB (${Date.now() - t}ms)`);
  await register(6, 1000);
  const box = calls.find((c) => c.reply_markup?.keyboard)?.reply_markup.keyboard[0][0];
  assert.match(box.web_app.url, /\?lang=ar$/);
  await until(() => texts(1).some((x) => x.includes('هل تؤكد')) && texts(1).some((x) => x.includes('طلب تسجيل موعد #1')), 'request card');
  await press(1, 'ok:1');
  await press(1, 'ok:2');
  assert.match(last(5), /تم تأكيد موعدك/);

  await stop();
  await start();
  await say(1, '/next');
  assert.match(last(1), /@user5، @user6/);
  console.log('ok - البيانات باقية بعد إعادة التشغيل');

  await say(1, `/move 1 ${inDays(3)}`);
  await until(() => /المعهد أجّل موعدك/.test(last(5)) && /المعهد أجّل موعدك/.test(last(6)), 'background task');
  console.log('ok - إشعارات الخلفية');

  await say(1, '/export');
  const xlsx = calls.find((c) => c.method === 'sendDocument' && c.raw)?.raw;
  assert.ok(xlsx?.includes('JYRY-Erwartungen-') && xlsx.includes('PK\u0003\u0004'));
  await fetch(`${BASE}/__scheduled?cron=0+7-12+*+*+*`);
  if (new Date().getUTCHours() >= 8) await until(() => /تذكيرك اليومي/.test(last(1)), 'daily reminder');
  console.log('ok - Excel والتذكير اليومي');
  assert.ok(!/failed|Uncaught/.test(worker.log()), worker.log());
} finally {
  await stop();
  telegram.close();
  rmSync(data, { recursive: true, force: true });
}
