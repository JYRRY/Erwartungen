// محاكي صغير لمنصة Telegram Serverless: SQLite حقيقية + Bot API وهمية تسجل كل ما يُرسل
import { DatabaseSync } from 'node:sqlite';

// ── sql`...` ──
class Sql { constructor(strings, values) { this.strings = strings; this.values = values; } }
export const sql = (strings, ...values) => new Sql(strings, values);
const compile = (q) => {
  const params = [];
  const text = q.strings.reduce((out, s, i) => {
    if (i === 0) return s;
    const v = q.values[i - 1];
    if (v === undefined) throw new Error(`undefined parameter in: ${q.strings.join('?')}`);
    params.push(typeof v === 'boolean' ? Number(v) : v);
    return `${out}?${s}`;
  }, '');
  return { text, params };
};

// ── schema DSL ──
class Column {
  constructor(name, type) { this.name = name; this.ddl = `${name} ${type}`; }
  primaryKey(o) { this.ddl += ` PRIMARY KEY${o?.autoIncrement ? ' AUTOINCREMENT' : ''}`; return this; }
  notNull() { this.ddl += ' NOT NULL'; return this; }
  unique() { this.ddl += ' UNIQUE'; return this; }
  default(v) { this.ddl += ` DEFAULT ${v instanceof Sql ? v.strings.join('') : typeof v === 'string' ? `'${v}'` : v}`; return this; }
}
export const integer = (n) => new Column(n, 'INTEGER');
export const text = (n) => new Column(n, 'TEXT');
export const index = (name) => ({ on: (...c) => (t) => `CREATE INDEX ${name} ON ${t} (${c.map((x) => x.name)})` });
export const unique = (name) => ({ on: (...c) => (t) => `CREATE UNIQUE INDEX ${name} ON ${t} (${c.map((x) => x.name)})` });
export const table = (name, columns, extras) => ({
  ddl: [`CREATE TABLE ${name} (${Object.values(columns).map((c) => c.ddl).join(', ')})`,
    ...Object.values(extras?.(columns) ?? {}).map((f) => f(name))],
});

let sqlite;
const query = (q) => {
  const { text, params } = compile(q);
  return sqlite.prepare(text).all(...params).map((r) => ({ ...r }));
};
export const db = {
  all: async (q) => query(q),
  get: async (q) => query(q)[0] ?? null,
  run: async (q) => {
    const rows = query(q);
    return { rows, rowsAffected: sqlite.prepare('SELECT changes() AS n').get().n };
  },
};

// ── kv / cache ──
const store = () => {
  const m = new Map();
  return {
    m,
    get: async (k) => m.get(k) ?? null,
    set: async (k, v) => { m.set(k, JSON.parse(JSON.stringify(v))); return true; },
    add: async (k, v) => (m.has(k) ? false : (m.set(k, v), true)),
    delete: async (k) => m.delete(k),
    incr: async (k, d = 1) => { m.set(k, (m.get(k) ?? 0) + d); return m.get(k); },
  };
};
export const kv = store();
export const cache = store();

// ── tasks ──
export const queued = [];
export const tasks = { enqueue: async (name, input = {}) => { queued.push({ name, input: JSON.parse(JSON.stringify(input)) }); } };
export async function drainTasks() {
  while (queued.length) {
    const { name, input } = queued.shift();
    await (await import(`../tgcloud/tasks/${name}.js`)).default(input, { task: { name } });
  }
}

// ── Bot API ──
export class BotApiError extends Error {
  constructor(code, description, parameters) { super(description); Object.assign(this, { code, description, parameters }); }
}
export class InputFile { constructor(bytes, name) { Object.assign(this, { bytes, name }); } }
export const world = {};
export const calls = [];
export const api = new Proxy({}, {
  get: (_, method) => async (p) => {
    if (method === 'getFileContent') {
      if (!world.files[p]) throw new BotApiError(400, 'Bad Request: invalid file_id');
      return world.files[p];
    }
    const custom = world.api[method]?.(p);
    if (custom === undefined) {
      if (p?.chat_id && world.blocked.has(p.chat_id)) throw new BotApiError(403, 'Forbidden: bot was blocked by the user');
      if (p?.text?.length > 4096) throw new BotApiError(400, 'Bad Request: message is too long');
      for (const b of p?.reply_markup?.inline_keyboard?.flat() ?? []) {
        if (b.callback_data && Buffer.byteLength(b.callback_data) > 64) throw new BotApiError(400, 'BUTTON_DATA_INVALID');
      }
    }
    calls.push({ method, ...p });
    return custom ?? true;
  },
});

export async function reset() {
  sqlite = new DatabaseSync(':memory:');
  for (const t of Object.values(await import('../tgcloud/schema.js'))) for (const d of t.ddl) sqlite.exec(d);
  kv.m.clear(); cache.m.clear(); calls.length = 0; queued.length = 0;
  Object.assign(world, { files: {}, blocked: new Set(), channel: new Map(), group: new Map(), botIsAdmin: true });
  world.api = {
    getChat: () => ({ id: -100, linked_chat_id: -200 }),
    getMe: () => ({ id: 999, username: 'jyry_bot' }),
    getChatMember: ({ chat_id, user_id }) => {
      if (!world.botIsAdmin) throw new BotApiError(400, 'Bad Request: CHAT_ADMIN_REQUIRED');
      if (user_id === 999) return { status: 'administrator' };
      const status = (chat_id === -200 ? world.group : world.channel).get(user_id);
      if (status) return { status };
      throw new BotApiError(400, 'Bad Request: PARTICIPANT_ID_INVALID');
    },
  };
}
