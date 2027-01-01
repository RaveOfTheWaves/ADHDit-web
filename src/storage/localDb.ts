import {
  type BackupOperatorPrefs,
  createDefaultOperatorPrefs,
  createDefaultProgress,
  type PracticeSessionDoc,
  type UserProgressDoc,
} from '../domain/models';

const DB_NAME = 'adhdit-local-db';
const DB_VERSION = 1;
const STORE_KV = 'kv';
const LS_PREFIX = 'adhdit_v1_';

export interface StoredAppState {
  progress: UserProgressDoc;
  sessions: PracticeSessionDoc[];
  operatorPrefs: BackupOperatorPrefs;
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_KV)) {
          db.createObjectStore(STORE_KV);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGet<T>(key: string): Promise<T | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_KV, 'readonly');
      const store = tx.objectStore(STORE_KV);
      const req = store.get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    } finally {
      db.close();
    }
  });
}

async function idbSet<T>(key: string, value: T): Promise<boolean> {
  const db = await openDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_KV, 'readwrite');
      const store = tx.objectStore(STORE_KV);
      store.put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    } finally {
      db.close();
    }
  });
}

async function idbClear(): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_KV, 'readwrite');
      tx.objectStore(STORE_KV).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    } finally {
      db.close();
    }
  });
}

function lsGet<T>(key: string): T | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(LS_PREFIX + key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function lsSet<T>(key: string, value: T): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(LS_PREFIX + key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

function lsClear(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(LS_PREFIX + 'progress');
    localStorage.removeItem(LS_PREFIX + 'sessions');
    localStorage.removeItem(LS_PREFIX + 'prefs');
  } catch {
    // Ignore
  }
}

export async function loadAppState(): Promise<StoredAppState> {
  const [idbProgress, idbSessions, idbPrefs] = await Promise.all([
    idbGet<UserProgressDoc>('progress'),
    idbGet<PracticeSessionDoc[]>('sessions'),
    idbGet<BackupOperatorPrefs>('prefs'),
  ]);

  const progress =
    idbProgress ?? lsGet<UserProgressDoc>('progress') ?? createDefaultProgress();
  const sessions = idbSessions ?? lsGet<PracticeSessionDoc[]>('sessions') ?? [];
  const operatorPrefs =
    idbPrefs ?? lsGet<BackupOperatorPrefs>('prefs') ?? createDefaultOperatorPrefs();

  return { progress, sessions, operatorPrefs };
}

export async function saveProgress(progress: UserProgressDoc): Promise<void> {
  lsSet('progress', progress);
  await idbSet('progress', progress);
}

export async function saveSessions(sessions: PracticeSessionDoc[]): Promise<void> {
  const trimmed = sessions.slice(0, 500);
  lsSet('sessions', trimmed);
  await idbSet('sessions', trimmed);
}

export async function saveOperatorPrefs(prefs: BackupOperatorPrefs): Promise<void> {
  lsSet('prefs', prefs);
  await idbSet('prefs', prefs);
}

export async function clearAllStorage(): Promise<void> {
  lsClear();
  await idbClear();
}
