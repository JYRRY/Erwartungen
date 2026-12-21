// بعد الامتحان: نطلب من الطالب تجربته (مرة واحدة فقط لكل موعد)
import { tasks } from 'sdk';
import { BATCH } from '../lib/config.js';
import { addDays, today } from '../lib/dates.js';
import { claimFollowup, dueFollowups, releaseFollowup } from '../lib/store.js';
import { contactAdmin, examText, send } from '../lib/tg.js';
import { T } from '../lib/texts.js';

export default async function () {
  const due = await dueFollowups(today(), addDays(today(), -14), BATCH);
  const markup = await contactAdmin();
  for (const r of due) {
    if (!await claimFollowup(r.id)) continue;
    try {
      await send(r.student_id, T.followup(examText(r)), markup);
    } catch (e) {
      const wait = e.parameters?.retry_after;
      if (wait) {
        await releaseFollowup(r.id);
        return tasks.enqueue('followup', {}, { delay: wait });
      }
      console.warn(`followup ${r.student_id} failed: ${e.description ?? e.message}`);
    }
  }
  if (due.length === BATCH) await tasks.enqueue('followup');
}
