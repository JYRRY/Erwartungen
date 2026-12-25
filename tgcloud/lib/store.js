// كل التعامل مع قاعدة البيانات. لا توجد transactions في المنصة، لذلك كل عملية مكتوبة بحيث
// يمكن تكرارها بأمان، والخطوة الأخيرة (تغيير حالة الطلب) هي التي تحسم مرة واحدة فقط.
import { db } from 'sdk';
import { sql } from 'sdk/db';

const rows = async (q) => (await db.run(q)).rows;
const first = async (q) => (await rows(q))[0] ?? null;
const now = () => Math.floor(Date.now() / 1000);
const count = async (q) => (await db.get(q)).n;

// ───────────── الطلاب ─────────────

export const touchStudent = (from) => first(sql`
  INSERT INTO students (tg_id, username, first_name, updated_at)
  VALUES (${from.id}, ${from.username ?? null}, ${from.first_name}, unixepoch())
  ON CONFLICT (tg_id) DO UPDATE SET username = excluded.username, first_name = excluded.first_name,
    updated_at = excluded.updated_at
  RETURNING *`);
export const getStudent = (id) => db.get(sql`SELECT * FROM students WHERE tg_id = ${id}`);
export const setState = (id, state) => db.run(sql`UPDATE students SET state = ${state} WHERE tg_id = ${id}`);
export const setLang = (id, lang) => db.run(sql`UPDATE students SET lang = ${lang} WHERE tg_id = ${id}`);
export const setEmail = (id, email) =>
  db.run(sql`UPDATE students SET email = ${email}, state = '' WHERE tg_id = ${id}`);

// ───────────── الفروع ─────────────

/** "أربيل" و"اربيل" و"أربيـل" فرع واحد. */
const norm = (s) => s.toLowerCase().replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه')
  .replace(/ى/g, 'ي').replace(/\s+/g, ' ').trim();
export const branchKey = (country, city) => `${norm(country)}|${norm(city)}`;

export const branches = () => db.all(sql`SELECT * FROM branches WHERE active = 1 ORDER BY country, city`);
export const getBranch = (id) => db.get(sql`SELECT * FROM branches WHERE id = ${id}`);

/** يجد الفرع بالاسم العربي أو الألماني: "العراق - أربيل" و"Irak - Erbil" فرع واحد. */
function match(all, country, city) {
  const key = branchKey(country, city);
  return all.find((b) => b.key === key || (b.country_de && b.city_de && branchKey(b.country_de, b.city_de) === key));
}
export const findBranch = async (country, city) => match(await db.all(sql`SELECT * FROM branches`), country, city);
/** يضيف الأسماء الألمانية لطلبات محفوظ فيها اسم الفرع كنص. */
export async function withNames(list) {
  const all = await db.all(sql`SELECT * FROM branches`);
  return list.map((r) => {
    const b = r.city && match(all, r.country, r.city);
    return b ? { ...r, country: b.country, city: b.city, country_de: b.country_de, city_de: b.city_de } : r;
  });
}
/** قائمة كاملة بأمر واحد: [[الدولة، المدينة، Land، Stadt]] ← مفاتيح الفروع بنفس الترتيب. */
export async function addBranches(list) {
  const all = await db.all(sql`SELECT * FROM branches`);
  const items = list.map(([country, city, countryDe = null, cityDe = null]) =>
    ({ key: match(all, country, city)?.key ?? branchKey(country, city), country, city, countryDe, cityDe }));
  await db.run(sql`INSERT INTO branches (key, country, city, country_de, city_de)
    SELECT value ->> 'key', value ->> 'country', value ->> 'city', value ->> 'countryDe', value ->> 'cityDe'
    FROM json_each(${JSON.stringify(items)}) WHERE true
    ON CONFLICT (key) DO UPDATE SET active = 1, country_de = COALESCE(excluded.country_de, country_de),
      city_de = COALESCE(excluded.city_de, city_de)`);
  return items.map((i) => i.key);
}
export const hideBranch = (id) =>
  first(sql`UPDATE branches SET active = 0 WHERE id = ${id} AND active = 1 RETURNING id, country, city`);

