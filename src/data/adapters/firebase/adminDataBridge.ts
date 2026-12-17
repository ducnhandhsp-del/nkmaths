import { olderLesson, loadLessonWindow, validAttendanceCounts } from './attendanceWindow';
import type { RefreshRun } from './coreRefresh';
import type { Firestore } from 'firebase/firestore';
import { getAdminFirestore } from '../../../firebase/firestore';
import { initializeFirebaseAppCheck } from '../../../firebase/appCheck';
import { readFirebaseClientConfig, type FirebaseClientConfig } from '../../../firebase/config';
import { normalizeClassCode } from '../../../helpers';
import reviewState from '../../../../functions/src/finance/tuitionReviewState';
const { tuitionReviewSnapshot, tuitionReviewIsValid, hasConfirmedTuitionDebt } = reviewState;

type Row = Record<string, any>;
export type FirebaseAppSettings = Row & { id: 'app'; version: number };
export type FirebaseAdminCoreSnapshot = {
  ok: true;
  source: 'firebase';
  contractVersion: 'admin-read-v2';
  hs: Row[];
  tv: Row[];
  uCls: Row[];
  logs: Row[];
  history?: { month: number; count: number; load: (ids?: ReadonlySet<string>) => Promise<Row[]> };
  py: Row[];
  ex: Row[];
  fa: Row[];
  tuitionAgreements: Row[];
  tuitionPeriods: Row[];
  leaveRequests: Row[];
  monthlySummaries: Row[];
  appSettings: FirebaseAppSettings | null;
  integrity: Record<string, unknown>;
};
export type FirebaseAdminScoresSnapshot = {
  ok: true;
  source: 'firebase';
  contractVersion: 'scores-v2';
  assessments: Row[];
  scores: Row[];
  enrollments: Row[];
  rosters: Record<string, string[]>;
  versions: Record<string, string>;
};

const PAGE_SIZES: Record<string, number> = {
  rentalSlots: 20,
  rentalRules: 20,
  rentalPeriods: 50,
  rentalMonthlySummaries: 50,
  rentalPricePlans: 10,
};
const DEFAULT_PAGE_SIZE = 100;

export const toPlain = (value: any): any => {
  if (value && typeof value.toDate === 'function') return value.toDate().toISOString();
  if (Array.isArray(value)) return value.map(toPlain);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, toPlain(item)]));
  }
  return value;
};

/**
 * Reads a complete collection in bounded pages. Every query carries an explicit
 * limit so it also satisfies the Firestore Rules list-query contract.
 */
export async function readCollectionPages(
  db: Firestore,
  collectionPath: string,
  requestedPageSize = PAGE_SIZES[collectionPath.split('/').at(-1) || ''] || DEFAULT_PAGE_SIZE,
  run?: Pick<RefreshRun, 'page'>,
): Promise<Row[]> {
  const { collection, documentId, getDocs, getDocsFromServer, limit, orderBy, query, startAfter } = await import('firebase/firestore');
  const pageSize = Math.max(1, Math.min(DEFAULT_PAGE_SIZE, requestedPageSize));
  const result: Row[] = [];
  let cursor: any | undefined;

  while (true) {
    const constraints = [orderBy(documentId()), ...(cursor ? [startAfter(cursor)] : []), limit(pageSize)];
    const snapshot = await (run ? getDocsFromServer : getDocs)(query(collection(db, collectionPath), ...constraints));
    run?.page(snapshot.size, snapshot.metadata.fromCache);
    result.push(...snapshot.docs.map(item => ({ id: item.id, ...toPlain(item.data()) })));
    if (snapshot.size < pageSize) break;
    cursor = snapshot.docs.at(-1);
    if (!cursor) break;
  }
  return result;
}

async function rows(collectionName: string, config: FirebaseClientConfig, pageSize?: number): Promise<Row[]> {
  return readCollectionPages(await getAdminFirestore(config), collectionName, pageSize);
}

