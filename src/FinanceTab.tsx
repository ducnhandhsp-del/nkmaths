import { FinanceCheck } from './FinanceCheck';
﻿/**
 * FinanceTab.tsx — v29.0
 * ✅ Áp layout compact kiểu Lớp & Học sinh: header + subtab + filter row
 * ✅ Giữ nguyên logic nghiệp vụ công nợ/startDate/endDate
 * ✅ [v28.1] Tính nợ chỉ từ tháng học sinh bắt đầu học (startDate-aware)
 * ✅ [v28.1] Tháng sau endDate không tính là nợ
 * ✅ [v28.1] Sổ cái: phân trang thay vì cắt cứng 30 bản ghi
 * ✅ [v28.2] Fix: Zalo URL bỏ ?text= (Zalo không hỗ trợ pre-fill qua URL)
 * ✅ [v28.2] Fix: CSV export theo đúng filter đang hiển thị
 * ✅ [v28.2] Fix: activeStudents dùng isStudentActive nhất quán
 * ✅ [v28.2] Fix: xoá khai báo [fM, fY] không dùng (dead code)
 * ✅ [v28.2] Chi tiêu: phân trang tương tự Sổ cái
 * ✅ [v28.2] Zalo: thêm nút copy message vào clipboard
 */
import React, { useMemo, useState, useCallback, useEffect, useRef } from 'react';
import { Plus, QrCode, TrendingDown, TrendingUp, Wallet, ReceiptText } from 'lucide-react';
import { fmtVND, capitalizeName, compareClassCode, digitsOnlyPhone, isStudentActive, normalizePaymentMethod, parseDMY, resolveTeacher } from './helpers';
import {
  classIdOf,
  getPaymentCollectorName,
  getPaymentTuitionPeriod,
  getPaymentReceiptPeriod,
  isConfirmedPayment,
  parsePeriod,
} from './measures';
import { Badge, Button, Pager, SearchBar, Select } from './dsComponents';
import { ActionableKpi, ActionableKpiGrid, DataTable, DateText, EmptyState, MobileRecordAction, MobileRecordList, MobileRecordMarker, MobileRecordRow, MobileRecordTextAction, MoneyText, MonthText, PageToolbar, ResponsiveDataViews, StatusBadge, ToolbarTabs, ZaloMark, useIsMobileViewport } from './uiSystem';
import type { Payment, Expense, Student, FinanceSub, TeachingLog, FinanceReconciliationSummary, TuitionAgreementRecord } from './types';
import type { TuitionStatus, TuitionAccountSummary } from './measures';
import { getTuitionPeriodMonth, getTuitionPeriodStatus, periodLabel } from './monthlyTuition';
import { buildFinanceDebtScope, isCollectibleDebt, hasActionableFinanceReview } from './financeDebtScope';
import { notify } from './uiSystem';

interface Props {
  financeSubtab?: FinanceSub;
  setFinanceSubtab?: (sub: FinanceSub) => void;
  payments: Payment[]; expenses: Expense[];
  students: Student[]; uClasses: any[]; tlogs: TeachingLog[];
  tuitionPeriods?: any[];
  tuitionAgreements?: TuitionAgreementRecord[];
  curMo: number; curYr: number;
  qF: string; setQF: (v: string) => void;
  fMo: string; setFMo: (v: string) => void;
  fTch: string; setFTch: (v: string) => void;
  fFC: string; setFFC: (v: string) => void;
  fSt: string; setFSt: (v: string) => void;
  pgF: number; setPgF: (p: number) => void;
  filtFin: Student[];
  isPaid: (sid: string, mo: number, yr: number) => boolean;
  baseTuition: number; schoolYear: string; tuitionDueDay: number;
  canCreateDocuments: boolean;
  onIssueTarget: (target: import('./types').TechnicalIssueTarget) => void;
  reconciliationReady: boolean;
  cachedAt?: string;
  canReconcile: boolean;
  reconciliation?: FinanceReconciliationSummary;
  reconciliationBusy?: boolean;
  onReconcile: () => Promise<any>;
  onViewInvoice: (p: Payment, view?: 'detail' | 'preview') => void;
  onViewFinance: (s: Student) => void;
  onMonthlyNotice?: (s: Student) => void;
  onShowFAB: (tab?: 'income' | 'expense', draft?: any) => void;
  onViewExpense: (e: Expense, view?: 'detail' | 'preview') => void;
}

type DebtStatus = TuitionStatus;

interface DebtTableRow {
  id: string;
  student: Student;
  unpaidCycleCount: number;
  dueCycleCount: number;
  overdueCycleCount: number;
  dueAmount: number;
  overdueAmount: number;
  hasReview: boolean;
  debtAmount: number;
  paidAmount: number;
  periodPayment?: Payment;
  lastPayment?: Payment;
  adjustedPayment: boolean;
  isInactive: boolean;
  isProblem: boolean;
  isWarning: boolean;
  status: DebtStatus;
  monthlyPeriod?: any;
  monthlyOpenPeriods: Array<{ id: string; label: string; balance: number; status: string }>;
  monthlyModel: boolean;
  actionPeriod?: any;
  actionStatus?: TuitionStatus;
}

const IPP = 25;
const LEDGER_IPP = 20; // phân trang sổ cái
const EXPENSE_IPP = 20; // phân trang chi tiêu
const FILTER_SELECT: React.CSSProperties = {
  height: 34,
  padding: '0 10px',
  border: '1.5px solid #e2e8f0',
  borderRadius: 8,
  fontSize: 12,
  fontWeight: 700,
  color: '#334155',
  background: 'white',
  cursor: 'pointer',
  outline: 'none',
};
const debtStatusMeta = (status: DebtStatus): { label: string; tone: 'success' | 'danger' | 'warning' | 'neutral' } => {
  if (status === 'paid') return { label: 'Đã thu', tone: 'success' };
  if (status === 'overdue') return { label: 'Quá hạn', tone: 'danger' };
  if (status === 'due') return { label: 'Cần thu', tone: 'warning' };
  if (status === 'needs_review') return { label: 'Cần kiểm tra', tone: 'warning' };
  if (status === 'inactive') return { label: 'Đã nghỉ', tone: 'neutral' };
  if (status === 'not_started') return { label: 'Chưa nhập học tại kỳ này', tone: 'neutral' };
  if (status === 'no_schedule') return { label: 'Chưa có lịch', tone: 'neutral' };
  if (status === 'not_due') return { label: 'Chưa đến kỳ', tone: 'neutral' };
  return { label: 'Chưa đến kỳ', tone: 'neutral' };
};

export const toDebtActionStatus = (status: ReturnType<typeof getTuitionPeriodStatus>): TuitionStatus => {
  if (status === 'paid') return 'paid';
  if (status === 'overdue') return 'overdue';
  if (status === 'unpaid' || status === 'partial') return 'due';
  if (status === 'reviewRequired') return 'needs_review';
  return 'not_due';
};

