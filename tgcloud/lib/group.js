// قناة المناقشة: البوت لا يعمل فيها، بل يحوّل من يذكره (@منشن) إلى المحادثة الخاصة. الرد بالألمانية.
import { cache, kv } from 'sdk';
import { BOT_USERNAME } from './config.js';
import { de } from './texts-de.js';
import { discussionId, inline, link, reply } from './tg.js';

const NAME = `@${BOT_USERNAME}`.toLowerCase();

/** منشن @البوت، أو أمر موجه له مثل /start@البوت */
function mentionsBot(message) {
  const text = message.text ?? message.caption ?? '';
  return (message.entities ?? message.caption_entities ?? []).some((e) => {
    const part = text.slice(e.offset, e.offset + e.length).toLowerCase();
    return (e.type === 'mention' && part === NAME) || (e.type === 'bot_command' && part.endsWith(NAME));
  });
}

export async function onGroupMessage(message, ctx) {
  if (!mentionsBot(message)) return;                       // أغلب الرسائل تنتهي هنا، قبل أي استعلام
  // منشورات القناة نفسها (مثل الإعلان الذي فيه يوزر البوت) والبوتات لا تحتاج رداً
  if (message.is_automatic_forward || message.sender_chat || !message.from || message.from.is_bot) return;
  try {
    if (message.chat.id !== await discussionId()) return;
    if (!await kv.add(`upd:${ctx.update.update_id}`, 1, { ttl: 86400 })) return;
    if (!await cache.add(`mention:${message.from.id}`, 1, { ttl: 60 })) return;   // رد واحد في الدقيقة لكل شخص
    const open = (what) => `https://t.me/${BOT_USERNAME}?start=${what}`;
    await reply(message, de.groupReply(message.from.first_name),
      inline([link(de.b.ask, open('frage'))], [link(de.b.new, open('termin'))]));
  } catch (e) {
    console.error('group reply failed:', e);
  }
}
