// واجهة الأدمن: بطاقة الطلب مع الأدلة والتأكيد، وقائمة المواعيد المستحقة
import { api, kv, tasks, InputFile } from 'sdk';
import * as db from './store.js';
import { CHANNEL, EXAM_OVER_HOUR, REMIND_DAYS } from './config.js';
import { addDays, fmt, fmtLong, fmtTime, parseDate, relative, today } from './dates.js';
import { LANGS, langOf, reasonFor, textsFor } from './i18n.js';
import { confirmers, confirmText, LEGEND, mark, unconfirmedBeforeConfirmed } from './marks.js';
import { proposalActions, showProposals } from './proposals.js';
import { ADMIN_HELP, ar, esc } from './texts.js';
import {
  btn, channelButton, contactAdmin, discussionId, edit, examText, getAdmin, inline, link, parseBranch,
  parseBranchNames, removeButtons, send, sendFile, sendLong, trySend, webappUrl,
} from './tg.js';
import { experienceActions, savedNote, startReading, startWriting } from './experiences.js';
import { buildXlsx } from './xlsx.js';

/** رقم الطلب المتسلسل كما في Excel. علامة الاتجاه المخفية تمنع ظهوره 1# داخل النص العربي. */
const num = async (r) => `\u200E#${await db.requestNumber(r)}`;
const LIST = { new: 'طلب التسجيل', postpone: 'طلب التغيير', cancel: 'طلب التغيير' };
const name = async (r) => `${LIST[r.kind]} ${await num(r)}`;
const LINE = '━━━━━━━━━━━━━━';
const TITLES = { new: '📥 طلب تسجيل موعد', postpone: '🔄 طلب تأجيل موعد', cancel: '🚫 طلب إلغاء موعد' };
const EXPECTED_NAME = /buchungsbest(ä|ae|a)tigung|pr(ü|ue|u)fungseinladung/i;

/** الموعد غير مسجل عندنا بأي حالة، فيمكن إضافته كموعد غير مؤكد دون قبول الدليل. */
const canAddOnly = async (r) => r.kind === 'new' && ['pending', 'rejected'].includes(r.status) && r.exam_date >= today() &&
  !await db.findExam(r.country, r.city, r.exam_date);
const addOnlyRow = async (r) => (await canAddOnly(r) ? [btn('➕ أضفه ⚪ غير مؤكد فقط', `au:${r.id}`, 'primary')] : []);
const decideButtons = async (r) => {
  const { username } = await db.getStudent(r.student_id);
  return inline(
    [btn('✅ تأكيد', `ok:${r.id}`, 'success'), btn('❌ رفض', `no:${r.id}`, 'danger')],
    await addOnlyRow(r),
    username ? [link('✉️ مراسلة الطالب', `https://t.me/${username}`)] : [],
  );
};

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
    `<b>${TITLES[r.kind]} ${await num(r)}</b>`,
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
  const title = await name(r);
  for (const [i, p] of proofs.entries()) {
    const caption = `📎 دليل ${i + 1}/${proofs.length} – ${title}`;
    try {
      if (p.kind === 'photo') await sendFile('sendPhoto', { chat_id: admin.id, photo: p.file_id }, caption);
      else await sendFile('sendDocument', { chat_id: admin.id, document: p.file_id }, caption);
    } catch (e) {
      failed++;
      console.error(`proof ${p.id} failed: ${e.description ?? e.message}`);
    }
  }
  await send(admin.id, `${title}: هل تؤكد؟${failed ? `\n⚠️ تعذر إرسال ${failed} من الأدلة.` : ''}`,
    await decideButtons(r));
}

/** هل كان هذا الموعد مسجلاً لدينا قبل طلب الطالب؟ */
async function registeredNote(e) {
  if (!e) return '🔎 <b>هذا الموعد غير مسجل عندنا.</b> تأكد منه على موقع Goethe، أو أضفه ⚪ غير مؤكد فقط.';
  if (e.status === 'cancelled') return '⚠️ <b>هذا الموعد مسجل عندنا كموعد ألغاه المعهد.</b>';
  if (e.status === 'postponed') return '⚠️ <b>هذا الموعد مسجل عندنا كموعد أجّله المعهد.</b>';
  const done = e.status === 'done' ? ' (وأُغلق عبر /done)' : '';
  if (!e.confirmed_at) return `📌 <b>هذا الموعد مسجل عندنا وغير مؤكد بعد</b>${done}.`;
  if (!e.students) return `🔵 <b>أكدت هذا الموعد بنفسك من قبل</b>${done}، ولم يؤكده أي طالب حتى الآن. هذا أول دليل.`;
  return `${mark(e)} <b>هذا الموعد مسجل ومؤكد عندنا من قبل</b>${done}. الطلاب المؤكدون: ${e.students}`;
}
/** نفس المعلومة بعد الضغط على تأكيد. */
function confirmedNote(before) {
  if (!before) return '➕ لم يكن هذا الموعد مسجلاً عندنا، وأُضيف الآن كموعد مؤكد.';
  if (before.confirmed_at && !before.students) return `🔵🟢 أكدته <b>أنت أولاً</b> (${fmtTime(before.admin_confirmed)})، والآن أكده طالب أيضاً.`;
  if (before.confirmed_at) return `${mark(before)} كان هذا الموعد مؤكداً من قبل، وأُضيف إليه هذا الطالب.`;
  return '📌 هذا الموعد كان مسجلاً عندنا، والآن تم تأكيده.';
}

