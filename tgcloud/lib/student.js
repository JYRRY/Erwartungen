// واجهة الطالب: الاشتراك ← البريد ← اليوزر ← الفرع ← التاريخ ← الدليل ← الإرسال
import { api, kv } from 'sdk';
import * as db from './store.js';
import { MAX_DAYS_AHEAD, MAX_FILE_MB, MAX_PENDING, MAX_PROOFS } from './config.js';
import { addDays, fmtLong, parseDate, today } from './dates.js';
import { isPdf, sha256 } from './bytes.js';
import { sendRequestCard } from './admin.js';
import { esc, T } from './texts.js';
import {
  btn, edit, examText, inline, missingChannels, notifyAdmin, parseBranch, REMOVE_KEYBOARD, removeButtons, send,
  webappUrl,
} from './tg.js';

const PAGE = 20;
const CANCEL = '❌ إلغاء';
const answer = (u, text) =>
  api.answerCallbackQuery({ callback_query_id: u.callbackId, ...(text && { text, show_alert: true }) }).catch(() => {});

// ───────────── التسجيل ─────────────

/** يعيد true إذا اكتمل تسجيل الطالب، وإلا يرسل له الخطوة الناقصة. */
async function ready(u) {
  const s = u.student;
  let missing;
  try {
    missing = await missingChannels(u.id);
  } catch (e) {
    const reason = e.description ?? e.message;
    console.error(`subscription check failed: ${reason}`);
    await send(u.id, T.subscriptionBroken);
    if (await kv.add(`alert:subscription:${today()}`, 1, { ttl: 172800 })) {
      await notifyAdmin('🚨 <b>لا أستطيع التحقق من الاشتراك</b>، والطلاب متوقفون الآن.\n\nتأكد أنني <b>مشرف (Admin)</b> ' +
        `في JYRY GROUP وفي JYRY DISKUSSION، ثم أرسل /setup\n\n<code>${esc(reason)}</code>`);
    }
    return false;
  }
  if (missing.length) {
    await send(u.id, T.subscribe(s.first_name), inline(...missing, [btn('✅ اشتركت', 'sub')]));
    return false;
  }
  if (!s.email) {
    await db.setState(u.id, 'email');
    await send(u.id, T.askEmail);
    return false;
  }
  if (!s.username) {
    await send(u.id, T.noUsername,
      inline([btn('❓ ليس لديك يوزر خاص؟ اضغط هنا', 'uguide')], [btn('✅ أنشأت اليوزر', 'ucheck')]));
    return false;
  }
  return true;
}

async function menu(u) {
  const draft = await db.getDraft(u.id);
  await send(u.id, T.menu(u.student.first_name), inline(
    draft ? [btn('▶️ متابعة الطلب غير المكتمل', 'resume')] : [],
    [btn('➕ تسجيل موعد امتحان', 'new')],
    [btn('🔄 المعهد أجّل أو ألغى موعدي', 'change')],
    [btn('📋 مواعيدي', 'status'), btn('💡 لماذا تجربتي مهمة؟', 'why')],
  ));
}

// ───────────── موعد جديد ─────────────

/** إذا كان التسجيل ناقصاً يطلب الخطوة الناقصة، وإلا يبدأ موعداً جديداً مباشرة. */
async function startNew(u) {
  if (!await ready(u)) return;
  if (await db.pendingOf(u.id) >= MAX_PENDING) return send(u.id, T.tooManyPending);
  await db.createDraft(u.id, 'new');
  await askCountry(u);
}

function pager(items, page, prefix, back) {
  const shown = items.slice(page * PAGE, (page + 1) * PAGE);
  const rows = [];
  for (let i = 0; i < shown.length; i += 2) rows.push(shown.slice(i, i + 2));
  rows.push([
    ...(page > 0 ? [btn('◀️ السابق', `${prefix}:${page - 1}`)] : []),
    ...((page + 1) * PAGE < items.length ? [btn('التالي ▶️', `${prefix}:${page + 1}`)] : []),
  ]);
  rows.push([btn('✍️ فرعي غير موجود في القائمة', 'bx')], back ? [btn('↩️ رجوع إلى الدول', back)] : []);
  return inline(...rows);
}

