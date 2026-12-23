// الساعة 2 ظهراً بتوقيت ألمانيا: امتحانات اليوم انتهت على الأرجح، ومواعيد سابقة ما زالت تنتظر تجربة (الجدولة في tgcloud.jsonc)
import { kv, tasks } from 'sdk';
import { EXAM_OVER_HOUR } from '../lib/config.js';
import { hourNow, today } from '../lib/dates.js';
import { examsToAsk } from '../lib/store.js';
import { sendExamOver } from '../lib/admin.js';

export default async function ({ ids }) {
  if (!ids) {
    if (hourNow() < EXAM_OVER_HOUR) return;
    if (!await kv.add(`examday:${today()}`, 1, { ttl: 172800 })) return;   // أُرسل اليوم
    await tasks.enqueue('followup');                                       // رسالة الطلاب
    ids = (await examsToAsk(today())).map((e) => e.id);
  }
  const [id, ...rest] = ids;
  if (!id) return;
  try {
    await sendExamOver(id);
  } catch (e) {
    console.error(`exam-over alert ${id} failed:`, e);
  }
  if (rest.length) await tasks.enqueue('examday', { ids: rest });
}
