import { cache, kv } from 'sdk';
import { touchStudent } from './store.js';
import { getAdmin, trySend } from './tg.js';
import { LANGS, langOf, textsFor } from './i18n.js';

/**
 * المدخل المشترك للرسائل والأزرار: محادثات خاصة فقط، كل تحديث مرة واحدة فقط، وحماية من الإغراق.
 * رسائل قناة المناقشة تُتجاهل هنا قبل لمس قاعدة البيانات.
 */
export async function run(from, chat, ctx, extra, fn) {
  if (chat?.type !== 'private' || from.is_bot) return;
  let student;
  try {
    if (!await kv.add(`upd:${ctx.update.update_id}`, 1, { ttl: 86400 })) return;
    if (await cache.incr(`flood:${from.id}`, 1, { ttl: 60 }) > 40) return;
    student = await touchStudent(from);
    const admin = await getAdmin();
    const isAdmin = admin?.id === from.id;
    if (isAdmin && admin.username !== student.username) await kv.set('admin', { id: from.id, username: student.username });
    await fn({ id: from.id, student, isAdmin, lang: langOf(student), t: textsFor(student), ...extra });
  } catch (e) {
    console.error(`update ${ctx.update?.update_id} failed:`, e);
    await trySend(from.id, student?.lang ? textsFor(student).error : Object.values(LANGS).map((t) => t.error).join('\n\n'));
  }
}