/** تنبيهات تساعد على كشف المواعيد الوهمية. */
async function warnings(r, proofs) {
  const notes = [];
  const duplicates = await db.duplicateProofs(r);
  if (duplicates.length) {
    notes.push(`🚨 نفس الملف بالضبط أرسله طالب آخر في ${(await Promise.all(duplicates.map(name))).join('، ')}`);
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
  if (known && await db.hasInquired(r.student_id, known.id, r.exam_date)) {
    notes.push('🔎 استفسر هذا الطالب عن هذا الموعد قبل أن يسجله.');
  }
  notes.push(await registeredNote(await db.findExam(r.country, r.city, r.exam_date)));
  return notes;
}

// ───────────── القرار ─────────────

async function alreadyHandled(u, id) {
  const r = await db.getRequest(id);
  await edit(u, r ? `${await name(r)}: ${r.status === 'approved' ? 'مؤكد' : 'مرفوض'} من قبل.` : '🗑 هذا الطلب محذوف.');
}

async function askDecision(u, id, view) {
  const r = await db.getRequest(id);
  if (r?.status !== 'pending') return alreadyHandled(u, id);
  await edit(u, ...await view(await name(r), r));
}

/** يضيف تاريخ الطلب إلى كل المواعيد ⚪ غير مؤكد. الطلب نفسه لا يتغير، ولا يصل للطالب أي إشعار. */
async function addOnly(u, id) {
  const r = await db.getRequest(id);
  if (!r || r.status === 'approved') return alreadyHandled(u, id);
  const added = await canAddOnly(r);
  if (added) await db.addExams([[r.exam_date, r.country, r.city]]);
  const e = await db.findExam(r.country, r.city, r.exam_date);
  const waiting = r.status === 'pending';
  const title = !e ? '⏳ <b>مضى تاريخ هذا الموعد، فلم أضفه.</b>'
    : added ? '➕ <b>أُضيف إلى كل المواعيد</b> ⚪ غير مؤكد:' : `${mark(e)} <b>هذا الموعد مسجل عندنا، ولم أكرره:</b>`;
  await edit(u, `${title}\n${examText(e ?? r)}\n\n` + (waiting
    ? `⏳ ${await name(r)} ما زال بانتظار قرارك. أكّده الآن أو لاحقاً من /pending ليصبح الموعد 🟢 مؤكداً. لم يصل للطالب أي إشعار.`
    : `❌ ${await name(r)} مرفوض. يتأكد الموعد عندما يرسل طالب دليلاً مقبولاً، أو تؤكده أنت.`),
  waiting ? await decideButtons(r) : inline(e ? [btn('🗂 التفاصيل', `xi:${e.id}`)] : []));
}

async function approve(u, id) {
  const result = await db.approveRequest(id);
  if (!result) return alreadyHandled(u, id);
  const { request: r, oldExamId, before } = result;
  const row = await db.getExam(r.exam_id);
  const exam = examText(row);
  const s = await db.getStudent(r.student_id);
  const t = textsFor(s);
  const text = { new: t.approvedNew, postpone: t.approvedPostpone, cancel: t.approvedCancel }[r.kind](examText(row, langOf(s)));
  const reached = await trySend(r.student_id, text, channelButton());
  const others = r.kind === 'new' ? 0 : await notifyOthers({
    kind: r.kind, examId: r.exam_id, oldExamId: r.kind === 'postpone' ? oldExamId : null, except: r.student_id,
  });
  const newlyConfirmed = r.kind === 'postpone' || (r.kind === 'new' && !before?.confirmed_at);
  await edit(u, `✅ <b>تم تأكيد ${await name(r)}</b> – ${s.username ? `@${esc(s.username)}` : esc(s.first_name)}\n${exam}\n\n` +
    (reached ? '📨 وصلت رسالة التأكيد للطالب.' : '⚠️ لم تصل الرسالة للطالب (ربما حظر البوت).') + others +
    (r.kind === 'new' ? `\n${confirmedNote(before)}` : ''));
  if (newlyConfirmed) await gapAlert(u.id, row);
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
    await contactAdmin(s, [[btn(t.b.newRequest, r.kind === 'new' ? 'new' : 'change')]]));
  await edit(u, `❌ رُفض ${await name(r)}\nالسبب: ${esc(reason)}\n${reached ? '📨 وصل السبب للطالب.' : '⚠️ لم تصل الرسالة للطالب.'}`, inline(await addOnlyRow(r)));
}

// ───────────── لوحة التحكم ─────────────

async function panel(u) {
  const queue = await db.queue();
  const t = today();
  const past = queue.filter((e) => e.exam_date < t).length;
  const confirmed = queue.filter((e) => e.confirmed_at).length;
  const unsure = unconfirmedBeforeConfirmed(queue, t).length;
  const proposed = (await db.pendingProposals(t))[0]?.total ?? 0;
  const soon = queue.filter((e) => e.exam_date >= t && e.exam_date <= addDays(t, REMIND_DAYS)).length;
  await send(u.id,
    `🛠 <b>لوحة التحكم – JYRY ERWARTUNGEN</b>\n${LINE}\n` +
    `📥 طلبات تسجيل بانتظارك: <b>${await db.pendingCount(false)}</b>\n🔄 طلبات تأجيل/إلغاء بانتظارك: <b>${await db.pendingCount(true)}</b>\n🗓 مواعيد قادمة: <b>${queue.length - past}</b>\n` +
    `🟢 مؤكدة: <b>${confirmed}</b>  ⚪ غير مؤكدة: <b>${queue.length - confirmed}</b>\n` +
    `ℹ️ غير مؤكدة وبعدها موعد مؤكد: <b>${unsure}</b>\n` +
    (proposed ? `🖼 مواعيد من الصور بانتظار موافقتك: <b>${proposed}</b>\n` : '') +
    `🔎 استفسارات جديدة: <b>${await newInquiries()}</b>\n` +
    `🔥 خلال ${REMIND_DAYS} أيام: <b>${soon}</b>\n📝 انتهى امتحانها ولم تُغلق: <b>${past}</b>\n${LINE}\n` +
    (queue.length ? `⏭ <b>المستحق الآن في كل فرع:</b>\n${duePerBranch(queue).map(dueLine).join('\n')}` : 'لا توجد مواعيد مسجلة. أضف مواعيدك عبر /add'),
    inline(
      [btn('📥 طلبات التسجيل', 'a:pending'), btn('🔄 طلبات التغيير', 'a:changes')],
      [btn('⏭ المستحق في كل فرع', 'a:next'), btn('🗓 كل المواعيد', 'a:queue')],
      [btn('ℹ️ غير مؤكدة وبعدها مؤكد', 'a:gaps')],
      proposed ? [btn('🖼 مواعيد من الصور', 'a:proposals', 'success')] : [],
      [btn('🔎 استفسارات الطلاب', 'a:inquiries'), btn('🏛 الفروع', 'a:branches')],
      [btn('📝 تسجيل تجربة', 'a:write', 'primary'), btn('📖 عرض التجارب', 'a:read', 'primary')],
      [btn('📊 ملف Excel', 'a:export'), btn('🗑 حذف من القوائم', 'a:delete')],
      [btn('❔ الأوامر', 'a:help')],
    ));
}

