import { useMemo, useState } from 'react';
import type { Expense, Payment, Student, TuitionAgreementRecord, TuitionPeriodRecord, FinanceSub } from './types';
import { agreementPeriodAt, formatBusinessDate, getTuitionPeriodStatus, periodLabel, referenceAttendanceCount } from './monthlyTuition';
import { fmtVND, parseDMY } from './helpers';
import { getTuitionAccountState, hasLegacyTuitionEvidence } from './measures';

const money = (value: number) => fmtVND(Number(value || 0));
const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

type Props = {
  financeSubtab: FinanceSub;
  setFinanceSubtab: (sub: FinanceSub) => void;
  students: Student[];
  classes: any[];
  suggestedTuition: number;
  payments: Payment[];
  expenses: Expense[];
  tuitionAgreements: TuitionAgreementRecord[];
  tuitionPeriods: TuitionPeriodRecord[];
  tlogs: any[];
  canCreateDocuments: boolean;
  canAdjustPeriod: boolean;
  onCollect: (draft: any) => void;
  onViewInvoice: (payment: Payment, view?: 'detail' | 'preview') => void;
  onViewExpense: (expense: Expense, view?: 'detail' | 'preview') => void;
  onSaveAgreement: (form: any) => Promise<void>;
  onEnsurePeriod: (form: any) => Promise<void>;
  onAdjustPeriod: (form: any) => Promise<void>;
  onShowFAB: (tab?: 'expense') => void;
};