async function askCountry(u, page = 0, show = send) {
  const byCountry = new Map((await db.branches()).map((b) => [b.country, b]));
  if (!byCountry.size) return askBranchText(u);
  const items = [...byCountry.values()].map((b) => btn(b.country, `c:${b.id}:0`));
  await show(show === send ? u.id : u, T.pickCountry, pager(items, page, 'cp'));
}

async function askCity(u, branchId, page) {
  const picked = await db.getBranch(branchId);
  if (!picked) return send(u.id, T.expired);
  const cities = (await db.branches()).filter((b) => b.country === picked.country);
  await edit(u, T.pickCity(picked.country),
    pager(cities.map((b) => btn(b.city, `b:${b.id}`)), page, `c:${branchId}`, 'cp:0'));
}

async function askBranchText(u) {
  await db.setState(u.id, 'branch');
  await send(u.id, T.typeBranch);
}

async function chooseBranch(u, country, city) {
  const draft = await db.getDraft(u.id);
  if (draft?.kind !== 'new') return send(u.id, T.expired);
  await db.setDraftBranch(draft.id, country, city);
  await askDate(u, 'new', `🏛 ${esc(country)} – ${esc(city)}\n\n`);
}

// ───────────── التاريخ ─────────────

async function askDate(u, kind, prefix = '') {
  await db.setState(u.id, 'date');
  const url = await webappUrl();
  await send(u.id, prefix + T.askDate(kind === 'new', !!url), {
    keyboard: [
      ...(url ? [[{ text: '📅 افتح صندوق التاريخ', web_app: { url } }]] : []),
      [{ text: CANCEL }],
    ],
    resize_keyboard: true,
    is_persistent: true,
  });
}

async function onDate(u, input) {
  const draft = await db.getDraft(u.id);
  if (!draft?.city || draft.kind === 'cancel') return send(u.id, T.expired);
  const date = parseDate(input);
  if (!date) return send(u.id, T.badDate);
  if (date < today()) return send(u.id, T.pastDate);
  if (date > addDays(today(), MAX_DAYS_AHEAD)) return send(u.id, T.farDate);
  if (draft.kind === 'postpone' && (await db.getExam(draft.exam_id)).exam_date === date) return send(u.id, T.sameDate);
  if (draft.kind === 'new' && await db.alreadyRegistered(u.id, draft.country, draft.city, date)) {
    await db.discardDraft(u.id);
    return send(u.id, T.duplicate, REMOVE_KEYBOARD);
  }
  await db.setDraftDate(draft.id, date);
  await send(u.id, T.dateSaved(fmtLong(date)), REMOVE_KEYBOARD);
  await askProof(u, draft.kind);
}

// ───────────── الدليل ─────────────

async function askProof(u, kind) {
  await db.setState(u.id, 'proof');
  await send(u.id, kind === 'new' ? T.askProofNew : T.askProofChange);
}

const proofButtons = () =>
  inline([btn('✅ إرسال للأدمن', 'submit')], [btn('✏️ البدء من جديد', 'new'), btn(CANCEL, 'discard')]);

async function onFile(u, message) {
  const draft = u.student.state === 'proof' ? await db.getDraft(u.id) : null;
  if (!draft) return send(u.id, T.fallback);

  const doc = message.document;
  const photo = message.photo?.at(-1);
  const pdf = !!doc && (doc.mime_type === 'application/pdf' || /\.pdf$/i.test(doc.file_name ?? ''));
  const image = !!photo || !!doc?.mime_type?.startsWith('image/');
  if (!pdf && draft.kind === 'new') return send(u.id, T.needPdf);
  if (!pdf && !image) return send(u.id, T.needPdfOrPhoto);
  const file = doc ?? photo;
  if ((file.file_size ?? 0) > MAX_FILE_MB * 1024 * 1024) return send(u.id, T.tooBig);
  const existing = await db.proofsOf(draft.id);
  if (existing.length >= MAX_PROOFS) return send(u.id, T.tooManyProofs, proofButtons());

  let bytes;
  try {
    bytes = await api.getFileContent(file.file_id);
  } catch (e) {
    console.error(`proof download failed: ${e.description ?? e.message}`);
    return send(u.id, T.downloadFailed);
  }
  if (pdf && !isPdf(bytes)) return send(u.id, T.brokenPdf);
  const hash = sha256(bytes);
  if (existing.some((p) => p.sha256 === hash)) return send(u.id, T.duplicateFile, proofButtons());

  const name = [...(doc?.file_name ?? 'screenshot.jpg').normalize('NFC')].slice(0, 120).join('');
  await db.addProof({
    requestId: draft.id, kind: photo ? 'photo' : 'document', fileId: file.file_id, fileName: name, sha256: hash,
  });
  await send(u.id, T.review(name, await summary(draft)), proofButtons());
}