/** تفاصيل موعد: المكان والتاريخ وحالة التأكيد والطلاب. */
async function examDetails(e) {
  const students = await db.examStudents(e.id);
  const names = students.slice(0, 40).map((s) =>
    s.username ? `@${esc(s.username)}` : `<a href="tg://user?id=${s.tg_id}">${esc(s.first_name)}</a>`);
  if (students.length > 40) names.push(`و${students.length - 40} آخرون`);
  return `${examText(e)}\n${confirmText(e)}\n` +
    `🔢 رقم الموعد: ${e.id}\n👥 الطلاب المؤكدون: ${names.join('، ') || 'لا يوجد'}${await savedNote(e)}`;
}

// ───────────── المستحق الآن: أقرب موعد مفتوح في كل فرع ─────────────

/** queue مرتبة حسب التاريخ، فأول موعد لكل فرع هو المستحق. */
const duePerBranch = (queue) => [...new Map(queue.toReversed().map((e) => [e.branch_id, e])).values()]
  .sort((a, b) => (a.exam_date < b.exam_date ? -1 : 1));
const dueNote = (e) => (e.awaiting_at ? '⏳ ننتظر التجربة' : e.exam_date < today() ? '📝 انتهى ولم يُغلق' : relative(e.exam_date));
const dueLine = (e) => `${mark(e)} <b>${esc(e.city)}</b>: ${fmt(e.exam_date)} – ${dueNote(e)}`;
const branchButtons = (due, action) => {
  const buttons = due.map((e) => btn(`${e.city} ${fmt(e.exam_date).slice(0, 5)}`, action(e)));
  return Array.from({ length: Math.ceil(buttons.length / 2) }, (_, i) => buttons.slice(i * 2, i * 2 + 2));
};

/** /next: كل الفروع. الضغط على فرع يعرض كل مواعيده القادمة. */
async function showDue(u) {
  const due = duePerBranch(await db.queue());
  if (!due.length) return send(u.id, '🎉 لا توجد مواعيد مفتوحة. أضف مواعيد عبر /add');
  const covered = new Set(due.map((e) => e.branch_id));
  const empty = (await db.branches()).filter((b) => !covered.has(b.id)).map((b) => esc(b.city));
  await send(u.id, `⏭ <b>المستحق الآن في كل فرع (${due.length})</b>\n${LEGEND}\n${LINE}\n${due.map(dueLine).join('\n')}\n${LINE}\n` +
    `${empty.length ? `بدون مواعيد قادمة: ${empty.join('، ')}\n\n` : ''}اضغط على فرع لترى كل مواعيده القادمة 👇`,
  inline(...branchButtons(due, (e) => `br:${e.branch_id}`)));
}

async function showBranch(u, branchId, prefix = '', undoId = null) {
  const exams = (await db.queue()).filter((e) => e.branch_id === branchId);
  const undo = undoId ? [btn('↩️ تراجع', `undo:${undoId}`)] : [];
  const all = [btn('⏭ كل الفروع', 'a:next')];
  const branch = await db.getBranch(branchId);
  if (!exams.length) return send(u.id, `${prefix}🏛 <b>${esc(branch?.city)}</b>: لا توجد مواعيد أخرى مفتوحة في هذا الفرع.`, inline(undo, all));
  const [due, ...rest] = exams;
  const SHOW = 35;
  const past = due.exam_date < today();
  await send(u.id, `${prefix}⏭ <b>المستحق الآن في ${esc(due.city)}</b>\n${LINE}\n${await examDetails(due)}\n\n` +
    (due.awaiting_at ? '⏳ ننتظر تجربة الطالب.' : past ? '📝 خذ تجارب الطلاب، ثم أغلق الموعد.' : '📣 أنزل توقعات هذا الموعد في القناة قبل تاريخه.') +
    (rest.length ? `\n${LINE}\n🗓 <b>بعده في نفس الفرع (${rest.length}):</b>\n` + rest.slice(0, SHOW).map((e) =>
      `<code>${e.id}</code> · ${mark(e)} ${fmtLong(e.exam_date)} – ${relative(e.exam_date)}`).join('\n') +
      (rest.length > SHOW ? `\n… و${rest.length - SHOW} أخرى في /queue` : '') + '\n\nلتعديل موعد: <code>/exam</code> ثم رقمه' : ''),
  inline([btn('🏁 إنهاء الموعد المستحق', `done:${due.id}`, 'success')], undo, all));
}

const STATUS = { active: 'قادم', done: '🏁 انتهى', postponed: '🔄 تأجل', cancelled: '🚫 ألغاه المعهد' };

/** /exam 12: كل ما يمكن فعله بموعد واحد */
async function showExam(u, id) {
  const e = await db.getExam(id);
  if (!e) return send(u.id, `لا يوجد موعد برقم ${id}. الأرقام في /queue`);
  const active = e.status === 'active';
  await send(u.id, `🗂 <b>الموعد ${e.id}</b>${active ? '' : ` – ${STATUS[e.status]}`}\n${LINE}\n${await examDetails(e)}` +
    (active ? `\n\n📅 لتغيير التاريخ: <code>/move ${e.id} ${fmt(e.exam_date)}</code> (اكتب التاريخ الجديد)` : ''),
  inline(
    active && !e.admin_confirmed ? [confirmButton(e)] : [],
    e.admin_confirmed ? [btn('↩️ تراجع عن تأكيدي', `uc:${id}`)] : [],
    [btn('📝 تسجيل تجربة', `ed:${e.branch_id}:${e.exam_date}`), btn('📖 عرض التجارب', `ev:${e.branch_id}:${e.exam_date}`)],
    active ? [btn('🏁 إنهاء الموعد', `done:${id}`), btn('🚫 ألغاه المعهد', `xd:${id}`)] : [],
    [btn('🗑 حذف (سُجل بالخطأ)', `xx:${id}`)],
  ));
}

