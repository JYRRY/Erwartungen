import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, mock, test } from 'node:test';
import { BotApiError, cache, calls, db, drainTasks, kv, queued, reset, sql, world } from './fake-sdk.js';
import onMessage from '../tgcloud/handlers/message.js';
import onCallback from '../tgcloud/handlers/callback_query.js';
import propose from '../tgcloud/tasks/propose.js';
import { mark } from '../tgcloud/lib/marks.js';
import daily from '../tgcloud/tasks/daily.js';
import examday from '../tgcloud/tasks/examday.js';
import { sha256, utf8 } from '../tgcloud/lib/bytes.js';
import { addDays, berlin, fmt, parseDate, today } from '../tgcloud/lib/dates.js';
import { clean, format } from '../tgcloud/lib/format.js';
import { parseBranch, parseBranchNames } from '../tgcloud/lib/tg.js';
import { ADMIN_HELP, ar } from '../tgcloud/lib/texts.js';
import { COMMANDS } from '../tgcloud/lib/admin.js';
import { de } from '../tgcloud/lib/texts-de.js';

const OWNER = 1;
let updateId = 0;
const people = new Map();
const from = (id) => ({ id, first_name: `Student${id}`, ...(people.get(id) ?? { username: `user${id}` }) });
const say = (id, m, uid = ++updateId) => {
  const message = { from: from(id), chat: { id, type: 'private' }, ...(typeof m === 'string' ? { text: m } : m) };
  return onMessage(message, { update: { update_id: uid, message } });
};
const press = async (id, data) => {
  const q = { id: 'cb', from: from(id), data, message: { message_id: 7, chat: { id, type: 'private' } } };
  await onCallback(q, { update: { update_id: ++updateId, callback_query: q } });
  if (data === 'submit') await drainTasks();                // بطاقة الأدمن تُرسل في الخلفية
};
const pdf = (id, content = `file-${id}`, name = 'Buchungsbestätigung.pdf') => {
  const file_id = `F${content}`;
  world.files[file_id] = utf8(`%PDF-1.7 ${content}`);
  return say(id, { document: { file_id, file_name: name, mime_type: 'application/pdf', file_size: 1000 } });
};
/** النص كما يقرؤه الإنسان: بدون وسوم الإيموجي وعلامات الاتجاه */
const readable = (s) => clean(s.replace(/<\/?tg-emoji[^>]*>/g, ''));
const sentTo = (id) => calls.filter((c) => c.chat_id === id && c.text).map((c) => readable(c.text));
const last = (id) => sentTo(id).at(-1) ?? '';
const buttons = (id) => calls.filter((c) => c.chat_id === id && c.reply_markup?.inline_keyboard).at(-1)
  .reply_markup.inline_keyboard.flat();
const exam = (id) => db.get(sql`SELECT * FROM exams WHERE id = ${id}`);
const inDays = (n) => fmt(addDays(today(), n));
const join2 = (id) => { world.channel.set(id, 'member'); world.group.set(id, 'member'); };

/** أول /start يسأل عن اللغة */
async function begin(id, lang = 'ar') {
  await say(id, '/start');
  if (/Wähle deine Sprache/.test(last(id))) await press(id, `lang:${lang}`);
}

/** ينهي موعداً: نعم انتهى، نعم سجلت التجربة */
async function finish(id) {
  await say(OWNER, `/done ${id}`);
  await press(OWNER, `q1y:${id}`);
  await press(OWNER, `q2y:${id}`);
}

/** يسجل طالباً كاملاً ويقدم طلب موعد */
async function register(id, { date = inDays(30), place = 'العراق - أربيل', file } = {}) {
  join2(id);
  await begin(id);
  await say(id, `user${id}@gmail.com`);
  await press(id, 'new');
  if ((await db.all(sql`SELECT 1 FROM branches WHERE active = 1`)).length) await press(id, 'bx');
  await say(id, place);
  await say(id, date);
  await pdf(id, file);
  await press(id, 'submit');
}

beforeEach(async () => {
  await reset();
  people.clear();
  world.channel.set(OWNER, 'creator');
  world.group.set(OWNER, 'creator');
  await say(OWNER, '/admin');
  calls.length = 0;
});

test('رحلة الطالب كاملة حتى التأكيد', async () => {
  await begin(5);
  assert.match(last(5), /اشترك في القناتين/);
  assert.deepEqual(buttons(5).map((b) => b.url ?? b.callback_data),
    ['https://t.me/JYRYGROUP', 'https://t.me/+O7svcUYujCc0MWFk', 'sub']);

  world.channel.set(5, 'member');
  await press(5, 'sub');
  assert.match(calls.at(-1).text, /لم تكتمل/);
  assert.equal(calls.at(-1).show_alert, true);

  world.group.set(5, 'member');
  await press(5, 'sub');
  assert.match(last(5), /Gmail فقط/);
  for (const bad of ['a@yahoo.com', 'a@gmail.com.evil.com', 'gmail.com', 'a b@gmail.com', '@gmail.com']) {
    await say(5, bad);
    assert.match(last(5), /غير مقبول/, bad);
  }
  await say(5, 'Ahmad.B2@Gmail.com');
  assert.ok(sentTo(5).some((t) => t.includes('ahmad.b2@gmail.com')));
  assert.match(last(5), /اختر ما تريد/);
  await press(5, 'new');
  assert.match(last(5), /اكتب <b>الدولة/);               // قائمة الفروع فارغة ← كتابة يدوية

  await say(5, 'أربيل');
  assert.match(last(5), /لم أفهم/);
  await say(5, 'العراق - أربيل');
  assert.match(last(5), /ما تاريخ امتحان الكتابة/);

  for (const bad of ['5.9.2027', '05/09/2027', '2027-09-05', '31.02.2027', 'غداً']) {
    await say(5, bad);
    assert.match(last(5), /التاريخ غير مقبول/, bad);
  }
  await say(5, inDays(-1));
  assert.match(last(5), /مضى/);
  await say(5, inDays(2000));
  assert.match(last(5), /بعيد جداً/);
  await say(5, { web_app_data: { data: inDays(30) } });     // من صندوق التاريخ
  assert.match(last(5), /Buchungsbestätigung\.pdf/);

  await press(5, 'submit');
  assert.match(last(5), /أرسل الدليل أولاً/);
  await say(5, { photo: [{ file_id: 'x', file_size: 5 }] });
  assert.match(last(5), /نحتاج ملف <b>PDF/);
  world.files.fake = utf8('not a pdf');
  await say(5, { document: { file_id: 'fake', file_name: 'x.pdf', file_size: 9 } });
  assert.match(last(5), /ليس PDF سليماً/);
  await say(5, { document: { file_id: 'big', file_name: 'x.pdf', file_size: 11 * 1024 * 1024 } });
  assert.match(last(5), /أكبر من 10 MB/);
  await pdf(5, 'A');
  assert.match(last(5), /راجع طلبك/);
  await pdf(5, 'A');
  assert.match(last(5), /مرفق من قبل/);

  await press(5, 'submit');
  const texts = sentTo(5);
  assert.match(texts.at(-2), /لا تحذف هذه المحادثة/);
  assert.match(texts.at(-1), /تزويد الأدمن بتجربتك/);
  await press(5, 'submit');                                 // ضغطة ثانية
  assert.equal((await db.all(sql`SELECT 1 FROM requests`)).length, 1);

  const card = sentTo(OWNER).find((t) => t.includes('#1'));
  for (const part of ['@user5', 'ahmad.b2@gmail.com', 'العراق', 'أربيل', inDays(30), '➕']) assert.ok(card.includes(part), part);
  assert.ok(!card.includes('⚠️ اسم الملف'));
  assert.ok(calls.some((c) => c.method === 'sendDocument' && c.chat_id === OWNER && c.document === 'FA'));
  assert.deepEqual(buttons(OWNER).map((b) => b.callback_data ?? b.url), ['ok:1', 'no:1', 'au:1', 'https://t.me/user5']);

  await press(OWNER, 'ok:1');
  assert.match(last(5), /تم تأكيد موعدك/);
  assert.match(last(5), /t\.me\/JYRYGROUP/);
  assert.equal((await exam(1)).status, 'active');
  const before = sentTo(5).length;
  await press(OWNER, 'ok:1');
  assert.match(last(OWNER), /مؤكد من قبل/);
  assert.equal(sentTo(5).length, before);

  await say(5, '/warum');
  assert.match(last(5), /Teil 2/);
  await say(5, '/status');
  assert.match(last(5), /✅ مؤكد/);
});

test('بدون يوزر: شرح ثم متابعة من نفس المكان', async () => {
  people.set(6, {});
  join2(6);
  await begin(6);
  await say(6, 'x@gmail.com');
  assert.match(last(6), /ليس لديك يوزر/);
  await press(6, 'uguide');
  assert.match(last(6), /طريقة عمل يوزر/);
  await press(6, 'ucheck');
  assert.match(calls.at(-1).text, /لم يظهر/);
  people.set(6, { username: 'new_user' });
  await press(6, 'ucheck');
  assert.match(last(6), /اختر ما تريد/);
  assert.equal((await db.get(sql`SELECT username FROM students WHERE tg_id = 6`)).username, 'new_user');
});