// ───────────── طلب قيد التعبئة (مسودة) ─────────────

export const getDraft = (studentId) => db.get(sql`
  SELECT r.* FROM students s JOIN requests r ON r.id = s.draft_id
  WHERE s.tg_id = ${studentId} AND r.status = 'draft'`);
export async function discardDraft(studentId) {
  await db.run(sql`DELETE FROM proofs WHERE request_id IN
    (SELECT id FROM requests WHERE student_id = ${studentId} AND status = 'draft')`);
  await db.run(sql`DELETE FROM requests WHERE student_id = ${studentId} AND status = 'draft'`);
  await db.run(sql`UPDATE students SET draft_id = NULL, state = '' WHERE tg_id = ${studentId}`);
}
export async function createDraft(studentId, kind, exam = null) {
  await discardDraft(studentId);
  const r = await first(sql`INSERT INTO requests (student_id, kind, exam_id, country, city)
    VALUES (${studentId}, ${kind}, ${exam?.id ?? null}, ${exam?.country ?? null}, ${exam?.city ?? null}) RETURNING *`);
  await db.run(sql`UPDATE students SET draft_id = ${r.id} WHERE tg_id = ${studentId}`);
  return r;
}
export const setDraftBranch = (id, country, city) => db.run(sql`
  UPDATE requests SET country = ${country}, city = ${city} WHERE id = ${id} AND status = 'draft'`);
export const setDraftDate = (id, date) =>
  db.run(sql`UPDATE requests SET exam_date = ${date} WHERE id = ${id} AND status = 'draft'`);

/** هل سجّل الطالب نفس الموعد من قبل؟ */
export async function alreadyRegistered(studentId, country, city, date) {
  const mine = await db.all(sql`
    SELECT COALESCE(b.country, r.country) AS country, COALESCE(b.city, r.city) AS city
    FROM requests r LEFT JOIN exams e ON e.id = r.exam_id LEFT JOIN branches b ON b.id = e.branch_id
    WHERE r.student_id = ${studentId} AND r.kind = 'new' AND (
      (r.status = 'pending' AND r.exam_date = ${date}) OR
      (r.status = 'approved' AND e.exam_date = ${date} AND e.status IN ('active', 'done')))`);
  const id = async (c, t) => (await findBranch(c, t))?.key ?? branchKey(c, t);
  const key = await id(country, city);
  for (const m of mine) if (await id(m.country, m.city) === key) return true;
  return false;
}
export const pendingOf = (studentId) =>
  count(sql`SELECT count(*) AS n FROM requests WHERE status = 'pending' AND student_id = ${studentId}`);
/** changes = false: طلبات تسجيل موعد، true: طلبات التأجيل والإلغاء. */
export const pendingCount = (changes) =>
  count(sql`SELECT count(*) AS n FROM requests WHERE status = 'pending' AND (kind <> 'new') = ${changes}`);

/** مسودة ← قيد المراجعة. يعيد null إذا ضُغط الزر مرتين. */
export async function submitDraft(studentId, draftId) {
  const r = await first(sql`UPDATE requests SET status = 'pending', submitted_at = unixepoch()
    WHERE id = ${draftId} AND student_id = ${studentId} AND status = 'draft' RETURNING *`);
  if (r) await db.run(sql`UPDATE students SET draft_id = NULL, state = '' WHERE tg_id = ${studentId}`);
  return r;
}

// ───────────── الأدلة ─────────────

export const addProof = (p) => db.run(sql`INSERT INTO proofs (request_id, kind, file_id, file_name, sha256)
  VALUES (${p.requestId}, ${p.kind}, ${p.fileId}, ${p.fileName}, ${p.sha256})`);
export const proofsOf = (requestId) => db.all(sql`SELECT * FROM proofs WHERE request_id = ${requestId} ORDER BY id`);
/** طلبات من طلاب آخرين تحتوي على نفس الملف بالضبط. */
export const duplicateProofs = (r) => db.all(sql`
  SELECT DISTINCT q.* FROM proofs mine JOIN proofs other ON other.sha256 = mine.sha256
  JOIN requests q ON q.id = other.request_id
  WHERE mine.request_id = ${r.id} AND q.student_id <> ${r.student_id} AND q.status <> 'draft' ORDER BY q.id`);

