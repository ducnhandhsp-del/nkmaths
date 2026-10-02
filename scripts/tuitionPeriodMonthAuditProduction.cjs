/* Read-only audit for tuition-period business-month metadata. */
const fs = require('node:fs');
const path = require('node:path');
const admin = require('C:/Users/Admin/QUAN_LY_TOAN_NK_FIREBASE/functions/node_modules/firebase-admin');

const projectId = process.env.TUITION_AUDIT_PROJECT || 'ltnk-prod-20260728';
const asOf = process.env.TUITION_AUDIT_AS_OF || new Date().toISOString().slice(0, 10);
const outputDir = path.resolve(process.env.TUITION_AUDIT_OUTPUT || 'docs/audits');
const stem = `TUITION_PERIOD_MONTH_AUDIT_PRODUCTION_${asOf}`;
const jsonPath = path.join(outputDir, `${stem}.json`);
const mdPath = path.join(outputDir, `${stem}.md`);

const str = value => String(value ?? '').trim();
const num = value => Number.isFinite(Number(value)) ? Number(value) : 0;
const validMonth = (month, year) => Number.isInteger(month) && month >= 1 && month <= 12 && Number.isInteger(year) && year >= 2000 && year <= 2200;
const isoDate = value => {
  if (value && typeof value.toDate === 'function') return isoDate(value.toDate());
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  const raw = str(value);
  const iso = /^((?:\d{4})-(?:\d{2})-(?:\d{2}))/.exec(raw)?.[1];
  if (iso) return iso;
  const dmy = /^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})/.exec(raw);
  return dmy ? `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}` : '';
};
const periodBusinessMonth = period => {
  const end = isoDate(period.periodEndExclusive);
  if (!end) return null;
  const last = new Date(`${end}T00:00:00Z`);
  if (!Number.isFinite(last.getTime())) return null;
  last.setUTCDate(last.getUTCDate() - 1);
  return { tuitionMonth: last.getUTCMonth() + 1, tuitionYear: last.getUTCFullYear() };
};
const paymentMonth = payment => ({
  tuitionMonth: num(payment.tuitionMonth || payment.thangHP || payment.ThangHP),
  tuitionYear: num(payment.tuitionYear || payment.namHP || payment.NamHP),
});
const amount = payment => num(payment.amount || payment.soTien || payment.SoTien);
const voided = payment => str(payment.status || 'confirmed').toLowerCase() === 'voided';
const money = value => `${Math.round(num(value)).toLocaleString('vi-VN')}đ`;
const table = (rows, headers) => rows.length
  ? [`| ${headers.join(' | ')} |`, `| ${headers.map(() => '---').join(' | ')} |`, ...rows.map(row => `| ${row.map(value => str(value).replaceAll('|', '\\|')).join(' | ')} |`)].join('\n')
  : '_Không có trường hợp._';

async function collection(db, name) {
  const snapshot = await db.collection(name).get();
  return snapshot.docs.map(doc => ({ id: doc.id, path: doc.ref.path, ...doc.data() }));
}

