// واجهة الطالب: الاشتراك ← البريد ← اليوزر ← الفرع ← التاريخ ← الدليل ← الإرسال
import { api, kv, tasks } from 'sdk';
import * as db from './store.js';
import { CHANNEL_LINK, HASH_MAX_MB, MAX_DAYS_AHEAD, MAX_FILE_MB, MAX_PENDING, MAX_PROOFS } from './config.js';
import { addDays, countDays, daysUntil, fmtLong, parseDate, today } from './dates.js';
import { buttonLabel } from './format.js';
import { isPdf, sha256 } from './bytes.js';
import { LANGS, reasonFor } from './i18n.js';
import { esc } from './texts.js';
import {
  btn, cityName, countryName, edit, examText, inline, link, missingChannels, notifyAdmin, parseBranch, REMOVE_KEYBOARD, removeButtons, send,
  webappUrl,
} from './tg.js';

const PAGE = 20;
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
    await send(u.id, u.t.subscriptionBroken);
    if (await kv.add(`alert:subscription:${today()}`, 1, { ttl: 172800 })) {
      await notifyAdmin('🚨 <b>لا أستطيع التحقق من الاشتراك</b>، والطلاب متوقفون الآن.\n\nتأكد أنني <b>مشرف (Admin)</b> ' +
        `في JYRY GROUP وفي JYRY DISKUSSION، ثم أرسل /setup\n\n<code>${esc(reason)}</code>`);
    }
    return false;
  }
  if (missing.length) {
    await send(u.id, u.t.subscribe(s.first_name), inline(...missing, [btn(u.t.b.subscribed, 'sub')]));
    return false;
  }
  if (!s.email) {
    await db.setState(u.id, 'email');
    await send(u.id, u.t.askEmail);
    return false;
  }
  if (!s.username) {
    await send(u.id, u.t.noUsername,
      inline([btn(u.t.b.noUsername, 'uguide')], [btn(u.t.b.usernameDone, 'ucheck')]));
    return false;
  }
  return true;
}

async function menu(u) {
  const draft = await db.getDraft(u.id);
  await send(u.id, u.t.menu(u.student.first_name), inline(
    draft ? [btn(u.t.b.resume, 'resume')] : [],
    [btn(u.t.b.new, 'new')],
    [btn(u.t.b.ask, 'ask')],
    [btn(u.t.b.change, 'change')],
    [btn(u.t.b.status, 'status'), btn(u.t.b.branches, 'branches')],
    [btn(u.t.b.faq, 'faq'), btn(u.t.b.why, 'why')],
  ));
}

// ───────────── موعد جديد ─────────────

async function startNew(u) {
  if (!await ready(u)) return;
  if (await db.pendingOf(u.id) >= MAX_PENDING) return send(u.id, u.t.tooManyPending);
  await db.createDraft(u.id, 'new');
  await askCountry(u);
}

function pager(u, items, page, prefix, back, other = 'bx') {
  items = items.toSorted((a, b) => (a.text < b.text ? -1 : 1));
  const shown = items.slice(page * PAGE, (page + 1) * PAGE);
  const rows = [];
  for (let i = 0; i < shown.length; i += 2) rows.push(shown.slice(i, i + 2));
  rows.push([
    ...(page > 0 ? [btn(u.t.b.prev, `${prefix}:${page - 1}`)] : []),
    ...((page + 1) * PAGE < items.length ? [btn(u.t.b.next, `${prefix}:${page + 1}`)] : []),
  ]);
  rows.push([btn(u.t.b.otherBranch, other)], back ? [btn(u.t.b.backToCountries, back)] : []);
  return inline(...rows);
}

async function askCountry(u, page = 0, show = send) {
  const byCountry = new Map((await db.branches()).map((b) => [b.country, b]));
  if (!byCountry.size) return askBranchText(u);
  const items = [...byCountry.values()].map((b) => btn(countryName(b, u.lang), `c:${b.id}:0`));
  await show(show === send ? u.id : u, u.t.pickCountry, pager(u, items, page, 'cp'));
}

async function askCity(u, branchId, page) {
  const picked = await db.getBranch(branchId);
  if (!picked) return send(u.id, u.t.expired);
  const cities = (await db.branches()).filter((b) => b.country === picked.country);
  await edit(u, u.t.pickCity(countryName(picked, u.lang)),
    pager(u, cities.map((b) => btn(cityName(b, u.lang), `b:${b.id}`)), page, `c:${branchId}`, 'cp:0'));
}