// ───────────── الطلبات ─────────────

export const getRequest = (id) => db.get(sql`SELECT * FROM requests WHERE id = ${id}`);
/**
 * الأرقام التي يراها الأدمن متسلسلة دائماً من 1 بدون فراغات: ترتيب الطلب داخل قائمته (تسجيل / تغيير).
 * رقم id الداخلي ثابت ولا يُعاد استخدامه، حتى لا يؤكد زر في رسالة قديمة طلباً آخر.
 */
export const requestNumber = (r) => count(sql`
  SELECT count(*) AS n FROM requests WHERE status <> 'draft' AND (kind <> 'new') = ${r.kind !== 'new'}
    AND (submitted_at, id) <= (${r.submitted_at}, ${r.id})`);
export const requestByNumber = (changes, n) => db.get(sql`
  SELECT * FROM requests WHERE status <> 'draft' AND (kind <> 'new') = ${changes}
  ORDER BY submitted_at, id LIMIT 1 OFFSET ${n - 1}`);

/** حذف نهائي للطلب وأدلته. موعد لم يبق له أي طالب مؤكد يعود "غير مؤكد". */
export async function deleteRequest(r) {
  if (r.kind === 'new' && r.status === 'approved') {
    await db.run(sql`UPDATE exams SET confirmed_at = NULL WHERE id = ${r.exam_id} AND admin_confirmed IS NULL AND NOT EXISTS (
      SELECT 1 FROM requests q WHERE q.exam_id = ${r.exam_id} AND q.kind = 'new' AND q.status = 'approved' AND q.id <> ${r.id})`);
  }
  await db.run(sql`DELETE FROM proofs WHERE request_id = ${r.id}`);
  await db.run(sql`DELETE FROM requests WHERE id = ${r.id}`);
}
export const pendingRequests = (changes, limit) => db.all(sql`
  SELECT * FROM requests WHERE status = 'pending' AND (kind <> 'new') = ${changes} ORDER BY submitted_at, id LIMIT ${limit}`);
export const rejectRequest = (id, reason) => first(sql`
  UPDATE requests SET status = 'rejected', reject_reason = ${reason}, decided_at = unixepoch()
  WHERE id = ${id} AND status = 'pending' RETURNING *`);

/** تأكيد الأدمن. before: الموعد كما كان مسجلاً قبل التأكيد. يعيد { request, oldExamId, before } أو null إذا عولج الطلب من قبل. */
export async function approveRequest(id) {
  const r = await getRequest(id);
  if (r?.status !== 'pending') return null;
  const oldExamId = r.exam_id;
  const before = r.kind === 'new' ? await findExam(r.country, r.city, r.exam_date) : null;
  let examId = r.exam_id;
  if (r.kind === 'new') {
    const [key] = await addBranches([[r.country, r.city]]);
    const { id } = await db.get(sql`SELECT id FROM branches WHERE key = ${key}`);
    examId = await upsertExam(id, r.exam_date, now());
  } else if (r.kind === 'postpone') examId = await moveExam(r.exam_id, r.exam_date, id);
  else await cancelExam(r.exam_id);
  const request = await first(sql`UPDATE requests SET status = 'approved', exam_id = ${examId}, decided_at = unixepoch()
    WHERE id = ${id} AND status = 'pending' RETURNING *`);
  return request && { request, oldExamId, before };
}

export const studentRequests = (studentId) => db.all(sql`
  SELECT r.*, e.status AS exam_status, COALESCE(e.exam_date, r.exam_date) AS real_date,
    (SELECT max(x.exam_date) FROM exams x
      WHERE x.branch_id = e.branch_id AND x.status = 'active' AND x.exam_date < e.exam_date) AS previous_date
  FROM requests r LEFT JOIN exams e ON e.id = r.exam_id
  WHERE r.student_id = ${studentId} AND r.kind = 'new' AND r.status <> 'draft' ORDER BY r.id DESC LIMIT 15`);

// ───────────── المواعيد ─────────────

