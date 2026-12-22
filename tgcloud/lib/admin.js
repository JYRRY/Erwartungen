// واجهة الأدمن: بطاقة الطلب مع الأدلة والتأكيد، وقائمة المواعيد المستحقة
import { api, kv, tasks, InputFile } from 'sdk';
import * as db from './store.js';
import { CHANNEL, REMIND_DAYS } from './config.js';
import { addDays, fmt, fmtLong, fmtTime, parseDate, relative, today } from './dates.js';
import { LANGS, langOf, reasonFor, textsFor } from './i18n.js';
import { ADMIN_HELP, ar, esc } from './texts.js';
import {
  btn, channelButton, contactAdmin, discussionId, edit, examText, getAdmin, inline, link, parseBranch,
  parseBranchNames, removeButtons, send, trySend, webappUrl,
} from './tg.js';
import { buildXlsx } from './xlsx.js';

/** رقم الطلب. علامة الاتجاه المخفية تمنع ظهوره 1# داخل النص العربي. */
const num = (id) => `\u200E#${id}`;
const LINE = '━━━━━━━━━━━━━━';
const TITLES = { new: '📥 طلب تسجيل موعد', postpone: '🔄 طلب تأجيل موعد', cancel: '🚫 طلب إلغاء موعد' };
const EXPECTED_NAME = /buchungsbest(ä|ae|a)tigung|pr(ü|ue|u)fungseinladung/i;

const decideButtons = (id, username) => inline(
  [btn('✅ تأكيد', `ok:${id}`), btn('❌ رفض', `no:${id}`)],
  username ? [link('✉️ مراسلة الطالب', `https://t.me/${username}`)] : [],
);

// ───────────── بطاقة الطلب ─────────────

/** البطاقة ← الأدلة ← أزرار التأكيد */
export async function sendRequestCard(r) {
  const admin = await getAdmin();
  if (!admin) return;
  const s = await db.getStudent(r.student_id);
  const proofs = await db.proofsOf(r.id);
  const exam = r.exam_id ? await db.getExam(r.exam_id) : null;
  const when = (d) => `<b>${fmtLong(d)}</b> (${relative(d)})`;
  const lines = [
    `<b>${TITLES[r.kind]} ${num(r.id)}</b>`,
    LINE,
    `👤 <b>الاسم:</b> ${esc(s.first_name)}`,
    `🔗 <b>اليوزر:</b> ${s.username ? `@${esc(s.username)}` : '—'}`,
    `📧 <b>البريد:</b> <code>${esc(s.email)}</code>`,
    `🌐 <b>اللغة:</b> ${langOf(s) === 'de' ? 'الألمانية' : 'العربية'}`,
    `🌍 <b>الدولة:</b> ${esc(exam?.country ?? r.country)}`,
    `🏛 <b>الفرع:</b> ${esc(exam?.city ?? r.city)}`,
    r.kind === 'new' ? `📅 <b>الموعد:</b> ${when(r.exam_date)}` : `📅 <b>الموعد الحالي:</b> ${when(exam.exam_date)}`,
    ...(r.kind === 'postpone' ? [`➡️ <b>التاريخ الجديد:</b> ${when(r.exam_date)}`] : []),
    `📎 <b>الأدلة:</b> ${proofs.length}`,
    LINE,
    ...await warnings(r, proofs),
  ];
  await send(admin.id, lines.join('\n'));

  let failed = 0;
  for (const [i, p] of proofs.entries()) {
    const caption = `📎 دليل ${i + 1}/${proofs.length} – طلب ${num(r.id)}`;
    try {
      if (p.kind === 'photo') await api.sendPhoto({ chat_id: admin.id, photo: p.file_id, caption });
      else await api.sendDocument({ chat_id: admin.id, document: p.file_id, caption });
    } catch (e) {
      failed++;
      console.error(`proof ${p.id} failed: ${e.description ?? e.message}`);
    }
  }
  await send(admin.id, `الطلب ${num(r.id)}: هل تؤكد؟${failed ? `\n⚠️ تعذر إرسال ${failed} من الأدلة.` : ''}`,
    decideButtons(r.id, s.username));
}

