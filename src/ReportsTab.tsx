/**
 * ReportsTab.tsx
 * Bao cao tong hop 3 nhom doc lap (Tai chinh & Dong tien, Cong no hoc phi hien tai, Dao tao & Chuyen can).
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Printer,
} from 'lucide-react';
import {
  exportCSV,
  fixVietnameseText,
  fmtCompactVNDVi,
  fmtVND,
  isLessonOffLog,
  isStudentActive,
  normalizeClassCode,
  parseDMY,
} from './helpers';
import {
  getPaymentReceiptPeriod,
  getUniquePaidStudentIdsByReceiptPeriod,
  isConfirmedExpense,
  isConfirmedPayment,
  isStudentActiveInMonth,
  parsePeriod,
} from './measures';
import { buildFinanceDebtScope, hasActionableFinanceReview, isCollectibleDebt } from './financeDebtScope';
import { Button } from './dsComponents';
import type { MonthlyReader } from './MonthlyDraftsSection';
import {
  EmptyState,
  MoneyText,
  PageToolbar,
} from './uiSystem';
import type {
  CoreIntegritySummary,
  Expense,
  Payment,
  RentalPayment,
  ReportsSub,
  Student,
  SummaryData,
  TuitionAgreementRecord,
  TuitionPeriodRecord,
} from './types';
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
  rentalPayments?: RentalPayment[];
  rentalMonth?: string;
  rentalLoading?: boolean;
  onRentalMonthChange?: (monthKey: string) => void;
}

interface MonthlyCashRow {
  month: number;
  revenue: number;
  count: number;
  expense: number;
  expenseCount: number;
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

export default function ReportsTab({
  students,
  payments,
  expenses,
  tlogs,
  uClasses,
  curMo,
  curYr,
  tuitionAgreements = [],
  tuitionPeriods = [],
  rentalPayments = [],
  rentalMonth,
  rentalLoading = false,
  onRentalMonthChange,
}: Props) {
  const [filterMo, setFilterMo] = useState(curMo);
  const [filterYr, setFilterYr] = useState(curYr);
  const [showDebtDetails, setShowDebtDetails] = useState(false);
  const [showMissingAgreements, setShowMissingAgreements] = useState(false);
  const [showYearlyBreakdown, setShowYearlyBreakdown] = useState(true);
  const prevCurMoRef = useRef(curMo);
  const prevCurYrRef = useRef(curYr);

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

  const reportMonthKey = `${filterYr}-${String(filterMo).padStart(2, '0')}`;

  useEffect(() => {
    if (onRentalMonthChange && rentalMonth && rentalMonth !== reportMonthKey) {
      onRentalMonthChange(reportMonthKey);
    }
  }, [onRentalMonthChange, rentalMonth, reportMonthKey]);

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

  /* ── Nhóm 1: Tài chính & Dòng tiền (cùng logic ngày thu/chi với Overview & Finance) ── */
  const paymentsWithPeriod = useMemo(
    () => payments
      .filter(payment => isConfirmedPayment(payment) && Number(payment.amount) > 0)
      .map(payment => ({ payment, period: getPaymentReceiptPeriod(payment) })),
    [payments],
  );

  const expensesWithPeriod = useMemo(
    () => expenses
      .filter(expense => isConfirmedExpense(expense) && (Number(expense.amount) > 0 || expense.sourceType === 'tuition_refund_reversal'))
      .map(expense => ({ expense, period: parsePeriod(expense.date || '') })),
    [expenses],
  );

  const monthlyCash = useMemo<MonthlyCashRow[]>(() => {
    const rows: MonthlyCashRow[] = Array.from({ length: 12 }, (_, index) => ({
      month: index + 1,
      revenue: 0,
      count: 0,
      expense: 0,
      expenseCount: 0,
    }));
    paymentsWithPeriod.forEach(({ payment, period }) => {
      if (period?.y !== filterYr) return;
      const row = rows[period.m - 1];
      if (!row) return;
      row.revenue += Number(payment.amount || 0);
      row.count += 1;
    });
    expensesWithPeriod.forEach(({ expense, period }) => {
      if (period?.y !== filterYr) return;
      const row = rows[period.m - 1];
      if (!row) return;
      row.expense += Math.max(0, Number(expense.amount || 0));
      row.expenseCount += 1;
    });
    return rows;
  }, [paymentsWithPeriod, expensesWithPeriod, filterYr]);

  const yearRevenue = useMemo(
    () => monthlyCash.reduce((sum, row) => sum + row.revenue, 0),
    [monthlyCash],
  );
  const yearExpense = useMemo(
    () => monthlyCash.reduce((sum, row) => sum + row.expense, 0),
    [monthlyCash],
  );
  const yearlyReceiptCount = useMemo(
    () => monthlyCash.reduce((sum, row) => sum + row.count, 0),
    [monthlyCash],
  );

  const monthPayments = useMemo(
    () => paymentsWithPeriod.filter(({ period }) => period?.m === filterMo && period?.y === filterYr),
    [paymentsWithPeriod, filterMo, filterYr],
  );
  const monthTuitionRevenue = useMemo(
    () => monthPayments.reduce((sum, row) => sum + Number(row.payment.amount || 0), 0),
    [monthPayments],
  );

  const monthExpenses = useMemo(
    () => expensesWithPeriod.filter(({ period }) => period?.m === filterMo && period?.y === filterYr),
    [expensesWithPeriod, filterMo, filterYr],
  );
  const monthExpenseAmount = useMemo(
    () => monthExpenses.reduce((sum, row) => sum + Math.max(0, Number(row.expense.amount || 0)), 0),
    [monthExpenses],
  );
  const monthExpenseCount = monthExpenses.length;

  const validRentalPayments = useMemo(() => {
    if (rentalMonth && rentalMonth !== reportMonthKey) return [];
    return rentalPayments.filter(payment => {
      const typed = payment as RentalPayment & { status?: string };
      const txType = String(payment.transactionType || '');
      return typed.status !== 'voided'
        && txType !== 'refund'
        && txType !== 'reversal'
        && Number(payment.amount) > 0;
    });
  }, [rentalMonth, reportMonthKey, rentalPayments]);

  const monthRentalRevenue = useMemo(
    () => validRentalPayments.reduce((sum, payment) => sum + Number(payment.amount || 0), 0),
    [validRentalPayments],
  );
  const monthRentalCount = validRentalPayments.length;
  const rentalSyncing = rentalLoading && rentalMonth !== reportMonthKey;
  const monthNetCash = monthTuitionRevenue + monthRentalRevenue - monthExpenseAmount;
  const maxRevenue = Math.max(...monthlyCash.map(row => row.revenue), 0);

  /* ── Nhóm 2: Công nợ học phí hiện tại (100% cùng nguồn buildFinanceDebtScope với Tổng quan & Tài chính) ── */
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

  const debtScope = useMemo(() => buildFinanceDebtScope({
    month: '',
    students,
    agreements: tuitionAgreements,
    periods: tuitionPeriods,
    payments,
    expenses,
  }), [students, tuitionAgreements, tuitionPeriods, payments, expenses]);

  const collectibleRows = useMemo(
    () => debtScope.rows
      .filter(isCollectibleDebt)
      .slice()
      .sort((a, b) => (b.overdue ? 1 : 0) - (a.overdue ? 1 : 0)
        || a.periodStart.localeCompare(b.periodStart)
        || a.studentName.localeCompare(b.studentName, 'vi')),
    [debtScope.rows],
  );
  const dueRows = useMemo(() => collectibleRows.filter(row => row.status !== 'overdue'), [collectibleRows]);
  const overdueRows = useMemo(() => collectibleRows.filter(row => row.status === 'overdue'), [collectibleRows]);

  const collectibleAmount = useMemo(() => collectibleRows.reduce((sum, row) => sum + row.balance, 0), [collectibleRows]);
  const dueAmount = useMemo(() => dueRows.reduce((sum, row) => sum + row.balance, 0), [dueRows]);
  const overdueAmount = useMemo(() => overdueRows.reduce((sum, row) => sum + row.balance, 0), [overdueRows]);

  const collectibleStudentCount = useMemo(() => new Set(collectibleRows.map(row => row.studentId)).size, [collectibleRows]);
  const dueStudentCount = useMemo(() => new Set(dueRows.map(row => row.studentId)).size, [dueRows]);
  const overdueStudentCount = useMemo(() => new Set(overdueRows.map(row => row.studentId)).size, [overdueRows]);

  const reviewRows = useMemo(
    () => debtScope.rows.filter(row => hasActionableFinanceReview([row])),
    [debtScope.rows],
  );
  const studentsWithoutAgreement = debtScope.report.studentsWithoutAgreement;

  /* ── Nhóm 3: Đào tạo & Chuyên cần ── */
  const monthTlogs = useMemo(
    () => tlogs.filter(log => {
      const period = parsePeriod(log.rawDate || log.date || '');
      return period?.m === filterMo && period?.y === filterYr;
    }),
    [tlogs, filterMo, filterYr],
  );

  const countedLessons = useMemo(() => monthTlogs.filter(log => !isLessonOffLog(log)).length, [monthTlogs]);
  const offLessons = useMemo(() => monthTlogs.filter(isLessonOffLog).length, [monthTlogs]);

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

  const totalClassStudents = useMemo(
    () => classStudentRows.reduce((sum, row) => sum + row.students, 0),
    [classStudentRows],
  );

  /* ── Xuất CSV thống nhất 3 nhóm (1 nguồn công nợ duy nhất) ── */
  const handleExport = () => {
    exportCSV(
      `bao-cao-thong-ke-T${filterMo}-${filterYr}`,
      ['Nhóm', 'Chỉ tiêu', 'Giá trị', 'Ghi chú'],
      [
        [`Tài chính T${filterMo}/${filterYr}`, 'Thu học phí tháng', monthTuitionRevenue, `${monthPayments.length} phiếu thu`],
        [`Tài chính T${filterMo}/${filterYr}`, 'Thu thuê phòng tháng', monthRentalRevenue, `${monthRentalCount} phiếu thu`],
        [`Tài chính T${filterMo}/${filterYr}`, 'Tổng chi tháng', monthExpenseAmount, `${monthExpenseCount} phiếu chi`],
        [`Tài chính T${filterMo}/${filterYr}`, 'Thu ròng (Thu - Chi)', monthNetCash, 'Học phí + Thuê phòng - Chi'],
        [`Tài chính T${filterMo}/${filterYr}`, `Thực thu học phí năm ${filterYr}`, yearRevenue, `${yearlyReceiptCount} phiếu thu`],
        [`Tài chính T${filterMo}/${filterYr}`, `Tổng chi năm ${filterYr}`, yearExpense, 'Các phiếu chi đã xác nhận'],
        ...monthlyCash.map(row => [
          `Dòng tiền ${filterYr}`,
          `T${row.month}/${filterYr}`,
          row.revenue - row.expense,
          `Thu ${fmtVND(row.revenue)} (${row.count} phiếu) | Chi ${fmtVND(row.expense)} (${row.expenseCount} phiếu)`,
        ]),
        ['Công nợ học phí hiện tại', 'Cần thu hiện tại', collectibleAmount, `${collectibleStudentCount} HS | ${collectibleRows.length} kỳ`],
        ['Công nợ học phí hiện tại', 'Đến hạn', dueAmount, `${dueStudentCount} HS | ${dueRows.length} kỳ`],
        ['Công nợ học phí hiện tại', 'Quá hạn', overdueAmount, `${overdueStudentCount} HS | ${overdueRows.length} kỳ`],
        ['Công nợ học phí hiện tại', `Học phí phát sinh T${filterMo}/${filterYr}`, monthTuitionAccrual.amount, `${monthTuitionAccrual.count} kỳ`],
        ...collectibleRows.map(row => [
          'Chi tiết công nợ hiện tại',
          `${row.studentId} - ${row.studentName}`,
          row.balance,
          `${row.className || 'Chưa xếp lớp'} | T${row.tuitionMonth}/${row.tuitionYear} | ${periodLabel({ periodStart: row.periodStart, periodEndExclusive: row.periodEndExclusive })} | Phải thu ${fmtVND(row.amountDue)} | Đã thu ${fmtVND(row.collected)} | ${row.overdue ? 'Quá hạn' : 'Đến hạn'}`,
        ]),
        [`Đào tạo & Chuyên cần T${filterMo}/${filterYr}`, 'Học sinh đang học', activeStudents.length, `TB ${avgStudentsPerMonth} HS/tháng năm ${filterYr}`],
        [`Đào tạo & Chuyên cần T${filterMo}/${filterYr}`, 'HS mới tháng này', newStudentsThisMonth, `T${filterMo}/${filterYr}`],
        [`Đào tạo & Chuyên cần T${filterMo}/${filterYr}`, 'Buổi dạy trong tháng', countedLessons, `${offLessons} buổi nghỉ | ${attendanceTotals.total} lượt điểm danh`],
        [`Đào tạo & Chuyên cần T${filterMo}/${filterYr}`, 'Tỷ lệ chuyên cần', attendanceTotals.rate ?? '', `Có mặt ${attendanceTotals.present} | Vắng ${attendanceTotals.absent} | Phép ${attendanceTotals.excused}`],
        ...classStudentRows.map(row => [
          `Sĩ số theo lớp T${filterMo}/${filterYr}`,
          row.className,
          row.students,
          `GV: ${row.teacher} | Đã thu ${row.paidThisMonth}/${row.students}`,
        ]),
      ],
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <style>{`
        .report-section{background:white;border:1px solid #e2e8f0;border-radius:16px;box-shadow:0 1px 3px rgba(15,23,42,0.05);overflow:hidden}
        .report-section-head{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:13px 16px;border-bottom:1px solid #eef2f7;flex-wrap:wrap}
        .report-section-title{margin:0;font-size:13.5px;font-weight:900;color:#1e293b;text-transform:uppercase;letter-spacing:.04em}
        .report-section-sub{font-size:12px;font-weight:800;color:#64748b}
        .report-summary-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;padding:14px}
        .report-kpi-card{border:1px solid #eef2f7;border-radius:12px;padding:12px 13px;background:#fbfdff;min-width:0;display:flex;flex-direction:column;gap:4px}
        .report-kpi-label{margin:0;font-size:11px;font-weight:900;color:#64748b;text-transform:uppercase;letter-spacing:.05em;white-space:normal;overflow:visible;text-overflow:clip;line-height:1.3}
        .report-kpi-val{font-size:19px;font-weight:950;color:#0f172a;line-height:1.2;font-variant-numeric:tabular-nums;min-width:0;overflow:hidden;text-overflow:ellipsis}
        .report-kpi-sub{font-size:11px;font-weight:750;color:#64748b;line-height:1.3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .report-subsection-bar{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:9px 16px;background:#f8fafc;border-top:1px solid #eef2f7;font-size:12px;font-weight:800;color:#475569}
        .report-toggle-btn{border:0;background:transparent;color:#4f46e5;font-size:12px;font-weight:850;cursor:pointer;padding:2px 4px;white-space:nowrap;flex-shrink:0}
        .report-revenue-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;padding:12px 14px 14px}
        .report-revenue-row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 11px;border:1px solid #eef2f7;border-radius:11px;background:#fbfdff;min-width:0;cursor:pointer;text-align:left;transition:border-color .15s,background .15s}
        .report-revenue-row:hover{border-color:#cbd5e1;background:#f8fafc}
        .report-revenue-row.active{background:#ecfeff;border-color:#22d3ee}
        .report-revenue-row.best:not(.active){background:#f0fdf4;border-color:#86efac}
        .report-month-badge{height:26px;padding:0 8px;border-radius:8px;background:#eef2ff;color:#4f46e5;display:inline-flex;align-items:center;justify-content:center;font-size:11.5px;font-weight:950;white-space:nowrap;flex-shrink:0;font-variant-numeric:tabular-nums}
        .report-revenue-main{display:grid;gap:1px;min-width:0;flex:1}
        .report-revenue-amount{font-size:14px;font-weight:950;color:#047857;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-variant-numeric:tabular-nums}
        .report-revenue-sub{font-size:10.5px;font-weight:800;color:#64748b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .report-class-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;padding:0 14px 14px}
        .report-class-row{display:grid;grid-template-columns:minmax(48px,64px) minmax(0,1fr) auto;gap:10px;align-items:center;padding:9px 11px;border:1px solid #eef2f7;border-radius:11px;background:#fbfdff}
        .report-class-code{font-size:14px;font-weight:950;color:#0f172a;white-space:nowrap}
        .report-class-teacher{font-size:11.5px;font-weight:850;color:#64748b;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
        .report-class-metrics{display:flex;align-items:center;gap:6px;margin-top:3px;min-width:0;overflow:hidden}
        .report-class-metric{min-width:0;max-width:100%;font-size:10.5px;font-weight:850;color:#64748b;background:#f1f5f9;border-radius:999px;padding:2px 7px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .report-class-count{font-size:12.5px;font-weight:950;color:#4f46e5;background:#eef2ff;border:1px solid #c7d2fe;border-radius:999px;padding:4px 9px;white-space:nowrap}
        .report-toolbar-actions{display:inline-flex;align-items:center;gap:6px;flex-shrink:0}
        @media(max-width:1023px){
          .report-revenue-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
        }
        @media(max-width:767px){
          .report-toolbar-row{width:100%;display:grid!important;grid-template-columns:minmax(0,1fr);gap:8px!important}
          .report-period-picker button{min-width:36px;min-height:36px}
          .report-period-picker{justify-self:start;flex-wrap:wrap;min-width:0;max-width:100%}
          .report-toolbar-actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));width:100%;gap:8px}
          .report-summary-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;padding:10px}
          .report-kpi-val{font-size:16.5px}
          .report-revenue-grid{grid-template-columns:1fr;padding:10px}
          .report-class-grid{grid-template-columns:1fr;padding:0 10px 10px}
          .report-section-head{padding:11px 12px}
          .report-subsection-bar{padding:8px 12px}
        }
        @media print{
          .report-section{break-inside:avoid;box-shadow:none;border-color:#cbd5e1}
          .report-toggle-btn,.report-toolbar-actions{display:none!important}
        }
      `}</style>

      <PageToolbar
        title="Báo cáo"
        controlsStyle={{ flexWrap: 'wrap', flex: '1 1 auto' }}
      >
        <div className="report-toolbar-row" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'nowrap' }}>
          <div className="report-period-picker" style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: 'white', border: '1px solid #e2e8f0', padding: '4px 8px', borderRadius: 10 }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: '#475569' }}>Tháng báo cáo</span>
            <button type="button" aria-label="Tháng trước" onClick={prevMonth} style={{ width: 26, height: 26, border: 'none', background: 'transparent', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 6, flexShrink: 0 }}>
              <ChevronLeft size={13} color="#64748b" />
            </button>
            <span style={{ fontSize: 12, fontWeight: 850, color: '#0f172a', minWidth: 62, textAlign: 'center', whiteSpace: 'nowrap' }}>T{filterMo}/{filterYr}</span>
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
            <Button intent="success" size="sm" icon={<Download size={13} />} onClick={handleExport}>Xuất CSV</Button>
            <Button intent="neutral" size="sm" icon={<Printer size={13} />} onClick={() => window.print()}>
              In báo cáo
            </Button>
          </div>
        </div>
      </PageToolbar>

      {/* Nhóm 1: Tài chính & Dòng tiền */}
      <section className="report-section">
        <div className="report-section-head">
          <h3 className="report-section-title">1. Tài chính & Dòng tiền T{filterMo}/{filterYr}</h3>
          <span className="report-section-sub">
            Năm {filterYr}: {fmtCompactVNDVi(yearRevenue)} ({yearlyReceiptCount} phiếu thu học phí)
          </span>
        </div>
        <div className="report-summary-grid">
          <div className="report-kpi-card">
            <p className="report-kpi-label">Thu học phí T{filterMo}</p>
            <div className="report-kpi-val" style={{ color: '#047857' }}>
              <MoneyText value={monthTuitionRevenue} compact tone="success" />
            </div>
            <div className="report-kpi-sub">{monthPayments.length} phiếu thu xác nhận</div>
          </div>
          <div className="report-kpi-card">
            <p className="report-kpi-label">Thu thuê phòng T{filterMo}</p>
            <div className="report-kpi-val" style={{ color: '#4f46e5' }}>
              {rentalSyncing ? 'Đang tải…' : <MoneyText value={monthRentalRevenue} compact tone="primary" />}
            </div>
            <div className="report-kpi-sub">
              {rentalSyncing ? `Đồng bộ T${filterMo}/${filterYr}` : `${monthRentalCount} phiếu thu thuê phòng`}
            </div>
          </div>
          <div className="report-kpi-card">
            <p className="report-kpi-label">Tổng chi T{filterMo}</p>
            <div className="report-kpi-val" style={{ color: monthExpenseAmount > 0 ? '#be123c' : '#64748b' }}>
              <MoneyText value={monthExpenseAmount} compact />
            </div>
            <div className="report-kpi-sub">{monthExpenseCount} phiếu chi trong tháng</div>
          </div>
          <div className="report-kpi-card">
            <p className="report-kpi-label">Thu ròng (Thu − Chi)</p>
            <div className="report-kpi-val" style={{ color: monthNetCash >= 0 ? '#047857' : '#dc2626' }}>
              {rentalSyncing ? 'Đang tải…' : <MoneyText value={monthNetCash} compact tone={monthNetCash >= 0 ? 'success' : 'danger'} />}
            </div>
            <div className="report-kpi-sub">Học phí + Thuê phòng − Chi</div>
          </div>
        </div>

        <div className="report-subsection-bar">
          <span>
            Dòng tiền 12 tháng năm {filterYr} (Thu học phí {fmtCompactVNDVi(yearRevenue)} · Chi {fmtCompactVNDVi(yearExpense)})
          </span>
          <button type="button" className="report-toggle-btn" onClick={() => setShowYearlyBreakdown(v => !v)}>
            {showYearlyBreakdown ? 'Thu gọn' : 'Xem 12 tháng'}
          </button>
        </div>
        {showYearlyBreakdown && (
          yearRevenue <= 0 && yearExpense <= 0 ? (
            <EmptyState text="Chưa có thu chi trong năm này" sub="Phiếu thu học phí và phiếu chi theo ngày thu/chi sẽ tổng hợp tại đây." compact />
          ) : (
            <div className="report-revenue-grid">
              {monthlyCash.map(row => {
                const isActive = row.month === filterMo;
                const isBest = row.revenue > 0 && row.revenue === maxRevenue;
                return (
                  <button
                    key={row.month}
                    type="button"
                    onClick={() => setFilterMo(row.month)}
                    className={`report-revenue-row ${isActive ? 'active' : ''} ${isBest ? 'best' : ''}`}
                    title={`Chọn xem báo cáo T${row.month}/${filterYr}`}
                  >
                    <span className="report-month-badge">T{row.month}/{String(filterYr).slice(2)}</span>
                    <div className="report-revenue-main">
                      <span className="report-revenue-amount">{fmtCompactVNDVi(row.revenue)}</span>
                      <span className="report-revenue-sub">
                        {row.count} phiếu thu{row.expense > 0 ? ` · Chi ${fmtCompactVNDVi(row.expense)}` : ''}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )
        )}
      </section>

      {/* Nhóm 2: Công nợ học phí hiện tại */}
      <section className="report-section">
        <div className="report-section-head">
          <div>
            <h3 className="report-section-title">2. Công nợ học phí hiện tại</h3>
            <div style={{ marginTop: 2, fontSize: 11.5, color: '#64748b' }}>
              Dùng chung công thức với Tổng quan & Tài chính · Tính đến hiện tại
            </div>
          </div>
          <span className="report-section-sub">
            {collectibleStudentCount} học sinh · {collectibleRows.length} kỳ cần thu
          </span>
        </div>

        <div className="report-summary-grid">
          <div className="report-kpi-card">
            <p className="report-kpi-label">Cần thu hiện tại</p>
            <div className="report-kpi-val" style={{ color: collectibleAmount > 0 ? '#b91c1c' : '#047857' }}>
              <MoneyText value={collectibleAmount} compact />
            </div>
            <div className="report-kpi-sub">{collectibleStudentCount} học sinh · {collectibleRows.length} kỳ</div>
          </div>
          <div className="report-kpi-card">
            <p className="report-kpi-label">Đến hạn</p>
            <div className="report-kpi-val" style={{ color: dueAmount > 0 ? '#b45309' : '#047857' }}>
              <MoneyText value={dueAmount} compact />
            </div>
            <div className="report-kpi-sub">{dueStudentCount} học sinh · {dueRows.length} kỳ</div>
          </div>
          <div className="report-kpi-card">
            <p className="report-kpi-label">Quá hạn</p>
            <div className="report-kpi-val" style={{ color: overdueAmount > 0 ? '#dc2626' : '#047857' }}>
              <MoneyText value={overdueAmount} compact />
            </div>
            <div className="report-kpi-sub">{overdueStudentCount} học sinh · {overdueRows.length} kỳ</div>
          </div>
          <div className="report-kpi-card">
            <p className="report-kpi-label">Học phí phát sinh T{filterMo}</p>
            <div className="report-kpi-val" style={{ color: '#4f46e5' }}>
              <MoneyText value={monthTuitionAccrual.amount} compact tone="primary" />
            </div>
            <div className="report-kpi-sub">{monthTuitionAccrual.count} kỳ học phí trong T{filterMo}</div>
          </div>
        </div>

        {(reviewRows.length > 0 || studentsWithoutAgreement.length > 0) && (
          <div style={{ margin: '0 14px 12px', padding: '9px 12px', borderRadius: 10, background: '#fffbeb', border: '1px solid #fde68a', fontSize: 12, color: '#92400e', display: 'flex', flexDirection: 'column', gap: 4 }}>
            {reviewRows.length > 0 && (
              <div>Có {reviewRows.length} kỳ cần rà soát hoặc nộp vượt (xem ở màn Tài chính để đối soát).</div>
            )}
            {studentsWithoutAgreement.length > 0 && (
              <div>
                {studentsWithoutAgreement.length} học sinh chưa có thỏa thuận học phí
                <button type="button" className="report-toggle-btn" style={{ marginLeft: 6 }} onClick={() => setShowMissingAgreements(v => !v)}>
                  {showMissingAgreements ? 'Thu gọn' : 'Xem danh sách'}
                </button>
                {showMissingAgreements && (
                  <div style={{ marginTop: 4, fontSize: 11.5 }}>
                    {studentsWithoutAgreement.map(student => `${student.name} (${student.id})`).join(', ')}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        <div className="report-subsection-bar">
          <span>
            {collectibleRows.length > 0
              ? `Chi tiết kỳ cần thu (${collectibleRows.length} kỳ · ${fmtCompactVNDVi(collectibleAmount)})`
              : 'Không có kỳ học phí nào đang cần thu'}
          </span>
          {collectibleRows.length > 0 && (
            <button type="button" className="report-toggle-btn" onClick={() => setShowDebtDetails(v => !v)}>
              {showDebtDetails ? 'Thu gọn' : `Xem chi tiết (${collectibleRows.length} kỳ)`}
            </button>
          )}
        </div>

        {showDebtDetails && collectibleRows.length > 0 && (
          <div style={{ overflowX: 'auto', padding: '0 14px 14px' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead>
                <tr>
                  {['Học sinh', 'Kỳ dịch vụ', 'Phải thu', 'Đã thu', 'Còn thiếu', 'Trạng thái'].map(title => (
                    <th
                      key={title}
                      style={{
                        textAlign: title === 'Học sinh' || title === 'Kỳ dịch vụ' ? 'left' : 'right',
                        padding: '8px',
                        color: '#64748b',
                        borderBottom: '1px solid #e2e8f0',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {title}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {collectibleRows.map(row => (
                  <tr key={`${row.studentId}-${row.periodId}`}>
                    <td style={{ padding: 8, borderBottom: '1px solid #f1f5f9' }}>
                      <strong>{row.studentName}</strong>
                      <div style={{ color: '#64748b', fontSize: 10.5 }}>
                        {row.studentId} · {row.className || 'Chưa xếp lớp'}
                      </div>
                    </td>
                    <td style={{ padding: 8, borderBottom: '1px solid #f1f5f9', whiteSpace: 'nowrap' }}>
                      T{row.tuitionMonth}/{row.tuitionYear} · {periodLabel({ periodStart: row.periodStart, periodEndExclusive: row.periodEndExclusive })}
                    </td>
                    <td style={{ padding: 8, textAlign: 'right', borderBottom: '1px solid #f1f5f9', whiteSpace: 'nowrap' }}>{fmtVND(row.amountDue)}</td>
                    <td style={{ padding: 8, textAlign: 'right', borderBottom: '1px solid #f1f5f9', whiteSpace: 'nowrap' }}>{fmtVND(Math.max(0, row.collected - row.refunded))}</td>
                    <td style={{ padding: 8, textAlign: 'right', borderBottom: '1px solid #f1f5f9', whiteSpace: 'nowrap', fontWeight: 800, color: row.overdue ? '#dc2626' : '#b45309' }}>{fmtVND(row.balance)}</td>
                    <td style={{ padding: 8, textAlign: 'right', borderBottom: '1px solid #f1f5f9', whiteSpace: 'nowrap', fontWeight: 750, color: row.overdue ? '#dc2626' : '#b45309' }}>
                      {row.overdue ? 'Quá hạn' : 'Đến hạn'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Nhóm 3: Đào tạo & Chuyên cần */}
      <section className="report-section">
        <div className="report-section-head">
          <h3 className="report-section-title">3. Đào tạo & Chuyên cần T{filterMo}/{filterYr}</h3>
          <span className="report-section-sub">
            {countedLessons} buổi dạy · {offLessons} buổi nghỉ · {totalClassStudents} lượt ghi danh
          </span>
        </div>

        <div className="report-summary-grid">
          <div className="report-kpi-card">
            <p className="report-kpi-label">Học sinh đang học</p>
            <div className="report-kpi-val">{activeStudents.length}</div>
            <div className="report-kpi-sub">TB {avgStudentsPerMonth} HS/tháng năm {filterYr}</div>
          </div>
          <div className="report-kpi-card">
            <p className="report-kpi-label">HS mới T{filterMo}</p>
            <div className="report-kpi-val" style={{ color: '#4f46e5' }}>{newStudentsThisMonth}</div>
            <div className="report-kpi-sub">Theo ngày bắt đầu học</div>
          </div>
          <div className="report-kpi-card">
            <p className="report-kpi-label">Buổi dạy T{filterMo}</p>
            <div className="report-kpi-val">{countedLessons}</div>
            <div className="report-kpi-sub">{offLessons} buổi nghỉ · {attendanceTotals.total} lượt điểm danh</div>
          </div>
          <div className="report-kpi-card">
            <p className="report-kpi-label">Chuyên cần T{filterMo}</p>
            <div
              className="report-kpi-val"
              style={{ color: attendanceTotals.rate !== null && attendanceTotals.rate >= 85 ? '#047857' : '#b45309' }}
            >
              {attendanceTotals.rate === null ? '—' : `${attendanceTotals.rate}%`}
            </div>
            <div className="report-kpi-sub">
              Có mặt {attendanceTotals.present} · Vắng {attendanceTotals.absent} · Phép {attendanceTotals.excused}
            </div>
          </div>
        </div>

        {classStudentRows.length === 0 ? (
          <EmptyState text="Chưa có dữ liệu lớp" sub="Danh sách lớp và sĩ số sẽ hiển thị tại đây." compact />
        ) : (
          <div className="report-class-grid">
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
  );
}