async function askBranchText(u) {
  await db.setState(u.id, 'branch');
  await send(u.id, u.t.typeBranch);
}

async function chooseBranch(u, country, city) {
  const known = await db.findBranch(country, city);
  if (known) ({ country, city } = known);
  const draft = await db.getDraft(u.id);
  if (draft?.kind !== 'new') return send(u.id, u.t.expired);
  await db.setDraftBranch(draft.id, country, city);
  await askDate(u, 'new', `${examText(known ?? { country, city }, u.lang)}\n\n`);
}

// ───────────── التاريخ ─────────────

async function askDate(u, kind, prefix = '') {
  await db.setState(u.id, 'date');
  await sendDateBox(u, (box) => prefix + u.t.askDate(kind === 'new', box));
}

/** رسالة مع زر صندوق التاريخ الكبير أسفل الشاشة. */
async function sendDateBox(u, text) {
  const url = webappUrl(u.student);
  await send(u.id, text(!!url), {
    keyboard: [
      ...(url ? [[{ text: u.t.b.openDate, web_app: { url } }]] : []),
      [{ text: u.t.b.cancel }],
    ],
    resize_keyboard: true,
    is_persistent: true,
  });
}

/** يعيد التاريخ إذا كان مقبولاً، وإلا يشرح للطالب المشكلة. */
async function checkDate(u, input) {
  const date = parseDate(input);
  const problem = !date ? u.t.badDate
    : date < today() ? u.t.pastDate
    : date > addDays(today(), MAX_DAYS_AHEAD) ? u.t.farDate : null;
  if (!problem) return date;
  await send(u.id, problem);
}

async function onDate(u, input) {
  const askBranch = askedBranch(u);
  if (askBranch) return onInquiryDate(u, askBranch, input);
  const draft = await db.getDraft(u.id);
  if (!draft?.city || draft.kind === 'cancel') return send(u.id, u.t.expired);
  const date = await checkDate(u, input);
  if (!date) return;
  if (draft.kind === 'postpone' && (await db.getExam(draft.exam_id)).exam_date === date) return send(u.id, u.t.sameDate);
  if (draft.kind === 'new' && await db.alreadyRegistered(u.id, draft.country, draft.city, date)) {
    await db.discardDraft(u.id);
    return send(u.id, u.t.duplicate, REMOVE_KEYBOARD);
  }
  await db.setDraftDate(draft.id, date);
  await send(u.id, u.t.dateSaved(fmtLong(date, u.lang)), REMOVE_KEYBOARD);
  await askProof(u, draft.kind);
}

// ───────────── الدليل ─────────────

async function askProof(u, kind) {
  await db.setState(u.id, 'proof');
  await send(u.id, kind === 'new' ? u.t.askProofNew : u.t.askProofChange);
}

const proofButtons = (u) =>
  inline([btn(u.t.b.submit, 'submit', 'success')], [btn(u.t.b.restart, 'new'), btn(u.t.b.cancel, 'discard')]);

async function onFile(u, message) {
  const draft = u.student.state === 'proof' ? await db.getDraft(u.id) : null;
  if (!draft) return send(u.id, u.t.fallback);

  const doc = message.document;
  const photo = message.photo?.at(-1);
  const pdf = !!doc && (doc.mime_type === 'application/pdf' || /\.pdf$/i.test(doc.file_name ?? ''));
  const image = !!photo || !!doc?.mime_type?.startsWith('image/');
  if (!pdf && draft.kind === 'new') return send(u.id, u.t.needPdf);
  if (!pdf && !image) return send(u.id, u.t.needPdfOrPhoto);
  const file = doc ?? photo;
  if ((file.file_size ?? 0) > MAX_FILE_MB * 1024 * 1024) return send(u.id, u.t.tooBig);
  const existing = await db.proofsOf(draft.id);
  if (existing.length >= MAX_PROOFS) return send(u.id, u.t.tooManyProofs, proofButtons(u));

  // file_unique_id يكشف إعادة إرسال نفس الملف داخل تيليجرام، والبصمة تكشفه حتى لو رُفع من جديد
  let hash = `tg:${file.file_unique_id}`;
  if ((file.file_size ?? 0) <= HASH_MAX_MB * 1024 * 1024) {
    let bytes;
    try {
      bytes = await api.getFileContent(file.file_id);
    } catch (e) {
      console.error(`proof download failed: ${e.description ?? e.message}`);
      return send(u.id, u.t.downloadFailed);
    }
    if (pdf && !isPdf(bytes)) return send(u.id, u.t.brokenPdf);
    hash = sha256(bytes);
  }
  if (existing.some((p) => p.sha256 === hash)) return send(u.id, u.t.duplicateFile, proofButtons(u));

  const name = [...(doc?.file_name ?? 'screenshot.jpg').normalize('NFC')].slice(0, 120).join('');
  await db.addProof({
    requestId: draft.id, kind: photo ? 'photo' : 'document', fileId: file.file_id, fileName: name, sha256: hash,
  });
  await send(u.id, u.t.review(name, await summary(u, draft)), proofButtons(u));
}