/** تنبيهات تساعد على كشف المواعيد الوهمية. */
async function warnings(r, proofs) {
  const notes = [];
  const duplicates = await db.duplicateProofs(r);
  if (duplicates.length) {
    notes.push(`🚨 نفس الملف بالضبط أرسله طالب آخر في الطلب ${duplicates.map((d) => num(d)).join('، ')}`);
  }
  if (r.kind !== 'new') {
    const others = (await db.examStudents(r.exam_id)).filter((s) => s.tg_id !== r.student_id).length;
    if (others) notes.push(`👥 عند التأكيد سيتغير الموعد أيضاً عند ${others} من الطلاب الآخرين وسيصلهم إشعار.`);
    return notes;
  }
  if (!proofs.some((p) => EXPECTED_NAME.test(p.file_name))) {
    notes.push(`⚠️ اسم الملف غير معتاد: ${proofs.map((p) => `<code>${esc(p.file_name)}</code>`).join('، ')}`);
  }
  const known = await db.findBranch(r.country, r.city);
  if (!known?.active) {
    notes.push('➕ هذا الفرع ليس في قائمتك. إذا أكدت الطلب سيُضاف إليها.');
  }
  const same = (await db.queue()).find((e) => e.exam_date === r.exam_date && e.country === known?.country && e.city === known?.city);
  if (same) notes.push(`✅ هذا الموعد موجود لديك من قبل (الطلاب المؤكدون: ${same.students}).`);
  return notes;
}

// ───────────── القرار ─────────────

async function alreadyHandled(u, id) {
  const r = await db.getRequest(id);
  await edit(u, `الطلب ${num(id)}: ${{ approved: 'مؤكد', rejected: 'مرفوض' }[r?.status] ?? 'غير موجود'} من قبل.`);
}

async function approve(u, id) {
  const result = await db.approveRequest(id);
  if (!result) return alreadyHandled(u, id);
  const { request: r, oldExamId } = result;
  const row = await db.getExam(r.exam_id);
  const exam = examText(row);
  const s = await db.getStudent(r.student_id);
  const t = textsFor(s);
  const text = { new: t.approvedNew, postpone: t.approvedPostpone, cancel: t.approvedCancel }[r.kind](examText(row, langOf(s)));
  const reached = await trySend(r.student_id, text, channelButton());
  const others = r.kind === 'new' ? 0 : await notifyOthers({
    kind: r.kind, examId: r.exam_id, oldExamId: r.kind === 'postpone' ? oldExamId : null, except: r.student_id,
  });
  await edit(u, `✅ <b>تم تأكيد الطلب ${num(id)}</b> – ${s.username ? `@${esc(s.username)}` : esc(s.first_name)}\n${exam}\n\n` +
    (reached ? '📨 وصلت رسالة التأكيد للطالب.' : '⚠️ لم تصل الرسالة للطالب (ربما حظر البوت).') + others);
}

/** الإشعارات تُرسل في الخلفية على دفعات (tasks/notify.js). */
async function notifyOthers(input) {
  const n = (await db.affectedStudents({ ...input, limit: 10000 })).length;
  if (n) await tasks.enqueue('notify', input);
  return n ? `\n👥 جاري إرسال إشعار إلى ${n} من الطلاب الآخرين.` : '';
}

async function reject(u, id, reason) {
  const r = reason && await db.rejectRequest(id, reason);
  if (!r) return alreadyHandled(u, id);
  const exam = r.exam_id ? await db.getExam(r.exam_id) : (await db.withNames([r]))[0];
  const s = await db.getStudent(r.student_id);
  const t = textsFor(s);
  const reached = await trySend(r.student_id, t.rejected(examText(exam, langOf(s)), reasonFor(s, reason)),
    await contactAdmin(s, [btn(t.b.newRequest, r.kind === 'new' ? 'new' : 'change')]));
  await edit(u, `❌ رُفض الطلب ${num(id)}\nالسبب: ${esc(reason)}\n${reached ? '📨 وصل السبب للطالب.' : '⚠️ لم تصل الرسالة للطالب.'}`);
}

