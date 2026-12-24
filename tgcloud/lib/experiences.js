// دفتر تجارب الطلاب: الأدمن يكتب التجربة بنفسه ويحفظها بجانب الموعد، ثم يستعرضها متى أراد.
// البوت لا يستلم التجارب من الطلاب؛ هم يرسلونها للأدمن في الخاص.
import * as db from './store.js';
import { MAX_DAYS_AHEAD } from './config.js';
import { addDays, fmt, fmtLong, fmtTime, parseDate, today } from './dates.js';
import { esc } from './texts.js';
import { btn, inline, removeButtons, send, sendLong } from './tg.js';

const LINE = '━━━━━━━━━━━━━━';
const pairs = (buttons) => Array.from({ length: Math.ceil(buttons.length / 2) }, (_, i) => buttons.slice(i * 2, i * 2 + 2));
const isDate = (s) => /^\d{4}-\d\d-\d\d$/.test(s ?? '');
const title = (b, date) => `🏛 ${esc(b.country)} – ${esc(b.city)}\n📅 <b>${fmtLong(date)}</b>`;
const CANCEL = btn('↩️ تراجع', 'ec');

/** سطر في تفاصيل الموعد */
export async function savedNote(e) {
  const n = (await db.experiencesOf(e.branch_id, e.exam_date)).length;
  return n ? `\n📖 التجارب المحفوظة: ${n}` : '';
}

// ───────────── تسجيل ─────────────

export async function startWriting(u) {
  const all = await db.branches();
  if (!all.length) return send(u.id, 'لا توجد فروع بعد. أضفها عبر /addbranch');
  await send(u.id, '📝 <b>تسجيل تجربة طالب</b>\n\nاختر الفرع:', inline(...pairs(all.map((b) => btn(b.city, `ew:${b.id}`))), [CANCEL]));
}

/** آخر المواعيد التي انتهت أولاً، ثم القادمة. */
async function pickDate(u, branchId) {
  const b = await db.getBranch(branchId);
  if (!b) return send(u.id, 'هذا الفرع غير موجود.');
  const dates = (await db.branchDates(branchId)).map((e) => e.exam_date);
  const past = dates.filter((d) => d <= today()).reverse().slice(0, 10);
  const coming = dates.filter((d) => d > today()).slice(0, 10);
  const button = (d) => btn(`${d <= today() ? '🏁' : '📅'} ${fmt(d)}`, `ed:${branchId}:${d}`);
  await send(u.id, `📝 <b>${esc(b.city)}</b>: اختر تاريخ الامتحان`,
    inline(...pairs([...past, ...coming].map(button)), [btn('✍️ تاريخ آخر', `et:${branchId}`)], [btn('↩️ كل الفروع', 'a:write'), CANCEL]));
}

async function typeDate(u, branchId) {
  await db.setState(u.id, `expd:${branchId}`);
  await send(u.id, '✍️ اكتب تاريخ الامتحان هكذا: <code>14.12.2026</code>', inline([CANCEL]));
}

async function askText(u, branchId, date) {
  const b = await db.getBranch(branchId);
  if (!b || !isDate(date)) return send(u.id, 'هذا الموعد غير موجود.');
  await db.clearExperienceDrafts();
  await db.setState(u.id, `exp:${branchId}:${date}`);
  await send(u.id, `📝 <b>اكتب تجربة الطالب أو الصقها هنا</b>\n${LINE}\n${title(b, date)}\n\n` +
    'مثلاً: موضوع Teil 1، وموضوع Teil 2، ونسخة النقاط.\nيمكنك إرسالها في أكثر من رسالة. لا تُحفظ إلا بعد الضغط على 💾 حفظ.', inline([CANCEL]));
}

/** نص يكتبه الأدمن أثناء التسجيل. يعيد false إذا لم يكن يسجل تجربة الآن. */
export async function experienceMessage(u, message) {
  const [step, branchId, date] = (u.student.state ?? '').split(':');
  if (step !== 'exp' && step !== 'expd') return false;
  const text = message.text?.trim();
  if (!text) {
    await send(u.id, '✍️ أحفظ النص فقط. اكتب التجربة كنص من فضلك.', inline([CANCEL]));
    return true;
  }
  if (step === 'expd') {
    const typed = parseDate(text);
    if (!typed || typed > addDays(today(), MAX_DAYS_AHEAD)) await send(u.id, '❌ اكتب التاريخ هكذا: <code>14.12.2026</code>', inline([CANCEL]));
    else await askText(u, Number(branchId), typed);
    return true;
  }
  await db.addExperienceDraft(Number(branchId), date, text);
  const parts = await db.experienceDraft(Number(branchId), date);
  const b = await db.getBranch(Number(branchId));
  await sendLong(u.id, [
    `👀 <b>راجع قبل الحفظ</b>${parts.length > 1 ? ` (${parts.length} رسائل)` : ''}\n${LINE}\n${title(b, date)}\n${LINE}`,
    ...lines(parts.map((p) => p.text).join('\n')),
    `${LINE}\nلإضافة المزيد أرسل رسالة أخرى.`,
  ], inline([btn('💾 حفظ', `es:${branchId}:${date}`, 'success'), CANCEL]));
  return true;
}
/** نص طويل كأسطر قصيرة، لأن حد رسالة تيليجرام 4096 حرفاً. */
const lines = (text) => text.split('\n').flatMap((l) => (l.match(/.{1,1000}/gsu) ?? [''])).map(esc);