test('الرفض مع سبب، ثم طلب جديد', async () => {
  await register(5);
  await press(OWNER, 'no:1');
  await press(OWNER, 'rj:1:2');
  assert.match(last(5), /التاريخ لا يطابق الدليل/);
  assert.equal((await db.all(sql`SELECT 1 FROM exams`)).length, 0);
  await press(5, 'new');
  assert.match(last(5), /الدولة/);
});

test('كشف نفس الملف عند طالبين والموعد المكرر', async () => {
  await register(5, { file: 'SAME' });
  calls.length = 0;
  await register(6, { file: 'SAME' });
  assert.ok(sentTo(OWNER).some((t) => t.includes('🚨') && t.includes('#1')));
  await press(OWNER, 'ok:1');
  await press(5, 'new');
  await press(5, 'bx');
  await say(5, 'العراق - اربيل');                            // نفس الفرع بإملاء مختلف
  await say(5, inDays(30));
  assert.match(last(5), /مسجل لديك من قبل/);
});

test('المعهد أجّل الموعد: ينتقل كل الطلاب ويصلهم إشعار', async () => {
  for (const id of [5, 6, 7]) await register(id);
  for (const r of [1, 2, 3]) await press(OWNER, `ok:${r}`);
  assert.equal((await db.all(sql`SELECT 1 FROM exams`)).length, 1);

  await say(5, '/change');
  await press(5, 'ch:1');
  await press(5, 'chp:1');
  await say(5, inDays(30));
  assert.match(last(5), /نفس التاريخ القديم/);
  await say(5, inDays(45));
  assert.match(last(5), /ملف PDF<\/b>[\s\S]*صورة واضحة/);
  world.files.shot = utf8('image');
  await say(5, { photo: [{ file_id: 'small' }, { file_id: 'shot', file_size: 5 }] });   // صورة تكفي هنا
  await press(5, 'submit');
  assert.match(last(5), /سيتواصل معك الأدمن في أقرب وقت ممكن/);
  assert.ok(sentTo(OWNER).some((t) => t.includes('طلب تأجيل') && t.includes('2 من الطلاب الآخرين')));
  assert.ok(calls.some((c) => c.method === 'sendPhoto' && c.photo === 'shot'));

  // طالب آخر يبلغ عن نفس التأجيل قبل قرار الأدمن
  await press(6, 'chp:1');
  await say(6, inDays(45));
  await pdf(6, 'mail');
  await press(6, 'submit');

  calls.length = 0;
  await press(OWNER, 'ok:4');
  await drainTasks();
  assert.match(last(5), /تم تأكيد التأجيل/);
  for (const id of [6, 7]) assert.match(last(id), /المعهد أجّل موعدك/);
  assert.equal(sentTo(5).length, 1);
  assert.equal((await exam(1)).status, 'postponed');
  const moved = () => db.all(sql`SELECT exam_date FROM exams WHERE status = 'active'`);
  assert.deepEqual(await moved(), [{ exam_date: addDays(today(), 45) }]);

  calls.length = 0;
  await press(OWNER, 'ok:5');                                // الطلب المكرر لا يغير شيئاً ولا يزعج أحداً
  await drainTasks();
  assert.equal(sentTo(7).length, 0);
  assert.deepEqual(await moved(), [{ exam_date: addDays(today(), 45) }]);
  await say(OWNER, '/next');
  assert.match(last(OWNER), /المستحق الآن في كل فرع \(1\)[\s\S]*🟢 <b>أربيل<\/b>/);
  await press(OWNER, 'br:1');
  assert.ok(['@user5', '@user6', '@user7'].every((n) => last(OWNER).includes(n)));
});

test('المعهد ألغى الموعد', async () => {
  for (const id of [5, 6]) { await register(id); await press(OWNER, `ok:${id - 4}`); }
  await press(5, 'chc:1');
  await pdf(5, 'cancel-mail');
  await press(5, 'submit');
  await press(OWNER, 'ok:3');
  await drainTasks();
  assert.match(last(5), /تم تأكيد الإلغاء/);
  assert.match(last(6), /المعهد ألغى هذا الموعد/);
  assert.equal((await exam(1)).status, 'cancelled');
  await say(OWNER, '/next');
  assert.match(last(OWNER), /لا توجد مواعيد مفتوحة/);
});

test('لا يمكن لطالب تغيير موعد غيره أو استخدام أوامر الأدمن', async () => {
  await register(5);
  join2(6);
  await begin(6);
  await press(6, 'ok:1');
  await say(6, '/admin');
  await say(6, '/export');
  await press(6, 'chc:1');
  assert.equal((await db.get(sql`SELECT status FROM requests WHERE id = 1`)).status, 'pending');
  assert.equal((await kv.get('admin')).id, OWNER);
  assert.ok(!calls.some((c) => c.chat_id === 6 && c.method === 'sendDocument'));
  await press(OWNER, 'ok:1');
  await press(6, 'chc:1');
  assert.match(last(6), /انتهت هذه الخطوة/);
});

test('/add و /next لكل فرع، وسؤالا الإنهاء مع التراجع', async () => {
  await say(OWNER, `/add\n${inDays(20)} | الأردن | عمّان\n${inDays(10)} | العراق | أربيل\n٠٥.٠٩.٢٠٢٧، مصر، القاهرة\nسطر خطأ`);
  assert.match(last(OWNER), /تم حفظ: <b>3<\/b>/);
  assert.match(last(OWNER), /سطر خطأ/);
  await say(OWNER, `/add\n${inDays(25)} | العراق | أربيل\n${inDays(26)} | الأردن | عمّان`);
  await say(OWNER, '/next');                                    // أقرب موعد من كل فرع، مرتبة بالتاريخ
  const due = last(OWNER);
  assert.ok(due.indexOf(inDays(10)) > 0 && due.indexOf(inDays(10)) < due.indexOf(inDays(20)) && due.includes('القاهرة'));
  assert.ok(!due.includes(inDays(25)) && !due.includes(inDays(26)));
  const erbil = buttons(OWNER)[0].callback_data;
  await press(OWNER, erbil);
  assert.ok(last(OWNER).includes(inDays(10)) && last(OWNER).includes(inDays(25)) && !last(OWNER).includes('عمّان'));

  await say(OWNER, '/done');
  assert.match(last(OWNER), /أي موعد انتهى/);
  await press(OWNER, 'done:2');
  assert.match(last(OWNER), /السؤال 1 من 2[\s\S]*هل تم الانتهاء[\s\S]*لم يأتِ بعد/);
  await press(OWNER, 'q1n:2');
  assert.match(last(OWNER), /تم التراجع/);
  assert.equal((await exam(2)).awaiting_at, null);
  await press(OWNER, 'done:2');
  await press(OWNER, 'q1y:2');
  assert.match(last(OWNER), /السؤال 2 من 2[\s\S]*هل سجلت تجربة الطالب/);
  await press(OWNER, 'q2b:2');                                  // تراجع إلى السؤال الأول
  assert.match(last(OWNER), /السؤال 1 من 2/);
  await press(OWNER, 'q1y:2');
  await press(OWNER, 'q2n:2');
  assert.match(last(OWNER), /ننتظر تجربة الطالب/);
  assert.equal((await exam(2)).status, 'active');
  await press(OWNER, 'done:2');                                 // السؤال الأخير فقط
  assert.match(last(OWNER), /السؤال 2 من 2/);
  await press(OWNER, 'q2y:2');
  assert.equal((await exam(2)).status, 'done');
  assert.match(last(OWNER), /المستحق الآن في أربيل/);
  assert.ok(last(OWNER).includes(inDays(25)));                  // التالي في نفس الفرع
  await press(OWNER, 'q2y:2');
  assert.match(last(OWNER), /لا يوجد موعد نشط/);
  await press(OWNER, 'undo:2');
  assert.match(last(OWNER), /تم التراجع[\s\S]*أربيل/);
  assert.equal((await exam(2)).awaiting_at, null);
  await finish(1);
  await say(OWNER, `/move 2 ${inDays(12)}`);
  assert.match(last(OWNER), /تم التأجيل/);
  await say(OWNER, '/queue');
  assert.ok(last(OWNER).includes(inDays(12)) && !last(OWNER).includes(inDays(10)));
  await say(OWNER, `/drop ${(await db.get(sql`SELECT id FROM exams WHERE exam_date = ${addDays(today(), 12)}`)).id}`);
  assert.match(last(OWNER), /أُلغي/);
  await say(OWNER, '/drop 999');
  assert.match(last(OWNER), /لا يوجد موعد نشط/);
});