/** الموعد المسجل لهذا الفرع والتاريخ مهما كانت حالته، أو null. */
export async function findExam(country, city, date) {
  const b = await findBranch(country, city);
  const e = b && await db.get(sql`SELECT id FROM exams WHERE branch_id = ${b.id} AND exam_date = ${date}`);
  return e ? getExam(e.id) : null;
}
export const getExam = (id) => db.get(sql`
  SELECT e.id, e.branch_id, e.exam_date, e.status, e.confirmed_at, e.admin_confirmed, e.awaiting_at,
    b.country, b.city, b.country_de, b.city_de, (SELECT count(DISTINCT r.student_id) FROM requests r
      WHERE r.exam_id = e.id AND r.kind = 'new' AND r.status = 'approved') AS students,
    (SELECT min(r.decided_at) FROM requests r
      WHERE r.exam_id = e.id AND r.kind = 'new' AND r.status = 'approved') AS student_confirmed_at
  FROM exams e JOIN branches b ON b.id = e.branch_id WHERE e.id = ${id}`);

/** مواعيد الطالب المؤكدة التي يمكن طلب تغييرها. */
export const changeableExams = (studentId, since) => db.all(sql`
  SELECT DISTINCT e.id, e.exam_date, e.status, b.country, b.city, b.country_de, b.city_de
  FROM requests r JOIN exams e ON e.id = r.exam_id JOIN branches b ON b.id = e.branch_id
  WHERE r.student_id = ${studentId} AND r.kind = 'new' AND r.status = 'approved'
    AND e.status = 'active' AND e.exam_date >= ${since} ORDER BY e.exam_date, e.id`);

export const queue = (limit = 2000) => db.all(sql`
  SELECT e.id, e.branch_id, e.exam_date, e.status, e.confirmed_at, e.admin_confirmed, e.awaiting_at, b.country, b.city,
    (SELECT count(DISTINCT r.student_id) FROM requests r
      WHERE r.exam_id = e.id AND r.kind = 'new' AND r.status = 'approved') AS students,
    (SELECT min(r.decided_at) FROM requests r
      WHERE r.exam_id = e.id AND r.kind = 'new' AND r.status = 'approved') AS student_confirmed_at
  FROM exams e JOIN branches b ON b.id = e.branch_id
  WHERE e.status = 'active' ORDER BY e.exam_date, e.id LIMIT ${limit}`);

export const examStudents = (examId) => db.all(sql`
  SELECT DISTINCT s.tg_id, s.username, s.first_name FROM requests r JOIN students s ON s.tg_id = r.student_id
  WHERE r.exam_id = ${examId} AND r.kind = 'new' AND r.status = 'approved' ORDER BY s.tg_id`);

export async function setExamDone(id, done) {
  const r = await db.run(done
    ? sql`UPDATE exams SET status = 'done', done_at = unixepoch(), awaiting_at = NULL WHERE id = ${id} AND status = 'active'`
    : sql`UPDATE exams SET status = 'active', done_at = NULL WHERE id = ${id} AND status = 'done'`);
  return r.rowsAffected > 0;
}

/** قائمة مواعيد كاملة بأمر واحد: [[التاريخ، الدولة، المدينة]] */
export async function addExams(list) {
  const keys = await addBranches(list.map(([, country, city]) => [country, city]));
  const items = list.map(([date], i) => ({ date, key: keys[i] }));
  await db.run(sql`INSERT INTO exams (branch_id, exam_date)
    SELECT b.id, j.value ->> 'date' FROM json_each(${JSON.stringify(items)}) j JOIN branches b ON b.key = j.value ->> 'key'
    WHERE true ON CONFLICT (branch_id, exam_date) DO UPDATE
      SET status = CASE WHEN exams.status = 'done' THEN 'done' ELSE 'active' END`);
}

/** موعد انتهى (done) لا يعود إلى القائمة إذا سجّله طالب متأخر. */
async function upsertExam(branchId, date, confirmedAt = null) {
  const e = await first(sql`INSERT INTO exams (branch_id, exam_date, confirmed_at) VALUES (${branchId}, ${date}, ${confirmedAt})
    ON CONFLICT (branch_id, exam_date) DO UPDATE
      SET status = CASE WHEN exams.status = 'done' THEN 'done' ELSE 'active' END,
        confirmed_at = COALESCE(exams.confirmed_at, excluded.confirmed_at) RETURNING id`);
  return e.id;
}