async function summary(u, r) {
  if (r.kind === 'new') return examText((await db.withNames([r]))[0], u.lang);
  const exam = examText(await db.getExam(r.exam_id), u.lang);
  return r.kind === 'cancel'
    ? `${u.t.summaryCancel}\n${exam}`
    : `${u.t.summaryPostpone}\n${exam}\n${u.t.summaryNewDate(fmtLong(r.exam_date, u.lang))}`;
}

async function submit(u) {
  const draft = await db.getDraft(u.id);
  if (!draft) return send(u.id, u.t.expired);
  if (!isComplete(draft)) return resume(u, draft);
  if (!(await db.proofsOf(draft.id)).length) return send(u.id, u.t.sendProofFirst);
  if (!await ready(u)) return;
  const request = await db.submitDraft(u.id, draft.id);
  if (!request) return;                                    // ضغطة مكررة
  await removeButtons(u);
  if (request.kind === 'new') {
    await send(u.id, u.t.submitted);
    await send(u.id, u.t.experience, inline([btn(u.t.b.whyThis, 'why')]));
  } else await send(u.id, u.t.submittedChange);
  // الطلب محفوظ الآن. أي فشل في الإرسال للأدمن لا يضيعه: يبقى في /pending والتذكير اليومي
  try {
    await tasks.enqueue('card', { ids: [request.id] });
  } catch (e) {
    console.error(`card for request ${request.id} failed:`, e);
  }
}

const isComplete = (d) => !!d.city && (d.kind === 'cancel' || !!d.exam_date);

async function resume(u, draft) {
  if (!draft) return send(u.id, u.t.expired);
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
  if (!exams.length) return send(u.id, u.t.noChangeable);
  await send(u.id, u.t.pickExam, inline(...exams.map((e) => [btn(`${cityName(e, u.lang)} – ${fmtLong(e.exam_date, u.lang)}`, `ch:${e.id}`)])));
}

async function pickChange(u, examId) {
  const exam = (await changeable(u)).find((e) => e.id === examId);
  if (!exam) return send(u.id, u.t.expired);
  await send(u.id, u.t.pickChange(examText(exam, u.lang)),
    inline([btn(u.t.b.postpone, `chp:${examId}`)], [btn(u.t.b.cancelExam, `chc:${examId}`)]));
}

async function beginChange(u, kind, examId) {
  const exam = (await changeable(u)).find((e) => e.id === examId);
  if (!exam) return send(u.id, u.t.expired);
  if (await db.pendingOf(u.id) >= MAX_PENDING) return send(u.id, u.t.tooManyPending);
  await db.createDraft(u.id, kind, exam);
  if (kind === 'postpone') await askDate(u, kind, `${examText(exam, u.lang)}\n\n`);
  else await askProof(u, kind);
}

async function status(u) {
  const list = await db.withNames(await db.studentRequests(u.id));
  if (!list.length) return send(u.id, u.t.noAppointments);
  const label = (r) => {
    if (r.status === 'pending') return u.t.statusPending;
    if (r.status === 'rejected') return u.t.statusRejected(reasonFor(u.student, r.reject_reason));
    return { cancelled: u.t.statusCancelled, done: u.t.statusDone }[r.exam_status] ?? u.t.statusConfirmed +
      (r.previous_date ? `\n${u.t.statusIn(waitDays(r.previous_date, u.lang))}` : '');
  };
  await send(u.id, `${u.t.statusTitle}\n\n${
    list.map((r) => `${examText({ ...r, exam_date: r.real_date }, u.lang)}\n${label(r)}`).join('\n\n')}`);
}

const why = (u) => send(u.id, u.t.why);
async function discard(u) {
  if (askedBranch(u)) {                                    // إلغاء الاستفسار لا يحذف طلباً غير مكتمل
    await db.setState(u.id, '');
    return send(u.id, u.t.cancelled, REMOVE_KEYBOARD);
  }
  await db.discardDraft(u.id);
  await send(u.id, u.t.cancelled, REMOVE_KEYBOARD);
}