export default function MonthlyFinanceTab(props: Props) {
  const { financeSubtab, setFinanceSubtab, students, classes, suggestedTuition, payments, expenses, tuitionAgreements, tuitionPeriods, tlogs, canCreateDocuments, canAdjustPeriod, onCollect, onViewInvoice, onViewExpense, onSaveAgreement, onEnsurePeriod, onAdjustPeriod, onShowFAB } = props;
  const [query, setQuery] = useState('');
  const [classFilter, setClassFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [ledgerMonth, setLedgerMonth] = useState('');
  const [ledgerType, setLedgerType] = useState('all');
  const [ledgerStatus, setLedgerStatus] = useState('all');
  const [showAgreement, setShowAgreement] = useState(false);
  const [agreementForm, setAgreementForm] = useState({ studentId: '', amount: '', effectiveFrom: todayIso(), label: 'Theo thỏa thuận' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const isTuition = financeSubtab === 'debt';
  const agreementByStudent = useMemo(() => new Map(tuitionAgreements
    .filter(item => item.status === 'active')
    .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom))
    .map(item => [item.studentId, item])), [tuitionAgreements]);
  const studentsById = useMemo(() => new Map(students.map(item => [item.id, item])), [students]);
  const visibleStudents = useMemo(() => students.filter(student => {
    const active = student.status !== 'inactive' && !student.endDate;
    const search = `${student.id} ${student.name} ${student.classId || ''}`.toLocaleLowerCase('vi');
    const unconfigured = !agreementByStudent.has(student.id);
    return active && (classFilter === 'all' || student.classId === classFilter)
      && (statusFilter === 'all' || (statusFilter === 'unconfigured' ? unconfigured : false))
      && (!query || search.includes(query.toLocaleLowerCase('vi')));
  }).sort((a, b) => a.name.localeCompare(b.name, 'vi')), [agreementByStudent, classFilter, query, statusFilter, students]);
  const legacyDebts = useMemo(() => students.map(student => ({
    student,
    state: getTuitionAccountState({ student, classes, payments: payments.filter(payment => !payment.tuitionPeriodId), tlogs, baseTuition: suggestedTuition }),
  })).filter(row => hasLegacyTuitionEvidence(row.student.id, payments, tlogs)
    && (row.state.totalOutstandingAmount > 0 || row.state.status === 'needs_review')), [classes, payments, students, suggestedTuition, tlogs]);

  const openAgreementFor = (studentId = '') => {
    const student = studentsById.get(studentId);
    const priorAgreement = tuitionAgreements.filter(item => item.studentId === studentId).sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))[0];
    const activeAgreement = tuitionAgreements.find(item => item.studentId === studentId && item.status === 'active');
    const classRecord = classes.find(item => String(item.id || item.MaLop || '') === String(student?.classId || ''));
    const suggestion = Number(priorAgreement?.amount || classRecord?.defaultTuition || classRecord?.HocPhiMacDinh || suggestedTuition || 0);
    const currentBounds = activeAgreement ? agreementPeriodAt(activeAgreement, todayIso()) : null;
    const effectiveFrom = currentBounds?.endExclusive || activeAgreement?.effectiveFrom || todayIso();
    setAgreementForm(f => ({ ...f, studentId, amount: suggestion > 0 ? String(suggestion) : '', effectiveFrom }));
    setShowAgreement(true);
  };

  const action = async (fn: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await fn(); }
    catch (e: any) { setError(e?.message || 'Không thể lưu dữ liệu.'); }
    finally { setBusy(false); }
  };

  const openCollect = (period: TuitionPeriodRecord) => {
    const student = studentsById.get(period.studentId);
    const remaining = Math.max(0, Number(period.amountDue || 0) - Number(period.amountPaid || 0) + Number(period.refundedAmount || 0));
    onCollect({
      maHS: period.studentId, maLop: period.classId || student?.classId || '', tuitionPeriodId: period.id,
      soTien: remaining, remainingAmount: remaining, periodStart: period.periodStart,
      periodEndExclusive: period.periodEndExclusive, periodLabel: periodLabel(period), nguoiNop: student?.parentName || student?.name || '',
    });
  };

  const submitAgreement = () => action(async () => {
    if (!agreementForm.studentId) throw new Error('Chọn học sinh trước khi tạo thỏa thuận.');
    await onSaveAgreement({ ...agreementForm, amount: Number(agreementForm.amount), anchorDay: Number(agreementForm.effectiveFrom.slice(-2)) });
    setShowAgreement(false);
  });

  const periodsToShow = tuitionPeriods.filter(period => {
    const student = studentsById.get(period.studentId);
    const haystack = `${period.studentId} ${student?.name || ''} ${period.className || ''}`.toLocaleLowerCase('vi');
    const status = getTuitionPeriodStatus(period);
    return (classFilter === 'all' || String(period.classId || student?.classId || '') === classFilter)
      && (statusFilter === 'all' || status === statusFilter)
      && (!query || haystack.includes(query.toLocaleLowerCase('vi')));
  }).sort((a, b) => b.periodStart.localeCompare(a.periodStart));

  const ledger = [
    ...payments.map(payment => ({ kind: 'thu' as const, date: payment.date, id: payment.docNum || payment.id, student: payment.studentName || payment.studentId, amount: payment.amount, status: payment.status || 'confirmed', raw: payment })),
    ...expenses.map(expense => ({ kind: expense.sourceType?.startsWith('tuition_refund') ? 'hoan' as const : 'chi' as const, date: expense.date, id: expense.docNum || expense.id, student: expense.description || 'Khoản chi', amount: expense.amount, status: expense.status || 'confirmed', raw: expense })),
  ].filter(item => {
    const dateMs = parseDMY(String(item.date || '')) || 0;
    const dateMonth = dateMs ? new Date(dateMs).toISOString().slice(0, 7) : '';
    return (ledgerType === 'all' || item.kind === ledgerType)
      && (ledgerStatus === 'all' || String(item.status || 'confirmed') === ledgerStatus)
      && (!ledgerMonth || dateMonth === ledgerMonth)
      && (!query || `${item.id} ${item.student}`.toLocaleLowerCase('vi').includes(query.toLocaleLowerCase('vi')));
  })
    .sort((a, b) => (parseDMY(String(b.date || '')) || 0) - (parseDMY(String(a.date || '')) || 0));
  const confirmedLedger = ledger.filter(item => item.status === 'confirmed');
  const cashIn = confirmedLedger.filter(item => item.kind === 'thu').reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const cashOut = confirmedLedger.filter(item => item.kind !== 'thu').reduce((sum, item) => sum + Number(item.amount || 0), 0);

  return <div className="monthly-finance" style={{ display: 'grid', gap: 14 }}>
    <style>{`.monthly-finance th,.monthly-finance td{padding:10px 12px;text-align:left;border-bottom:1px solid #f1f5f9;white-space:nowrap}.monthly-finance th{background:#f8fafc;color:#64748b;font-size:11px;text-transform:uppercase;letter-spacing:.04em}.monthly-finance td:first-child{white-space:normal;min-width:160px}.monthly-finance td small{display:block;color:#64748b;font-size:11px;margin-top:3px}.monthly-finance input,.monthly-finance select{box-sizing:border-box;width:100%;padding:9px 10px;border:1px solid #cbd5e1;border-radius:7px;font:inherit}`}</style>
    <div role="tablist" aria-label="Nghiệp vụ tài chính" style={{ display: 'flex', borderBottom: '1px solid #e2e8f0', gap: 20 }}>
      {[['debt', 'Học phí'], ['ledger', 'Sổ thu chi']].map(([id, label]) => <button key={id} role="tab" aria-selected={financeSubtab === id} onClick={() => setFinanceSubtab(id as FinanceSub)} style={{ padding: '11px 4px', border: 0, borderBottom: financeSubtab === id ? '2px solid #2563eb' : '2px solid transparent', color: financeSubtab === id ? '#1d4ed8' : '#64748b', background: 'transparent', fontWeight: 800 }}>{label}</button>)}
    </div>
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
      <input value={query} onChange={event => setQuery(event.target.value)} placeholder={isTuition ? 'Tìm học sinh, lớp…' : 'Tìm mã phiếu, nội dung…'} style={{ flex: 1, minWidth: 220, padding: '9px 12px', border: '1px solid #cbd5e1', borderRadius: 8 }} />
      {isTuition ? <>
        <select aria-label="Lọc lớp" value={classFilter} onChange={event => setClassFilter(event.target.value)} style={control}><option value="all">Tất cả lớp</option>{classes.map(item => { const id = String(item.id || item.MaLop || ''); return <option key={id} value={id}>{item.TenLop || item.name || id}</option>; })}</select>
        <select aria-label="Lọc trạng thái học phí" value={statusFilter} onChange={event => setStatusFilter(event.target.value)} style={control}><option value="all">Mọi trạng thái</option><option value="unconfigured">Chưa có thỏa thuận</option><option value="unpaid">Chưa thu</option><option value="partial">Thu một phần</option><option value="overdue">Quá hạn</option><option value="paid">Đã đủ</option><option value="upcoming">Sắp tới</option><option value="reviewRequired">Cần rà soát</option></select>
      </> : <>
        <input aria-label="Tháng giao dịch" type="month" value={ledgerMonth} onChange={event => setLedgerMonth(event.target.value)} style={control} />
        <select aria-label="Lọc loại giao dịch" value={ledgerType} onChange={event => setLedgerType(event.target.value)} style={control}><option value="all">Tất cả loại</option><option value="thu">Phiếu thu</option><option value="chi">Phiếu chi</option><option value="hoan">Hoàn tiền</option></select>
        <select aria-label="Lọc trạng thái phiếu" value={ledgerStatus} onChange={event => setLedgerStatus(event.target.value)} style={control}><option value="all">Mọi trạng thái</option><option value="confirmed">Đã xác nhận</option><option value="draft">Nháp</option><option value="voided">Đã hủy</option></select>
      </>}
      {isTuition && canCreateDocuments && <button onClick={() => openAgreementFor()} style={primary}>+ Thỏa thuận học phí</button>}
      {!isTuition && <button onClick={() => onShowFAB('expense')} style={smallButton}>+ Phiếu chi</button>}
    </div>
    {error && <div role="alert" style={{ color: '#b91c1c', background: '#fef2f2', padding: 10, borderRadius: 8 }}>{error}</div>}
    {!isTuition && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,minmax(0,1fr))', gap: 8 }}>
      {[['Tiền thu', cashIn], ['Tiền chi', cashOut], ['Dòng tiền ròng', cashIn - cashOut]].map(([label, value]) => <div key={String(label)} style={kpi}><small>{label}</small><strong>{money(Number(value))}</strong></div>)}
    </div>}
    {isTuition ? <>
      <div style={{ color: '#64748b', fontSize: 13 }}>Mức được lưu theo thỏa thuận riêng của từng học sinh; mọi giá trị gợi ý đều có thể sửa. Kỳ tính theo ngày bắt đầu, không theo số buổi.</div>
      <div style={tableWrap}><table style={table}><thead><tr><th>Học sinh</th><th>Kỳ dịch vụ</th><th>Thỏa thuận</th><th>Phải thu</th><th>Đã thu</th><th>Còn lại</th><th>Trạng thái</th><th></th></tr></thead><tbody>
        {periodsToShow.map(period => {
          const student = studentsById.get(period.studentId);
          const status = getTuitionPeriodStatus(period);
          const balance = Math.max(0, Number(period.amountDue || 0) - Number(period.amountPaid || 0) + Number(period.refundedAmount || 0));
          const reference = referenceAttendanceCount(period, tlogs, period.studentId);
          const periodReceipts = payments.filter(payment => payment.tuitionPeriodId === period.id);
          const canCollect = canCreateDocuments && !['paid', 'waived', 'cancelled', 'reviewRequired'].includes(status) && balance > 0;
          return <tr key={`${period.studentId}-${period.id}`}><td><strong>{student?.name || period.studentId}</strong><small>{period.studentId} · {period.className || student?.classId || 'Chưa xếp lớp'}</small>{periodReceipts.length > 0 && <details><summary>{periodReceipts.length} phiếu thu</summary>{periodReceipts.map(payment => <button key={payment.id} style={linkButton} onClick={() => onViewInvoice(payment)}>{payment.docNum || payment.id} · {money(payment.amount)} · {payment.date}<br /></button>)}</details>}</td><td>{periodLabel(period)}<small>Buổi tham khảo: có {reference.present} · vắng {reference.absent} · phép {reference.excused}</small></td><td>{money(Number(agreementByStudent.get(period.studentId)?.amount || period.amountDue))}</td><td>{money(period.amountDue)}</td><td>{money(period.amountPaid)}</td><td><strong>{money(balance)}</strong></td><td>{statusLabel(status)}</td><td style={{ whiteSpace: 'nowrap' }}>{canCollect && <button style={smallButton} onClick={() => openCollect(period)}>Thu</button>}{canAdjustPeriod && <button style={{ ...smallButton, marginLeft: 4 }} onClick={() => {
            const next = window.prompt('Số phải thu mới (VND)', String(period.amountDue));
            if (next == null) return;
            const reason = window.prompt('Lý do điều chỉnh');
            if (!reason?.trim()) return;
            void action(() => onAdjustPeriod({ studentId: period.studentId, periodStart: period.periodStart, amountDue: Number(next), expectedVersion: period.version, reason: reason.trim() }));
          }}>Điều chỉnh</button>}</td></tr>;
        })}
        {tuitionAgreements.filter(agreement => agreement.status === 'active' && !tuitionPeriods.some(period => period.studentId === agreement.studentId && period.periodStart === agreementPeriodAt(agreement, todayIso())?.start)).filter(agreement => !query || `${agreement.studentId} ${studentsById.get(agreement.studentId)?.name || ''}`.toLocaleLowerCase('vi').includes(query.toLocaleLowerCase('vi'))).map(agreement => {
          const student = studentsById.get(agreement.studentId);
          const bounds = agreementPeriodAt(agreement, todayIso());
          if (!bounds) return null;
          return <tr key={`current-missing-${agreement.id}`}><td><strong>{student?.name || agreement.studentId}</strong><small>{agreement.studentId} · {student?.classId || 'Chưa xếp lớp'}</small></td><td>{periodLabel({ periodStart: bounds.start, periodEndExclusive: bounds.endExclusive })}</td><td>{money(agreement.amount)}</td><td>{money(agreement.amount)}</td><td>{money(0)}</td><td><strong>{money(agreement.amount)}</strong></td><td>Chưa tạo kỳ</td><td><button disabled={busy} style={smallButton} onClick={() => void action(() => onEnsurePeriod({ studentId: agreement.studentId, agreementId: agreement.id, periodStart: bounds.start, expectedVersion: agreement.version }))}>Tạo kỳ</button></td></tr>;
        })}
        {visibleStudents.filter(student => !agreementByStudent.has(student.id)).map(student => <tr key={`missing-${student.id}`}><td><strong>{student.name}</strong><small>{student.id} · {student.classId || 'Chưa xếp lớp'}</small></td><td colSpan={5} style={{ color: '#b45309' }}>Chưa có thỏa thuận học phí</td><td>—</td><td>{canCreateDocuments && <button style={smallButton} onClick={() => openAgreementFor(student.id)}>Thiết lập</button>}</td></tr>)}
        {!periodsToShow.length && !visibleStudents.some(student => !agreementByStudent.has(student.id)) && <tr><td colSpan={8} style={{ textAlign: 'center', padding: 24, color: '#64748b' }}>Chưa có kỳ học phí. Tạo thỏa thuận để bắt đầu.</td></tr>}
      </tbody></table></div>
      {!!tuitionAgreements.length && <section style={agreementBox}><strong>Tạo kỳ kế tiếp</strong><span style={{ color: '#64748b', fontSize: 12 }}>Tạo kỳ theo đúng ngày neo đã thỏa thuận. Kỳ mới không tự phát sinh cho đến khi được tạo.</span><div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{tuitionAgreements.filter(item => item.status === 'active').map(agreement => {
        const bounds = agreementPeriodAt(agreement, todayIso());
        const currentStart = bounds?.start || agreement.effectiveFrom;
        const currentExists = tuitionPeriods.some(period => period.studentId === agreement.studentId && period.periodStart === currentStart);
        if (!currentExists || !bounds) return null;
        const nextStart = bounds.endExclusive;
        const exists = tuitionPeriods.some(period => period.studentId === agreement.studentId && period.periodStart === nextStart);
        return <button key={agreement.id} disabled={busy || exists || !canCreateDocuments} style={smallButton} onClick={() => void action(() => onEnsurePeriod({ studentId: agreement.studentId, agreementId: agreement.id, periodStart: nextStart, expectedVersion: agreement.version }))}>{studentsById.get(agreement.studentId)?.name || agreement.studentId}: {exists ? 'Đã có kỳ kế' : `Tạo kỳ từ ${formatBusinessDate(nextStart)}`}</button>;
      })}</div></section>}
      {!!tlogs.length && <details style={{ color: '#64748b', fontSize: 12 }}><summary>Tham khảo buổi học (không ảnh hưởng số phải thu)</summary><p>Buổi học được dùng làm thông tin hỗ trợ khi phụ huynh cần hỏi về kỳ dịch vụ.</p></details>}
      {!!legacyDebts.length && <details style={agreementBox}>
        <summary style={{ fontWeight: 800, color: '#92400e' }}>Dữ liệu công nợ theo cycle cũ cần đối soát ({legacyDebts.length} học sinh)</summary>
        <p style={{ margin: 0, color: '#92400e', fontSize: 12 }}>Các số dưới đây chỉ là kết quả legacy theo buổi, chưa chuyển thành kỳ tháng. Hãy đối soát trước khi thu để tránh thu trùng.</p>
        <div style={tableWrap}><table style={table}><thead><tr><th>Học sinh</th><th>Trạng thái cũ</th><th>Số cycle còn nợ</th><th>Số tiền tham khảo</th></tr></thead><tbody>{legacyDebts.map(({ student, state }) => <tr key={`legacy-${student.id}`}><td><strong>{student.name}</strong><small>{student.id}</small></td><td>{statusLabel(state.status)}</td><td>{state.dueCycles.length + state.overdueCycles.length}</td><td>{money(state.totalOutstandingAmount)}</td></tr>)}</tbody></table></div>
      </details>}
    </> : <div style={tableWrap}><table style={table}><thead><tr><th>Ngày giao dịch</th><th>Loại</th><th>Mã phiếu</th><th>Nội dung</th><th>Tiền vào</th><th>Tiền ra</th><th>Trạng thái</th></tr></thead><tbody>
      {ledger.map(item => <tr key={`${item.kind}-${item.id}`}><td>{item.date || '—'}</td><td>{item.kind === 'thu' ? 'Thu học phí' : item.kind === 'hoan' ? 'Hoàn tiền' : 'Chi'}</td><td><button onClick={() => item.kind === 'thu' ? onViewInvoice(item.raw) : onViewExpense(item.raw)} style={linkButton}>{item.id}</button></td><td>{item.student}</td><td>{item.kind === 'thu' ? money(Number(item.amount)) : '—'}</td><td>{item.kind === 'thu' ? '—' : money(Number(item.amount))}</td><td>{({ confirmed: 'Đã xác nhận', draft: 'Nháp', voided: 'Đã hủy' } as Record<string, string>)[String(item.status)] || 'Đã ghi nhận'}</td></tr>)}
      {!ledger.length && <tr><td colSpan={7} style={{ textAlign: 'center', padding: 24, color: '#64748b' }}>Chưa có phiếu thu hoặc chi.</td></tr>}
    </tbody></table></div>}
    {showAgreement && <div style={overlay} role="presentation"><form onSubmit={event => { event.preventDefault(); void submitAgreement(); }} style={modal}>
      <h2 style={{ margin: '0 0 14px' }}>Thỏa thuận học phí tháng</h2>
      <p style={{ margin: '-6px 0 10px', fontSize: 12, color: '#64748b' }}>Mức mới bắt đầu tại ranh giới kỳ kế tiếp. Nếu cần thay đổi giữa kỳ, hãy điều chỉnh khoản phải thu của kỳ hiện tại.</p>
      <label style={field}>Học sinh<select required value={agreementForm.studentId} onChange={event => openAgreementFor(event.target.value)}><option value="">Chọn học sinh</option>{visibleStudents.map(student => <option key={student.id} value={student.id}>{student.name} · {student.id}</option>)}</select></label>
      <label style={field}>Số tiền mỗi kỳ (VND)<input required type="number" min="1" step="1000" value={agreementForm.amount} onChange={event => setAgreementForm(f => ({ ...f, amount: event.target.value }))} /></label>
      <label style={field}>Ngày hiệu lực thỏa thuận<input required type="date" value={agreementForm.effectiveFrom} onChange={event => setAgreementForm(f => ({ ...f, effectiveFrom: event.target.value }))} /></label>
      <label style={field}>Ghi chú thỏa thuận<input value={agreementForm.label} onChange={event => setAgreementForm(f => ({ ...f, label: event.target.value }))} /></label>
      <p style={{ color: '#64748b', fontSize: 12 }}>Ngày thu có thể khác kỳ dịch vụ. Học sinh bắt đầu ngày 15/6 sẽ có kỳ 15/6–14/7; ngày thu 15/7 không làm kỳ đó thành “tháng 7”.</p>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}><button type="button" style={smallButton} onClick={() => setShowAgreement(false)}>Hủy</button><button disabled={busy} type="submit" style={primary}>{busy ? 'Đang lưu…' : 'Lưu thỏa thuận'}</button></div>
    </form></div>}
    {/* onAdjustPeriod is wired for the period editor follow-up; preserving an explicit entry point avoids silent edits. */}
  </div>;
}