async function readAppSettings(db: Firestore, run?: RefreshRun): Promise<FirebaseAppSettings | null> {
  const { doc, getDoc, getDocFromServer } = await import('firebase/firestore');
  const snapshot = await (run ? getDocFromServer : getDoc)(doc(db, 'settings/app'));
  run?.page(Number(snapshot.exists()), snapshot.metadata.fromCache);
  if (!snapshot.exists()) return null;
  const data = toPlain(snapshot.data());
  return { id: 'app', ...data, version: Number(data.version || 0) };
}

const weekday = (value: number) => value === 7 ? 'CN' : `T${value + 1}`;
const clock = (value: unknown) => String(value || '').replace(/^0/, '').replace(':00', 'h').replace(':', 'h');
export const firebaseClassScheduleLabel = (item: Row) => `${weekday(Number(item.weekday))} ${clock(item.startTime)}`;
const attendanceLabel = (status: unknown) => status === 'present' ? 'Có mặt' : status === 'absent' ? 'Vắng' : 'Có phép';

export function mapFirebaseStudent(item: Row, classTeachers: Map<string, string>): Row {
  return {
    id: item.id,
    name: item.name || '',
    dob: item.dob || '',
    branch: item.branch || '',
    grade: item.grade || '',
    school: item.school || '',
    parentName: item.parentName || '',
    parentPhone: String(item.parentPhone || ''),
    studentPhone: String(item.studentPhone || ''),
    address: item.address || '',
    academicLevel: item.mathLevel || item.academicLevel || '',
    goal: item.goal || '',
    classId: item.currentClassId || '',
    teacher: classTeachers.get(String(item.currentClassId || '')) || '',
    startDate: item.startDate || '',
    endDate: item.endDate || '',
    status: item.status || 'active',
    supportNeeded: item.supportNeeds || item.supportNeeded || '',
    notes: item.note || item.notes || '',
    facebookUrl: item.facebookUrl || '',
    version: Number(item.version || 0),
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

export function mapFirebasePayment(item: Row): Row {
  return {
    id: item.id,
    MaPhieuThu: item.receiptNumber || item.id,
    MaHS: item.studentId || '',
    MaLop: item.classId || '',
    teacherId: item.teacherId || '',
    tuitionCycleId: item.tuitionCycleId || '',
    tuitionCycleOrdinal: Number(item.tuitionCycleOrdinal || 0),
    tuitionPeriodId: item.tuitionPeriodId || '',
    NgayThu: item.paidDate || '',
    SoTien: Number(item.amount || 0),
    HinhThuc: item.method || '',
    NguoiNop: item.payerName || '',
    NguoiThu: item.collectorName ?? item.documentSnapshot?.collectorName ?? '',
    DienGiai: item.description || item.content || '',
    GhiChu: item.note || '',
    ThangHP: item.tuitionMonth || 0,
    NamHP: item.tuitionYear || 0,
    status: item.status,
    templateVersion: item.templateVersion || '',
    documentSnapshot: item.documentSnapshot || null,
    createdBy: item.createdBy || '',
    version: Number(item.version || 0),
    CreatedAt: item.createdAt,
    UpdatedAt: item.updatedAt,
  };
}

export function mapFirebaseExpense(item: Row): Row {
  return {
    method: item.method ?? item.documentSnapshot?.method ?? '',
    id: item.id,
    MaPhieuChi: item.voucherNumber || item.id,
    NgayChi: item.expenseDate || '',
    SoTien: Number(item.amount || 0),
    HangMuc: item.category || '',
    NoiDung: item.description || item.content || '',
    NguoiChi: item.spender || item.spenderName || '',
    GhiChu: item.note || '',
    status: item.status,
    templateVersion: item.templateVersion || '',
    documentSnapshot: item.documentSnapshot || null,
    createdBy: item.createdBy || '',
    version: Number(item.version || 0),
    CreatedAt: item.createdAt,
    UpdatedAt: item.updatedAt,
  };
}

export function mapFirebaseFinanceAdjustment(item: Row): Row {
  return {
    id: item.id,
    adjustmentNumber: item.adjustmentNumber || item.id,
    type: item.type || '',
    originalType: item.originalType || '',
    reversesAdjustmentId: item.reversesAdjustmentId || '',
    paymentId: item.paymentId || '',
    studentId: item.studentId || '',
    sourceCycleId: item.sourceCycleId || '',
    targetCycleId: item.targetCycleId || '',
    amount: Number(item.amount || 0),
    signedAmount: Number(item.signedAmount || 0),
    effectiveDate: item.effectiveDate || '',
    reason: item.reason || '',
    status: item.status || 'confirmed',
    createdBy: item.createdBy || '',
    createdAt: item.createdAt,
  };
}

export async function loadFirebaseAdminCore(
  config: FirebaseClientConfig = readFirebaseClientConfig(),
  run?: RefreshRun,
  month?: number,
): Promise<FirebaseAdminCoreSnapshot> {
  await initializeFirebaseAppCheck('admin', config);
  const db = await getAdminFirestore(config);
  const read = (path: string, size?: number) => readCollectionPages(db, path, size, run);
  const studentsRead = read('students');
  const periodsRead = studentsRead.then(rows => Promise.all(rows.map(async student => {
    const periods = await read(`tuitionAccounts/${student.id}/periods`, 100);
    return Promise.all(periods.map(async (item: Row) => {
      const fetchHistory = () => read(`tuitionAccounts/${student.id}/periods/${item.id}/adjustments`, 100);
      const adjustments = run ? await run.history.load(student.id, item, fetchHistory) : await fetchHistory();
      return { ...item, studentId: item.studentId || student.id, adjustments };
    }));
  })));
  // Start independent child reads as soon as their own parents arrive.
  const lessonsRead = read('lessonSessions');
  const initialRead = lessonsRead.then(async lessons => {
    const initial = new Map<Row, Row[]>();
    await Promise.all(lessons.map(async lesson => {
      if (lesson.status === 'voided' || (month !== undefined && olderLesson(lesson.businessDate, month) && !run?.hasCached(lesson))) return;
      const fetchRows = () => read(`lessonSessions/${lesson.id}/attendance`);
      initial.set(lesson, run ? await run.attendance(lesson, fetchRows) : await fetchRows());
    }));
    return initial;
  });
  const [studentDocs, teacherDocs, classDocs, lessonDocs, paymentDocs, expenseDocs, adjustmentDocs, reconciliationDocs, tuitionSnapshots, leaveDocs, monthlySummaries, appSettings, agreementDocs, accountDocs, tuitionPeriodGroups, initialAttendance] =
    await Promise.all([
      studentsRead,
      read('teachers'),
      read('classes'),
      lessonsRead,
      read('payments'),
      read('expenses'),
      read('financeAdjustments'),
      read('financeReconciliations', 20),
      read('tuitionMonthlySnapshots', 50),
      read('leaveRequests'),
      read('monthlySummaries', 50),
      readAppSettings(db, run),
      read('tuitionAgreements'),
      read('tuitionAccounts'),
      periodsRead,
      initialRead,
    ]);

  const tuitionPeriods: Row[] = tuitionPeriodGroups.flat();

  const teacherNames = new Map(teacherDocs.map(item => [item.id, String(item.name || '')]));
  const classes = classDocs.map(item => {
    const schedule = Array.isArray(item.schedule) ? item.schedule : [];
    return {
      id: item.id,
      MaLop: item.classCode || item.id,
      TenLop: item.name || item.classCode || item.id,
      Khoi: item.grade || '',
      CoSo: item.branch || '',
      MaGV: item.teacherId || '',
      teacherId: item.teacherId || '',
      GiaoVien: teacherNames.get(String(item.teacherId || '')) || '',
      HocPhiMacDinh: Number(item.defaultTuition || 0),
      tuitionRateSchedule: item.tuitionRateSchedule,
      Buoi1: schedule[0] ? firebaseClassScheduleLabel(schedule[0]) : '',
      Buoi2: schedule[1] ? firebaseClassScheduleLabel(schedule[1]) : '',
      Buoi3: schedule[2] ? firebaseClassScheduleLabel(schedule[2]) : '',
      schedule,
      schoolYear: item.schoolYear,
      startDate: item.startDate,
      endDate: item.endDate,
      note: item.note,
      status: item.status || 'active',
      version: Number(item.version || 0),
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    };
  });
  const classTeachers = new Map(classes.map(item => [normalizeClassCode(item), String(item.GiaoVien)]));
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const students = studentDocs
    .filter(item => item.legacyTombstone !== true)
    .map((item): Row => {
      const periods = tuitionPeriods.filter(period => period.studentId === item.id);
      const agreements = agreementDocs.filter(agreement => agreement.studentId === item.id);
      const receipts = paymentDocs.filter(payment => payment.studentId === item.id);
      const snapshotKey = tuitionReviewSnapshot(item, periods, agreements, receipts);
      const review = accountDocs.find(account => account.id === item.id)?.review;
      return { ...mapFirebaseStudent(item, classTeachers), tuitionReview: { ...review, version: Number(review?.version || 1), snapshotKey,
        valid: tuitionReviewIsValid(review, snapshotKey, periods, today), eligible: !hasConfirmedTuitionDebt(periods, today) } };
    });
  const studentNames = new Map(students.map(item => [String(item.id), String(item.name || '')]));

  const historyCounts = { pages: 0, serverDocs: 0 };
  const { logs, history } = await loadLessonWindow(lessonDocs, async (lesson, phase) => {
    const path = `lessonSessions/${lesson.id}/attendance`;
    const fetchAttendance = async () => await readCollectionPages(db, path, undefined, {
      page(size) { historyCounts.pages++; historyCounts.serverDocs += size; },
    });
    const attendance = phase === 'header' ? [] : phase === 'initial' ? initialAttendance.get(lesson)!
      : run ? await run.attendance(lesson, fetchAttendance) : await fetchAttendance();
    const attendanceList = attendance.map(item => ({
      maHS: item.studentId || item.id,
      tenHS: studentNames.get(String(item.studentId || item.id)) || '',
      trangThai: attendanceLabel(item.status),
      ghiChu: item.note || '',
      attendanceType: item.attendanceType || 'regular',
      version: Number(item.version || 0),
    }));
    return {
      id: lesson.id,
      maBuoi: lesson.id,
      scheduleOccurrenceId: lesson.scheduleOccurrenceId || '',
      shiftId: lesson.shiftId || '',
      startAt: lesson.startAt || '',
      attendanceState: lesson.attendanceState || (attendanceList.length ? 'complete' : 'missing'),
      profileLessonStatus: lesson.status || '',
      profileAttendanceState: lesson.attendanceState || '',
      attendanceStateReason: lesson.attendanceStateReason || '',
      rawDate: lesson.businessDate,
      date: lesson.businessDate,
      classId: lesson.classId || '',
      teacherId: lesson.teacherId || '',
      maGV: lesson.teacherId || '',
      teacherName: teacherNames.get(String(lesson.teacherId || '')) || '',
      caDay: lesson.startTime || '',
      content: lesson.content || '',
      homework: lesson.homework || '',
      teacherNote: lesson.teacherNote || '',
      lessonType: lesson.lessonType || 'regular',
      status: lesson.status,
      attendanceList,
      ...(phase === 'header' && {
        deferredAttendance: true,
        attendanceSummary: validAttendanceCounts(lesson) ? lesson.attendanceCount : undefined,
      }),
      version: Number(lesson.version || 0),
      createdAt: lesson.createdAt,
      updatedAt: lesson.updatedAt,
    };
  }, month, lesson => Boolean(run?.hasCached(lesson)));

  const adjustments = adjustmentDocs.map(mapFirebaseFinanceAdjustment);
  const adjustmentsByPayment = new Map<string, Row[]>();
  adjustments.filter(item => item.status === 'confirmed').forEach(item => {
    const items = adjustmentsByPayment.get(String(item.paymentId)) || [];
    items.push(item);
    adjustmentsByPayment.set(String(item.paymentId), items);
  });
  const payments = paymentDocs.map(item => {
    const mapped = mapFirebasePayment(item);
    const linked = (adjustmentsByPayment.get(String(item.id)) || [])
      .slice()
      .sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')) || String(a.id).localeCompare(String(b.id)));
    const reversedIds = new Set(linked.filter(adjustment => adjustment.type === 'reversal').map(adjustment => String(adjustment.reversesAdjustmentId || '')));
    const active = linked.filter(adjustment => adjustment.type !== 'reversal' && !reversedIds.has(String(adjustment.id)));
    const latestTransfer = active.filter(adjustment => adjustment.type === 'cycle_transfer').at(-1);
    const feeAdjustmentAmount = active.filter(adjustment => adjustment.type === 'fee_adjustment').reduce((sum, adjustment) => sum + Number(adjustment.signedAmount || 0), 0);
    const refundedAmount = active.filter(adjustment => adjustment.type === 'refund').reduce((sum, adjustment) => sum + Number(adjustment.amount || 0), 0);
    return {
      ...mapped,
      effectiveTuitionCycleId: latestTransfer?.targetCycleId || mapped.tuitionCycleId,
      feeAdjustmentAmount,
      refundedAmount,
      adjustmentCount: linked.length,
      activeAdjustmentCount: active.length,
    };
  });
  const refundExpenses = adjustments.filter(item => item.status === 'confirmed' && item.type === 'refund').map(item => ({
    id: item.id,
    MaPhieuChi: item.adjustmentNumber || item.id,
    NgayChi: item.effectiveDate,
    SoTien: Number(item.amount || 0),
    HangMuc: 'Hoàn học phí',
    NoiDung: `Hoàn tiền phiếu thu ${item.paymentId}`,
    NguoiChi: '',
    GhiChu: item.reason || '',
    status: 'confirmed',
    sourceType: 'tuition_refund',
    linkedPaymentId: item.paymentId,
    createdBy: item.createdBy || '',
    CreatedAt: item.createdAt,
  }));
  const refundReversals = adjustments.filter(item => item.status === 'confirmed' && item.type === 'reversal' && item.originalType === 'refund').map(item => ({
    id: item.id,
    MaPhieuChi: item.adjustmentNumber || item.id,
    NgayChi: item.effectiveDate,
    SoTien: -Number(item.amount || 0),
    HangMuc: 'Đảo hoàn học phí',
    NoiDung: `Đảo hoàn tiền phiếu thu ${item.paymentId}`,
    NguoiChi: '',
    GhiChu: item.reason || '',
    status: 'confirmed',
    sourceType: 'tuition_refund_reversal',
    linkedPaymentId: item.paymentId,
    createdBy: item.createdBy || '',
    CreatedAt: item.createdAt,
  }));
  const expenses = [...expenseDocs.map(mapFirebaseExpense), ...refundExpenses, ...refundReversals];
  const teachers = teacherDocs.map(item => ({
    id: item.id,
    MaGV: item.teacherCode || item.id,
    HoTen: item.name || '',
    phone: String(item.phone || ''),
    email: item.email || '',
    gender: item.gender || '',
    dob: item.dob || '',
    address: item.address || '',
    idNumber: String(item.idNumber || ''),
    specialization: item.specialty || item.specialization || '',
    qualification: item.qualification || '',
    experience: item.experience || '',
    notes: item.note || item.notes || '',
    classes: Array.isArray(item.classes) ? item.classes : [],
    baseSalary: Number(item.baseSalary || 0),
    hourlyRate: Number(item.perSessionRate || item.hourlyRate || 0),
    allowance: Number(item.allowance || 0),
    status: item.status || 'active',
    version: Number(item.version || 0),
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  }));
  const leaveRequests = leaveDocs.map(item => ({
    id: item.id,
    studentId: item.studentId || '',
    classId: item.classId || '',
    date: item.businessDate || item.date || '',
    reason: item.reason || '',
    status: item.status || '',
    approvedBy: item.approvedBy || '',
    approvedAt: item.approvedAt || '',
    version: Number(item.version || 0),
  }));

  return {
    ok: true,
    source: 'firebase',
    contractVersion: 'admin-read-v2',
    hs: students,
    tv: teachers,
    uCls: classes,
    logs,
    ...(history && { history: { ...history, async load(ids?: ReadonlySet<string>) {
      const start = performance.now();
      const before = { ...historyCounts };
      let ok = false;
      try {
        const complete = await history.load(ids);
        ok = true;
        return complete;
      } finally {
        if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('nk:attendance-read', {
          detail: {
            ok, scope: ids ? 'summary' : 'full', ms: performance.now() - start,
            pages: historyCounts.pages - before.pages,
            serverDocs: historyCounts.serverDocs - before.serverDocs,
          },
        }));
      }
    } } }),
    py: payments,
    ex: expenses,
    fa: adjustments,
    tuitionAgreements: agreementDocs.map(item => ({
      rateScope: item.rateScope,
      rateSource: item.rateSource,
      classId: item.classId,
      id: item.id,
      studentId: item.studentId || '',
      enrollmentId: item.enrollmentId || '',
      amount: Number(item.amount || 0),
      label: item.label || '',
      effectiveFrom: item.effectiveFrom || '',
      effectiveUntil: item.effectiveUntil || '',
      anchorDay: Number(item.anchorDay || 0),
      status: item.status || 'active',
      version: Number(item.version || 0),
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    })),
    tuitionPeriods: tuitionPeriods.map(item => ({
      id: item.id,
      studentId: item.studentId,
      agreementId: item.agreementId || '',
      periodStart: item.periodStart || '',
      periodEndExclusive: item.periodEndExclusive || '',
      tuitionMonth: Number(item.tuitionMonth || 0) || undefined,
      tuitionYear: Number(item.tuitionYear || 0) || undefined,
      dueDate: item.dueDate || '',
      amountDue: Number(item.amountDue || 0),
      originalAmountDue: Number(item.originalAmountDue ?? item.amountDue ?? 0),
      adjustmentTotal: Number(item.adjustmentTotal || 0),
      adjustmentReason: item.adjustmentReason || '',
      adjustments: Array.isArray(item.adjustments) ? item.adjustments.map((adjustment: Row) => ({ amountDelta: Number(adjustment.amountDelta || 0), effectiveDate: adjustment.effectiveDate || '', status: adjustment.status || 'confirmed', reason: adjustment.reason || '' })) : [],
      legacyCycleOverride: item.legacyCycleOverride && typeof item.legacyCycleOverride === 'object' ? {
        cycleId: item.legacyCycleOverride.cycleId || '',
        ordinal: Number(item.legacyCycleOverride.ordinal || 0) || undefined,
        amount: Number(item.legacyCycleOverride.amount || 0) || undefined,
        source: item.legacyCycleOverride.source || '',
      } : undefined,
      legacyMetadata: Array.isArray(item.legacyMetadata) ? item.legacyMetadata.map((metadata: Row) => ({
        month: Number(metadata.month || 0) || undefined,
        year: Number(metadata.year || 0) || undefined,
        paymentId: metadata.paymentId || '',
        amount: Number(metadata.amount || 0) || undefined,
        priority: metadata.priority || '',
      })) : [],
      amountPaid: Number(item.amountPaid || 0),
      refundedAmount: Number(item.refundedAmount || 0),
      balance: Number(item.balance ?? item.amountDue ?? 0),
      status: item.status || 'unpaid',
      classId: item.classId || '',
      className: item.className || '',
      version: Number(item.version || 0),
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    })),
    leaveRequests,
    monthlySummaries: [...monthlySummaries, ...tuitionSnapshots],
    appSettings,
    integrity: {
      counts: {
        duplicateLessonGroups: 0,
        overlappingEnrollments: 0,
        inactiveOpenEnrollments: 0,
      },
      // Keep inactive/tombstoned identities available for historical-reference
      // validation without exposing them again in the current student roster.
      knownStudentIds: studentDocs.map(item => String(item.id || '').trim()).filter(Boolean),
      financeReconciliation: reconciliationDocs.slice().sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))[0],
      sourceCounts: {
        students: studentDocs.length,
        classes: classDocs.length,
        teachers: teacherDocs.length,
        lessons: lessonDocs.length,
        payments: paymentDocs.length,
        expenses: expenseDocs.length,
        financeAdjustments: adjustmentDocs.length,
        monthlySummaries: monthlySummaries.length,
      },
    },
  };
}

