// ألوان التأكيد في شاشات الأدمن. ترتيب اللونين ثابت دائماً ولا يعني شيئاً: من أكد أولاً مكتوب بالكلمات،
// لأن ترتيب الإيموجي قد ينعكس إذا تغير اتجاه السطر بين العربية والألمانية.
import { fmtTime } from './dates.js';

/** من أكد الموعد، مرتبين: الأول هو من أكد أولاً. */
export const confirmers = (e) => [
  e.student_confirmed_at && { icon: '🟢', at: e.student_confirmed_at, name: 'الطالب', who: 'أكده طالب بدليل' },
  e.admin_confirmed && { icon: '🔵', at: e.admin_confirmed, name: 'أنت', who: 'أكدته أنت' },
].filter(Boolean).sort((a, b) => a.at - b.at);

/** 🟢 طالب، 🔵 الأدمن، ⚪ غير مؤكد، 🔵🟢 (أنت أولاً) أو 🔵🟢 (الطالب أولاً) */
export function mark(e) {
  if (!e.confirmed_at) return '⚪';
  const [one, two] = confirmers(e);
  return two ? `🔵🟢 (${one.name} أولاً)` : one?.icon ?? '🟢';
}
export const LEGEND = '🟢 أكده طالب  🔵 أكدته أنت  ⚪ غير مؤكد\n🔵🟢 أكده الاثنان، ومكتوب بجانبهما من أكد أولاً';

export function confirmText(e) {
  if (!e.confirmed_at) return '⚪ غير مؤكد: لم يرسل أي طالب دليلاً بعد';
  const [one, two] = confirmers(e);
  if (!one) return '🟢 مؤكد';
  return two
    ? `${one.icon} <b>أولاً:</b> ${one.who} (${fmtTime(one.at)})\n${two.icon} <b>ثم:</b> ${two.who} (${fmtTime(two.at)})`
    : `${one.icon} ${one.who} (${fmtTime(one.at)})`;
}

/** مواعيد قادمة غير مؤكدة، وبعدها في نفس الفرع موعد مؤكد. exams: ناتج queue() */
export const unconfirmedBeforeConfirmed = (exams, from) => exams.filter((e) => !e.confirmed_at && e.exam_date >= from &&
  exams.some((x) => x.branch_id === e.branch_id && x.confirmed_at && x.exam_date > e.exam_date));