test('/add: قائمة طويلة مع تكرار، وإضافة الأسماء الألمانية لاحقاً لا تكرر الفروع', async () => {
  const lines = Array.from({ length: 100 }, (_, i) => `${inDays(5 + (i % 50))} | دولة${i % 9} | مدينة${i % 45}`);
  await say(OWNER, `/add\n${[...lines, ...lines, `${inDays(9)} | مصر | القاهرة`, `${inDays(9)} | مصر | القاهره`].join('\n')}`);
  const n = async (t) => (await db.all(sql([`SELECT 1 FROM ${t}`]))).length;
  assert.deepEqual([await n('branches'), await n('exams')], [46, 101]);
  await say(OWNER, '/addbranch\nمصر | القاهرة | Ägypten | Kairo\nمصر | الإسكندرية | Ägypten | Alexandria');
  await say(OWNER, `/add\n${inDays(9)} | Ägypten | Kairo`);
  assert.deepEqual([await n('branches'), await n('exams')], [47, 101]);
  const id = (await db.get(sql`SELECT id FROM branches WHERE city = 'القاهرة'`)).id;
  await say(OWNER, `/delbranch ${id}`);
  await say(OWNER, '/addbranch\nمصر | القاهرة');                 // يعود ويحتفظ باسمه الألماني
  assert.deepEqual(await db.get(sql`SELECT active, city_de FROM branches WHERE id = ${id}`), { active: 1, city_de: 'Kairo' });
});

test('قائمة الفروع: دولة ثم مدينة مع صفحات', async () => {
  const many = Array.from({ length: 25 }, (_, i) => `دولة${String(i).padStart(2, '0')} | مدينة${i}`).join('\n');
  await say(OWNER, `/addbranch\n${many}\nدولة00 | مدينة ثانية`);
  await register(5).catch(() => {});
  await press(5, 'new');
  assert.equal(buttons(5).filter((b) => b.callback_data.startsWith('c:')).length, 20);
  await press(5, 'cp:1');
  assert.equal(buttons(5).filter((b) => b.callback_data.startsWith('c:')).length, 5);
  await press(5, 'c:1:0');
  const cities = buttons(5).filter((b) => b.callback_data.startsWith('b:'));
  assert.equal(cities.length, 2);
  await press(5, cities[0].callback_data);
  assert.match(last(5), /ما تاريخ/);
});

test('التذكير اليومي مرة واحدة، وتنبيه الساعة 2 ظهراً يوم الامتحان للأدمن والطالب', async (t) => {
  await register(5, { date: inDays(3) });
  await press(OWNER, 'ok:1');
  await register(6, { date: inDays(3) });                     // يبقى معلقاً
  calls.length = 0;
  const base = Date.now();
  const at = (days, hourUtc) => {
    const d = new Date(base + days * 864e5);
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), hourUtc);
  };
  mock.timers.enable({ apis: ['Date'], now: at(1, 5) });
  t.after(() => mock.timers.reset());
  await daily({}, {});
  assert.equal(calls.length, 0);                             // مبكر جداً
  mock.timers.setTime(at(1, 9));
  await daily({}, {});
  await daily({}, {});
  await drainTasks();
  assert.equal(sentTo(OWNER).length, 1);
  assert.match(last(OWNER), /عاجل[\s\S]*أربيل[\s\S]*طلبات تسجيل بانتظارك: 1/);   // الامتحان بعد يومين
  assert.equal(sentTo(5).length, 0);

  calls.length = 0;
  mock.timers.setTime(at(3, 12));                            // 13:00 في ألمانيا شتاءً: مبكر
  await examday({}, {});
  assert.equal(queued.length, 0);
  mock.timers.setTime(at(3, 13));                            // 14:00
  await examday({}, {});
  await examday({}, {});
  await drainTasks();
  assert.equal(sentTo(OWNER).length, 1);
  assert.match(last(OWNER), /موعد اليوم انتهى[\s\S]*أربيل[\s\S]*اليوم[\s\S]*@user5/);
  assert.equal(sentTo(5).length, 1);
  assert.match(last(5), /لا تنسَ أن تخبر الأدمن عن تجربتك[\s\S]*@user1/);
  assert.deepEqual([buttons(5).length, buttons(5)[0].text, buttons(5)[0].url], [1, 'أرسل تجربتي للأدمن', 'https://t.me/user1']);
  assert.equal(sentTo(6).length, 0);                         // لم يؤكد الأدمن طلبه
  await press(OWNER, 'q1y:1');
  await press(OWNER, 'q2n:1');
  calls.length = 0;
  mock.timers.setTime(at(4, 13));
  await examday({}, {});
  await drainTasks();
  assert.match(last(OWNER), /السؤال 2 من 2/);                // يعود للسؤال الأخير فقط
  await daily({}, {});
  assert.equal(sentTo(5).length, 0);                         // مرة واحدة فقط
  assert.match(last(OWNER), /انتهى امتحانها/);
});

test('إشعار دفعات كبيرة بدون تكرار أو نسيان', async () => {
  await say(OWNER, `/add\n${inDays(20)} | العراق | أربيل`);
  for (let id = 100; id < 160; id++) {
    await db.run(sql`INSERT INTO students (tg_id, first_name) VALUES (${id}, 'x')`);
    await db.run(sql`INSERT INTO requests (student_id, kind, status, exam_id) VALUES (${id}, 'new', 'approved', 1)`);
  }
  world.blocked.add(110);
  let limited = 3;                                            // تيليجرام يطلب التمهل ثلاث مرات
  world.api.sendMessage = ({ chat_id }) => {
    if (chat_id >= 120 && limited-- > 0) throw new BotApiError(429, 'Too Many Requests', { retry_after: 2 });
  };
  await say(OWNER, '/drop 1');
  await drainTasks();
  const got = calls.filter((c) => c.chat_id >= 100 && c.method === 'sendMessage').map((c) => c.chat_id);
  assert.equal(got.length, 59);
  assert.equal(new Set(got).size, 59);
});

test('البوت ليس مشرفاً: تنبيه الأدمن مرة واحدة والطالب لا يمر', async () => {
  world.botIsAdmin = false;
  await begin(5);
  await begin(6);
  assert.match(last(5), /عطل مؤقت/);
  assert.equal(sentTo(OWNER).length, 1);
});

test('نفس التحديث لا يُنفذ مرتين، ورسائل المجموعة تُتجاهل', async () => {
  await say(OWNER, `/add\n${inDays(5)} | أ أ | ب ب\n${inDays(6)} | أ أ | ب ب`);
  const before = calls.length;
  await say(OWNER, '/queue', 5000);
  await say(OWNER, '/queue', 5000);
  assert.equal(calls.length, before + 1);
  const n = calls.length;
  await onMessage({ from: from(9), chat: { id: -200, type: 'supergroup' }, text: '/start' }, { update: { update_id: 1e6 } });
  assert.equal(calls.length, n);
});

test('الأسماء الخبيثة لا تكسر HTML ولا Excel', async () => {
  people.set(5, { username: 'user5', first_name: '=1+1 <b>&"' });
  await register(5);
  assert.ok(sentTo(OWNER).some((t) => t.includes('=1+1 &lt;b&gt;&amp;')));
  await say(OWNER, '/export');
  const { document } = calls.find((c) => c.method === 'sendDocument' && c.document.bytes);
  const file = join(mkdtempSync(join(tmpdir(), 'x-')), 'out.xlsx');
  writeFileSync(file, document.bytes);
  const py = 'import zipfile,sys,xml.dom.minidom as m\nz=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None\n' +
    'for n in z.namelist(): m.parseString(z.read(n))\nprint(z.read("xl/worksheets/sheet1.xml").decode())';
  const out = execFileSync('python3', ['-I', '-c', py, file], { encoding: 'utf8' });
  assert.match(out, /=1\+1 &lt;b&gt;/);
  assert.ok(!out.includes('<f>'));
});

