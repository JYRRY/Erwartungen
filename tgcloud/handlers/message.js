import { run } from '../lib/entry.js';
import { adminMessage, claimAdmin } from '../lib/admin.js';
import { clean } from '../lib/format.js';
import { studentMessage } from '../lib/student.js';

export default (message, ctx) =>
  run(message.from ?? {}, message.chat, ctx, {}, async (u) => {
    if (message.text) message.text = clean(message.text);
    if (u.isAdmin && await adminMessage(u, message.text)) return;
    if (!u.isAdmin && message.text === '/admin' && await claimAdmin(u)) return;
    await studentMessage(u, message);
  });