/** يسأل قبل الإلغاء أو الحذف، ويوضح ماذا سيحدث للطلاب. */
async function askExam(u, id, remove) {
  const e = await db.getExam(id);
  if (!e) return send(u.id, `لا يوجد موعد برقم ${id}.`);
  const n = (await db.examStudents(id)).length;
  const effect = remove
    ? (n ? `طلبات ${n} من الطلاب ستعود إلى /pending لتقرر من جديد. لن يصلهم أي إشعار الآن.` : 'لا يوجد طلاب مؤكدون لهذا الموعد.')
    : (n ? `سيصل إشعار الإلغاء إلى ${n} من الطلاب.` : 'لا يوجد طلاب لإشعارهم.');
  await send(u.id, `${remove ? '🗑 <b>حذف هذا الموعد نهائياً؟</b>' : '🚫 <b>المعهد ألغى هذا الموعد؟</b>'}\n\n${examText(e)}\n\n${effect}`,
    inline([btn(remove ? '🗑 نعم، احذف' : '🚫 نعم، ألغِ', `${remove ? 'xxy' : 'xdy'}:${id}`, 'danger'), btn('↩️ لا', 'xn')]));
}
async function dropExam(u, id) {
  const e = await activeExam(u, id);
  if (!e) return;
  await db.cancelExam(e.id);
  const others = await notifyOthers({ kind: 'cancel', examId: e.id });
  await send(u.id, `🚫 <b>أُلغي:</b>\n${examText(e)}${others}`);
}
async function deleteExam(u, id) {
  const e = await db.getExam(id);
  if (!e) return send(u.id, `لا يوجد موعد برقم ${id}.`);
  const n = (await db.examStudents(id)).length;
  await db.deleteExam(id);
  await send(u.id, `🗑 <b>حُذف:</b>\n${examText(e)}${n ? `\n\n📥 عادت ${n} من الطلبات إلى /pending` : ''}`);
}

// ───────────── مواعيد غير مؤكدة بين مواعيد مؤكدة ─────────────

const confirmButton = (e) => btn(`✅ أؤكد ${fmt(e.exam_date).slice(0, 5)}`, `cf:${e.id}`, 'success');
const HOW_TO_CONFIRM = 'يجب تأكيده: إما بدليل من أحد الطلاب، أو تؤكده أنت إذا رأيته على موقع Goethe.';

/** تنبيه إذا وُجد موعد غير مؤكد ملاصق لهذا الموعد وبعده موعد مؤكد. onlyAfter: بعد إغلاق الموعد. */
async function gapAlert(chatId, exam, onlyAfter = false) {
  const g = await db.gapsAround(exam);
  const open = [...(onlyAfter ? [] : g.before), ...g.after].filter((e) => e.exam_date >= today());
  if (!open.length) return;
  const SHOW = 6;
  // خط زمني: كل موعد وحالته ومن أكّده
  const dates = [!onlyAfter && g.before.length ? g.previous : null, onlyAfter ? null : exam.exam_date, g.after.length ? g.next : null];
  const known = await Promise.all(dates.filter(Boolean).map((d) => db.findExam(exam.country, exam.city, d)));
  const who = (e) => `${mark(e)} {} – ${[e.students && `مؤكد من الطلاب (${e.students})`, e.admin_confirmed && 'أكدته أنت'].filter(Boolean).join('، ') || 'مؤكد'}`;
  const lines = [
    ...(onlyAfter ? [[exam.exam_date, '🏁 {} – انتهى']] : []),
    ...known.map((e) => [e.exam_date, who(e)]),
    ...open.slice(0, SHOW).map((e) => [e.exam_date, '⚪ <b>{} – غير مؤكد بعد</b>']),
  ].sort(([a], [b]) => (a < b ? -1 : 1)).map(([d, line]) => line.replace('{}', fmt(d)));
  await send(chatId, `ℹ️ <b>للعلم: مواعيد لم تتأكد بعد، وبعدها موعد مؤكد</b>\n${LINE}\n🏛 ${esc(exam.country)} – ${esc(exam.city)}\n\n${lines.join('\n')}` +
    `${open.length > SHOW ? `\n… و${open.length - SHOW} أخرى غير مؤكدة` : ''}\n\n` +
    'لا يلزمك أي إجراء الآن. تتأكد هذه المواعيد عندما يرسل طالب دليلاً، أو يمكنك تأكيدها بنفسك.',
  inline(
    [btn('👌 فهمت، لا أريد تأكيد شيء', 'xk', 'primary')],
    ...open.slice(0, SHOW).map((e) => [confirmButton(e), btn('🗂 التفاصيل', `xi:${e.id}`)]),
  ));
}