/** ينقل الموعد وكل طلابه إلى التاريخ الجديد، ويعيد رقم الموعد الجديد. */
export async function moveExam(examId, date, requestId = 0) {
  const old = await db.get(sql`SELECT branch_id, confirmed_at, admin_confirmed FROM exams WHERE id = ${examId}`);
  // تأجيل بدليل من طالب يؤكد الموعد الجديد، وتعديل الأدمن يبقي الحالة كما كانت
  const target = await upsertExam(old.branch_id, date, requestId ? now() : old.confirmed_at);
  if (target === examId) return target;
  await db.run(sql`UPDATE exams SET admin_confirmed = COALESCE(admin_confirmed, ${old.admin_confirmed}) WHERE id = ${target}`);
  await db.run(sql`UPDATE requests SET exam_id = ${target}, moved_from = ${examId}, followup_at = NULL
    WHERE exam_id = ${examId} AND kind = 'new' AND status = 'approved'`);
  // طلبات التغيير الأخرى على نفس الموعد يجب أن تتبع الموعد الجديد
  await db.run(sql`UPDATE requests SET exam_id = ${target}
    WHERE exam_id = ${examId} AND kind <> 'new' AND status IN ('draft', 'pending') AND id <> ${requestId}`);
  await db.run(sql`UPDATE exams SET status = 'postponed' WHERE id = ${examId}`);
  return target;
}
/** تأكيد من الأدمن بدون دليل طالب (مثلاً رآه على موقع Goethe). false = أكده من قبل. */
export const confirmExam = async (id) => (await db.run(sql`
  UPDATE exams SET confirmed_at = COALESCE(confirmed_at, unixepoch()), admin_confirmed = unixepoch()
  WHERE id = ${id} AND status = 'active' AND admin_confirmed IS NULL`)).rowsAffected > 0;
/** تراجع عن تأكيد الأدمن. موعد له طالب مؤكد يبقى مؤكداً. */
export const unconfirmExam = async (id) => (await db.run(sql`
  UPDATE exams SET admin_confirmed = NULL, confirmed_at = CASE WHEN EXISTS (SELECT 1 FROM requests r
      WHERE r.exam_id = exams.id AND r.kind = 'new' AND r.status = 'approved') THEN confirmed_at END
  WHERE id = ${id} AND admin_confirmed IS NOT NULL`)).rowsAffected > 0;
/** أجاب الأدمن أن الموعد انتهى، والتجربة لم تُسجل بعد. */
export const setAwaiting = (id, on) => db.run(on
  ? sql`UPDATE exams SET awaiting_at = COALESCE(awaiting_at, unixepoch()) WHERE id = ${id} AND status = 'active'`
  : sql`UPDATE exams SET awaiting_at = NULL WHERE id = ${id}`);
/** مواعيد تحتاج سؤالاً اليوم: امتحانها اليوم، أو تنتظر تجربة من قبل. */
export const examsToAsk = (date) => db.all(sql`SELECT id FROM exams WHERE status = 'active'
  AND (exam_date = ${date} OR awaiting_at IS NOT NULL) ORDER BY exam_date, id`);
export const nextInBranch = async (branchId, date) => {
  const e = await db.get(sql`SELECT id FROM exams WHERE branch_id = ${branchId} AND status = 'active' AND exam_date > ${date}
    ORDER BY exam_date LIMIT 1`);
  return e ? getExam(e.id) : null;
};

/**
 * المواعيد غير المؤكدة الملاصقة لموعد مؤكد في نفس الفرع:
 * before: بين آخر موعد مؤكد قبله وبينه. after: بينه وبين أول موعد مؤكد بعده (فقط إذا وُجد).
 */
