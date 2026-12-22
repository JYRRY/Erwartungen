// مدخل Cloudflare: يستقبل تحديثات تيليجرام ويمررها إلى نفس handlers/ و tasks/ الموجودة في tgcloud/
import { DurableObject } from 'cloudflare:workers';
import { api, cleanup, init, kv, schedule, takeTask } from './sdk.js';
import * as schema from '../tgcloud/schema.js';
import message from '../tgcloud/handlers/message.js';
import callback_query from '../tgcloud/handlers/callback_query.js';
import card from '../tgcloud/tasks/card.js';
import daily from '../tgcloud/tasks/daily.js';
import followup from '../tgcloud/tasks/followup.js';
import notify from '../tgcloud/tasks/notify.js';

const handlers = { message, callback_query };
const tasks = { card, daily, followup, notify };

/** سر الـ webhook مشتق من التوكن، فلا نحتاج إلى سر ثانٍ. */
async function webhookSecret(token) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`webhook:${token.trim()}`));
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
/** مقارنة بزمن ثابت */
function same(a, b) {
  const [x, y] = [a, b].map((s) => new TextEncoder().encode(s));
  return x.length === y.length && crypto.subtle.timingSafeEqual(x, y);
}

/** ينشئ الجدول إذا لم يكن موجوداً، ويضيف أي عمود جديد إلى جدول قديم دون لمس بياناته. */
function migrate(sql, table) {
  const [create, ...indexes] = table.ddl;
  sql.exec(create);
  const existing = new Set(sql.exec(`SELECT name FROM pragma_table_info('${table.name}')`).toArray().map((c) => c.name));
  for (const c of table.columns) if (!existing.has(c.name)) sql.exec(`ALTER TABLE ${table.name} ADD COLUMN ${c.ddl}`);
  for (const ddl of indexes) sql.exec(ddl);
}

export class BotObject extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    init(ctx, env);
    for (const t of Object.values(schema)) migrate(ctx.storage.sql, t);
  }

  async update(update) {
    const type = Object.keys(handlers).find((k) => update[k]);
    if (type) await handlers[type](update[type], { update });
  }

  async cron() {
    cleanup();
    await daily({}, { task: { name: 'daily' } });
  }

  /** المنبّه: يشغل المهام المستحقة. خطأ في مهمة لا يوقف البقية ولا يعيدها. */
  async alarm() {
    for (let t; (t = takeTask());) {
      try {
        await tasks[t.name](t.input, { task: { name: t.name } });
      } catch (e) {
        console.error(`task ${t.name} failed:`, e);
      }
    }
    await schedule();
  }

  async setup(origin) {
    const me = await api.getMe();
    await kv.set('webapp_url', `${origin}/`);
    await api.setWebhook({
      url: `${origin}/telegram`,
      secret_token: await webhookSecret(this.env.BOT_TOKEN),
      allowed_updates: Object.keys(handlers),
      max_connections: 20,
    });
    return me.username;
  }
}

const page = (text, status = 200) => new Response(
  `<!DOCTYPE html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width">` +
  `<title>JYRY ERWARTUNGEN</title><body style="font:18px/1.7 system-ui;max-width:34rem;margin:3rem auto;padding:0 1rem">${text}`,
  { status, headers: { 'content-type': 'text/html; charset=utf-8' } },
);

async function setupPage(bot, env, origin) {
  if (!env.BOT_TOKEN) {
    return page('❌ لم يُضف توكن البوت بعد.<br><br>في Cloudflare: Settings ← Variables and Secrets ← Add. ' +
      'النوع <b>Secret</b>، الاسم <b dir="ltr">BOT_TOKEN</b>، والقيمة من BotFather. ثم أعد فتح هذه الصفحة.', 503);
  }
  try {
    const username = await bot.setup(origin);
    return page(`✅ البوت يعمل: <b dir="ltr">@${username}</b><br><br>الخطوة الأخيرة: من حساب مالك القناة أرسل له ` +
      `<b dir="ltr">/admin</b><br><br><a href="https://t.me/${username}">افتح البوت</a>`);
  } catch (e) {
    console.error('setup failed:', e);
    return page(/Unauthorized|Not Found/.test(e.message)
      ? '❌ توكن البوت غير صحيح. انسخه مرة أخرى من BotFather إلى BOT_TOKEN.'
      : '❌ تعذر الاتصال بتيليجرام. أعد فتح الصفحة بعد دقيقة.', 502);
  }
}

export default {
  async fetch(request, env) {
    const { pathname, origin } = new URL(request.url);
    const bot = env.BOT.get(env.BOT.idFromName('main'), { locationHint: 'weur' });
    if (pathname === '/setup' && request.method === 'GET') return setupPage(bot, env, origin);
    if (pathname === '/telegram' && request.method === 'POST') {
      const given = request.headers.get('x-telegram-bot-api-secret-token') ?? '';
      if (!env.BOT_TOKEN || !same(given, await webhookSecret(env.BOT_TOKEN))) return new Response('forbidden', { status: 403 });
      await bot.update(await request.json());
      return new Response('ok');
    }
    return new Response('not found', { status: 404 });
  },
  async scheduled(_event, env) {
    if (env.BOT_TOKEN) await env.BOT.get(env.BOT.idFromName('main')).cron();
  },
};