test('الطالب الألماني لا يرى أي كلمة عربية في كل الرحلة', async () => {
  await say(OWNER, '/addbranch\nالعراق | أربيل | Irak | Erbil\nالأردن | عمّان | Jordanien | Amman');
  people.set(8, {});
  await say(8, '/start');
  assert.deepEqual(buttons(8).map((b) => b.callback_data), ['lang:ar', 'lang:de']);
  calls.length = 0;
  await press(8, 'lang:de');
  assert.match(last(8), /tritt bitte beiden Kanälen bei/);
  await press(8, 'sub');
  join2(8);
  await press(8, 'sub');
  await say(8, 'x@web.de');
  await say(8, 'x@gmail.com');
  await press(8, 'uguide');
  await press(8, 'ucheck');
  people.set(8, { username: 'hans_b2' });
  await press(8, 'ucheck');
  await say(8, 'blabla');
  assert.match(last(8), /nicht verstanden/);
  await say(8, '/filialen');
  assert.match(last(8), /<b>Irak<\/b>: Erbil/);
  await say(8, '/faq');
  for (let i = 0; i < de.faq.length; i++) await press(8, `f:${i}`);
  await press(8, 'fl');
  await say(8, '/frage');
  await press(8, 'q:1:0');
  await say(8, inDays(30));
  assert.match(last(8), /Erbil[\s\S]*nicht eingetragen/);
  assert.ok(calls.at(-1).text.includes('tg-emoji'));
  await press(8, 'qx');
  await press(8, 'new');
  assert.deepEqual(buttons(8).slice(0, 2).map((b) => b.text), ['Irak', 'Jordanien']);
  await press(8, 'c:1:0');
  await press(8, 'bx');
  await say(8, 'Erbil');
  await say(8, 'Irak - Erbil');                              // يُطابق الفرع العربي الموجود
  assert.match(last(8), /Irak – Erbil[\s\S]*Wann ist deine Prüfung/);
  await say(8, '1.1.2027');
  await say(8, inDays(-3));
  await say(8, inDays(30));
  await say(8, 'hallo');
  await pdf(8, 'D');
  assert.match(last(8), /Irak – Erbil[\s\S]*(Montag|Dienstag|Mittwoch|Donnerstag|Freitag|Samstag|Sonntag), [\s\S]*in 30 Tagen/);
  await press(8, 'submit');
  await say(8, '/status');
  const card = sentTo(OWNER).find((t) => t.includes('#1'));
  assert.ok(card.includes('العراق') && card.includes('الألمانية') && !card.includes('➕'), card);
  await press(OWNER, 'rj:1:2');
  assert.match(last(8), /Das Datum stimmt nicht/);
  cache.m.clear();                                            // حد 40 رسالة في الدقيقة لا يخص هذا الاختبار
  await say(8, '/status');
  assert.match(last(8), /Abgelehnt: Das Datum stimmt nicht/);

  await press(8, 'new');
  await press(8, 'b:1');
  await say(8, inDays(30));
  await pdf(8, 'D2');
  await press(8, 'submit');
  await press(OWNER, 'ok:2');
  assert.match(last(8), /Dein Termin ist bestätigt/);
  assert.equal((await db.all(sql`SELECT 1 FROM branches`)).length, 2);
  await say(8, '/warum');
  await say(8, '/change');
  await press(8, 'ch:1');
  await press(8, 'chp:1');
  await say(8, '❌ Abbrechen');
  await say(OWNER, `/move 1 ${inDays(40)}`);
  await drainTasks();
  assert.match(last(8), /Das Institut hat deinen Termin verschoben/);
  await say(8, '/start');

  const shown = calls.filter((c) => c.chat_id === 8 || c.method === 'answerCallbackQuery' || c.scope?.chat_id === 8);
  const leaks = JSON.stringify(shown.map(({ text, reply_markup, commands }) => ({ text, reply_markup, commands })))
    .replace(/للعربية: |Arabisch \(العربية\)/g, '').match(/.{0,40}[\u0600-\u06FF]+.{0,20}/g);
  assert.equal(leaks, null);

  await say(8, '/arabic');
  assert.match(last(8), /اختر ما تريد/);
  await say(8, '/status');
  assert.match(last(8), /العراق – أربيل[\s\S]*مؤكد/);
});

test('تبديل اللغة في منتصف الطلب يكمل من نفس المكان', async () => {
  await begin(5);
  join2(5);
  await press(5, 'sub');
  await say(5, 'a@gmail.com');
  await press(5, 'new');
  await say(5, 'مصر - القاهرة');
  await say(5, '/deutsch');
  assert.match(last(5), /Wann ist deine Prüfung/);
  await say(5, inDays(9));
  await say(5, '/arabic');
  assert.match(last(5), /أرفق الدليل/);
});

test('النصوص العربية والألمانية بنفس المفاتيح', () => {
  assert.equal(de.faq.length, ar.faq.length);
  for (const [q, a] of [...ar.faq, ...de.faq]) assert.ok(q.length <= 45 && a.length < 1500, q);
  const shape = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) =>
    [k, Array.isArray(v) ? v.length : typeof v === 'object' ? shape(v) : typeof v]));
  assert.deepEqual(shape(de), shape(ar));
  assert.deepEqual(de.commands.map((c) => c[0]), ar.commands.map((c) => c[0]));
  for (const t of [ar, de]) {
    assert.ok(t.shortDescription.length <= 120 && t.description.length <= 512);
    for (const [, d] of t.commands) assert.ok(d.length <= 256);
  }
  assert.deepEqual(parseBranchNames('العراق | أربيل | Irak | Erbil'), ['العراق', 'أربيل', 'Irak', 'Erbil']);
  assert.deepEqual(parseBranchNames('العراق | أربيل'), ['العراق', 'أربيل']);
  assert.equal(parseBranchNames('العراق | أربيل | Irak'), null);
});

test('موعد أضافه الأدمن غير مؤكد، ويتأكد مع أول دليل', async () => {
  await say(OWNER, `/add\n${inDays(30)} | العراق | أربيل`);
  assert.match(last(OWNER), /غير مؤكد حتى/);
  await say(OWNER, '/queue');
  assert.match(last(OWNER), /⚪ العراق/);
  await register(5);
  assert.ok(sentTo(OWNER).some((t) => t.includes('مسجل عندنا وغير مؤكد بعد')));
  await press(OWNER, 'ok:1');
  assert.match(last(OWNER), /كان مسجلاً عندنا، والآن تم تأكيده/);
  await say(OWNER, '/queue');
  assert.match(last(OWNER), /🟢 العراق/);

  await register(6);
  assert.ok(sentTo(OWNER).some((t) => /مسجل ومؤكد عندنا من قبل[\s\S]*المؤكدون: 1/.test(t)));
  await press(OWNER, 'ok:2');
  assert.match(last(OWNER), /كان هذا الموعد مؤكداً من قبل/);

  await register(7, { date: inDays(31) });
  assert.ok(sentTo(OWNER).some((t) => t.includes('غير مسجل عندنا')));
  await press(OWNER, 'ok:3');
  assert.match(last(OWNER), /لم يكن هذا الموعد مسجلاً عندنا، وأُضيف/);

  await say(OWNER, '/drop 1');
  await register(8);
  assert.ok(sentTo(OWNER).some((t) => t.includes('كموعد ألغاه المعهد')));
});

test('حذف موعد مؤكد بالخطأ يعيد طلبات طلابه إلى /pending', async () => {
  await register(5);
  await press(OWNER, 'ok:1');
  await press(5, 'chc:1');
  await pdf(5, 'mail');
  await press(5, 'submit');
  await say(OWNER, '/exam 1');
  assert.match(last(OWNER), /أكده طالب بدليل[\s\S]*@user5/);
  await press(OWNER, 'xx:1');
  assert.match(last(OWNER), /1 من الطلاب ستعود/);
  calls.length = 0;
  await press(OWNER, 'xxy:1');
  assert.equal(sentTo(5).length, 0);
  assert.equal(await exam(1), null);
  await say(OWNER, '/pending');
  await drainTasks();
  assert.ok(sentTo(OWNER).some((t) => /هل تؤكد/.test(t)));
  await say(OWNER, '/changes');
  assert.match(last(OWNER), /لا توجد طلبات تأجيل/);
  await say(OWNER, '/export');
  await press(OWNER, 'rj:1:4');
  assert.match(last(5), /غير موجود على موقع Goethe/);
  await press(OWNER, 'xx:1');
  await say(OWNER, '/exam 1');
  assert.match(last(OWNER), /لا يوجد موعد/);
});

test('اللغة أولاً: أي رسالة أو زر من شخص جديد يعرض اختيار اللغة فقط', async () => {
  for (const m of ['hallo', '/termin', '/faq', '/export', { photo: [{ file_id: 'x' }] }]) {
    await say(9, m);
    assert.match(last(9), /اختر لغة البوت[\s\S]*Wähle deine Sprache/);
  }
  await press(9, 'ask');
  assert.match(last(9), /Wähle deine Sprache/);
  await press(9, 'lang:de');
  join2(9);
  await press(9, 'sub');
  await say(9, 'x@gmail.com');
  await say(9, 'was ist das?');
  assert.match(last(9), /nicht verstanden/);
});