// ───────────── لوحة التحكم ─────────────

async function panel(u) {
  const queue = await db.queue();
  const t = today();
  const past = queue.filter((e) => e.exam_date < t).length;
  const soon = queue.filter((e) => e.exam_date >= t && e.exam_date <= addDays(t, REMIND_DAYS)).length;
  await send(u.id,
    `🛠 <b>لوحة التحكم – JYRY ERWARTUNGEN</b>\n${LINE}\n` +
    `📥 طلبات بانتظار تأكيدك: <b>${await db.pendingCount()}</b>\n🗓 مواعيد قادمة: <b>${queue.length - past}</b>\n` +
    `🔥 خلال ${REMIND_DAYS} أيام: <b>${soon}</b>\n📝 انتهى امتحانها ولم تُغلق: <b>${past}</b>\n${LINE}\n` +
    (queue[0] ? `⏭ <b>المستحق الآن:</b>\n${examText(queue[0])}` : 'لا توجد مواعيد مسجلة. أضف مواعيدك عبر /add'),
    inline(
      [btn('⏭ الموعد المستحق', 'a:next'), btn('📥 الطلبات', 'a:pending')],
      [btn('🗓 كل المواعيد', 'a:queue'), btn('📊 ملف Excel', 'a:export')],
      [btn('🏛 الفروع', 'a:branches'), btn('❔ الأوامر', 'a:help')],
    ));
}

async function next(u, prefix = '', undoId = null) {
  const [e] = await db.queue(1);
  const undo = undoId ? [btn('↩️ تراجع', `undo:${undoId}`)] : [];
  if (!e) return send(u.id, `${prefix}🎉 لا توجد مواعيد أخرى في القائمة.`, inline(undo));
  const students = await db.examStudents(e.id);
  const names = students.slice(0, 40).map((s) =>
    s.username ? `@${esc(s.username)}` : `<a href="tg://user?id=${s.tg_id}">${esc(s.first_name)}</a>`);
  if (students.length > 40) names.push(`و${students.length - 40} آخرون`);
  await send(u.id,
    `${prefix}⏭ <b>الموعد القادم المستحق</b>\n${LINE}\n${examText(e)}\n🔢 رقم الموعد: ${e.id}\n` +
    `👥 الطلاب المؤكدون: ${names.join('، ') || 'لا يوجد'}\n\n📣 أنزل توقعات هذا الموعد في القناة.`,
    inline([btn('✅ تم الانتهاء، أرني القادم', `done:${e.id}`)], undo));
}

async function done(u, id) {
  const target = id ?? (await db.queue(1))[0]?.id;
  if (!target) return send(u.id, 'لا توجد مواعيد في القائمة.');
  const exam = await db.getExam(target);
  if (!exam) return send(u.id, `لا يوجد موعد برقم ${target}. الأرقام في /queue`);
  if (!await db.setExamDone(target, true)) return next(u, `ℹ️ الموعد رقم ${target} ليس في القائمة النشطة.\n\n`);
  await next(u, `✅ <b>انتهى:</b> ${esc(exam.country)} – ${esc(exam.city)}، ${fmt(exam.exam_date)}\n\n`, target);
}

async function pending(u) {
  const total = await db.pendingCount();
  if (!total) return send(u.id, '✅ لا توجد طلبات بانتظارك.');
  await tasks.enqueue('card', { ids: (await db.pendingRequests(5)).map((r) => r.id) });
  if (total > 5) await send(u.id, `يوجد ${total - 5} طلبات أخرى. بعد معالجة هذه أرسل /pending`);
}

/** يقسم القوائم الطويلة لأن حد رسالة تيليجرام 4096 حرفاً. */
async function sendLong(chatId, lines) {
  let buf = '';
  for (const l of lines) {
    if (buf && buf.length + l.length > 3800) {
      await send(chatId, buf);
      buf = '';
    }
    buf += (buf ? '\n' : '') + l;
  }
  await send(chatId, buf);
}