// ───────────── الفروع والأسئلة الشائعة ─────────────

async function showBranches(u) {
  const all = (await db.branches()).map((b) => ({ country: countryName(b, u.lang), city: cityName(b, u.lang) }))
    .sort((a, b) => (`${a.country}|${a.city}` < `${b.country}|${b.city}` ? -1 : 1));
  if (!all.length) return send(u.id, u.t.noBranches);
  const groups = Map.groupBy(all, (b) => b.country);
  const text = [...groups].map(([country, list]) => `🌍 <b>${esc(country)}</b>: ${list.map((b) => esc(b.city)).join(u.lang === 'de' ? ', ' : '، ')}`);
  await send(u.id, `${u.t.branchesTitle}\n\n${text.join('\n')}\n\n${u.t.branchesNote}`,
    inline([btn(u.t.b.ask, 'ask')], [btn(u.t.b.new, 'new')]));
}

const faqList = (u) => inline(...u.t.faq.map(([question], i) => [btn(question, `f:${i}`)]));
const showFaq = (u) => send(u.id, u.t.faqTitle, faqList(u));
function showAnswer(u, i) {
  const item = u.t.faq[i];
  return item ? edit(u, `❓ <b>${esc(item[0])}</b>\n\n${item[1]}`, inline([btn(u.t.b.backToFaq, 'fl')])) : undefined;
}

// ───────────── استفسار عن موعد ─────────────

/** أثناء الاستفسار تكون الخطوة "ask:<رقم الفرع>". */
const askedBranch = (u) => Number(/^ask:(\d+)$/.exec(u.student.state)?.[1] ?? 0);

async function startInquiry(u, page = 0, show = send) {
  if (show === send && !await ready(u)) return;
  const byCountry = new Map((await db.branches()).map((b) => [b.country, b]));
  if (!byCountry.size) return send(u.id, u.t.noBranches);
  const items = [...byCountry.values()].map((b) => btn(countryName(b, u.lang), `q:${b.id}:0`));
  await show(show === send ? u.id : u, u.t.askCountry, pager(u, items, page, 'qp', null, 'qx'));
}

/** دولة فيها فرع واحد: ينتقل الطالب إلى التاريخ مباشرة. */
async function inquiryCity(u, branchId, page) {
  const picked = await db.getBranch(branchId);
  if (!picked) return send(u.id, u.t.expired);
  const cities = (await db.branches()).filter((b) => b.country === picked.country);
  if (cities.length === 1) return inquiryDate(u, cities[0].id);
  await edit(u, u.t.pickCity(countryName(picked, u.lang)),
    pager(u, cities.map((b) => btn(cityName(b, u.lang), `qb:${b.id}`)), page, `q:${branchId}`, 'qp:0', 'qx'));
}

async function inquiryDate(u, branchId) {
  const branch = await db.getBranch(branchId);
  if (!branch) return send(u.id, u.t.expired);
  await db.setState(u.id, `ask:${branchId}`);
  await sendDateBox(u, (box) => `${examText(branch, u.lang)}\n\n${u.t.askInquiryDate(box)}`);
}

/** كم بقي على نزول التوقعات، أو null إذا مضى الموعد السابق ولم يُغلق بعد (تنزل قريباً). */
const waitDays = (previous, lang) => (daysUntil(previous) > 0 ? countDays(daysUntil(previous), lang) : null);

async function onInquiryDate(u, branchId, input) {
  const date = await checkDate(u, input);
  if (!date) return;
  const branch = await db.getBranch(branchId);
  await db.setState(u.id, '');
  await db.addInquiry(u.id, branchId, date);
  const [exam, mine, previous] = await Promise.all([
    db.findExam(branch.country, branch.city, date),
    db.alreadyRegistered(u.id, branch.country, branch.city, date),
    db.previousDate(branchId, date),
  ]);
  await send(u.id, u.t.dateSaved(fmtLong(date, u.lang)), REMOVE_KEYBOARD);

  const title = examText({ ...branch, exam_date: date }, u.lang);
  const again = [btn(u.t.b.askAgain, 'ask')];
  if (exam?.status === 'done') return send(u.id, `${title}\n\n${u.t.inquiryDone}`, inline([link(u.t.b.channel, CHANNEL_LINK)], again));

  // لا نكشف للطالب أن غيره أكّد الموعد: نطلب منه تسجيل موعده هو. الأدمن يرى الحقيقة في /inquiries
  const known = exam?.status === 'active';
  const parts = [title];
  if (mine) parts.push(u.t.inquiryYours);
  else if (!known) parts.push(u.t.inquiryUnknown);
  else if (!exam.confirmed_at) parts.push(u.t.inquiryUnconfirmed);
  const city = cityName(branch, u.lang);
  // المدة تُحسب من اليوم حتى الموعد الذي قبله في نفس الفرع
  if (known || mine) parts.push(previous ? u.t.inquiryIn(city, waitDays(previous, u.lang)) : u.t.inquiryNext(city));
  else if (previous) parts.push(u.t.inquiryWait(city));
  if (!mine && known && exam.confirmed_at) parts.push(u.t.inquiryNotYours);
  await send(u.id, parts.join('\n\n'), inline(mine ? [] : [btn(u.t.b.register, `reg:${branchId}:${date}`, 'success')], again));
}

