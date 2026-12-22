// تنسيق كل رسالة قبل إرسالها: اتجاه الأسطر، ثم إيموجي تيليجرام.
import { EMOJI } from './emoji.js';

const RLM = '\u200F';
const LRM = '\u200E';
const LETTER = /[\u0600-\u06FF]|\p{Script=Latin}/u;
const isArabic = (c) => /[\u0600-\u06FF]/.test(c);
const noTags = (s) => s.replace(/<[^>]+>/g, '');

/** العلامات المخفية تأتي مع النسخ واللصق وتفسد قراءة الأوامر والتواريخ. */
export const clean = (s) => s.replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, '');

/** لغة الرسالة حسب كلماتها، دون الأكواد والأوامر واليوزرات والبريد. */
function arabicMessage(text) {
  const words = noTags(text.replace(/<code>[\s\S]*?<\/code>/g, ' ')).replace(/\S*[/@#]\S+/g, ' ');
  let arabic = 0;
  let latin = 0;
  for (const c of words) if (LETTER.test(c)) isArabic(c) ? arabic++ : latin++;
  return arabic >= latin;
}

/**
 * تيليجرام يحدد اتجاه كل سطر من أول حرف فيه، فينقلب السطر العربي الذي يبدأ بكلمة ألمانية أو رقم.
 * هنا يأخذ كل سطر اتجاه لغة الرسالة. سطر يبدأ بعلامة اتجاه يبقى كما هو (لجملة من اللغة الأخرى).
 */
export function direct(text) {
  const rtl = arabicMessage(text);
  return text.split('\n').map((line) => {
    if (!line.trim() || /^[\u200E\u200F]/.test(line)) return line;
    if (rtl) {
      // الشرطة و @ و # تلتصق بالكلمة اللاتينية بعدها: /start وليس start/
      line = line.replace(/(^|[\s(«،])(<code>)?([/@#])(?=[A-Za-z0-9])/g, `$1${LRM}$2$3`)
        .replace(/(^|[\s(«،])<code>(?=[A-Za-z0-9])/g, `$1${LRM}<code>`);           // 0-9 وليس 9-0
      return RLM + line;
    }
    const first = LETTER.exec(noTags(line))?.[0];
    return first && isArabic(first) ? LRM + line : line;
  }).join('\n');
}

const KEYS = Object.keys(EMOJI).sort((a, b) => b.length - a.length).join('|');
const ANY = new RegExp(`(${KEYS})\\uFE0F?`, 'gu');
const KEYCAP = /([0-9])\uFE0F?\u20E3/g;
const LEADING = new RegExp(`^(${KEYS})\\uFE0F?\\s*`, 'u');
const tag = (id, emoji) => `<tg-emoji emoji-id="${id}">${emoji}</tg-emoji>`;

/** يستبدل الإيموجي في النص، ما عدا داخل الأكواد والروابط. */
const animate = (html) => html.split(/(<code>[\s\S]*?<\/code>|<a [\s\S]*?<\/a>|<[^>]+>)/).map((part, i) => (i % 2 ? part
  : part.replace(KEYCAP, (m, d) => (EMOJI[`${d}\u20E3`] ? tag(EMOJI[`${d}\u20E3`], m) : m)).replace(ANY, (m, e) =>
    (e.endsWith('\u20E3') ? m : tag(EMOJI[e], m))))).join('');

/** الإيموجي في أول الزر يصبح أيقونة الزر. */
function animateButtons(markup) {
  const key = markup?.inline_keyboard ? 'inline_keyboard' : markup?.keyboard ? 'keyboard' : null;
  if (!key) return markup;
  return { ...markup, [key]: markup[key].map((row) => row.map((b) => {
    const m = LEADING.exec(b.text);
    return m && b.text.length > m[0].length
      ? { ...b, text: b.text.slice(m[0].length), icon_custom_emoji_id: EMOJI[m[1]] } : b;
  })) };
}
/** نص زر لوحة المفاتيح يعود من الطالب بدون الإيموجي، لذلك نقارن بدونه. */
export const buttonLabel = (s) => s.replace(LEADING, '').trim();

// تيليجرام يقبل 100 تنسيق كحد أقصى في الرسالة، فالقوائم الطويلة تبقى بإيموجي عادي
const MAX_ENTITIES = 90;
const tooMany = (html) => (html.match(/<(tg-emoji|b|i|code|a)\b/g) ?? []).length > MAX_ENTITIES;

/** يعيد [النسخة الفاخرة، النسخة العادية الاحتياطية]. */
export function format(text, reply_markup) {
  const plain = direct(text);
  const rich = animate(plain);
  return [
    { text: tooMany(rich) ? plain : rich, reply_markup: animateButtons(reply_markup) },
    { text: plain, reply_markup },
  ];
}