/** يعرض قائمة مجمّعة تحت عناوين. */
function grouped(title, items, heading, line) {
  const out = [title];
  let last;
  for (const it of items) {
    const h = heading(it);
    if (h !== last) out.push(`\n${last = h}`);
    out.push(`   <code>${it.id}</code> · ${line(it)}`);
  }
  return out;
}

async function queue(u) {
  const exams = await db.queue();
  if (!exams.length) return send(u.id, 'لا توجد مواعيد. أضف مواعيد عبر /add');
  await sendLong(u.id, grouped(`🗓 <b>المواعيد (${exams.length})</b>`, exams,
    (e) => `📅 <b>${fmtLong(e.exam_date)}</b> – ${relative(e.exam_date)}`,
    (e) => `${esc(e.country)} – ${esc(e.city)}${e.students ? ` · 👥${e.students}` : ''}`));
}

async function branches(u) {
  const all = await db.branches();
  if (!all.length) return send(u.id, 'قائمة الفروع فارغة. أضف الفروع عبر /addbranch (الشرح في /help)');
  await sendLong(u.id, grouped(`🏛 <b>الفروع (${all.length})</b>`, all,
    (b) => `🌍 <b>${esc(b.country)}</b>${b.country_de ? ` (${esc(b.country_de)})` : ''}`,
    (b) => esc(b.city) + (b.city_de ? ` (${esc(b.city_de)})` : ' ⚠️ بدون اسم ألماني')));
}

