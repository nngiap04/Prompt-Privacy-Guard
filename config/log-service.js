// config/log-service.js
// Ghi log CHỈ siêu dữ liệu (loại dữ liệu, số lượng, domain, quyết định) —
// KHÔNG BAO GIỜ ghi giá trị gốc đã phát hiện, để log không trở thành rò rỉ mới.
self.PPG = self.PPG || {};

(function () {
  const DB_NAME = 'ppg_logs';
  const STORE_NAME = 'detection_log';
  const DB_VERSION = 1;

  class LogService {
    constructor() {
      this.dbPromise = this._openDb();
    }

    _openDb() {
      return new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            const store = db.createObjectStore(STORE_NAME, { keyPath: 'id', autoIncrement: true });
            store.createIndex('timestamp', 'timestamp');
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    }

    /**
     * entry: { domain, type, layer, decision: 'MASK'|'KEEP', durationMs }
     */
    async record(entry) {
      try {
        const db = await this.dbPromise;
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).add({ ...entry, timestamp: Date.now() });
        return new Promise((resolve) => {
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
        });
      } catch (e) {
        console.warn('[PPG] Khong the ghi log:', e);
        return false;
      }
    }

    async recordBatch(entries) {
      for (const e of entries) await this.record(e);
    }

    async getRecent(limit = 100) {
      const db = await this.dbPromise;
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const index = store.index('timestamp');
        const results = [];
        const req = index.openCursor(null, 'prev'); // mới nhất trước
        req.onsuccess = () => {
          const cursor = req.result;
          if (cursor && results.length < limit) {
            results.push(cursor.value);
            cursor.continue();
          } else {
            resolve(results);
          }
        };
        req.onerror = () => reject(req.error);
      });
    }

    async clearOlderThan(days) {
      const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
      const db = await this.dbPromise;
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const index = store.index('timestamp');
      const req = index.openCursor(IDBKeyRange.upperBound(cutoff));
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) {
          cursor.delete();
          cursor.continue();
        }
      };
      return new Promise((resolve) => {
        tx.oncomplete = () => resolve(true);
      });
    }

    async clearAll() {
      const db = await this.dbPromise;
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      return new Promise((resolve) => {
        tx.oncomplete = () => resolve(true);
      });
    }
  }

  PPG.LogService = LogService;
  PPG.logService = new LogService();
})();