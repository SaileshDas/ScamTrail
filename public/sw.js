const DB_NAME = 'scamtrail-db';
const DB_VERSION = 1;
const SHARE_STORE = 'shared_payload';
const TRAIL_STORE = 'trail_events';

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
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

async function saveSharedPayload(payload) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SHARE_STORE, 'readwrite');
    tx.objectStore(SHARE_STORE).put(payload, 'latest');
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method === 'POST' && url.pathname === '/share') {
    event.respondWith(
      (async () => {
        try {
          const formData = await event.request.formData();
          const title = String(formData.get('title') || '');
          const text = String(formData.get('text') || '');
          const sharedUrl = String(formData.get('url') || '');
          const imageFile = formData.get('image');

          let imageBuffer = null;
          let imageType = '';
          let imageName = '';
          if (imageFile && typeof imageFile === 'object' && 'arrayBuffer' in imageFile && imageFile.size > 0) {
            if (imageFile.size <= 5 * 1024 * 1024) {
              imageBuffer = await imageFile.arrayBuffer();
              imageType = imageFile.type || 'image/png';
              imageName = imageFile.name || 'shared.png';
            }
          }

          await saveSharedPayload({
            title,
            text,
            url: sharedUrl,
            imageBuffer,
            imageType,
            imageName,
            receivedAt: Date.now(),
          });

          return Response.redirect('/?shared=1', 303);
        } catch {
          return Response.redirect('/?share_fallback=1', 303);
        }
      })(),
    );
  }
});
