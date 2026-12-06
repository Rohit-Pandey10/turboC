/**
 * Minimal IndexedDB persistence store for:
 *  - workspace deltas produced by js-dos `ci.persist(true)`
 *  - optional user-uploaded Turbo C++ 3.0 bundles (BYO_TURBO_C mode)
 */
const DB_NAME = "turbo-c-web-v1";
const DB_VERSION = 1;
const STORE_NAME = "blobs";
const IDB_TIMEOUT_MS = 3000;

let dbPromise: Promise<IDBDatabase> | null = null;

function withTimeout<T>(promise: Promise<T>, label: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = globalThis.setTimeout(() => {
      reject(new Error(`${label} timed out after ${IDB_TIMEOUT_MS}ms`));
    }, IDB_TIMEOUT_MS);
    promise.then(
      (val) => {
        globalThis.clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        globalThis.clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  const openPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onblocked = () => reject(new Error("IndexedDB open blocked"));
    req.onerror = () => reject(req.error ?? new Error("IndexedDB open failed"));
  });

  dbPromise = withTimeout(openPromise, "IndexedDB open").catch((err) => {
    dbPromise = null;
    throw err;
  });
  return dbPromise;
}

export async function idbGetBytes(key: string): Promise<Uint8Array | null> {
  const db = await openDb();
  return withTimeout(
    new Promise<Uint8Array | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => {
        const val = req.result;
        if (!val) return resolve(null);
        if (val instanceof Uint8Array) return resolve(val);
        if (val instanceof ArrayBuffer) return resolve(new Uint8Array(val));
        resolve(null);
      };
      req.onerror = () => reject(req.error ?? new Error(`IndexedDB read failed: ${key}`));
      tx.onabort = () => reject(tx.error ?? new Error(`IndexedDB read aborted: ${key}`));
    }),
    `IndexedDB read (${key})`
  );
}

export async function idbPutBytes(key: string, bytes: Uint8Array): Promise<void> {
  const db = await openDb();
  const copy = new Uint8Array(bytes);
  return withTimeout(
    new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(copy, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error(`IndexedDB write failed: ${key}`));
      tx.onabort = () => reject(tx.error ?? new Error(`IndexedDB write aborted: ${key}`));
    }),
    `IndexedDB write (${key})`
  );
}

export async function idbDeleteKey(key: string): Promise<void> {
  const db = await openDb();
  return withTimeout(
    new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error(`IndexedDB delete failed: ${key}`));
      tx.onabort = () => reject(tx.error ?? new Error(`IndexedDB delete aborted: ${key}`));
    }),
    `IndexedDB delete (${key})`
  );
}

export function workspaceDeltaKey(profileId: string): string {
  return `workspace_delta:${profileId}`;
}

export function byoBundleKey(profileId: string): string {
  return `byo_bundle:${profileId}`;
}
