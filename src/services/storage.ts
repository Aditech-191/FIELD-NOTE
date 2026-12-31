import type { ObservationRow, PendingObservation, Study } from '../types';

const DB_NAME = 'fieldnote_db_v1';
const DB_VERSION = 1;

const STORE_STUDIES = 'studies';
const STORE_ROWS = 'rows';
const STORE_PENDING = 'pending';
const ACTIVE_STUDY_KEY = 'fieldnote_active_study_id';

let dbPromise: Promise<IDBDatabase> | null = null;

function isIndexedDbSupported(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_STUDIES)) {
        db.createObjectStore(STORE_STUDIES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_ROWS)) {
        const rowStore = db.createObjectStore(STORE_ROWS, { keyPath: 'id' });
        rowStore.createIndex('studyId', 'studyId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_PENDING)) {
        const pendingStore = db.createObjectStore(STORE_PENDING, { keyPath: 'id' });
        pendingStore.createIndex('studyId', 'studyId', { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Could not open IndexedDB'));
  });

  return dbPromise;
}

function fallbackRead<T>(key: string): T[] {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T[]) : [];
  } catch {
    return [];
  }
}

function fallbackWrite<T>(key: string, items: T[]): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(items));
  } catch {
    // Ignore storage quota failures in fallback mode.
  }
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

export function getStoredActiveStudyId(): string | null {
  try {
    return window.localStorage.getItem(ACTIVE_STUDY_KEY);
  } catch {
    return null;
  }
}

export function setStoredActiveStudyId(studyId: string | null): void {
  try {
    if (studyId) window.localStorage.setItem(ACTIVE_STUDY_KEY, studyId);
    else window.localStorage.removeItem(ACTIVE_STUDY_KEY);
  } catch {
    // Ignore storage access errors.
  }
}

