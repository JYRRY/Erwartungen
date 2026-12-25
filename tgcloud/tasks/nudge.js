// في اليوم التالي للاستفسار، لمن لم يسجل أي موعد بعد: هل تريد تسجيل موعدك؟ (مرة واحدة فقط لكل طالب)
import { tasks } from 'sdk';
import { BATCH } from '../lib/config.js';
import { startOfToday, today } from '../lib/dates.js';
import { claimInquiryReminder, releaseInquiryReminder, unregisteredInquiries } from '../lib/store.js';
import { btn, examText, inline, sendBatch } from '../lib/tg.js';
import { langOf, textsFor } from '../lib/i18n.js';

export default async function () {
  const due = await unregisteredInquiries(today(), startOfToday(), BATCH);
  const claimed = await Promise.all(due.map((i) => claimInquiryReminder(i.id)));
  const { retry, wait } = await sendBatch(due.filter((_, n) => claimed[n]), async (i) => {
    const t = textsFor(i);
    return [i.student_id, t.inquiryReminder(examText(i, langOf(i)), !!i.has_draft),
      inline([i.has_draft ? btn(t.b.resume, 'resume', 'success') : btn(t.b.register, `reg:${i.branch_id}:${i.exam_date}`, 'success')])];
  });
  await Promise.all(retry.map((i) => releaseInquiryReminder(i.id)));
  if (retry.length || due.length === BATCH) await tasks.enqueue('nudge', {}, { delay: Math.max(1, wait) });
}
