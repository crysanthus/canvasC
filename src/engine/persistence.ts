import type { CanvasDocument, PersistenceAdapter } from './types';

export class IndexedDBPersistenceAdapter implements PersistenceAdapter {
  private dbName: string;
  private storeName: string;
  private key: string;

  constructor(dbName = 'canvasc-db', storeName = 'documents', key = 'active') {
    this.dbName = dbName;
    this.storeName = storeName;
    this.key = key;
  }

  private openDb(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(this.dbName, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(this.storeName)) {
          db.createObjectStore(this.storeName);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'));
    });
  }

  async load(): Promise<CanvasDocument | null> {
    const db = await this.openDb();
    try {
      return await new Promise<CanvasDocument | null>((resolve, reject) => {
        const tx = db.transaction(this.storeName, 'readonly');
        const store = tx.objectStore(this.storeName);
        const req = store.get(this.key);
        req.onsuccess = () => resolve((req.result as CanvasDocument | undefined) ?? null);
        req.onerror = () => reject(req.error ?? new Error('IndexedDB read failed'));
      });
    } finally {
      db.close();
    }
  }

  async save(doc: CanvasDocument): Promise<void> {
    const db = await this.openDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(this.storeName, 'readwrite');
        const store = tx.objectStore(this.storeName);
        const req = store.put(doc, this.key);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error ?? new Error('IndexedDB write failed'));
      });
    } finally {
      db.close();
    }
  }

  async clear(): Promise<void> {
    const db = await this.openDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(this.storeName, 'readwrite');
        const store = tx.objectStore(this.storeName);
        const req = store.delete(this.key);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error ?? new Error('IndexedDB delete failed'));
      });
    } finally {
      db.close();
    }
  }
}

export class LocalStoragePersistenceAdapter implements PersistenceAdapter {
  private storageKey: string;

  constructor(storageKey = 'canvasc-active-doc') {
    this.storageKey = storageKey;
  }

  async load(): Promise<CanvasDocument | null> {
    try {
      const raw = localStorage.getItem(this.storageKey);
      if (!raw) return null;
      return JSON.parse(raw) as CanvasDocument;
    } catch {
      return null;
    }
  }

  async save(doc: CanvasDocument): Promise<void> {
    localStorage.setItem(this.storageKey, JSON.stringify(doc));
  }

  async clear(): Promise<void> {
    localStorage.removeItem(this.storageKey);
  }
}

export class MemoryPersistenceAdapter implements PersistenceAdapter {
  private doc: CanvasDocument | null = null;

  async load(): Promise<CanvasDocument | null> {
    return this.doc ? (JSON.parse(JSON.stringify(this.doc)) as CanvasDocument) : null;
  }

  async save(doc: CanvasDocument): Promise<void> {
    this.doc = JSON.parse(JSON.stringify(doc)) as CanvasDocument;
  }

  async clear(): Promise<void> {
    this.doc = null;
  }
}

export function createDefaultPersistenceAdapter(): PersistenceAdapter {
  if (typeof indexedDB !== 'undefined') {
    return new IndexedDBPersistenceAdapter();
  }
  if (typeof localStorage !== 'undefined') {
    return new LocalStoragePersistenceAdapter();
  }
  return new MemoryPersistenceAdapter();
}