const statusLabel = (status: string) => ({ upcoming: 'Sắp tới', unpaid: 'Chưa thu', partial: 'Thu một phần', paid: 'Đã đủ', overdue: 'Quá hạn', waived: 'Miễn', cancelled: 'Đã hủy', reviewRequired: 'Cần rà soát' } as Record<string, string>)[status] || status;
const tableWrap: React.CSSProperties = { overflowX: 'auto', border: '1px solid #e2e8f0', borderRadius: 10, background: 'white' };
const table: React.CSSProperties = { width: '100%', borderCollapse: 'collapse', fontSize: 13 };
const primary: React.CSSProperties = { border: 0, borderRadius: 8, padding: '9px 12px', background: '#1d4ed8', color: 'white', fontWeight: 800, cursor: 'pointer' };
const smallButton: React.CSSProperties = { border: '1px solid #cbd5e1', borderRadius: 7, padding: '6px 9px', background: 'white', color: '#1e293b', fontWeight: 700, cursor: 'pointer' };
const linkButton: React.CSSProperties = { border: 0, padding: 0, background: 'none', color: '#1d4ed8', fontWeight: 700, cursor: 'pointer' };
const control: React.CSSProperties = { padding: '8px 9px', border: '1px solid #cbd5e1', borderRadius: 8, background: 'white', color: '#334155', maxWidth: 180 };
const kpi: React.CSSProperties = { display: 'grid', gap: 4, padding: '10px 12px', border: '1px solid #e2e8f0', borderRadius: 9, background: 'white' };
const agreementBox: React.CSSProperties = { display: 'grid', gap: 8, border: '1px solid #e2e8f0', background: '#f8fafc', padding: 12, borderRadius: 10 };
const overlay: React.CSSProperties = { position: 'fixed', inset: 0, background: '#0f172a66', zIndex: 80, display: 'grid', placeItems: 'center', padding: 16 };
const modal: React.CSSProperties = { width: 'min(100%, 480px)', background: 'white', padding: 20, borderRadius: 14, boxShadow: '0 20px 60px #0f172a33', display: 'grid', gap: 12 };
const field: React.CSSProperties = { display: 'grid', gap: 5, fontSize: 13, fontWeight: 700, color: '#334155' };