/** من الاستفسار إلى التسجيل: الفرع والتاريخ معروفان، ويبقى الدليل فقط. */
async function registerFromInquiry(u, branchId, date) {
  if (!await ready(u)) return;
  const branch = await db.getBranch(branchId);
  if (!branch || !/^\d{4}-\d\d-\d\d$/.test(date) || date < today()) return send(u.id, u.t.expired);
  if (await db.alreadyRegistered(u.id, branch.country, branch.city, date)) return send(u.id, u.t.duplicate);
  if (await db.pendingOf(u.id) >= MAX_PENDING) return send(u.id, u.t.tooManyPending);
  const draft = await db.createDraft(u.id, 'new');
  await db.setDraftBranch(draft.id, branch.country, branch.city);
  await db.setDraftDate(draft.id, date);
  await askProof(u, 'new');
}

// ───────────── اللغة ─────────────

const pickLanguage = (u) => send(u.id, '\u200F🌐 <b>اختر لغة البوت</b>\n\n\u200E🌐 <b>Wähle deine Sprache</b>',
  inline([btn('العربية', 'lang:ar'), btn('Deutsch', 'lang:de')]));

/** يحفظ اللغة ثم يكمل الطالب من نفس مكانه. */
async function setLanguage(u, lang) {
  if (!Object.hasOwn(LANGS, lang)) return;
  await db.setLang(u.id, lang);
  Object.assign(u, { lang, t: LANGS[lang], student: { ...u.student, lang } });
  await send(u.id, u.t.languageSet, REMOVE_KEYBOARD);
  // قائمة الأوامر (/) بلغة الطالب. قائمة الأدمن لا تتغير.
  if (!u.isAdmin) {
    await api.setMyCommands({
      commands: u.t.commands.map(([command, description]) => ({ command, description })),
      scope: { type: 'chat', chat_id: u.id },
    }).catch((e) => console.warn(`setMyCommands failed: ${e.description ?? e.message}`));
  }
  if (askedBranch(u)) return await ready(u) ? inquiryDate(u, askedBranch(u)) : undefined;
  const draft = await db.getDraft(u.id);
  if (!draft) return start(u);
  if (await ready(u)) await resume(u, draft);
}

// ───────────── التوجيه ─────────────

/** زر من قناة المناقشة (t.me/…?start=frage) يُحفظ حتى يكتمل التسجيل، ثم يفتح ما أراده الطالب مباشرة. */
const INTENTS = { frage: (u) => startInquiry(u), termin: startNew };
async function saveIntent(u, text) {
  const intent = /^\/start (\w+)$/.exec(text ?? '')?.[1];
  if (!Object.hasOwn(INTENTS, intent ?? '')) return;
  u.intent = intent;                                       // قراءة kv قد تتأخر لحظة عن الكتابة
  await kv.set(`intent:${u.id}`, intent, { ttl: 86400 });
}
async function start(u) {
  if (!await ready(u)) return;
  const intent = u.intent ?? await kv.get(`intent:${u.id}`);
  if (!intent) return menu(u);
  await kv.delete(`intent:${u.id}`);
  await INTENTS[intent](u);
}

const COMMANDS = {
  start,
  arabic: (u) => setLanguage(u, 'ar'),
  deutsch: (u) => setLanguage(u, 'de'),
  termin: startNew,
  change: startChange,
  status,
  frage: (u) => startInquiry(u),
  filialen: showBranches,
  faq: showFaq,
  warum: why,
  email: async (u) => {
    await db.setState(u.id, 'email');
    await send(u.id, u.t.askEmail);
  },
};