export async function gapsAround({ branch_id, exam_date }) {
  const one = async (q) => (await db.get(q)).d;
  const previous = await one(sql`SELECT max(exam_date) AS d FROM exams WHERE branch_id = ${branch_id}
    AND confirmed_at IS NOT NULL AND status IN ('active', 'done') AND exam_date < ${exam_date}`);
  const next = await one(sql`SELECT min(exam_date) AS d FROM exams WHERE branch_id = ${branch_id}
    AND confirmed_at IS NOT NULL AND status = 'active' AND exam_date > ${exam_date}`);
  const between = (from, to) => db.all(sql`SELECT id, exam_date FROM exams WHERE branch_id = ${branch_id} AND status = 'active'
    AND confirmed_at IS NULL AND exam_date > ${from} AND exam_date < ${to} ORDER BY exam_date`);
  return {
    previous, next,
    before: await between(previous ?? '', exam_date),
    after: next ? await between(exam_date, next) : [],
  };
}

/** حذف موعد سُجل بالخطأ. طلبات طلابه تعود إلى /pending، وطلبات تغييره تُغلق. */
export async function deleteExam(id) {
  await db.run(sql`UPDATE requests SET status = 'pending', decided_at = NULL, moved_from = NULL, exam_id = NULL,
      exam_date = (SELECT exam_date FROM exams WHERE id = ${id})
    WHERE exam_id = ${id} AND kind = 'new' AND status = 'approved'`);
  await db.run(sql`UPDATE requests SET status = 'rejected', reject_reason = 'حُذف الموعد', decided_at = unixepoch()
    WHERE exam_id = ${id} AND kind <> 'new' AND status IN ('draft', 'pending')`);
  return (await db.run(sql`DELETE FROM exams WHERE id = ${id}`)).rowsAffected > 0;
}
export const cancelExam = (examId) => db.run(sql`UPDATE exams SET status = 'cancelled' WHERE id = ${examId}`);

// ───────────── الإشعارات ─────────────

/** الطلاب المتأثرون بتأجيل أو إلغاء، على دفعات مرتبة حسب الرقم. */
export const affectedStudents = ({ examId, oldExamId, except, cursor = 0, limit }) => db.all(sql`
  SELECT DISTINCT s.tg_id, s.lang FROM requests r JOIN students s ON s.tg_id = r.student_id
  WHERE r.exam_id = ${examId} AND r.kind = 'new' AND r.status = 'approved'
    AND (${oldExamId ?? null} IS NULL OR r.moved_from = ${oldExamId ?? null})
    AND s.tg_id <> ${except ?? 0} AND s.tg_id > ${cursor}
  ORDER BY s.tg_id LIMIT ${limit}`);

export const dueFollowups = (today, since, limit) => db.all(sql`
  SELECT r.id, r.student_id, s.lang, b.country, b.city, b.country_de, b.city_de, e.exam_date
  FROM requests r JOIN exams e ON e.id = r.exam_id JOIN branches b ON b.id = e.branch_id
    JOIN students s ON s.tg_id = r.student_id
  WHERE r.kind = 'new' AND r.status = 'approved' AND r.followup_at IS NULL
    AND e.status IN ('active', 'done') AND e.exam_date <= ${today} AND e.exam_date >= ${since}
  ORDER BY r.id LIMIT ${limit}`);
export const claimFollowup = async (id) => (await db.run(sql`
  UPDATE requests SET followup_at = unixepoch() WHERE id = ${id} AND followup_at IS NULL`)).rowsAffected > 0;
export const releaseFollowup = (id) => db.run(sql`UPDATE requests SET followup_at = NULL WHERE id = ${id}`);

// ───────────── الاستفسارات ─────────────

export const addInquiry = (studentId, branchId, date) => db.run(sql`
  INSERT INTO inquiries (student_id, branch_id, exam_date, last_at) VALUES (${studentId}, ${branchId}, ${date}, unixepoch())
  ON CONFLICT (student_id, branch_id, exam_date) DO UPDATE SET times = times + 1, last_at = unixepoch()`);
export const hasInquired = async (studentId, branchId, date) => !!await db.get(sql`
  SELECT 1 AS x FROM inquiries WHERE student_id = ${studentId} AND branch_id = ${branchId} AND exam_date = ${date}`);
/** تاريخ الموعد الذي قبله مباشرة في نفس الفرع ولم يُغلق بعد، أو null. */
export const previousDate = async (branchId, date) => (await db.get(sql`
  SELECT max(exam_date) AS d FROM exams WHERE branch_id = ${branchId} AND status = 'active' AND exam_date < ${date}`)).d;
