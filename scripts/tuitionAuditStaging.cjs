/* Read-only tuition audit for Firebase staging. */
const fs = require('node:fs');
const path = require('node:path');
const admin = require('C:/Users/Admin/QUAN_LY_TOAN_NK_FIREBASE/functions/node_modules/firebase-admin');

const projectId = process.env.AUDIT_PROJECT || 'ltnk-staging-20260715';
const asOf = process.env.AUDIT_AS_OF || '2026-10-01';
const outputDir = path.resolve(process.env.AUDIT_OUTPUT || 'docs/audits');
const environmentLabel = projectId.includes('prod') ? 'PRODUCTION' : projectId.includes('staging') ? 'STAGING' : projectId.toUpperCase().replace(/[^A-Z0-9]+/g, '_');
const jsonPath = path.join(outputDir, `TUITION_AUDIT_${environmentLabel}_${asOf}.json`);
const mdPath = path.join(outputDir, `TUITION_AUDIT_${environmentLabel}_${asOf}.md`);

function str(value) { return String(value ?? '').trim(); }
function num(value) { const n = Number(value); return Number.isFinite(n) ? n : 0; }
function date(value) {
  if (!value) return '';
  if (value && typeof value.toDate === 'function') return date(value.toDate());
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  const raw = str(value);
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const dmy = /^(\d{1,2})[\\/.-](\d{1,2})[\\/.-](\d{4})/.exec(raw);
  return dmy ? `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}` : '';
}
function money(value) { return `${Math.round(num(value)).toLocaleString('vi-VN')}đ`; }
function displayDate(value) { const iso = date(value); return iso ? iso.split('-').reverse().join('/') : '—'; }
function activeStudent(row) { return str(row.status || 'active').toLowerCase() !== 'inactive' && row.legacyTombstone !== true; }
function classIdOf(student) { return str(student.currentClassId || student.classId || student.MaLop); }
function amountOfPeriod(period) { return num(period.amountDue ?? period.originalAmountDue); }
function periodEndInclusive(period) {
  const end = date(period.periodEndExclusive);
  if (!end) return '';
  const d = new Date(`${end}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}
function periodLabel(period) { return `${displayDate(period.periodStart)}–${displayDate(periodEndInclusive(period))}`; }
function rowLine(item) {
  const id = str(item.studentId || item.id);
  return `| ${id} | ${item.name || '—'} | ${item.classId || '—'} | ${item.className || '—'} | ${item.detail || '—'} |`;
}
function table(items, detailHeader = 'Chi tiết') {
  if (!items.length) return '_Không có trường hợp._';
  return [`| Mã HS | Học sinh | Mã lớp | Lớp | ${detailHeader} |`, '|---|---|---|---|---|', ...items.map(rowLine)].join('\n');
}

async function readCollection(db, name) {
  const snapshot = await db.collection(name).get();
  return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
}
async function readSubcollection(db, studentId, child) {
  const snapshot = await db.collection(`tuitionAccounts/${studentId}/${child}`).get();
  return snapshot.docs.map(doc => ({ id: doc.id, studentId, ...doc.data() }));
}

async function main() {
  fs.mkdirSync(outputDir, { recursive: true });
  const app = admin.initializeApp({ credential: admin.credential.applicationDefault(), projectId }, `tuition-audit-${Date.now()}`);
  const db = admin.firestore(app);
  try {
    const [students, classes, agreements, payments, appSettingsSnapshot] = await Promise.all([
      readCollection(db, 'students'), readCollection(db, 'classes'), readCollection(db, 'tuitionAgreements'), readCollection(db, 'payments'), db.doc('settings/app').get(),
    ]);
    const appSettings = appSettingsSnapshot.data() || {};
    const liveStudents = students.filter(item => item.legacyTombstone !== true);
    const [periodGroups, cycleGroups] = await Promise.all([
      Promise.all(liveStudents.map(student => readSubcollection(db, student.id, 'periods'))),
      Promise.all(liveStudents.map(student => readSubcollection(db, student.id, 'cycles'))),
    ]);
    const periods = periodGroups.flat();
    const cycles = cycleGroups.flat();
    const studentsById = new Map(liveStudents.map(student => [student.id, student]));
    const classesById = new Map(classes.map(item => [str(item.id || item.classCode || item.MaLop), item]));
    const classInfo = student => {
      const classId = classIdOf(student);
      const item = classesById.get(classId) || {};
      return { classId, className: str(item.name || item.classCode || item.TenLop || classId), classAmount: num(item.defaultTuition || item.HocPhiMacDinh) };
    };
    const agreementsByStudent = new Map();
    agreements.forEach(item => {
      const list = agreementsByStudent.get(str(item.studentId)) || [];
      list.push(item);
      agreementsByStudent.set(str(item.studentId), list);
    });
    const activeAgreementAt = (studentId, onDate) => {
      const target = date(onDate);
      return (agreementsByStudent.get(str(studentId)) || [])
        .filter(item => str(item.status || 'active') === 'active')
        .filter(item => date(item.effectiveFrom) && date(item.effectiveFrom) <= target)
        .filter(item => !date(item.effectiveUntil) || date(item.effectiveUntil) > target)
        .sort((a, b) => date(b.effectiveFrom).localeCompare(date(a.effectiveFrom)))[0] || null;
    };
    const rateAt = (student, onDate) => {
      const agreement = activeAgreementAt(student.id, onDate);
      const info = classInfo(student);
      return agreement
        ? { amount: num(agreement.amount), source: 'personal', agreement, ...info }
        : info.classAmount > 0
          ? { amount: info.classAmount, source: 'class', agreement: null, ...info }
          : { amount: 0, source: 'missing', agreement: null, ...info };
    };
    const periodsByStudent = new Map();
    periods.forEach(period => {
      const list = periodsByStudent.get(period.studentId) || [];
      list.push(period);
      periodsByStudent.set(period.studentId, list);
    });
    const cyclesByStudent = new Map();
    cycles.forEach(cycle => {
      const list = cyclesByStudent.get(cycle.studentId) || [];
      list.push(cycle);
      cyclesByStudent.set(cycle.studentId, list);
    });
    const studentRows = liveStudents.map(student => {
      const info = classInfo(student);
      const studentAgreements = (agreementsByStudent.get(student.id) || []).filter(item => str(item.status || 'active') === 'active');
      const studentPeriods = periodsByStudent.get(student.id) || [];
      const studentCycles = cyclesByStudent.get(student.id) || [];
      return { student, info, studentAgreements, studentPeriods, studentCycles };
    });
    const withPersonal = studentRows.filter(row => row.studentAgreements.length > 0);
    const classOnly = studentRows.filter(row => row.studentAgreements.length === 0 && row.info.classAmount > 0);
    const cycleOnly = studentRows.filter(row => row.studentCycles.length > 0 && row.studentPeriods.length === 0);
    const mixed = studentRows.filter(row => row.studentCycles.length > 0 && row.studentPeriods.length > 0);
    const period600 = [];
    const period700WithPersonal500 = [];
    periods.forEach(period => {
      const student = studentsById.get(period.studentId);
      if (!student) return;
      const expected = rateAt(student, period.periodStart);
      const amount = amountOfPeriod(period);
      const base = {
        studentId: period.studentId, name: str(student.name || student.HoTen), classId: expected.classId, className: expected.className,
      };
      if (amount === 600000 && expected.amount > 0 && expected.amount !== 600000) {
        period600.push({ ...base, detail: `${periodLabel(period)} · kỳ ${money(amount)} · kỳ vọng ${money(expected.amount)} theo ${expected.source}` });
      }
      if (amount === 700000 && expected.source === 'personal' && expected.amount === 500000) {
        period700WithPersonal500.push({ ...base, detail: `${periodLabel(period)} · kỳ ${money(amount)} · thỏa thuận cá nhân ${money(expected.amount)} · ${expected.agreement?.id || ''}` });
      }
    });
    const missingPeriodReceipts = payments
      .filter(payment => str(payment.status || 'confirmed') !== 'voided' && !str(payment.tuitionPeriodId))
      .map(payment => {
        const student = studentsById.get(str(payment.studentId));
        const info = student ? classInfo(student) : { classId: '', className: '' };
        return { studentId: str(payment.studentId), name: str(payment.studentName || student?.name), classId: info.classId, className: info.className, detail: `${displayDate(payment.date || payment.paidDate)} · ${money(payment.amount)} · ${str(payment.tuitionCycleId) || 'không có tuitionCycleId'} · ${payment.id}` };
      });
    const augustPeriodCatchup = payments
      .filter(payment => str(payment.status || 'confirmed') !== 'voided' && date(payment.date || payment.paidDate).startsWith('2026-08-'))
      .map(payment => {
        const period = periods.find(item => item.id === str(payment.tuitionPeriodId) && item.studentId === str(payment.studentId));
        if (!period) return null;
        const start = date(period.periodStart);
        if (!start || !['06', '07'].includes(start.slice(5, 7))) return null;
        const student = studentsById.get(str(payment.studentId));
        const info = student ? classInfo(student) : { classId: '', className: '' };
        return { studentId: str(payment.studentId), name: str(payment.studentName || student?.name), classId: info.classId, className: info.className, detail: `${displayDate(payment.date || payment.paidDate)} · ${money(payment.amount)} → kỳ ${periodLabel(period)} · ${payment.id}` };
      }).filter(Boolean);
    const augustLegacyCatchup = payments
      .filter(payment => str(payment.status || 'confirmed') !== 'voided' && !str(payment.tuitionPeriodId))
      .filter(payment => date(payment.date || payment.paidDate).startsWith('2026-08-'))
      .filter(payment => [6, 7].includes(num(payment.thangHP || payment.tuitionMonth)) || /\bT\s*[67]\b|tháng\s*[67]/i.test(str(payment.description || payment.note)))
      .map(payment => {
        const student = studentsById.get(str(payment.studentId));
        const info = student ? classInfo(student) : { classId: '', className: '' };
        const serviceMonth = num(payment.thangHP || payment.tuitionMonth);
        const serviceYear = num(payment.namHP || payment.tuitionYear);
        return { studentId: str(payment.studentId), name: str(payment.studentName || student?.name), classId: info.classId, className: info.className, detail: `${displayDate(payment.date || payment.paidDate)} · ${money(payment.amount)} · metadata T${serviceMonth || '?'} / ${serviceYear || '?'} · ${payment.id}` };
      });
    const augustCatchup = [...augustPeriodCatchup, ...augustLegacyCatchup];
    const cycleAmountDistribution = Object.fromEntries([...new Set(cycles.map(item => num(item.adjustedAmountDue ?? item.amountDue)))].sort((a, b) => a - b).map(amount => [String(amount), cycles.filter(item => num(item.adjustedAmountDue ?? item.amountDue) === amount).length]));
    const cyclesAt700 = cycles.filter(item => num(item.adjustedAmountDue ?? item.amountDue) === 700000).map(cycle => {
      const student = studentsById.get(cycle.studentId);
      const info = student ? classInfo(student) : { classId: '', className: '' };
      return { studentId: cycle.studentId, name: str(student?.name), classId: info.classId, className: info.className, detail: `${str(cycle.id)} · ${money(cycle.adjustedAmountDue ?? cycle.amountDue)} · trạng thái ${str(cycle.status) || '—'}` };
    });
    const legacyOutstanding700 = cycles.filter(item => {
      const due = num(item.adjustedAmountDue ?? item.amountDue);
      const paid = num(item.netAppliedAmount ?? item.actualPaidAmount ?? item.amountPaid);
      return Math.max(0, due - paid) === 700000;
    }).map(cycle => {
      const student = studentsById.get(cycle.studentId);
      const info = student ? classInfo(student) : { classId: '', className: '' };
      const due = num(cycle.adjustedAmountDue ?? cycle.amountDue);
      const paid = num(cycle.netAppliedAmount ?? cycle.actualPaidAmount ?? cycle.amountPaid);
      return { studentId: cycle.studentId, name: str(student?.name), classId: info.classId, className: info.className, detail: `${str(cycle.id)} · phải thu ${money(due)} · đã phân bổ ${money(paid)} · còn ${money(Math.max(0, due - paid))}` };
    });
    const legacy500ManualAdjustments = cycles.filter(item => num(item.adjustedAmountDue ?? item.amountDue) === 500000 && (str(item.adjustmentType) || str(item.adjustmentSource))).map(cycle => {
      const student = studentsById.get(cycle.studentId);
      const info = student ? classInfo(student) : { classId: '', className: '' };
      return { studentId: cycle.studentId, name: str(student?.name), classId: info.classId, className: info.className, detail: `${str(cycle.id)} · mức gốc ${money(cycle.baseAmount || info.classAmount)} · mức kỳ ${money(cycle.adjustedAmountDue ?? cycle.amountDue)} · điều chỉnh ${money(cycle.adjustmentAmount || 0)} · ${str(cycle.adjustmentType || cycle.adjustmentSource)}` };
    });
    const countBy = rows => rows.length;
    const paymentDates = payments.map(item => date(item.date || item.paidDate)).filter(Boolean).sort();
    const confirmedPaymentDates = payments.filter(item => str(item.status || 'confirmed') !== 'voided').map(item => date(item.date || item.paidDate)).filter(Boolean).sort();
    const periodDates = periods.map(item => date(item.periodStart)).filter(Boolean).sort();
    const summary = {
      projectId, asOf, generatedAt: new Date().toISOString(), readOnly: true,
      sourceCounts: { students: liveStudents.length, classes: classes.length, agreements: agreements.length, periods: periods.length, cycles: cycles.length, payments: payments.length, appDefaultTuition: num(appSettings.defaultTuition) },
      coverage: { paymentDateMin: paymentDates[0] || '', paymentDateMax: paymentDates.at(-1) || '', periodStartMin: periodDates[0] || '', periodStartMax: periodDates.at(-1) || '', august2026PaymentCount: paymentDates.filter(item => item.startsWith('2026-08-')).length, august2026ConfirmedPaymentCount: confirmedPaymentDates.filter(item => item.startsWith('2026-08-')).length },
      categories: {
        studentsWithPersonalRate: countBy(withPersonal),
        studentsClassOnly: countBy(classOnly),
        studentsCycleOnly: countBy(cycleOnly),
        studentsMixedCycleAndMonthly: countBy(mixed),
        periodsAt600WithDifferentExpectedRate: countBy(period600),
        periodsAt700WithPersonalAgreement500: countBy(period700WithPersonal500),
        receiptsWithoutTuitionPeriodId: countBy(missingPeriodReceipts),
        august2026ReceiptsAllocatedToJuneJulyPeriods: countBy(augustCatchup),
        august2026LegacyReceiptsTaggedJuneJulyWithoutPeriod: countBy(augustLegacyCatchup),
        legacyCyclesAt700000: countBy(cyclesAt700),
        legacyOutstandingExactly700000: countBy(legacyOutstanding700),
        legacy500000ManualAdjustments: countBy(legacy500ManualAdjustments),
      },
      diagnostics: { appSettings: { defaultTuition: num(appSettings.defaultTuition), schoolYear: str(appSettings.schoolYear) }, cycleAmountDistribution, cyclesAt700, legacyOutstanding700, legacy500ManualAdjustments },
      details: {
        studentsWithPersonalRate: withPersonal.map(row => ({ studentId: row.student.id, name: str(row.student.name), classId: row.info.classId, className: row.info.className, agreements: row.studentAgreements.map(item => ({ id: item.id, amount: num(item.amount), effectiveFrom: date(item.effectiveFrom), effectiveUntil: date(item.effectiveUntil), status: item.status || 'active' })) })),
        studentsClassOnly: classOnly.map(row => ({ studentId: row.student.id, name: str(row.student.name), classId: row.info.classId, className: row.info.className, classAmount: row.info.classAmount })),
        studentsCycleOnly: cycleOnly.map(row => ({ studentId: row.student.id, name: str(row.student.name), classId: row.info.classId, className: row.info.className, cycleCount: row.studentCycles.length, outstandingCycles: row.studentCycles.filter(item => ['due', 'overdue', 'partial'].includes(str(item.status))).length })),
        studentsMixedCycleAndMonthly: mixed.map(row => ({ studentId: row.student.id, name: str(row.student.name), classId: row.info.classId, className: row.info.className, cycleCount: row.studentCycles.length, periodCount: row.studentPeriods.length })),
        periodsAt600WithDifferentExpectedRate: period600,
        periodsAt700WithPersonalAgreement500: period700WithPersonal500,
        receiptsWithoutTuitionPeriodId: missingPeriodReceipts,
        august2026ReceiptsAllocatedToJuneJulyPeriods: augustCatchup,
        august2026LegacyReceiptsTaggedJuneJulyWithoutPeriod: augustLegacyCatchup,
        legacyCyclesAt700000: cyclesAt700,
        legacyOutstandingExactly700000: legacyOutstanding700,
        legacy500000ManualAdjustments: legacy500ManualAdjustments,
      },
    };
    fs.writeFileSync(jsonPath, `${JSON.stringify(summary, null, 2)}\n`, 'utf8');
    const monthlyDataNote = summary.sourceCounts.periods === 0 && summary.sourceCounts.agreements === 0
      ? `${environmentLabel.toLowerCase()} hiện chưa có \`tuitionAgreements\` hoặc \`tuitionPeriods\`, các nhóm “kỳ 600/700” và “thu tháng 8 vào T6/T7” đang là **chưa có dữ liệu kỳ tháng để kiểm tra**, không phải kết luận sạch.`
      : `${environmentLabel.toLowerCase()} đã có dữ liệu kỳ tháng/thỏa thuận; các nhóm kỳ 600/700 được đối chiếu theo mức cá nhân tại ngày bắt đầu kỳ và mức lớp.`;
    const augustNote = summary.coverage.august2026PaymentCount > 0
      ? `Phiếu tháng 8 có ${summary.coverage.august2026ConfirmedPaymentCount} phiếu còn hiệu lực sau khi loại phiếu voided.`
      : 'Không có phiếu thu tháng 8 trong phạm vi dữ liệu.';
    const md = [
      `# Audit học phí Firebase ${environmentLabel.toLowerCase()} — ${asOf}`,
      '',
      `- Project: \`${projectId}\``, `- Thời điểm đối chiếu: \`${asOf}\``, '- Chế độ: **read-only**, không ghi/xóa dữ liệu.',
      '', '## Quy mô dữ liệu', '', '| Đối tượng | Số lượng |', '|---|---:|', ...Object.entries(summary.sourceCounts).map(([key, value]) => `| ${key} | ${value} |`),
      '', '## Kết quả theo nhóm yêu cầu', '', '| Nhóm audit | Số trường hợp |', '|---|---:|',
      `| Học sinh có mức cá nhân | ${summary.categories.studentsWithPersonalRate} |`,
      `| Học sinh chỉ có mức lớp | ${summary.categories.studentsClassOnly} |`,
      `| Chỉ còn cycle cũ | ${summary.categories.studentsCycleOnly} |`,
      `| Có cả cycle cũ và kỳ tháng | ${summary.categories.studentsMixedCycleAndMonthly} |`,
      `| Kỳ 600.000đ nhưng mức kỳ vọng khác | ${summary.categories.periodsAt600WithDifferentExpectedRate} |`,
      `| Kỳ 700.000đ nhưng thỏa thuận cá nhân 500.000đ | ${summary.categories.periodsAt700WithPersonalAgreement500} |`,
      `| Phiếu thu thiếu tuitionPeriodId | ${summary.categories.receiptsWithoutTuitionPeriodId} |`,
      `| Phiếu thu tháng 8/2026 phân bổ vào kỳ T6/T7 | ${summary.categories.august2026ReceiptsAllocatedToJuneJulyPeriods} |`,
      `| Phiếu thu tháng 8/2026 có metadata T6/T7 nhưng thiếu kỳ tháng | ${summary.categories.august2026LegacyReceiptsTaggedJuneJulyWithoutPeriod} |`,
      `| Cycle cũ có mức 700.000đ | ${summary.categories.legacyCyclesAt700000} |`,
      `| Cycle cũ còn phải thu đúng 700.000đ (sau khi trừ đã thu) | ${summary.categories.legacyOutstandingExactly700000} |`,
      `| Cycle cũ đã điều chỉnh thủ công xuống 500.000đ | ${summary.categories.legacy500000ManualAdjustments} |`,
      '', '## Phạm vi dữ liệu', '',
      `- Phiếu thu từ ${displayDate(summary.coverage.paymentDateMin)} đến ${displayDate(summary.coverage.paymentDateMax)}; tháng 8/2026 có **${summary.coverage.august2026PaymentCount}** phiếu trong lịch sử, trong đó còn hiệu lực **${summary.coverage.august2026ConfirmedPaymentCount}** phiếu.`,
      `- Kỳ tháng hiện có: **${summary.sourceCounts.periods}**; thỏa thuận cá nhân hiện có: **${summary.sourceCounts.agreements}**.`,
      `- ${monthlyDataNote} ${augustNote}`,
      '', '## Chẩn đoán bổ sung về mức 700.000đ', '',
      `Phân bố mức phải thu của ${cycles.length} cycle cũ: ${Object.entries(cycleAmountDistribution).map(([amount, count]) => `${money(amount)} (${count})`).join(', ') || 'không có dữ liệu'}.`,
      '', table(summary.details.legacyCyclesAt700000, 'Cycle 700.000đ'),
      '', '### Các cycle còn lại đúng 700.000đ', '', table(summary.details.legacyOutstandingExactly700000, 'Phân rã số dư'),
      '', '## Dấu vết mức 500.000đ trong dữ liệu legacy', '', table(summary.details.legacy500000ManualAdjustments, 'Điều chỉnh legacy'),
      '', '## 1. Học sinh có mức cá nhân', '', table(summary.details.studentsWithPersonalRate.map(item => ({ ...item, detail: item.agreements.map(a => `${money(a.amount)} từ ${displayDate(a.effectiveFrom)}`).join('; ') })), 'Mức cá nhân'),
      '', '## 2. Học sinh chỉ có mức lớp', '', table(summary.details.studentsClassOnly.map(item => ({ ...item, detail: `Mức lớp ${money(item.classAmount)}` })), 'Mức lớp'),
      '', '## 3. Chỉ còn dữ liệu cycle cũ', '', table(summary.details.studentsCycleOnly.map(item => ({ ...item, detail: `${item.cycleCount} cycle · ${item.outstandingCycles} cycle còn trạng thái cần thu` })), 'Dữ liệu cũ'),
      '', '## 4. Có cả cycle cũ và kỳ tháng', '', table(summary.details.studentsMixedCycleAndMonthly.map(item => ({ ...item, detail: `${item.cycleCount} cycle + ${item.periodCount} kỳ tháng` })), 'Dữ liệu trộn'),
      '', '## 5. Kỳ 600.000đ nhưng lớp/cá nhân có mức khác', '', table(summary.details.periodsAt600WithDifferentExpectedRate),
      '', '## 6. Kỳ 700.000đ nhưng học sinh có thỏa thuận 500.000đ', '', table(summary.details.periodsAt700WithPersonalAgreement500),
      '', '## 7. Phiếu thu chưa gắn tuitionPeriodId', '', table(summary.details.receiptsWithoutTuitionPeriodId, 'Phiếu thu'),
      '', '## 8. Phiếu thu tháng 8/2026 phân bổ cho kỳ T6/T7', '', table(summary.details.august2026ReceiptsAllocatedToJuneJulyPeriods, 'Phiếu thu → kỳ dịch vụ'),
      '', '## Quy tắc diễn giải', '',
      '- Mức kỳ vọng được xác định theo thứ tự: thỏa thuận cá nhân đang hiệu lực tại ngày bắt đầu kỳ → mức mặc định của lớp.',
      '- Mức 600.000đ chỉ được đánh dấu bất thường khi đã có mức kỳ vọng khác; không tự động kết luận đó là sai lịch sử.',
      '- Phiếu thiếu `tuitionPeriodId` được giữ nguyên; báo cáo không tự phân bổ lại.',
      '- Trường hợp kỳ 700.000đ / thỏa thuận 500.000đ cần điều chỉnh kỳ hoặc đối soát phiếu thu sau khi chủ tài khoản xác nhận.',
      '', '## Đề nghị xử lý tiếp theo', '',
      '1. Rà soát nhóm kỳ 700.000đ / thỏa thuận 500.000đ trước.',
      '2. Rà soát nhóm phiếu thu thiếu `tuitionPeriodId` và nhóm thu bù tháng 8.',
      '3. Chỉ sau khi xác nhận mới tạo adjustment/void-replacement; không sửa trực tiếp lịch sử.',
    ].join('\n');
    fs.writeFileSync(mdPath, `${md}\n`, 'utf8');
    console.log(JSON.stringify({ jsonPath, mdPath, categories: summary.categories }, null, 2));
  } finally {
    await app.delete();
  }
}
main().catch(error => { console.error(error.stack || error.message || error); process.exitCode = 1; });