async function main() {
  const app = admin.initializeApp({ credential: admin.credential.applicationDefault(), projectId }, `tuition-period-month-audit-${Date.now()}`);
  const db = admin.firestore(app);
  try {
    const [students, payments] = await Promise.all([collection(db, 'students'), collection(db, 'payments')]);
    const periodGroups = await Promise.all(students.filter(student => student.legacyTombstone !== true).map(async student => {
      const snapshot = await db.collection(`tuitionAccounts/${student.id}/periods`).get();
      return snapshot.docs.map(doc => ({ id: doc.id, path: doc.ref.path, studentId: student.id, ...doc.data() }));
    }));
    const periods = periodGroups.flat();
    const periodByKey = new Map(periods.map(period => [`${period.studentId}/${period.id}`, period]));
    const periodRows = periods.map(period => {
      const expected = periodBusinessMonth(period);
      const actualMonth = num(period.tuitionMonth);
      const actualYear = num(period.tuitionYear);
      const metadataState = !validMonth(actualMonth, actualYear) ? 'missing' : expected && (actualMonth !== expected.tuitionMonth || actualYear !== expected.tuitionYear) ? 'mismatch' : 'match';
      return { studentId: period.studentId, periodId: period.id, periodStart: str(period.periodStart), periodEndExclusive: str(period.periodEndExclusive), expectedMonth: expected?.tuitionMonth || 0, expectedYear: expected?.tuitionYear || 0, actualMonth, actualYear, metadataState, amountDue: num(period.amountDue), amountPaid: num(period.amountPaid), balance: num(period.balance) };
    });
    const linkedReceipts = [];
    const unlinkedReceipts = [];
    for (const payment of payments.filter(item => !voided(item))) {
      const periodId = str(payment.tuitionPeriodId);
      if (!periodId) {
        unlinkedReceipts.push({ paymentId: payment.id, studentId: str(payment.studentId || payment.MaHS), paidDate: isoDate(payment.paidDate || payment.date || payment.NgayThu), amount: amount(payment), tuitionMonth: paymentMonth(payment).tuitionMonth, tuitionYear: paymentMonth(payment).tuitionYear });
        continue;
      }
      const period = periodByKey.get(`${str(payment.studentId || payment.MaHS)}/${periodId}`);
      const expected = period ? periodBusinessMonth(period) : null;
      const actual = paymentMonth(payment);
      linkedReceipts.push({ paymentId: payment.id, studentId: str(payment.studentId || payment.MaHS), periodId, paidDate: isoDate(payment.paidDate || payment.date || payment.NgayThu), amount: amount(payment), periodStart: str(period?.periodStart), periodEndExclusive: str(period?.periodEndExclusive), expectedMonth: expected?.tuitionMonth || 0, expectedYear: expected?.tuitionYear || 0, actualMonth: actual.tuitionMonth, actualYear: actual.tuitionYear, state: !period ? 'missing_period' : !validMonth(actual.tuitionMonth, actual.tuitionYear) ? 'missing' : actual.tuitionMonth !== expected.tuitionMonth || actual.tuitionYear !== expected.tuitionYear ? 'mismatch' : 'match' });
    }
    const confirmedPayments = payments.filter(payment => !voided(payment));
    const result = {
      contractVersion: 'tuition-period-month-audit-v1', projectId, auditedAt: new Date().toISOString(), asOf,
      readOnly: true,
      periods: { total: periods.length, metadataMissing: periodRows.filter(row => row.metadataState === 'missing').length, metadataMismatch: periodRows.filter(row => row.metadataState === 'mismatch').length, rows: periodRows.filter(row => row.metadataState !== 'match') },
      receipts: { total: confirmedPayments.length, linked: linkedReceipts.length, unlinked: unlinkedReceipts.length, metadataMissing: linkedReceipts.filter(row => row.state === 'missing').length, metadataMismatch: linkedReceipts.filter(row => row.state === 'mismatch').length, missingPeriod: linkedReceipts.filter(row => row.state === 'missing_period').length, rows: linkedReceipts.filter(row => row.state !== 'match') },
      parity: { confirmedReceiptCount: confirmedPayments.length, confirmedReceiptTotal: confirmedPayments.reduce((sum, payment) => sum + amount(payment), 0), linkedReceiptTotal: linkedReceipts.reduce((sum, payment) => sum + payment.amount, 0) },
      unlinkedReceipts,
      recommendation: 'Chỉ migration metadata của kỳ/phiếu có tuitionPeriodId và expectedMonth xác định; giữ nguyên amount, paidDate, receipt id, status và tuitionPeriodId. Phiếu chưa gắn kỳ cần audit legacy riêng.',
    };
    fs.mkdirSync(outputDir, { recursive: true });
    fs.writeFileSync(jsonPath, `${JSON.stringify(result, null, 2)}\n`, 'utf8');
    const md = [
      `# Audit tháng học phí production (${asOf})`, '',
      `- Project: \`${projectId}\``, '- Chế độ: read-only; không ghi Firestore', `- Audit lúc: ${result.auditedAt}`, '',
      '## Kết quả', '',
      `- Kỳ học phí: ${result.periods.total}; thiếu metadata: ${result.periods.metadataMissing}; lệch metadata: ${result.periods.metadataMismatch}`,
      `- Phiếu hợp lệ: ${result.receipts.total}; đã gắn kỳ: ${result.receipts.linked}; chưa gắn kỳ: ${result.receipts.unlinked}`,
      `- Phiếu đã gắn kỳ thiếu tháng: ${result.receipts.metadataMissing}; lệch tháng: ${result.receipts.metadataMismatch}; kỳ không tồn tại: ${result.receipts.missingPeriod}`,
      `- Tổng phiếu hợp lệ: ${money(result.parity.confirmedReceiptTotal)}`, '',
      '## Kỳ cần xử lý', '',
      table(result.periods.rows.slice(0, 200).map(row => [row.studentId, row.periodId, `${row.periodStart}–${row.periodEndExclusive}`, `T${row.actualMonth}/${row.actualYear}`, `T${row.expectedMonth}/${row.expectedYear}`, row.metadataState]), ['HS', 'Kỳ', 'Khoảng ngày', 'Đang lưu', 'Theo quy tắc', 'Trạng thái']), '',
      '## Phiếu cần xử lý', '',
      table(result.receipts.rows.slice(0, 200).map(row => [row.paymentId, row.studentId, row.periodId, row.paidDate, money(row.amount), `T${row.actualMonth}/${row.actualYear}`, `T${row.expectedMonth}/${row.expectedYear}`, row.state]), ['Phiếu', 'HS', 'Kỳ', 'Ngày thu', 'Số tiền', 'Đang lưu', 'Theo kỳ', 'Trạng thái']), '',
      '## Khuyến nghị', '', result.recommendation, '',
    ].join('\n');
    fs.writeFileSync(mdPath, `${md}\n`, 'utf8');
    console.log(`Tuition period month audit: periods=${periods.length} receipts=${confirmedPayments.length} periodIssues=${result.periods.metadataMissing + result.periods.metadataMismatch} receiptIssues=${result.receipts.metadataMissing + result.receipts.metadataMismatch + result.receipts.missingPeriod} output=${mdPath}`);
  } finally { await app.delete(); }
}

main().catch(error => { console.error(error instanceof Error ? error.stack || error.message : error); process.exitCode = 1; });