export async function loadFirebaseAdminScores(
  config: FirebaseClientConfig = readFirebaseClientConfig(),
): Promise<FirebaseAdminScoresSnapshot> {
  await initializeFirebaseAppCheck('admin', config);
  const db = await getAdminFirestore(config);
  const [assessmentDocs, enrollmentDocs] = await Promise.all([
    readCollectionPages(db, 'assessments'),
    readCollectionPages(db, 'enrollments'),
  ]);
  const nested: Row[][] = await Promise.all(assessmentDocs.map(async assessment =>
    (await readCollectionPages(db, `assessments/${assessment.id}/scores`))
      .map(item => ({ ...item, assessmentId: assessment.id })),
  ));
  const scores: Row[] = nested.flat();
  const assessments = assessmentDocs.map(item => ({
    id: item.id,
    MaBaiKT: item.id,
    TenBaiKT: item.title || '',
    MaLop: item.classId || '',
    MaBuoi: item.lessonSessionId || '',
    NgayKiemTra: item.assessmentDate || '',
    LoaiBaiKT: item.type || 'quick',
    ChuyenDe: item.topic || '',
    DiemToiDa: Number(item.scale || 10),
    TrongSo: Number(item.weight || 1),
    MaGV: item.teacherId || '',
    TrangThai: item.status || 'draft',
    GhiChu: item.note || '',
    Nguon: item.sourceType || 'manual',
    MaNguon: item.sourceId || '',
    MaBaiLam: item.submissionId || '',
    version: Number(item.version || 0),
    CreatedAt: item.createdAt,
    UpdatedAt: item.updatedAt,
  }));
  const scoreRows = scores.map(item => ({
    id: `${item.assessmentId}_${item.studentId || item.id}`,
    MaKetQua: `${item.assessmentId}_${item.studentId || item.id}`,
    MaBaiKT: item.assessmentId,
    MaHS: item.studentId || item.id,
    Diem: item.score ?? '',
    TrangThai: item.status || 'scored',
    NhanXet: item.comment || '',
    version: Number(item.version || 0),
    CreatedAt: item.createdAt,
    UpdatedAt: item.updatedAt,
  }));
  const enrollments = enrollmentDocs.map(item => ({
    id: item.id,
    MaHS: item.studentId || '',
    MaLop: item.classId || '',
    NgayVao: item.startDate || '',
    NgayRa: item.endDate || '',
    TrangThai: item.status || '',
    version: Number(item.version || 0),
  }));
  const rosters = Object.fromEntries(assessmentDocs.map(item => [
    item.id,
    Array.isArray(item.rosterStudentIds) ? item.rosterStudentIds.map(String) : [],
  ]));
  const versions = Object.fromEntries(assessmentDocs.map(item => [item.id, String(item.resultVersion || item.version || '')]));
  return { ok: true, source: 'firebase', contractVersion: 'scores-v2', assessments, scores: scoreRows, enrollments, rosters, versions };
}
