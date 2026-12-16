/**
 * ReportsTab.tsx
 * Dashboard bao cao chung: tong hop dao tao, van hanh va tai chinh tren mot man hinh.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Download,
  Printer,
  TrendingUp,
  UserPlus,
  Users,
} from 'lucide-react';
import { exportCSV, fixVietnameseText, fmtCompactVNDVi, fmtVND, isLessonOffLog, isStudentActive, normalizeClassCode, parseDMY } from './helpers';
import {
  getPaymentReceiptPeriod,
  getUniquePaidStudentIdsByReceiptPeriod,
  getTuitionAccountState,
  hasLegacyTuitionEvidence,
  isConfirmedExpense,
  isConfirmedPayment,
  summarizeTuitionAccounts,
  isStudentActiveInMonth,
  parsePeriod,
} from './measures';
import { Button } from './dsComponents';
import { MonthlyDrafts, type MonthlyReader } from './MonthlyDrafts';
import {
  ActionableKpi,
  ActionableKpiGrid,
  DateText,
  EmptyState,
  MoneyText,
  PageToolbar,
} from './uiSystem';
import type { CoreIntegritySummary, Expense, Payment, ReportsSub, Student, SummaryData } from './types';
import type { TuitionAgreementRecord, TuitionPeriodRecord } from './types';
import { buildTuitionAsOfReport } from './monthlyTuitionReporting';
import { getTuitionPeriodMonth, periodLabel } from './monthlyTuition';

interface Props {
  monthlyReader?: MonthlyReader;
  reportsSubtab?: ReportsSub;
  setReportsSubtab?: (sub: ReportsSub) => void;
  students: Student[];
  payments: Payment[];
  expenses: Expense[];
  tlogs: any[];
  uClasses: any[];
  summary: SummaryData | null;
  integrity?: CoreIntegritySummary;
  curMo: number;
  curYr: number;
  isPaid: (sid: string, mo: number, yr: number) => boolean;
  baseTuition: number;
  monthlySummaries?: Array<Record<string, any>>;
  canRebuildTuitionSnapshot?: boolean;
  onRebuildTuitionSnapshot?: (monthKey: string) => Promise<any>;
  tuitionAgreements?: TuitionAgreementRecord[];
  tuitionPeriods?: TuitionPeriodRecord[];
}

interface MonthlyRevenue {
  month: number;
  revenue: number;
  count: number;
}

interface ClassStudentRow {
  classId: string;
  className: string;
  teacher: string;
  students: number;
  paidThisMonth: number;
}

function readFirst(row: Record<string, any>, keys: string[]) {
  for (const key of keys) {
    const value = row[key];
    if (value !== undefined && value !== null && String(value).trim() !== '') return fixVietnameseText(value);
  }
  return '';
}

function classIdOf(c: Record<string, any>) {
  return normalizeClassCode(c);
}

function classNameOf(c: Record<string, any>) {
  return classIdOf(c) || 'Lớp học';
}

function teacherOf(c: Record<string, any>) {
  return readFirst(c, ['Giáo viên', 'GiaoVien', 'Giao Vien', 'GiÃ¡o viÃªn', 'teacherName', 'teacher']) || '—';
}

function todayBusinessIso() {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const part = (type: string) => parts.find(item => item.type === type)?.value || '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export default function ReportsTab({
  monthlyReader,
  students,
  payments,
  expenses,
  tlogs,
  uClasses,
  summary,
  integrity,
  curMo,
  curYr,
  isPaid,
  baseTuition,
  monthlySummaries = [],
  canRebuildTuitionSnapshot = false,
  onRebuildTuitionSnapshot,
  tuitionAgreements = [],
  tuitionPeriods = [],
}: Props) {
  const [filterMo, setFilterMo] = useState(curMo);
  const [filterYr, setFilterYr] = useState(curYr);
  const [snapshotBusy, setSnapshotBusy] = useState(false);
  const [tuitionAsOfDate, setTuitionAsOfDate] = useState(todayBusinessIso);
  const [showTuitionDetails, setShowTuitionDetails] = useState(false);
  const [showMissingAgreements, setShowMissingAgreements] = useState(false);
  const prevCurMoRef = useRef(curMo);
  const prevCurYrRef = useRef(curYr);
  const revenueSectionRef = useRef<HTMLElement | null>(null);
  const classSectionRef = useRef<HTMLElement | null>(null);
  const summarySectionRef = useRef<HTMLElement | null>(null);
  const scrollToSection = (ref: React.RefObject<HTMLElement | null>) => {
    ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  useEffect(() => {
    if (curMo !== prevCurMoRef.current || curYr !== prevCurYrRef.current) {
      if (filterMo === prevCurMoRef.current && filterYr === prevCurYrRef.current) {
        setFilterMo(curMo);
        setFilterYr(curYr);
      }
      prevCurMoRef.current = curMo;
      prevCurYrRef.current = curYr;
    }
  }, [curMo, curYr, filterMo, filterYr]);

  const prevMonth = () => {
    if (filterMo === 1) {
      setFilterMo(12);
      setFilterYr(y => y - 1);
    } else {
      setFilterMo(m => m - 1);
    }
  };

  const nextMonth = () => {
    if (filterMo === 12) {
      setFilterMo(1);
      setFilterYr(y => y + 1);
    } else {
      setFilterMo(m => m + 1);
    }
  };

  const isCurrentPeriod = filterMo === curMo && filterYr === curYr;
  const activeStudents = useMemo(() => students.filter(isStudentActive), [students]);
  const paymentsWithPeriod = useMemo(() => payments.filter(payment => isConfirmedPayment(payment) && Number(payment.amount) > 0).map(payment => ({
    payment,
    period: getPaymentReceiptPeriod(payment),
  })), [payments]);

  const monthlyRevenue = useMemo<MonthlyRevenue[]>(() => {
    const rows = Array.from({ length: 12 }, (_, index) => ({ month: index + 1, revenue: 0, count: 0 }));
    paymentsWithPeriod.forEach(({ payment, period }) => {
      if (period?.y !== filterYr) return;
      const row = rows[period.m - 1];
      if (!row) return;
      row.revenue += payment.amount || 0;
      row.count += 1;
    });
    return rows;
  }, [paymentsWithPeriod, filterYr]);

  const yearRevenue = useMemo(
    () => monthlyRevenue.reduce((sum, row) => sum + row.revenue, 0),
    [monthlyRevenue],
  );

  const monthPayments = useMemo(
    () => paymentsWithPeriod.filter(({ period }) => period?.m === filterMo && period?.y === filterYr),
    [paymentsWithPeriod, filterMo, filterYr],
  );
  const monthRevenue = monthPayments.reduce((sum, row) => sum + (row.payment.amount || 0), 0);
  const monthlyTuitionAccrual = useMemo(() => {
    const rows = Array.from({ length: 12 }, (_, index) => ({ month: index + 1, amount: 0, count: 0 }));
    tuitionPeriods.filter(period => String(period.status || '') !== 'cancelled').forEach(period => {
      const month = getTuitionPeriodMonth(period);
      if (!month || month.y !== filterYr) return;
      const monthEnd = `${filterYr}-${String(month.m).padStart(2, '0')}-${String(new Date(Date.UTC(filterYr, month.m, 0)).getUTCDate()).padStart(2, '0')}`;
      if (String(period.periodStart || '') > monthEnd) return;
      const row = rows[month.m - 1];
      row.amount += Math.max(0, Number(period.amountDue || 0));
      row.count += 1;
    });
    return rows;
  }, [filterYr, tuitionPeriods]);
  const monthTuitionAccrual = monthlyTuitionAccrual[filterMo - 1] || { month: filterMo, amount: 0, count: 0 };
  const monthExpenseCount = expenses.filter(expense => {
    if (!isConfirmedExpense(expense)) return false;
    if (Number(expense.amount) <= 0 && expense.sourceType !== 'tuition_refund_reversal') return false;
    const period = parsePeriod(expense.date || '');
    return period?.m === filterMo && period?.y === filterYr;
  }).length;

  const monthTlogs = useMemo(
    () => tlogs.filter(log => {
      const period = parsePeriod(log.rawDate || log.date || '');
      return period?.m === filterMo && period?.y === filterYr;
    }),
    [tlogs, filterMo, filterYr],
  );

  const attendanceTotals = useMemo(() => {
    const countedLogs = monthTlogs.filter(log => !isLessonOffLog(log));
    const present = countedLogs.reduce((sum, log) => sum + (log.present || 0), 0);
    const absent = countedLogs.reduce((sum, log) => sum + (log.absent || 0), 0);
    const excused = countedLogs.reduce((sum, log) => sum + (log.excused || 0), 0);
    const total = present + absent + excused;
    return {
      present,
      absent,
      excused,
      total,
      rate: total > 0 ? Math.round((present / total) * 100) : null,
    };
  }, [monthTlogs]);

  const avgStudentsPerMonth = useMemo(() => {
    const total = Array.from({ length: 12 }, (_, index) => index + 1)
      .reduce((sum, month) => sum + students.filter(s => isStudentActiveInMonth(s, { m: month, y: filterYr })).length, 0);
    return Math.round(total / 12);
  }, [students, filterYr]);

  const newStudentsThisMonth = useMemo(() => students.filter(student => {
    const ts = parseDMY(student.startDate || '');
    if (!ts) return false;
    const d = new Date(ts);
    return d.getMonth() + 1 === filterMo && d.getFullYear() === filterYr;
  }).length, [students, filterMo, filterYr]);

  const paidStudentIdsInReceiptMonth = useMemo(
    () => getUniquePaidStudentIdsByReceiptPeriod(payments, { m: filterMo, y: filterYr }),
    [filterMo, filterYr, payments],
  );

  const classStudentRows = useMemo<ClassStudentRow[]>(() => uClasses.map(cls => {
    const classId = classIdOf(cls);
    const period = { m: filterMo, y: filterYr };
    const classStudents = students.filter(student => student.classId === classId && isStudentActiveInMonth(student, period));
    return {
      classId,
      className: classNameOf(cls),
      teacher: teacherOf(cls),
      students: classStudents.length,
      paidThisMonth: classStudents.filter(student => paidStudentIdsInReceiptMonth.has(student.id)).length,
    };
  }).filter(row => row.classId || row.students > 0)
    .sort((a, b) => b.students - a.students || a.className.localeCompare(b.className, 'vi')),
  [filterMo, filterYr, paidStudentIdsInReceiptMonth, students, uClasses]);

  const maxRevenue = Math.max(...monthlyRevenue.map(row => row.revenue), 0);
  const yearlyReceiptCount = monthlyRevenue.reduce((sum, row) => sum + row.count, 0);
  const totalClassStudents = classStudentRows.reduce((sum, row) => sum + row.students, 0);
  const reportAsOfTs = useMemo(() => {
    const endOfSelectedMonth = new Date(filterYr, filterMo, 0, 23, 59, 59, 999).getTime();
    return Math.min(endOfSelectedMonth, Date.now());
  }, [filterMo, filterYr]);
  const reportSnapshotLabel = `cuối T${filterMo}/${filterYr}`;
  const monthlyTuitionAsOf = useMemo(() => buildTuitionAsOfReport({
    asOfDate: tuitionAsOfDate,
    students,
    agreements: tuitionAgreements,
    periods: tuitionPeriods,
    payments,
    expenses,
  }), [expenses, payments, students, tuitionAgreements, tuitionAsOfDate, tuitionPeriods]);
  const tuitionRowsNeedingAttention = useMemo(
    () => monthlyTuitionAsOf.rows.filter(row => row.status !== 'cancelled' && (row.balance > 0 || row.historyNeedsReview || row.requiresReview)),
    [monthlyTuitionAsOf.rows],
  );
  const monthlyStudentIds = useMemo(() => new Set(tuitionPeriods.map(period => String(period.studentId || ''))), [tuitionPeriods]);
  const tuitionCycleStates = useMemo(() => students
    .filter(student => !monthlyStudentIds.has(student.id) && hasLegacyTuitionEvidence(student.id, payments, tlogs))
    .map(student => getTuitionAccountState({
    student,
    classes: uClasses,
    payments,
    tlogs,
    baseTuition,
    asOfTs: reportAsOfTs,
  })), [baseTuition, monthlyStudentIds, payments, reportAsOfTs, students, tlogs, uClasses]);
  const liveTuitionSummary = useMemo(() => summarizeTuitionAccounts(tuitionCycleStates), [tuitionCycleStates]);
  const tuitionSnapshot = useMemo(() => monthlySummaries.find(row => String(row.monthKey || '') === `${filterYr}-${String(filterMo).padStart(2, '0')}` && row.domain === 'tuition_debt'), [filterMo, filterYr, monthlySummaries]);
  const tuitionSummary = tuitionSnapshot?.metrics || liveTuitionSummary;
  const tuitionDebtAmount = tuitionSummary.totalOutstandingAmount;
  const overdueTuitionAmount = tuitionSummary.overdueAmount;
  const reviewTuitionStates = tuitionCycleStates.filter(state => state.status === 'needs_review' || state.reviewReasons.length > 0);
  const tuitionExportRows = tuitionSnapshot ? (Array.isArray(tuitionSnapshot.rows) ? tuitionSnapshot.rows : []).map((item: any) => [
      `Đối soát công nợ ${reportSnapshotLabel}`,
      item.studentId,
      Number(item.outstandingAmount || 0),
      `${item.className || item.classId || 'Chưa có snapshot lớp'} | ${item.status} | Cycle ${item.cycleId}`,
    ]) : tuitionCycleStates
    .filter(state => state.status === 'due' || state.status === 'overdue' || state.status === 'needs_review' || state.reviewReasons.length > 0)
    .map(state => [
      `Đối soát công nợ ${reportSnapshotLabel}`,
      `${state.student.id} - ${state.student.name}`,
      state.totalOutstandingAmount,
      `${state.student.classId || 'Chưa xếp lớp'} | ${state.status} | Chu kỳ ${state.currentCycle.cycleIndex}: ${state.currentCycle.done}/${state.target} buổi | ${state.unpaidCollectibleCycles.length} chu kỳ cần thu`,
    ]);

  const rebuildTuitionSnapshot = async () => {
    if (!onRebuildTuitionSnapshot || snapshotBusy) return;
    setSnapshotBusy(true);
    try { await onRebuildTuitionSnapshot(`${filterYr}-${String(filterMo).padStart(2, '0')}`); }
    finally { setSnapshotBusy(false); }
  };

  const handleExport = () => {
    exportCSV(
      `bao-cao-thong-ke-${filterYr}`,
      ['Nhóm', 'Chỉ tiêu', 'Giá trị', 'Ghi chú'],
      [
        [`Công nợ cũ theo chu kỳ điểm danh ${reportSnapshotLabel}`, 'Tổng cần thu', tuitionDebtAmount, `${tuitionSummary.collectibleStudentCount} học sinh | ${tuitionSummary.collectibleCycleCount} chu kỳ`],
        [`Công nợ cũ theo chu kỳ điểm danh ${reportSnapshotLabel}`, 'Đến hạn', tuitionSummary.dueAmount, `${tuitionSummary.dueStudentCount} học sinh | ${tuitionSummary.dueCycleCount} chu kỳ`],
        [`Công nợ cũ theo chu kỳ điểm danh ${reportSnapshotLabel}`, 'Quá hạn', overdueTuitionAmount, `${tuitionSummary.overdueStudentCount} học sinh | ${tuitionSummary.overdueCycleCount} chu kỳ`],
        [`Công nợ cũ theo chu kỳ điểm danh ${reportSnapshotLabel}`, 'Cần kiểm tra', reviewTuitionStates.length, 'Không tự động cộng vào phải thu tháng'],
        ...tuitionExportRows.map(row => [`Công nợ cũ theo chu kỳ điểm danh ${reportSnapshotLabel}`, ...row.slice(1)]),
        ['Công nợ theo kỳ', 'Ngày đối soát', tuitionAsOfDate, 'Tính theo kỳ dịch vụ; tiền thu/hoàn theo ngày giao dịch thực tế'],
        ['Công nợ theo kỳ', 'Tổng phải thu', monthlyTuitionAsOf.totalDue, `${monthlyTuitionAsOf.rows.length} kỳ đã bắt đầu`],
        ['Công nợ theo kỳ', 'Đã thu ròng', monthlyTuitionAsOf.totalCollected, 'Chỉ phiếu thu xác nhận, trừ hoàn tiền đến ngày chốt'],
        ['Công nợ theo kỳ', 'Còn phải thu', monthlyTuitionAsOf.totalBalance, 'Số dư của các kỳ đã bắt đầu'],
        ['Công nợ theo kỳ', 'Quá hạn', monthlyTuitionAsOf.overdueBalance, 'Kỳ còn dư sau ngày kết thúc dịch vụ'],
        ['Công nợ theo kỳ', 'Cần rà soát', monthlyTuitionAsOf.reviewBalance, `${monthlyTuitionAsOf.reviewPeriodCount} kỳ; chưa cộng vào công nợ`],
        ['Công nợ theo kỳ', 'Chưa có thỏa thuận', monthlyTuitionAsOf.studentsWithoutAgreement.length, 'Không tự tạo khoản phải thu'],
        ...monthlyTuitionAsOf.rows.map(row => ['Chi tiết kỳ học phí', `${row.studentId} - ${row.studentName}`, row.balance, `${row.className || 'Chưa xếp lớp'} | T${row.tuitionMonth}/${row.tuitionYear} | ${periodLabel({ periodStart: row.periodStart, periodEndExclusive: row.periodEndExclusive })} | Phải thu ${fmtVND(row.amountDue)} | Đã thu ${fmtVND(row.collected)} | Hoàn ${fmtVND(row.refunded)}${row.historyNeedsReview ? ' | Cần rà soát lịch sử điều chỉnh' : ''}`]),
        ...monthlyTuitionAsOf.studentsWithoutAgreement.map(student => ['Chưa có thỏa thuận', `${student.id} - ${student.name}`, 0, 'Đang học tại ngày chốt; chưa cấu hình mức thu']),
        ['KPI', 'Thực thu năm', yearRevenue, `${paymentsWithPeriod.filter(({ period }) => period?.y === filterYr).length} phiếu thu`],
        ['KPI', 'Học phí phát sinh năm', monthlyTuitionAccrual.reduce((sum, row) => sum + row.amount, 0), `${monthlyTuitionAccrual.reduce((sum, row) => sum + row.count, 0)} kỳ học phí`],
        ['KPI', 'HS trung bình/tháng', avgStudentsPerMonth, 'Tính theo startDate/endDate hiện có'],
        ['KPI', 'Tỷ lệ chuyên cần', attendanceTotals.rate ?? '', `T${filterMo}/${filterYr}`],
        ['KPI', 'HS mới tháng này', newStudentsThisMonth, `T${filterMo}/${filterYr}`],
        ...monthlyRevenue.map(row => ['Thực thu tháng', `T${row.month}/${filterYr}`, row.revenue, `${row.count} phiếu`]),
        ...classStudentRows.map(row => ['Học sinh theo lớp', row.className, row.students, row.classId]),
      ],
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <style>{`
        .report-dashboard-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
        .report-section{background:white;border:1px solid #e2e8f0;border-radius:16px;box-shadow:0 1px 3px rgba(15,23,42,0.05);overflow:hidden}
        .report-section-head{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:14px 16px;border-bottom:1px solid #eef2f7}
        .report-section-title{margin:0;font-size:14px;font-weight:900;color:#334155;text-transform:uppercase;letter-spacing:.05em}
        .report-revenue-list{display:grid;gap:8px;padding:14px 16px}
        .report-revenue-row{display:grid;grid-template-columns:minmax(58px,.38fr) minmax(0,1fr) minmax(82px,.55fr);gap:10px;align-items:center;padding:10px 12px;border:1px solid #eef2f7;border-radius:12px;background:#fbfdff;min-width:0}
        .report-revenue-row.active{background:#ecfeff;border-color:#67e8f9}
        .report-revenue-row.best:not(.active){background:#f0fdf4;border-color:#86efac}
        .report-month-badge{height:30px;border-radius:9px;background:#eef2ff;color:#4f46e5;display:inline-flex;align-items:center;justify-content:center;font-size:12px;font-weight:950;white-space:nowrap;font-variant-numeric:tabular-nums}
        .report-revenue-main{display:grid;gap:2px;min-width:0}
        .report-revenue-amount{font-size:16px;font-weight:950;color:#047857;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-variant-numeric:tabular-nums}
        .report-revenue-sub{font-size:11px;font-weight:850;color:#64748b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .report-revenue-delta{justify-self:end;text-align:right;min-width:0;font-size:12px;font-weight:950;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-variant-numeric:tabular-nums}
        .report-revenue-delta.up{color:#047857}
        .report-revenue-delta.down{color:#dc2626}
        .report-revenue-delta.flat{color:#64748b}
        .report-class-list{display:grid;gap:8px;padding:14px 16px}
        .report-class-row{display:grid;grid-template-columns:minmax(48px,64px) minmax(0,1fr) auto;gap:10px;align-items:center;padding:10px 12px;border:1px solid #eef2f7;border-radius:12px;background:#fbfdff}
        .report-class-code{font-size:15px;font-weight:950;color:#0f172a;white-space:nowrap}
        .report-class-teacher{font-size:12px;font-weight:850;color:#64748b;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
        .report-class-metrics{display:flex;align-items:center;gap:6px;margin-top:4px;min-width:0;overflow:hidden}
        .report-class-metric{min-width:0;max-width:100%;font-size:10.5px;font-weight:850;color:#64748b;background:#f1f5f9;border-radius:999px;padding:3px 7px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .report-class-count{font-size:13px;font-weight:950;color:#4f46e5;background:#eef2ff;border:1px solid #c7d2fe;border-radius:999px;padding:5px 10px;white-space:nowrap}
        .report-health-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px;padding:14px}
        .report-health-card{border:1px solid #eef2f7;border-radius:12px;background:#fbfdff;padding:11px 12px;display:grid;gap:5px}
        .report-health-top{display:flex;align-items:center;justify-content:space-between;gap:8px}
        .report-health-label{margin:0;font-size:11px;font-weight:900;color:#64748b;text-transform:uppercase;letter-spacing:.05em}
        .report-health-count{font-size:18px;font-weight:950;color:#0f172a}
        .report-health-detail{margin:0;font-size:11px;line-height:1.35;color:#94a3b8;font-weight:750}
        .report-health-ok{margin:14px;padding:14px 16px;border:1px solid #bbf7d0;border-radius:12px;background:#ecfdf5;display:flex;align-items:center;justify-content:space-between;gap:12px}
        .report-summary-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;padding:14px}
        .report-toolbar-actions{display:inline-flex;align-items:center;gap:6px;flex-shrink:0}
        .report-toolbar-actions button{min-width:54px;justify-content:center}
        @media(max-width:767px){
          .report-toolbar-row{width:100%;display:grid!important;grid-template-columns:minmax(0,1fr);gap:8px!important}
          .report-period-picker button{min-width:40px;min-height:40px}
          .report-period-picker{justify-self:start;flex-wrap:wrap;min-width:0;max-width:100%}
          .report-toolbar-actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));width:100%;max-width:100%;min-width:0;gap:8px;overflow:visible}
          .report-as-of-picker{grid-column:1 / -1;justify-content:space-between;white-space:normal!important;min-width:0}
          .report-as-of-picker input{min-width:0;max-width:150px;flex:0 1 150px}
          .report-as-of-label{display:inline;white-space:normal}
          .report-toolbar-actions button{min-width:50px;padding-left:9px!important;padding-right:9px!important}
          .report-dashboard-grid{grid-template-columns:1fr}
          .report-summary-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;padding:10px}
          .report-revenue-list{padding:10px}
          .report-section-head{padding:12px 14px}
          .report-revenue-row{grid-template-columns:minmax(58px,.36fr) minmax(0,1fr);gap:8px}
          .report-revenue-delta{grid-column:2;justify-self:start;text-align:left}
          .report-class-row{grid-template-columns:minmax(52px,72px) minmax(0,1fr) auto}
          .report-class-metrics{flex-wrap:wrap}
        }
      `}</style>

      <PageToolbar
        title="Báo cáo"
        controlsStyle={{ flexWrap: 'wrap', flex: '1 1 auto' }}
      >
        <div className="report-toolbar-row" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'nowrap' }}>
          <div className="report-period-picker" style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: 'white', border: '1px solid #e2e8f0', padding: '4px 8px', borderRadius: 10 }}>
            <span style={{fontSize:12,fontWeight:700}}>Tháng báo cáo</span>
            <button type="button" aria-label="Tháng trước" onClick={prevMonth} style={{ width: 26, height: 26, border: 'none', background: 'transparent', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 6, flexShrink: 0 }}>
              <ChevronLeft size={13} color="#64748b" />
            </button>
            <span style={{ fontSize: 12, fontWeight: 800, color: '#0f172a', minWidth: 62, textAlign: 'center', whiteSpace: 'nowrap' }}>T{filterMo}/{filterYr}</span>
            <button type="button" aria-label="Tháng sau" onClick={nextMonth} style={{ width: 26, height: 26, border: 'none', background: 'transparent', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 6, flexShrink: 0 }}>
              <ChevronRight size={13} color="#64748b" />
            </button>
            {!isCurrentPeriod && (
              <button type="button" onClick={() => { setFilterMo(curMo); setFilterYr(curYr); }} style={{ padding: '3px 8px', border: 'none', background: '#eef2ff', color: '#4f46e5', fontSize: 10, fontWeight: 900, cursor: 'pointer', borderRadius: 999, flexShrink: 0 }}>
                Tháng này
              </button>
            )}
          </div>
          <div className="report-toolbar-actions">
            <label className="report-as-of-picker" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11, fontWeight: 800, color: '#475569', whiteSpace: 'nowrap' }}>
              <span className="report-as-of-label">Công nợ tính đến ngày</span>
              <input type="date" value={tuitionAsOfDate} max={todayBusinessIso()} onChange={event => { if (event.target.value && event.target.value <= todayBusinessIso()) setTuitionAsOfDate(event.target.value); }} aria-label="Công nợ tính đến ngày" style={{ height: 32, border: '1px solid #cbd5e1', borderRadius: 8, padding: '0 7px', fontSize: 12, color: '#0f172a', background: '#fff' }} />
            </label>
            <Button intent="success" size="sm" icon={<Download size={13} />} onClick={handleExport}>Xuất CSV</Button>
            <Button intent="neutral" size="sm" icon={<Printer size={13} />} onClick={() => window.print()}>
              In báo cáo
            </Button>
          </div>
        </div>
      </PageToolbar>

      {monthlyReader && <MonthlyDrafts read={monthlyReader} month={String(filterYr)+'-'+String(filterMo).padStart(2,'0')}
        chooseMonth={next=>{const [year,month]=next.split('-').map(Number);setFilterYr(year);setFilterMo(month);}}/>}

      <ActionableKpiGrid>
        <ActionableKpi
          icon={TrendingUp}
          value={<MoneyText value={yearRevenue || summary?.totalRevenue || 0} compact tone="success" />}
          label={`Thực thu năm ${filterYr}`}
          sub={`${paymentsWithPeriod.filter(({ period }) => period?.y === filterYr).length} phiếu thu`}
          tone="success"
          onClick={() => scrollToSection(revenueSectionRef)}
          actionLabel="Xem"
        />
        <ActionableKpi
          icon={Users}
          value={avgStudentsPerMonth}
          label="HS trung bình/tháng"
          sub={`${activeStudents.length} HS đang học hiện tại`}
          tone="primary"
          onClick={() => scrollToSection(classSectionRef)}
          actionLabel="Xem"
        />
        <ActionableKpi
          icon={BarChart3}
          value={attendanceTotals.rate === null ? '—' : `${attendanceTotals.rate}%`}
          label="Tỷ lệ chuyên cần"
          sub={`${attendanceTotals.total} lượt điểm danh T${filterMo}`}
          tone={attendanceTotals.rate !== null && attendanceTotals.rate >= 85 ? 'success' : 'warning'}
          onClick={() => scrollToSection(summarySectionRef)}
          actionLabel="Xem"
        />
        <ActionableKpi
          icon={UserPlus}
          value={newStudentsThisMonth}
          label="HS mới tháng này"
          sub={`T${filterMo}/${filterYr}`}
          tone="info"
          onClick={() => scrollToSection(classSectionRef)}
          actionLabel="Xem"
        />
      </ActionableKpiGrid>

      <section className="report-section" ref={summarySectionRef}>
        <div className="report-section-head">
            <h3 className="report-section-title">Thu chi và điểm danh T{filterMo}/{filterYr}</h3>
          <span style={{ fontSize: 12, fontWeight: 800, color: '#64748b' }}>
            {monthPayments.length} phiếu thu · {monthTlogs.filter(log => !isLessonOffLog(log)).length} buổi học · {monthTlogs.filter(isLessonOffLog).length} buổi nghỉ · công nợ theo kỳ ở báo cáo riêng
          </span>
        </div>
        <div className="report-summary-grid">
          {[
            { label: 'Thực thu tháng này', value: <MoneyText value={monthRevenue} compact tone="success" /> },
            { label: 'Học phí phát sinh', value: <MoneyText value={monthTuitionAccrual.amount} compact tone="primary" /> },
            { label: 'Phiếu chi trong tháng', value: monthExpenseCount },
            { label: 'Có mặt', value: attendanceTotals.present },
            { label: 'Vắng/Có phép', value: `${attendanceTotals.absent}/${attendanceTotals.excused}` },
          ].map(item => (
            <div key={item.label} style={{ border: '1px solid #eef2f7', borderRadius: 12, padding: '11px 12px', background: '#fbfdff', minWidth: 0 }}>
              <p style={{ margin: 0, fontSize: 11, fontWeight: 900, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '.06em' }}>{item.label}</p>
              <div style={{ marginTop: 4, fontSize: 18, fontWeight: 900, color: '#0f172a', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.value}</div>
            </div>
          ))}
        </div>
      </section>

      <section className="report-section">
        <div className="report-section-head">
          <div>
            <h3 className="report-section-title">Công nợ học phí theo kỳ tại <DateText value={tuitionAsOfDate} /></h3>
            <div style={{ marginTop: 4, fontSize: 11, color: '#64748b' }}>Số dư tính lại theo ngày chọn. Kỳ dịch vụ quyết định khoản phải thu; ngày thu và hoàn tiền chỉ quyết định dòng tiền đã phát sinh đến ngày chốt.</div>
          </div>
          <span style={{ fontSize: 12, fontWeight: 800, color: '#64748b' }}>{monthlyTuitionAsOf.rows.length} kỳ · {monthlyTuitionAsOf.studentsWithoutAgreement.length} HS chưa có thỏa thuận</span>
        </div>
        <div className="report-summary-grid">
          {[
            { label: 'Tổng phải thu', value: monthlyTuitionAsOf.totalDue, tone: '#0f172a' },
            { label: 'Đã thu ròng đến ngày chốt', value: monthlyTuitionAsOf.totalCollected, tone: '#047857' },
            { label: 'Còn phải thu', value: monthlyTuitionAsOf.totalBalance, tone: monthlyTuitionAsOf.totalBalance ? '#b91c1c' : '#047857' },
            { label: 'Trong đó quá hạn', value: monthlyTuitionAsOf.overdueBalance, tone: monthlyTuitionAsOf.overdueBalance ? '#b91c1c' : '#047857' },
            { label: `Cần rà soát (${monthlyTuitionAsOf.reviewPeriodCount} kỳ)`, value: monthlyTuitionAsOf.reviewBalance, tone: monthlyTuitionAsOf.reviewBalance ? '#b45309' : '#047857' },
          ].map(item => <div key={item.label} style={{ border: '1px solid #eef2f7', borderRadius: 12, padding: '11px 12px', background: '#fbfdff', minWidth: 0 }}><p style={{ margin: 0, fontSize: 11, fontWeight: 900, color: '#94a3b8', textTransform: 'uppercase' }}>{item.label}</p><div style={{ marginTop: 4, fontSize: 17, fontWeight: 900, color: item.tone }}><MoneyText value={item.value} compact /></div></div>)}
        </div>
        {monthlyTuitionAsOf.periodsNeedingHistoryReview > 0 && <div style={{ margin: '0 14px 12px', border: '1px solid #fde68a', borderRadius: 9, padding: '9px 11px', background: '#fffbeb', fontSize: 12, color: '#92400e' }}>{monthlyTuitionAsOf.periodsNeedingHistoryReview} kỳ có số tiền đã điều chỉnh nhưng chưa có nhật ký hiệu lực theo ngày; số dư lịch sử của các kỳ này cần đối chiếu thủ công.</div>}
        {tuitionRowsNeedingAttention.length > 0 ? <>
          <div style={{ padding: '0 14px 10px', fontSize: 12, color: '#475569' }}>
            {tuitionRowsNeedingAttention.length} kỳ cần xem · {fmtCompactVNDVi(tuitionRowsNeedingAttention.reduce((sum, row) => sum + row.balance, 0))}
            <button type="button" onClick={() => setShowTuitionDetails(value => !value)} style={{ marginLeft: 8, border: 0, background: 'transparent', color: '#4f46e5', fontWeight: 800, cursor: 'pointer' }}>
              {showTuitionDetails ? 'Thu gọn' : 'Xem chi tiết'}
            </button>
          </div>
          {showTuitionDetails && <div style={{ overflowX: 'auto', padding: '0 14px 14px' }}><table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}><thead><tr>{['Học sinh', 'Tháng HP / kỳ dịch vụ', 'Phải thu', 'Đã thu', 'Hoàn', 'Còn lại', 'Trạng thái'].map(title => <th key={title} style={{ textAlign: title === 'Học sinh' || title === 'Tháng HP / kỳ dịch vụ' ? 'left' : 'right', padding: '8px', color: '#64748b', borderBottom: '1px solid #e2e8f0', whiteSpace: 'nowrap' }}>{title}</th>)}</tr></thead><tbody>{tuitionRowsNeedingAttention.map(row => <tr key={`${row.studentId}-${row.periodId}`}><td style={{ padding: 8, borderBottom: '1px solid #f1f5f9' }}><strong>{row.studentName}</strong><div style={{ color: '#64748b', fontSize: 10 }}>{row.studentId} · {row.className || 'Chưa xếp lớp'}</div></td><td style={{ padding: 8, borderBottom: '1px solid #f1f5f9', whiteSpace: 'nowrap' }}>T{row.tuitionMonth}/{row.tuitionYear} · {periodLabel({ periodStart: row.periodStart, periodEndExclusive: row.periodEndExclusive })}</td>{[row.amountDue, row.collected, row.refunded, row.balance].map((value, index) => <td key={index} style={{ padding: 8, textAlign: 'right', borderBottom: '1px solid #f1f5f9', whiteSpace: 'nowrap' }}>{fmtVND(value)}</td>)}<td style={{ padding: 8, textAlign: 'right', borderBottom: '1px solid #f1f5f9', color: row.historyNeedsReview || row.requiresReview ? '#b45309' : row.overdue ? '#b91c1c' : '#475569', whiteSpace: 'nowrap' }}>{row.historyNeedsReview ? 'Rà soát lịch sử' : row.requiresReview ? 'Rà soát kỳ' : row.balance === 0 ? 'Đã đủ' : row.overdue ? 'Quá hạn' : 'Còn nợ'}</td></tr>)}</tbody></table></div>}
        </> : <EmptyState text="Chưa có kỳ học phí cần xem" sub="Các khoản thu cũ theo chu kỳ điểm danh không tự chuyển thành kỳ tháng." compact />}
        {monthlyTuitionAsOf.studentsWithoutAgreement.length > 0 && <div style={{ padding: '0 14px 14px', fontSize: 11, color: '#92400e' }}>
          {monthlyTuitionAsOf.studentsWithoutAgreement.length} học sinh chưa có mức thỏa thuận
          <button type="button" onClick={() => setShowMissingAgreements(value => !value)} style={{ marginLeft: 8, border: 0, background: 'transparent', color: '#4f46e5', fontWeight: 800, cursor: 'pointer' }}>{showMissingAgreements ? 'Thu gọn' : 'Xem danh sách'}</button>
          {showMissingAgreements && <div style={{ marginTop: 6 }}>{monthlyTuitionAsOf.studentsWithoutAgreement.map(student => `${student.name} (${student.id})`).join(', ')}</div>}
        </div>}
      </section>

      <div className="report-dashboard-grid">
        <section className="report-section" ref={revenueSectionRef}>
          <div className="report-section-head">
            <h3 className="report-section-title">Thống kê thực thu tháng ({filterYr})</h3>
            <span style={{ fontSize: 12, fontWeight: 800, color: '#64748b' }}>
            {fmtCompactVNDVi(yearRevenue)} · {yearlyReceiptCount} phiếu · phát sinh {fmtCompactVNDVi(monthlyTuitionAccrual.reduce((sum, row) => sum + row.amount, 0))}
            </span>
          </div>
          {yearRevenue <= 0 ? (
            <EmptyState text="Chưa có thực thu trong năm này" sub="Phiếu thu sẽ được tổng hợp theo ngày thu tại đây." compact />
          ) : (
            <div className="report-revenue-list">
              {monthlyRevenue.map(row => {
                const isActive = row.month === filterMo;
                const isBest = row.revenue > 0 && row.revenue === maxRevenue;
                const avgReceipt = row.count > 0 ? Math.round(row.revenue / row.count) : 0;
                const yearShare = yearRevenue > 0 ? Math.round((row.revenue / yearRevenue) * 100) : 0;
                return (
                  <div key={row.month} className={`report-revenue-row ${isActive ? 'active' : ''} ${isBest ? 'best' : ''}`}>
                    <span className="report-month-badge">T{row.month}/{String(filterYr).slice(2)}</span>
                    <div className="report-revenue-main">
                      <span className="report-revenue-amount" title={fmtVND(row.revenue)}>{fmtCompactVNDVi(row.revenue)}</span>
                      <span className="report-revenue-sub" title={`Trung bình ${fmtVND(avgReceipt)} / phiếu`}>
                        {row.count} phiếu · TB {fmtCompactVNDVi(avgReceipt)}
                      </span>
                    </div>
                    <span className="report-revenue-delta flat" title={`${yearShare}% doanh thu năm ${filterYr}`}>
                      {yearShare}% năm
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="report-section" ref={classSectionRef}>
          <div className="report-section-head">
            <h3 className="report-section-title">Học sinh có ghi danh trong tháng theo lớp</h3>
            <span style={{ fontSize: 12, fontWeight: 800, color: '#64748b' }}>{totalClassStudents} lượt ghi danh</span>
          </div>
          {classStudentRows.length === 0 ? (
            <EmptyState text="Chưa có dữ liệu lớp" sub="Danh sách lớp và sĩ số sẽ hiển thị tại đây." compact />
          ) : (
            <div className="report-class-list">
              {classStudentRows.map(row => {
                const sharePct = totalClassStudents > 0 ? Math.round((row.students / totalClassStudents) * 100) : 0;
                return (
                  <div key={row.classId || row.className} className="report-class-row">
                    <div className="report-class-code">{row.classId || '—'}</div>
                    <div style={{ minWidth: 0 }}>
                      <div className="report-class-teacher">{row.teacher || 'Chưa phân công'}</div>
                      <div className="report-class-metrics">
                        <span className="report-class-metric">Đã thu {row.paidThisMonth}/{row.students}</span>
                        <span className="report-class-metric">{sharePct}% tổng HS</span>
                      </div>
                    </div>
                    <div className="report-class-count">{row.students} HS</div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

    </div>
  );
}