async function summary(r) {
  if (r.kind === 'new') return examText(r);
  const exam = examText(await db.getExam(r.exam_id));
  return r.kind === 'cancel'
    ? `🚫 إلغاء من المعهد\n${exam}`
    : `🔄 تأجيل من المعهد\n${exam}\n➡️ الجديد: <b>${fmtLong(r.exam_date)}</b>`;
}

async function submit(u) {
  const draft = await db.getDraft(u.id);
  if (!draft) return send(u.id, T.expired);
  if (!isComplete(draft)) return resume(u, draft);
  if (!(await db.proofsOf(draft.id)).length) return send(u.id, T.sendProofFirst);
  if (!await ready(u)) return;
  const request = await db.submitDraft(u.id, draft.id);
  if (!request) return;                                    // ضغطة مكررة
  await removeButtons(u);
  if (request.kind === 'new') {
    await send(u.id, T.submitted);
    await send(u.id, T.experience, inline([btn('💡 لماذا نفعل هذا؟', 'why')]));
  } else await send(u.id, T.submittedChange);
  // الطلب محفوظ الآن. أي فشل في الإرسال للأدمن لا يضيعه: يبقى في /pending والتذكير اليومي
  try {
    await sendRequestCard(request);
  } catch (e) {
    console.error(`card for request ${request.id} failed:`, e);
  }
}

const isComplete = (d) => !!d.city && (d.kind === 'cancel' || !!d.exam_date);

async function resume(u, draft) {
  if (!draft) return send(u.id, T.expired);
  if (!draft.city) return askCountry(u);
  if (!isComplete(draft)) return askDate(u, draft.kind);
  await askProof(u, draft.kind);
}

// ───────────── تأجيل / إلغاء من المعهد ─────────────

/** أسبوع إلى الخلف: قد يبلغنا الطالب بالإلغاء بعد يوم الامتحان. */
const changeable = (u) => db.changeableExams(u.id, addDays(today(), -7));

async function startChange(u) {
  if (!await ready(u)) return;
  const exams = await changeable(u);
  if (!exams.length) return send(u.id, T.noChangeable);
  await send(u.id, T.pickExam, inline(...exams.map((e) => [btn(`${e.city} – ${fmtLong(e.exam_date)}`, `ch:${e.id}`)])));
}

async function pickChange(u, examId) {
  const exam = (await changeable(u)).find((e) => e.id === examId);
  if (!exam) return send(u.id, T.expired);
  await send(u.id, T.pickChange(examText(exam)),
    inline([btn('📅 تأجيل إلى تاريخ جديد', `chp:${examId}`)], [btn('🚫 إلغاء الموعد', `chc:${examId}`)]));
}

async function beginChange(u, kind, examId) {
  const exam = (await changeable(u)).find((e) => e.id === examId);
  if (!exam) return send(u.id, T.expired);
  if (await db.pendingOf(u.id) >= MAX_PENDING) return send(u.id, T.tooManyPending);
  await db.createDraft(u.id, kind, exam);
  if (kind === 'postpone') await askDate(u, kind, `${examText(exam)}\n\n`);
  else await askProof(u, kind);
}

async function status(u) {
  const list = await db.studentRequests(u.id);
  if (!list.length) return send(u.id, T.noAppointments);
  const label = (r) => {
    if (r.status === 'pending') return '⏳ بانتظار تأكيد الأدمن';
    if (r.status === 'rejected') return `❌ مرفوض: ${esc(r.reject_reason)}`;
    return { cancelled: '🚫 ألغاه المعهد', done: '🏁 انتهى' }[r.exam_status] ?? '✅ مؤكد';
  };
  await send(u.id, '📋 <b>مواعيدك</b>\n\n' +
    list.map((r) => `${examText({ ...r, exam_date: r.real_date })}\n${label(r)}`).join('\n\n'));
}

