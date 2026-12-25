// أدوات مشتركة فوق Bot API
import { api, kv, BotApiError } from 'sdk';
import { ADMIN_USERNAME, CHANNEL, CHANNEL_LINK, DISCUSSION_LINK, WEBAPP_URL } from './config.js';
import { fmtLong, relative } from './dates.js';
import { format } from './format.js';
import { textsFor, langOf } from './i18n.js';
import { esc } from './texts.js';

// ───────────── الأزرار ─────────────
/** style: success أخضر، danger أحمر، primary أزرق */
export const btn = (text, callback_data, style) => ({ text, callback_data, ...(style && { style }) });
export const link = (text, url) => ({ text, url });
export const inline = (...rows) => ({ inline_keyboard: rows.filter((r) => r.length) });
export const REMOVE_KEYBOARD = { remove_keyboard: true };

// ───────────── الإرسال ─────────────
/** إذا رفض تيليجرام الإيموجي الخاصة (مثلاً انتهى Premium) تُرسل نفس الرسالة بإيموجي عادية. */
async function formatted(text, reply_markup, call) {
  const [rich, plain] = format(text, reply_markup).map((m) => ({
    text: m.text, parse_mode: 'HTML', ...(m.reply_markup && { reply_markup: m.reply_markup }),
  }));
  try {
    return await call(rich);
  } catch (e) {
    if (e.code !== 400 || !/emoji|document_invalid|entit/i.test(e.description ?? '')) throw e;
    console.warn(`custom emoji refused: ${e.description}`);
    return call(plain);
  }
}

const NO_PREVIEW = { link_preview_options: { is_disabled: true } };
export const send = (chat_id, text, reply_markup) =>
  formatted(text, reply_markup, (m) => api.sendMessage({ chat_id, ...m, ...NO_PREVIEW }));
/** رد على رسالة في مجموعة. */
export const reply = (message, text, reply_markup) => formatted(text, reply_markup, (m) => api.sendMessage({
  chat_id: message.chat.id, ...m, ...NO_PREVIEW,
  reply_parameters: { message_id: message.message_id, allow_sending_without_reply: true },
}));
/** ملف أو صورة بنص منسق: method = sendDocument / sendPhoto */
export const sendFile = (method, params, caption) =>
  formatted(caption, undefined, ({ text, ...m }) => api[method]({ ...params, ...m, caption: text }));

/** إرسال لا يوقف العملية إذا حظر المستلم البوت. */
export async function trySend(chatId, text, markup) {
  try {
    await send(chatId, text, markup);
    return true;
  } catch (e) {
    console.warn(`send to ${chatId} failed: ${e.description ?? e.message}`);
    return false;
  }
}

/** يرسل دفعة بالتوازي. sent: من وصلتهم، failed: من لم تصلهم، retry: من طلب تيليجرام التمهل معهم، wait: كم ثانية. */
export async function sendBatch(items, message) {
  const [sent, failed, retry] = [[], [], []];
  let wait = 0;
  await Promise.all(items.map(async (item) => {
    try {
      await send(...await message(item));
      sent.push(item);
    } catch (e) {
      if (e.parameters?.retry_after) {
        retry.push(item);
        wait = Math.max(wait, e.parameters.retry_after);
      } else {
        failed.push(item);
        console.warn(`batch message failed: ${e.description ?? e.message}`);
      }
    }
  }));
  return { sent, failed, retry, wait };
}

/** يقسم القوائم الطويلة لأن حد رسالة تيليجرام 4096 حرفاً. */
export async function sendLong(chatId, lines, markup) {
  let buf = '';
  for (const l of lines) {
    if (buf && buf.length + l.length > 3800) {
      await send(chatId, buf);
      buf = '';
    }
    buf += (buf ? '\n' : '') + l;
  }
  await send(chatId, buf, markup);
}

/** يعدل الرسالة التي فيها الزر، وإذا لم يمكن تعديلها يرسل رسالة جديدة. */
export async function edit(u, text, reply_markup) {
  try {
    await formatted(text, reply_markup, (m) =>
      api.editMessageText({ chat_id: u.id, message_id: u.messageId, ...m, ...NO_PREVIEW }));
  } catch (e) {
    if (/not modified/i.test(e.description ?? '')) return;
    await send(u.id, text, reply_markup);
  }
}
export const removeButtons = (u) =>
  api.editMessageReplyMarkup({ chat_id: u.id, message_id: u.messageId }).catch(() => {});