/** /gaps: كل الملاحظات السابقة في مكان واحد. الموعد يختفي منها عندما يتأكد أو يُغلق أو يمر تاريخه. */
async function showGaps(u) {
  const all = await db.queue();
  const open = unconfirmedBeforeConfirmed(all, today());
  if (!open.length) return send(u.id, '✅ لا يوجد موعد غير مؤكد بعده موعد مؤكد.');
  const byBranch = [...new Set(open.map((e) => e.branch_id))].map((id) => open.filter((e) => e.branch_id === id));
  const section = (dates, from) => {
    const { branch_id, country, city } = dates[0];
    const next = all.find((x) => x.branch_id === branch_id && x.confirmed_at && x.exam_date > dates.at(-1).exam_date);
    // بالترتيب الزمني: المؤكد وغير المؤكد حتى أول موعد مؤكد بعدها
    const timeline = all.filter((x) => x.branch_id === branch_id && x.exam_date >= from && x.exam_date <= next.exam_date &&
      (x.confirmed_at || dates.includes(x)));
    return `🏛 <b>${esc(country)} – ${esc(city)}</b>\n` + timeline.map((x) => (x.confirmed_at
      ? `${mark(x)} ${fmt(x.exam_date)} – مؤكد` : `⚪ <b>${fmt(x.exam_date)} – غير مؤكد بعد</b> (${relative(x.exam_date)})`)).join('\n');
  };
  // لكل موعد صف أزرار، فنقسم الفروع على أكثر من رسالة إذا كثرت
  const MAX_ROWS = 12;
  const messages = [];
  for (const dates of byBranch) {
    for (let i = 0; i < dates.length; i += MAX_ROWS) {
      const part = dates.slice(i, i + MAX_ROWS);
      const text = section(part, i ? part[0].exam_date : today());
      const m = messages.at(-1);
      if (m && m.dates.length + part.length <= MAX_ROWS) {
        m.dates.push(...part);
        m.text.push(text);
      } else messages.push({ dates: [...part], text: [text] });
    }
  }
  for (const [i, m] of messages.entries()) {
    await send(u.id, (i ? '' : `ℹ️ <b>للعلم: مواعيد لم تتأكد بعد، وبعدها موعد مؤكد (${open.length})</b>\n${LINE}\n`) + m.text.join('\n\n') +
      (i === messages.length - 1 ? `\n${LINE}\nلا يلزمك أي إجراء. الموعد يختفي من هنا عندما يؤكده طالب أو تؤكده أنت.` : ''),
    inline(...m.dates.map((e) => [btn(`✅ أؤكد ${e.city} ${fmt(e.exam_date).slice(0, 5)}`, `cf:${e.id}`, 'success'), btn('🗂 التفاصيل', `xi:${e.id}`)])));
  }
}

async function confirmExam(u, id) {
  const e = await db.getExam(id);
  if (!e) return send(u.id, `لا يوجد موعد برقم ${id}. الأرقام في /queue`);
  if (!await db.confirmExam(id)) {
    return send(u.id, e.admin_confirmed ? `🔵 أكدت هذا الموعد من قبل:\n${examText(e)}\n${confirmText(e)}` : `هذا الموعد ليس في القائمة النشطة (${STATUS[e.status]}).`);
  }
  await send(u.id, (e.students ? '🔵🟢 <b>أكده طالب أولاً، والآن أكدته أنت أيضاً:</b>' : '🔵 <b>أكدت هذا الموعد بنفسك:</b>') + `\n${examText(e)}`,
    inline([btn('↩️ تراجع عن التأكيد', `uc:${id}`)]));
  if (!e.confirmed_at) await gapAlert(u.id, e);
}

async function unconfirmExam(u, id) {
  const e = await db.getExam(id);
  if (!e || !await db.unconfirmExam(id)) return send(u.id, 'لا يوجد تأكيد منك لهذا الموعد.');
  await send(u.id, e.students
    ? `↩️ ألغيت تأكيدك. الموعد يبقى 🟢 مؤكداً بدليل من طالب:\n${examText(e)}`
    : `↩️ <b>تم التراجع.</b> الموعد الآن ⚪ غير مؤكد:\n${examText(e)}`);
}

/** 2 ظهراً: موعد اليوم انتهى على الأرجح. من نراسل، وما الموعد التالي في الفرع. */
export async function sendExamOver(id) {
  const admin = await getAdmin();
  const e = await db.getExam(id);
  if (!admin || e?.status !== 'active') return;
  if (e.awaiting_at) return send(admin.id, ...await experienceQuestion(e));   // السؤال الثاني فقط
  const next = await db.nextInBranch(e.branch_id, e.exam_date);
  await send(admin.id, `🏁 <b>موعد اليوم انتهى على الأرجح</b>\n${LINE}\n${await examDetails(e)}\n\n` +
    '📝 أرسلت الآن تذكيراً للطلاب المؤكدين. إذا لم يتواصل معك أحد، راسله وخذ تجربته.\n' +
    `${LINE}\n${next ? `⏭ <b>الموعد التالي في هذا الفرع:</b>\n${mark(next)} ${examText(next)}\n\n📣 يستحق نزول توقعاته بعد تسجيل التجارب.`
      : 'لا يوجد موعد آخر مسجل في هذا الفرع.'}`,
  inline([btn('🏁 إنهاء هذا الموعد', `done:${id}`, 'success')]));
  await gapAlert(admin.id, e, true);
}

// ───────────── إنهاء موعد: سؤالان، ولكل سؤال زر تراجع ─────────────

async function finishQuestion(e) {
  const later = e.confirmed_at ? null : (await db.gapsAround(e)).next;
  const notes = [
    e.exam_date > today() && `⚠️ <b>تاريخ هذا الامتحان لم يأتِ بعد</b> (${relative(e.exam_date)}).`,
    later && `⚠️ <b>هذا الموعد غير مؤكد بعد</b>، لكن بعده في نفس الفرع موعد مؤكد: 🟢 <b>${fmtLong(later)}</b>\n${HOW_TO_CONFIRM}`,
  ].filter(Boolean);
  return [
    `❓ <b>السؤال 1 من 2</b>\n<b>هل تم الانتهاء من هذا الموعد؟</b>\n${LINE}\n${await examDetails(e)}${notes.map((n) => `\n\n${n}`).join('')}`,
    inline([btn('✅ نعم، انتهى', `q1y:${e.id}`, 'success')], later ? [confirmButton(e)] : [], [btn('↩️ تراجع', `q1n:${e.id}`)]),
  ];
}
async function experienceQuestion(e) {
  const nobody = !(await db.examStudents(e.id)).length;
  return [
    `❓ <b>السؤال 2 من 2</b>\n<b>هل سجلت تجربة الطالب؟</b>\n${LINE}\n${await examDetails(e)}` +
    (nobody ? '\n\nℹ️ لا يوجد طلاب مؤكدون لهذا الموعد عندنا.' : ''),
    inline(
      [btn('✅ نعم، سجلتها', `q2y:${e.id}`, 'success'), btn('⏳ لا، ليس بعد', `q2n:${e.id}`, 'danger')],
      [btn('📝 أكتبها الآن', `ed:${e.branch_id}:${e.exam_date}`, 'primary')],
      nobody ? [btn('⏭ لا توجد تجربة، تابع', `q2y:${e.id}`)] : [],
      [btn('↩️ تراجع', `q2b:${e.id}`)],
    ),
  ];
}