export const inquiriesSince = (unix) => count(sql`SELECT count(*) AS n FROM inquiries WHERE last_at > ${unix}`);

/** من استفسر قبل لحظة معينة (بداية اليوم) ولم يرسل أي طلب تسجيل بعد: أحدث استفسار لكل طالب. */
export const unregisteredInquiries = (today, before, limit) => db.all(sql`
  SELECT i.*, s.lang, s.username, s.first_name, b.country, b.city, b.country_de, b.city_de,
    (SELECT 1 FROM requests d WHERE d.id = s.draft_id AND d.status = 'draft' AND d.exam_date = i.exam_date
      AND d.country = b.country AND d.city = b.city) AS has_draft
  FROM inquiries i JOIN students s ON s.tg_id = i.student_id JOIN branches b ON b.id = i.branch_id
  WHERE i.reminded_at IS NULL AND i.exam_date > ${today} AND i.last_at < ${before}
    AND i.id = (SELECT max(o.id) FROM inquiries o WHERE o.student_id = i.student_id AND o.exam_date > ${today})
    AND NOT EXISTS (SELECT 1 FROM inquiries o WHERE o.student_id = i.student_id AND o.reminded_at IS NOT NULL)
    AND NOT EXISTS (SELECT 1 FROM requests r WHERE r.student_id = i.student_id AND r.kind = 'new' AND r.status <> 'draft')
  ORDER BY i.id LIMIT ${limit}`);
export const claimInquiryReminder = async (id) => (await db.run(sql`
  UPDATE inquiries SET reminded_at = unixepoch() WHERE id = ${id} AND reminded_at IS NULL`)).rowsAffected > 0;
export const releaseInquiryReminder = (id) => db.run(sql`UPDATE inquiries SET reminded_at = NULL WHERE id = ${id}`);

// ───────────── تجارب الطلاب ─────────────

export const addExperienceDraft = (branchId, date, text) => db.run(sql`
  INSERT INTO experiences (branch_id, exam_date, text) VALUES (${branchId}, ${date}, ${text})`);
export const experienceDraft = (branchId, date) => db.all(sql`
  SELECT id, text FROM experiences WHERE branch_id = ${branchId} AND exam_date = ${date} AND saved_at IS NULL ORDER BY id`);
export const clearExperienceDrafts = () => db.run(sql`DELETE FROM experiences WHERE saved_at IS NULL`);
/** عدة رسائل كتبها الأدمن تصبح تجربة واحدة. يعيد false إذا لم توجد مسودة. */
export async function saveExperience(branchId, date) {
  const parts = await experienceDraft(branchId, date);
  if (!parts.length) return false;
  await db.run(sql`UPDATE experiences SET text = ${parts.map((p) => p.text).join('\n')}, saved_at = unixepoch()
    WHERE id = ${parts[0].id} AND saved_at IS NULL`);
  await clearExperienceDrafts();
  return true;
}
export const experiencesOf = (branchId, date) => db.all(sql`
  SELECT * FROM experiences WHERE branch_id = ${branchId} AND exam_date = ${date} AND saved_at IS NOT NULL ORDER BY id`);
export const getExperience = (id) => db.get(sql`SELECT * FROM experiences WHERE id = ${id} AND saved_at IS NOT NULL`);
export const deleteExperience = async (id) => (await db.run(sql`DELETE FROM experiences WHERE id = ${id}`)).rowsAffected > 0;
/** كل موعد له تجارب محفوظة، الأحدث أولاً. */
export const experienceIndex = () => db.all(sql`
  SELECT x.branch_id, x.exam_date, b.country, b.city, count(*) AS n FROM experiences x JOIN branches b ON b.id = x.branch_id
  WHERE x.saved_at IS NOT NULL GROUP BY x.branch_id, x.exam_date ORDER BY x.exam_date DESC`);
export const branchDates = (branchId) => db.all(sql`
  SELECT exam_date, status FROM exams WHERE branch_id = ${branchId} AND status IN ('active', 'done') ORDER BY exam_date`);