/** اسم الدولة والمدينة بلغة الشخص. إذا لم يُسجل الاسم الألماني يظهر العربي. */
export const countryName = (e, lang) => (lang === 'de' && e.country_de) || e.country;
export const cityName = (e, lang) => (lang === 'de' && e.city_de) || e.city;
export function examText(e, lang = 'ar') {
  const place = `🏛 ${esc(countryName(e, lang))} – ${esc(cityName(e, lang))}`;
  return e.exam_date ? `${place}\n📅 <b>${fmtLong(e.exam_date, lang)}</b> (${relative(e.exam_date, lang)})` : place;
}

// ───────────── الأدمن ─────────────
/** الأدمن هو مالك قناة JYRY GROUP. يُسجَّل تلقائياً عند أول /admin، فلا نحتاج كتابة رقمه في الكود. */
export const getAdmin = () => kv.get('admin');
export const channelButton = () => inline([link('📢 JYRY GROUP', CHANNEL_LINK)]);
export const adminUsername = async () => (await getAdmin())?.username ?? ADMIN_USERNAME;
/** label: contactAdmin (عام) أو sendExperience (بعد الامتحان) */
export async function contactAdmin(student, rows = [], label = 'contactAdmin') {
  return inline(...rows, [link(textsFor(student).b[label], `https://t.me/${await adminUsername()}`)]);
}
export async function notifyAdmin(text, markup) {
  const admin = await getAdmin();
  return admin ? trySend(admin.id, text, markup) : false;
}

/** عنوان صندوق التاريخ بلغة الطالب، أو فارغ إذا لم يُضبط WEBAPP_URL. */
export const webappUrl = (student) => WEBAPP_URL && `${WEBAPP_URL}?lang=${langOf(student)}`;

// ───────────── الاشتراك ─────────────
/** رابط قناة المناقشة خاص، لذلك نأخذ رقمها من القناة الرئيسية المرتبطة بها. */
export async function discussionId() {
  const cached = await kv.get('discussion_id');
  if (cached) return cached;
  const { linked_chat_id } = await api.getChat({ chat_id: CHANNEL });
  if (!linked_chat_id) throw new Error(`${CHANNEL} has no linked discussion group`);
  await kv.set('discussion_id', linked_chat_id, { ttl: 86400 });
  return linked_chat_id;
}

async function isMember(chat_id, user_id) {
  try {
    const m = await api.getChatMember({ chat_id, user_id });
    return ['creator', 'administrator', 'member'].includes(m.status) || (m.status === 'restricted' && m.is_member);
  } catch (e) {
    // هذه الأخطاء تعني أنه لم يدخل القناة. أي خطأ آخر يعني مشكلة في إعداد البوت.
    if (e instanceof BotApiError && e.code === 400 &&
      /user not found|member not found|PARTICIPANT_ID_INVALID/i.test(e.description)) return false;
    throw e;
  }
}

/** يعيد أزرار القنوات الناقصة. يرمي خطأ إذا كان البوت نفسه ليس مشرفاً. */
export async function missingChannels(userId) {
  const chats = [
    [CHANNEL, 'JYRY GROUP', CHANNEL_LINK],
    [await discussionId(), 'JYRY DISKUSSION', DISCUSSION_LINK],
  ];
  const joined = await Promise.all(chats.map(([id]) => isMember(id, userId)));
  return chats.filter((_, i) => !joined[i]).map(([, name, url]) => [link(`📢 ${name}`, url)]);
}

// ───────────── نصوص الإدخال ─────────────
const field = (p) => p.length >= 2 && p.length <= 50;
/** "العراق - أربيل" أو "العراق | أربيل" ← [الدولة، المدينة] */
export function parseBranch(s) {
  const parts = (/[|،,;/]/.test(s) ? s.split(/[|،,;/]/) : s.split(/\s+[-–—]\s*|\s*[-–—]\s+|^([^-–—]+)[-–—](?=[^-–—]+$)/))
    .filter(Boolean).map((p) => p.replace(/\s+/g, ' ').trim());
  return parts.length === 2 && parts.every(field) ? parts : null;
}
/** للأدمن: يقبل أيضاً "العراق | أربيل | Irak | Erbil" */
export function parseBranchNames(s) {
  const parts = s.split(/[|،,;]/).map((p) => p.replace(/\s+/g, ' ').trim());
  return parts.length === 4 && parts.every(field) ? parts : parseBranch(s);
}
