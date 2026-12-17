/**
 * Cattleitics - Offline snapshot store (snapshot.js)
 *
 * Cloud mode only. After each successful load of a farm's records, a copy (cattle with
 * history, tasks, paddocks, settings) is kept in this browser so the app can still show
 * the records, read-only, when there is no signal. It lives in its own IndexedDB database,
 * separate from the offline-demo store in db.js. No sign-in tokens are ever kept here.
 * Every method resolves quietly (null / false) if the browser refuses storage.
 */
const SnapshotStore = (function () {
    const DB_NAME = 'CattleiticsSnapshots';
    const STORE = 'snapshots';
    let opening = null;

    function open() {
        if (opening) return opening;
        opening = new Promise((resolve, reject) => {
            if (typeof indexedDB === 'undefined') { reject(new Error('No IndexedDB')); return; }
            const req = indexedDB.open(DB_NAME, 1);
            req.onupgradeneeded = () => { req.result.createObjectStore(STORE, { keyPath: 'key' }); };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
        opening.catch(() => { opening = null; });
        return opening;
    }

    function run(mode, work) {
        return open().then(db => new Promise((resolve, reject) => {
            const tx = db.transaction(STORE, mode);
            const result = work(tx.objectStore(STORE));
            tx.oncomplete = () => resolve(result && 'result' in result ? result.result : undefined);
            tx.onerror = () => reject(tx.error);
            tx.onabort = () => reject(tx.error);
        }));
    }

    /** Photos and map pictures kept by the service worker (sw.js) go with the records. */
    function clearPictures() {
        if (typeof caches === 'undefined') return Promise.resolve();
        return caches.keys()
            .then(keys => Promise.all(keys.filter(k => /^cattleitics-(photos|tiles)-/.test(k)).map(k => caches.delete(k))))
            .catch(() => {});
    }

    return {
        /** data: { cattle, tasks, paddocks, settings, farmRole, globalRole, userName } */
        save(farmId, userId, data) {
            const record = Object.assign({}, data, { key: 'farm:' + farmId, farmId, userId, savedAt: new Date().toISOString() });
            return run('readwrite', store => {
                store.put(record);
                store.put({ key: 'last:' + userId, userId, farmId });
            }).then(() => true).catch(() => false);
        },
        /** The saved snapshot of a farm, or null. */
        get(farmId) {
            return run('readonly', store => store.get('farm:' + farmId)).then(r => r || null).catch(() => null);
        },
        /** The farm this user last loaded, or null. */
        lastFarmId(userId) {
            return run('readonly', store => store.get('last:' + userId)).then(r => (r && r.farmId) || null).catch(() => null);
        },
        /** Removes everything saved on this device, for when nobody is signed in any more. */
        clearAll() {
            return clearPictures().then(() => run('readwrite', store => { store.clear(); })).then(() => true).catch(() => false);
        },
        /** Removes everything saved for this user (called on sign-out). */
        clearForUser(userId) {
            return clearPictures().then(() => run('readwrite', store => {
                const cursorReq = store.openCursor();
                cursorReq.onsuccess = () => {
                    const cursor = cursorReq.result;
                    if (!cursor) return;
                    if (cursor.value && cursor.value.userId === userId) cursor.delete();
                    cursor.continue();
                };
            })).then(() => true).catch(() => false);
        }
    };
})();
