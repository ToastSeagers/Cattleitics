/**
 * Cattleitics service worker (sw.js)
 *
 * Goal: the app opens and can be read with no signal. Kept deliberately simple and safe against stale deploys.
 *   - App pages, JS, CSS and everything else on this site: network first (3 second wait), cache as the fallback.
 *   - /vendor/, /assets/icons/, fonts and the favicon: cache first (change CACHE_VERSION when one of them changes).
 *   - Map tiles (OpenStreetMap, Esri): stale-while-revalidate in their own cache, capped at TILE_LIMIT pictures.
 *   - Animal photos (Supabase Storage, public bucket): cache first in their own cache.
 *   - Never touched: anything that is not GET, the rest of the Supabase host, /api/ (the local server) and range requests.
 * A new deploy takes over on the next page load (skipWaiting + clients.claim). Old caches are deleted on activate.
 */
const CACHE_VERSION = 'v1';
const SHELL_CACHE = 'cattleitics-shell-' + CACHE_VERSION;
const TILE_CACHE = 'cattleitics-tiles-' + CACHE_VERSION;
const TILE_LIMIT = 300;
const PHOTO_CACHE = 'cattleitics-photos-' + CACHE_VERSION;
const PHOTO_LIMIT = 1500;
const PHOTO_PATH = '/storage/v1/object/public/cattle-photos/';
const NETWORK_WAIT_MS = 3000;

// The app shell: enough to open the app and show a saved copy of the records.
const PRECACHE = [
    '/',
    '/index.html',
    '/css/styles.css',
    '/js/snapshot.js',
    '/js/db.js',
    '/js/mockData.js',
    '/js/form-helpers.js',
    '/js/breeds.js',
    '/js/xlsx.js',
    '/js/app.js',
    '/js/records.js',
    '/js/events.js',
    '/js/reports.js',
    '/js/updates.js',
    '/js/pwa.js',
    '/manifest.webmanifest',
    '/favicon.ico',
    '/assets/icons/icon.svg',
    '/assets/icons/icon-192.png',
    '/assets/icons/icon-512.png',
    '/assets/icons/icon-maskable-512.png',
    '/assets/icons/apple-touch-icon.png',
    '/vendor/supabase/supabase.js',
    '/vendor/leaflet/leaflet.js',
    '/vendor/leaflet/leaflet.css',
    '/vendor/leaflet/images/layers.png',
    '/vendor/leaflet/images/layers-2x.png',
    '/vendor/leaflet/images/marker-icon.png',
    '/vendor/leaflet/images/marker-icon-2x.png',
    '/vendor/leaflet/images/marker-shadow.png',
    '/vendor/fontawesome/css/all.min.css',
    '/vendor/fontawesome/webfonts/fa-solid-900.woff2',
    '/vendor/fontawesome/webfonts/fa-regular-400.woff2',
    '/vendor/fontawesome/webfonts/fa-brands-400.woff2',
    '/vendor/fontawesome/webfonts/fa-v4compatibility.woff2',
    '/vendor/fonts/fonts.css',
    '/vendor/fonts/inter-latin-1.woff2',
    '/vendor/fonts/inter-latin-ext-0.woff2',
    '/vendor/fonts/outfit-latin-1.woff2',
    '/vendor/fonts/outfit-latin-ext-0.woff2'
];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(SHELL_CACHE)
            // cache: 'reload' skips the browser's HTTP cache so a new deploy is never precached from old copies
            .then(cache => cache.addAll(PRECACHE.map(p => new Request(p, { cache: 'reload' }))))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys()
            .then(keys => Promise.all(keys
                .filter(k => k.startsWith('cattleitics-') && k !== SHELL_CACHE && k !== TILE_CACHE && k !== PHOTO_CACHE)
                .map(k => caches.delete(k))))
            .then(() => self.clients.claim())
    );
});

function isTileHost(url) {
    return url.hostname === 'server.arcgisonline.com' || /(^|\.)tile\.openstreetmap\.org$/.test(url.hostname);
}

function isCacheFirstPath(pathname) {
    return pathname.startsWith('/vendor/') || pathname.startsWith('/assets/icons/') ||
        pathname === '/favicon.ico' || pathname.endsWith('.woff2');
}

self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.method !== 'GET' || req.headers.has('range')) return;
    let url;
    try { url = new URL(req.url); } catch (e) { return; }

    // Animal photos: each file has a random name that is never reused, so a saved copy is always right.
    if (url.hostname.endsWith('.supabase.co') && url.pathname.startsWith(PHOTO_PATH)) {
        event.respondWith(photoResponse(req));
        return;
    }
    // Never cache or intercept the rest of the Supabase host.
    if (url.hostname === 'supabase.co' || url.hostname.endsWith('.supabase.co')) return;

    if (isTileHost(url)) {
        event.respondWith(tileResponse(event, req));
        return;
    }
    if (url.origin !== self.location.origin) return;
    if (url.pathname.startsWith('/api/')) return;
    if (url.pathname === '/sw.js') return;

    if (isCacheFirstPath(url.pathname)) {
        event.respondWith(cacheFirst(req));
        return;
    }
    event.respondWith(networkFirst(event, req));
});

async function cacheFirst(req) {
    const cache = await caches.open(SHELL_CACHE);
    const cached = await cache.match(req);
    if (cached) return cached;
    const res = await fetch(req);
    if (res && res.ok) cache.put(req, res.clone());
    return res;
}

/** Network first. If the network is slow (3 seconds) or down, the saved copy is used. */
async function networkFirst(event, req) {
    const cache = await caches.open(SHELL_CACHE);
    const cached = await cache.match(req, { ignoreSearch: req.mode === 'navigate' });
    const network = fetch(req).then(res => {
        if (res && res.ok && res.type === 'basic') cache.put(req, res.clone());
        return res;
    });
    if (!cached) return network;
    event.waitUntil(network.catch(() => {}));
    const timeout = new Promise(resolve => setTimeout(() => resolve(cached), NETWORK_WAIT_MS));
    return Promise.race([network.catch(() => cached), timeout]);
}

/** Animal photos: saved copy first (so they show with no signal), otherwise fetch and keep. */
async function photoResponse(req) {
    const cache = await caches.open(PHOTO_CACHE);
    const cached = await cache.match(req.url);
    if (cached) return cached;
    try {
        const res = await fetch(req.url, { mode: 'cors', credentials: 'omit' });
        if (res && res.ok) {
            await cache.put(req.url, res.clone());
            const keys = await cache.keys();
            for (let i = 0; i < keys.length - PHOTO_LIMIT; i++) await cache.delete(keys[i]);
        }
        return res;
    } catch (err) {
        return fetch(req);
    }
}

/** Map pictures: show the saved one at once and refresh it in the background. */
async function tileResponse(event, req) {
    const cache = await caches.open(TILE_CACHE);
    const cached = await cache.match(req.url);
    const refresh = fetch(req.url, { mode: 'cors', credentials: 'omit' })
        .then(res => {
            if (res && res.ok) {
                return cache.put(req.url, res.clone()).then(() => trimTiles(cache)).then(() => res);
            }
            return res;
        });
    if (cached) {
        event.waitUntil(refresh.catch(() => {}));
        return cached;
    }
    try {
        return await refresh;
    } catch (err) {
        // Cannot read it with CORS: let the page load it the normal way (shown, but not saved).
        return fetch(req);
    }
}

async function trimTiles(cache) {
    const keys = await cache.keys();
    const extra = keys.length - TILE_LIMIT;
    for (let i = 0; i < extra; i++) await cache.delete(keys[i]);
}
