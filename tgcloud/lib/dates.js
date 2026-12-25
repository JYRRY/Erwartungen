const WEEKDAYS = {
  ar: ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'],
  de: ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'],
};
const DAY = 86_400_000;
const utc = (iso) => Date.parse(`${iso}T00:00:00Z`);

/** يحول الأرقام العربية والفارسية (٠٥) إلى أرقام عادية (05). */
export const normalizeDigits = (s) =>
  s.replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x0660).replace(/[۰-۹]/g, (d) => d.charCodeAt(0) - 0x06f0);

/** يقبل فقط TT.MM.JJJJ مثل 05.09.2026 ويعيد 2026-09-05، أو null. */
export function parseDate(input) {
  const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(normalizeDigits(String(input)).trim());
  if (!m) return null;
  const iso = `${m[3]}-${m[2]}-${m[1]}`;
  const t = utc(iso);
  return !Number.isNaN(t) && new Date(t).toISOString().startsWith(iso) ? iso : null;
}

export const fmt = (iso) => iso.split('-').reverse().join('.');
export const fmtLong = (iso, lang = 'ar') =>
  `${WEEKDAYS[lang][new Date(utc(iso)).getUTCDay()]}${lang === 'de' ? ',' : ''} ${fmt(iso)}`;
export const addDays = (iso, n) => new Date(utc(iso) + n * DAY).toISOString().slice(0, 10);

/** توقيت ألمانيا. التوقيت الصيفي: من آخر أحد في مارس إلى آخر أحد في أكتوبر، الساعة 01:00 UTC. */
export function berlin(ms = Date.now()) {
  const year = new Date(ms).getUTCFullYear();
  const lastSunday = (month) => {
    const end = new Date(Date.UTC(year, month + 1, 0, 1));
    return end.getTime() - end.getUTCDay() * DAY;
  };
  const summer = ms >= lastSunday(2) && ms < lastSunday(9);
  return new Date(ms + (summer ? 2 : 1) * 3_600_000).toISOString();   // يُقرأ كتوقيت محلي
}
export const today = () => berlin().slice(0, 10);
/** بداية اليوم في ألمانيا كوقت unix بالثواني. */
export function startOfToday() {
  const [h, m, s] = berlin().slice(11, 19).split(':').map(Number);
  return Math.floor(Date.now() / 1000) - h * 3600 - m * 60 - s;
}
export const hourNow = () => Number(berlin().slice(11, 13));
export const fmtTime = (unix) => {
  if (!unix) return '';
  const s = berlin(unix * 1000);
  return `${fmt(s.slice(0, 10))} ${s.slice(11, 16)}`;
};

export const daysUntil = (iso) => Math.round((utc(iso) - utc(today())) / DAY);
/** عدد الأيام ككلمات: "يوم واحد"، "20 يوماً"، "20 Tagen" (بعد in). */
export function countDays(n, lang = 'ar') {
  if (lang === 'de') return n === 1 ? 'einem Tag' : `${n} Tagen`;
  if (n === 1) return 'يوم واحد';
  return n === 2 ? 'يومين' : n <= 10 ? `${n} أيام` : `${n} يوماً`;
}

export function relative(iso, lang = 'ar') {
  const n = daysUntil(iso);
  if (lang === 'de') {
    const near = { 0: 'heute', 1: 'morgen', '-1': 'gestern' }[n];
    return near ?? (n > 0 ? `in ${countDays(n, lang)}` : `vor ${countDays(-n, lang)}`);
  }
  if (n === 0) return 'اليوم';
  if (n === 1) return 'غداً';
  if (n === -1) return 'أمس';
  return n > 0 ? `بعد ${countDays(n)}` : `قبل ${countDays(-n)}`;
}
