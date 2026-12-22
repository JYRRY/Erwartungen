// بعد الامتحان: نطلب من الطالب تجربته (مرة واحدة فقط لكل موعد)
import { tasks } from 'sdk';
import { BATCH } from '../lib/config.js';
import { addDays, today } from '../lib/dates.js';
import { claimFollowup, dueFollowups, releaseFollowup } from '../lib/store.js';
import { contactAdmin, examText, sendBatch } from '../lib/tg.js';
import { langOf, textsFor } from '../lib/i18n.js';

export default async function () {
  const due = await dueFollowups(today(), addDays(today(), -14), BATCH);
  const claimed = await Promise.all(due.map((r) => claimFollowup(r.id)));
  const { retry, wait } = await sendBatch(due.filter((_, i) => claimed[i]), async (r) =>
    [r.student_id, textsFor(r).followup(examText(r, langOf(r))), await contactAdmin(r)]);
  await Promise.all(retry.map((r) => releaseFollowup(r.id)));
  if (retry.length || due.length === BATCH) await tasks.enqueue('followup', {}, { delay: Math.max(1, wait) });
}
