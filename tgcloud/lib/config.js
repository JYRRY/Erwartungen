// الريبو عام: لا تضع هنا أي توكن أو كلمة سر.

export const CHANNEL = '@JYRYGROUP';
export const BOT_USERNAME = 'JYRYErwartungenAI';
export const ADMIN_USERNAME = 'JYRRY';   // يُستبدل تلقائياً إذا غيّر الأدمن يوزره
export const CHANNEL_LINK = 'https://t.me/JYRYGROUP';
export const DISCUSSION_LINK = 'https://t.me/+O7svcUYujCc0MWFk';

// عنوان صندوق التاريخ على Telegram Serverless. إذا كان فارغاً يكتب الطالب التاريخ في المحادثة.
export const WEBAPP_URL = 'https://app9159415561.tgcloud.ai/';

export const MAX_PROOFS = 5;
export const MAX_FILE_MB = 10;
export const MAX_PENDING = 5;        // أقصى عدد طلبات قيد المراجعة لكل طالب
export const MAX_DAYS_AHEAD = 548;   // أبعد تاريخ امتحان مقبول
export const REMIND_DAYS = 7;        // التذكير اليومي يعرض المواعيد خلال هذه المدة
export const URGENT_DAYS = 2;        // تنبيه عاجل قبل الامتحان بهذه الأيام
export const REMIND_HOUR = 9;        // ساعة التذكير بتوقيت ألمانيا
export const EXAM_OVER_HOUR = 14;    // بعد هذه الساعة (توقيت ألمانيا) نعتبر امتحان اليوم انتهى
// المنصة توقف أي تشغيل يتجاوز 3 ثوانٍ، لذلك تُرسل الإشعارات على دفعات متوازية صغيرة
export const BATCH = 20;
export const HASH_MAX_MB = 3;        // الملفات الأكبر لا تُحمّل لفحصها، حتى لا نتجاوز 3 ثوانٍ
