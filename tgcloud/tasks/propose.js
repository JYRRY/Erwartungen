// مواعيد مقروءة من صور مواقع Goethe. تُشغَّل يدوياً من جلسة Claude (الشرح في AGENTS.md):
// npx tgcloud run tasks/propose '{ dates: [["2027-02-16", "السعودية", "الرياض"]] }'
import { propose } from '../lib/proposals.js';

export default ({ dates }) => propose(dates);
