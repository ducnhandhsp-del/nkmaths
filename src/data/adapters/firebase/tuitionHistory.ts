type Row = Record<string, any>;

// A monthly period starts at v1, with no history. A supported adjustment
// increments version in the same transaction. At v2 there can be at most
// one adjustment: a rate change has nonzero delta, a manual decision has
// a reason. From v3 two changes could cancel even without a reason.
function unmarkedPeriod(studentId: string, p: Row) {
  return p.schemaVersion === 1 && p.studentId === studentId && !!studentId
    && typeof p.id === 'string' && !!p.id && Number.isSafeInteger(p.version) && p.version > 0
    && typeof p.updatedAt === 'string' && Number.isFinite(Date.parse(p.updatedAt))
    && typeof p.periodStart === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p.periodStart)
    && p.adjustmentTotal === 0 && !p.adjustmentReason
    && Number.isSafeInteger(p.originalAmountDue) && p.originalAmountDue >= 0
    && p.amountDue === p.originalAmountDue;
}

// Negative cache only. Never reuse financial rows or calculate from net delta.
// Owned by the mounted account; not shared between tabs or persisted.
export class TuitionHistory {
  private empty = new Map<string, string>();
  private fromOverview = false;
  private epoch = 0;
  private unexpectedHistory = false;

  clear() {
    this.epoch++;
    this.empty.clear();
    this.fromOverview = false;
  }

  begin(reason: string, overview = false) {
    const epoch = this.epoch;
    const enteringDetail = reason === 'screen' && !overview && this.fromOverview;
    const next = new Map<string, string>();
    const counts = { queried: 0, byVersion: 0, verifiedEmpty: 0, documents: 0 };
    return {
      counts,
      load: async (studentId: string, p: Row, fetch: () => Promise<Row[]>) => {
        const eligible = unmarkedPeriod(studentId, p);
        const key = JSON.stringify([studentId, p.id]);
        const stamp = JSON.stringify([p.version, p.updatedAt, p.periodStart, p.originalAmountDue]);
        const canSkip = eligible && !this.unexpectedHistory && epoch === this.epoch;
        if (canSkip && (reason === 'boot' || reason === 'interval') && p.version <= 2) {
          // Only a completed overview can carry this inference into detail.
          // The detail read still fetches every parent from the server.
          if (overview) next.set(key, stamp);
          counts.byVersion++;
          return [];
        }
        if (canSkip && (reason === 'interval' || enteringDetail) && this.empty.get(key) === stamp) {
          if (p.version <= 2) counts.byVersion++;
          else {
            next.set(key, stamp);
            counts.verifiedEmpty++;
          }
          return [];
        }
        counts.queried++;
        const rows = await fetch();
        counts.documents += rows.length;
        if (eligible && !rows.length) next.set(key, stamp);
        // A full refresh detecting a nonstandard write disables shortcuts
        // for this session, including after a failed or interrupted load.
        if (eligible && p.version <= 2 && rows.length) this.unexpectedHistory = true;
        return rows;
      },
      finish: (ok: boolean) => {
        if (epoch !== this.epoch) return;
        this.fromOverview = ok && overview && !this.unexpectedHistory;
        this.empty = ok && !this.unexpectedHistory ? next : new Map();
      },
    };
  }
}
