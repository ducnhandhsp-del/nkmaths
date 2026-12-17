/**
 * StudentsTab.tsx - man hinh quan ly du lieu hoc sinh goc.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRightLeft, UserPlus } from 'lucide-react';
import { IPP, capitalizeName, compareClassCode, digitsOnlyPhone, isStudentActive, normalizeClassCode } from './helpers';
import { getTuitionAccountState, hasLegacyTuitionEvidence } from './measures';
import { buildFinanceDebtScope, hasActionableFinanceReview, isCollectibleDebt } from './financeDebtScope';
import { Pager, Button, Select } from './dsComponents';
import { DataTable, EmptyState, MobileRecordAction, MobileRecordList, MobileRecordMarker, MobileRecordRow, PageToolbar, ResponsiveDataViews, StatusBadge, ZaloMark } from './uiSystem';
import type { Student, Payment, TeachingLog, Expense, TuitionAgreementRecord, TuitionPeriodRecord } from './types';
import type { TuitionAccountState } from './measures';

type MonthlyDebtBadgeSummary = {
  hasMonthlyModel: boolean;
  status: 'overdue' | 'due' | 'needs_review' | 'paid' | 'not_due';
  collectibleCount: number;
};

interface Props {
  filtS: Student[];
  pgS: number;
  setPgS: (p: number) => void;
  students: Student[];
  qS: string;
  setQS: (v: string) => void;
  fCls: string;
  setFCls: (v: string) => void;
  hideInactive: boolean;
  setHideInactive: (v: boolean) => void;
  uClasses: any[];
  onViewStudent: (s: Student) => void;
  onEditStudent: (s: Student) => void;
  onAddStudent: () => void;
  onBulkTransfer: (ss: Student[]) => void;
  curMo?: number;
  curYr?: number;
  payments: Payment[];
  expenses?: Expense[];
  tuitionPeriods?: TuitionPeriodRecord[];
  tuitionAgreements?: TuitionAgreementRecord[];
  tlogs: TeachingLog[];
  baseTuition: number;
  embedded?: boolean;
  toolbarPrefix?: React.ReactNode;
  initialStatusFilter?: 'active' | 'all' | 'inactive' | 'unassigned' | 'missing_info';
  onInitialStatusFilterConsumed?: () => void;
}

function classSummary(raw: string) {
  const classes = String(raw || '')
    .split(/[,;|]+/)
    .map(item => item.trim())
    .filter(Boolean);
  if (classes.length === 0) return null;
  return { primary: classes[0], extra: classes.length - 1 };
}

function TuitionCycleBadge({ state, monthly, legacyEligible = true }: { state?: TuitionAccountState; monthly?: MonthlyDebtBadgeSummary; legacyEligible?: boolean }) {
  if (monthly?.hasMonthlyModel) {
    if (monthly.status === 'needs_review') return <StatusBadge domain="tuition" status="needs_review" label="Cần đối soát" tone="warning" />;
    if (monthly.status === 'overdue') return <StatusBadge domain="tuition" status="overdue" label="Quá hạn" tone="danger" />;
    if (monthly.status === 'due') return <StatusBadge domain="tuition" status="due" label={`Cần thu ${monthly.collectibleCount} kỳ`} tone="warning" />;
    if (monthly.status === 'paid') return <StatusBadge domain="tuition" status="paid" label="Đã thu" tone="success" />;
    return <StatusBadge domain="tuition" status="not_due" label="Chưa đến kỳ" tone="neutral" />;
  }
  if (!state || !legacyEligible) return <StatusBadge domain="tuition" status="not_due" label="Chưa cấu hình" tone="neutral" />;
  const current = state.currentCycle;
  if (state.reviewReasons.length > 0) return <StatusBadge domain="tuition" status="needs_review" label="Cần đối soát" tone="warning" />;
  if (state.status === 'paid') return <StatusBadge domain="tuition" status="paid" label="Đã thu" tone="success" />;
  if (state.status === 'due') return <StatusBadge domain="tuition" status="due" label={`Cần thu ${state.unpaidCollectibleCycles.length} kỳ`} tone="warning" />;
  if (state.status === 'overdue') return <StatusBadge domain="tuition" status="overdue" label={`Quá hạn ${state.unpaidCollectibleCycles.length} kỳ`} tone="danger" />;
  if (state.status === 'needs_review') return <StatusBadge domain="tuition" status="needs_review" label="Cần kiểm tra" tone="warning" />;
  if (state.status === 'no_schedule') return <StatusBadge domain="tuition" status="no_schedule" label="Chưa có lịch" tone="neutral" />;
  if (state.status === 'inactive') return <StatusBadge domain="tuition" status="inactive" label="Đã nghỉ" tone="neutral" />;
  return <StatusBadge domain="tuition" status="not_due" label={`${current.done}/${state.target} buổi tham khảo`} tone="neutral" />;
}

export default function StudentsTab({
  filtS,
  pgS,
  setPgS,
  students,
  qS,
  setQS,
  fCls,
  setFCls,
  hideInactive,
  setHideInactive,
  uClasses,
  onViewStudent,
  onAddStudent,
  onBulkTransfer,
  payments,
  expenses = [],
  tuitionPeriods = [],
  tuitionAgreements = [],
  tlogs,
  baseTuition,
  embedded = false,
  toolbarPrefix,
  initialStatusFilter,
  onInitialStatusFilterConsumed,
}: Props) {
  const [statusFilter, setStatusFilter] = useState<'active' | 'all' | 'inactive' | 'unassigned' | 'missing_info'>(initialStatusFilter || (hideInactive ? 'active' : 'all'));

  useEffect(() => {
    if (!initialStatusFilter) return;
    setStatusFilter(initialStatusFilter);
    setHideInactive(initialStatusFilter === 'active' || initialStatusFilter === 'unassigned' || initialStatusFilter === 'missing_info');
    if (initialStatusFilter === 'unassigned' || initialStatusFilter === 'missing_info') setFCls('');
    setPgS(1);
    onInitialStatusFilterConsumed?.();
  }, [initialStatusFilter, onInitialStatusFilterConsumed, setFCls, setHideInactive, setPgS]);

  useEffect(() => {
    if (hideInactive && (statusFilter === 'all' || statusFilter === 'inactive')) setStatusFilter('active');
  }, [hideInactive, statusFilter]);

  const classOptions = useMemo(() => {
    const rows = uClasses
      .map(c => {
        const code = normalizeClassCode(c);
        return { value: code, label: code || '---' };
      })
      .filter(o => o.value);
    rows.sort((a, b) => compareClassCode(a.value, b.value));
    return [{ value: '', label: 'Lớp' }, ...rows];
  }, [uClasses]);

  const debtScope = useMemo(
    () => (tuitionPeriods.length
      ? buildFinanceDebtScope({ month: '', students, agreements: tuitionAgreements, periods: tuitionPeriods, payments, expenses })
      : null),
    [expenses, payments, students, tuitionAgreements, tuitionPeriods],
  );
  const monthlySummaryByStudent = useMemo(() => {
    if (!debtScope || !tuitionPeriods.length) return new Map<string, MonthlyDebtBadgeSummary>();
    const monthlyIds = new Set(tuitionPeriods.map(period => period.studentId));
    const map = new Map<string, MonthlyDebtBadgeSummary>();
    for (const student of students) {
      if (!monthlyIds.has(student.id)) continue;
      const scoped = (debtScope.rowsByStudent.get(student.id) || []).filter(r => r.status !== 'cancelled');
      const collectible = scoped.filter(isCollectibleDebt);
      const overdueCount = collectible.filter(r => r.status === 'overdue').length;
      const dueCount = collectible.filter(r => r.status !== 'overdue').length;
      const hasReview = hasActionableFinanceReview(scoped);
      const hasPaid = scoped.some(r => r.status === 'paid');
      const status: MonthlyDebtBadgeSummary['status'] = overdueCount > 0
        ? 'overdue'
        : dueCount > 0
          ? 'due'
          : hasReview
            ? 'needs_review'
            : hasPaid
              ? 'paid'
              : 'not_due';
      map.set(student.id, { hasMonthlyModel: true, status, collectibleCount: collectible.length });
    }
    return map;
  }, [debtScope, students, tuitionPeriods]);

  // Only badges without a monthly model and with a legacy receipt use
  // cycle calculations. Avoid scanning the full lesson list for every row.
  const legacyEligibleByStudent = useMemo(() => new Map(students.map(student => [student.id,
    !monthlySummaryByStudent.has(student.id) && hasLegacyTuitionEvidence(student.id, payments, tlogs),
  ])), [monthlySummaryByStudent, payments, students, tlogs]);
  const tuitionStateByStudent = useMemo(() => new Map(students
    .filter(student => legacyEligibleByStudent.get(student.id))
    .map(student => [student.id, getTuitionAccountState({
      student, classes: uClasses, payments, tlogs, baseTuition,
    })])), [baseTuition, payments, students, tlogs, uClasses, legacyEligibleByStudent]);

  const displayed = useMemo(() => {
    return filtS.filter(s => {
      const active = isStudentActive(s);
      if (statusFilter === 'inactive' && isStudentActive(s)) return false;
      if (statusFilter === 'active' && !active) return false;
      if (statusFilter === 'unassigned' && (!active || String(s.classId || '').trim())) return false;
      if (statusFilter === 'missing_info') {
        if (!active) return false;
        const missing = !String(s.parentPhone || '').trim()
          || !String(s.school || '').trim() || s.school === '---'
          || !String(s.dob || '').trim() || s.dob === '---'
          || !String(s.goal || '').trim();
        if (!missing) return false;
      }
      return true;
    });
  }, [filtS, statusFilter]);

  const paged = displayed.slice((pgS - 1) * IPP, pgS * IPP);
  const hasActiveFilter = !!qS || !!fCls || statusFilter !== 'active';
  const emptyText = hasActiveFilter ? 'Không tìm thấy học sinh phù hợp' : 'Chưa có học sinh';
  const emptySub = hasActiveFilter ? 'Thử đổi từ khóa tìm kiếm hoặc bộ lọc.' : 'Thêm học sinh đầu tiên để bắt đầu quản lý lớp.';
  const statusOptions = [
    { value: 'active', label: 'Đang học' },
    { value: 'missing_info', label: 'Thiếu hồ sơ' },
    { value: 'all', label: 'Tất cả' },
    { value: 'inactive', label: 'Đã nghỉ' },
    { value: 'unassigned', label: 'Chờ xếp lớp' },
  ];
  const setStudentStatusFilter = (value: string) => {
    const next = value as typeof statusFilter;
    setStatusFilter(next);
    setHideInactive(next === 'active' || next === 'unassigned' || next === 'missing_info');
    if (next === 'unassigned' || next === 'missing_info') setFCls('');
    setPgS(1);
  };
  const resetFilters = () => {
    setQS('');
    setFCls('');
    setStatusFilter('active');
    setHideInactive(true);
    setPgS(1);
  };

  const emptyState = (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
      <EmptyState
        text={emptyText}
        sub={emptySub}
        compact
      />
      {!embedded && <Button intent="success" size="sm" icon={<UserPlus size={14} />} onClick={onAddStudent}>Thêm học sinh đầu tiên</Button>}
    </div>
  );

  const studentColumns = useMemo(() => [
    {
      key: 'id',
      label: 'Mã HS',
      width: 78,
      align: 'center' as const,
      cellStyle: { whiteSpace: 'nowrap' },
      render: (_: unknown, student: Student) => (
        <span style={{ fontSize: 12, fontWeight: 900, color: '#4f46e5', fontVariantNumeric: 'tabular-nums' }}>
          {student.id || '—'}
        </span>
      ),
    },
    {
      key: 'name',
      label: 'Tên',
      width: '25%',
      render: (_: unknown, student: Student) => (
        <div style={{ minWidth: 0 }}>
          <p style={{ fontSize: 14, fontWeight: 900, color: '#0f172a', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {capitalizeName(student.name) || '—'}
          </p>
        </div>
      ),
    },
    {
      key: 'classId',
      label: 'Lớp',
      align: 'center' as const,
      width: 68,
      cellStyle: { whiteSpace: 'nowrap', paddingLeft: 8, paddingRight: 8 },
      headerStyle: { paddingLeft: 8, paddingRight: 8 },
      render: (_: unknown, student: Student) => {
        const summary = classSummary(student.classId);
        if (!summary) return <span style={{ color: '#94a3b8', fontWeight: 800 }}>—</span>;
        return (
          <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 4, maxWidth: '100%' }}>
            <span className="student-class-code">{summary.primary}</span>
            {summary.extra > 0 && <span style={{ color: '#64748b', fontSize: 11, fontWeight: 900, whiteSpace: 'nowrap' }}>+{summary.extra}</span>}
          </span>
        );
      },
    },
    {
      key: 'parentName',
      label: 'Phụ huynh',
      width: '18%',
      render: (_: unknown, student: Student) => (
        <div style={{ minWidth: 0 }}>
          <p style={{ fontSize: 13, fontWeight: 900, color: student.parentName ? '#0f172a' : '#94a3b8', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {student.parentName || '—'}
          </p>
        </div>
      ),
    },
    {
      key: 'tuition',
      label: 'Học phí',
      align: 'center' as const,
      width: 98,
      render: (_: unknown, student: Student) => <TuitionCycleBadge state={tuitionStateByStudent.get(student.id)} monthly={monthlySummaryByStudent.get(student.id)} legacyEligible={legacyEligibleByStudent.get(student.id)} />,
    },
    {
      key: 'actions',
      label: 'Thao tác',
      align: 'center' as const,
      width: 78,
      cellStyle: { paddingLeft: 8, paddingRight: 8 },
      headerStyle: { paddingLeft: 8, paddingRight: 8 },
      render: (_: unknown, student: Student) => {
        const zaloPhone = digitsOnlyPhone(student.parentPhone || student.studentPhone);
        const canTransfer = isStudentActive(student);
        return (
          <div onClick={e => e.stopPropagation()} className="student-action-strip">
            {canTransfer && (
              <button
                type="button"
                title="Chuyển lớp"
                aria-label={`Chuyển lớp ${capitalizeName(student.name)}`}
                className="student-action-icon student-action-icon--transfer"
                onClick={() => onBulkTransfer([student])}
              >
                <ArrowRightLeft size={16} />
              </button>
            )}
            {zaloPhone.length >= 9 ? (
              <a
                href={`https://zalo.me/${zaloPhone}`}
                target="_blank"
                rel="noopener noreferrer"
                title="Zalo"
                aria-label={`Zalo ${capitalizeName(student.name)}`}
                className="student-action-icon student-action-icon--zalo"
              >
                <ZaloMark size={20} />
              </a>
            ) : (
              <span className="student-action-icon student-action-icon--empty" title="Chưa có số Zalo" aria-label={`Chưa có số Zalo ${capitalizeName(student.name)}`}>—</span>
            )}
          </div>
        );
      },
    },
  ], [legacyEligibleByStudent, monthlySummaryByStudent, onBulkTransfer, tuitionStateByStudent]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: embedded ? 8 : 12 }}>
      <style>{`
        .student-toolbar-filters{display:flex;align-items:center;gap:8px;flex-wrap:nowrap}
        .student-toolbar-search{width:168px;flex:0 1 180px;min-width:120px;height:34px;border:1px solid #dbe3ef;border-radius:8px;background:#fff;padding:0 10px;font-size:12px;font-weight:800;color:#0f172a;outline:none}
        .student-toolbar-search::placeholder{color:#94a3b8;font-weight:800}
        .student-toolbar-select-cls{width:88px;min-width:80px;flex-shrink:0}
        .student-toolbar-select-status{width:128px;min-width:118px;flex-shrink:0}
        .student-toolbar-reset{height:32px;padding:0 9px;border-radius:999px;border:1px solid #e2e8f0;background:#fff;color:#475569;font-size:12px;font-weight:900;cursor:pointer;white-space:nowrap;flex-shrink:0}
        .student-toolbar-reset:hover{border-color:#cbd5e1;background:#f8fafc}
        .student-class-code{display:inline-flex;align-items:center;justify-content:center;min-width:42px;max-width:56px;height:24px;padding:0 8px;border-radius:999px;background:#eef2ff;border:1px solid #c7d2fe;color:#4338ca;font-size:12px;font-weight:950;font-variant-numeric:tabular-nums;line-height:1;white-space:nowrap}
        .student-action-strip{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-width:66px}
        .student-action-icon{width:30px;height:30px;padding:0;border-radius:999px;display:inline-flex;align-items:center;justify-content:center;flex:0 0 30px;text-decoration:none;cursor:pointer;transition:background .14s ease,border-color .14s ease,box-shadow .14s ease,transform .14s ease}
        .student-action-icon:hover{box-shadow:0 5px 14px rgba(15,23,42,.10);transform:translateY(-1px)}
        .student-action-icon:active{transform:translateY(0)}
        .student-action-icon--zalo{background:#eef6ff;border:1px solid #bfdbfe;color:#0068ff}
        .student-action-icon--receipt{background:#ecfdf5;border:1px solid #bbf7d0;color:#047857}
        .student-action-icon--transfer{background:#f5f3ff;border:1px solid #ddd6fe;color:#6d28d9}
        .student-action-icon--empty{background:#f8fafc;border:1px solid #e2e8f0;color:#cbd5e1;cursor:default}
        .student-action-icon--empty:hover{box-shadow:none;transform:none}
        .student-mobile-actions .student-action-icon{width:34px;height:34px;flex-basis:34px}
        @media(max-width:767px){
          .student-toolbar-filters{width:100%;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}
          .student-toolbar-filters > *{width:100%!important;min-width:0!important}
          .student-toolbar-filters select,.student-toolbar-search,.student-toolbar-select-cls,.student-toolbar-select-status{width:100%!important;min-width:0!important}
          .student-toolbar-search{grid-column:1/-1}
          .student-toolbar-reset{grid-column:1/-1}
        }
      `}</style>

      <PageToolbar
        title={embedded ? 'Học sinh' : (
          <h2 className="ltn-page-toolbar-title" style={{ fontSize: 22, fontWeight: 800, color: '#0f172a', textTransform: 'uppercase', letterSpacing: '0.04em', margin: 0 }}>Học sinh</h2>
        )}
        embedded={embedded}
        hideActionsOnMobile
        actions={!embedded && (
          <Button intent="success" size="sm" icon={<UserPlus size={14} />} iconPosition="left" onClick={onAddStudent}>
            Thêm học sinh
          </Button>
        )}
      >
        {toolbarPrefix}
        <div className="student-toolbar-filters">
          <input
            className="student-toolbar-search"
            value={qS}
            onChange={e => { setQS(e.target.value); setPgS(1); }}
            placeholder="Tìm tên, mã HS..."
            aria-label="Tìm học sinh"
          />
          <div className="student-toolbar-select-cls">
            <Select value={fCls} onChange={v => { setFCls(v); setPgS(1); }} options={classOptions} style={{ width: '100%', minWidth: 0 }} />
          </div>
          <div className="student-toolbar-select-status">
            <Select value={statusFilter} onChange={setStudentStatusFilter} options={statusOptions} style={{ width: '100%', minWidth: 0 }} />
          </div>
          {hasActiveFilter && (
            <button type="button" className="student-toolbar-reset" onClick={resetFilters}>
              Xóa lọc
            </button>
          )}
        </div>
      </PageToolbar>

      <ResponsiveDataViews
        desktop={(
        <div>
          <DataTable
            columns={studentColumns}
            data={paged}
            rowKey="id"
            emptyText={emptyText}
            emptySub={emptySub}
            emptyAction={!embedded ? { label: 'Thêm học sinh đầu tiên', onClick: onAddStudent, intent: 'success' } : undefined}
            onRowClick={onViewStudent}
            scrollX={false}
            density="compact"
            footer={<Pager page={pgS} total={displayed.length} perPage={IPP} setPage={setPgS} showTotal />}
          />
        </div>
        )}
        mobile={(
        <div style={{ padding: 6 }}>
          {paged.length === 0 ? (
            <div style={{ padding: '36px 16px', textAlign: 'center' }}>{emptyState}</div>
          ) : <MobileRecordList>{paged.map((s) => {
            const inactive = !isStudentActive(s);
            const zaloPhone = digitsOnlyPhone(s.parentPhone || s.studentPhone);
            const tuitionState = tuitionStateByStudent.get(s.id);
            const monthlySummary = monthlySummaryByStudent.get(s.id);
            const summary = classSummary(s.classId);
            const primaryClass = summary?.primary || 'HS';
            const parentLabel = s.parentName ? `PH: ${s.parentName}` : 'Chưa có PH';
            const phoneLabel = s.parentPhone || s.studentPhone || 'Chưa có SĐT';
            return (
              <MobileRecordRow
                key={s.id}
                marker={<MobileRecordMarker tone={inactive ? 'neutral' : 'primary'}>{primaryClass}</MobileRecordMarker>}
                title={capitalizeName(s.name)}
                right={<TuitionCycleBadge state={tuitionState} monthly={monthlySummary} legacyEligible={legacyEligibleByStudent.get(s.id)} />}
                meta={`${s.id} · ${parentLabel}`}
                note={(
                  <span style={{ color: zaloPhone.length >= 9 ? '#047857' : '#b45309' }}>
                    {inactive ? 'Đã nghỉ' : 'Đang học'} · {phoneLabel}
                  </span>
                )}
                tone={inactive ? 'neutral' : 'primary'}
                muted={inactive}
                onClick={() => onViewStudent(s)}
                actions={(
                  <>
                    {!inactive && (
                      <MobileRecordAction title={`Chuyển lớp ${capitalizeName(s.name)}`} tone="primary" onClick={() => onBulkTransfer([s])}>
                        <ArrowRightLeft size={16} />
                      </MobileRecordAction>
                    )}
                    {zaloPhone.length >= 9 && (
                      <MobileRecordAction
                        href={`https://zalo.me/${zaloPhone}`}
                        title={`Zalo ${capitalizeName(s.name)}`}
                        tone="zalo"
                      >
                        <ZaloMark size={18} />
                      </MobileRecordAction>
                    )}
                  </>
                )}
              />
            );
          })}</MobileRecordList>}
          <Pager page={pgS} total={displayed.length} perPage={IPP} setPage={setPgS} showTotal />
        </div>
        )}
      />
    </div>
  );
}