const why = (u) => send(u.id, T.why);
async function discard(u) {
  await db.discardDraft(u.id);
  await send(u.id, T.cancelled, REMOVE_KEYBOARD);
}

// ───────────── التوجيه ─────────────

const COMMANDS = {
  start: async (u) => { if (await ready(u)) await menu(u); },
  termin: startNew,
  change: startChange,
  status,
  warum: why,
  email: async (u) => {
    await db.setState(u.id, 'email');
    await send(u.id, T.askEmail);
  },
};

export async function studentMessage(u, message) {
  if (message.web_app_data) return onDate(u, message.web_app_data.data);
  if (message.document || message.photo) return onFile(u, message);
  const text = message.text?.trim();
  if (!text) return send(u.id, T.fallback);
  const command = /^\/([a-z]+)/.exec(text)?.[1];
  if (command) return (COMMANDS[command] ?? (() => send(u.id, T.fallback)))(u);
  if (text === CANCEL) return discard(u);

  switch (u.student.state) {
    case 'email': return onEmail(u, text.toLowerCase());
    case 'branch': {
      const b = parseBranch(text);
      return b ? chooseBranch(u, ...b) : send(u.id, T.badBranch);
    }
    case 'date': return onDate(u, text);
    case 'proof': {
      const draft = await db.getDraft(u.id);
      return send(u.id, draft?.kind === 'new' ? T.needPdf : T.needPdfOrPhoto);
    }
    default: return send(u.id, T.fallback);
  }
}

async function onEmail(u, email) {
  if (!/^[a-z0-9](?:[a-z0-9.+]{0,62}[a-z0-9])?@gmail\.com$/.test(email) || email.includes('..')) {
    return send(u.id, T.badEmail);
  }
  const first = !u.student.email;
  await db.setEmail(u.id, email);
  u.student.email = email;
  await send(u.id, T.emailSaved(email));
  const draft = await db.getDraft(u.id);
  if (draft) await resume(u, draft);
  else if (first) await startNew(u);
}

export async function studentCallback(u, data) {
  // هذان الزران قد يجيبان بنافذة منبثقة، لذلك يردان بنفسيهما
  if (data === 'sub') {
    const missing = await missingChannels(u.id).catch(() => []);
    if (missing.length) return answer(u, T.notSubscribed);
    await answer(u);
    return u.student.email && u.student.username ? COMMANDS.start(u) : startNew(u);
  }
  if (data === 'ucheck') {
    if (!u.student.username) return answer(u, T.usernameStillMissing);
    await answer(u);
    await send(u.id, T.usernameSaved(u.student.username));
    const draft = await db.getDraft(u.id);
    if (!draft) return startNew(u);
    return await ready(u) ? resume(u, draft) : undefined;
  }

  await answer(u);
  const [action, a, b] = data.split(':');
  const id = Number(a);
  switch (action) {
    case 'uguide': return send(u.id, T.usernameGuide, inline([btn('✅ أنشأت اليوزر', 'ucheck')]));
    case 'new': return startNew(u);
    case 'change': return startChange(u);
    case 'status': return status(u);
    case 'why': return why(u);
    case 'submit': return submit(u);
    case 'resume': return resume(u, await db.getDraft(u.id));
    case 'discard': return discard(u);
    case 'cp': return askCountry(u, id, edit);
    case 'c': return askCity(u, id, Number(b));
    case 'bx': return (await db.getDraft(u.id))?.kind === 'new' ? askBranchText(u) : send(u.id, T.expired);
    case 'b': {
      const branch = await db.getBranch(id);
      return branch ? chooseBranch(u, branch.country, branch.city) : send(u.id, T.expired);
    }
    case 'ch': return pickChange(u, id);
    case 'chp': return beginChange(u, 'postpone', id);
    case 'chc': return beginChange(u, 'cancel', id);
  }
}