/** /done بدون رقم: من أي فرع؟ لأن لكل فرع موعده المستحق. */
async function chooseDone(u) {
  const due = duePerBranch(await db.queue());
  if (!due.length) return send(u.id, 'لا توجد مواعيد مفتوحة.');
  await send(u.id, `🏁 <b>أي موعد انتهى؟</b>\n${LINE}\n${due.map(dueLine).join('\n')}`, inline(...branchButtons(due, (e) => `done:${e.id}`)));
}
async function done(u, id) {
  const e = await activeExam(u, id);
  if (e) await send(u.id, ...(e.awaiting_at ? await experienceQuestion(e) : await finishQuestion(e)));
}
/** خطوة داخل رسالة السؤال نفسها. */
async function doneStep(u, id, step) {
  const e = await activeExam(u, id);
  if (!e) return removeButtons(u);
  const title = `${esc(e.country)} – ${esc(e.city)}، ${fmt(e.exam_date)}`;
  if (step === 'q1n') return edit(u, `↩️ <b>تم التراجع.</b> الموعد ما زال مفتوحاً:\n${title}`);
  if (step === 'q1y') {
    await db.setAwaiting(id, true);
    return edit(u, ...await experienceQuestion({ ...e, awaiting_at: 1 }));
  }
  if (step === 'q2b') {
    await db.setAwaiting(id, false);
    return edit(u, ...await finishQuestion({ ...e, awaiting_at: null }));
  }
  if (step === 'q2n') {
    await db.setAwaiting(id, true);
    return edit(u, `⏳ <b>ننتظر تجربة الطالب.</b> الموعد ما زال مفتوحاً:\n${title}\n\n` +
      `سأسألك مرة أخرى كل يوم الساعة ${EXAM_OVER_HOUR}:00 بتوقيت ألمانيا: هل سجلت تجربة الطالب؟`,
    inline([btn('✅ سجلتها الآن', `q2y:${id}`, 'success')], [btn('↩️ تراجع', `q2b:${id}`)]));
  }
  if (!await db.setExamDone(id, true)) return;
  await edit(u, `✅ <b>انتهى الموعد وسُجلت التجربة:</b>\n${title}`);
  await showBranch(u, e.branch_id, '', id);
  await gapAlert(u.id, e, true);
}

/** طلبات التسجيل وطلبات التأجيل/الإلغاء في قائمتين منفصلتين. */
async function showPending(u, changes) {
  const total = await db.pendingCount(changes);
  if (!total) return send(u.id, changes ? '✅ لا توجد طلبات تأجيل أو إلغاء بانتظارك.' : '✅ لا توجد طلبات تسجيل بانتظارك.');
  await tasks.enqueue('card', { ids: (await db.pendingRequests(changes, 5)).map((r) => r.id) });
  if (total > 5) await send(u.id, `يوجد ${total - 5} طلبات أخرى. بعد معالجة هذه أرسل ${changes ? '/changes' : '/pending'}`);
}
const pending = (u) => showPending(u, false);
const changes = (u) => showPending(u, true);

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
  await sendLong(u.id, grouped(`🗓 <b>المواعيد (${exams.length})</b>\n${LEGEND}\nلتعديل موعد أو حذفه: <code>/exam</code> ثم رقمه`, exams,
    (e) => `📅 <b>${fmtLong(e.exam_date)}</b> – ${relative(e.exam_date)}`,
    (e) => `${mark(e)} ${esc(e.country)} – ${esc(e.city)}${e.students ? ` · 👥${e.students}` : ''}`));
}

// ───────────── الحذف من القوائم وExcel ─────────────

const RENUMBERED = '🔢 أُعيد ترقيم القائمة: كل رقم بعده نقص واحداً.';
const DELETE_USAGE = '🗑 <b>الحذف من القوائم ومن ملف Excel</b>\n\nاكتب الأمر وبجانبه الرقم من عمود «رقم»:\n\n' +
  '<code>/delrequest 1</code> – من «طلبات التسجيل»\n<code>/delchange 1</code> – من «طلبات التغيير»\n' +
  '<code>/delinquiry 1</code> – من «الاستفسارات»\n<code>/exam 12</code> – لحذف موعد من «المواعيد»\n\n' +
  'سأعرض لك التفاصيل وأسألك قبل الحذف. بعد كل حذف تُرقَّم القائمة من جديد بدءاً من 1.';
const person = (s) => (s.username ? `@${esc(s.username)}` : esc(s.first_name));
const listNumber = (arg) => (/^[1-9]\d{0,8}$/.test(arg) ? Number(arg) : null);
const confirmDelete = (action) => inline([btn('🗑 نعم، احذف', action, 'danger'), btn('↩️ لا', 'xn')]);

async function askRemoveRequest(u, changes, arg) {
  const n = listNumber(arg);
  if (!n) return send(u.id, DELETE_USAGE);
  const r = await db.requestByNumber(changes, n);
  if (!r) return send(u.id, `لا يوجد طلب برقم ${n}. الأرقام في عمود «رقم» في /export`);
  const exam = (r.exam_id && await db.getExam(r.exam_id)) || r;
  const status = REQUEST[r.status];
  const effects = {
    pending: 'لم تقرر بشأن هذا الطلب بعد. لن يصل للطالب أي إشعار.',
    rejected: 'لن يصل للطالب أي إشعار.',
    approved: r.kind === 'new'
      ? 'سيختفي الموعد من مواعيد الطالب ولن يصله إشعار. الموعد نفسه يبقى في «المواعيد»، ويصبح ⚪ غير مؤكد إذا لم يؤكده طالب آخر.'
      : 'التغيير الذي حدث على الموعد يبقى كما هو.',
  };
  await send(u.id, `🗑 <b>حذف ${await name(r)} نهائياً؟</b>\n\n👤 ${person(await db.getStudent(r.student_id))}\n${examText(exam)}\n` +
    `الحالة: ${status}\n\n${effects[r.status]}`, confirmDelete(`dr:${r.id}`));
}
async function removeRequest(u, id) {
  const r = await db.getRequest(id);
  if (!r) return send(u.id, '🗑 هذا الطلب محذوف من قبل.');
  const title = await name(r);
  await db.deleteRequest(r);
  await send(u.id, `🗑 <b>حُذف ${title}</b> مع أدلته.\n${RENUMBERED}`);
}

