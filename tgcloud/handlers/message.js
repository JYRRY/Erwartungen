import { run } from '../lib/entry.js';
import { adminMessage, claimAdmin } from '../lib/admin.js';
import { onGroupMessage } from '../lib/group.js';
import { experienceMessage } from '../lib/experiences.js';
import { clean } from '../lib/format.js';
import { studentMessage } from '../lib/student.js';

export default (message, ctx) => (message.chat?.type !== 'private' ? onGroupMessage(message, ctx)
  : run(message.from ?? {}, message.chat, ctx, {}, async (u) => {
    if (message.text) message.text = clean(message.text);
    if (u.isAdmin && await adminMessage(u, message.text)) return;
    if (u.isAdmin && !message.text?.startsWith('/') && await experienceMessage(u, message)) return;
    if (!u.isAdmin && message.text === '/admin' && await claimAdmin(u)) return;
    await studentMessage(u, message);
  }));
