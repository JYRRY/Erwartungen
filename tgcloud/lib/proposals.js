// مواعيد مقترحة من صور مواقع Goethe: الأدمن يوافق على كل موعد لوحده، ولا يُضاف شيء قبل موافقته.
import * as db from './store.js';
import { fmt, today } from './dates.js';
import { mark } from './marks.js';
import { esc } from './texts.js';
import { btn, edit, examText, getAdmin, inline, send, sendLong } from './tg.js';

const LINE = '━━━━━━━━━━━━━━';

/**
 * list: [[YYYY-MM-DD، الدولة، المدينة]]. المسجل عندنا بأي حالة لا يُقترح، وما رفضه الأدمن لا يُسأل عنه مرة ثانية.
 * أي تاريخ أو فرع غير صحيح يوقف العملية كلها قبل حفظ أي شيء.
 */
export async function propose(list) {
  const admin = await getAdmin();
  if (!admin) throw new Error('no admin yet');
  const unique = [...new Map(list.map((x) => [x.join('|'), x])).values()];
  const items = await Promise.all(unique.map(async ([date, country, city]) => {
    const valid = /^\d{4}-\d{2}-\d{2}$/.test(date) && new Date(`${date}T00:00:00Z`).toJSON()?.startsWith(date);
    if (!valid || date < today()) throw new Error(`bad or past date: ${date} ${city}`);
    const branch = await db.findBranch(country, city);
    if (!branch?.active) throw new Error(`unknown branch: ${country} – ${city}`);
    const [exam, before] = await Promise.all([db.findExam(country, city, date), db.findProposal(branch.id, date)]);
    return { date, branch, exam, before };
  }));
  const known = items.filter((i) => i.exam);
  const declined = items.filter((i) => !i.exam && i.before && i.before.status !== 'pending');
  const fresh = items.filter((i) => !i.exam && (!i.before || i.before.status === 'pending'));
  await db.addProposals(fresh.map((i) => ({ branchId: i.branch.id, date: i.date })));

  const lines = (title, all, icon) => (all.length ? [`\n${title} (${all.length}):`,
    ...all.map((i) => `${icon(i)} ${esc(i.branch.city)} ${fmt(i.date)}`)] : []);
  await sendLong(admin.id, [
    '🖼 <b>مواعيد من صور مواقع Goethe</b>', LINE,
    fresh.length ? `وجدت <b>${fresh.length}</b> غير مسجلة عندنا. سأسألك عن كل موعد لوحده، ولن يُضاف شيء قبل موافقتك.`
      : '✅ لا يوجد موعد جديد. كل ما في الصور معروف عندنا، ولم أضف شيئاً.',
    ...lines('📌 مسجلة من قبل، ولن تتكرر', known, (i) => mark(i.exam)),
    ...lines('🚫 قررت بشأنها من قبل، فلن أسألك عنها', declined, () => '•'),
  ]);
  if (fresh.length) await nextProposal(admin.id);
  const names = (all) => all.map((i) => `${i.branch.city} ${i.date}`);
  return { asked: names(fresh), known: names(known), declined: names(declined) };
}

/** بطاقة الموعد التالي. يعيد false إذا لم يبقَ شيء. */
async function nextProposal(chatId) {
  const [p] = await db.pendingProposals(today());
  if (!p) return false;
  await send(chatId, `❓ <b>موعد جديد من الصور</b> (المتبقي: ${p.total})\n${LINE}\n${examText(p)}\n\n` +
    'هل توافق على إضافته إلى كل المواعيد؟ سيُسجل ⚪ غير مؤكد.',
  inline([btn('✅ نعم، أضفه', `py:${p.id}`, 'success'), btn('❌ لا', `pn:${p.id}`, 'danger')]));
  return true;
}
export async function showProposals(u) {
  if (!await nextProposal(u.id)) await send(u.id, '✅ لا توجد مواعيد من الصور بانتظار موافقتك.');
}

async function decide(u, id, yes) {
  const p = await db.getProposal(id);
  if (!p) return edit(u, '🗑 هذا الاقتراح غير موجود.');
  const exam = await db.findExam(p.country, p.city, p.exam_date);
  if (exam) {                                                  // سجله طالب أو الأدمن في هذه الأثناء
    await edit(u, `${mark(exam)} <b>هذا الموعد مسجل عندنا، ولم أكرره:</b>\n${examText(p)}`, inline([btn('🗂 التفاصيل', `xi:${exam.id}`)]));
    await db.decideProposal(id, 'added');
  } else if (p.status === 'added') {
    return edit(u, `🗑 أضفت هذا الموعد من قبل ثم حُذف:\n${examText(p)}\n\nلإضافته من جديد استخدم /add`);
  } else if (yes && p.exam_date < today()) {
    await edit(u, `⏳ <b>مضى تاريخ هذا الموعد، فلم أضفه:</b>\n${examText(p)}`);
    await db.decideProposal(id, 'declined');
  } else if (yes) {
    await db.addExams([[p.exam_date, p.country, p.city]]);
    await db.decideProposal(id, 'added');
    const added = await db.findExam(p.country, p.city, p.exam_date);
    await edit(u, `✅ <b>أُضيف إلى كل المواعيد</b> ⚪ غير مؤكد:\n${examText(p)}`, inline([btn('🗂 التفاصيل', `xi:${added.id}`)]));
  } else {
    await db.decideProposal(id, 'declined');
    await edit(u, `❌ <b>لم يُضف:</b>\n${examText(p)}`, inline([btn('➕ غيّرت رأيي، أضفه', `py:${id}`)]));
  }
  // الضغط على بطاقة قديمة لا يعيد إرسال البطاقة التالية
  if (p.status === 'pending' && !await nextProposal(u.id)) await send(u.id, '🏁 انتهت المواعيد المقترحة من الصور. كل المواعيد: /queue');
}
export const proposalActions = (u, id) => ({ py: () => decide(u, id, true), pn: () => decide(u, id, false) });
