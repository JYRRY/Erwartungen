// إشعار بقية طلاب الموعد بالتأجيل أو الإلغاء، على دفعات متوازية
import { tasks } from 'sdk';
import { BATCH } from '../lib/config.js';
import { affectedStudents, getExam, getStudent } from '../lib/store.js';
import { contactAdmin, examText, sendBatch } from '../lib/tg.js';
import { langOf, textsFor } from '../lib/i18n.js';

export default async function ({ only, ...input }) {
  // only: طلاب طلب تيليجرام التمهل معهم في دفعة سابقة
  const students = only ? await Promise.all(only.map(getStudent)) : await affectedStudents({ ...input, limit: BATCH });
  if (!students.length) return;
  const exam = await getExam(input.examId);
  const key = input.kind === 'postpone' ? 'othersPostponed' : 'othersCancelled';
  const { retry, wait } = await sendBatch(students, async (s) =>
    [s.tg_id, textsFor(s)[key](examText(exam, langOf(s))), await contactAdmin(s)]);
  if (retry.length) await tasks.enqueue('notify', { ...input, only: retry.map((s) => s.tg_id) }, { delay: wait });
  if (!only && students.length === BATCH) {
    await tasks.enqueue('notify', { ...input, cursor: students.at(-1).tg_id }, { delay: Math.max(1, wait) });
  }
}
