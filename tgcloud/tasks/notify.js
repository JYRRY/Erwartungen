// إشعار بقية طلاب الموعد بالتأجيل أو الإلغاء، على دفعات
import { tasks } from 'sdk';
import { BATCH } from '../lib/config.js';
import { affectedStudents, getExam } from '../lib/store.js';
import { contactAdmin, examText, send } from '../lib/tg.js';
import { langOf, textsFor } from '../lib/i18n.js';

export default async function (input) {
  const students = await affectedStudents({ ...input, limit: BATCH });
  if (!students.length) return;
  const exam = await getExam(input.examId);
  const key = input.kind === 'postpone' ? 'othersPostponed' : 'othersCancelled';
  let cursor = input.cursor ?? 0;
  for (const s of students) {
    try {
      await send(s.tg_id, textsFor(s)[key](examText(exam, langOf(s))), await contactAdmin(s));
    } catch (e) {
      const wait = e.parameters?.retry_after;                  // تيليجرام طلب التمهل: نكمل من نفس الطالب
      if (wait) return tasks.enqueue('notify', { ...input, cursor }, { delay: wait });
      console.warn(`notify ${s.tg_id} failed: ${e.description ?? e.message}`);
    }
    cursor = s.tg_id;
  }
  if (students.length === BATCH) await tasks.enqueue('notify', { ...input, cursor });
}
