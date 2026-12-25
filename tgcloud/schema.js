// قاعدة بيانات البوت (SQLite داخل تيليجرام). بعد أي تعديل هنا: npx tgcloud push ثم npx tgcloud migrate
import { table, integer, text, index, unique, sql } from 'sdk/db';

const createdAt = () => integer('created_at').notNull().default(sql`(unixepoch())`);

// الطلاب: السجل يبقى محفوظاً حتى لو حذف الطالب المحادثة
export const students = table('students', {
  tgId:      integer('tg_id').primaryKey(),
  username:  text('username'),
  firstName: text('first_name'),
  email:     text('email'),
  lang:      text('lang'),                          // ar / de، فارغ = لم يختر بعد
  state:     text('state').notNull().default(''),   // الخطوة: email / branch / date / proof / ask:<فرع>
  draftId:   integer('draft_id'),                   // الطلب الذي يعبئه الآن
  createdAt: createdAt(),
  updatedAt: integer('updated_at'),
});

export const branches = table('branches', {
  id:      integer('id').primaryKey({ autoIncrement: true }),
  key:     text('key').notNull().unique(),          // اسم موحد حتى لا يتكرر "أربيل" و"اربيل"
  country: text('country').notNull(),
  city:    text('city').notNull(),
  countryDe: text('country_de'),                    // الاسم الألماني. إذا كان فارغاً يظهر الاسم العربي
  cityDe:    text('city_de'),
  active:  integer('active').notNull().default(1),
});

// موعد حقيقي واحد لكل فرع + تاريخ، مهما كان عدد الطلاب
export const exams = table('exams', {
  id:        integer('id').primaryKey({ autoIncrement: true }),
  branchId:  integer('branch_id').notNull(),
  examDate:  text('exam_date').notNull(),           // YYYY-MM-DD
  status:    text('status').notNull().default('active'), // active / done / postponed / cancelled
  confirmedAt: integer('confirmed_at'),            // فارغ = أضافه الأدمن ولم يثبته أي طالب بدليل بعد
  adminConfirmed: integer('admin_confirmed'),      // متى أكده الأدمن بنفسه. لا يتغير بحذف طلب طالب
  awaitingAt: integer('awaiting_at'),              // انتهى الامتحان، وننتظر تجربة الطالب قبل الإغلاق
  doneAt:    integer('done_at'),
  createdAt: createdAt(),
}, (t) => ({
  uq:    unique('uq_exams_branch_date').on(t.branchId, t.examDate),
  queue: index('idx_exams_queue').on(t.status, t.examDate),
}));

export const requests = table('requests', {
  id:           integer('id').primaryKey({ autoIncrement: true }),
  studentId:    integer('student_id').notNull(),
  kind:         text('kind').notNull(),             // new / postpone / cancel
  status:       text('status').notNull().default('draft'), // draft / pending / approved / rejected
  country:      text('country'),
  city:         text('city'),
  examDate:     text('exam_date'),                  // new: تاريخ الامتحان، postpone: التاريخ الجديد
  examId:       integer('exam_id'),
  movedFrom:    integer('moved_from'),              // الموعد السابق إذا أجّله المعهد
  rejectReason: text('reject_reason'),
  createdAt:    createdAt(),
  submittedAt:  integer('submitted_at'),
  decidedAt:    integer('decided_at'),
  followupAt:   integer('followup_at'),             // متى طلبنا تجربة الطالب
}, (t) => ({
  byStatus:  index('idx_requests_status').on(t.status, t.submittedAt),
  byExam:    index('idx_requests_exam').on(t.examId),
  byStudent: index('idx_requests_student').on(t.studentId),
}));

export const proofs = table('proofs', {
  id:        integer('id').primaryKey({ autoIncrement: true }),
  requestId: integer('request_id').notNull(),
  kind:      text('kind').notNull(),                // document / photo
  fileId:    text('file_id').notNull(),             // الملف نفسه محفوظ على خوادم تيليجرام
  fileName:  text('file_name').notNull(),
  sha256:    text('sha256').notNull(),              // لكشف نفس الملف عند أكثر من طالب
  createdAt: createdAt(),
}, (t) => ({
  byRequest: index('idx_proofs_request').on(t.requestId),
  bySha:     index('idx_proofs_sha').on(t.sha256),
}));

// استفسارات الطلاب عن موعد: صف واحد لكل طالب + فرع + تاريخ
export const inquiries = table('inquiries', {
  id:        integer('id').primaryKey({ autoIncrement: true }),
  studentId: integer('student_id').notNull(),
  branchId:  integer('branch_id').notNull(),
  examDate:  text('exam_date').notNull(),
  times:     integer('times').notNull().default(1),
  lastAt:    integer('last_at').notNull(),
  remindedAt: integer('reminded_at'),              // ذكّرناه أن يسجل موعده (مرة واحدة)
  createdAt: createdAt(),
}, (t) => ({
  uq:   unique('uq_inquiries').on(t.studentId, t.branchId, t.examDate),
  last: index('idx_inquiries_last').on(t.lastAt),
}));

// تجارب الطلاب التي يكتبها الأدمن. مرتبطة بالفرع والتاريخ مباشرة، فتبقى حتى لو حُذف الموعد
export const experiences = table('experiences', {
  id:        integer('id').primaryKey({ autoIncrement: true }),
  branchId:  integer('branch_id').notNull(),
  examDate:  text('exam_date').notNull(),
  text:      text('text').notNull(),
  savedAt:   integer('saved_at'),                  // فارغ = مسودة لم يُضغط لها حفظ بعد
  createdAt: createdAt(),
}, (t) => ({
  byExam: index('idx_experiences_exam').on(t.branchId, t.examDate),
}));

// مواعيد قُرئت من صور مواقع Goethe وتنتظر موافقة الأدمن على كل واحد
export const proposals = table('proposals', {
  id:        integer('id').primaryKey({ autoIncrement: true }),
  branchId:  integer('branch_id').notNull(),
  examDate:  text('exam_date').notNull(),
  status:    text('status').notNull().default('pending'), // pending / added / declined
  createdAt: createdAt(),
  decidedAt: integer('decided_at'),
}, (t) => ({
  uq: unique('uq_proposals').on(t.branchId, t.examDate),
}));