async function exportXlsx(u) {
  const date = (d) => (d ? fmt(d) : '');
  const kind = { new: 'تسجيل', postpone: 'تأجيل', cancel: 'إلغاء' };
  const status = { pending: 'قيد المراجعة', approved: 'مؤكد', rejected: 'مرفوض' };
  const examStatus = { active: 'قادم', done: 'انتهى', postponed: 'تأجل', cancelled: 'ألغاه المعهد' };
  const bytes = buildXlsx([
    {
      name: 'الطلبات',
      header: ['رقم', 'النوع', 'الحالة', 'الاسم', 'اليوزر', 'البريد', 'Telegram ID', 'الدولة', 'الفرع', 'التاريخ المطلوب',
        'التاريخ الحالي', 'حالة الموعد', 'عدد الأدلة', 'وقت الإرسال', 'وقت القرار', 'سبب الرفض'],
      rows: (await db.exportRequests()).map((r) => [r.id, kind[r.kind], status[r.status], r.first_name,
        r.username && `@${r.username}`, r.email, String(r.student_id), r.real_country, r.real_city, date(r.exam_date),
        date(r.current_exam_date), examStatus[r.exam_status], r.proofs, fmtTime(r.submitted_at), fmtTime(r.decided_at),
        r.reject_reason]),
    },
    {
      name: 'المواعيد',
      header: ['رقم', 'الدولة', 'الفرع', 'التاريخ', 'الحالة', 'الطلاب المؤكدون', 'وقت الإنهاء'],
      rows: (await db.exportExams()).map((e) => [e.id, e.country, e.city, date(e.exam_date), examStatus[e.status],
        e.students, fmtTime(e.done_at)]),
    },
  ]);
  await api.sendDocument({
    chat_id: u.id,
    document: new InputFile(bytes, `JYRY-Erwartungen-${today()}.xlsx`, {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
  });
}

/** يعالج أوامر متعددة الأسطر دفعة واحدة، ويعرض الأسطر الخاطئة بدلاً من تجاهلها. */
async function eachLine(u, input, usage, parse, save) {
  const lines = input.split('\n').map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return send(u.id, usage);
  const parsed = lines.map(parse);
  const good = parsed.filter(Boolean);
  const bad = lines.filter((_, i) => !parsed[i]);
  if (good.length) await save(good);
  await sendLong(u.id, [
    `✅ تم حفظ: <b>${good.length}</b>`,
    ...(bad.length ? [`❌ أسطر لم أفهمها (${bad.length}):`, ...bad.map((l) => `<code>${esc(l)}</code>`), `\n${usage}`] : []),
  ]);
}

async function activeExam(u, id) {
  const e = Number.isInteger(id) ? await db.getExam(id) : null;
  if (e?.status === 'active') return e;
  await send(u.id, 'لا يوجد موعد نشط بهذا الرقم. الأرقام في /queue');
}

// ───────────── الإعداد ─────────────

const ADMIN_COMMANDS = [
  ['admin', '🛠 لوحة التحكم'],
  ['next', '⏭ الموعد المستحق الآن'],
  ['done', '✅ انتهى الموعد، أرني القادم'],
  ['pending', '📥 طلبات بانتظار التأكيد'],
  ['queue', '🗓 كل المواعيد'],
  ['add', '➕ إضافة مواعيد'],
  ['branches', '🏛 الفروع'],
  ['export', '📊 ملف Excel'],
  ['help', '❔ شرح الأوامر'],
];

/** يضبط قوائم الأوامر ويتأكد أن البوت مشرف في القناتين. */
async function setup(u) {
  const step = (name, fn) => Promise.resolve().then(fn).then(
    () => `✅ ${name}`, (e) => `❌ ${name}\n<code>${esc(e.description ?? e.message)}</code>`);
  const list = (c) => c.map(([command, description]) => ({ command, description }));
  // النسخة بدون language_code هي الافتراضية، والألمانية تظهر لمن لغة تيليجرام عنده ألمانية
  const eachLang = (fn) => Promise.all([fn(LANGS.ar, {}), fn(LANGS.de, { language_code: 'de' })]);
  const me = await api.getMe();
  const mustBeAdmin = async (chat_id) => {
    const m = await api.getChatMember({ chat_id, user_id: me.id });
    if (m.status !== 'administrator') throw new Error('أضف البوت كمشرف (Admin) هنا');
  };
  await kv.delete('discussion_id');
  // بالتوازي حتى ينتهي الفحص خلال حد الثواني الثلاث
  const report = await Promise.all([
    step('قائمة أوامر الطلاب (عربي + ألماني)', () => eachLang((t, code) =>
      api.setMyCommands({ commands: list(t.commands), scope: { type: 'all_private_chats' }, ...code }))),
    step('قائمة أوامر الأدمن', () =>
      api.setMyCommands({ commands: list([...ADMIN_COMMANDS, ...ar.commands]), scope: { type: 'chat', chat_id: u.id } })),
    step('وصف البوت (عربي + ألماني)', () => eachLang((t, code) => Promise.all([
      api.setMyDescription({ description: t.description, ...code }),
      api.setMyShortDescription({ short_description: t.shortDescription, ...code }),
    ]))),
    step('مشرف في JYRY GROUP', () => mustBeAdmin(CHANNEL)),
    step('مشرف في JYRY DISKUSSION', async () => mustBeAdmin(await discussionId())),
  ]);
  report.push(await webappUrl() ? '✅ صندوق التاريخ' : '⚠️ صندوق التاريخ غير مفعّل بعد');
  await send(u.id, `⚙️ <b>فحص الإعدادات</b>\n\n${report.join('\n')}\n\nلوحة التحكم: /admin`);
}

/** أول /admin من مالك قناة JYRY GROUP يسجله كأدمن. يعيد false لأي شخص آخر. */
export async function claimAdmin(u) {
  const m = await api.getChatMember({ chat_id: CHANNEL, user_id: u.id }).catch(() => null);
  if (m?.status !== 'creator') return false;
  await kv.set('admin', { id: u.id, username: u.student.username });
  await setup(u);
  return true;
}

// ───────────── التوجيه ─────────────

const ADD_USAGE = 'الصيغة:\n<code>/add\n05.09.2026 | العراق | أربيل</code>';
const BRANCH_USAGE = 'الصيغة:\n<code>/addbranch\nالعراق | أربيل | Irak | Erbil</code>';

const COMMANDS = {
  admin: panel,
  help: (u) => send(u.id, ADMIN_HELP),
  setup,
  next: (u) => next(u),
  pending,
  queue,
  branches,
  export: exportXlsx,
  done: (u, arg) => {
    if (!arg) return done(u);
    return /^\d{1,9}$/.test(arg) ? done(u, Number(arg)) : send(u.id, 'اكتب: <code>/done</code> أو <code>/done 12</code>');
  },
  add: (u, arg) => eachLine(u, arg, ADD_USAGE, (line) => {
    const m = /^(\S+?)\s*[|،,;\s]\s*(.+)$/.exec(line);
    const date = m && parseDate(m[1]);
    const b = m && parseBranch(m[2]);
    return date && b && [date, ...b];
  }, db.addExams),
  addbranch: (u, arg) => eachLine(u, arg, BRANCH_USAGE, parseBranchNames, db.addBranches),
  delbranch: async (u, arg) => {
    const b = /^\d{1,9}$/.test(arg) ? await db.hideBranch(Number(arg)) : null;
    await send(u.id, b ? `🗑 أُخفي: ${esc(b.country)} – ${esc(b.city)}` : 'اكتب رقم الفرع من /branches، مثال: <code>/delbranch 5</code>');
  },
  move: async (u, arg) => {
    const m = /^(\d{1,9})\s+(\S+)$/.exec(arg);
    const date = m && parseDate(m[2]);
    if (!date) return send(u.id, 'اكتب: <code>/move 12 20.09.2026</code>');
    const e = await activeExam(u, Number(m[1]));
    if (!e) return;
    if (e.exam_date === date) return send(u.id, 'هذا هو نفس التاريخ الحالي.');
    const examId = await db.moveExam(e.id, date);
    const others = await notifyOthers({ kind: 'postpone', examId, oldExamId: e.id });
    await send(u.id, `🔄 <b>تم التأجيل</b> من ${fmt(e.exam_date)} إلى:\n${examText({ ...e, exam_date: date })}${others}`);
  },
  drop: async (u, arg) => {
    const e = await activeExam(u, Number(arg || NaN));
    if (!e) return;
    await db.cancelExam(e.id);
    const others = await notifyOthers({ kind: 'cancel', examId: e.id });
    await send(u.id, `🚫 <b>أُلغي:</b>\n${examText(e)}${others}`);
  },
};
const VIEWS = { next: COMMANDS.next, pending, queue, export: exportXlsx, branches, help: COMMANDS.help };

/** يعيد false إذا لم يكن أمراً للأدمن، فيكمل كطالب عادي (للتجربة). */
export async function adminMessage(u, text) {
  const m = /^\/([a-z]+)(?:@\w+)?\s*([\s\S]*)$/.exec(text ?? '');
  if (!m || !Object.hasOwn(COMMANDS, m[1])) return false;
  await COMMANDS[m[1]](u, m[2].trim());
  return true;
}

export async function adminCallback(u, data) {
  const [action, a, b] = data.split(':');
  const id = Number(a);
  const actions = {
    a: () => VIEWS[a]?.(u),
    done: async () => { await removeButtons(u); await done(u, id); },
    undo: async () => {
      await removeButtons(u);
      await next(u, await db.setExamDone(id, false) ? '↩️ تم التراجع.\n\n' : '');
    },
    ok: () => approve(u, id),
    no: () => edit(u, `الطلب ${num(id)}: ما سبب الرفض؟ (سيصل السبب للطالب)`,
      inline(...ar.rejectReasons.map((r, i) => [btn(r, `rj:${id}:${i}`)]), [btn('↩️ رجوع', `back:${id}`)])),
    back: () => edit(u, `الطلب ${num(id)}: هل تؤكد؟`, decideButtons(id)),
    rj: () => reject(u, id, ar.rejectReasons[Number(b)]),
  };
  if (!Object.hasOwn(actions, action)) return false;
  await api.answerCallbackQuery({ callback_query_id: u.callbackId }).catch(() => {});
  await actions[action]();
  return true;
}