test('استفسار: كل الحالات، دون كشف أن طالباً آخر أكّد الموعد', async () => {
  await say(OWNER, `/addbranch\nالعراق | أربيل\nالأردن | عمّان\nمصر | الدقي\nمصر | سوهاج`);
  await register(5);                                          // أربيل بعد 30 يوماً
  await press(OWNER, 'ok:1');
  await say(OWNER, `/add\n${inDays(20)} | العراق | أربيل\n${inDays(20)} | مصر | الدقي`);
  await say(OWNER, '/branches');

  join2(6);
  await begin(6);
  await press(6, 'ask');                                       // أول مرة: نفس خطوات التسجيل
  assert.match(last(6), /Gmail/);
  await say(6, 'six@gmail.com');
  await press(6, 'ask');
  assert.match(last(6), /اختر <b>الدولة/);
  const branch = async (city) => (await db.get(sql`SELECT id FROM branches WHERE city = ${city}`)).id;
  const [erbil, dokki] = [await branch('أربيل'), await branch('الدقي')];
  await press(6, `q:${dokki}:0`);
  assert.match(last(6), /فرع Goethe/);                         // أكثر من فرع
  await press(6, `q:${erbil}:0`);
  assert.match(last(6), /أربيل[\s\S]*عن أي تاريخ/);            // فرع واحد: مباشرة للتاريخ
  await say(6, '1.1.27');
  assert.match(last(6), /غير مقبول/);

  await say(6, { web_app_data: { data: inDays(30) } });        // مؤكد من طالب آخر وقبله موعد
  assert.match(last(6), /بعد حوالي 20 يوماً من اليوم[\s\S]*أربيل[\s\S]*لم تسجّل هذا الموعد باسمك/);
  assert.doesNotMatch(last(6), /مؤكد|يؤكد|تأكد|طالب آخر/);

  const ask = async (id, b, d) => { await press(id, `qb:${b}`); await say(id, d); return last(id); };
  assert.match(await ask(6, erbil, inDays(20)), /لم يتأكد عندنا بعد[\s\S]*هو التالي في فرع أربيل/);
  assert.match(await ask(6, erbil, inDays(40)), /غير مسجل عندنا[\s\S]*تحلَّ بالصبر/);
  assert.doesNotMatch(await ask(6, dokki, inDays(5)), /تحلَّ|هو التالي|بعد حوالي/);
  assert.match(await ask(5, erbil, inDays(30)), /طلبك لهذا الموعد مسجل[\s\S]*بعد حوالي 20 يوماً/);
  await say(5, '/status');
  assert.match(last(5), /مؤكد\n⏳ التوقعات بعد حوالي 20 يوماً/);
  await finish(2);
  assert.match(await ask(6, erbil, inDays(20)), /انتهى العمل/);
  assert.match(await ask(6, erbil, inDays(30)), /هو التالي/);

  // من الاستفسار إلى التسجيل: الدليل فقط
  await press(6, `reg:${erbil}:${addDays(today(), 30)}`);
  assert.match(last(6), /أرفق الدليل/);
  await pdf(6, 'six');
  await press(6, 'submit');
  assert.ok(sentTo(OWNER).some((t) => t.includes('استفسر هذا الطالب عن هذا الموعد')));
  await press(6, `reg:${erbil}:${addDays(today(), 30)}`);
  assert.match(last(6), /مسجل لديك من قبل/);

  await say(OWNER, '/admin');
  assert.match(last(OWNER), /استفسارات جديدة: <b>5</);
  await press(OWNER, 'a:inquiries');
  const [no, yes] = last(OWNER).split('استفسر وسجّل');
  assert.match(no, /ولم يسجّل \(3\)/);
  assert.match(yes, /\(2\)[\s\S]*@user6 · أربيل[\s\S]*🟢 مؤكد عندنا · طلبه: ⏳[\s\S]*سأل 2 مرات/);
  await say(OWNER, '/admin');
  assert.match(last(OWNER), /استفسارات جديدة: <b>0</);
  await say(OWNER, '/export');
});

test('إلغاء الاستفسار لا يحذف طلباً غير مكتمل', async () => {
  await say(OWNER, '/addbranch\nالعراق | أربيل');
  join2(5);
  await begin(5);
  await say(5, 'a@gmail.com');
  await press(5, 'new');
  await press(5, 'b:1');
  await say(5, inDays(9));
  await press(5, 'qb:1');
  await say(5, '/deutsch');
  assert.match(last(5), /Um welches Datum/);
  await say(5, '❌ إلغاء');
  await press(5, 'resume');
  assert.match(last(5), /Nachweis/);
});

test('طلبات التغيير في قائمة منفصلة عن طلبات التسجيل', async () => {
  await register(5);
  await press(OWNER, 'ok:1');
  await press(5, 'chc:1');
  await pdf(5, 'mail');
  await press(5, 'submit');
  await register(6);
  const cards = async (cmd) => {
    calls.length = 0;
    await say(OWNER, cmd);
    await drainTasks();
    return sentTo(OWNER).join('\n');
  };
  const [pending, changes] = [await cards('/pending'), await cards('/changes')];
  assert.ok(pending.includes('طلب تسجيل موعد') && !pending.includes('طلب إلغاء'));
  assert.ok(changes.includes('طلب إلغاء موعد') && !changes.includes('طلب تسجيل'));
  await say(OWNER, '/admin');
  assert.match(last(OWNER), /تسجيل بانتظارك: <b>1<[\s\S]*إلغاء بانتظارك: <b>1</);
});

/** كل النصوص مع أمثلة للمتغيرات */
const allTexts = (t) => Object.entries(t).flatMap(([k, v]) => {
  if (['b', 'commands', 'shortDescription'].includes(k)) return [];
  if (k === 'faq') return v.map((x) => `❓ <b>${x[0]}</b>\n\n${x[1]}`);
  if (typeof v === 'string') return [v];
  if (typeof v !== 'function') return [];
  const place = t === ar ? '🏛 العراق – أربيل\n📅 <b>الخميس 21.01.2027</b> (بعد 30 يوماً)' : '🏛 Irak – Erbil\n📅 <b>Donnerstag, 21.01.2027</b> (in 30 Tagen)';
  const sample = { emailSaved: ['very.long.address@gmail.com'], usernameSaved: ['some_user'], askDate: [true, true], askInquiryDate: [true],
    inquiryIn: [t === ar ? 'الرباط' : 'Rabat', t === ar ? '20 يوماً' : '20 Tagen'], review: ['Buchungsbestätigung.pdf', place] }[k];
  return [v(...(sample ?? [place, t === ar ? 'سبب' : 'Grund']))];
});

test('اتجاه كل سطر: العربية من اليمين والألمانية من اليسار', () => {
  const strong = (line) => /[\u200E\u200F\u0600-\u06FF]|\p{Script=Latin}/u.exec(line.replace(/<[^>]+>/g, ''))?.[0];
  for (const [t, wanted] of [[ar, 'rtl'], [de, 'ltr']]) {
    for (const text of allTexts(t)) {
      for (const [i, line] of format(text)[1].text.split('\n').entries()) {
        if (!line.trim() || /Für Deutsch|للعربية/.test(line)) continue;
        const c = strong(line);
        assert.equal(!c ? 'ltr' : /[\u200F\u0600-\u06FF]/.test(c) ? 'rtl' : 'ltr', wanted, `${i}: ${line}`);
      }
    }
  }
});

test('الإيموجي: كل إيموجي في النصوص له بديل من تيليجرام، والأكواد والروابط لا تتغير', () => {
  const [rich] = format('✅ <code>/add ✅</code> <a href="x">📢 y</a>\n1️⃣ أول', {
    inline_keyboard: [[{ text: '➕ جديد', callback_data: 'new' }, { text: 'التالي ▶️', callback_data: 'n' }]],
  });
  assert.match(rich.text, /<tg-emoji emoji-id="\d+">✅<\/tg-emoji> .?<code>\/add ✅<\/code> <a href="x">📢 y<\/a>\n.<tg-emoji emoji-id="\d+">1️⃣/u);
  assert.equal(rich.reply_markup.inline_keyboard[0][0].text, 'جديد');
  assert.ok(rich.reply_markup.inline_keyboard[0][0].icon_custom_emoji_id);
  for (const text of [...allTexts(ar), ...allTexts(de)]) {
    const left = format(text)[0].text.replace(/<tg-emoji.*?<\/tg-emoji>|<code>.*?<\/code>|<a .*?<\/a>/gs, '').match(/\p{Extended_Pictographic}/gu);
    assert.equal(left, null, text);
  }
});

test('إذا رفض تيليجرام الإيموجي الخاصة تصل الرسالة بإيموجي عادية', async () => {
  world.api.sendMessage = (p) => {
    if (p.text.includes('tg-emoji')) throw new BotApiError(400, 'Bad Request: custom emoji not allowed');
  };
  await say(OWNER, '/admin');
  assert.match(calls.at(-1).text, /🛠 <b>لوحة التحكم/);
});

test('لصق أمر من المساعدة مع علامات اتجاه مخفية يعمل', async () => {
  await say(OWNER, `\u200F/add\n\u200F${inDays(5)} | العراق | أربيل`);
  assert.match(last(OWNER), /تم حفظ: <b>1</);
});

const inGroup = (id, text, extra = {}) => {
  const at = text.search(/@JYRYErwartungenAI/i);
  const start = text.startsWith('/') ? 0 : at;
  const entities = at < 0 ? [] : [{ type: text.startsWith('/') ? 'bot_command' : 'mention', offset: start, length: at + 18 - start }];
  const message = { message_id: 77, from: from(id), chat: { id: -200, type: 'supergroup' }, text, entities, ...extra };
  return onMessage(message, { update: { update_id: ++updateId, message } });
};

