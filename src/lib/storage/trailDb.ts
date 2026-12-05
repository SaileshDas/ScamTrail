import type { TrailEvent } from '../types';

const DB_NAME = 'scamtrail-db';
const DB_VERSION = 1;
const SHARE_STORE = 'shared_payload';
const TRAIL_STORE = 'trail_events';

export interface SharedPayload {
  title: string;
  text: string;
  url: string;
  imageBuffer: ArrayBuffer | null;
  imageType: string;
  imageName: string;
  receivedAt: number;
}

function isIndexedDbAvailable(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(SHARE_STORE)) {
        db.createObjectStore(SHARE_STORE);
      }
      if (!db.objectStoreNames.contains(TRAIL_STORE)) {
        db.createObjectStore(TRAIL_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function consumeSharedPayload(): Promise<SharedPayload | null> {
  if (!isIndexedDbAvailable()) return null;
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(SHARE_STORE, 'readwrite');
      const store = tx.objectStore(SHARE_STORE);
      const getReq = store.get('latest');
      let payload: SharedPayload | null = null;
      getReq.onsuccess = () => {
        payload = (getReq.result as SharedPayload | undefined) ?? null;
        if (payload) {
          store.delete('latest');
        }
      };
      tx.oncomplete = () => resolve(payload);
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    return null;
  }
}

export async function loadTrailEvents(): Promise<TrailEvent[]> {
  if (!isIndexedDbAvailable()) return [];
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(TRAIL_STORE, 'readonly');
      const req = tx.objectStore(TRAIL_STORE).getAll();
      req.onsuccess = () => {
        const items = (req.result as TrailEvent[] | undefined) ?? [];
        resolve(items.sort((a, b) => a.createdAt - b.createdAt));
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function saveTrailEvent(event: TrailEvent): Promise<void> {
  if (!isIndexedDbAvailable()) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(TRAIL_STORE, 'readwrite');
      tx.objectStore(TRAIL_STORE).put(event);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore storage errors in private browsing
  }
}

export async function clearTrailEvents(): Promise<void> {
  if (!isIndexedDbAvailable()) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(TRAIL_STORE, 'readwrite');
      tx.objectStore(TRAIL_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore
  }
}

export async function deleteSampleTrailEvents(): Promise<void> {
  if (!isIndexedDbAvailable()) return;
  try {
    const all = await loadTrailEvents();
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(TRAIL_STORE, 'readwrite');
      const store = tx.objectStore(TRAIL_STORE);
      for (const item of all) {
        if (item.channel === 'sample') {
          store.delete(item.id);
        }
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore
  }
}