async function askRemoveInquiry(u, arg) {
  const n = listNumber(arg);
  if (!n) return send(u.id, DELETE_USAGE);
  const i = (await db.listInquiries()).find((x) => x.n === n);
  if (!i) return send(u.id, `لا يوجد استفسار برقم ${n}. الأرقام في /inquiries`);
  await send(u.id, `🗑 <b>حذف الاستفسار \u200E#${n} نهائياً؟</b>\n\n👤 ${person(i)}\n${examText(i)}`, confirmDelete(`di:${i.id}`));
}
async function removeInquiry(u, id) {
  const i = (await db.listInquiries()).find((x) => x.id === id);
  if (!i) return send(u.id, '🗑 هذا الاستفسار محذوف من قبل.');
  await db.deleteInquiry(id);
  await send(u.id, `🗑 <b>حُذف الاستفسار \u200E#${i.n}</b>\n${RENUMBERED}`);
}

// ───────────── استفسارات الطلاب ─────────────

export const newInquiries = async () => db.inquiriesSince(await kv.get('inquiries_seen') ?? 0);
const examState = (i) => {
  if (!i.exam_status) return '❗️ غير مسجل عندنا';
  if (i.exam_status !== 'active') return STATUS[i.exam_status];
  return i.confirmed_at ? '🟢 مؤكد عندنا' : '⚪ مسجل وغير مؤكد';
};
const REQUEST = { pending: '⏳ بانتظار تأكيدك', approved: '✅ مؤكد', rejected: '❌ مرفوض' };