test('منشن في قناة المناقشة: رد ألماني واحد مع زرين إلى الخاص', async () => {
  await inGroup(5, 'مرحبا @JYRYErwartungenAI متى تنزل توقعاتي؟');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].chat_id, -200);
  assert.equal(calls[0].reply_parameters.message_id, 77);
  assert.match(last(-200), /^👋 <b>Hallo Student5!<\/b>[\s\S]*Erwartungen[\s\S]*privaten Chat/);
  assert.doesNotMatch(last(-200), /[\u0600-\u06FF]/);
  assert.deepEqual(buttons(-200).map((b) => b.url), ['https://t.me/JYRYErwartungenAI?start=frage', 'https://t.me/JYRYErwartungenAI?start=termin']);
  await inGroup(5, '@jyryerwartungenai');                      // نفس الشخص خلال دقيقة
  assert.equal(calls.length, 1);
  await inGroup(6, '/start@JYRYErwartungenAI');
  assert.equal(calls.length, 2);

  await inGroup(7, 'رسالة عادية');
  await inGroup(7, 'Info @JYRYErwartungenAI', { is_automatic_forward: true, sender_chat: { id: -100 } });
  await inGroup(7, '@JYRYErwartungenAI', { chat: { id: -999, type: 'supergroup' } });
  assert.equal(calls.length, 2);
  assert.equal((await db.all(sql`SELECT 1 FROM students WHERE tg_id = 5`)).length, 0);
});

test('زر من المناقشة يفتح الاستفسار مباشرة بعد إكمال التسجيل', async () => {
  await say(OWNER, '/addbranch\nالعراق | أربيل | Irak | Erbil');
  await say(5, '/start frage');
  await press(5, 'lang:de');
  join2(5);
  await press(5, 'sub');
  await say(5, 'a@gmail.com');
  assert.match(last(5), /Termin abfragen/);
  await say(5, '/start');
  assert.match(last(5), /Was möchtest du tun/);
  await say(5, '/start termin');
  assert.match(last(5), /In welchem <b>Land/);
  await say(5, '/start hack');
  assert.match(last(5), /Was möchtest du tun/);
});

