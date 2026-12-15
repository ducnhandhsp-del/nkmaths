import { TuitionHistory } from './tuitionHistory';

type Row = Record<string, any>;
type Entry = { revision: string; rows: Row[] };

// Owned by one authenticated AdminApp. Never persist the raw children or reuse
// them across sessions. Only a fully successful read can publish its cache.
export class CoreRefresh {
  private previous = new Map<string, Entry>();
  private generation = 0;
  private tuition = new TuitionHistory();

  clear() {
    this.generation++;
    this.tuition.clear();
    this.previous.clear();
  }

  begin(reason: string) {
    // Deferred history runs after finish has published next. Compare against the prior snapshot.
    const previous = this.previous;
    const next = new Map<string, Entry>();
    const epoch = this.generation;
    const history = this.tuition.begin(reason);
    const start = performance.now();
    const counts = { pages: 0, serverDocs: 0, cacheDocs: 0, reusedDocs: 0, skippedQueries: 0 };
    return {
      history,
      counts,
      page(size: number, cached: boolean) {
        counts.pages++;
        counts[cached ? 'cacheDocs' : 'serverDocs'] += size;
      },
      attendance: async (lesson: Row, read: () => Promise<Row[]>) => {
        if (!lesson.id || !Number.isSafeInteger(lesson.version) || lesson.version < 1 || !lesson.updatedAt) return read();
        // The operations transaction updates the parent with every attendance edit.
        const revision = JSON.stringify([lesson.version, lesson.updatedAt, lesson.businessDate, lesson.attendanceState, lesson.attendanceCount]);
        const last = previous.get(lesson.id);
        if (epoch === this.generation && (reason === 'interval' || reason === 'mutation') && last?.revision === revision) {
          next.set(lesson.id, last);
          counts.reusedDocs += last.rows.length;
          counts.skippedQueries++;
          return last.rows;
        }
        const rows = await read();
        if (lesson.attendanceCount?.total == null || lesson.attendanceCount.total === rows.length) {
          next.set(lesson.id, { revision, rows });
        }
        return rows;
      },
      finish: (ok: boolean) => {
        if (this.generation !== epoch) return;
        history.finish(ok);
        this.previous = ok ? next : new Map();
        if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('nk:core-read', {
          detail: { history: history.counts, reason, ok, ...counts, ms: performance.now() - start },
        }));
      },
    };
  }
}
export type RefreshRun = ReturnType<CoreRefresh['begin']>;
