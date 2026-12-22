// أدوات مشتركة فوق Bot API
import { api, kv, BotApiError } from 'sdk';
import { CHANNEL, CHANNEL_LINK, DISCUSSION_LINK, WEBAPP_URL } from './config.js';
import { fmtLong, relative } from './dates.js';
import { textsFor, langOf } from './i18n.js';
import { esc } from './texts.js';

// ───────────── الأزرار ─────────────
export const btn = (text, callback_data) => ({ text, callback_data });
export const link = (text, url) => ({ text, url });
export const inline = (...rows) => ({ inline_keyboard: rows.filter((r) => r.length) });
export const REMOVE_KEYBOARD = { remove_keyboard: true };

// ───────────── الإرسال ─────────────
export const send = (chat_id, text, reply_markup) => api.sendMessage({
  chat_id, text, parse_mode: 'HTML', link_preview_options: { is_disabled: true },
  ...(reply_markup && { reply_markup }),
});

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

/** يرسل دفعة بالتوازي. retry: من طلب تيليجرام التمهل معهم، wait: كم ثانية. */
export async function sendBatch(items, message) {
  const retry = [];
  let wait = 0;
  await Promise.all(items.map(async (item) => {
    try {
      await send(...await message(item));
    } catch (e) {
      if (e.parameters?.retry_after) {
        retry.push(item);
        wait = Math.max(wait, e.parameters.retry_after);
      } else console.warn(`batch message failed: ${e.description ?? e.message}`);
    }
  }));
  return { retry, wait };
}

/** يعدل الرسالة التي فيها الزر، وإذا لم يمكن تعديلها يرسل رسالة جديدة. */
export async function edit(u, text, reply_markup) {
  try {
    await api.editMessageText({
      chat_id: u.id, message_id: u.messageId, text, parse_mode: 'HTML', link_preview_options: { is_disabled: true },
      ...(reply_markup && { reply_markup }),
    });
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
export async function contactAdmin(student, ...rows) {
  const admin = await getAdmin();
  return inline(...rows, admin?.username ? [link(textsFor(student).b.contactAdmin, `https://t.me/${admin.username}`)] : []);
}
export async function notifyAdmin(text, markup) {
  const admin = await getAdmin();
  return admin ? trySend(admin.id, text, markup) : false;
}

/** عنوان صندوق التاريخ بلغة الطالب، أو null. على Cloudflare تسجله صفحة /setup تلقائياً. */
export async function webappUrl(student) {
  const url = WEBAPP_URL || await kv.get('webapp_url');
  return url && `${url}?lang=${langOf(student)}`;
}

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