test('الحذف بالرقم وإعادة الترقيم من 1 بلا فراغات', async () => {
  for (const id of [5, 6, 7]) await register(id);
  for (const id of [1, 2, 3]) await press(OWNER, `ok:${id}`);
  await press(5, 'chc:1');
  await pdf(5, 'mail');
  calls.length = 0;
  await press(5, 'submit');
  assert.ok(sentTo(OWNER).some((t) => t.includes('طلب إلغاء موعد #1')));      // ترقيم مستقل لقائمة التغيير

  await say(OWNER, '/delrequest');
  assert.match(last(OWNER), /delinquiry/);
  await say(OWNER, '/delrequest 9');
  assert.match(last(OWNER), /لا يوجد طلب برقم 9/);
  await say(OWNER, '/delrequest 1');
  assert.match(last(OWNER), /حذف طلب التسجيل #1 نهائياً[\s\S]*@user5/);
  const data = buttons(OWNER)[0].callback_data;
  calls.length = 0;
  await press(OWNER, data);
  assert.match(last(OWNER), /حُذف طلب التسجيل #1/);
  assert.equal(sentTo(5).length, 0);
  await say(OWNER, '/delrequest 1');
  assert.match(last(OWNER), /#1 نهائياً[\s\S]*@user6/);                      // الثاني صعد إلى رقم 1
  assert.ok((await exam(1)).confirmed_at);
  await press(OWNER, buttons(OWNER)[0].callback_data);
  await say(OWNER, '/delrequest 1');
  await press(OWNER, buttons(OWNER)[0].callback_data);
  assert.equal((await exam(1)).confirmed_at, null);                          // لم يبق أي طالب مؤكد
  assert.equal((await db.all(sql`SELECT 1 FROM proofs`)).length, 1);
  await press(OWNER, data);
  assert.match(last(OWNER), /محذوف من قبل/);
  await press(OWNER, 'ok:1');                                                // زر في رسالة قديمة
  assert.match(calls.at(-1).text, /هذا الطلب محذوف/);
  await register(8, { date: inDays(33) });
  assert.ok(sentTo(OWNER).some((t) => t.includes('طلب تسجيل موعد #1')));
  await say(OWNER, '/delchange 1');
  await press(OWNER, buttons(OWNER)[0].callback_data);
  await say(OWNER, '/changes');
  assert.match(last(OWNER), /لا توجد طلبات تأجيل/);

  for (const d of [3, 4, 5]) { await press(6, 'qb:1'); await say(6, inDays(d)); }
  await say(OWNER, '/delinquiry 2');
  assert.ok(last(OWNER).includes(inDays(4)));
  await press(OWNER, buttons(OWNER)[0].callback_data);
  await say(OWNER, '/delinquiry 2');
  assert.ok(last(OWNER).includes(inDays(5)));
  await say(OWNER, '/inquiries');
  assert.match(last(OWNER), /<b>2<\/b>[\s\S]*<b>1<\/b>/);
  assert.doesNotMatch(last(OWNER), /<b>3<\/b>\./);
  await say(6, '/delrequest 1');
  assert.match(last(6), /لم أفهم/);
  await say(OWNER, '/export');
});

test('موعد غير مؤكد بين موعدين مؤكدين: تنبيه تلقائي، وتحذير عند الإغلاق', async () => {
  await say(OWNER, `/add\n${[10, 20, 30, 40].map((d) => `${inDays(d)} | العراق | أربيل`).join('\n')}\n${inDays(15)} | مصر | الدقي`);
  await register(5, { date: inDays(10) });
  calls.length = 0;
  await press(OWNER, 'ok:1');
  assert.ok(!sentTo(OWNER).some((t) => t.includes('للعلم: مواعيد لم تتأكد بعد')));      // لا يوجد مؤكد بعده

  await register(6, { date: inDays(30) });
  calls.length = 0;
  await press(OWNER, 'ok:2');
  const alert = sentTo(OWNER).find((t) => t.includes('للعلم: مواعيد لم تتأكد بعد'));
  const order = [`🟢 ${inDays(10)} – مؤكد من الطلاب (1)`, `⚪ <b>${inDays(20)} – غير مؤكد بعد</b>`, `🟢 ${inDays(30)} – مؤكد من الطلاب (1)`].map((x) => alert.indexOf(x));
  assert.ok(order.every((x, i) => x > 0 && (i === 0 || x > order[i - 1])), alert);
  assert.ok(!alert.includes(inDays(40)) && !alert.includes('الدقي'));
  assert.deepEqual(buttons(OWNER).map((b) => b.callback_data), ['xk', 'cf:2', 'xi:2']);
  await register(7, { date: inDays(30) });
  calls.length = 0;
  await press(OWNER, 'ok:3');                                                // مؤكد من قبل: لا نكرر التنبيه
  assert.ok(!sentTo(OWNER).some((t) => t.includes('للعلم: مواعيد لم تتأكد بعد')));

  calls.length = 0;
  await finish(1);                                                           // المؤكد يُغلق، والتالي غير مؤكد
  assert.equal((await exam(1)).status, 'done');
  assert.match(last(OWNER), /للعلم: مواعيد لم تتأكد بعد/);
  await press(OWNER, 'done:2');
  assert.ok(last(OWNER).includes('هذا الموعد غير مؤكد بعد') && last(OWNER).includes(inDays(30)));
  assert.deepEqual(buttons(OWNER).map((b) => b.callback_data), ['q1y:2', 'cf:2', 'q1n:2']);
  await press(OWNER, 'cf:2');
  assert.ok((await exam(2)).admin_confirmed);
  await finish(2);
  assert.equal((await exam(2)).status, 'done');

  await say(OWNER, '/confirm 4');
  assert.ok(sentTo(OWNER).some((t) => t.includes('أكدت هذا الموعد بنفسك')));
  await say(OWNER, '/exam 4');
  assert.match(last(OWNER), /أكدته أنت/);
  await say(OWNER, '/confirm 4');
  assert.match(last(OWNER), /أكدت هذا الموعد من قبل/);
  await press(OWNER, 'uc:4');                                                 // تراجع عن تأكيد الأدمن
  assert.match(last(OWNER), /تم التراجع[\s\S]*غير مؤكد/);
  assert.equal((await exam(4)).confirmed_at, null);
  await press(OWNER, 'uc:3');
  assert.match(last(OWNER), /لا يوجد تأكيد منك/);
  assert.ok((await exam(3)).confirmed_at);                                    // تأكيد الطالب لا يُلغى
  await finish(5);
  assert.equal((await exam(5)).status, 'done');
});

test('أكده الأدمن والطالب: اللونان، ومن أكد أولاً', async () => {
  await say(OWNER, `/add\n${inDays(30)} | العراق | أربيل\n${inDays(31)} | مصر | الدقي`);
  await say(OWNER, '/confirm 1');
  await db.run(sql`UPDATE exams SET confirmed_at = confirmed_at - 500, admin_confirmed = admin_confirmed - 500`);
  await register(5);
  assert.ok(sentTo(OWNER).some((t) => t.includes('أكدت هذا الموعد بنفسك من قبل') && t.includes('هذا أول دليل')));
  await press(OWNER, 'ok:1');
  assert.match(sentTo(OWNER).join('\n'), /أكدته <b>أنت أولاً<\/b>[\s\S]*والآن أكده طالب أيضاً/);
  await say(OWNER, '/exam 1');
  assert.match(last(OWNER), /🔵 <b>أولاً:<\/b> أكدته أنت[\s\S]*🟢 <b>ثم:<\/b> أكده طالب/);
  await say(OWNER, '/queue');
  assert.match(last(OWNER), /🔵🟢 \(أنت أولاً\) العراق/);

  await register(6, { place: 'مصر - الدقي', date: inDays(31) });                // العكس: الطالب أولاً
  await press(OWNER, 'ok:2');
  await db.run(sql`UPDATE requests SET decided_at = decided_at - 500 WHERE id = 2`);
  await say(OWNER, '/confirm 2');
  assert.match(last(OWNER), /أكده طالب أولاً، والآن أكدته أنت/);
  await say(OWNER, '/queue');
  assert.match(last(OWNER), /🔵🟢 \(الطالب أولاً\) مصر/);
  await press(OWNER, 'uc:2');
  await say(OWNER, '/queue');
  assert.match(last(OWNER), /🟢 مصر/);
});

test('طالب سبق بموعد غير مسجل: إضافته غير مؤكد فقط، ثم تأكيده لاحقاً', async () => {
  const count = async () => (await db.all(sql`SELECT 1 FROM exams`)).length;
  const on = (n) => db.get(sql`SELECT * FROM exams WHERE exam_date = ${addDays(today(), n)}`);
  const has = (data) => buttons(OWNER).some((b) => b.callback_data === data);
  await say(OWNER, `/add\n${inDays(20)} | العراق | أربيل`);
  await register(5, { date: inDays(20) });
  assert.ok(has('ok:1') && !has('au:1'));                                     // مسجل من قبل: لا حاجة للزر
  await register(6, { date: inDays(30) });
  assert.ok(has('ok:2') && has('au:2'));
  await press(OWNER, 'no:2');
  await press(OWNER, 'back:2');
  assert.ok(has('au:2'));

  calls.length = 0;
  await press(OWNER, 'au:2');
  assert.match(last(OWNER), /أُضيف إلى كل المواعيد[\s\S]*ما زال بانتظار قرارك/);
  assert.ok(has('ok:2') && has('no:2') && !has('au:2'));
  assert.equal(sentTo(6).length, 0);
  assert.equal(await count(), 2);
  assert.equal((await on(30)).confirmed_at, null);
  assert.equal((await db.get(sql`SELECT status FROM requests WHERE id = 2`)).status, 'pending');
  await press(OWNER, 'au:2');                                                 // ضغطة ثانية لا تكرر
  assert.match(last(OWNER), /مسجل عندنا، ولم أكرره/);
  assert.equal(await count(), 2);
  await press(OWNER, 'ok:2');
  assert.equal(await count(), 2);
  assert.ok((await on(30)).confirmed_at);
  await press(OWNER, 'au:2');
  assert.match(last(OWNER), /مؤكد من قبل/);

  await register(7, { date: inDays(40) });                                    // دليل مرفوض، لكن الموعد معقول
  await press(OWNER, 'rj:3:0');
  assert.ok(has('au:3'));
  await press(OWNER, 'au:3');
  assert.match(last(OWNER), /أُضيف إلى كل المواعيد[\s\S]*مرفوض/);
  assert.equal((await on(40)).confirmed_at, null);
  await register(8, { date: inDays(40) });                                    // جاء الدليل الصحيح
  await press(OWNER, 'ok:4');
  assert.ok((await on(40)).confirmed_at);
  assert.equal(await count(), 3);
  await press(5, 'au:1');
  assert.equal(await count(), 3);
});

test('ترتيب اللونين ثابت، ومن أكد أولاً مكتوب بالكلمات', () => {
  const both = (student, admin) => mark({ confirmed_at: 1, student_confirmed_at: student, admin_confirmed: admin });
  assert.equal(both(5, 9), '🔵🟢 (الطالب أولاً)');
  assert.equal(both(9, 5), '🔵🟢 (أنت أولاً)');
  assert.equal(mark({ confirmed_at: 1, student_confirmed_at: 5 }), '🟢');
  assert.equal(mark({ confirmed_at: 1, admin_confirmed: 5 }), '🔵');
  assert.equal(mark({}), '⚪');
});

test('/gaps: كل المواعيد غير المؤكدة التي بعدها مؤكد، حتى تتأكد', async () => {
  await say(OWNER, '/gaps');
  assert.match(last(OWNER), /لا يوجد موعد غير مؤكد/);
  await say(OWNER, `/add\n${[5, 10, 20, 30, 40].map((d) => `${inDays(d)} | العراق | أربيل`).join('\n')}\n` +
    `${inDays(8)} | مصر | الدقي\n${inDays(9)} | مصر | الدقي\n${inDays(7)} | الأردن | عمّان`);
  await db.run(sql`UPDATE exams SET confirmed_at = 1, admin_confirmed = 1 WHERE id IN (2, 4, 7)`);
  await press(OWNER, 'a:gaps');
  assert.match(last(OWNER), /بعدها موعد مؤكد \(3\)/);
  assert.ok(!last(OWNER).includes(inDays(40)) && !last(OWNER).includes('عمّان'));
  assert.deepEqual(buttons(OWNER).filter((b) => b.callback_data.startsWith('cf')).map((b) => b.callback_data), ['cf:1', 'cf:3', 'cf:6']);
  const order = [5, 10, 20, 30].map((d) => last(OWNER).indexOf(inDays(d)));
  assert.ok(order.every((x, i) => x > 0 && (!i || x > order[i - 1])), last(OWNER));
  await press(OWNER, 'cf:1');
  await say(OWNER, '/gaps');
  assert.match(last(OWNER), /بعدها موعد مؤكد \(2\)/);
  await say(OWNER, '/admin');
  assert.match(last(OWNER), /وبعدها موعد مؤكد: <b>2<\/b>/);

  await say(OWNER, `/add\n${Array.from({ length: 20 }, (_, i) => `${inDays(50 + i)} | العراق | البصرة`).join('\n')}`);
  await db.run(sql`UPDATE exams SET confirmed_at = 1, admin_confirmed = 1 WHERE exam_date = ${addDays(today(), 69)}`);
  calls.length = 0;
  await say(OWNER, '/gaps');                                                   // كل موعد يظهر مرة واحدة بزر واحد
  const all = calls.flatMap((c) => c.reply_markup.inline_keyboard.flat()).filter((b) => b.callback_data.startsWith('cf'));
  assert.equal(new Set(all.map((b) => b.callback_data)).size, 21);
  assert.equal(all.length, 21);
  assert.equal(sentTo(OWNER).join('').split(`${inDays(55)} – غير مؤكد`).length, 2);
});

test('مواعيد من الصور: موافقة على كل موعد لوحده، بدون تكرار', async () => {
  const iso = (n) => addDays(today(), n);
  const tunis = (n) => [iso(n), 'تونس', 'تونس العاصمة'];
  await say(OWNER, `/addbranch\nتونس | تونس العاصمة | Tunesien | Tunis`);
  await say(OWNER, `/add\n${inDays(10)} | تونس | تونس العاصمة\n${inDays(11)} | تونس | تونس العاصمة`);
  await say(OWNER, '/confirm 1');
  const count = async () => (await db.all(sql`SELECT 1 FROM exams`)).length;

  calls.length = 0;
  for (const bad of [[iso(20), 'تونس', 'صفاقس'], ['2027-02-30', 'تونس', 'تونس العاصمة'], tunis(-1)]) {
    await assert.rejects(propose({ dates: [tunis(20), bad] }));                // خطأ واحد يوقف الكل
  }
  assert.equal(calls.length, 0);
  assert.equal((await db.all(sql`SELECT 1 FROM proposals`)).length, 0);

  const report = await propose({ dates: [tunis(10), tunis(11), tunis(20), tunis(30), tunis(40), tunis(20)] });
  assert.deepEqual([report.asked.length, report.known.length], [3, 2]);
  assert.match(sentTo(OWNER)[0], /وجدت <b>3<\/b>[\s\S]*مسجلة من قبل[\s\S]*\(2\)/);
  assert.match(last(OWNER), /المتبقي: 3[\s\S]*هل توافق على إضافته إلى كل المواعيد/);
  assert.equal(await count(), 2);                                             // لا شيء قبل الموافقة

  await press(OWNER, 'py:1');
  assert.equal(await count(), 3);
  assert.equal((await exam(3)).confirmed_at, null);
  assert.match(last(OWNER), /المتبقي: 2/);
  calls.length = 0;
  await press(OWNER, 'py:1');                                                 // ضغطة ثانية: لا تكرار ولا بطاقة جديدة
  assert.equal(await count(), 3);
  assert.equal(sentTo(OWNER).length, 1);

  await press(OWNER, 'pn:2');
  assert.equal(await count(), 3);
  await register(5, { place: 'تونس - تونس العاصمة', date: inDays(40) });       // طالب سبقنا إلى الموعد الثالث
  const pendingRequest = await db.get(sql`SELECT max(id) AS id FROM requests`);
  await press(OWNER, `ok:${pendingRequest.id}`);
  assert.equal(await count(), 4);
  await press(OWNER, 'py:3');
  assert.equal(await count(), 4);
  assert.ok(sentTo(OWNER).some((t) => t.includes('مسجل عندنا، ولم أكرره')));
  assert.match(last(OWNER), /انتهت المواعيد المقترحة/);

  const again = await propose({ dates: [tunis(20), tunis(30)] });              // المرفوض لا يُسأل عنه ثانية
  assert.deepEqual([again.asked.length, again.known.length, again.declined.length], [0, 1, 1]);
  assert.match(last(OWNER), /لا يوجد موعد جديد/);
  await press(OWNER, 'py:2');                                                 // غيّرت رأيي
  assert.equal(await count(), 5);
  await say(OWNER, '/proposals');
  assert.match(last(OWNER), /لا توجد مواعيد من الصور/);
  await press(5, 'py:2');
  assert.equal(await count(), 5);
});

test('حذف طلب طالب لا يلغي تأكيد الأدمن', async () => {
  await say(OWNER, `/add\n${inDays(30)} | العراق | أربيل`);
  await say(OWNER, '/confirm 1');
  await register(5);
  await press(OWNER, 'ok:1');
  await press(OWNER, 'dr:1');
  assert.ok((await exam(1)).confirmed_at);
});

test('دفتر التجارب: كتابة ومراجعة وحفظ وعرض وحذف، مع تراجع', async () => {
  await say(OWNER, `/add\n${inDays(10)} | المغرب | الرباط\n${inDays(12)} | مصر | الدقي`);
  await say(OWNER, '/erfahrungen');
  assert.match(last(OWNER), /لا توجد تجارب محفوظة/);
  await say(OWNER, '/erfahrung');
  await press(OWNER, 'ew:1');
  assert.ok(buttons(OWNER).some((b) => b.text === inDays(10)));
  const iso = addDays(today(), 10);
  await press(OWNER, `ed:1:${iso}`);
  await say(OWNER, 'نص خاطئ');
  await press(OWNER, 'ec');                                                   // تراجع: لا يُحفظ شيء
  assert.match(last(OWNER), /تم التراجع/);
  assert.equal((await db.all(sql`SELECT 1 FROM experiences`)).length, 0);

  await press(OWNER, `ed:1:${iso}`);
  await say(OWNER, 'Teil 1: Umwelt <b>');
  await say(OWNER, 'Teil 2: Bewerbung, نسخة 3');
  assert.match(last(OWNER), /راجع قبل الحفظ<\/b> \(2 رسائل\)[\s\S]*Umwelt &lt;b&gt;[\s\S]*Bewerbung/);
  await say(OWNER, '/erfahrungen');                                           // قبل الحفظ لا تظهر
  assert.match(last(OWNER), /لا توجد تجارب محفوظة/);
  await press(OWNER, `es:1:${iso}`);
  assert.match(last(OWNER), /حُفظت التجربة/);
  await press(OWNER, `es:1:${iso}`);
  assert.equal((await db.all(sql`SELECT 1 FROM experiences`)).length, 1);

  await press(OWNER, `ed:1:${iso}`);
  await say(OWNER, 'س'.repeat(3900));                                         // نص طويل
  await press(OWNER, `es:1:${iso}`);
  await say(OWNER, '/erfahrungen');
  assert.equal(buttons(OWNER)[0].text, 'الرباط (2)');
  await press(OWNER, 'er:1');
  calls.length = 0;
  await press(OWNER, `ev:1:${iso}`);
  const all = sentTo(OWNER).join('\n');
  assert.ok(all.includes('تجارب الطلاب (2)') && all.includes('Bewerbung') && all.match(/س/g).length >= 3900);
  await say(OWNER, '/exam 1');
  assert.match(last(OWNER), /التجارب المحفوظة: 2/);
  await press(OWNER, 'xxy:1');                                                // حذف الموعد لا يحذف تجاربه
  await press(OWNER, `ev:1:${iso}`);
  assert.match(sentTo(OWNER).join(' '), /تجارب الطلاب \(2\)/);
  await press(OWNER, 'ex:3');
  await press(OWNER, buttons(OWNER)[0].callback_data);
  await say(OWNER, '/export');

  await press(OWNER, 'et:2');                                                 // تاريخ قديم غير مسجل
  await say(OWNER, '14.13.2026');
  assert.match(last(OWNER), /اكتب التاريخ هكذا/);
  await say(OWNER, '14.12.2025');
  assert.match(last(OWNER), /اكتب تجربة الطالب[\s\S]*14\.12\.2025/);
  await say(OWNER, 'قديمة');
  await press(OWNER, 'es:2:2025-12-14');
  await press(OWNER, 'ev:2:2025-12-14');
  assert.match(last(OWNER), /قديمة/);
  await say(5, '/erfahrungen');
  assert.doesNotMatch(last(5), /قديمة|التجارب/);
});

test('من استفسر ولم يسجل يصله اقتراح واحد فقط', async () => {
  await say(OWNER, '/addbranch\nالعراق | أربيل | Irak | Erbil');
  await register(5);
  for (const [id, lang] of [[6, 'ar'], [7, 'de'], [8, 'ar']]) {
    join2(id);
    await begin(id, lang);
    await press(id, 'sub');
    await say(id, `u${id}@gmail.com`);
  }
  for (const id of [5, 6, 7, 8]) { await press(id, 'qb:1'); await say(id, inDays(20)); }
  await press(8, `reg:1:${addDays(today(), 20)}`);                            // بدأ ولم يكمل
  const nudge = (await import('../tgcloud/tasks/nudge.js')).default;
  calls.length = 0;
  await nudge({});
  assert.equal(calls.length, 0);                                              // استفسر للتو
  await db.run(sql`UPDATE inquiries SET last_at = last_at - 90000`);
  await nudge({});
  assert.equal(sentTo(5).length, 0);                                          // سجّل من قبل
  assert.match(last(6), /هل تريد تسجيل موعدك الذي استفسرت عنه[\s\S]*أربيل/);
  assert.equal(buttons(6)[0].callback_data, `reg:1:${addDays(today(), 20)}`);
  assert.match(last(7), /nach dem du gefragt hast[\s\S]*Erbil/);
  assert.match(last(8), /ولم تكمله/);
  assert.match(last(OWNER), /أرسلت تذكير التسجيل إلى 3 من الطلاب[\s\S]*@user6[\s\S]*أربيل[\s\S]*@user8/);
  assert.doesNotMatch(last(OWNER), /@user5/);
  assert.equal(buttons(8)[0].callback_data, 'resume');
  calls.length = 0;
  await nudge({});
  assert.equal(calls.length, 0);
});

test('كل أمر للأدمن مشروح في /help، وكل أمر في القائمة موجود', async () => {
  for (const name of Object.keys(COMMANDS)) assert.match(ADMIN_HELP, new RegExp(`/${name}\\b`), `أضف /${name} إلى ADMIN_HELP`);
  await say(OWNER, '/help');
  assert.ok(last(OWNER).length < 4096);
});

test('/pending يعيد البطاقات بالترتيب دون خلط الأدلة', async () => {
  for (const id of [5, 6, 7]) await register(id);
  calls.length = 0;
  await say(OWNER, '/pending');
  await drainTasks();
  const order = calls.filter((c) => c.chat_id === OWNER).map((c) => /#(\d)/.exec(c.text ?? c.caption)[1]);
  assert.deepEqual(order, ['1', '1', '1', '2', '2', '2', '3', '3', '3']);
});

test('ملف أكبر من 3MB يُقبل دون تحميله', async () => {
  await register(5);
  await press(5, 'new');
  await press(5, 'bx');
  await say(5, 'مصر - القاهرة');
  await say(5, inDays(8));
  await say(5, { document: { file_id: 'not-downloadable', file_unique_id: 'u1', file_name: 'Prüfungseinladung.pdf', file_size: 6e6 } });
  assert.match(last(5), /راجع طلبك/);
});

test('الأدوات: SHA-256 والتاريخ والتوقيت والفروع', () => {
  for (const n of [0, 1, 55, 56, 63, 64, 65, 119, 120, 1000, 100_003]) {
    const b = new Uint8Array(n).map((_, i) => (i * 31 + n) & 255);
    assert.equal(sha256(b), createHash('sha256').update(b).digest('hex'), `length ${n}`);
  }
  assert.equal(parseDate('٠٥.٠٩.٢٠٢٦'), '2026-09-05');
  assert.equal(parseDate('29.02.2027'), null);
  for (let d = Date.UTC(2026, 0, 1); d < Date.UTC(2029, 0, 1); d += 5 * 3600e3) {
    const want = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin', dateStyle: 'short', timeStyle: 'medium' }).format(d);
    assert.equal(berlin(d).slice(0, 19).replace('T', ' '), want);
  }
  assert.deepEqual(parseBranch('العراق - أربيل'), ['العراق', 'أربيل']);
  assert.deepEqual(parseBranch('العراق-أربيل'), ['العراق', 'أربيل']);
  assert.deepEqual(parseBranch('المانيا | Frankfurt am Main'), ['المانيا', 'Frankfurt am Main']);
  assert.deepEqual(parseBranch('المغرب، الدار البيضاء'), ['المغرب', 'الدار البيضاء']);
  assert.equal(parseBranch('العراق'), null);
});
