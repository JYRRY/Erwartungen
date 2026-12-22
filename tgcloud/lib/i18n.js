// اختيار اللغة: العربية هي الافتراضية
import { ar } from './texts.js';
import { de } from './texts.de.js';

export const LANGS = { ar, de };
export const langOf = (person) => (person?.lang === 'de' ? 'de' : 'ar');
export const textsFor = (person) => LANGS[langOf(person)];
/** سبب الرفض محفوظ بالعربية؛ يعاد هنا بلغة الطالب. */
export const reasonFor = (person, reason) =>
  textsFor(person).rejectReasons[ar.rejectReasons.indexOf(reason)] ?? reason;
