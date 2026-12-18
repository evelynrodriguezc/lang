// Persistence. Two interchangeable adapters with the same async interface:
//   get(store, key) · put(store, value) · getAll(store) · del(store, key)
//   clear(store) · replaceAll({ kv, cards, log })
// Stores: "kv" (key/value pairs: settings, session, meta), "cards" (SRS state
// keyed by card id) and "log" (one row per answer, auto-increment).

export const DB_NAME = 'lang';
export const DB_VERSION = 1;
export const STORES = ['kv', 'cards', 'log'];

const KEY_PATH = { kv: 'key', cards: 'id', log: 'n' };

/** In-memory adapter (tests, and fallback if IndexedDB is unavailable). */
export function createMemoryStore() {
  const data = { kv: new Map(), cards: new Map(), log: new Map() };
  let nextLog = 1;
  const keyOf = (store, value) => {
    if (store === 'log' && value.n == null) value = { ...value, n: nextLog++ };
    else if (store === 'log') nextLog = Math.max(nextLog, value.n + 1);
    return [value[KEY_PATH[store]], value];
  };
  const clone = (v) => (v === undefined ? v : structuredClone(v));
  return {
    kind: 'memory',
    async get(store, key) { return clone(data[store].get(key)); },
    async put(store, value) { const [k, v] = keyOf(store, clone(value)); data[store].set(k, v); return k; },
    async getAll(store) { return [...data[store].values()].map(clone); },
    async del(store, key) { data[store].delete(key); },
    async clear(store) { data[store].clear(); if (store === 'log') nextLog = 1; },
    async replaceAll(all) {
      for (const s of STORES) {
        data[s].clear();
        if (s === 'log') nextLog = 1;
        for (const v of all[s] || []) { const [k, val] = keyOf(s, clone(v)); data[s].set(k, val); }
      }
    },
  };
}

/** IndexedDB adapter (browser). */
export async function openIndexedDB(idb = globalThis.indexedDB) {
  if (!idb) throw new Error('IndexedDB is not available');
  const db = await new Promise((resolve, reject) => {
    const req = idb.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const d = req.result;
      if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv', { keyPath: 'key' });
      if (!d.objectStoreNames.contains('cards')) d.createObjectStore('cards', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('log')) d.createObjectStore('log', { keyPath: 'n', autoIncrement: true });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('The database is open in another tab.'));
  });

  const run = (stores, mode, fn) => new Promise((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    let result;
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
    const out = fn(tx);
    if (out && 'onsuccess' in out) out.onsuccess = () => { result = out.result; };
  });

  return {
    kind: 'indexeddb',
    get: (s, k) => run([s], 'readonly', (tx) => tx.objectStore(s).get(k)),
    put: (s, v) => run([s], 'readwrite', (tx) => tx.objectStore(s).put(v)),
    getAll: (s) => run([s], 'readonly', (tx) => tx.objectStore(s).getAll()),
    del: (s, k) => run([s], 'readwrite', (tx) => tx.objectStore(s).delete(k)),
    clear: (s) => run([s], 'readwrite', (tx) => tx.objectStore(s).clear()),
    replaceAll: (all) => run(STORES, 'readwrite', (tx) => {
      for (const s of STORES) {
        const os = tx.objectStore(s);
        os.clear();
        for (const v of all[s] || []) os.put(v);
      }
    }),
  };
}

export async function openStore() {
  try {
    return await openIndexedDB();
  } catch (e) {
    console.warn('Falling back to in-memory storage:', e);
    return createMemoryStore();
  }
}
