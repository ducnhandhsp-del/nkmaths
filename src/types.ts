export type Screen =
  | 'overview'
  | 'operations'
  | 'scores'
  | 'training'
  | 'finance'
  | 'reports'
  | 'settings'
  | 'online-exam';

export type TrainingSub = 'students' | 'classes' | 'teachers';
export type FinanceSub = 'ledger' | 'debt' | 'expense';
export type OperationsSub = 'schedule' | 'lessons' | 'attendance' | 'rental';
export type ReportsSub = 'training' | 'operations' | 'finance';

export type ScoresSub = 'assessments' | 'gradebook' | 'insights';
export type AssessmentStatus = 'draft' | 'entering' | 'finalized' | 'voided';
export type ScoreEntryStatus = 'scored' | 'absent' | 'exempt';

export interface Assessment {
  id: string;
  name: string;
  classId: string;
  lessonId?: string;
  date: string;
  type: string;
  topic: string;
  maxScore: number;
  weight: number;
  teacherId?: string;
  status: AssessmentStatus;
  note: string;
  createdAt?: string;
  updatedAt?: string;
  sourceType?: 'manual' | 'homework';
  sourceId?: string;
  submissionId?: string;
}

export interface ScoreEntry {
  id: string;
  assessmentId: string;
  studentId: string;
  score: number | null;
  status: ScoreEntryStatus;
  comment: string;
  createdAt?: string;
  updatedAt?: string;
}

export type RentalBookingStatus = 'confirmed' | 'completed' | 'absent' | 'cancelled';
export type RentalPaymentStatus = 'unpaid' | 'deposit' | 'paid' | 'refunded';
export type RentalTransactionType = 'collection' | 'refund';