async function save(u, branchId, date) {
  await removeButtons(u);
  await db.setState(u.id, '');
  if (!await db.saveExperience(branchId, date)) return send(u.id, 'لا توجد تجربة لحفظها. ابدأ من /erfahrung');
  const b = await db.getBranch(branchId);
  const exam = await db.findExam(b.country, b.city, date);
  await send(u.id, `💾 <b>حُفظت التجربة</b>\n${title(b, date)}`, inline(
    exam?.awaiting_at ? [btn('✅ إنهاء هذا الموعد', `q2y:${exam.id}`, 'success')] : [],
    [btn('📝 تجربة أخرى لنفس الموعد', `ed:${branchId}:${date}`)],
    [btn('📖 عرض تجارب هذا الموعد', `ev:${branchId}:${date}`)],
  ));
}

async function cancel(u) {
  await removeButtons(u);
  await db.clearExperienceDrafts();
  await db.setState(u.id, '');
  await send(u.id, '↩️ <b>تم التراجع.</b> لم يُحفظ شيء.');
}

// ───────────── عرض ─────────────

export async function startReading(u) {
  const all = await db.experienceIndex();
  if (!all.length) return send(u.id, '📖 لا توجد تجارب محفوظة بعد.', inline([btn('📝 تسجيل تجربة', 'a:write', 'primary')]));
  const branches = new Map();
  for (const x of all) branches.set(x.branch_id, { ...x, n: (branches.get(x.branch_id)?.n ?? 0) + x.n });
  await send(u.id, '📖 <b>التجارب المحفوظة</b>\n\nاختر الفرع (بين قوسين عدد التجارب):',
    inline(...pairs([...branches.values()].map((x) => btn(`${x.city} (${x.n})`, `er:${x.branch_id}`)))));
}

async function readDates(u, branchId) {
  const dates = (await db.experienceIndex()).filter((x) => x.branch_id === branchId);
  if (!dates.length) return startReading(u);
  await send(u.id, `📖 <b>${esc(dates[0].city)}</b>: اختر تاريخ الامتحان`,
    inline(...pairs(dates.slice(0, 60).map((x) => btn(`${fmt(x.exam_date)} (${x.n})`, `ev:${branchId}:${x.exam_date}`))), [btn('↩️ كل الفروع', 'a:read')]));
}

async function view(u, branchId, date) {
  const b = await db.getBranch(branchId);
  if (!b || !isDate(date)) return send(u.id, 'هذا الموعد غير موجود.');
  const list = await db.experiencesOf(branchId, date);
  const add = [btn('📝 تسجيل تجربة لهذا الموعد', `ed:${branchId}:${date}`)];
  if (!list.length) return send(u.id, `📖 لا توجد تجارب محفوظة لهذا الموعد:\n${title(b, date)}`, inline(add));
  await sendLong(u.id, [
    `📖 <b>تجارب الطلاب (${list.length})</b>\n${title(b, date)}`,
    ...list.flatMap((x, i) => [`${LINE}\n📝 <b>تجربة ${i + 1}</b> · ${fmtTime(x.saved_at)}`, ...lines(x.text)]),
  ], inline(...pairs(list.slice(0, 20).map((x, i) => btn(`🗑 حذف تجربة ${i + 1}`, `ex:${x.id}`))), add, [btn('↩️ تواريخ هذا الفرع', `er:${branchId}`)]));
}

async function askDelete(u, id) {
  const x = await db.getExperience(id);
  if (!x) return send(u.id, '🗑 هذه التجربة محذوفة من قبل.');
  await sendLong(u.id, ['🗑 <b>حذف هذه التجربة نهائياً؟</b>\n', ...lines(x.text.length > 500 ? `${[...x.text].slice(0, 500).join('')}…` : x.text)],
    inline([btn('🗑 نعم، احذف', `exy:${id}`, 'danger'), btn('↩️ لا', 'xn')]));
}
async function remove(u, id) {
  await removeButtons(u);
  await send(u.id, await db.deleteExperience(id) ? '🗑 حُذفت التجربة.' : '🗑 هذه التجربة محذوفة من قبل.');
}

/** أزرار هذا الملف، تُدمج مع أزرار الأدمن. */
export const experienceActions = (u, [a, date]) => {
  const id = Number(a);
  return {
    ew: () => pickDate(u, id),
    et: () => typeDate(u, id),
    ed: () => askText(u, id, date),
    es: () => save(u, id, date),
    ec: () => cancel(u),
    er: () => readDates(u, id),
    ev: () => view(u, id, date),
    ex: () => askDelete(u, id),
    exy: () => remove(u, id),
  };
};
