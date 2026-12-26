/** IndexedDB cache keyed by SHA-256 of (text + model + baseUrl + prompt + method + order). */
import type { CacheKeyParts } from './types';
import { MIN_TOP_LOGPROBS } from './providers';

const DB_NAME = 'leadScoringCache';
const STORE = 'calls';
const DB_VERSION = 1;

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const r = indexedDB.open(DB_NAME, DB_VERSION);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  return dbPromise;
}

/** SHA-256 hex of a string via crypto.subtle. */
export async function sha256(s: string): Promise<string> {
  const buf = new TextEncoder().encode(s);
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
}

export async function cacheKey(p: CacheKeyParts): Promise<string> {
  // Scores cached before providers enforced ten candidates did not meet the same validation rules.
  const parts = ['v2', p.text, p.model, p.baseUrl, p.promptVersion, p.method, p.order ?? 'abc', p.topLogprobs ?? MIN_TOP_LOGPROBS];
  return sha256(parts.join('\u0001'));
}

export async function cacheGet<T>(key: string): Promise<T | undefined> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).get(key);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => reject(req.error);
  });
}

export async function cachePut<T>(key: string, value: T): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function cacheClear(): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/** Test-only hook: inject an in-memory fake instead of IndexedDB. */
export function __setFakeDbForTests(fake: {
  get(k: string): Promise<unknown>;
  put(k: string, v: unknown): Promise<void>;
  clear(): Promise<void>;
}): void {
  dbPromise = Promise.resolve({
    transaction(_s: string, _m: string) {
      const target = {
        get(k: string) {
          const req = { onsuccess: null as ((e: Event) => void) | null, onerror: null, result: undefined as unknown };
          fake.get(k).then(v => {
            req.result = v;
            req.onsuccess?.(new Event('success'));
          });
          return req as unknown as IDBRequest;
        },
        put(v: unknown, k: string) {
          void fake.put(k, v);
          return {} as IDBRequest;
        },
        clear() { void fake.clear(); return {} as IDBRequest; }
      };
      const tx: Partial<IDBTransaction> = {
        oncomplete: null, onerror: null,
        objectStore: () => target as unknown as IDBObjectStore
      };
      // Trigger completion asynchronously for put/clear
      queueMicrotask(() => (tx.oncomplete as ((e: Event) => void) | null)?.(new Event('complete')));
      return tx as IDBTransaction;
    }
  } as unknown as IDBDatabase);
}