async function inquiries(u) {
  const all = await db.listInquiries();
  const seen = await kv.get('inquiries_seen') ?? 0;
  await kv.set('inquiries_seen', Math.floor(Date.now() / 1000));
  if (!all.length) return send(u.id, '🔎 لا توجد استفسارات بعد.');
  const SHOW = 25;
  const line = (i) => `\u200F<b>${i.n}</b>. ${i.last_at > seen ? '🔔 ' : ''}${person(i)} · ` +
    `${esc(i.city)} ${fmt(i.exam_date)}\n     ${examState(i)}${i.request_status ? ` · طلبه: ${REQUEST[i.request_status]}` : ''}` +
    `${i.times > 1 ? ` · سأل ${i.times} مرات` : ''}`;
  const section = (title, list) => [
    `\n<b>${title} (${list.length})</b>`,
    ...list.slice(0, SHOW).map(line),
    ...(list.length > SHOW ? [`… و${list.length - SHOW} أخرى في /export`] : []),
  ];
  await sendLong(u.id, [
    `🔎 <b>استفسارات الطلاب (${all.length})</b>\nلحذف استفسار: <code>/delinquiry</code> ثم رقمه`,
    ...section('⭕ استفسر ولم يسجّل', all.filter((i) => !i.request_status)),
    ...section('✅ استفسر وسجّل', all.filter((i) => i.request_status)),
  ]);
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
  const [created, changed] = [[], []];
  for (const r of await db.exportRequests()) (r.kind === 'new' ? created : changed).push(r);
  const requestSheet = (name, list) => (
    {
      name,
      header: ['رقم', 'النوع', 'الحالة', 'الاسم', 'اليوزر', 'البريد', 'Telegram ID', 'الدولة', 'الفرع', 'التاريخ المطلوب',
        'التاريخ الحالي', 'حالة الموعد', 'عدد الأدلة', 'وقت الإرسال', 'وقت القرار', 'سبب الرفض'],
      rows: list.map((r, i) => [i + 1, kind[r.kind], status[r.status], r.first_name,
        r.username && `@${r.username}`, r.email, String(r.student_id), r.real_country, r.real_city, date(r.exam_date),
        date(r.current_exam_date), STATUS[r.exam_status], r.proofs, fmtTime(r.submitted_at), fmtTime(r.decided_at),
        r.reject_reason]),
    });
  const bytes = buildXlsx([
    requestSheet('طلبات التسجيل', created),
    requestSheet('طلبات التغيير', changed),
    {
      name: 'المواعيد',
      header: ['رقم الموعد', 'الدولة', 'الفرع', 'التاريخ', 'الحالة', 'التأكيد', 'الطلاب المؤكدون', 'وقت الإنهاء'],
      rows: (await db.exportExams()).map((e) => [e.id, e.country, e.city, date(e.exam_date), STATUS[e.status],
        !e.confirmed_at ? 'غير مؤكد' : confirmers(e).map((c) => (c.icon === '🟢' ? 'طالب' : 'أنت')).join(' ثم ') || 'مؤكد', e.students, fmtTime(e.done_at)]),
    },
    {
      name: 'التجارب',
      header: ['رقم', 'الدولة', 'الفرع', 'تاريخ الامتحان', 'التجربة', 'وقت الحفظ'],
      rows: (await db.exportExperiences()).map((x, n) => [n + 1, x.country, x.city, date(x.exam_date), x.text, fmtTime(x.saved_at)]),
    },
    {
      name: 'الاستفسارات',
      header: ['رقم', 'الاسم', 'اليوزر', 'البريد', 'الدولة', 'الفرع', 'التاريخ', 'الموعد عندنا', 'هل سجّل؟', 'عدد المرات', 'آخر استفسار'],
      rows: (await db.listInquiries()).sort((a, b) => a.n - b.n).map((i) => [i.n, i.first_name, i.username && `@${i.username}`, i.email, i.country, i.city,
        date(i.exam_date), examState(i), i.request_status ? `نعم: ${REQUEST[i.request_status]}` : 'لا', i.times, fmtTime(i.last_at)]),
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
async function eachLine(u, input, usage, parse, save, note = '') {
  const lines = input.split('\n').map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return send(u.id, usage);
  const parsed = lines.map(parse);
  const good = parsed.filter(Boolean);
  const bad = lines.filter((_, i) => !parsed[i]);
  if (good.length) await save(good);
  await sendLong(u.id, [
    `✅ تم حفظ: <b>${good.length}</b>${good.length ? note : ''}`,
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
  ['next', '⏭ المستحق الآن في كل فرع'],
  ['done', '🏁 إنهاء موعد'],
  ['pending', '📥 طلبات تسجيل المواعيد'],
  ['changes', '🔄 طلبات التأجيل والإلغاء'],
  ['queue', '🗓 كل المواعيد'],
  ['gaps', 'ℹ️ غير مؤكدة وبعدها موعد مؤكد'],
  ['proposals', '🖼 مواعيد من الصور بانتظار موافقتك'],
  ['inquiries', '🔎 استفسارات الطلاب'],
  ['erfahrung', '📝 تسجيل تجربة طالب'],
  ['erfahrungen', '📖 عرض التجارب المحفوظة'],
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
  report.push(webappUrl() ? '✅ صندوق التاريخ' : '⚠️ صندوق التاريخ غير مفعّل بعد');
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

export const COMMANDS = {
  admin: panel,
  help: (u) => send(u.id, ADMIN_HELP),
  setup,
  next: showDue,
  pending,
  changes,
  queue,
  gaps: showGaps,
  proposals: showProposals,
  inquiries,
  branches,
  erfahrung: startWriting,
  erfahrungen: startReading,
  export: exportXlsx,
  done: (u, arg) => {
    if (!arg) return chooseDone(u);
    return /^\d{1,9}$/.test(arg) ? done(u, Number(arg)) : send(u.id, 'اكتب: <code>/done</code> أو <code>/done 12</code>');
  },
  add: (u, arg) => eachLine(u, arg, ADD_USAGE, (line) => {
    const m = /^(\S+?)\s*[|،,;\s]\s*(.+)$/.exec(line);
    const date = m && parseDate(m[1]);
    const b = m && parseBranch(m[2]);
    return date && b && [date, ...b];
  }, db.addExams, '\n⚪ الجديد منها غير مؤكد حتى يرسل طالب دليلاً وتقبله.'),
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
  confirm: (u, arg) => (/^\d{1,9}$/.test(arg) ? confirmExam(u, Number(arg)) : send(u.id, 'اكتب رقم الموعد من /queue، مثال: <code>/confirm 12</code>')),
  delrequest: (u, arg) => askRemoveRequest(u, false, arg),
  delchange: (u, arg) => askRemoveRequest(u, true, arg),
  delinquiry: askRemoveInquiry,
  exam: (u, arg) => (/^\d{1,9}$/.test(arg) ? showExam(u, Number(arg)) : send(u.id, 'اكتب رقم الموعد من /queue، مثال: <code>/exam 12</code>')),
  drop: (u, arg) => dropExam(u, Number(arg || NaN)),
};
const VIEWS = { next: COMMANDS.next, pending, changes, queue, gaps: showGaps, proposals: showProposals, inquiries, export: exportXlsx, branches, write: startWriting, read: startReading, help: COMMANDS.help, delete: (u) => send(u.id, DELETE_USAGE) };

/** يعيد false إذا لم يكن أمراً للأدمن، فيكمل كطالب عادي (للتجربة). */
export async function adminMessage(u, text) {
  const m = /^\/([a-z]+)(?:@\w+)?\s*([\s\S]*)$/.exec(text ?? '');
  if (!m || !Object.hasOwn(COMMANDS, m[1])) return false;
  await COMMANDS[m[1]](u, m[2].trim());
  return true;
}

export async function adminCallback(u, data) {
  const [action, ...args] = data.split(':');
  const [a, b] = args;
  const id = Number(a);
  const actions = {
    a: () => VIEWS[a]?.(u),
    done: () => done(u, id),
    q1y: () => doneStep(u, id, action),
    q1n: () => doneStep(u, id, action),
    q2y: () => doneStep(u, id, action),
    q2n: () => doneStep(u, id, action),
    q2b: () => doneStep(u, id, action),
    br: () => showBranch(u, id),
    cf: () => confirmExam(u, id),
    uc: async () => { await removeButtons(u); await unconfirmExam(u, id); },
    xk: () => removeButtons(u),
    ...experienceActions(u, args),
    ...proposalActions(u, id),
    xi: () => showExam(u, id),
    undo: async () => {
      await removeButtons(u);
      const e = await db.getExam(id);
      if (e) await showBranch(u, e.branch_id, await db.setExamDone(id, false) ? '↩️ <b>تم التراجع.</b> عاد الموعد إلى القائمة.\n\n' : '');
    },
    xd: () => askExam(u, id, false),
    xx: () => askExam(u, id, true),
    xdy: async () => { await removeButtons(u); await dropExam(u, id); },
    xxy: async () => { await removeButtons(u); await deleteExam(u, id); },
    xn: () => removeButtons(u),
    ok: () => approve(u, id),
    no: () => askDecision(u, id, (title) => [`${title}: ما سبب الرفض؟ (سيصل السبب للطالب)`,
      inline(...ar.rejectReasons.map((r, i) => [btn(r, `rj:${id}:${i}`)]), [btn('↩️ رجوع', `back:${id}`)])]),
    back: () => askDecision(u, id, async (title, r) => [`${title}: هل تؤكد؟`, await decideButtons(r)]),
    au: () => addOnly(u, id),
    dr: async () => { await removeButtons(u); await removeRequest(u, id); },
    di: async () => { await removeButtons(u); await removeInquiry(u, id); },
    rj: () => reject(u, id, ar.rejectReasons[Number(b)]),
  };
  if (!Object.hasOwn(actions, action)) return false;
  await api.answerCallbackQuery({ callback_query_id: u.callbackId }).catch(() => {});
  await actions[action]();
  return true;
}
