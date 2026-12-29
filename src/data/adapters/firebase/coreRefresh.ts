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
const CACHE_SCHEMA = 2;
const CACHE_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;
const IDB_NAME = 'nk-attendance-cache-v1';
const IDB_STORE = 'entries';

function defaultStorage(): AttendanceStorage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function compactAttendanceRow(row: Row): Row {
  return {
    id: row.id ?? '',
    studentId: row.studentId ?? row.id ?? '',
    status: row.status ?? 'present',
    ...(row.note ? { note: row.note } : {}),
    ...(row.attendanceType && row.attendanceType !== 'regular' ? { attendanceType: row.attendanceType } : {}),
    ...(row.version ? { version: Number(row.version) } : {}),
  };
}

function openIdb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise(resolve => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readIdb(key: string): Promise<Map<string, Entry> | null> {
  const db = await openIdb();
  if (!db) return null;
  return new Promise(resolve => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => {
        const parsed = req.result;
        db.close();
        resolve(parseCachePayload(parsed));
      };
      req.onerror = () => { db.close(); resolve(null); };
    } catch {
      try { db.close(); } catch {}
      resolve(null);
    }
  });
}

async function writeIdb(key: string, entries: Map<string, Entry>): Promise<boolean> {
  const db = await openIdb();
  if (!db) return false;
  return new Promise(resolve => {
    try {
      const plain: Record<string, Entry> = {};
      for (const [id, entry] of entries.entries()) plain[id] = entry;
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put({ v: CACHE_SCHEMA, savedAt: Date.now(), entries: plain }, key);
      tx.oncomplete = () => { db.close(); resolve(true); };
      tx.onerror = () => { db.close(); resolve(false); };
    } catch {
      try { db.close(); } catch {}
      resolve(false);
    }
  });
}

export function clearPersistedAttendanceCaches() {
  try {
    if (typeof localStorage !== 'undefined') {
      Object.keys(localStorage)
        .filter(key => key.startsWith(ATTENDANCE_CACHE_PREFIX))
        .forEach(key => localStorage.removeItem(key));
    }
  } catch { /* Ignore storage errors on sign-out. */ }
  try {
    if (typeof indexedDB !== 'undefined') indexedDB.deleteDatabase(IDB_NAME);
  } catch { /* Ignore IDB errors on sign-out. */ }
}

function lessonRevision(lesson: Row): string | null {
  if (!lesson?.id || !Number.isSafeInteger(lesson.version) || lesson.version < 1 || !lesson.updatedAt) return null;
  return JSON.stringify([lesson.version, lesson.updatedAt, lesson.businessDate, lesson.attendanceState, lesson.attendanceCount]);
}

function parseCachePayload(parsed: any): Map<string, Entry> {
  const map = new Map<string, Entry>();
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
  return map;
}

function readLocalStorage(key: string, storage: AttendanceStorage | null): Map<string, Entry> {
  if (!key || !storage) return new Map();
  try {
    const raw = storage.getItem(key);
    if (!raw) return new Map();
    return parseCachePayload(JSON.parse(raw));
  } catch {
    return new Map();
  }
}

function writeLocalStorage(key: string, entries: Map<string, Entry>, storage: AttendanceStorage | null) {
  if (!key || !storage) return;
  try {
    const plain: Record<string, Entry> = {};
    for (const [id, entry] of entries.entries()) plain[id] = entry;
    const serialized = JSON.stringify({ v: CACHE_SCHEMA, savedAt: Date.now(), entries: plain });
    storage.setItem(key, serialized);
  } catch { /* Quota exceeded in localStorage is handled by IndexedDB primary store. */ }
}

// Owned by one authenticated AdminApp. Persisted entries are strictly scoped by
// project+environment+UID and verified against fresh server lesson revisions on every boot.
export class CoreRefresh {
  private previous = new Map<string, Entry>();
  private generation = 0;
  private tuition = new TuitionHistory();
  private readonly cacheKey: string;
  private readonly storage: AttendanceStorage | null;
  private readonly useIdb: boolean;
  private hydrated: Promise<void> | null = null;

  constructor(options?: CoreRefreshOptions) {
    this.cacheKey = options?.cacheKey || '';
    this.useIdb = options?.storage === undefined && typeof indexedDB !== 'undefined';
    this.storage = options?.storage !== undefined ? options.storage : defaultStorage();
    if (this.cacheKey) {
      const legacyKey = this.cacheKey.replace(/:v\d+$/, ':v1');
      if (legacyKey !== this.cacheKey) {
        try { this.storage?.removeItem(legacyKey); } catch {}
      }
      if (!this.useIdb) {
        this.previous = readLocalStorage(this.cacheKey, this.storage);
      }
    }
  }

  async hydrate(): Promise<void> {
    if (!this.cacheKey || !this.useIdb) return;
    if (!this.hydrated) {
      const epoch = this.generation;
      this.hydrated = readIdb(this.cacheKey).then(loaded => {
        if (epoch !== this.generation) return;
        if (loaded && loaded.size > 0 && this.previous.size === 0) {
          this.previous = loaded;
        }
      });
    }
    await this.hydrated;
  }

  clear() {
    this.generation++;
    this.tuition.clear();
    this.previous.clear();
    this.hydrated = null;
  }

  private savePersisted(entries: Map<string, Entry>) {
    if (!this.cacheKey) return;
    if (this.useIdb) {
      void writeIdb(this.cacheKey, entries);
    } else {
      writeLocalStorage(this.cacheKey, entries, this.storage);
    }
  }

  begin(reason: string, overview = false, reuseAttendance = true) {
    // Deferred history runs after finish has published next. Compare against the prior snapshot.
    const previous = this.previous;
    const next = new Map<string, Entry>();
    const epoch = this.generation;
    const history = this.tuition.begin(reuseAttendance ? reason : 'baseline', overview);
    const start = performance.now();
    const counts = { pages: 0, serverDocs: 0, cacheDocs: 0, reusedDocs: 0, skippedQueries: 0 };
    const allowReuse = reuseAttendance && ['boot', 'interval', 'mutation', 'screen'].includes(reason);
    const persist = () => {
      if (this.generation !== epoch || !this.cacheKey) return;
      this.savePersisted(this.previous);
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
        const revision = reuseAttendance ? lessonRevision(lesson) : null;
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
          next.set(lesson.id, { revision, rows: rows.map(compactAttendanceRow) });
        }
        return rows;
      },
      persist,
      finish: (ok: boolean, metrics: Record<string, unknown> = {}) => {
        if (this.generation !== epoch) return;
        history.finish(ok);
        this.previous = ok ? next : new Map();
        if (ok && this.cacheKey) this.savePersisted(this.previous);
        if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('nk:core-read', {
          detail: { history: history.counts, reason, ok, ...metrics, ...counts, ms: performance.now() - start },
        }));
      },
    };
  }
}
export type RefreshRun = ReturnType<CoreRefresh['begin']>;