/* ── MonthSelect — picker T/YYYY không phụ thuộc locale ── */
function MonthSelect({ value, onChange, allowAll = true, title, style, allLabel = 'Tất cả tháng' }: { value: string; onChange: (v: string) => void; allowAll?: boolean; title?: string; style?: React.CSSProperties; allLabel?: string }) {
  const options = React.useMemo(() => {
    const now = new Date();
    const list = allowAll ? [{ value: '', label: allLabel }] : [];
    for (let i = 0; i < 24; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const m = d.getMonth() + 1;
      const y = d.getFullYear();
      const v = `${String(m).padStart(2,'0')}/${y}`;
      list.push({ value: v, label: `T${m}/${y}` });
    }
    return list;
  }, [allowAll, allLabel]);
  return (
    <select value={value} onChange={e => onChange(e.target.value)}
      title={title} aria-label={title} style={{ ...FILTER_SELECT, ...style }}>
      {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

function paymentClassId(p: Payment, students: Student[]): string {
  const raw = p as any;
  return String(raw.maLop || raw.MaLop || raw['Mã Lớp'] || raw.classId || students.find(s => s.id === p.studentId)?.classId || '');
}

function paymentCollector(p: Payment, students: Student[], classes: any[]): string {
  const direct = getPaymentCollectorName(p);
  if (direct) return resolveTeacher(direct) || direct;

  const classId = paymentClassId(p, students).trim();
  const student = students.find(s => s.id === p.studentId);
  const cls = classes.find(c => classIdOf(c) === classId);
  const teacher = String(student?.teacher || cls?.GiaoVien || cls?.['Giáo viên'] || cls?.teacherName || '').trim();
  return teacher ? (resolveTeacher(teacher) || teacher) : '—';
}

export default function FinanceTab({
  financeSubtab,
  setFinanceSubtab,
  payments, expenses, students, uClasses, tlogs, tuitionPeriods = [], tuitionAgreements = [],
  curMo, curYr, qF, setQF, fMo, setFMo, fTch, setFTch, fFC, setFFC, fSt, setFSt,
  pgF, setPgF, baseTuition,
  onIssueTarget, reconciliationReady, cachedAt, canCreateDocuments, canReconcile, reconciliation, reconciliationBusy,
  onReconcile,
  onViewInvoice, onViewFinance, onMonthlyNotice, onShowFAB, onViewExpense,
}: Props) {
  const finSub: FinanceSub = financeSubtab === 'debt' || financeSubtab === 'expense' || financeSubtab === 'ledger'
    ? financeSubtab
    : 'debt';
  const collectionPending = useRef(false);

  const makeZaloMsg = (s: Student, debtAmount: number) => {
    const amount = debtAmount;
    return `Chào phụ huynh em ${s.name || ''}, LỚP TOÁN NK thông báo kỳ học phí hiện tại của em đang cần thu, số tiền ${fmtVND(amount)}. Phụ huynh vui lòng kiểm tra và thanh toán giúp lớp. Em cảm ơn ạ.`;
  };
  const debtStatusFilter: 'all' | 'review' | 'collected' | 'due' | 'overdue' =
    fSt === 'review' || fSt === 'collected' || fSt === 'due' || fSt === 'overdue' ? fSt : 'all';
  const debtListRef = useRef<HTMLDivElement>(null);
  const ledgerListRef = useRef<HTMLDivElement>(null);
  const expenseListRef = useRef<HTMLDivElement>(null);
  const scrollTo = (ref: React.RefObject<HTMLDivElement | null>) => {
    window.requestAnimationFrame(() => ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };
  // Phân trang sổ cái
  const [pgLedger, setPgLedger] = useState(1);
  const [lFilterMo, setLFilterMo] = useState('');
  const [lFilterCls, setLFilterCls] = useState('');
  const [ledgerQuery, setLedgerQuery] = useState('');
  const isMobileViewport = useIsMobileViewport();
  // FIX Bug 3: reset về trang 1 khi có phiếu mới (optimistic update thêm vào đầu)
  useEffect(() => { setPgLedger(1); }, [payments.length, lFilterMo, lFilterCls, ledgerQuery]);
  const filteredLedger = useMemo(() => {
    const [lFM, lFY] = (lFilterMo || '').split('/').map(Number);
    const q = ledgerQuery.trim().toLowerCase();
    return payments
      .map((payment, index) => ({ payment, index, ts: parseDMY(payment.date || '') || 0 }))
      .filter(({ payment: p }) => {
      if (lFilterMo) {
        const period = getPaymentReceiptPeriod(p);
        if (!period || period.m !== lFM || period.y !== lFY) return false;
      }
      if (lFilterCls) {
        if (paymentClassId(p, students) !== lFilterCls) return false;
      }
      if (q) {
        const haystack = `${p.docNum || ''} ${p.studentId || ''} ${p.studentName || ''}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
      })
      .sort((a, b) => b.ts - a.ts || b.index - a.index)
      .map(row => row.payment);
  }, [payments, lFilterMo, lFilterCls, ledgerQuery, students, isMobileViewport]);

  const pagedLedger = useMemo(() => {
    return filteredLedger.slice((pgLedger - 1) * LEDGER_IPP, pgLedger * LEDGER_IPP);
  }, [filteredLedger, pgLedger]);

  // Phân trang chi tiêu
  const [pgExpense, setPgExpense] = useState(1);
  const [eFilterMo, setEFilterMo] = useState('');
  const [eFilterSpender, setEFilterSpender] = useState('');
  // FIX Bug 3: reset về trang 1 khi có phiếu chi mới
  useEffect(() => { setPgExpense(1); }, [expenses.length, eFilterMo, eFilterSpender]);
  const filteredExpenses = useMemo(() => {
    const [eFM, eFY] = (eFilterMo || '').split('/').map(Number);
    return expenses.slice().reverse().filter(e => {
      if (eFilterMo) {
        const r = parsePeriod(e.date || '');
        if (!r || r.m !== eFM || r.y !== eFY) return false;
      }
      if (eFilterSpender && e.spender !== eFilterSpender) return false;
      return true;
    });
  }, [expenses, eFilterMo, eFilterSpender]);
  const pagedExpense = useMemo(() => {
    return filteredExpenses.slice((pgExpense - 1) * EXPENSE_IPP, pgExpense * EXPENSE_IPP);
  }, [filteredExpenses, pgExpense]);

  // Copy message to clipboard
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const copyMsg = useCallback((id: string, msg: string) => {
    navigator.clipboard?.writeText(msg).then(() => {
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    }).catch(() => {
      // Fallback khi clipboard API không có (HTTP / WebView)
      const ta = document.createElement('textarea');
      ta.value = msg; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    });
  }, []);

  const debtPeriodValue = fMo || '';
  const selectedDebtMonth = useMemo(() => {
    const [m, y] = debtPeriodValue.split('/').map(Number);
    return { m: m || curMo, y: y || curYr };
  }, [debtPeriodValue, curMo, curYr]);
  const debtScope = useMemo(() => buildFinanceDebtScope({
    month: debtPeriodValue, students, agreements: tuitionAgreements,
    periods: tuitionPeriods, payments, expenses,
  }), [debtPeriodValue, students, tuitionAgreements, tuitionPeriods, payments, expenses]);
  const periodsByKey = useMemo(() => new Map(tuitionPeriods.map(period => [`${period.studentId}/${period.id}`, period])), [tuitionPeriods]);
  const periodStudents = useMemo(() => new Set(tuitionPeriods.map(period => period.studentId)), [tuitionPeriods]);
  const paymentsByStudent = useMemo(() => {
    const grouped = new Map<string, Payment[]>();
    for (const payment of payments) {
      const group = grouped.get(payment.studentId) || [];
      group.push(payment); grouped.set(payment.studentId, group);
    }
    return grouped;
  }, [payments]);
  const buildDebtRow = useCallback((s: Student): DebtTableRow => {
    const scoped = (debtScope.rowsByStudent.get(s.id) || []).filter(item => item.status !== 'cancelled');
    const collectible = scoped.filter(isCollectibleDebt).filter(item =>
      debtStatusFilter === 'collected' || debtStatusFilter === 'review' ? false
        : debtStatusFilter === 'due' ? item.status !== 'overdue'
        : debtStatusFilter === 'overdue' ? item.status === 'overdue' : true);
    const due = collectible.filter(item => item.status !== 'overdue');
    const overdue = collectible.filter(item => item.status === 'overdue');
    const hasMonthlyModel = periodStudents.has(s.id);
    const hasReview = hasActionableFinanceReview(scoped);
    const liveOpen = collectible.filter(item => {
      const live = debtScope.liveByPeriod.get(`${s.id}/${item.periodId}`);
      return live && isCollectibleDebt(live);
    }).sort((a, b) => a.periodStart.localeCompare(b.periodStart));
    const action = liveOpen[0];
    const live = action ? debtScope.liveByPeriod.get(`${s.id}/${action.periodId}`) : undefined;
    const actionPeriod = action ? { ...periodsByKey.get(`${s.id}/${action.periodId}`), balance: live!.balance, status: live!.status } : undefined;
    const ids = new Set(scoped.map(item => item.periodId));
    const receiptDate = (payment: Payment) => parseDMY((payment as Payment & { paidDate?: string }).paidDate || payment.date || '');
    const periodPayments = (paymentsByStudent.get(s.id) || []).filter(payment => isConfirmedPayment(payment) && ids.has(String(payment.tuitionPeriodId || ''))
      && receiptDate(payment) <= parseDMY(debtScope.asOfDate));
    const periodPayment = periodPayments.slice().sort((a, b) => receiptDate(b) - receiptDate(a))[0];
    const status: TuitionStatus = overdue.length ? 'overdue' : due.length ? 'due'
      : hasReview ? 'needs_review' : scoped.some(item => item.status === 'paid') ? 'paid' : 'not_due';
    return {
      id: s.id, student: s, unpaidCycleCount: collectible.length,
      dueCycleCount: due.length, overdueCycleCount: overdue.length,
      dueAmount: due.reduce((sum, item) => sum + item.balance, 0),
      overdueAmount: overdue.reduce((sum, item) => sum + item.balance, 0),
      hasReview, debtAmount: collectible.reduce((sum, item) => sum + item.balance, 0),
      paidAmount: scoped.reduce((sum, item) => sum + item.collected - item.refunded, 0),
      periodPayment, lastPayment: periodPayment, adjustedPayment: false,
      isInactive: !isStudentActive(s), isProblem: status === 'overdue',
      isWarning: status === 'due' || hasReview, status,
      monthlyPeriod: actionPeriod, monthlyModel: hasMonthlyModel,
      monthlyOpenPeriods: collectible.map(item => ({
        id: item.periodId, label: periodLabel(periodsByKey.get(`${s.id}/${item.periodId}`)),
        balance: item.balance, status: item.status,
      })),
      actionPeriod, actionStatus: live ? toDebtActionStatus(live.status) : undefined,
    };
  }, [debtScope, debtStatusFilter, periodsByKey, periodStudents, paymentsByStudent]);
  const financeStudents = useMemo(() => students.filter(s => {
    if (fFC && s.classId !== fFC) return false;
    if (fTch && s.teacher !== fTch) return false;
    const q = qF.trim().toLowerCase();
    return !q || `${s.id} ${s.name} ${s.parentName || ''} ${s.parentPhone || ''}`.toLowerCase().includes(q);
  }), [fFC, fTch, qF, students]);
  useEffect(() => { setPgF(1); }, [qF, fFC, fTch, debtStatusFilter, debtPeriodValue, setPgF]);

  const financeCycleRows = useMemo(() => financeStudents.map(buildDebtRow), [buildDebtRow, financeStudents]);

  const debtTableRows = useMemo(() => financeCycleRows
    .filter(row => {
      if (debtStatusFilter === 'review' && !row.hasReview) return false;
      if (debtStatusFilter === 'due' && row.dueCycleCount === 0) return false;
      if (debtStatusFilter === 'overdue' && row.overdueCycleCount === 0) return false;
      if (debtStatusFilter === 'collected') {
        if (!row.periodPayment) return false;
      }
      if (debtStatusFilter === 'all' && row.debtAmount <= 0 && !row.hasReview) return false;
      const q = qF.trim().toLowerCase();
      if (!q) return true;
      const s = row.student;
      return `${s.id || ''} ${s.name || ''} ${s.parentName || ''} ${s.parentPhone || ''}`.toLowerCase().includes(q);
    })
    .sort((a, b) => {
      const rank = (row: DebtTableRow) => row.status === 'overdue' ? 0 : row.status === 'due' ? 1 : row.status === 'needs_review' ? 2 : row.status === 'paid' ? 3 : 4;
      return rank(a) - rank(b) || a.student.name.localeCompare(b.student.name, 'vi');
    }),
  [debtStatusFilter, financeCycleRows, qF, isMobileViewport, selectedDebtMonth, debtScope.asOfDate]);

  const pagedDebtRows = useMemo(() => debtTableRows.slice((pgF - 1) * IPP, pgF * IPP), [debtTableRows, pgF]);
  const classOptions = useMemo(() => [
    { value: '', label: 'Lớp' },
    ...uClasses
      .map(c => ({ value: c.MaLop, label: c.MaLop }))
      .filter(o => o.value)
      .sort((a, b) => compareClassCode(a.value, b.value)),
  ], [uClasses]);
  const expenseSpenderOptions = useMemo(() => [
    { value: '', label: 'Người chi' },
    ...[...new Set(expenses.map(e => e.spender).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, 'vi'))
      .map(v => ({ value: v, label: v })),
  ], [expenses]);
  const getDebtPeriodPayment = useCallback((row: DebtTableRow) => row.periodPayment || row.lastPayment, []);
  const getDebtPeriodAmount = useCallback((row: DebtTableRow) => {
    if (row.status === 'paid') return row.paidAmount;
    if (row.status === 'due' || row.status === 'overdue') return row.debtAmount;
    return 0;
  }, [baseTuition]);
  const getDebtDisplayAmount = useCallback(
    (row: DebtTableRow) => debtStatusFilter === 'collected'
      ? row.paidAmount
      : debtStatusFilter === 'due'
        ? row.dueAmount
        : debtStatusFilter === 'overdue'
          ? row.overdueAmount
          : getDebtPeriodAmount(row),
    [debtStatusFilter, getDebtPeriodAmount],
  );
  const getDebtPeriodStatus = useCallback((row: DebtTableRow): DebtStatus => (
    debtStatusFilter === 'due' && row.dueCycleCount > 0
      ? 'due'
      : debtStatusFilter === 'overdue' && row.overdueCycleCount > 0
        ? 'overdue'
        : debtStatusFilter === 'review' && row.hasReview
          ? 'needs_review'
          : row.status
  ), [debtStatusFilter]);
  const makePaymentDraft = useCallback((row: DebtTableRow) => {
    const s = row.student;
    if (row.monthlyModel && row.actionPeriod?.id) {
      const remainingAmount = Math.max(0, Number(row.actionPeriod.balance || 0));
      const periodMonth = getTuitionPeriodMonth(row.actionPeriod) || selectedDebtMonth;
      return {
        maHS: s.id,
        maLop: s.classId || '',
        soTien: remainingAmount > 0 ? remainingAmount : '',
        remainingAmount,
        isAdditionalReceipt: remainingAmount <= 0,
        tuitionPeriodId: row.actionPeriod.id,
        agreementId: row.actionPeriod.agreementId,
        periodStart: row.actionPeriod.periodStart,
        periodEndExclusive: row.actionPeriod.periodEndExclusive,
        periodLabel: periodLabel(row.actionPeriod),
        thangHP: periodMonth.m,
        namHP: periodMonth.y,
      };
    }
    if (row.monthlyModel) {
      return {
        maHS: s.id,
        maLop: s.classId || '',
        thangHP: selectedDebtMonth.m,
        namHP: selectedDebtMonth.y,
        periodSelectionRequired: true,
      };
    }
    return { maHS: s.id, maLop: s.classId || '', periodSelectionRequired: true };
  }, [selectedDebtMonth]);

  const collectTuition = useCallback(async (row: DebtTableRow) => {
    if (!canCreateDocuments || !row.actionPeriod || collectionPending.current) return;
    collectionPending.current = true;
    try {
      const { readCollectibleTuitionPeriod } = await import('./data/adapters/firebase/tuitionPeriodReadBack');
      const period = await readCollectibleTuitionPeriod(row.student.id, row.actionPeriod.id);
      onShowFAB('income', makePaymentDraft({ ...row, actionPeriod: period }));
    } catch (error) {
      notify.error(error instanceof Error ? error.message : 'Không xác minh được kỳ học phí. Vui lòng thử lại.');
    } finally { collectionPending.current = false; }
  }, [canCreateDocuments, makePaymentDraft, onShowFAB]);

  const selectedMonthPayments = useMemo(() => {
    return payments.slice().reverse().filter(p => {
      if (!isConfirmedPayment(p)) return false;
      const period = getPaymentReceiptPeriod(p);
      if (period?.m !== selectedDebtMonth.m || period?.y !== selectedDebtMonth.y) return false;
      if (fFC && paymentClassId(p, students) !== fFC) return false;
      return financeStudents.some(student => student.id === p.studentId);
    });
  }, [fFC, payments, selectedDebtMonth, students, financeStudents]);

  const collectedAmount = selectedMonthPayments.reduce((sum, payment) => sum + (payment.amount || 0), 0);
  const financeSummary = useMemo<TuitionAccountSummary>(() => {
    const dueStudents = new Set<string>();
    const overdueStudents = new Set<string>();
    const collectibleStudents = new Set<string>();
    const reviewStudents = new Set<string>();
    let dueAmount = 0;
    let overdueAmount = 0;
    let dueCycleCount = 0;
    let overdueCycleCount = 0;
    debtTableRows.forEach(row => {
      const studentId = String(row.student.id || '').trim();
      dueAmount += Math.max(0, Number(row.dueAmount || 0));
      overdueAmount += Math.max(0, Number(row.overdueAmount || 0));
      dueCycleCount += row.dueCycleCount;
      overdueCycleCount += row.overdueCycleCount;
      if (studentId && row.dueCycleCount > 0) dueStudents.add(studentId);
      if (studentId && row.overdueCycleCount > 0) overdueStudents.add(studentId);
      if (studentId && row.dueCycleCount + row.overdueCycleCount > 0) collectibleStudents.add(studentId);
      if (studentId && row.hasReview) reviewStudents.add(studentId);
    });
    return {
      dueAmount,
      overdueAmount,
      totalOutstandingAmount: dueAmount + overdueAmount,
      dueCycleCount,
      overdueCycleCount,
      collectibleCycleCount: dueCycleCount + overdueCycleCount,
      dueStudentCount: dueStudents.size,
      overdueStudentCount: overdueStudents.size,
      collectibleStudentCount: collectibleStudents.size,
      reviewStudentCount: reviewStudents.size,
    };
  }, [debtTableRows]);

  const debtColumns = useMemo(() => [
    {
      key: 'studentId',
      label: 'Mã HS',
      width: '7%',
      render: (_: unknown, row: DebtTableRow) => {
        const s = row.student;
        return (
          <span style={{ display: 'block', opacity: row.isInactive ? 0.62 : 1, fontSize: 12, fontWeight: 900, color: s.id ? '#4f46e5' : '#94a3b8', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {s.id || '—'}
          </span>
        );
      },
    },
    {
      key: 'studentName',
      label: 'Tên học sinh',
      width: '21%',
      render: (_: unknown, row: DebtTableRow) => (
        <span style={{ display: 'block', opacity: row.isInactive ? 0.62 : 1, margin: 0, fontSize: 14, fontWeight: 900, color: row.isProblem ? '#be123c' : '#0f172a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {capitalizeName(row.student.name)}
        </span>
      ),
    },
    {
      key: 'class',
      label: 'Lớp',
      align: 'center' as const,
      width: '6%',
      render: (_: unknown, row: DebtTableRow) => row.student.classId ? <Badge color="indigo">{row.student.classId}</Badge> : <span style={{ color: '#94a3b8', fontWeight: 800 }}>—</span>,
    },
    {
      key: 'sessions',
      label: 'Số kỳ',
      align: 'center' as const,
      width: '14%',
      render: (_: unknown, row: DebtTableRow) => {
        return <button type="button" aria-label={`Xem các kỳ của ${row.student.name}`} onClick={event => { event.stopPropagation(); onViewFinance(row.student); }} title={row.monthlyOpenPeriods.map(period => `${period.label}: ${fmtVND(period.balance)}`).join(' · ')} style={{ color: '#334155', fontWeight: 900, fontSize: 12, whiteSpace: 'nowrap', border: 0, background: 'transparent', cursor: 'pointer' }}>{row.unpaidCycleCount} kỳ</button>;
      },
    },
    {
      key: 'amount',
      label: debtStatusFilter === 'collected' ? 'Đã đóng' : 'Còn thiếu',
      align: 'right' as const,
      width: '12%',
      render: (_: unknown, row: DebtTableRow) => {
        const periodStatus = getDebtPeriodStatus(row);
        return row.hasReview && row.debtAmount <= 0 && debtStatusFilter !== 'collected'
          ? <span title="Khoản chưa xác minh không được cộng vào nợ chắc chắn">—</span>
          : <MoneyText value={getDebtDisplayAmount(row)} compact tone={debtStatusFilter === 'collected' || periodStatus === 'paid' ? 'success' : periodStatus === 'overdue' ? 'danger' : undefined} />;
      },
    },
    {
      key: 'status',
      label: 'Trạng thái',
      align: 'center' as const,
      width: '11%',
      render: (_: unknown, row: DebtTableRow) => {
        const periodStatus = getDebtPeriodStatus(row);
        const meta = debtStatusMeta(periodStatus);
        return <StatusBadge domain="tuition" status={periodStatus} label={meta.label} tone={meta.tone} />;
      },
    },
    {
      key: 'actions',
      label: 'Thao tác',
      align: 'center' as const,
      width: '13%',
      render: (_: unknown, row: DebtTableRow) => {
        const s = row.student;
        const ph = digitsOnlyPhone(s.parentPhone);
        const sh = digitsOnlyPhone(s.studentPhone);
        const zaloPhone = sh.length >= 9 ? sh : ph;
        const receipt = getDebtPeriodPayment(row);
        const amount = getDebtPeriodAmount(row) || row.debtAmount || baseTuition;
        const periodStatus = getDebtPeriodStatus(row);
        const actionStatus = row.actionStatus || periodStatus;
        return (
          <div className="ltn-mobile-action-row" onClick={e => e.stopPropagation()} style={{ display: 'flex', justifyContent: 'center', gap: 6, flexWrap: 'wrap' }}>
            {(debtStatusFilter === 'collected' || actionStatus === 'paid') && receipt ? (
              <>
                <Button intent="primary" variant="outline" size="sm" onClick={() => onViewInvoice(receipt)}>Biên lai</Button>
                {canCreateDocuments && <button type="button" aria-label="Thêm phiếu thu" title="Thêm phiếu thu" onClick={() => onShowFAB('income', makePaymentDraft(row))} style={{ width: 34, height: 34, padding: 0, borderRadius: 10, background: '#ecfdf5', border: '1px solid #bbf7d0', color: '#047857', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}><ReceiptText size={15} /></button>}
              </>
            ) : row.actionPeriod && canCreateDocuments && (actionStatus === 'due' || actionStatus === 'overdue') ? (
              <>
                <button
                  type="button"
                  aria-label="Thu học phí"
                  title="Thu học phí"
                  onClick={() => void collectTuition(row)}
                  style={{ width: 34, height: 34, padding: 0, borderRadius: 10, background: '#ecfdf5', border: '1px solid #bbf7d0', color: '#047857', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
                >
                  <ReceiptText size={15} />
                </button>
                {onMonthlyNotice && (
                  <button
                    type="button"
                    aria-label="Phiếu thông báo cuối tháng"
                    title="Phiếu cuối tháng (học tập + QR)"
                    onClick={() => onMonthlyNotice(s)}
                    style={{ width: 34, height: 34, padding: 0, borderRadius: 10, background: '#eef2ff', border: '1px solid #c7d2fe', color: '#4338ca', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
                  >
                    <QrCode size={15} />
                  </button>
                )}
                {zaloPhone.length >= 9 && (
                  <a
                    className="ltn-zalo-action"
                    href={`https://zalo.me/${zaloPhone}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => copyMsg(s.id, makeZaloMsg(s, Number(row.actionPeriod?.balance || 0)))}
                    aria-label={copiedId === s.id ? 'Đã copy tin nhắn' : 'Copy tin nhắn và mở Zalo'}
                    title={copiedId === s.id ? 'Đã copy tin nhắn' : 'Copy tin nhắn và mở Zalo'}
                    style={{ width: 34, height: 34, padding: 0, borderRadius: 10, border: `1px solid ${copiedId === s.id ? '#a7f3d0' : '#bfdbfe'}`, background: copiedId === s.id ? '#ecfdf5' : '#eef6ff', color: copiedId === s.id ? '#059669' : '#0068ff', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' }}
                  >
                    <ZaloMark size={18} />
                  </a>
                )}
              </>
            ) : (
              <span title="Không có thao tác khả dụng" aria-label={`Không có thao tác khả dụng cho ${s.name}`} style={{ color: '#cbd5e1', fontWeight: 900 }}>—</span>
            )}
          </div>
        );
      },
    },
  ], [baseTuition, canCreateDocuments, collectTuition, copiedId, copyMsg, debtStatusFilter, getDebtDisplayAmount, getDebtPeriodAmount, getDebtPeriodPayment, getDebtPeriodStatus, makePaymentDraft, makeZaloMsg, onMonthlyNotice, onShowFAB, onViewInvoice]);

  const ledgerColumns = useMemo(() => [
    {
      key: 'date',
      label: 'Ngày thu',
      width: '11%',
      render: (_: unknown, p: Payment) => <DateText value={p.date} />,
    },
    {
      key: 'student',
      label: 'Học sinh',
      width: '20%',
      render: (_: unknown, p: Payment) => {
        const st = students.find(s => s.id === p.studentId);
        return (
          <div style={{ minWidth: 0 }}>
            <p style={{ margin: 0, fontSize: 13, fontWeight: 900, color: st ? '#4f46e5' : '#0f172a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {capitalizeName(p.studentName) || '—'}
            </p>
            {p.status === 'draft' && <StatusBadge domain="general" status="draft" label="Phiếu chưa xác nhận" tone="warning" />}
            {p.status === 'voided' && <StatusBadge domain="general" status="voided" label="Đã hủy" tone="danger" />}
            {Number(p.adjustmentCount || 0) > 0 && <StatusBadge domain="general" status="adjusted" label={`${p.adjustmentCount} điều chỉnh`} tone="info" />}
          </div>
        );
      },
    },
    {
      key: 'classId',
      label: 'Lớp',
      align: 'center' as const,
      width: '9%',
      render: (_: unknown, p: Payment) => (
        <StatusBadge domain="general" status="class" label={paymentClassId(p, students) || '—'} tone="violet" dot={false} />
      ),
    },
    {
      key: 'period',
      label: 'Tháng học phí',
      align: 'center' as const,
      width: '11%',
      render: (_: unknown, p: Payment) => {
        const period = getPaymentTuitionPeriod(p);
        return period ? <MonthText month={period.m} year={period.y} /> : <span style={{ color: '#94a3b8', fontWeight: 800 }}>—</span>;
      },
    },
    {
      key: 'amount',
      label: 'Số tiền',
      align: 'right' as const,
      width: '12%',
      render: (_: unknown, p: Payment) => <MoneyText value={p.amount} tone="success" />,
    },
    {
      key: 'method',
      label: 'Hình thức',
      align: 'center' as const,
      width: '12%',
      render: (_: unknown, p: Payment) => (
        <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minHeight: 24, padding: '3px 8px', borderRadius: 999, background: '#f8fafc', border: '1px solid #e2e8f0', color: '#475569', fontSize: 11, fontWeight: 900, whiteSpace: 'nowrap' }}>
          {normalizePaymentMethod(p.method) || '—'}
        </span>
      ),
    },
    {
      key: 'collector',
      label: 'Người thu',
      width: '12%',
      render: (_: unknown, p: Payment) => {
        const collector = paymentCollector(p, students, uClasses);
        return (
          <span style={{ display: 'block', fontSize: 13, fontWeight: 800, color: collector !== '—' ? '#0f172a' : '#94a3b8', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {collector}
          </span>
        );
      },
    },
    {
      key: 'actions',
      label: 'Thao tác',
      align: 'center' as const,
      width: '13%',
      render: (_: unknown, p: Payment) => (
        <div onClick={e => e.stopPropagation()} style={{ display: 'flex', justifyContent: 'center', gap: 6, flexWrap: 'nowrap' }}>
          <Button intent="primary" variant="outline" size="sm" onClick={() => onViewInvoice(p, 'preview')}>Biên lai</Button>
        </div>
      ),
    },
  ], [onViewInvoice, students, uClasses]);

  const expenseColumns = useMemo(() => [
    {
      key: 'date',
      label: 'Ngày chi',
      width: '12%',
      render: (_: unknown, e: Expense) => <DateText value={e.date} />,
    },
    {
      key: 'description',
      label: 'Khoản chi',
      width: '28%',
      render: (_: unknown, e: Expense) => (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
          <span style={{ display: 'block', maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 13, fontWeight: 900, color: '#0f172a' }}>
            {e.description || '—'}
          </span>
          {e.status === 'draft' && <StatusBadge domain="general" status="draft" label="Phiếu chưa xác nhận" tone="warning" />}
          {e.status === 'voided' && <StatusBadge domain="general" status="voided" label="Đã hủy" tone="danger" />}
        </div>
      ),
    },
    {
      key: 'category',
      label: 'Hạng mục',
      width: '16%',
      render: (_: unknown, e: Expense) => (
        e.category
          ? <StatusBadge domain="general" status="category" label={e.category} tone="warning" />
          : <span style={{ color: '#94a3b8', fontWeight: 800 }}>—</span>
      ),
    },
    {
      key: 'amount',
      label: 'Số tiền',
      align: 'right' as const,
      width: '14%',
      render: (_: unknown, e: Expense) => <MoneyText value={e.amount} tone="danger" />,
    },
    {
      key: 'spender',
      label: 'Người chi',
      width: '16%',
      render: (_: unknown, e: Expense) => (
        <span style={{ display: 'block', fontSize: 13, fontWeight: 800, color: e.spender ? '#0f172a' : '#94a3b8', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {e.spender || '—'}
        </span>
      ),
    },
    {
      key: 'actions',
      label: 'Thao tác',
      align: 'center' as const,
      width: '14%',
      render: (_: unknown, e: Expense) => (
        <div onClick={event => event.stopPropagation()} style={{ display: 'flex', justifyContent: 'center', gap: 6, flexWrap: 'nowrap' }}>
          <Button intent="primary" variant="outline" size="sm" onClick={() => onViewExpense(e, 'preview')}>Phiếu chi</Button>
        </div>
      ),
    },
  ], [onViewExpense]);

  const financeTabs = (
    <ToolbarTabs
      tabs={[
        { id: 'debt' as FinanceSub, label: 'Công nợ' },
        { id: 'ledger' as FinanceSub, label: 'Phiếu thu' },
        { id: 'expense' as FinanceSub, label: 'Phiếu chi' },
      ]}
      active={finSub}
      onChange={id => {
        if (id === 'debt' && !fSt) setFSt('all');
        setFinanceSubtab?.(id);
      }}
    />
  );

  const financeFilterRow = (
    <>
      {finSub === 'debt' && (
        <>
          <MonthSelect value={debtPeriodValue} allLabel="Tất cả kỳ" title="Phạm vi kỳ học phí" onChange={v => { setFMo(v); setFSt('all'); setPgF(1); }} />
          <div className="finance-desktop-only">
            <Select value={fFC} onChange={v => { setFFC(v); setPgF(1); }} options={classOptions} size="md" style={{ width: 108, minWidth: 96 }} />
          </div>
          <div className="finance-search">
            <SearchBar value={qF} onChange={v => { setQF(v); setPgF(1); }} placeholder="Học sinh" width={116} size="md" />
          </div>
          <div className="finance-mobile-only">
            <Select
              value={fFC}
              onChange={v => { setFFC(v); setPgF(1); }}
              options={classOptions}
              size="md"
            />
          </div>
        </>
      )}
      {finSub === 'ledger' && (
        <>
          <MonthSelect allLabel="Tháng thu" title="Tháng thu" value={lFilterMo} onChange={v => { setLFilterMo(v); setPgLedger(1); }} />
          <div className="finance-desktop-only">
            <Select value={lFilterCls} onChange={v => { setLFilterCls(v); setPgLedger(1); }} options={classOptions} size="md" style={{ width: 108, minWidth: 96 }} />
          </div>
          <div className="finance-search">
            <SearchBar value={ledgerQuery} onChange={v => { setLedgerQuery(v); setPgLedger(1); }} placeholder="Học sinh/phiếu" width={128} size="sm" />
          </div>
          <div className="finance-mobile-only">
            <Select value={lFilterCls} onChange={v => { setLFilterCls(v); setPgLedger(1); }} options={classOptions} size="md" />
          </div>
        </>
      )}
      {finSub === 'expense' && (
        <>
          <MonthSelect allLabel="Tháng chi" title="Tháng chi" value={eFilterMo} onChange={v => { setEFilterMo(v); setPgExpense(1); }} />
          <Select value={eFilterSpender} onChange={v => { setEFilterSpender(v); setPgExpense(1); }} options={expenseSpenderOptions} size="md" style={{ width: 128, minWidth: 112 }} />
        </>
      )}
    </>
  );

  const focusDebtStatus = (status: 'review' | 'collected' | 'due' | 'overdue') => {
    setFinanceSubtab?.('debt');
    setFSt(debtStatusFilter === status ? 'all' : status);
    setPgF(1);
    scrollTo(debtListRef);
  };
  const ledgerEmptyText = 'Chưa có phiếu thu phù hợp';
  const ledgerEmptySub = 'Thử đổi tháng hoặc lớp.';
  const expenseEmptyText = 'Chưa có phiếu chi phù hợp';
  const expenseEmptySub = 'Thử đổi tháng hoặc người chi.';

  return (
    <div className="finance-workspace" data-view={finSub} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <style>{`
        .finance-tab-row{display:flex;align-items:center;gap:4px;max-width:100%;min-width:0}
        .finance-tab-row>.ltn-tab-strip{flex-shrink:1!important}
        @media(max-width:767px){.finance-tab-row{width:100%;justify-content:space-between}.finance-tab-row>.ltn-tab-strip button{padding-inline:8px!important}}
        @media(max-width:365px){.finance-tab-row>.ltn-tab-strip button{padding-inline:5px!important;font-size:12px!important}}
        @media(min-width:768px){.finance-workspace .ltn-actionable-kpi{min-height:76px!important;padding:10px 12px!important}}
        .finance-toolbar-filters{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
        .finance-toolbar-filters select{min-width:96px}
        .finance-mobile-only{display:none}
        @media(max-width:767px){
          .finance-toolbar-filters{width:100%;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
          .finance-toolbar-filters > *{width:100%!important;min-width:0!important}
          .finance-toolbar-filters select{width:100%!important;min-width:0!important}
          .finance-desktop-only{display:none!important}
          .finance-mobile-only{display:block!important}
          .finance-search{grid-column:1 / -1;order:2}
          .finance-workspace[data-view="debt"]{gap:6px!important}
          .finance-workspace[data-view="debt"] .finance-search{grid-column:2}
          .finance-workspace[data-view="debt"] .ltn-page-toolbar{gap:5px!important;padding:6px 10px!important}
          .finance-workspace[data-view="debt"] .ltn-page-toolbar-controls{gap:5px!important}
          .finance-workspace[data-view="debt"] .finance-toolbar-filters{gap:5px}
          .finance-workspace[data-view="debt"] .ltn-actionable-kpi{min-height:50px!important;padding:5px 7px!important}
          .finance-workspace[data-view="debt"] .ltn-actionable-kpi-icon{display:none!important}
          .finance-search > div{width:100%!important}
          .finance-search input{width:100%!important}
        }
      `}</style>
      <PageToolbar
        title={<h2 className="ltn-page-toolbar-title" style={{ fontSize: 22, fontWeight: 800, color: '#0f172a', textTransform: 'uppercase', letterSpacing: '0.04em', margin: 0 }}>{finSub === 'debt' ? 'Công nợ' : finSub === 'ledger' ? 'Phiếu thu' : 'Phiếu chi'}</h2>}
        hideActionsOnMobile
        actions={canCreateDocuments ? (
          <div style={{ display: 'flex', gap: 8 }}>
            {canCreateDocuments && <Button intent={finSub === 'expense' ? 'danger' : 'success'} size="sm" icon={<Plus size={13} />} onClick={() => onShowFAB(finSub === 'expense' ? 'expense' : 'income')}>
              {finSub === 'expense' ? 'Thêm phiếu chi' : 'Thêm phiếu thu'}
            </Button>}
          </div>
        ) : undefined}
      >
        <div className="finance-tab-row">
          {financeTabs}
          {finSub === 'debt' && canReconcile && <FinanceCheck report={reconciliation} ready={reconciliationReady}
            cachedAt={cachedAt} busy={reconciliationBusy} run={onReconcile} onOpen={onIssueTarget} />}
        </div>
        <div className="finance-toolbar-filters">{financeFilterRow}</div>
      </PageToolbar>

      {finSub === 'debt' && (
        <ActionableKpiGrid>
          <ActionableKpi
            icon={TrendingUp}
            value={<MoneyText value={collectedAmount} compact tone="success" />}
            label={`Thu trong T${selectedDebtMonth.m}/${selectedDebtMonth.y}`}
            sub={`${selectedMonthPayments.length} phiếu theo ngày thu`}
            tone="success"
            onClick={() => { setLFilterMo(`${String(selectedDebtMonth.m).padStart(2, '0')}/${selectedDebtMonth.y}`); setLFilterCls(fFC); setLedgerQuery(qF); setFinanceSubtab?.('ledger'); }}
            actionLabel="Xem phiếu thu theo ngày thu"
          />
          <div style={debtStatusFilter === 'all' ? { borderRadius: 14, boxShadow: '0 0 0 2px #4f46e5' } : undefined}>
            <ActionableKpi
              icon={Wallet}
              value={!tuitionPeriods.length ? '—' : <MoneyText value={financeSummary.totalOutstandingAmount} compact tone={financeSummary.totalOutstandingAmount > 0 ? 'danger' : 'success'} />}
              label={debtPeriodValue ? "Cần thu theo kỳ" : "Cần thu tất cả kỳ"}
              sub={`${financeSummary.collectibleStudentCount} học sinh · ${financeSummary.collectibleCycleCount} kỳ`}
              tone={financeSummary.totalOutstandingAmount > 0 ? 'danger' : 'success'}
              onClick={() => { setFSt('all'); setPgF(1); scrollTo(debtListRef); }}
              actionLabel="Xem tất cả cần thu"
            />
          </div>
          <div style={debtStatusFilter === 'due' ? { borderRadius: 14, boxShadow: '0 0 0 2px #d97706' } : undefined}>
            <ActionableKpi
              icon={Wallet}
              value={!tuitionPeriods.length ? '—' : <MoneyText value={financeSummary.dueAmount} compact tone={financeSummary.dueAmount > 0 ? 'warning' : 'success'} />}
              label="Đến hạn"
              sub={`${financeSummary.dueStudentCount} học sinh · ${financeSummary.dueCycleCount} kỳ`}
              tone={financeSummary.dueAmount > 0 ? 'warning' : 'success'}
              onClick={() => focusDebtStatus('due')}
              actionLabel="Lọc đến hạn"
            />
          </div>
          <div style={debtStatusFilter === 'overdue' ? { borderRadius: 14, boxShadow: '0 0 0 2px #e11d48' } : undefined}>
            <ActionableKpi
              icon={TrendingDown}
              value={!tuitionPeriods.length ? '—' : <MoneyText value={financeSummary.overdueAmount} compact tone={financeSummary.overdueAmount > 0 ? 'danger' : 'success'} />}
              label="Quá hạn"
              sub={`${financeSummary.overdueStudentCount} học sinh · ${financeSummary.overdueCycleCount} kỳ`}
              tone={financeSummary.overdueAmount > 0 ? 'danger' : 'success'}
              onClick={() => focusDebtStatus('overdue')}
              actionLabel="Lọc quá hạn"
            />
          </div>
        </ActionableKpiGrid>
      )}
      {finSub === 'debt' && debtStatusFilter !== 'all' && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '7px 12px', borderRadius: 10, background: debtStatusFilter === 'overdue' ? '#fff1f2' : '#fffbeb', border: `1px solid ${debtStatusFilter === 'overdue' ? '#fecdd3' : '#fde68a'}`, fontSize: 12.5, fontWeight: 750, color: debtStatusFilter === 'overdue' ? '#be123c' : '#92400e' }}>
          <span>Đang lọc: <strong>{debtStatusFilter === 'overdue' ? 'Quá hạn' : debtStatusFilter === 'due' ? 'Đến hạn' : debtStatusFilter === 'review' ? 'Cần kiểm tra' : 'Đã đóng'}</strong> ({debtTableRows.length} học sinh)</span>
          <Button size="xs" variant="outline" intent="neutral" onClick={() => { setFSt('all'); setPgF(1); }}>Xem tất cả</Button>
        </div>
      )}

      {/* ══ CÔNG NỢ ══ */}
      {finSub === 'debt' && (
        <div ref={debtListRef} style={{ display: 'grid', gap: 14 }}>
          <section>
          <ResponsiveDataViews desktop={<div className="fin-debt-desktop">
            <DataTable
              columns={debtColumns}
              data={pagedDebtRows}
              rowKey="id"
              emptyText="Không có học sinh phù hợp"
              emptySub="Thử đổi lớp hoặc trạng thái học phí."
              onRowClick={row => onViewFinance(row.student)}
              scrollX={false}
              density="compact"
              footer={<Pager page={pgF} total={debtTableRows.length} perPage={IPP} setPage={setPgF} showTotal />}
            />
          </div>} mobile={<div className="fin-debt-mobile" style={{ padding: 6 }}>

            {pagedDebtRows.length === 0 ? (
              <EmptyState text="Không có học sinh phù hợp" sub="Thử đổi bộ lọc công nợ." compact />
            ) : <MobileRecordList>{pagedDebtRows.map(row => {
              const s = row.student;
              const ph = digitsOnlyPhone(s.parentPhone);
              const sh = digitsOnlyPhone(s.studentPhone);
              const zaloPhone = ph || sh;
              const periodStatus = getDebtPeriodStatus(row);
              const actionStatus = row.actionStatus || periodStatus;
              const meta = debtStatusMeta(periodStatus);
              const receipt = getDebtPeriodPayment(row);
              const amount = getDebtDisplayAmount(row);
              const actionAmount = amount || row.debtAmount || baseTuition;
              const sessionLabel = row.monthlyModel
                ? `${row.monthlyOpenPeriods.length} kỳ`
                : `${row.unpaidCycleCount} kỳ`;
              const classId = s.classId || 'HS';
              return (
                <MobileRecordRow
                  key={`${s.id}-debt-card`}
                  marker={<MobileRecordMarker tone={meta.tone}>{classId}</MobileRecordMarker>}
                  title={capitalizeName(s.name)}
                  right={row.hasReview && row.debtAmount <= 0 && debtStatusFilter !== 'collected' ? <span>—</span> : <MoneyText value={amount} compact tone={periodStatus === 'paid' ? 'success' : periodStatus === 'overdue' ? 'danger' : undefined} />}
                  meta={`${debtPeriodValue ? `Kỳ T${selectedDebtMonth.m}/${selectedDebtMonth.y}` : 'Tất cả kỳ'} · ${sessionLabel}`}
                  note={<StatusBadge domain="tuition" status={periodStatus} label={meta.label} tone={meta.tone} />}
                  tone={meta.tone}
                  muted={row.isInactive}
                  onClick={() => onViewFinance(s)}
                  actions={(
                    <>
                      {(debtStatusFilter === 'collected' || actionStatus === 'paid') && receipt ? (
                        <>
                          <MobileRecordTextAction title="Biên lai" tone="primary" onClick={() => onViewInvoice(receipt)}>
                            Biên lai
                          </MobileRecordTextAction>
                          {canCreateDocuments && <MobileRecordAction title="Thêm phiếu thu" tone="success" onClick={() => onShowFAB('income', makePaymentDraft(row))}><ReceiptText size={15} /></MobileRecordAction>}
                        </>
                      ) : row.actionPeriod && canCreateDocuments && (actionStatus === 'due' || actionStatus === 'overdue') ? (
                        <>
                          <MobileRecordAction title="Thu học phí" tone="success" onClick={() => void collectTuition(row)}>
                            <ReceiptText size={15} />
                          </MobileRecordAction>
                          {onMonthlyNotice && (
                            <MobileRecordAction title="Phiếu cuối tháng (học tập + QR)" tone="primary" onClick={() => onMonthlyNotice(s)}>
                              <QrCode size={15} />
                            </MobileRecordAction>
                          )}
                          {zaloPhone.length >= 9 && (
                            <MobileRecordAction
                              title={copiedId === s.id ? 'Đã copy tin nhắn' : 'Nhắc phí Zalo'}
                              tone={copiedId === s.id ? 'success' : 'zalo'}
                              onClick={() => {
                                copyMsg(s.id, makeZaloMsg(s, Number(row.actionPeriod?.balance || 0)));
                                window.open(`https://zalo.me/${zaloPhone}`, '_blank', 'noopener,noreferrer');
                              }}
                            >
                              <ZaloMark size={18} />
                            </MobileRecordAction>
                          )}
                        </>
                      ) : null}
                    </>
                  )}
                />
              );
            })}</MobileRecordList>}
            <Pager page={pgF} total={debtTableRows.length} perPage={IPP} setPage={setPgF} showTotal />
          </div>} />
          </section>
        </div>
      )}

      {/* ══ SỔ CÁI — NO stat blocks ══ */}
      {finSub === 'ledger' && (
        <div ref={ledgerListRef}>
          <style>{`
            .finance-transaction-section{display:grid;gap:0;margin-bottom:16px}
          `}</style>
          <section className="finance-transaction-section">
            <ResponsiveDataViews desktop={<div className="fin-ledger-desktop">
              <DataTable
                columns={ledgerColumns}
                data={pagedLedger}
                rowKey={(p) => p.id || p.docNum || `${p.studentId}-${p.date}-${p.amount}`}
                emptyText={ledgerEmptyText}
                emptySub={ledgerEmptySub}
                onRowClick={p => onViewInvoice(p, 'detail')}
                scrollX={false}
                density="compact"
                footer={<Pager page={pgLedger} total={filteredLedger.length} perPage={LEDGER_IPP} setPage={setPgLedger} showTotal />}
              />
            </div>} mobile={<div className="fin-ledger-mobile" style={{ gap: 6, padding: 6 }}>
            {pagedLedger.length === 0 ? (
                <EmptyState text={ledgerEmptyText} sub={ledgerEmptySub} compact />
              ) : <MobileRecordList>{pagedLedger.map(p => {
                const period = getPaymentTuitionPeriod(p);
                const cls = paymentClassId(p, students);
                return (
                  <MobileRecordRow
                    key={p.id || p.docNum || `${p.studentId}-${p.date}-${p.amount}`}
                    marker={<MobileRecordMarker tone="success"><ReceiptText size={15} /></MobileRecordMarker>}
                    title={capitalizeName(p.studentName) || p.docNum || 'Phiếu thu'}
                    right={<MoneyText value={p.amount} tone="success" />}
                    meta={(
                      <>
                        <DateText value={p.date} /> · {period ? <MonthText month={period.m} year={period.y} /> : 'Chưa rõ kỳ'}{cls ? ` · ${cls}` : ''}
                      </>
                    )}
                    note={paymentCollector(p, students, uClasses) || 'Chưa rõ người thu'}
                    tone="success"
                    onClick={() => onViewInvoice(p, 'detail')}
                    actions={(
                      <>
                        <MobileRecordAction title="Biên lai" tone="primary" onClick={() => onViewInvoice(p, 'preview')}><ReceiptText size={15} /></MobileRecordAction>
                      </>
                    )}
                  />
                );
              })}</MobileRecordList>}
              <Pager page={pgLedger} total={filteredLedger.length} perPage={LEDGER_IPP} setPage={setPgLedger} showTotal />
            </div>} />
          </section>
        </div>
      )}
      {finSub === 'expense' && (
        <div ref={expenseListRef}>
          <ResponsiveDataViews desktop={<div className="fin-expense-desktop">
            <DataTable
              columns={expenseColumns}
              data={pagedExpense}
              rowKey={(e) => e.id || e.docNum || `${e.date}-${e.description}-${e.amount}`}
              emptyText={expenseEmptyText}
              emptySub={expenseEmptySub}
              onRowClick={e => onViewExpense(e, 'detail')}
              scrollX={false}
              density="compact"
              footer={<Pager page={pgExpense} total={filteredExpenses.length} perPage={EXPENSE_IPP} setPage={setPgExpense} showTotal />}
            />
          </div>} mobile={<div className="fin-expense-mobile" style={{ gap: 6, padding: 6 }}>
            {pagedExpense.length === 0 ? (
              <EmptyState text={expenseEmptyText} sub={expenseEmptySub} compact />
            ) : <MobileRecordList>{pagedExpense.map(e => (
                <MobileRecordRow
                  key={e.id || e.docNum || `${e.date}-${e.description}-${e.amount}`}
                  marker={<MobileRecordMarker tone="danger"><TrendingDown size={15} /></MobileRecordMarker>}
                  title={e.description || e.docNum || 'Phiếu chi'}
                  right={<MoneyText value={e.amount} tone="danger" />}
                  meta={<><DateText value={e.date} /> · {e.category || 'Chưa phân loại'}</>}
                  note={e.spender || 'Chưa rõ người chi'}
                  tone="danger"
                  onClick={() => onViewExpense(e, 'detail')}
                  actions={(
                    <>
                        <MobileRecordAction title="Phiếu chi" tone="primary" onClick={() => onViewExpense(e, 'preview')}><ReceiptText size={15} /></MobileRecordAction>
                    </>
                  )}
                />
            ))}</MobileRecordList>}
            <Pager page={pgExpense} total={filteredExpenses.length} perPage={EXPENSE_IPP} setPage={setPgExpense} showTotal />
          </div>} />
        </div>
      )}

    </div>
  );
}
