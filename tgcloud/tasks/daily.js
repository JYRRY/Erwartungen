// التذكير اليومي للأدمن الساعة 9 صباحاً بتوقيت ألمانيا (الجدولة في tgcloud.jsonc)
import { kv, tasks } from 'sdk';
import { REMIND_DAYS, REMIND_HOUR, URGENT_DAYS } from '../lib/config.js';
import { addDays, hourNow, today } from '../lib/dates.js';
import { newInquiries } from '../lib/admin.js';
import { mark, unconfirmedBeforeConfirmed } from '../lib/marks.js';
import { pendingCount, pendingProposals, queue } from '../lib/store.js';
import { examText, notifyAdmin } from '../lib/tg.js';

const MAX = 12;
const list = (items) =>
  items.slice(0, MAX).map((e) => `${examText(e)} ${mark(e)}` + (e.students ? ` · 👥${e.students}` : '')).join('\n\n') +
  (items.length > MAX ? `\n\n… و${items.length - MAX} أخرى في /queue` : '');

export default async function () {
  const t = today();
  if (hourNow() < REMIND_HOUR) return;
  if (!await kv.add(`daily:${t}`, 1, { ttl: 172800 })) return;   // أُرسل اليوم
  await tasks.enqueue('nudge');

  const exams = await queue();
  const pending = await pendingCount(false);
  const changes = await pendingCount(true);
  const asked = await newInquiries();
  // غير مؤكد وقريب، لكن بعده في نفس الفرع موعد مؤكد
  const gaps = unconfirmedBeforeConfirmed(exams, t).filter((e) => e.exam_date <= addDays(t, REMIND_DAYS));
  const proposed = (await pendingProposals(t))[0]?.total ?? 0;
  const past = exams.filter((e) => e.exam_date < t);
  // آخر فرصة لتنزيل التوقعات قبل الامتحان
  const urgent = exams.filter((e) => e.exam_date >= t && e.exam_date <= addDays(t, URGENT_DAYS));
  const soon = exams.filter((e) => e.exam_date > addDays(t, URGENT_DAYS) && e.exam_date <= addDays(t, REMIND_DAYS));
  const parts = [
    urgent.length && `🚨 <b>عاجل! امتحانات اليوم أو خلال يومين. هل نزلت توقعاتها؟</b>\n\n${list(urgent)}`,
    pending && `📥 <b>طلبات تسجيل بانتظارك: ${pending}</b> – /pending`,
    changes && `🔄 <b>طلبات تأجيل أو إلغاء بانتظارك: ${changes}</b> – /changes`,
    proposed && `🖼 <b>مواعيد من الصور بانتظار موافقتك: ${proposed}</b> – /proposals`,
    asked && `🔎 <b>استفسارات جديدة: ${asked}</b> – /inquiries`,
    soon.length && `🔥 <b>توقعات مستحقة خلال ${REMIND_DAYS} أيام:</b>\n\n${list(soon)}`,
    gaps.length && `⚠️ <b>غير مؤكدة، لكن بعدها موعد مؤكد في نفس الفرع:</b>\n\n${list(gaps)}\n\nكل هذه المواعيد مع أزرار التأكيد: /gaps`,
    past.length && `📝 <b>انتهى امتحانها. خذ التجارب ثم أغلقها عبر /done:</b>\n\n${list(past)}`,
  ].filter(Boolean);
  if (parts.length) await notifyAdmin(`☀️ <b>تذكيرك اليومي</b>\n\n${parts.join('\n\n━━━━━━━━━━━━━━\n\n')}`);
}
