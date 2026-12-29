/**
 * App.tsx — Shell Component
 * Lớp Toán NK · v28.0
 *
 * Sau refactor: ~250 dòng thay vì ~730 dòng.
 * Chỉ còn: gọi hooks, render layout, quản lý modal state, routing.
 *
 * Business logic → useDomains.ts
 * Data fetch     → useAppData.ts
 * KPI / measures → measures.ts
 * Business rules → rules.ts
 * Aggregations   → aggregations.ts
 */

import React, { lazy, Suspense, useState, useEffect, useCallback, useRef, useMemo } from 'react';
import toast from 'react-hot-toast';
import { BookOpenCheck, CircleDollarSign, LockKeyhole, ReceiptText, School, UserPlus } from 'lucide-react';

import { loadSettings, saveSettings, parseDMY, SCRIPT_URL_DEFAULT, FEE_DEFAULT, CA_DAY_DEFAULT, TEACHER_LIST_DEFAULT, normalizeCaDayOptions, LESSON_OFF_NOTE_TAG } from './helpers';
import { RULES } from './rules';
import type { Screen, Student, DeleteTarget, TrainingSub, OperationsSub, FinanceSub, ReportsSub, TechnicalIssueTarget } from './types';

import { Sidebar, MobileHeader, BottomNav, useIsDesktop } from './Layout';
import { ErrorBoundary, MobileActionFab } from './AppComponents';
import CommandPalette from './CommandPalette';
import { useCommands } from './useCommands';
import { useAppData } from './useAppData';
import { useDomains } from './useDomains';
import { useRoomRental } from './useRoomRental';
import { useScores } from './useScores';
import { createJournalApi } from './studentJournal';
import { createMonthlyReader } from './monthlyReader';
import { MonthlyNoticeModal } from './MonthlyDraftsSection';
import { useAttention } from './useAttention';
import './attention.css';
import { normalizeClassCode } from './helpers';

import { StudentModal, StudentDetailModal } from './ModalStudent';
import { ClassModal, BulkTransferModal } from './ModalClass';
import { PaymentFormModal, ExpenseFormModal, InvoiceModal, ExpenseModal, FinanceDetailModal } from './ModalFinance';
import { DiaryModal, DiaryDetailModal } from './ModalDiary';
import { DeleteModal } from './UIComponents';
import LoadingScreen from './LoadingScreen';

import OverviewTab    from './OverviewTab';
import { readFirebaseClientConfig } from './firebase/config';
import { createRentalStagingBridge } from './firebase/rentalStagingBridge';
import { createAdminWriteBridge, createReportsWriteBridge, createScoresWriteBridge } from './data/adapters/firebase/adminWriteBridge';
import { createRepositoryContext } from './data/repositories/repositoryFactory';
import { hasActionCapability, type SystemCapabilities } from './data/contracts/capabilities';

const OperationsTab = lazy(() => import('./OperationsTab'));
const LearningTab = lazy(() => import('./LearningTab'));
const FinanceTab = lazy(() => import('./FinanceTab'));
const ReportsTab = lazy(() => import('./ReportsTab'));
const SettingsTab = lazy(() => import('./SettingsTab'));
const RoomRentalTab = lazy(() => import('./RoomRentalTab'));
const ScoresTab = lazy(() => import('./ScoresTab'));
const AttentionList = lazy(() => import('./Attention').then(m => ({ default: m.AttentionList })));
const AttentionSettings = lazy(() => import('./Attention').then(m => ({ default: m.AttentionSettings })));

function TabBoundary({ fallbackLabel, children }: { fallbackLabel: string; children: React.ReactNode }) {
  return (
    <ErrorBoundary fallbackLabel={fallbackLabel}>
      <Suspense fallback={<div role="status">Đang tải…</div>}>{children}</Suspense>
    </ErrorBoundary>
  );
}

const ADMIN_SESSION_TOKEN_KEY = 'ltn-admin-token';

function readAdminSessionToken(): string {
  try { return sessionStorage.getItem(ADMIN_SESSION_TOKEN_KEY) || ''; }
  catch { return ''; }
}

function writeAdminSessionToken(token: string) {
  try { sessionStorage.setItem(ADMIN_SESSION_TOKEN_KEY, token); } catch {}
}

function clearAdminSessionToken() {
  try { sessionStorage.removeItem(ADMIN_SESSION_TOKEN_KEY); } catch {}
}

function stripLegacyAdminToken(settings: any) {
  if (!settings || typeof settings !== 'object') return settings || {};
  const { adminToken: _legacyAdminToken, ...rest } = settings;
  return rest;
}

export type FirebaseAccount = {
  uid?: string;
  role?: 'owner' | 'admin';
  displayName?: string | null;
  email?: string | null;
  photoURL?: string | null;
};

export default function App({ firebaseAccount, onFirebaseSignOut }: { firebaseAccount?: FirebaseAccount; onFirebaseSignOut?: () => void | Promise<void> }) {
  return <AdminGate firebaseAccount={firebaseAccount} onFirebaseSignOut={onFirebaseSignOut} />;
}

