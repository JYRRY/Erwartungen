// في اليوم التالي للاستفسار، لمن لم يسجل أي موعد بعد: هل تريد تسجيل موعدك؟ (مرة واحدة فقط لكل طالب)
import { tasks } from 'sdk';
import { BATCH } from '../lib/config.js';
import { startOfToday, today } from '../lib/dates.js';
import { claimInquiryReminder, releaseInquiryReminder, unregisteredInquiries } from '../lib/store.js';
import { esc } from '../lib/texts.js';
import { btn, examText, inline, notifyAdmin, sendBatch } from '../lib/tg.js';
import { langOf, textsFor } from '../lib/i18n.js';

export default async function () {
  const due = await unregisteredInquiries(today(), startOfToday(), BATCH);
  const claimed = await Promise.all(due.map((i) => claimInquiryReminder(i.id)));
  const { sent, failed, retry, wait } = await sendBatch(due.filter((_, n) => claimed[n]), async (i) => {
    const t = textsFor(i);
    return [i.student_id, t.inquiryReminder(examText(i, langOf(i)), !!i.has_draft),
      inline([i.has_draft ? btn(t.b.resume, 'resume', 'success') : btn(t.b.register, `reg:${i.branch_id}:${i.exam_date}`, 'success')])];
  });
  // نخبر الأدمن بمن وصله التذكير فعلاً
  const names = (list) => list.map((i) => `👤 ${i.username ? `@${esc(i.username)}` : esc(i.first_name)}\n${examText(i)}`).join('\n\n');
  const report = [
    sent.length && `📨 <b>أرسلت تذكير التسجيل إلى ${sent.length} من الطلاب المستفسرين:</b>\n\n${names(sent)}`,
    failed.length && `⚠️ <b>لم يصل التذكير (ربما حظروا البوت):</b>\n\n${names(failed)}`,
  ].filter(Boolean);
  if (report.length) await notifyAdmin(report.join('\n\n'));
  await Promise.all(retry.map((i) => releaseInquiryReminder(i.id)));
  if (retry.length || due.length === BATCH) await tasks.enqueue('nudge', {}, { delay: Math.max(1, wait) });
}
