<div dir="rtl">

# JYRY ERWARTUNGEN

بوت تيليجرام لقناة [JYRY GROUP](https://t.me/JYRYGROUP) لتسجيل مواعيد امتحان الكتابة **Goethe B2 Schreiben** مع دليل، بدلاً من تعديل رسالة القناة يدوياً.

نفس الكود يعمل في مكانين:

- **الآن:** [Cloudflare Workers](https://developers.cloudflare.com/workers/) المجاني، إلى أن تنتهي قائمة انتظار تيليجرام.
- **لاحقاً:** [Telegram Serverless](https://core.telegram.org/bots/serverless)، داخل تيليجرام نفسه.

## رحلة الطالب

أول مرة يختار الطالب لغته: العربية أو الألمانية. كل الشاشات وصندوق التاريخ وأسماء الفروع تظهر بها.

1. الاشتراك في JYRY GROUP و JYRY DISKUSSION (يتحقق البوت فعلياً).
2. البريد: Gmail فقط.
3. اليوزر يُسجَّل تلقائياً. من ليس لديه يوزر يحصل على شرح بزر.
4. الدولة ثم الفرع.
5. صندوق التاريخ: يكتب الأرقام فقط والنقاط تلقائية.
6. الدليل: `Buchungsbestätigung.pdf` أو `Prüfungseinladung.pdf`.
7. رسالة انتظار، ثم رسالة تأكيد أو رفض مع السبب.
8. في اليوم التالي للامتحان يطلب البوت منه تجربته.

| أمر الطالب | الوظيفة |
|---|---|
| `/start` | القائمة |
| `/termin` | تسجيل موعد |
| `/change` | المعهد أجّل أو ألغى الموعد (مع دليل: صورة أو PDF) |
| `/status` | مواعيدي |
| `/warum` | لماذا تجربتك مهمة؟ |
| `/email` | تغيير البريد |
| `/arabic` `/deutsch` | تغيير اللغة في أي وقت |

## أوامر الأدمن

| الأمر | الوظيفة |
|---|---|
| `/admin` | لوحة التحكم |
| `/next` | الموعد المستحق الآن وطلابه |
| **`/done`** | **انتهى الموعد الحالي، أرني القادم المستحق** (مع زر تراجع) |
| `/pending` | الطلبات المعلقة مع أدلتها وأزرار التأكيد |
| `/queue` | كل المواعيد القادمة |
| `/add` | إضافة مواعيد، سطر لكل موعد: `05.09.2026 \| العراق \| أربيل` |
| `/move 12 20.09.2026` | تأجيل موعد مع إشعار طلابه |
| `/drop 12` | إلغاء موعد مع إشعار طلابه |
| `/branches` `/delbranch` | عرض الفروع وإخفاء فرع |
| `/addbranch` | إضافة فروع بالاسمين: `العراق \| أربيل \| Irak \| Erbil` |
| `/export` | ملف Excel بكل البيانات |
| `/setup` | فحص إعدادات البوت |

كل يوم الساعة 9 صباحاً بتوقيت ألمانيا يصل الأدمن تذكير بالمواعيد خلال 7 أيام، والمواعيد التي انتهت، والطلبات المعلقة.

## التشغيل على Cloudflare (الحل الحالي)

بدون أي أوامر، من المتصفح فقط:

1. أنشئ حساباً مجانياً على [Cloudflare](https://dash.cloudflare.com/sign-up).
2. **Workers & Pages** ← **Create application** ← GitHub ← اختر الريبو `Erwartungen`.
3. اسم المشروع يجب أن يكون بالضبط `jyry-erwartungen`، وأمر النشر `npx wrangler deploy`. ثم **Save and Deploy**.
4. بعد النشر: **Settings** ← **Variables and Secrets** ← **Add**. النوع **Secret**، الاسم `BOT_TOKEN`، والقيمة توكن البوت من BotFather.
5. افتح عنوان المشروع مع `/setup` في آخره، مثل `https://jyry-erwartungen.اسمك.workers.dev/setup`. تظهر رسالة «✅ البوت يعمل».
6. من حساب **مالك قناة JYRY GROUP** أرسل للبوت `/admin`.

بعد ذلك كل تعديل يُرفع إلى `main` يُنشر تلقائياً. قاعدة البيانات تُنشأ وحدها.

> ⚠️ حذف المشروع من Cloudflare يحذف قاعدة البيانات معه.

## التشغيل على Telegram Serverless (بعد انتهاء قائمة الانتظار)

### 1. إنشاء البوت
في [@BotFather](https://t.me/BotFather) أرسل `/newbot`. الاسم: `JYRY ERWARTUNGEN`. اليوزر يجب أن ينتهي بـ `bot`.

### 2. إضافته مشرفاً
أضف البوت **مشرفاً (Admin)** في JYRY GROUP وفي JYRY DISKUSSION. بدون ذلك لا يستطيع التحقق من الاشتراك. لا يحتاج أي صلاحية خاصة. يجب أن تكون JYRY DISKUSSION مرتبطة بالقناة كمجموعة مناقشة.

### 3. تفعيل Serverless
في BotFather: البوت ← **Serverless** ← تشغيل. ثم **CLI Access** ← **Access token**. شكله `app<رقم>:<سر>`.

> ⚠️ هذا الريبو عام. لا تكتب هذا المفتاح ولا توكن البوت في أي ملف أو محادثة.

### 4. النشر
يحتاج [Node.js](https://nodejs.org) 18 أو أحدث.

</div>

```bash
git clone https://github.com/JYRRY/Erwartungen.git && cd Erwartungen && npm install
```

```bash
npx tgcloud login
```

```bash
npx tgcloud push
```

```bash
npx tgcloud migrate
```

<div dir="rtl">

يطبع `push` عنواناً مثل `https://app123.tgcloud.ai/`. ضعه في `WEBAPP_URL` داخل `tgcloud/lib/config.js` ثم أعد `npx tgcloud push`. هذا يفعّل صندوق التاريخ. قبل ذلك يكتب الطالب التاريخ في المحادثة بنفس الصيغة.

### 5. تسجيل الأدمن
من حساب **مالك قناة JYRY GROUP** أرسل للبوت `/admin`. يتعرف عليك البوت من ملكية القناة ويرسل فحصاً كاملاً للإعدادات. ثم أضف الفروع عبر `/addbranch` والمواعيد عبر `/add`.

## الملفات

| المسار | المحتوى |
|---|---|
| `tgcloud/lib/texts.js` و `texts.de.js` | **كل نصوص البوت بالعربية والألمانية. عدّل الرسائل من هنا** |
| `tgcloud/lib/config.js` | الروابط والحدود وساعة التذكير |
| `tgcloud/lib/student.js` | خطوات الطالب |
| `tgcloud/lib/admin.js` | بطاقة الطلب ولوحة التحكم |
| `tgcloud/lib/store.js` | قاعدة البيانات |
| `tgcloud/tasks/` | التذكير اليومي والإشعارات الجماعية |
| `tgcloud/schema.js` | الجداول (بعد أي تعديل: `push` ثم `migrate`) |
| `webapp/index.html` | صندوق التاريخ |
| `cloudflare/` | طبقة الربط مع Cloudflare (بديل `sdk`)، وإعداداتها في `wrangler.jsonc` |
| `tests/` | الاختبارات: `npm test` و `npm run test:cloudflare` (Node.js 22.19 أو أحدث) |

</div>