export async function loadAllStudies(): Promise<Study[]> {
  if (!isIndexedDbSupported()) {
    return fallbackRead<Study>(`fn_${STORE_STUDIES}`);
  }
  const db = await openDb();
  const tx = db.transaction(STORE_STUDIES, 'readonly');
  const items = (await requestToPromise(tx.objectStore(STORE_STUDIES).getAll())) as Study[];
  return items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function saveStudy(study: Study): Promise<void> {
  if (!isIndexedDbSupported()) {
    const existing = fallbackRead<Study>(`fn_${STORE_STUDIES}`).filter((s) => s.id !== study.id);
    fallbackWrite(`fn_${STORE_STUDIES}`, [study, ...existing]);
    return;
  }
  const db = await openDb();
  const tx = db.transaction(STORE_STUDIES, 'readwrite');
  tx.objectStore(STORE_STUDIES).put(study);
  await transactionDone(tx);
}

export async function deleteStudy(studyId: string): Promise<void> {
  if (!isIndexedDbSupported()) {
    fallbackWrite(
      `fn_${STORE_STUDIES}`,
      fallbackRead<Study>(`fn_${STORE_STUDIES}`).filter((s) => s.id !== studyId)
    );
    fallbackWrite(
      `fn_${STORE_ROWS}`,
      fallbackRead<ObservationRow>(`fn_${STORE_ROWS}`).filter((r) => r.studyId !== studyId)
    );
    fallbackWrite(
      `fn_${STORE_PENDING}`,
      fallbackRead<PendingObservation>(`fn_${STORE_PENDING}`).filter((p) => p.studyId !== studyId)
    );
    return;
  }

  const db = await openDb();
  const tx = db.transaction([STORE_STUDIES, STORE_ROWS, STORE_PENDING], 'readwrite');
  tx.objectStore(STORE_STUDIES).delete(studyId);

  const rowStore = tx.objectStore(STORE_ROWS);
  const rowKeys = await requestToPromise(rowStore.index('studyId').getAllKeys(studyId));
  for (const key of rowKeys) rowStore.delete(key);

  const pendingStore = tx.objectStore(STORE_PENDING);
  const pendingKeys = await requestToPromise(pendingStore.index('studyId').getAllKeys(studyId));
  for (const key of pendingKeys) pendingStore.delete(key);

  await transactionDone(tx);
}

export async function loadRowsForStudy(studyId: string): Promise<ObservationRow[]> {
  if (!isIndexedDbSupported()) {
    return fallbackRead<ObservationRow>(`fn_${STORE_ROWS}`)
      .filter((r) => r.studyId === studyId)
      .sort((a, b) => b.confirmedAt.localeCompare(a.confirmedAt));
  }
  const db = await openDb();
  const tx = db.transaction(STORE_ROWS, 'readonly');
  const items = (await requestToPromise(
    tx.objectStore(STORE_ROWS).index('studyId').getAll(studyId)
  )) as ObservationRow[];
  return items.sort((a, b) => b.confirmedAt.localeCompare(a.confirmedAt));
}

export async function saveRow(row: ObservationRow): Promise<void> {
  if (!isIndexedDbSupported()) {
    const existing = fallbackRead<ObservationRow>(`fn_${STORE_ROWS}`).filter((r) => r.id !== row.id);
    fallbackWrite(`fn_${STORE_ROWS}`, [row, ...existing]);
    return;
  }
  const db = await openDb();
  const tx = db.transaction(STORE_ROWS, 'readwrite');
  tx.objectStore(STORE_ROWS).put(row);
  await transactionDone(tx);
}

export async function saveRowsBatch(rows: ObservationRow[]): Promise<void> {
  if (rows.length === 0) return;
  if (!isIndexedDbSupported()) {
    const ids = new Set(rows.map((r) => r.id));
    const existing = fallbackRead<ObservationRow>(`fn_${STORE_ROWS}`).filter((r) => !ids.has(r.id));
    fallbackWrite(`fn_${STORE_ROWS}`, [...rows, ...existing]);
    return;
  }
  const db = await openDb();
  const tx = db.transaction(STORE_ROWS, 'readwrite');
  const store = tx.objectStore(STORE_ROWS);
  for (const row of rows) {
    store.put(row);
  }
  await transactionDone(tx);
}

export async function deleteRow(rowId: string): Promise<void> {
  if (!isIndexedDbSupported()) {
    fallbackWrite(
      `fn_${STORE_ROWS}`,
      fallbackRead<ObservationRow>(`fn_${STORE_ROWS}`).filter((r) => r.id !== rowId)
    );
    return;
  }
  const db = await openDb();
  const tx = db.transaction(STORE_ROWS, 'readwrite');
  tx.objectStore(STORE_ROWS).delete(rowId);
  await transactionDone(tx);
}

export async function loadPendingForStudy(studyId: string): Promise<PendingObservation[]> {
  if (!isIndexedDbSupported()) {
    return fallbackRead<PendingObservation>(`fn_${STORE_PENDING}`)
      .filter((p) => p.studyId === studyId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  const db = await openDb();
  const tx = db.transaction(STORE_PENDING, 'readonly');
  const items = (await requestToPromise(
    tx.objectStore(STORE_PENDING).index('studyId').getAll(studyId)
  )) as PendingObservation[];
  return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function savePendingObservation(item: PendingObservation): Promise<void> {
  if (!isIndexedDbSupported()) {
    const existing = fallbackRead<PendingObservation>(`fn_${STORE_PENDING}`).filter(
      (p) => p.id !== item.id
    );
    fallbackWrite(`fn_${STORE_PENDING}`, [item, ...existing]);
    return;
  }
  const db = await openDb();
  const tx = db.transaction(STORE_PENDING, 'readwrite');
  tx.objectStore(STORE_PENDING).put(item);
  await transactionDone(tx);
}

export async function deletePendingObservation(id: string): Promise<void> {
  if (!isIndexedDbSupported()) {
    fallbackWrite(
      `fn_${STORE_PENDING}`,
      fallbackRead<PendingObservation>(`fn_${STORE_PENDING}`).filter((p) => p.id !== id)
    );
    return;
  }
  const db = await openDb();
  const tx = db.transaction(STORE_PENDING, 'readwrite');
  tx.objectStore(STORE_PENDING).delete(id);
  await transactionDone(tx);
}
