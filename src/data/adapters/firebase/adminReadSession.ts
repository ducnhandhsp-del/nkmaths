import { CoreRefresh, type CoreRefreshOptions } from './coreRefresh';

type Counts = { pages: number; server: number; cache: number; shared: number; reused: number };
type PhaseName = 'root' | 'tuition' | 'attendance';

/** One mounted account owns its listeners and revision-checked IndexedDB cache. */
export class AdminReadSession {
  private core: CoreRefresh;
  private subscriptions = new Map<string, () => void>();
  private generation = 0;

  constructor(options?: CoreRefreshOptions) { this.core = new CoreRefresh(options); }

  hydrate() { return this.core.hydrate(); }

  reset() {
    this.generation++;
    this.core.clear();
    this.subscriptions.forEach(stop => stop());
    this.subscriptions.clear();
  }

  begin(reason: string, month?: number, optimized = true, reuseAttendance = optimized) {
    const epoch = this.generation;
    const core = this.core.begin(reason, optimized && month !== undefined, reuseAttendance);
    let finished = false;
    const used = new Set<string>();
    const collections: Record<string, Counts> = {};
    const phaseMs: Partial<Record<PhaseName, number>> = {};
    const counts = (path: string) => collections[path.split('/').at(-1)!] ??=
      { pages: 0, server: 0, cache: 0, shared: 0, reused: 0 };
    return {
      ...core,
      month, optimized,
      attendance: async (lesson: Record<string, any>, fetch: () => Promise<Record<string, any>[]>) => {
        const cached = core.hasCached(lesson);
        const rows = await core.attendance(lesson, fetch);
        if (cached) counts('attendance').reused += rows.length;
        return rows;
      },
      // Keep only large bounded root queries attached while visible. The SDK
      // multiplexes identical getDocsFromServer calls on its current targets.
      pin: (path: string, key: string, subscribe: (fail: () => void) => () => void) => {
        if (!optimized || finished || epoch !== this.generation || typeof document === 'undefined' || document.visibilityState !== 'visible'
          || !['lessonSessions', 'payments', 'students', 'enrollments', 'tuitionAccounts', 'tuitionAgreements'].includes(path)) return false;
        used.add(key);
        if (this.subscriptions.has(key)) return true;
        if (this.subscriptions.size < 80) {
          let failed = false;
          let stop: (() => void) | undefined;
          stop = subscribe(() => {
            failed = true;
            if (stop && this.subscriptions.get(key) === stop) this.subscriptions.delete(key);
          });
          if (failed || epoch !== this.generation) stop();
          else this.subscriptions.set(key, stop);
        }
        return false;
      },
      page(path: string, size: number, cached = false, shared = false) {
        core.page(size, cached);
        const tally = counts(path);
        tally.pages++;
        tally[cached ? 'cache' : shared ? 'shared' : 'server'] += size;
      },
      phase(name: PhaseName, ms: number) {
        phaseMs[name] = +ms.toFixed(1);
      },
      finish: (ok: boolean) => {
        if (finished || epoch !== this.generation) return;
        finished = true;
        core.finish(ok, { scope: month === undefined ? 'full' : 'overview', optimized, reuseAttendance, collections, phaseMs });
        if (!ok) return this.reset();
        this.subscriptions.forEach((stop, key) => {
          if (!used.has(key)) { stop(); this.subscriptions.delete(key); }
        });
      },
    };
  }
}
export type AdminReadRun = ReturnType<AdminReadSession['begin']>;
