// Field masks keep profiles, journal content, payment snapshots and audit logs out of memory.
const fields = {
  students: 'status currentClassId startDate endDate dob parentPhone studentPhone phone',
  teachers: 'phone dob startDate endDate',
  classes: 'status startDate endDate',
  enrollments: 'studentId classId status startDate endDate source previousEnrollmentId updatedAt',
  lessonSessions: 'classId status businessDate startTime migrationBatchId updatedAt',
  attendance: 'studentId status attendanceType enrollmentId migrationBatchId updatedAt',
  events: 'classId date',
  tuitionAgreements: 'studentId status effectiveFrom effectiveUntil anchorDay amount version',
  periods: 'studentId agreementId agreementVersion agreementSnapshot.id agreementSnapshot.version agreementSnapshot.anchorDay agreementSnapshot.amount periodStart periodEndExclusive dueDate tuitionMonth tuitionYear originalAmountDue adjustmentTotal adjustmentReason amountDue amountPaid refundedAmount balance status reviewRequired version createdAt updatedAt',
  adjustments: 'effectiveDate status amountDelta',
  payments: 'studentId tuitionPeriodId paidDate amount status version createdAt updatedAt',
  expenses: 'expenseDate amount status',
  financeAdjustments: 'studentId sourcePeriodId paymentId type originalType reversesAdjustmentId effectiveDate amount status version createdAt updatedAt',
  tuitionMonthlySnapshots: 'monthKey rows metrics',
  monthlySummaries: 'domain monthKey paymentCount paymentTotal expenseCount expenseTotal refundCount refundReversalCount refundTotal totalSessions amountDue amountPaid balance',
};
export const rentalFields = {
  rentalSlots: 'startDate endDate status unitPrice version phone',
  scheduleRules: 'slotId weekday startTime endTime activeFrom activeTo version',
  rentalPeriods: 'slotId monthKey startDate endDate dueDate plannedSessions billableSessions amountDue amountPaid balance unitPrice status frozen paymentId',
  rentalPayments: 'monthKey periodId status amount paidDate',
};
type Source = keyof typeof fields | keyof typeof rentalFields;
const groups: Partial<Record<Source, RegExp>> = {
  periods: /^tuitionAccounts\/[^/]+\/periods\/[^/]+$/,
  adjustments: /^tuitionAccounts\/[^/]+\/periods\/[^/]+\/adjustments\/[^/]+$/,
  scheduleRules: /^rentalSlots\/[^/]+\/scheduleRules\/[^/]+$/,
  attendance: /^lessonSessions\/[^/]+\/attendance\/[^/]+$/,
  events: /^studentHistory\/[^/]+\/events\/[^/]+$/,
};

export type Row = {
  id: string; path: string; status?: string; startDate?: string; endDate?: string;
  effectiveFrom?: string; effectiveUntil?: string; [field: string]: any;
};
export type Data = Record<Source, Row[]>;

// Restrict the adapter to queries and a server-enforced read-only snapshot.
// Never pass a Firestore handle, transaction or DocumentReference to the checks.
type Projection = { select(...mask: string[]): unknown };
type Collection = Projection & { where(field: 'domain', op: 'in', domains: string[]): Projection };
type ReadTransaction = {
  get(query: unknown): Promise<{ docs: { id: string; ref: { path: string }; data(): Record<string, unknown> }[] }>;
};
export interface HealthReader {
  collection(name: string): Collection;
  collectionGroup(name: string): Projection;
  runTransaction<T>(read: (tx: ReadTransaction) => Promise<T>, options: { readOnly: true }): Promise<T>;
}

export function readHealthData(db: HealthReader, includeRental = false): Promise<Data> {
  return db.runTransaction(async tx => {
    const data = { rentalSlots: [], scheduleRules: [], rentalPeriods: [], rentalPayments: [] } as Data;
    const sources = includeRental ? { ...fields, ...rentalFields } : fields;
    for (const [source, mask] of Object.entries(sources)) {
      const name = source as Source;
      const group = groups[name];
      // Filter on the server so historical summaries never reach CORE date checks by default.
      const query = name === 'monthlySummaries' && !includeRental
        ? db.collection(name).where('domain', 'in', ['finance', 'training', 'operations', 'scores'])
        : group ? db.collectionGroup(name) : db.collection(name);
      const snapshot = await tx.get(query.select(...mask.split(' ')));
      data[name] = snapshot.docs
        .filter(doc => !group || group.test(doc.ref.path))
        .map(doc => ({ ...doc.data(), id: doc.id, path: doc.ref.path }));
    }
    return data;
  }, { readOnly: true });
}

export const checks = {
  'A08-1': 'Nợ trong thời gian nghỉ',
  'A08-2': 'Kỳ trùng và thỏa thuận',
  'A08-3': 'Trạng thái kỳ và quá hạn',
  'A09-1': 'Phiếu thu, hoàn, đảo hoàn và hủy',
  'A09-2': 'Điều chỉnh phí và tổng tháng',
  'A10-1': 'Trùng lịch thuê',
  'A10-2': 'Phải thu và tổng thuê phòng',
  CORE: 'SĐT, ngày, danh sách lớp và Student 360',
};
export type Group = keyof typeof checks;
export type Issue = {
  group: Group; severity: 'WARNING' | 'CRITICAL'; code: string; path: string;
  field?: string; related?: string; expected?: string | number; actual?: string | number | null;
};
export type Emit = (group: Group, code: string, path: string,
  details?: Pick<Issue, 'field' | 'expected' | 'actual' | 'related'>, severity?: Issue['severity']) => void;

export function groupBy<T>(rows: T[], key: (row: T) => string) {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const id = key(row);
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id)!.push(row);
  }
  return groups;
}

export function compare(emit: Emit, group: Group, code: string, row: Row, expected: Record<string, number | string>) {
  for (const [field, value] of Object.entries(expected)) {
    if (row[field] !== value) emit(group, code, row.path, { field, expected: value, actual: row[field] ?? null });
  }
}
