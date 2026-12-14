// Spike (c) app: proves that a real library (milsymbol), a bundled font and IndexedDB all work
// with the network off once the service worker has precached the build.
import '@fontsource/roboto/400.css';
import '@fontsource/roboto/700.css';
import ms from 'milsymbol';
import { registerSW } from 'virtual:pwa-register';

const $ = (id) => document.getElementById(id);
document.body.style.fontFamily = 'Roboto, sans-serif';
$('version').textContent = __APP_VERSION__;
const showOnline = () => { $('online').textContent = String(navigator.onLine); };
showOnline();
addEventListener('online', showOnline);
addEventListener('offline', showOnline);

// APP-6(E) Ver 1 friendly infantry battalion.
$('symbol').innerHTML = new ms.Symbol('140310001612110000000000000000', { size: 40 }).asSVG();

// IndexedDB round trip: count visits.
const req = indexedDB.open('spike-c', 1);
req.onupgradeneeded = () => req.result.createObjectStore('kv');
req.onsuccess = () => {
  const tx = req.result.transaction('kv', 'readwrite');
  const store = tx.objectStore('kv');
  const get = store.get('visits');
  get.onsuccess = () => {
    const visits = (get.result ?? 0) + 1;
    store.put(visits, 'visits');
    tx.oncomplete = () => { $('saved').textContent = `IndexedDB visits: ${visits}`; };
  };
};

// Ask the browser to keep our storage (reduces eviction risk); report the answer for the test.
window.__persist = navigator.storage?.persist ? navigator.storage.persist() : Promise.resolve(null);

const updateSW = registerSW({
  onNeedRefresh() {
    $('update').hidden = false;
    window.__needRefresh = true;
  },
  onRegisteredSW(_url, reg) {
    window.__swRegistered = !!reg;
  },
});
$('reload').onclick = () => updateSW(true);
navigator.serviceWorker?.ready.then(() => { $('sw').textContent = 'ready'; });
