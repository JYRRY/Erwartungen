import { run } from '../lib/entry.js';
import { adminCallback } from '../lib/admin.js';
import { studentCallback } from '../lib/student.js';

export default (query, ctx) =>
  run(query.from, query.message?.chat, ctx, { callbackId: query.id, messageId: query.message?.message_id }, async (u) => {
    if (u.isAdmin && await adminCallback(u, query.data)) return;
    await studentCallback(u, query.data);
  });
