// إشعار بقية طلاب الموعد بالتأجيل أو الإلغاء، على دفعات
import { tasks } from 'sdk';
import { BATCH } from '../lib/config.js';
import { affectedStudents, getExam } from '../lib/store.js';
import { contactAdmin, examText, send } from '../lib/tg.js';
import { T } from '../lib/texts.js';

export default async function (input) {
  const ids = await affectedStudents({ ...input, limit: BATCH });
  if (!ids.length) return;
  const exam = examText(await getExam(input.examId));
  const text = input.kind === 'postpone' ? T.othersPostponed(exam) : T.othersCancelled(exam);
  const markup = await contactAdmin();
  let cursor = input.cursor ?? 0;
  for (const id of ids) {
    try {
      await send(id, text, markup);
    } catch (e) {
      const wait = e.parameters?.retry_after;                  // تيليجرام طلب التمهل: نكمل من نفس الطالب
      if (wait) return tasks.enqueue('notify', { ...input, cursor }, { delay: wait });
      console.warn(`notify ${id} failed: ${e.description ?? e.message}`);
    }
    cursor = id;
  }
  if (ids.length === BATCH) await tasks.enqueue('notify', { ...input, cursor });
}