export async function studentMessage(u, message) {
  await saveIntent(u, message.text);
  // قبل أي شيء: اللغة. هكذا لا يصل رد بالعربية لمن لا يفهمها
  if (!u.student.lang && !/^\/(arabic|deutsch)\b/.test(message.text ?? '')) return pickLanguage(u);
  if (message.web_app_data) return onDate(u, message.web_app_data.data);
  if (message.document || message.photo) return onFile(u, message);
  const text = message.text?.trim();
  if (!text) return send(u.id, u.t.fallback);
  const command = /^\/([a-z]+)/.exec(text)?.[1];
  if (command) return (COMMANDS[command] ?? (() => send(u.id, u.t.fallback)))(u);
  if (Object.values(LANGS).some((t) => buttonLabel(t.b.cancel) === buttonLabel(text))) return discard(u);

  if (askedBranch(u)) return onDate(u, text);
  switch (u.student.state) {
    case 'email': return onEmail(u, text.toLowerCase());
    case 'branch': {
      const b = parseBranch(text);
      return b ? chooseBranch(u, ...b) : send(u.id, u.t.badBranch);
    }
    case 'date': return onDate(u, text);
    case 'proof': {
      const draft = await db.getDraft(u.id);
      return send(u.id, draft?.kind === 'new' ? u.t.needPdf : u.t.needPdfOrPhoto);
    }
    default: return send(u.id, u.t.fallback);
  }
}

async function onEmail(u, email) {
  if (!/^[a-z0-9](?:[a-z0-9.+]{0,62}[a-z0-9])?@gmail\.com$/.test(email) || email.includes('..')) {
    return send(u.id, u.t.badEmail);
  }
  const first = !u.student.email;
  await db.setEmail(u.id, email);
  u.student.email = email;
  await send(u.id, u.t.emailSaved(email));
  const draft = await db.getDraft(u.id);
  if (draft) await resume(u, draft);
  else if (first) await start(u);
}

export async function studentCallback(u, data) {
  if (!u.student.lang && !data.startsWith('lang:')) {
    await answer(u);
    return pickLanguage(u);
  }
  // هذان الزران قد يجيبان بنافذة منبثقة، لذلك يردان بنفسيهما
  if (data === 'sub') {
    const missing = await missingChannels(u.id).catch(() => []);
    if (missing.length) return answer(u, u.t.notSubscribed);
    await answer(u);
    return start(u);
  }
  if (data === 'ucheck') {
    if (!u.student.username) return answer(u, u.t.usernameStillMissing);
    await answer(u);
    await send(u.id, u.t.usernameSaved(u.student.username));
    const draft = await db.getDraft(u.id);
    if (!draft) return start(u);
    return await ready(u) ? resume(u, draft) : undefined;
  }

  await answer(u);
  const [action, a, b] = data.split(':');
  const id = Number(a);
  switch (action) {
    case 'lang': return setLanguage(u, a);
    case 'uguide': return send(u.id, u.t.usernameGuide, inline([btn(u.t.b.usernameDone, 'ucheck')]));
    case 'new': return startNew(u);
    case 'change': return startChange(u);
    case 'status': return status(u);
    case 'why': return why(u);
    case 'branches': return showBranches(u);
    case 'faq': return showFaq(u);
    case 'fl': return edit(u, u.t.faqTitle, faqList(u));
    case 'f': return showAnswer(u, id);
    case 'ask': return startInquiry(u);
    case 'qp': return startInquiry(u, id, edit);
    case 'q': return inquiryCity(u, id, Number(b));
    case 'qb': return inquiryDate(u, id);
    case 'qx': return send(u.id, u.t.askBranchMissing, inline([btn(u.t.b.new, 'new')], [btn(u.t.b.branches, 'branches')]));
    case 'reg': return registerFromInquiry(u, id, b);
    case 'submit': return submit(u);
    case 'resume': return resume(u, await db.getDraft(u.id));
    case 'discard': return discard(u);
    case 'cp': return askCountry(u, id, edit);
    case 'c': return askCity(u, id, Number(b));
    case 'bx': return (await db.getDraft(u.id))?.kind === 'new' ? askBranchText(u) : send(u.id, u.t.expired);
    case 'b': {
      const branch = await db.getBranch(id);
      return branch ? chooseBranch(u, branch.country, branch.city) : send(u.id, u.t.expired);
    }
    case 'ch': return pickChange(u, id);
    case 'chp': return beginChange(u, 'postpone', id);
    case 'chc': return beginChange(u, 'cancel', id);
  }
}
