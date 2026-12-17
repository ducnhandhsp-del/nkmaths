import { TuitionHistory } from './tuitionHistory';

type Row = Record<string, any>;
type Entry = { revision: string; rows: Row[] };
export type AttendanceStorage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};
export type CoreRefreshOptions = {
  cacheKey?: string;
  storage?: AttendanceStorage | null;
};

export const ATTENDANCE_CACHE_PREFIX = 'ltn-att-cache-firebase-';
const CACHE_SCHEMA = 1;
const CACHE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const CACHE_MAX_BYTES = 2_500_000;

function defaultStorage(): AttendanceStorage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function clearPersistedAttendanceCaches() {
  try {
    if (typeof localStorage === 'undefined') return;
    Object.keys(localStorage)
      .filter(key => key.startsWith(ATTENDANCE_CACHE_PREFIX))
      .forEach(key => localStorage.removeItem(key));
  } catch { /* Sign-out must proceed even if storage is unavailable. */ }
}

function lessonRevision(lesson: Row): string | null {
  if (!lesson?.id || !Number.isSafeInteger(lesson.version) || lesson.version < 1 || !lesson.updatedAt) return null;
  return JSON.stringify([lesson.version, lesson.updatedAt, lesson.businessDate, lesson.attendanceState, lesson.attendanceCount]);
}

function readPersisted(key: string, storage: AttendanceStorage | null): Map<string, Entry> {
  const map = new Map<string, Entry>();
  if (!key || !storage) return map;
  try {
    const raw = storage.getItem(key);
    if (!raw) return map;
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.v !== CACHE_SCHEMA || typeof parsed.savedAt !== 'number') return map;
    const age = Date.now() - parsed.savedAt;
    if (age > CACHE_MAX_AGE_MS || age < -60_000) return map;
    const entries = parsed.entries;
    if (!entries || typeof entries !== 'object') return map;
    for (const [id, entry] of Object.entries(entries)) {
      if (id && entry && typeof (entry as Entry).revision === 'string' && Array.isArray((entry as Entry).rows)) {
        map.set(id, { revision: (entry as Entry).revision, rows: (entry as Entry).rows });
      }
    }
  } catch { /* Corrupted storage falls back to server reads. */ }
  return map;
}

function writePersisted(key: string, entries: Map<string, Entry>, storage: AttendanceStorage | null) {
  if (!key || !storage) return;
  try {
    const plain: Record<string, Entry> = {};
    for (const [id, entry] of entries.entries()) plain[id] = entry;
    const serialized = JSON.stringify({ v: CACHE_SCHEMA, savedAt: Date.now(), entries: plain });
    if (serialized.length > CACHE_MAX_BYTES) {
      storage.removeItem(key);
      return;
    }
    storage.setItem(key, serialized);
  } catch { /* Storage quota or privacy mode falls back to RAM cache. */ }
}

// Owned by one authenticated AdminApp. Persisted entries are strictly scoped by
// project+environment+UID and verified against fresh server lesson revisions on every boot.
export class CoreRefresh {
  private previous = new Map<string, Entry>();
  private generation = 0;
  private tuition = new TuitionHistory();
  private readonly cacheKey: string;
  private readonly storage: AttendanceStorage | null;

  constructor(options?: CoreRefreshOptions) {
    this.cacheKey = options?.cacheKey || '';
    this.storage = options?.storage !== undefined ? options.storage : defaultStorage();
    if (this.cacheKey) {
      this.previous = readPersisted(this.cacheKey, this.storage);
    }
  }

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
    const allowReuse = reason === 'boot' || reason === 'interval' || reason === 'mutation';
    const persist = () => {
      if (this.generation !== epoch || !this.cacheKey) return;
      writePersisted(this.cacheKey, this.previous, this.storage);
    };
    return {
      history,
      counts,
      page(size: number, cached: boolean) {
        counts.pages++;
        counts[cached ? 'cacheDocs' : 'serverDocs'] += size;
      },
      hasCached: (lesson: Row): boolean => {
        if (!allowReuse || epoch !== this.generation) return false;
        const revision = lessonRevision(lesson);
        if (!revision) return false;
        return previous.get(lesson.id)?.revision === revision;
      },
      attendance: async (lesson: Row, read: () => Promise<Row[]>) => {
        const revision = lessonRevision(lesson);
        if (!revision) return read();
        // The operations transaction updates the parent with every attendance edit.
        const last = previous.get(lesson.id);
        if (epoch === this.generation && allowReuse && last?.revision === revision) {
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
      persist,
      finish: (ok: boolean) => {
        if (this.generation !== epoch) return;
        history.finish(ok);
        this.previous = ok ? next : new Map();
        if (ok && this.cacheKey) writePersisted(this.cacheKey, this.previous, this.storage);
        if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('nk:core-read', {
          detail: { history: history.counts, reason, ok, ...counts, ms: performance.now() - start },
        }));
      },
    };
  }
}
export type RefreshRun = ReturnType<CoreRefresh['begin']>;