export const exportExperiences = () => db.all(sql`
  SELECT x.*, b.country, b.city FROM experiences x JOIN branches b ON b.id = x.branch_id
  WHERE x.saved_at IS NOT NULL ORDER BY x.exam_date, x.id`);

// ───────────── مواعيد مقترحة من الصور ─────────────

export const findProposal = (branchId, date) => db.get(sql`
  SELECT id, status FROM proposals WHERE branch_id = ${branchId} AND exam_date = ${date}`);
export const addProposals = (list) => db.run(sql`INSERT INTO proposals (branch_id, exam_date)
  SELECT value ->> 'branchId', value ->> 'date' FROM json_each(${JSON.stringify(list)}) WHERE true
  ON CONFLICT (branch_id, exam_date) DO NOTHING`);
export const getProposal = (id) => db.get(sql`
  SELECT p.*, b.country, b.city FROM proposals p JOIN branches b ON b.id = p.branch_id WHERE p.id = ${id}`);
/** بانتظار الموافقة، مرتبة حسب الفرع ثم التاريخ. total: عددها الكلي. */
export const pendingProposals = (today, limit = 1) => db.all(sql`
  SELECT p.*, b.country, b.city, count(*) OVER () AS total FROM proposals p JOIN branches b ON b.id = p.branch_id
  WHERE p.status = 'pending' AND p.exam_date >= ${today} ORDER BY b.country, b.city, p.exam_date LIMIT ${limit}`);
export const decideProposal = (id, status) => db.run(sql`
  UPDATE proposals SET status = ${status}, decided_at = unixepoch() WHERE id = ${id}`);

export const deleteInquiry = (id) => db.run(sql`DELETE FROM inquiries WHERE id = ${id}`);

/** كل الاستفسارات، الأحدث أولاً. n: رقم متسلسل من 1 حسب وقت أول استفسار. request_status فارغ = استفسر ولم يسجل هذا الموعد. */
export const listInquiries = (limit = 5000) => db.all(sql`
  SELECT i.*, (SELECT count(*) FROM inquiries o WHERE o.id <= i.id) AS n,
    s.username, s.first_name, s.email, b.country, b.city, e.status AS exam_status, e.confirmed_at,
    (SELECT r.status FROM requests r LEFT JOIN exams x ON x.id = r.exam_id
      WHERE r.student_id = i.student_id AND r.kind = 'new' AND r.status <> 'draft'
        AND (r.exam_date = i.exam_date OR x.exam_date = i.exam_date)
        AND (x.branch_id = i.branch_id OR (r.country = b.country AND r.city = b.city))
      ORDER BY r.id DESC LIMIT 1) AS request_status
  FROM inquiries i JOIN students s ON s.tg_id = i.student_id JOIN branches b ON b.id = i.branch_id
  LEFT JOIN exams e ON e.branch_id = i.branch_id AND e.exam_date = i.exam_date
  ORDER BY i.last_at DESC, i.id DESC LIMIT ${limit}`);

// ───────────── التصدير ─────────────

export const exportRequests = () => db.all(sql`
  SELECT r.*, s.first_name, s.username, s.email, COALESCE(b.country, r.country) AS real_country,
    COALESCE(b.city, r.city) AS real_city, e.exam_date AS current_exam_date, e.status AS exam_status,
    (SELECT count(*) FROM proofs p WHERE p.request_id = r.id) AS proofs
  FROM requests r JOIN students s ON s.tg_id = r.student_id
  LEFT JOIN exams e ON e.id = r.exam_id LEFT JOIN branches b ON b.id = e.branch_id
  WHERE r.status <> 'draft' ORDER BY r.submitted_at, r.id`);
export const exportExams = () => db.all(sql`
  SELECT e.*, b.country, b.city,
    (SELECT count(DISTINCT r.student_id) FROM requests r
      WHERE r.exam_id = e.id AND r.kind = 'new' AND r.status = 'approved') AS students,
    (SELECT min(r.decided_at) FROM requests r
      WHERE r.exam_id = e.id AND r.kind = 'new' AND r.status = 'approved') AS student_confirmed_at
  FROM exams e JOIN branches b ON b.id = e.branch_id ORDER BY e.exam_date, e.id`);
