import React, { useState, useRef, useLayoutEffect } from 'react';
import { createRoot } from 'react-dom/client';
import FinanceTab from '../../src/FinanceTab';
import { PaymentFormModal, ExpenseFormModal } from '../../src/ModalFinance';
import '../../src/index.css';
const createObjectURL = URL.createObjectURL.bind(URL);
URL.createObjectURL = blob => {
  if (blob instanceof Blob && blob.type.startsWith('text/csv')) void blob.text().then(text => {
    const output = document.querySelector('[data-testid="csv-result"]');
    if (output) output.textContent = text;
  });
  return createObjectURL(blob);
};

const count = new URLSearchParams(location.search).get('large') ? 850 : 85;
const students = Array.from({ length: count }, (_, index) => ({ id: `HS${index}`, name: index ? `Học sinh ${index}` : 'Huỳnh Thị Quỳnh Như', classId: '11A', status: 'active', startDate: '2026-06-15', parentPhone: '0901234567' })) as any;
const agreements = students.map((s: any) => ({ id: `A-${s.id}`, studentId: s.id, amount: 500000, effectiveFrom: '2026-06-15', anchorDay: 15, status: 'active', version: 1 }));
const periods = students.flatMap((s: any) => [9, 10].map(month => ({ id: `P-${month}`, studentId: s.id, agreementId: `A-${s.id}`, periodStart: `2026-${month.toString().padStart(2, '0')}-01`, periodEndExclusive: `2026-${(month + 1).toString().padStart(2, '0')}-01`, amountDue: 500000, originalAmountDue: 500000, amountPaid: 0, refundedAmount: 0, balance: 500000, status: 'unpaid', version: 1 })));
const payments = [{ id: 'PT1', studentId: 'HS0', studentName: 'Huỳnh Thị Quỳnh Như', tuitionPeriodId: 'P-9', date: '2026-10-02', amount: 500000, status: 'confirmed', method: 'Tiền mặt', collectorName: 'Người thu cũ', docNum: 'PT1', thangHP: 9, namHP: 2026 }] as any;
const initialPayment = { maHS: 'HS0', tuitionPeriodId: 'P-10', periodStart: '2026-10-01', periodEndExclusive: '2026-11-01', thangHP: 10, namHP: 2026, soTien: 500000, remainingAmount: 500000, nguoiThu: 'Người thu cũ' };
function Fixture() {
  const formMode = new URLSearchParams(location.search).get('form');
  const [formOpen, setFormOpen] = useState(true);
  const [attempts, setAttempts] = useState<any[]>([]);
  const recordFailedSave = async (payload: any) => {
    setAttempts(previous => [...previous, { docNum: payload.docNum, amount: payload.soTien ?? payload.amount, collector: payload.nguoiThu, note: payload.note }]);
    throw new Error('Fixture: timeout after commit; keep draft and identity');
  };
  const [sub, setSub] = useState<any>('debt');
  const [q, setQ] = useState(''), [month, setMonth] = useState(''), [cls, setCls] = useState(''), [teacher, setTeacher] = useState(''), [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const started = useRef(0), samples = useRef<number[]>([]), result = useRef<HTMLOutputElement>(null);
  useLayoutEffect(() => {
    if (!started.current) return;
    const start = started.current;
    samples.current.push(performance.now() - start);
    const sorted = samples.current.slice().sort((a, b) => a - b);
    if (result.current) result.current.textContent = JSON.stringify({ metric: 'input event to React layout commit, excludes paint', students: count, periods: count * 2, samples: sorted.length, p50: sorted[Math.floor((sorted.length - 1) * .5)], p95: sorted[Math.floor((sorted.length - 1) * .95)], max: sorted.at(-1) });
  }, [q]);
  if (formMode) return <main><pre data-testid="save-attempts">{JSON.stringify(attempts)}</pre>{formMode === 'expense'
    ? <ExpenseFormModal open={formOpen} onClose={() => setFormOpen(false)} expenses={[]} isSaving={false} onSave={recordFailedSave} />
    : <PaymentFormModal open={formOpen} onClose={() => setFormOpen(false)} students={students} classes={[{ MaLop: '11A' }] as any} payments={payments} tlogs={[]} tuitionPeriods={periods as any} isSaving={false} baseTuition={600000} onSave={recordFailedSave} initialPayment={initialPayment} />}</main>;
  return <main style={{ maxWidth: 1075, margin: '20px auto', padding: 12 }}><output ref={result} aria-label="Fixture filter measurement" style={{ display: 'none' }} /><pre data-testid="csv-result" style={{ display: 'none' }} /><FinanceTab financeSubtab={sub} setFinanceSubtab={setSub} students={students} uClasses={[{ MaLop: '11A' }]} tlogs={[]} tuitionPeriods={periods as any} tuitionAgreements={agreements} payments={payments} expenses={[{ id: 'E1', docNum: 'PC1', date: '2026-10-01', amount: 120000, description: 'In đề kiểm tra', category: 'In ấn', spender: 'Người chi có tên rất dài', status: 'confirmed' }] as any} curMo={10} curYr={2026} qF={q} setQF={value => { started.current = performance.now(); setQ(value); }} fMo={month} setFMo={setMonth} fFC={cls} setFFC={setCls} fTch={teacher} setFTch={setTeacher} fSt={status} setFSt={setStatus} pgF={page} setPgF={setPage} filtFin={students} isPaid={() => false} baseTuition={600000} schoolYear="2026" tuitionDueDay={1} canCreateDocuments={false} canReconcile={false} reconciliationReady={false} onIssueTarget={() => {}} onReconcile={async () => {}} onViewInvoice={() => {}} onViewFinance={() => {}} onShowFAB={() => {}} onViewExpense={() => {}} /></main>;
}
createRoot(document.getElementById('root')!).render(<Fixture />);