export interface RentalBooking {
  id: string;
  seriesId: string;
  logicalScheduleId?: string;
  slotId?: string;
  monthlyPeriodId?: string;
  sessionType?: 'scheduled' | 'rescheduled' | 'makeup';
  originalSessionId?: string;
  customerId: string;
  name: string;
  renterName: string;
  renterPhone: string;
  roomName: string;
  date: string;
  startTime: string;
  endTime: string;
  airConditioning: boolean;
  amount: number;
  status: RentalBookingStatus;
  note: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface RentalPayment {
  id: string;
  version?: number;
  receiptNumber?: string;
  slotId?: string;
  bookingId: string;
  cycleId?: string;
  monthlyPeriodId?: string;
  date: string;
  amount: number;
  transactionType: RentalTransactionType;
  method: 'cash' | 'bank';
  note: string;
  createdAt?: string;
  createdBy?: string;
}

export interface RentalCycle {
  id: string;
  logicalScheduleId: string;
  name: string;
  renterName: string;
  startDate: string;
  endDate: string;
  cycleSessions: number;
  scheduledSessions: number;
  unitPrice: number;
  due: number;
  status: string;
  note: string;
}

export interface RentalMonthlyPeriod {
  id: string;
  version?: number;
  slotId: string;
  name: string;
  startDate: string;
  endDate: string;
  plannedSessions: number;
  completedSessions: number;
  absentSessions: number;
  makeupSessions: number;
  unitPrice: number;
  estimate: number;
  due: number;
  paid: number;
  balance: number;
  status: string;
  monthKey: string;
  lastSessionDate: string;
}

export interface RentalSlot {
  id: string;
  version?: number;
  name: string;
  customerId: string;
  renterName: string;
  renterPhone: string;
  roomName: string;
  startDate: string;
  endDate: string;
  weeklyRule: string;
  weeklySessions: number;
  unitPrice: number;
  status: 'active' | 'paused' | 'ended';
  note: string;
}

export interface RentalCustomer {
  id: string;
  name: string;
  phone: string;
  status: 'active' | 'inactive';
  note: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface RentalSeries {
  id: string;
  name: string;
  customerId: string;
  roomName: string;
  startDate: string;
  endDate: string;
  repeatRule: string;
  status: 'active' | 'cancelled';
  note: string;
}

export interface RentalPricePlan {
  id: string;
  name: string;
  amount: number;
  durationMinutes: number;
  airConditioning: boolean;
  status: 'active' | 'inactive';
  order: number;
  note: string;
}

export interface Student {
  tuitionReview?: { version: number; status?: string; snapshotKey: string; checkedBy?: string; checkedByName?: string; checkedAt?: string; valid: boolean; eligible: boolean };
  id:            string;
  name:          string;
  dob:           string;
  branch:        string;
  grade:         string;
  school:        string;
  teacher:       string;
  parentName:    string;
  parentPhone:   string;
  studentPhone:  string;
  address:       string;
  academicLevel: string;
  goal:          string;
  supportNeeded: string;
  notes?:        string;
  facebookUrl?:  string;
  classId:       string;
  startDate:     string;
  endDate:       string;
  status:        string;
  createdAt?:     string;
  updatedAt?:     string;
  version?:       number;
}

export interface Payment {
  id:          string;
  date:        string;
  docNum:      string;
  description: string;
  studentId:   string;
  studentName: string;
  payer:       string;
  collector?:  string;
  method:      string;
  amount:      number;
  note:        string;
  thangHP?:    number;
  namHP?:      number;
  maLop?:      string;
  teacherId?:   string;
  tuitionCycleId?: string;
  tuitionCycleOrdinal?: number;
  tuitionPeriodId?: string;
  effectiveTuitionCycleId?: string;
  effectiveTuitionCycleOrdinal?: number;
  feeAdjustmentAmount?: number;
  refundedAmount?: number;
  adjustmentCount?: number;
  templateVersion?: string;
  documentSnapshot?: Record<string, any>;
  status?:       'draft' | 'confirmed' | 'voided';
  createdBy?:    string;
  createdAt?:   string;
  updatedAt?:   string;
  version?:     number;
}

export interface TuitionAgreementRecord {
  rateScope?: 'class' | 'student';
  rateSource?: string;
  classId?: string;
  id: string;
  studentId: string;
  enrollmentId?: string;
  amount: number;
  label: string;
  effectiveFrom: string;
  effectiveUntil?: string;
  anchorDay: number;
  status: 'active' | 'closed';
  version: number;
}

export interface TuitionPeriodRecord {
  id: string;
  studentId: string;
  agreementId: string;
  periodStart: string;
  periodEndExclusive: string;
  tuitionMonth?: number;
  tuitionYear?: number;
  dueDate: string;
  amountDue: number;
  originalAmountDue?: number;
  adjustmentTotal?: number;
  adjustmentReason?: string;
  adjustments?: Array<{ amountDelta: number; effectiveDate: string; status?: string; reason?: string }>;
  legacyCycleOverride?: { cycleId?: string; ordinal?: number; amount?: number; source?: string };
  legacyMetadata?: Array<{ month?: number; year?: number; paymentId?: string; amount?: number; priority?: string }>;
  amountPaid: number;
  refundedAmount: number;
  balance: number;
  status: 'upcoming' | 'unpaid' | 'partial' | 'paid' | 'overdue' | 'waived' | 'cancelled' | 'reviewRequired';
  classId?: string;
  className?: string;
  version: number;
  createdAt?: string;
  updatedAt?: string;
}

export type TechnicalIssueTarget =
  | { type: 'student'; id: string }
  | { type: 'payment'; id: string; view?: 'detail' | 'preview' }
  | { type: 'class'; id: string }
  | { type: 'lesson'; id: string }
  | { type: 'finance-student'; id: string }
  | { type: 'screen'; screen: Screen; sub?: string };

export interface Expense {
  note?: string;
  method?: string;
  id:          string;
  date:        string;
  docNum:      string;
  description: string;
  category:    string;
  amount:      number;
  spender:     string;
  sourceType?: 'expense' | 'tuition_refund' | 'tuition_refund_reversal';
  linkedPaymentId?: string;
  status?:      'draft' | 'confirmed' | 'voided';
  createdBy?:   string;
  createdAt?:   string;
  updatedAt?:   string;
  version?:     number;
  templateVersion?: string;
  documentSnapshot?: Record<string, any>;
}

export interface FinanceAdjustment {
  id: string;
  adjustmentNumber: string;
  type: 'cycle_transfer' | 'fee_adjustment' | 'refund' | 'reversal';
  originalType?: 'cycle_transfer' | 'fee_adjustment' | 'refund';
  reversesAdjustmentId?: string;
  paymentId: string;
  studentId: string;
  sourceCycleId: string;
  targetCycleId?: string;
  amount: number;
  signedAmount: number;
  effectiveDate: string;
  reason: string;
  status: 'confirmed';
  createdBy?: string;
  createdAt?: string;
}

export interface FinanceReconciliationSummary {
  id: string;
  status: 'balanced' | 'issues_found';
  issueCount: number;
  checkedPaymentCount: number;
  checkedCycleCount: number;
  checkedAccountCount: number;
  criticalCount?: number;
  highCount?: number;
  warningCount?: number;
  issues?: Array<FinanceReconciliationIssue>;
  createdAt?: string;
  createdBy?: string;
  reconciledAt?: string;
}

export interface FinanceReconciliationIssue {
  code: string;
  severity: 'critical' | 'high' | 'warning' | string;
  paymentId?: string;
  studentId?: string;
  effectiveCycleId?: string;
  adjustmentId?: string;
  [key: string]: unknown;
}

export interface TeachingLog {
  id?:             string;
  version?:        number;
  maBuoi?:        string;
  scheduleOccurrenceId?: string;
  shiftId?:         string;
  startAt?:         string;
  attendanceState?: 'complete' | 'missing' | 'unavailable' | 'legacy_missing';
  attendanceStateReason?: string;
  rawDate:         string;
  date:            string;
  originalDate:    string;
  originalClassId: string;
  originalCaDay:   string;
  classId:         string;
  content:         string;
  homework:        string;
  teacherNote:     string;
  teacherName:     string;
  maGV?:           string;
  caDay:           string;
  lessonType?:     string;
  LoaiBuoiHoc?:    string;
  present:         number;
  absent:          number;
  late:            number;
  excused?:        number;
  attendanceList:  AttendanceEntry[];
  createdAt?:      string;
  updatedAt?:      string;
}

export interface AttendanceEntry {
  maHS?:      string;
  'Mã HS'?:   string;
  tenHS?:     string;
  trangThai?: string;
  ghiChu?:    string;
  loaiDiemDanh?: 'regular' | 'extra' | string;
  LoaiDiemDanh?: 'regular' | 'extra' | string;
  attendanceType?: 'regular' | 'extra' | string;
  'Trạng thái'?: string;
  'Ghi chú'?:    string;
}

export interface ChartDataPoint {
  month: string;
  Thu:   number;
  Chi:   number;
}

export interface SummaryData {
  totalRevenue: number;
  totalExpense: number;
  chart:        ChartDataPoint[];
}

export interface CoreIntegritySummary {
  counts: {
    duplicateLessonGroups: number;
    overlappingEnrollments: number;
    inactiveOpenEnrollments: number;
  };
  knownStudentIds?: string[];
  financeReconciliation?: FinanceReconciliationSummary;
}

export interface CacheMeta {
  cachedAt: string;
  source:   'gas' | 'firebase' | 'shadow' | 'cache';
  version:  number;
}

export type DataSyncState = 'idle' | 'syncing' | 'fresh' | 'cache' | 'error';

export interface DeleteTarget {
  type: 'student' | 'payment' | 'expense' | 'lead' | 'teacher' | 'class' | 'material';
  id:   string;
  name: string;
  reason?: string;
  expectedVersion?: number;
  lifecycle?: 'class-close' | 'teacher-stop';
  replacement?: boolean;
}

export interface Teacher {
  id:             string;
  name:           string;
  phone:          string;
  email:          string;
  gender?:        'male' | 'female' | 'other';
  dob?:           string;
  address?:       string;
  idNumber?:      string;
  specialization: string;
  qualification:  string;
  experience?:    number;
  baseSalary?:    number;
  hourlyRate?:    number;
  allowance?:     number;
  status:         'active' | 'inactive' | 'onleave' | string;
  classes:        string[];
  schedule?:      any;
  notes?:         string;
  createdAt:      string;
  updatedAt?:     string;
  version?:       number;
}

export interface LeaveRequest {
  id:          string;
  studentId:   string;
  studentName: string;
  classId:     string;
  date:        string;
  reason:      string;
  status:      'pending' | 'approved' | 'rejected';
  approvedBy?: string;
  approvedAt?: string;
  createdAt:   string;
  version?:    number;
}

export interface Material {
  id:             string;
  name:           string;
  type:           'lesson' | 'exercise' | 'exam' | 'document' | 'image' | 'video' | 'other';
  url:            string;
  fileSize?:      number;
  mimeType?:      string;
  grade?:         string;
  classId?:       string;
  subject:        'Toán' | 'Lý' | 'Hóa' | 'Tổng hợp';
  description?:   string;
  tags:           string[];
  uploadedBy:     string;
  uploadedAt:     string;
  downloadCount?: number;
}

export interface Lead {
  id:               string;
  name:             string;
  phone:            string;
  email?:           string;
  grade?:           string;
  source:           'Facebook' | 'Zalo' | 'Giới thiệu' | 'Website' | 'Khác';
  status:           'new' | 'contacted' | 'appointment' | 'registered' | 'lost';
  notes?:           string;
  appointmentDate?: string;
  createdAt:        string;
}

export interface ClassRecord {
  tuitionRateSchedule?: { amount: number; effectiveFrom: string };
  MaLop:         string;
  'Mã Lớp':    string;
  'Tên Lớp'?:  string;
  'Giáo viên'?: string;
  'Cơ sở'?:    string;
  'Khối'?:     string;
  'Buổi 1'?:   string;
  'Buổi 2'?:   string;
  'Buổi 3'?:   string;
  MaGV?:         string;
  GiaoVien?:     string;
  teacherId?:    string;
  [key: string]: string | number | undefined | { amount: number; effectiveFrom: string };
}
