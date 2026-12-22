// بديل "sdk" الخاص بـ Telegram Serverless، بنفس الأسماء والسلوك، فوق Durable Object واحد.
import { compile } from './sqlite.js';

export * from './sqlite.js';

let storage;
let token;
let root;

/** تُستدعى مرة واحدة عند تشغيل BotObject. */
export function init(ctx, env) {
  storage = ctx.storage;
  token = env.BOT_TOKEN?.trim();
  root = env.TELEGRAM_API || 'https://api.telegram.org';   // يتغير في الاختبارات فقط
  for (const ddl of [
    'CREATE TABLE IF NOT EXISTS _kv (key TEXT PRIMARY KEY, value TEXT NOT NULL, expires INTEGER)',
    'CREATE TABLE IF NOT EXISTS _tasks (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, input TEXT NOT NULL, run_at INTEGER NOT NULL)',
  ]) storage.sql.exec(ddl);
}

// ───────────── db ─────────────
const exec = (text, ...params) => storage.sql.exec(text, ...params).toArray();
const query = (q) => {
  const { text, params } = compile(q);
  return exec(text, ...params);
};
export const db = {
  all: async (q) => query(q),
  get: async (q) => query(q)[0] ?? null,
  run: async (q) => {
    const rows = query(q);
    return { rows, rowsAffected: exec('SELECT changes() AS n')[0].n };
  },
};

// ───────────── kv ─────────────
const now = () => Math.floor(Date.now() / 1000);
const read = (key) => exec('SELECT value FROM _kv WHERE key = ? AND (expires IS NULL OR expires > ?)', key, now())[0];
const write = (key, value, ttl) => {
  exec('INSERT OR REPLACE INTO _kv (key, value, expires) VALUES (?, ?, ?)', key, JSON.stringify(value), ttl ? now() + ttl : null);
  return true;
};
// كل عملية هنا متزامنة بالكامل داخل Durable Object واحد، لذلك فهي ذرية (atomic)
export const kv = {
  get: async (key) => {
    const row = read(key);
    return row ? JSON.parse(row.value) : null;
  },
  set: async (key, value, { ttl } = {}) => write(key, value, ttl),
  add: async (key, value, { ttl } = {}) => (read(key) ? false : write(key, value, ttl)),
  delete: async (key) => {
    const existed = !!read(key);
    exec('DELETE FROM _kv WHERE key = ?', key);
    return existed;
  },
};
export const cleanup = () => exec('DELETE FROM _kv WHERE expires <= ?', now());

// ───────────── cache: في الذاكرة فقط ─────────────
const memory = new Map();
export const cache = {
  incr: async (key, delta = 1, { ttl = 3600 } = {}) => {
    if (memory.size > 5000) memory.clear();
    const old = memory.get(key);
    const item = old && old.expires > now() ? old : { value: 0, expires: now() + ttl };
    item.value += delta;
    memory.set(key, item);
    return item.value;
  },
};

// ───────────── tasks: جدول + منبّه (alarm) ─────────────
export const tasks = {
  enqueue: async (name, input = {}, { delay = 0 } = {}) => {
    exec('INSERT INTO _tasks (name, input, run_at) VALUES (?, ?, ?)', name, JSON.stringify(input), Date.now() + delay * 1000);
    await schedule();
  },
};
export async function schedule() {
  const { at } = exec('SELECT min(run_at) AS at FROM _tasks')[0];
  if (at !== null) await storage.setAlarm(Math.max(at, Date.now()));
}
/** يأخذ مهمة مستحقة ويحذفها قبل تشغيلها: كل مهمة تعمل مرة واحدة على الأكثر. */
export function takeTask() {
  const task = exec('DELETE FROM _tasks WHERE id = (SELECT id FROM _tasks WHERE run_at <= ? ORDER BY run_at, id LIMIT 1) RETURNING *',
    Date.now())[0];
  return task && { name: task.name, input: JSON.parse(task.input) };
}

// ───────────── Bot API ─────────────
export class BotApiError extends Error {
  constructor(method, { error_code, description, parameters = {} }) {
    super(`${method}: ${description}`);
    Object.assign(this, { name: 'BotApiError', method, code: error_code, description, parameters });
  }
}
export class InputFile {
  constructor(bytes, name, { type } = {}) { Object.assign(this, { bytes, name, type }); }
}

/** أخطاء الشبكة قد تحتوي على الرابط وفيه التوكن، لذلك لا نمرر نصها. */
const request = (path, options) => fetch(`${root}${path}`, options).catch(() => {
  throw new Error('Telegram is unreachable');
});

async function call(method, params = {}) {
  let body = params;
  const files = Object.entries(params).filter(([, v]) => v instanceof InputFile);
  if (files.length) {
    body = new FormData();
    for (const [k, v] of Object.entries(params)) {
      if (v instanceof InputFile) body.append(k, new File([v.bytes], v.name, { type: v.type }));
      else if (v !== undefined) body.append(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
    }
  }
  const res = await request(`/bot${token}/${method}`, {
    method: 'POST',
    ...(files.length ? { body } : { body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }),
  });
  const data = await res.json().catch(() => ({ ok: false, error_code: res.status, description: `HTTP ${res.status}` }));
  if (!data.ok) throw new BotApiError(method, data);
  return data.result;
}

async function getFileContent(fileId) {
  const { file_path } = await call('getFile', { file_id: fileId });
  const res = await request(`/file/bot${token}/${file_path}`);
  if (!res.ok) throw new Error(`file download failed: HTTP ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

export const api = new Proxy({}, {
  get: (_, method) => (method === 'getFileContent' ? getFileContent : (params) => call(method, params)),
});