function AdminGate({ firebaseAccount, onFirebaseSignOut }: { firebaseAccount?: FirebaseAccount; onFirebaseSignOut?: () => void | Promise<void> }) {
  const backendConfig = useMemo(() => readFirebaseClientConfig(), []);
  const [saved] = useState(() => loadSettings());
  const [adminTokenInput, setAdminTokenInput] = useState('');
  const [adminToken, setAdminToken] = useState(readAdminSessionToken);
  const scriptUrl = String(saved?.scriptUrl ?? SCRIPT_URL_DEFAULT).trim();
  const ready = backendConfig.enabled || Boolean(scriptUrl && adminToken.trim());

  const handleEnter = useCallback(() => {
    const nextToken = adminTokenInput.trim();
    if (!scriptUrl || !nextToken) return;
    const current = stripLegacyAdminToken(loadSettings() || {});
    saveSettings({ ...current, scriptUrl });
    writeAdminSessionToken(nextToken);
    setAdminToken(nextToken);
    setAdminTokenInput('');
  }, [adminTokenInput, scriptUrl]);

  const handleChangeAdminAccess = useCallback(() => {
    clearAdminSessionToken();
    setAdminToken('');
    setAdminTokenInput('');
  }, []);

  if (ready) return <AdminApp key={firebaseAccount?.uid || 'local'} adminToken={backendConfig.enabled ? '' : adminToken.trim()} onChangeAdminAccess={handleChangeAdminAccess} firebaseAccount={firebaseAccount} onFirebaseSignOut={onFirebaseSignOut} />;

  return (
    <div
      style={{
        minHeight: '100dvh',
        display: 'grid',
        placeItems: 'center',
        padding: 20,
        background: 'linear-gradient(180deg, #f7fafc 0%, #eef4f8 100%)',
        color: '#0f172a',
      }}
    >
      <form
        onSubmit={e => { e.preventDefault(); handleEnter(); }}
        style={{
          width: 'min(100%, 430px)',
          display: 'grid',
          gap: 18,
          padding: 24,
          borderRadius: 16,
          background: '#fff',
          border: '1px solid #d9e4ef',
          boxShadow: '0 22px 60px rgba(15,23,42,0.10)',
        }}
      >
        <div style={{ display: 'grid', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <div>
              <div style={{ fontSize: 12, fontWeight: 950, color: '#047857', letterSpacing: '0.12em' }}>LOP TOAN NK</div>
              <div style={{ marginTop: 4, fontSize: 13, fontWeight: 800, color: '#64748b' }}>Quản trị trung tâm</div>
            </div>
            <div style={{ width: 44, height: 44, borderRadius: 12, display: 'grid', placeItems: 'center', background: '#ecfdf5', color: '#047857', border: '1px solid #bbf7d0' }}>
              <LockKeyhole size={22} />
            </div>
          </div>

          <div>
            <h1 style={{ margin: 0, fontSize: 24, lineHeight: 1.18, fontWeight: 950, color: '#0f172a', letterSpacing: 0 }}>
              Mở khóa quản trị
            </h1>
            <div style={{ marginTop: 7, fontSize: 14, fontWeight: 700, color: '#64748b', lineHeight: 1.5 }}>
              Nhập mã admin để tiếp tục.
            </div>
          </div>
        </div>

        <label style={{ display: 'grid', gap: 6 }}>
          <span style={{ fontSize: 12, fontWeight: 850, color: '#334155' }}>Admin token</span>
          <input
            type="password"
            value={adminTokenInput}
            onChange={e => setAdminTokenInput(e.target.value)}
            placeholder="Nhập mã admin"
            autoComplete="current-password"
            autoFocus
            style={{
              minHeight: 46,
              borderRadius: 10,
              border: '1px solid #cbd5e1',
              background: '#f8fafc',
              padding: '0 13px',
              fontSize: 15,
              fontWeight: 800,
              color: '#0f172a',
              outline: 'none',
              boxShadow: 'inset 0 1px 2px rgba(15,23,42,0.04)',
            }}
          />
        </label>

        <button
          type="submit"
          disabled={!adminTokenInput.trim()}
          style={{
            minHeight: 42,
            border: 0,
            borderRadius: 10,
            background: !adminTokenInput.trim() ? '#cbd5e1' : '#047857',
            color: '#fff',
            fontSize: 14,
            fontWeight: 900,
            cursor: !adminTokenInput.trim() ? 'not-allowed' : 'pointer',
            boxShadow: !adminTokenInput.trim() ? 'none' : '0 10px 24px rgba(4,120,87,0.24)',
          }}
        >
          Vào hệ thống
        </button>

        <div style={{ borderTop: '1px solid #edf2f7', paddingTop: 13, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 12, fontWeight: 800, color: '#64748b' }}>Dữ liệu quản trị được bảo vệ</span>
          <span style={{ fontSize: 11, fontWeight: 900, color: '#94a3b8', letterSpacing: '0.08em' }}>ADMIN</span>
        </div>
      </form>
    </div>
  );
}

function AdminApp({ adminToken, onChangeAdminAccess, firebaseAccount, onFirebaseSignOut }: { adminToken: string; onChangeAdminAccess: () => void; firebaseAccount?: FirebaseAccount; onFirebaseSignOut?: () => void | Promise<void> }) {
  const backendConfig = useMemo(() => readFirebaseClientConfig(), []);
  const repositoryContext = useMemo(() => createRepositoryContext(backendConfig), [backendConfig]);
  const [capabilities, setCapabilities] = useState<SystemCapabilities | null>(null);
  const [capabilitiesError, setCapabilitiesError] = useState('');
  const firebaseRentalBridge = useMemo(() => backendConfig.enabled ? createRentalStagingBridge() : undefined, [backendConfig]);
  const firebaseAdminWrite = useMemo(() => backendConfig.enabled ? createAdminWriteBridge(backendConfig) : undefined, [backendConfig]);
  const firebaseScoresWrite = useMemo(() => backendConfig.enabled ? createScoresWriteBridge(backendConfig) : undefined, [backendConfig]);
  const journalApi = useMemo(() => backendConfig.profile === 'firebase' && firebaseAccount?.uid
    ? createJournalApi(backendConfig) : undefined, [backendConfig, firebaseAccount?.uid]);
  const monthlyReader = useMemo(() => journalApi ? createMonthlyReader(backendConfig) : undefined, [journalApi, backendConfig]);
  const firebaseReportsWrite = useMemo(() => backendConfig.enabled ? createReportsWriteBridge(backendConfig) : undefined, [backendConfig]);

  useEffect(() => {
    if (backendConfig.profile === 'legacy') return;
    let active = true;
    setCapabilities(null);
    setCapabilitiesError('');
    void repositoryContext.system.getCapabilities()
      .then(value => { if (active) setCapabilities(value); })
      .catch(error => {
        if (!active) return;
        setCapabilitiesError(error instanceof Error ? error.message : 'Không tải được capabilities Firebase.');
      });
    return () => { active = false; };
  }, [backendConfig.profile, firebaseAccount?.uid, repositoryContext]);

  /* ── Routing ── */
  const [screen, setScreen] = useState<Screen>('overview');
  const [scoreInitialClass, setScoreInitialClass] = useState('');
  const [scoreInitialStudent, setScoreInitialStudent] = useState('');
  const clearScoreInitialTarget = useCallback(() => {
    setScoreInitialClass('');
    setScoreInitialStudent('');
  }, []);
  const goScreen = useCallback((s: Screen) => {
    // A score target opened from a Student/Class modal is a one-time deep link.
    // Normal sidebar/bottom-nav navigation must not re-apply that stale target.
    clearScoreInitialTarget();
    setScreen(s);
  }, [clearScoreInitialTarget]);
  const [trainingSubtab, setTrainingSubtab] = useState<TrainingSub>('students');
  const [studentInitialFilter, setStudentInitialFilter] = useState<'active' | 'all' | 'inactive' | 'unassigned' | 'missing_info' | undefined>(undefined);
  const goTraining = useCallback((sub: TrainingSub = 'students', studentFilter?: 'active' | 'all' | 'inactive' | 'unassigned' | 'missing_info') => {
    clearScoreInitialTarget();
    if (studentFilter) setStudentInitialFilter(studentFilter);
    setTrainingSubtab(sub);
    setScreen('training');
  }, [clearScoreInitialTarget]);
  const [operationsSubtab, setOperationsSubtab] = useState<OperationsSub>('schedule');
  const goOperations = useCallback((sub: OperationsSub = 'schedule') => {
    clearScoreInitialTarget();
    setOperationsSubtab(sub);
    setScreen('operations');
  }, [clearScoreInitialTarget]);
  const [financeSubtab, setFinanceSubtab] = useState<FinanceSub>('debt');
  const [pendingDebtFilter, setPendingDebtFilter] = useState<string>('');
  const goFinance = useCallback((sub: FinanceSub = 'debt', debtFilter?: string) => {
    clearScoreInitialTarget();
    if (debtFilter) setPendingDebtFilter(debtFilter);
    setFinanceSubtab(sub);
    setScreen('finance');
  }, [clearScoreInitialTarget]);
  const [reportsSubtab, setReportsSubtab] = useState<ReportsSub>('finance');
  const goReports = useCallback((sub: ReportsSub = 'finance') => {
    clearScoreInitialTarget();
    setReportsSubtab(sub);
    setScreen('reports');
  }, [clearScoreInitialTarget]);

  /* ── Settings (localStorage) ── */
  const [_saved] = useState(() => ({ current: loadSettings() }));
  const [baseTuition,  setBaseTuition]  = useState<number>(_saved.current?.baseTuition  ?? FEE_DEFAULT);
  const [schoolYear,   setSchoolYear]   = useState<string>(_saved.current?.schoolYear   ?? '2026-2027');
  const [tuitionDueDay, setTuitionDueDay] = useState<number>(_saved.current?.tuitionDueDay ?? 15);
  const [zaloTpl, setZaloTpl] = useState<string>(_saved.current?.zaloTpl ?? 'Chào phụ huynh em [Ten], LỚP TOÁN NK thông báo học phí theo chu kỳ học hiện tại của em đang cần thu [SoTien]. Phụ huynh vui lòng kiểm tra và thanh toán giúp lớp. Em cảm ơn ạ.');
  const [scriptUrl]    = useState<string>(_saved.current?.scriptUrl    ?? SCRIPT_URL_DEFAULT);
  const [centerName,   setCenterName]   = useState<string>(_saved.current?.centerName   ?? 'LỚP TOÁN NK');
  const [teacher,      setTeacher]      = useState<string>(_saved.current?.teacher      ?? 'LÊ ĐỨC NHÂN');
  const [addr1,        setAddr1]        = useState<string>(_saved.current?.addr1        ?? '15/80 Đào Tấn');
  const [addr2,        setAddr2]        = useState<string>(_saved.current?.addr2        ?? '30 Nguyễn Quang Bích');
  const [phone,        setPhone]        = useState<string>(_saved.current?.phone        ?? '0383634949');
  const [bankId,       setBankId]       = useState<string>(_saved.current?.bankId       ?? 'VCB');
  const [accountNo,    setAccountNo]    = useState<string>(_saved.current?.accountNo    ?? '1234567890');
  const [accountName,  setAccountName]  = useState<string>(_saved.current?.accountName  ?? 'LOP TOAN NK');
  const [caDayOptions, setCaDayOptions] = useState<string[]>(normalizeCaDayOptions(_saved.current?.caDayOptions ?? CA_DAY_DEFAULT));
  const [teacherList,  setTeacherList]  = useState<string[]>(_saved.current?.teacherList  ?? TEACHER_LIST_DEFAULT);

  /* ── Responsive — 1 listener duy nhất cho toàn app ── */
  const isDesktop = useIsDesktop();

  /* ── Data layer ── */
  const appData = useAppData({ scriptUrl, teacherList, adminToken, firebaseUid: firebaseAccount?.uid });
  const {
    students, uClasses, payments, expenses, tlogs,
    teachers, leaveRequests, materials, summary, integrity, monthlySummaries, appSettings, liveReady,
    tuitionAgreements, tuitionPeriods,
    loading, gsOk, loadData, cacheMeta, syncState, initialLoadError,
    setStudents, setUClasses, setPayments, setExpenses, setTlogs,
    setTeachers, setMaterials, setLeaveRequests,
    silentRef, lastLoadTimeRef, isSavingRef,
  } = appData;

  const classTeacherOptions = useMemo(() => {
    const byId = new Map<string, { id: string; name: string }>();
    teachers.forEach(item => {
      const id = String(item.id || '').trim();
      const name = String(item.name || '').trim();
      if (id && name) byId.set(id, { id, name });
    });
    if (byId.size > 0) return Array.from(byId.values());
    return teacherList.map(name => ({ id: '', name: String(name || '').trim() })).filter(item => item.name);
  }, [teacherList, teachers]);

  useEffect(() => {
    if (backendConfig.profile !== 'firebase' || !appSettings) return;
    if (Number(appSettings.defaultTuition) > 0) setBaseTuition(Number(appSettings.defaultTuition));
    if (typeof appSettings.schoolYear === 'string' && appSettings.schoolYear) setSchoolYear(appSettings.schoolYear);
    if (Number(appSettings.tuitionDueDay) >= 1) setTuitionDueDay(Number(appSettings.tuitionDueDay));
    if (typeof appSettings.bankId === 'string') setBankId(appSettings.bankId);
    if (typeof appSettings.bankAccount === 'string') setAccountNo(appSettings.bankAccount);
    if (typeof appSettings.bankAccountName === 'string') setAccountName(appSettings.bankAccountName);
    if (typeof appSettings.zaloTemplate === 'string') setZaloTpl(appSettings.zaloTemplate);
  }, [appSettings, backendConfig.profile]);

  const domainWriteReady = useCallback((domain: keyof SystemCapabilities['domains']) => {
    const item = capabilities?.domains[domain];
    return Boolean(
      liveReady
      && firebaseAccount?.role
      && capabilities
      && !capabilities.maintenance.globalWriteLocked
      && item?.writesEnabled
      && item.writeSource === 'firebase',
    );
  }, [capabilities, firebaseAccount?.role, liveReady]);
  const writesLocked = backendConfig.profile === 'firebase'
    ? !(['training', 'enrollment', 'operations', 'finance'] as const).every(domainWriteReady)
    : false;
  const scoresWritesLocked = backendConfig.profile === 'firebase' ? !domainWriteReady('scores') : false;
  const financeCanCreate = backendConfig.profile !== 'firebase' || (hasActionCapability(capabilities, 'finance.create') && hasActionCapability(capabilities, 'finance.confirm') && domainWriteReady('finance'));
  const financeCanEdit = backendConfig.profile !== 'firebase' || hasActionCapability(capabilities, 'finance.edit');
  const financeCanConfirm = backendConfig.profile !== 'firebase' || hasActionCapability(capabilities, 'finance.confirm');
  const financeCanVoid = backendConfig.profile !== 'firebase' || hasActionCapability(capabilities, 'finance.void');
  const financeCanReconcile = backendConfig.profile === 'firebase' && hasActionCapability(capabilities, 'finance.reconcile');
  const firebaseSettingsWritable = backendConfig.profile === 'firebase'
    && hasActionCapability(capabilities, 'settings.manage')
    && domainWriteReady('reports');
  const saveFirebaseSettings = useCallback(async (payload: Record<string, unknown>, expectedVersion: number) => {
    if (!firebaseSettingsWritable || !firebaseReportsWrite) {
      throw new Error(capabilitiesError || 'Ghi settings/app chưa sẵn sàng.');
    }
    await firebaseReportsWrite.saveAppSettings(payload, expectedVersion);
    await loadData({ mode: 'background', reason: 'mutation' });
  }, [capabilitiesError, firebaseReportsWrite, firebaseSettingsWritable, loadData]);
  const rebuildTuitionMonthlySnapshot = useCallback(async (monthKey: string) => {
    if (!financeCanReconcile || !firebaseReportsWrite) throw new Error(capabilitiesError || 'Bạn không có quyền cập nhật báo cáo công nợ.');
    const result = await firebaseReportsWrite.rebuildTuitionMonthlySnapshot(monthKey);
    toast.success(result?.quality === 'best_effort' ? 'Đã cập nhật báo cáo công nợ. Một số kỳ cũ cần bổ sung thông tin; xem tại Cài đặt > Dữ liệu cần kiểm tra.' : 'Đã cập nhật báo cáo công nợ.');
    await loadData({ mode: 'background', reason: 'mutation' });
    return result;
  }, [capabilitiesError, financeCanReconcile, firebaseReportsWrite, loadData]);

  /* ── Domain hooks (business logic + CRUD) ── */
  const d = useDomains({
    dataAuthority: backendConfig.profile === 'firebase' ? 'firebase' : 'legacy',
    writesLocked,
    firebaseWrite: firebaseAdminWrite,
    scriptUrl, adminToken, schoolYear, students, payments, expenses, tlogs, uClasses,
    teachers, materials,
    setStudents, setUClasses, setPayments, setExpenses, setTlogs,
    setTeachers, setMaterials, setLeaveRequests,
    loadData,
    silentRef,
    lastLoadTimeRef,
    isSavingRef,
    onSaveStart: appData.onSaveStart,
  });
  const savePaymentWithMonthlyPeriod = useCallback(async (form: any) => {
    let nextForm = form;
    if (!form.tuitionPeriodId && form.agreementId && form.periodStart) {
      const existing = tuitionPeriods.find(period => period.studentId === form.maHS && period.periodStart === form.periodStart);
      const ensured = existing
        ? { id: existing.id }
        : await d.handleEnsureTuitionPeriod({
            studentId: form.maHS,
            agreementId: form.agreementId,
            periodStart: form.periodStart,
          });
      const periodId = String(existing?.id || ensured?.result?.id || ensured?.id || '').trim();
      if (!periodId) throw new Error('Không tạo được kỳ học phí theo thỏa thuận.');
      nextForm = { ...form, tuitionPeriodId: periodId };
    }
    return d.handleSaveFee(nextForm);
  }, [d, tuitionPeriods]);
  const rental = useRoomRental({
    dataAuthority: backendConfig.profile === 'firebase' ? 'firebase' : 'legacy',
    firebaseProjectId: [backendConfig.projectId, backendConfig.environment, firebaseAccount?.uid].join(':'),
    scriptUrl,
    adminToken,
    enabled: (screen === 'operations' && operationsSubtab === 'rental') || screen === 'reports',
    firebaseBridge: firebaseRentalBridge,
  });
  // Prefetch in parallel with the app shell so opening Điểm số is cache-first like Tài chính.
  const scoreDomain = useScores({ scriptUrl, adminToken, firebaseUid: firebaseAccount?.uid, writesLocked: scoresWritesLocked, firebaseWrite: firebaseScoresWrite, students });
  const [historyNeeded, setHistoryNeeded] = useState(false);
  const attentionData = useMemo(() => ({
    students, enrollments: scoreDomain.enrollments, logs: tlogs,
    agreements: tuitionAgreements, periods: tuitionPeriods, payments, expenses,
  }), [students, scoreDomain.enrollments, tlogs, tuitionAgreements, tuitionPeriods, payments, expenses]);
  const attention = useAttention(backendConfig, screen === 'settings' || screen === 'overview' ? screen : '',
    hasActionCapability(capabilities, 'finance.view'), attentionData, liveReady && scoreDomain.contractReady);
  const tracking = attention.props;
  useEffect(() => {
    if (tracking?.snapshot.version && tracking.info.deferred) setHistoryNeeded(true);
  }, [tracking?.snapshot.version, tracking?.info.deferred]);
  const attentionError = attention.error || gsOk === false ||
    (!scoreDomain.contractReady && !scoreDomain.loading && !scoreDomain.syncing);
  const retryAttention = <div className="nk-att" role="alert">Chưa tải đủ dữ liệu theo dõi học tập.
    <button type="button" onClick={() => { void attention.load(); void scoreDomain.reload(); void loadData(); }}>Thử lại</button>
  </div>;

  /* ── Modal UI state ── */
  const [showStudent,  setShowStudent]  = useState(false);
  const [showClass,    setShowClass]    = useState(false);
  const [showPayment,  setShowPayment]  = useState(false);
  const [showExpense,  setShowExpense]  = useState(false);
  const [showDiary,    setShowDiary]    = useState(false);
  const [showBulkXfer, setShowBulkXfer] = useState(false);
  const [teacherAddTrigger, setTeacherAddTrigger] = useState(0);
  const [paymentDraft, setPaymentDraft] = useState<any>(null);
  const [preselectedDiaryClass, setPreselectedDiaryClass] = useState('');
  const [preselectedDiaryDate,  setPreselectedDiaryDate]  = useState('');
  const [preselectedDiaryCaDay, setPreselectedDiaryCaDay] = useState('');

  const [vStudent,  setVStudent]  = useState<Student | null>(null);
  const [noticeStudent, setNoticeStudent] = useState<Student | null>(null);
  useEffect(() => {
    if (!pendingDebtFilter) return;
    d.setFSt(pendingDebtFilter);
    d.setPgF(1);
    setPendingDebtFilter('');
  }, [pendingDebtFilter, d]);
  const [financeSource, setFinanceSource] = useState('');
  const [studentProfileHidden, setStudentProfileHidden] = useState(false);
  const [vDiary,    setVDiary]    = useState<any>(null);
  const [vFinance,  setVFinance]  = useState<Student | null>(null);
  const [vExpense,  setVExpense]  = useState<any>(null);
  const [expenseInitialView, setExpenseInitialView] = useState<'detail' | 'preview'>('detail');
  const [delTarget, setDelTarget] = useState<DeleteTarget | null>(null);
  const mainRef = useRef<HTMLElement | null>(null);
  const lastRouteRef = useRef('');

  const openTechnicalIssueTarget = useCallback((target: TechnicalIssueTarget) => {
    if (target.type === 'student') {
      const student = students.find(item => item.id === target.id);
      if (student) setVStudent(student);
      else { goTraining('students'); toast.error(`Không tìm thấy học sinh ${target.id}.`); }
      return;
    }
    if (target.type === 'finance-student') {
      const student = students.find(item => item.id === target.id);
      if (student) setVFinance(student);
      else { goFinance('debt'); toast.error(`Không tìm thấy học sinh ${target.id}.`); }
      return;
    }
    if (target.type === 'payment') {
      const payment = payments.find(item => item.id === target.id || item.docNum === target.id);
      if (payment) d.setVInvoice(payment, target.view || 'detail');
      else { goFinance('ledger'); toast.error(`Không tìm thấy phiếu thu ${target.id}.`); }
      return;
    }
    if (target.type === 'lesson') {
      const lesson = tlogs.find(item => String(item.id || item.maBuoi || '') === target.id);
      if (lesson) setVDiary(lesson);
      else { goOperations('lessons'); toast.error(`Không tìm thấy buổi học ${target.id}.`); }
      return;
    }
    if (target.type === 'class') {
      const classRecord = uClasses.find(item => String(item.id || item.MaLop || item['Mã Lớp'] || '') === target.id);
      if (classRecord) { goTraining('classes'); d.setEditClass(classRecord); setShowClass(true); }
      else { goTraining('classes'); toast.error(`Không tìm thấy lớp ${target.id}.`); }
      return;
    }
    if (target.screen === 'finance') goFinance((target.sub as FinanceSub) || 'ledger');
    else if (target.screen === 'training') goTraining((target.sub as TrainingSub) || 'students');
    else if (target.screen === 'operations') goOperations((target.sub as OperationsSub) || 'lessons');
    else if (target.screen === 'reports') goReports((target.sub as ReportsSub) || 'finance');
    else goScreen(target.screen);
  }, [d, goFinance, goOperations, goReports, goScreen, goTraining, payments, students, tlogs, uClasses]);

  /* ── Ctrl+K ── */
  const [cmdOpen, setCmdOpen] = useState(false);
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') { e.preventDefault(); setCmdOpen(p => !p); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  const handleAddDiary = useCallback((classId?: string, date?: string, caDay?: string) => {
    // Guard: các button onClick đôi khi pass MouseEvent thay vì string
    const safeClassId = typeof classId === 'string' ? classId : '';
    const safeDate    = typeof date    === 'string' ? date    : '';
    const safeCaDay   = typeof caDay   === 'string' ? caDay   : '';
    setPreselectedDiaryClass(safeClassId);
    setPreselectedDiaryDate(safeDate);
    setPreselectedDiaryCaDay(safeCaDay);
    d.setEditDiary(null);
    setShowDiary(true);
  }, [d.setEditDiary]); // stable: useState setter không thay đổi

  const handleMarkLessonOff = useCallback((classId: string, date: string, caDay: string, reason: string, teacherName?: string) => {
    const cleanReason = reason.trim() || 'Lớp nghỉ/GV bận.';
    return d.handleSaveDiary({
      date,
      classId,
      caDay,
      content: 'Lớp nghỉ',
      homework: '---',
      teacherNote: `${LESSON_OFF_NOTE_TAG} ${cleanReason}`,
      teacherName: teacherName || '',
      attendance: [],
    });
  }, [d.handleSaveDiary]);

  const commands = useCommands({
    students, uClasses, goScreen, goTraining,
    onAddStudent: () => { goTraining('students'); d.setEditStudent(null); setShowStudent(true); },
    onAddClass:   () => { goTraining('classes'); d.setEditClass(null); setShowClass(true); },
    onAddDiary:   (classId?: string) => { goOperations('schedule'); handleAddDiary(classId); },
    onAddPayment: () => { goFinance('ledger'); d.setEditPayment(null); d.setEditExpense(null); setPaymentDraft(null); setShowPayment(true); },
  });

  useEffect(() => {
    const routeKey = `${screen}:${trainingSubtab}:${operationsSubtab}:${financeSubtab}:${reportsSubtab}`;
    if (lastRouteRef.current === routeKey) return;
    lastRouteRef.current = routeKey;

    window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
    mainRef.current?.scrollTo?.({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });

    if (screen === 'training') {
      if (trainingSubtab === 'students') {
        d.setQS('');
        d.setFCls('');
        d.setHideInactive(true);
        d.setPgS(1);
      } else if (trainingSubtab === 'classes') {
        d.setQCls('');
        d.setFClsTeacher('');
      }
    }
    if (screen === 'operations') {
      d.setQD('');
      d.setDCls('');
      d.setPgD(1);
    }
    if (screen === 'finance') {
      // Preserve the user's scope; initial debt scope is all monthly periods.
      d.setPgF(1);
    }
  }, [screen, trainingSubtab, operationsSubtab, financeSubtab, reportsSubtab]);

  /* ── Prev-month deltas ── */
  // prevStudentCount = số HS active đầu tháng này (để delta = active now - active last month)
  const prevStudentCount = useMemo(() => {
    const thisMonthStart = new Date(d.curYr, d.curMo - 1, 1).getTime();
    return students.filter(s => {
      const startTs = parseDMY(s.startDate || '');
      if (!startTs || startTs >= thisMonthStart) return false; // bắt đầu tháng này → không tính
      // Còn active đầu tháng = chưa nghỉ hoặc nghỉ từ tháng này trở đi
      const endTs = parseDMY(s.endDate || '');
      return !endTs || endTs >= thisMonthStart;
    }).length;
  }, [students, d.curYr, d.curMo]);

  // prevTlogCount: encode để delta = tháng này - tháng trước
  // OverviewTab tính: delta = tlogs.length - prevTlogCount
  // → prevTlogCount = tlogs.length - (thisMonth - lastMonth)
  const prevTlogCount = useMemo(() => {
    const thisM = tlogs.filter(l => {
      const dt = new Date(parseDMY(l.date || ''));
      return dt.getMonth() + 1 === d.curMo && dt.getFullYear() === d.curYr;
    }).length;
    const lastM = tlogs.filter(l => {
      const dt = new Date(parseDMY(l.date || ''));
      return dt.getMonth() + 1 === d.prevMo && dt.getFullYear() === d.prevYr;
    }).length;
    return tlogs.length - thisM + lastM;
  }, [tlogs, d.curMo, d.curYr, d.prevMo, d.prevYr]);

  const mobileQuickActions = useMemo(() => [
    {
      key: 'lesson',
      label: 'Ghi buổi học',
      icon: <BookOpenCheck size={15} />,
      tone: 'primary' as const,
      onClick: () => {
        goOperations('schedule');
        handleAddDiary();
      },
    },
    {
      key: 'student',
      label: 'Thêm học sinh',
      icon: <UserPlus size={15} />,
      tone: 'success' as const,
      onClick: () => {
        goTraining('students');
        d.setEditStudent(null);
        setShowStudent(true);
      },
    },
    {
      key: 'class',
      label: 'Thêm lớp',
      icon: <School size={15} />,
      tone: 'success' as const,
      onClick: () => {
        goTraining('classes');
        d.setEditClass(null);
        setShowClass(true);
      },
    },
    {
      key: 'teacher',
      label: 'Thêm giáo viên',
      icon: <UserPlus size={15} />,
      tone: 'success' as const,
      onClick: () => {
        goTraining('teachers');
        setTeacherAddTrigger(value => value + 1);
      },
    },
    {
      key: 'payment',
      label: 'Phiếu thu',
      icon: <ReceiptText size={15} />,
      tone: 'success' as const,
      onClick: () => {
        goFinance('ledger');
        d.setEditPayment(null);
        d.setEditExpense(null);
        setPaymentDraft(null);
        setShowPayment(true);
      },
    },
    {
      key: 'expense',
      label: 'Phiếu chi',
      icon: <CircleDollarSign size={15} />,
      tone: 'danger' as const,
      onClick: () => {
        goFinance('expense');
        d.setEditPayment(null);
        d.setEditExpense(null);
        setShowExpense(true);
      },
    },
  ], [d.setEditClass, d.setEditExpense, d.setEditPayment, d.setEditStudent, goFinance, goOperations, goTraining, handleAddDiary]);

  // Deferred older attendance history loads silently in the background
  // only for routes/modals that inspect historical attendance rows.
  const { history } = appData;
  const summaryScreen = screen === 'reports' || (screen === 'training' && trainingSubtab === 'students');
  const fullHistory = !!history && (
    (screen === 'operations' && operationsSubtab !== 'rental')
    || historyNeeded
    || history.month !== new Date(d.curYr, d.curMo - 1, 1).getTime()
    || !!(vStudent || vDiary || showDiary)
  );
  const needsHistory = fullHistory || (!!history && (summaryScreen || !!vStudent) && !history.summaryReady);
  const [failedHistory, setFailedHistory] = useState<typeof history>(null);
  useEffect(() => {
    if (!history || !needsHistory || failedHistory === history) return;
    let active = true;
    void history.load(fullHistory).catch(() => { if (active) setFailedHistory(history); });
    return () => { active = false; };
  }, [history, needsHistory, fullHistory, failedHistory]);

  if (loading) {
    return (
      <LoadingScreen
        error={initialLoadError}
        onRetry={() => { void loadData({ mode: 'foreground', reason: 'manual' }); }}
        secondaryActionLabel={backendConfig.profile === 'legacy' ? 'Đổi admin token' : undefined}
        onSecondaryAction={backendConfig.profile === 'legacy' ? onChangeAdminAccess : undefined}
      />
    );
  }
  return (
    <div style={{ minHeight: '100dvh', background: '#F0F2F8', fontFamily: 'inherit' }}>
      <div style={{ display: 'flex' }}>
        <Sidebar
          active={screen}
          set={goScreen}
          centerName={centerName}
          isDesktop={isDesktop}
          trainingSubtab={trainingSubtab}
          setTrainingSubtab={setTrainingSubtab}
          operationsSubtab={operationsSubtab}
          setOperationsSubtab={setOperationsSubtab}
          financeSubtab={financeSubtab}
          setFinanceSubtab={setFinanceSubtab}
          reportsSubtab={reportsSubtab}
          setReportsSubtab={setReportsSubtab}
          cacheMeta={cacheMeta}
          syncState={syncState}
          firebaseAccount={firebaseAccount}
          onFirebaseSignOut={onFirebaseSignOut}
        />

        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', minHeight: '100dvh' }}>
          <MobileHeader
            active={screen}
            set={goScreen}
            centerName={centerName}
            isDesktop={isDesktop}
            trainingSubtab={trainingSubtab}
            setTrainingSubtab={setTrainingSubtab}
            operationsSubtab={operationsSubtab}
            setOperationsSubtab={setOperationsSubtab}
            financeSubtab={financeSubtab}
            setFinanceSubtab={setFinanceSubtab}
            reportsSubtab={reportsSubtab}
            setReportsSubtab={setReportsSubtab}
            cacheMeta={cacheMeta}
            syncState={syncState}
            firebaseAccount={firebaseAccount}
            onFirebaseSignOut={onFirebaseSignOut}
          />

          <main
            ref={mainRef}
            style={{ flex: 1, width: '100%', padding: isDesktop ? '24px 28px 32px' : '14px 16px 24px', boxSizing: 'border-box' }}
            className="print:p-0 mobile-main-content"
          >
            {screen === 'overview' && (
              <ErrorBoundary fallbackLabel="Tổng quan">
                <OverviewTab
                  attention={attentionError && backendConfig.profile === 'firebase' ? retryAttention :
                    tracking?.snapshot.version ? <Suspense fallback={<div role="status">Đang tải…</div>}><AttentionList {...tracking} open={setVStudent}
                      updated={cacheMeta?.cachedAt ? new Date(cacheMeta.cachedAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) : ''}
                      showSource={(student, code, id) => {
                        const log = code === 'CC01' ? tlogs.find(l => (l.id || l.maBuoi) === id && l.classId === student.classId) : null;
                        if (log) setVDiary(log);
                        else {
                          setFinanceSource(code === 'HP01' ? student.id : '');
                          setVStudent(student);
                        }
                      }} /></Suspense> : null}
                  students={students} payments={payments} expenses={expenses} tuitionAgreements={tuitionAgreements} tuitionPeriods={tuitionPeriods}
                  tlogs={tlogs} uClasses={uClasses}
                  curMo={d.curMo} curYr={d.curYr} baseTuition={baseTuition}
                  goTraining={goTraining} goOperations={goOperations} goFinance={goFinance} isPaid={d.isPaid}
                  onAddDiary={(classId, date, caDay) => { goOperations('schedule'); handleAddDiary(classId, date, caDay); }}
                  onAddIncome={() => { goFinance('ledger'); d.setEditPayment(null); d.setEditExpense(null); setPaymentDraft(null); setShowPayment(true); }}
                  onAddExpense={() => { goFinance('expense'); d.setEditPayment(null); d.setEditExpense(null); setShowExpense(true); }}
                />
              </ErrorBoundary>
            )}

            {screen === 'operations' && (
              <TabBoundary fallbackLabel="Vận hành">
                {operationsSubtab === 'rental' ? (
                  <RoomRentalTab
                    centerName={centerName}
                    sub={operationsSubtab}
                    setSub={setOperationsSubtab}
                    month={rental.month}
                    setMonth={rental.setMonth}
                    payments={rental.payments}
                    slots={rental.slots}
                    monthlyPeriods={rental.monthlyPeriods}
                    pricePlans={rental.pricePlans}
                    loading={rental.loading}
                    loadError={rental.loadError}
                    saving={rental.saving}
                    readOnly={rental.readOnly}
                    source={rental.source}
                    onReload={rental.reload}
                    onSaveMonthlyPayment={rental.saveMonthlyPayment}
                    onSaveSlot={rental.saveSlot}
                    onEndSlot={rental.source === 'firebase' ? rental.endSlot : undefined}
                    onVoidPayment={rental.source === 'firebase' ? rental.voidPayment : undefined}
                  />
                ) : (
                  <OperationsTab
                    key={operationsSubtab}
                    sub={operationsSubtab} setSub={setOperationsSubtab}
                    filtD={d.filtD} pgD={d.pgD} setPgD={d.setPgD} qD={d.qD} setQD={d.setQD}
                    dCls={d.dCls} setDCls={d.setDCls} uClasses={uClasses}
                    IPP={RULES.pagination.defaultIPP}
                    students={students} tlogs={tlogs} leaveRequests={leaveRequests}
                    onViewDiary={log => setVDiary(log)}
                    onEditDiary={log => { d.setEditDiary(log); setShowDiary(true); }}
                    onAddDiary={handleAddDiary}
                    onMarkLessonOff={handleMarkLessonOff}
                    onApproveLeave={d.handleApproveLeave} onRejectLeave={d.handleRejectLeave}
                    onViewStudent={s => setVStudent(s)}
                  />
                )}
              </TabBoundary>
            )}

            {screen === 'scores' && (
              <TabBoundary fallbackLabel="Điểm số">
                {vStudent && studentProfileHidden && <button type="button" onClick={()=>{goTraining('students');setStudentProfileHidden(false);}}>← Quay lại hồ sơ học sinh</button>}
                <ScoresTab
                  assessments={scoreDomain.assessments}
                  scores={scoreDomain.scores}
                  rosters={scoreDomain.rosters}
                  versions={scoreDomain.versions}
                  contractReady={scoreDomain.contractReady}
                  students={students}
                  uClasses={uClasses}
                  loading={scoreDomain.loading}
                  syncing={scoreDomain.syncing}
                  saving={scoreDomain.saving}
                  onSaveAssessment={scoreDomain.saveAssessment}
                  onSaveScores={scoreDomain.saveScoreDraft}
                  onReopen={scoreDomain.reopenAssessment}
                  onSyncRoster={scoreDomain.syncAssessmentRoster}
                  onVoid={scoreDomain.voidAssessment}
                  initialClassId={scoreInitialClass}
                  initialStudentId={scoreInitialStudent}
                  onInitialTargetConsumed={clearScoreInitialTarget}
                />
              </TabBoundary>
            )}

            {screen === 'training' && (
              <TabBoundary fallbackLabel="Đào tạo">
                <LearningTab
                  key={trainingSubtab}
                  trainingSubtab={trainingSubtab}
                  setTrainingSubtab={setTrainingSubtab}
                   uClasses={uClasses} students={students}
                   teachers={teachers} payments={payments} expenses={expenses} tuitionPeriods={tuitionPeriods} tuitionAgreements={tuitionAgreements} tlogs={tlogs}
                  curMo={d.curMo} curYr={d.curYr}
                  baseTuition={baseTuition}
                  qCls={d.qCls} setQCls={d.setQCls}
                  fClsTeacher={d.fClsTeacher} setFClsTeacher={d.setFClsTeacher}
                  isPaid={d.isPaid}
                  onEditClass={c => { d.setEditClass(c); setShowClass(true); }}
                  onDeleteClass={t => setDelTarget(t)}
                  onAddClass={() => { d.setEditClass(null); setShowClass(true); }}
                  uniqueBranches={d.uniqueBranches}
                  filtS={d.filtS} pgS={d.pgS} setPgS={d.setPgS}
                  qS={d.qS} setQS={d.setQS}
                  fCls={d.fCls} setFCls={d.setFCls}
                  hideInactive={d.hideInactive} setHideInactive={d.setHideInactive}
                  onViewStudent={s => setVStudent(s)}
                  onEditStudent={s => { d.setEditStudent(s); setShowStudent(true); }}
                  onAddStudent={() => { d.setEditStudent(null); setShowStudent(true); }}
                  onBulkTransfer={ss => { d.setBulkStudents(ss); setShowBulkXfer(true); }}
                  onSaveTeacher={d.handleSaveTeacher}
                  onDeleteTeacher={t => setDelTarget(t)}
                  isSaving={d.isSaving('teacher')}
                  teacherAddTrigger={teacherAddTrigger}
                  onTeacherAddTriggerConsumed={() => setTeacherAddTrigger(0)}
                  onAddDiary={handleAddDiary}
                  onViewClassScores={classId => { setScoreInitialClass(classId); setScoreInitialStudent(''); setScreen('scores'); }}
                  studentInitialFilter={studentInitialFilter}
                  onStudentInitialFilterConsumed={() => setStudentInitialFilter(undefined)}
                />
              </TabBoundary>
            )}

            {screen === 'finance' && (
              <TabBoundary fallbackLabel="Tài chính">
                <FinanceTab
                  financeSubtab={financeSubtab}
                  setFinanceSubtab={setFinanceSubtab}
                  payments={payments} expenses={expenses}
                  students={students} uClasses={uClasses} tlogs={tlogs} tuitionPeriods={tuitionPeriods} tuitionAgreements={tuitionAgreements}
                  curMo={d.curMo} curYr={d.curYr}
                  qF={d.qF} setQF={d.setQF} fMo={d.fMo} setFMo={d.setFMo}
                  fTch={d.fTch} setFTch={d.setFTch} fFC={d.fFC} setFFC={d.setFFC}
                  fSt={d.fSt} setFSt={d.setFSt} pgF={d.pgF} setPgF={d.setPgF}
                  filtFin={d.filtFin} isPaid={d.isPaid}
                  baseTuition={baseTuition} schoolYear={schoolYear} tuitionDueDay={tuitionDueDay}
                   canCreateDocuments={financeCanCreate}
                   canReconcile={financeCanReconcile}
                  onIssueTarget={openTechnicalIssueTarget}
                  reconciliationReady={liveReady && syncState === 'fresh' && !writesLocked}
                  cachedAt={syncState === 'cache' ? cacheMeta?.cachedAt : undefined}
                  reconciliation={integrity?.financeReconciliation}
                  reconciliationBusy={d.isSaving('reconciliation')}
                  onReconcile={d.handleReconcileFinance}
                  onViewInvoice={(p, view = 'detail') => d.setVInvoice(p, view)}
                  onViewFinance={s => setVFinance(s)}
                  onMonthlyNotice={s => setNoticeStudent(s)}
                  onShowFAB={(tab: 'income' | 'expense' = 'income', draft?: any) => {
                    d.setEditPayment(null);
                    d.setEditExpense(null);
                    if (tab === 'expense') {
                      setPaymentDraft(null);
                      setShowExpense(true);
                    } else {
                      setPaymentDraft(draft || null);
                      setShowPayment(true);
                    }
                  }}
                   onViewExpense={(e, view = 'detail') => { setExpenseInitialView(view); setVExpense(e); }}
                />
              </TabBoundary>
            )}

            {screen === 'reports' && (
              <TabBoundary fallbackLabel="Báo cáo">
                <ReportsTab
                  key={reportsSubtab}
                  monthlyReader={monthlyReader}
                  reportsSubtab={reportsSubtab}
                  setReportsSubtab={setReportsSubtab}
                  students={students}
                  payments={payments}
                  expenses={expenses}
                  tlogs={tlogs}
                  uClasses={uClasses}
                  summary={summary}
                  integrity={integrity}
                  curMo={d.curMo}
                  curYr={d.curYr}
                  isPaid={d.isPaid}
                  baseTuition={baseTuition}
                  monthlySummaries={monthlySummaries}
                  tuitionAgreements={tuitionAgreements}
                  tuitionPeriods={tuitionPeriods}
                  canRebuildTuitionSnapshot={financeCanReconcile}
                  onRebuildTuitionSnapshot={rebuildTuitionMonthlySnapshot}
                  rentalPayments={rental.payments}
                  rentalMonth={rental.month}
                  rentalLoading={rental.loading}
                  onRentalMonthChange={rental.setMonth}
                />
              </TabBoundary>
            )}

            {screen === 'settings' && (
              <TabBoundary fallbackLabel="Cài đặt">
                <SettingsTab
                  attention={attentionError && backendConfig.profile === 'firebase' ? retryAttention :
                    tracking ? <AttentionSettings {...tracking} classIds={uClasses.map(c => normalizeClassCode(c))}
                      save={attention.save} reload={attention.load} editable={firebaseSettingsWritable} /> : null}
                  attendanceHistory={history}
                  baseTuition={baseTuition} setBaseTuition={setBaseTuition}
                  schoolYear={schoolYear}   setSchoolYear={setSchoolYear}
                  tuitionDueDay={tuitionDueDay} setTuitionDueDay={setTuitionDueDay}
                  setZaloTpl={setZaloTpl}
                  sharedZaloTemplate={zaloTpl}
                  bankId={bankId}           setBankId={setBankId}
                  accountNo={accountNo}     setAccountNo={setAccountNo}
                  accountName={accountName} setAccountName={setAccountName}
                  scriptUrl={scriptUrl}
                  adminToken={adminToken}
                  requiresAdminToken={backendConfig.profile === 'legacy'}
                  dataSource={backendConfig.profile === 'firebase' ? 'firebase' : 'sheets'}
                  gsOk={gsOk}
                  cacheMeta={cacheMeta}
                  syncState={syncState}
                  saving={d.saving} loadData={loadData}
                  firebaseSettingsVersion={Number(appSettings?.version || 0)}
                  firebaseSettingsWritable={firebaseSettingsWritable}
                  onSaveFirebaseSettings={saveFirebaseSettings}
                  students={students} payments={payments} expenses={expenses} tlogs={tlogs} uClasses={uClasses} integrity={integrity}
                  monthlySummaries={monthlySummaries}
                  onTechnicalIssueTarget={openTechnicalIssueTarget}
                />
              </TabBoundary>
            )}
          </main>

          {isDesktop && (
            <footer
              style={{ textAlign:'center', paddingBottom:20, paddingTop:12, fontSize:11, fontWeight:700, color:'#cbd5e1', textTransform:'uppercase', letterSpacing:'0.3em' }}
              className="print:hidden"
            >
              LỚP TOÁN NK
            </footer>
          )}
        </div>
      </div>

      <BottomNav active={screen} set={goScreen} isDesktop={isDesktop} />
      {!isDesktop && screen !== 'settings' && screen !== 'reports' && <MobileActionFab actions={mobileQuickActions} label="Thao tác nhanh" />}
      <CommandPalette open={cmdOpen} onClose={() => setCmdOpen(false)} commands={commands} />

      <StudentModal
        open={showStudent}
        onClose={() => { setShowStudent(false); d.setEditStudent(null); }}
        editing={d.editStudent} uniqueClasses={uClasses} uniqueBranches={d.uniqueBranches}
        isSaving={d.isSaving('student')} onSave={async (f) => { await d.handleSaveStudent(f); setShowStudent(false); d.setEditStudent(null); }}
        existingIds={students.map(s => s.id)}
        tuitionAgreements={tuitionAgreements} onTuitionAction={d.handleTuitionRateChange}
      />
      <ClassModal
        open={showClass}
        onClose={() => { setShowClass(false); d.setEditClass(null); }}
        editing={d.editClass} isSaving={d.isSaving('class')}
        onSave={(f) => d.handleSaveClass(f).then(() => { setShowClass(false); d.setEditClass(null); })}
        uniqueBranches={d.uniqueBranches} teacherOptions={classTeacherOptions}
        onTuitionAction={d.handleTuitionRateChange}
      />
      <PaymentFormModal
        open={showPayment}
        onClose={() => { setShowPayment(false); d.setEditPayment(null); setPaymentDraft(null); }}
        students={students} classes={uClasses} baseTuition={baseTuition} isSaving={d.isSaving('payment')}
        teacherList={teacherList}
        payments={payments}
        tlogs={tlogs}
        tuitionAgreements={tuitionAgreements}
        tuitionPeriods={tuitionPeriods}
        onSave={savePaymentWithMonthlyPeriod}
        editingPayment={d.editPayment}
        initialPayment={paymentDraft}
        canConfirm={financeCanConfirm}
        canSave={d.editPayment?.status === 'confirmed' ? financeCanEdit && domainWriteReady('finance') : financeCanCreate}
      />
      <ExpenseFormModal
        open={showExpense}
        onClose={() => { setShowExpense(false); d.setEditExpense(null); }}
        expenses={expenses}
        isSaving={d.isSaving('expense')}
        onSave={d.handleSaveExpense}
        editingExpense={d.editExpense}
        canConfirm={financeCanConfirm}
        canSave={d.editExpense?.status === 'confirmed' ? financeCanEdit && domainWriteReady('finance') : financeCanCreate}
      />
      <DiaryModal
        open={showDiary}
        onClose={() => { setShowDiary(false); d.setEditDiary(null); setPreselectedDiaryClass(''); setPreselectedDiaryDate(''); setPreselectedDiaryCaDay(''); }}
        uniqueClasses={uClasses} students={students} isSaving={d.isSaving('lesson')}
        leaveRequests={leaveRequests}
        onSave={async (f) => {
          await d.handleSaveDiary(f);
          setShowDiary(false);
          d.setEditDiary(null);
          setPreselectedDiaryClass('');
          setPreselectedDiaryDate('');
          setPreselectedDiaryCaDay('');
        }}
        editingLog={d.editDiary} caDayOptions={caDayOptions}
        preselectedClassId={preselectedDiaryClass}
        preselectedDate={preselectedDiaryDate}
        preselectedCaDay={preselectedDiaryCaDay}
      />
      <BulkTransferModal
        open={showBulkXfer}
        onClose={() => { setShowBulkXfer(false); d.setBulkStudents([]); }}
        selectedStudents={d.bulkStudents} uniqueClasses={uClasses}
        isSaving={d.isSaving('student')} onConfirm={d.handleConfirmBulkTransfer}
      />

      {vStudent && <TabBoundary fallbackLabel="Hồ sơ học sinh"><StudentDetailModal initialSection={financeSource === vStudent.id ? 'finance' : 'overview'} hidden={studentProfileHidden || showStudent || showPayment || showBulkXfer || Boolean(d.vInvoice) || Boolean(delTarget)} dataPending={!liveReady} student={students.find(s => s.id === vStudent.id) || vStudent} classes={uClasses} tuitionAgreements={tuitionAgreements} tuitionPeriods={tuitionPeriods} expenses={expenses} dataError={initialLoadError} onRetry={() => void loadData()} onClose={() => { setVStudent(null); setFinanceSource(''); setStudentProfileHidden(false); }} tlogs={tlogs} payments={payments}
        onToggleStatus={domainWriteReady('training') ? d.handleToggleStudentStatus : undefined} onSaveNote={domainWriteReady('training') ? d.handleSaveNote : undefined} onSaveFacebook={domainWriteReady('training') ? d.handleSaveFacebook : undefined}
        onEdit={(s) => { d.setEditStudent(s); setShowStudent(true); }}
        onTransfer={domainWriteReady('enrollment') ? s => { d.setBulkStudents([s]); setShowBulkXfer(true); } : undefined}
        onCollectFee={financeCanCreate ? draft => { d.setEditPayment(null); d.setEditExpense(null); setPaymentDraft(draft); setShowPayment(true); } : undefined}
        onViewInvoice={(payment, view) => d.setVInvoice(payment, view || 'detail')}
        schoolYear={schoolYear} scoreDomain={scoreDomain} historyOffline={gsOk === false}
        centerName={centerName} bankId={bankId} accountNo={accountNo} accountName={accountName}
        key={vStudent.id} journalApi={journalApi} journalWritable={domainWriteReady('training')} monthlyReader={monthlyReader}
        onViewScores={s => { setScoreInitialClass(s.classId || ''); setScoreInitialStudent(s.id); setStudentProfileHidden(true); setScreen('scores'); }} /></TabBoundary>}
      {noticeStudent && <MonthlyNoticeModal
        open={Boolean(noticeStudent)}
        onClose={() => setNoticeStudent(null)}
        student={students.find(s => s.id === noticeStudent.id) || noticeStudent}
        tlogs={tlogs}
        payments={payments}
        expenses={expenses}
        tuitionAgreements={tuitionAgreements}
        tuitionPeriods={tuitionPeriods}
        centerName={centerName}
        bankId={bankId}
        accountNo={accountNo}
        accountName={accountName}
      />}
      {vDiary     && <DiaryDetailModal log={vDiary} onClose={() => setVDiary(null)} onEdit={(log) => { setVDiary(null); d.setEditDiary(log); setShowDiary(true); }} />}
      {d.vInvoice && <InvoiceModal
        payment={d.vInvoice}
        onClose={() => d.setVInvoice(null)}
        initialView={d.vInvoiceView}
        centerName={centerName} bankId={bankId} accountNo={accountNo} accountName={accountName} students={students} classes={uClasses}
        onEditDraft={d.vInvoice.status === 'draft' && financeCanCreate ? () => { const payment = d.vInvoice!; d.setVInvoice(null); d.setEditPayment(payment); setPaymentDraft(null); setShowPayment(true); } : undefined}
        onEditConfirmed={d.vInvoice.status === 'confirmed' && financeCanEdit ? () => { const payment = d.vInvoice!; d.setVInvoice(null); d.setEditPayment(payment); setPaymentDraft(null); setShowPayment(true); } : undefined}
        onVoid={financeCanVoid && (d.vInvoice.status === 'draft' || (d.vInvoice.status === 'confirmed' && !d.vInvoice.adjustmentCount)) ? () => { const payment = d.vInvoice!; d.setVInvoice(null); setDelTarget({ type:'payment', id:payment.docNum, expectedVersion:payment.version, name:`${payment.studentName} (${payment.docNum})` }); } : undefined}
      />}
      {vExpense   && <ExpenseModal
        expense={vExpense}
        onClose={() => setVExpense(null)}
        centerName={centerName}
        initialView={expenseInitialView}
        onEditDraft={vExpense.sourceType === 'expense' && vExpense.status === 'draft' && financeCanCreate ? () => { const expense = vExpense; setVExpense(null); d.setEditExpense(expense); setShowExpense(true); } : undefined}
        onEditConfirmed={vExpense.sourceType === 'expense' && vExpense.status === 'confirmed' && financeCanEdit ? () => { const expense = vExpense; setVExpense(null); d.setEditExpense(expense); setShowExpense(true); } : undefined}
        onVoid={vExpense.sourceType === 'expense' && financeCanVoid && (vExpense.status === 'draft' || vExpense.status === 'confirmed') ? () => { const expense = vExpense; setVExpense(null); setDelTarget({ type:'expense', id:expense.docNum, expectedVersion:expense.version, name:`${expense.description} (${expense.docNum})` }); } : undefined}
      />}
      {vFinance   && <FinanceDetailModal
        student={vFinance} classes={uClasses} payments={payments} expenses={expenses} tlogs={tlogs} tuitionPeriods={tuitionPeriods} baseTuition={baseTuition}
        onPeriodDecision={backendConfig.profile === 'firebase' && hasActionCapability(capabilities, 'finance.adjust') && domainWriteReady('finance') ? async (period, decision, reason) => {
          const saved = await d.handleAdjustTuitionPeriod({ studentId: period.studentId, periodStart: period.periodStart, amountDue: 0, expectedVersion: period.version, collectionDecision: decision, reason });
          if (!saved?.period) throw new Error('Chưa xác minh được kỳ học phí. Giữ nội dung và thử lại.');
          return saved.period;
        } : undefined}
        onCollectFee={financeCanCreate ? draft => { setVFinance(null); d.setEditPayment(null); d.setEditExpense(null); setPaymentDraft(draft); setShowPayment(true); } : undefined}
        onViewInvoice={(payment, view = 'detail') => { setVFinance(null); d.setVInvoice(payment, view); }}
        onClose={() => setVFinance(null)}
      />}
      {delTarget  && <DeleteModal target={delTarget} onClose={() => setDelTarget(null)} onConfirm={async (reason) => { await d.handleDelete({ ...delTarget!, reason }); setDelTarget(null); }} isSaving={d.isSaving('delete')} />}
    </div>
  );
}
