// يرسل بطاقات الطلبات للأدمن واحدة بعد الأخرى، حتى لا تختلط أدلة طلب مع طلب آخر
import { tasks } from 'sdk';
import { sendRequestCard } from '../lib/admin.js';
import { getRequest } from '../lib/store.js';

export default async function ({ ids: [id, ...rest] }) {
  try {
    const request = await getRequest(id);
    if (request?.status === 'pending') await sendRequestCard(request);
  } catch (e) {
    console.error(`card for request ${id} failed:`, e);   // الطلب يبقى في /pending
  }
  if (rest.length) await tasks.enqueue('card', { ids: rest });
}
