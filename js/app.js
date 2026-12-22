/**
 * Cattleitics - Core Application Controller (app.js)
 * Manages Single Page App routing, views rendering, dynamic calculations, form validation, 
 * pedigree trees, pasture relocation logs, and CSV/JSON backups.
 */

// Initialize Database Instance globally
const db = new CattleiticsDB();
let currentCattleList = [];
let currentTaskList = [];
let currentPaddockList = [];
let activeTargetCowTag = null; // For modal context

// GIS Satellite Map & Interactive Boundary Drawing State
let farmMap = null;
let paddockPolygons = {}; // Map of paddock.id -> Leaflet polygon layer
let selectedPaddockId = null; // Currently selected paddock ID in Pastures view
let drawingMode = false;
let currentDrawingCoords = [];
let drawingPolyline = null;
let drawingMarkers = [];
let activeDrawingPaddockId = null;
let farmMapTiles = null;
let farmMapControlsBound = false;
let farmMapUnlocked = false;      // phones: the user tapped "Tap to use the map"
let farmMapFullscreen = false;
let farmMapAutoFullscreen = false; // full screen was started by drawing, so drawing ends it
let farmMapTileErrors = 0;
let farmLocationLayers = [];


// One-time setup guards (a second run must never bind a handler twice)
let authHandlersBound = false;
let authListenerRegistered = false;
let appBound = false;

let passwordRecoveryPending = false; // a reset-password email link was followed

// Page load initialization
document.addEventListener('DOMContentLoaded', async () => {
    document.querySelectorAll('[data-join-farm]').forEach(el => { el.innerHTML = JOIN_FARM_FORM; });
    bindConfirmDialog();
    bindModalKeys();
    bindActivationKeys();
    window.addEventListener('online', () => {
        updateOfflineBanner();
        if (db.readOnly) tryLeaveReadOnly(false);
        else if (db.outbox().length) loadAppState().then(renderAfterPending).catch(err => console.warn('Waiting events not sent yet:', err && err.message));
    });
    window.addEventListener('offline', updateOfflineBanner);
    const retryBtn = document.getElementById('offline-retry');
    if (retryBtn) retryBtn.addEventListener('click', () => tryLeaveReadOnly(true));
    try {
        await db.init();

        // Hosted site and the cloud service could not be reached (blocked script, outage):
        // stop here instead of falling back to demo data kept in this browser.
        if (db.mode === 'unavailable') {
            showBlockingScreen('fa-cloud-bolt', 'Cannot reach the cloud service',
                'Cattleitics could not connect to its online service. Check your internet connection, turn off any ad blocker for this site, and try again. Nothing has been changed.');
            return;
        }

        // If we're in a cloud-capable environment (not local server), handle auth
        if (db.mode !== 'server' && window.supabase) {
            // Initialize Supabase client for auth checks even if not yet signed in
            if (!db.supabase) {
                db.supabase = window.supabase.createClient(
                    'https://pgerylvrwlyhviptwtym.supabase.co',
                    'sb_publishable_s-Ckau-hOE1wxEbQaiTziw_URHdCODa',
                    { auth: { detectSessionInUrl: acceptSignInLink } }
                );
            }

            // The login buttons and the auth listener are set up once, whether or
            // not someone is signed in, so they keep working after a sign-out
            // in another tab or an expired session.
            bindAuthHandlers();
            registerAuthListener();

            // Check for existing session. With no signal the saved copy of the farm is shown
            // read-only (db.init found the stored sign-in), so the sign-in screen is not shown.
            const { data: { session } } = db.readOnly && db.user ? { data: { session: null } } : await db.supabase.auth.getSession();
            if (db.readOnly && db.user) {
                db.mode = 'supabase';
                db.storageMode = 'Cloud Sync (Supabase)';
            } else if (session) {
                db.user = session.user;
                db.mode = 'supabase';
                db.storageMode = 'Cloud Sync (Supabase)';
            } else {
                // Signed out elsewhere, or the sign-in ended: the saved copy goes too. When the sign-in is
                // still stored, only the connection failed, and the copy is needed.
                if (!db._storedUser()) await SnapshotStore.clearAll();
                // Show auth screen and wait for login
                showAuthScreen();
                return; // Don't load app until authenticated
            }
        }

        // Continue with normal app initialization
        await initializeApp();

        if ((passwordRecoveryPending || db.passwordRecovery) && db.mode === 'supabase' && db.user) {
            showPasswordRecoveryForm();
        }

    } catch (err) {
        console.error("Critical error starting Cattleitics:", err);
        showBlockingScreen('fa-triangle-exclamation', 'Cattleitics could not start', 'Something went wrong while starting the app. Please reload the page. If it keeps happening, check your internet connection.');
    } finally {
        hideAppLoading();
        updateOfflineBanner();
    }
});

/**
 * Listens for sign-out (another tab, expired session) and password recovery.
 * Registered once.
 */
function registerAuthListener() {
    if (authListenerRegistered) return;
    authListenerRegistered = true;
    db.onAuthStateChange((event) => {
        if (event === 'SIGNED_OUT') {
            handleSignedOut();
        } else if (event === 'PASSWORD_RECOVERY') {
            passwordRecoveryPending = true;
            if (db.user && appBound) showPasswordRecoveryForm();
        }
    });
}

/** Clears everything from the previous session and shows the login screen. */
function handleSignedOut() {
    currentCattleList = [];
    currentTaskList = [];
    currentPaddockList = [];
    resetViewState();
    removeSupportBar();
    const grid = document.getElementById('cattle-cards-grid');
    if (grid) grid.innerHTML = '';
    const recovery = document.getElementById('password-recovery-overlay');
    if (recovery) recovery.remove();
    ['login-password', 'signup-password', 'signup-password-confirm'].forEach(id => {
        const field = document.getElementById(id);
        if (field) field.value = '';
    });
    showAuthScreen();
}

/**
 * Clears per-farm screen state: selected paddock, open modals, drawing mode.
 * Call after signing out or changing farm.
 */
function resetViewState() {
    cancelPendingOps();
    selectedPaddockId = null;
    activeTargetCowTag = null;
    if (drawingMode) stopPaddockDrawingMode();
    closeAllModals();
    const panel = document.getElementById('pasture-details-panel');
    if (panel) panel.hidden = true;
    const drawer = document.getElementById('mini-paddock-drawer');
    if (drawer) drawer.hidden = true;
}

/**
 * Where the paddock map should look when nothing is selected: the middle of this
 * farm's own paddock boundaries, else the farm's saved location, else all of
 * South Africa.
 */
async function getDefaultMapView() {
    const points = [];
    currentPaddockList.forEach(p => (p.coordinates || []).forEach(pt => {
        if (Array.isArray(pt) && Number.isFinite(Number(pt[0])) && Number.isFinite(Number(pt[1]))) {
            points.push([Number(pt[0]), Number(pt[1])]);
        }
    }));
    if (points.length > 0) {
        const lat = points.reduce((t, pt) => t + pt[0], 0) / points.length;
        const lng = points.reduce((t, pt) => t + pt[1], 0) / points.length;
        return { center: [lat, lng], zoom: 15 };
    }
    const saved = await db.getSetting('farm_location').catch(() => null);
    if (saved && typeof saved.lat === 'number' && typeof saved.lng === 'number') {
        return { center: [saved.lat, saved.lng], zoom: 15 };
    }
    return { center: [-29.0, 25.0], zoom: 5 };
}

/** ==================== SETTINGS: FARM LOCATION ==================== */
let farmLocationMap = null;
let farmLocationMarker = null;
let farmLocationCoords = null;

async function refreshFarmLocationText() {
    const el = document.getElementById('settings-farm-location-text');
    if (!el) return;
    const saved = await db.getSetting('farm_location').catch(() => null);
    el.textContent = (saved && Number.isFinite(saved.lat) && Number.isFinite(saved.lng))
        ? `Pin at ${saved.lat.toFixed(4)}, ${saved.lng.toFixed(4)}` : 'Not set yet';
}

function placeFarmLocationMarker(latlng) {
    farmLocationCoords = { lat: latlng.lat, lng: latlng.lng };
    if (farmLocationMarker) {
        farmLocationMarker.setLatLng(latlng);
    } else {
        farmLocationMarker = L.marker(latlng, { draggable: true }).addTo(farmLocationMap);
        farmLocationMarker.on('dragend', (ev) => placeFarmLocationMarker(ev.target.getLatLng()));
    }
    document.getElementById('farm-location-coords').textContent = `Pin at ${latlng.lat.toFixed(4)}, ${latlng.lng.toFixed(4)}`;
}

async function openFarmLocationModal() {
    farmLocationCoords = null;
    const saved = await db.getSetting('farm_location').catch(() => null);
    openModal('farm-location-modal');
    if (!farmLocationMap) {
        farmLocationMap = L.map('farm-location-map').setView([ONBOARDING_DEFAULT_VIEW.lat, ONBOARDING_DEFAULT_VIEW.lng], 6);
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap', maxZoom: 18 }).addTo(farmLocationMap);
        farmLocationMap.on('click', (e) => placeFarmLocationMarker(e.latlng));
    }
    document.getElementById('farm-location-coords').textContent = '';
    if (farmLocationMarker) { farmLocationMarker.remove(); farmLocationMarker = null; }
    setTimeout(() => {
        farmLocationMap.invalidateSize();
        if (saved && Number.isFinite(saved.lat) && Number.isFinite(saved.lng)) {
            placeFarmLocationMarker(L.latLng(saved.lat, saved.lng));
            farmLocationMap.setView([saved.lat, saved.lng], 15);
        }
    }, 150);
}

function bindFarmLocation() {
    document.getElementById('btn-change-farm-location').addEventListener('click', () => openFarmLocationModal());
    const close = () => closeModal('farm-location-modal');
    document.getElementById('btn-close-farm-location').addEventListener('click', close);
    document.getElementById('btn-cancel-farm-location').addEventListener('click', close);
    document.getElementById('btn-farm-location-locate').addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        if (btn.disabled) return;
        btn.disabled = true;
        showToast('Your browser will ask to share your location. It is only used to place your farm pin on this map.', 'info');
        try {
            const here = await getCurrentLocation();
            placeFarmLocationMarker(L.latLng(here.lat, here.lng));
            farmLocationMap.setView([here.lat, here.lng], 15);
        } catch (err) {
            showToast(err.message, 'error');
        } finally {
            btn.disabled = false;
        }
    });
    const form = document.getElementById('farm-location-form');
    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!farmLocationCoords) {
            showToast('Tap the map to place the pin first.', 'error');
            return;
        }
        const coords = { ...farmLocationCoords };
        const ok = await runSave(form, async () => {
            // The farm itself (so everyone on the farm sees it), then the setting the map reads
            if (db.mode === 'supabase' && db.farmId) await db.updateFarm({ location: coords });
            await db.saveSetting('farm_location', coords);
        }, 'Could not save the farm location');
        if (!ok) return;
        closeModal('farm-location-modal');
        await refreshFarmLocationText();
        recentreFarmMap();
        showToast('Farm location saved.', 'success');
    });
}

/**
 * Paddock name labels must not pile up. Bigger paddocks get their label first; a label
 * that would cover one already shown is hidden until the map is zoomed in.
 */
function updatePaddockLabels() {
    if (!farmMap) return;
    const items = Object.values(paddockPolygons).map(polygon => {
        const tip = polygon.getTooltip && polygon.getTooltip();
        const el = tip && tip.getElement && tip.getElement();
        if (!el) return null;
        el.style.visibility = '';
        const b = polygon.getBounds();
        const a = farmMap.latLngToContainerPoint(b.getNorthWest()), c = farmMap.latLngToContainerPoint(b.getSouthEast());
        return { el, area: Math.abs((c.x - a.x) * (c.y - a.y)), rect: el.getBoundingClientRect() };
    }).filter(Boolean).sort((x, y) => y.area - x.area);
    const shown = [];
    items.forEach(item => {
        const r = item.rect;
        const clash = shown.some(s => r.left < s.right && r.right > s.left && r.top < s.bottom && r.bottom > s.top);
        if (clash) item.el.style.visibility = 'hidden'; else shown.push(r);
    });
}

/** Moves the paddock map to the active farm's default view. */
async function recentreFarmMap() {
    if (!farmMap) return;
    const view = await getDefaultMapView();
    farmMap.setView(view.center, view.zoom);
}

/** Full-page message with a Retry button (used when the farm or service cannot be reached). */
function showBlockingScreen(icon, title, message) {
    document.querySelector('.app-container').classList.add('is-hidden');
    const onboarding = document.getElementById('onboarding-screen');
    if (onboarding) onboarding.classList.add('is-hidden');
    const authScreen = document.getElementById('auth-screen');
    if (!authScreen) { showToast(title + '. ' + message, 'error'); return; }
    authScreen.classList.remove('is-hidden');
    authScreen.querySelector('.auth-container').innerHTML = `
        <div class="auth-logo">
            <div class="logo-icon" style="width: 60px; height: 60px; font-size: 1.5rem;">CT</div>
            <h1 style="color: var(--gold); font-size: 1.8rem; margin-top: 0.75rem;">Cattleitics</h1>
        </div>
        <div class="auth-form-box">
            <h3><i class="fa-solid ${esc(icon)}"></i> ${esc(title)}</h3>
            <p style="color: var(--text-muted); line-height: 1.6; margin-bottom: 1rem;">${esc(message)}</p>
            <button class="btn btn-primary" style="width: 100%; justify-content: center;" data-action="reload-page">
                <i class="fa-solid fa-rotate-right"></i> Retry
            </button>
        </div>
    `;
}

/** Shows (or hides) the bar that tells a superadmin they are looking at someone else's farm. */
function updateSupportBar() {
    removeSupportBar();
    if (!db.supportMode) return;
    const name = (document.querySelector('.logo-text span') || {}).textContent || 'this farm';
    const bar = document.createElement('div');
    bar.id = 'support-mode-bar';
    bar.style.cssText = 'position: fixed; top: 0; left: 0; right: 0; z-index: 3000; display: flex; gap: 1rem; align-items: center; justify-content: center; padding: 0.4rem 1rem; background: var(--danger); color: #fff; font-size: 0.85rem;';
    bar.innerHTML = `<span><i class="fa-solid fa-user-shield"></i> Support mode: viewing ${esc(name)}</span><button type="button" class="btn btn-sm" id="btn-exit-support" style="background: #fff; color: #000; padding: 0.15rem 0.6rem;">Exit</button>`;
    document.body.appendChild(bar);
    document.getElementById('btn-exit-support').addEventListener('click', exitSupportMode);
}

function removeSupportBar() {
    const bar = document.getElementById('support-mode-bar');
    if (bar) bar.remove();
}

async function exitSupportMode() {
    try {
        await db.exitSupportMode();
        await afterFarmChange();
    } catch (err) {
        showToast('Could not leave support mode: ' + err.message, 'error');
    }
}

/** Reloads and redraws everything after the active farm changed. */
async function afterFarmChange() {
    resetViewState();
    showAppLoading('Loading your herd...');
    try {
        await loadAppState();
        await recentreFarmMap();
        updateSupportBar();
        syncFarmSwitcher();
        renderDashboard();
        renderCattleHerd();
        renderPasturesView();
        renderTasks();
    } finally {
        hideAppLoading();
    }
}

/** Full-screen "Loading..." while the first data (or another farm's data) loads. */
function showAppLoading(text) {
    const box = document.getElementById('app-loading');
    if (!box) return;
    document.getElementById('app-loading-text').textContent = text || 'Loading your herd...';
    box.hidden = false;
}

function hideAppLoading() {
    const box = document.getElementById('app-loading');
    if (box) box.hidden = true;
}

let wasOffline = false;
const OFFLINE_BANNER_DEFAULT = 'You are offline.';
const OFFLINE_CAN_DO = ' You can still record weights, treatments and notes. Other changes must wait for the connection.';

/** "12 Dec 2026, 14:35" in the phone's own time zone. */
function formatSnapshotTime(iso) {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return 'an earlier visit';
    return d.toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' }) + ', ' +
        d.toLocaleTimeString('en-ZA', { hour: '2-digit', minute: '2-digit', hour12: false });
}

/**
 * Cloud mode only: a banner while the browser has no connection, and a persistent one
 * while the saved (read-only) copy of the records is on screen.
 */
function updateOfflineBanner() {
    const banner = document.getElementById('offline-banner');
    if (!banner) return;
    const readOnly = db.mode === 'supabase' && db.readOnly === true;
    const offline = db.mode === 'supabase' && navigator.onLine === false;
    const text = document.getElementById('offline-banner-text');
    if (text) {
        text.textContent = readOnly
            ? 'You are offline. Showing your records as of ' + formatSnapshotTime(db.snapshot && db.snapshot.savedAt) + '.'
            : OFFLINE_BANNER_DEFAULT;
        const waiting = db.outbox().length;
        text.textContent += OFFLINE_CAN_DO + (waiting ? ' ' + waiting + (waiting === 1 ? ' event is' : ' events are') + ' waiting on this device to be sent.' : '');
    }
    const retry = document.getElementById('offline-retry');
    if (retry) retry.hidden = !readOnly;
    banner.hidden = !(offline || readOnly);
    document.body.classList.toggle('is-offline', offline || readOnly);
    // Leave room for the banner so it does not cover the top of the page. Its height changes
    // with the wording and the screen width, so it is measured whenever it changes size.
    if (!banner.dataset.observed && typeof ResizeObserver === 'function') {
        banner.dataset.observed = '1';
        new ResizeObserver(() => {
            document.documentElement.style.setProperty('--offline-banner-height', banner.hidden ? '0px' : banner.offsetHeight + 'px');
        }).observe(banner);
    }
    document.documentElement.style.setProperty('--offline-banner-height', banner.hidden ? '0px' : banner.offsetHeight + 'px');
    if (offline || readOnly) {
        wasOffline = true;
    } else if (wasOffline && db.mode === 'supabase') {
        wasOffline = false;
        showToast('You are back online.', 'info');
    }
}

let reconnecting = false;
let reconnectTimer = null;

/**
 * Called when the connection returns (or the "Try again" button is pressed) while the saved copy is
 * on screen: checks the server can be reached, then loads fresh records and removes the banner.
 * If the server still cannot be reached it stays read-only and tries again shortly.
 */
async function tryLeaveReadOnly(manual, attempt) {
    if (!db.readOnly || reconnecting) return;
    attempt = attempt || 0;
    reconnecting = true;
    clearTimeout(reconnectTimer);
    let stayReadOnly = false;
    try {
        const sessionResult = await db.supabase.auth.getSession();
        const session = sessionResult && sessionResult.data ? sessionResult.data.session : null;
        if (!session) {
            // The stored sign-in is not valid any more, or the server is still out of reach.
            let reachable = false;
            try {
                const probe = await fetch(SUPABASE_URL + '/auth/v1/settings', { headers: { apikey: SUPABASE_KEY } });
                reachable = probe.status > 0;
            } catch (e) { reachable = false; }
            if (!reachable) { stayReadOnly = true; return; }
            if (db.user && typeof SnapshotStore !== 'undefined') await SnapshotStore.clearForUser(db.user.id);
            db.leaveSnapshotMode();
            db.user = null;
            db.farmId = null;
            handleSignedOut();
            updateOfflineBanner();
            showToast('Please sign in again to see and change your records.', 'info');
            return;
        }
        db.user = session.user;
        try {
            await db._loadFarmContext();
        } catch (err) {
            stayReadOnly = true;
            return;
        }
        db.leaveSnapshotMode();
        reconnecting = false;
        await initializeApp();
    } catch (err) {
        console.warn('Could not leave offline mode:', err && err.message);
        stayReadOnly = true;
    } finally {
        reconnecting = false;
        if (stayReadOnly && db.readOnly) {
            if (manual) showToast('Still cannot reach the server. Your saved records are shown read-only.', 'error');
            else if (navigator.onLine && attempt < 6) reconnectTimer = setTimeout(() => tryLeaveReadOnly(false, attempt + 1), 5000);
        }
        updateOfflineBanner();
    }
}

/** Keeps the farm drop-down in step with the active farm. */
function syncFarmSwitcher() {
    const select = document.getElementById('farm-switcher-select');
    const switcher = document.getElementById('farm-switcher');
    if (!select || !switcher) return;
    if (db.supportMode) {
        let option = [...select.options].find(o => o.value === db.farmId);
        if (!option) {
            option = document.createElement('option');
            option.value = db.farmId;
            option.textContent = ((document.querySelector('.logo-text span') || {}).textContent || 'Support farm') + ' (support)';
            select.appendChild(option);
        }
        switcher.classList.remove('is-hidden');
    }
    if ([...select.options].some(o => o.value === db.farmId)) select.value = db.farmId;
}

/**
 * Lets the person choose a new password after following a reset-email link.
 */
function showPasswordRecoveryForm() {
    if (document.getElementById('password-recovery-overlay')) return;
    passwordRecoveryPending = false;
    db.passwordRecovery = false;
    const overlay = document.createElement('div');
    overlay.id = 'password-recovery-overlay';
    overlay.style.cssText = 'position: fixed; inset: 0; z-index: 4000; display: flex; align-items: center; justify-content: center; background: rgba(0,0,0,0.7); padding: 1rem;';
    overlay.innerHTML = `
        <form id="password-recovery-form" class="auth-form-box" style="max-width: 380px; width: 100%; background: var(--bg-card, #1e1e1e); padding: 1.5rem; border-radius: 8px;">
            <h3><i class="fa-solid fa-key"></i> Choose a new password</h3>
            <p style="color: var(--text-muted); margin: 0.5rem 0 1rem;">Use at least 8 characters.</p>
            <label for="recovery-password">New password</label>
            <input type="password" id="recovery-password" class="form-control" minlength="8" autocomplete="new-password" required style="width: 100%; margin-bottom: 0.75rem;">
            <label for="recovery-password-confirm">Type it again</label>
            <input type="password" id="recovery-password-confirm" class="form-control" minlength="8" autocomplete="new-password" required style="width: 100%; margin-bottom: 0.75rem;">
            <div id="recovery-message" class="is-hidden" style="color: var(--danger-text); margin-bottom: 0.75rem;"></div>
            <button type="submit" class="btn btn-primary" style="width: 100%; justify-content: center;">Save new password</button>
        </form>
    `;
    document.body.appendChild(overlay);
    document.getElementById('password-recovery-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const unlock = lockForm(e.currentTarget);
        if (!unlock) return;
        const message = document.getElementById('recovery-message');
        const pw = document.getElementById('recovery-password').value;
        const again = document.getElementById('recovery-password-confirm').value;
        message.classList.add('is-hidden');
        try {
            if (pw.length < 8) throw new Error('The password must be at least 8 characters.');
            if (pw !== again) throw new Error('The two passwords do not match.');
            await db.updatePassword(pw);
            overlay.remove();
            showToast('Your password has been changed.', 'success');
        } catch (err) {
            message.textContent = err.message || 'Could not change the password.';
            message.classList.remove('is-hidden');
        } finally {
            unlock();
        }
    });
}

/**
 * Locks a form while its request runs. Returns a function that unlocks it,
 * or null if it is already busy (a double click).
 */
function lockForm(form) {
    if (!form || form.dataset.busy === '1') return null;
    form.dataset.busy = '1';
    const buttons = [...form.querySelectorAll('button[type="submit"], button:not([type]), input[type="submit"]')];
    const restore = setBusy(buttons);
    return () => {
        delete form.dataset.busy;
        restore();
    };
}

/**
 * Disables buttons and shows a spinner and "Saving..." (or the button's own
 * data-busy-label) on them. Returns a function that puts them back.
 */
function setBusy(buttons, label) {
    const saved = buttons.map(b => ({ b, html: b.innerHTML, disabled: b.disabled }));
    buttons.forEach(b => {
        b.disabled = true;
        b.setAttribute('aria-busy', 'true');
        if (b.tagName === 'BUTTON' && b.type === 'submit') {
            b.innerHTML = '<span class="spinner spinner-sm" aria-hidden="true"></span>' + esc(b.dataset.busyLabel || label || 'Saving...');
        }
    });
    return () => {
        saved.forEach(({ b, html, disabled }) => {
            if (b.tagName === 'BUTTON' && b.type === 'submit') b.innerHTML = html;
            b.disabled = disabled;
            b.removeAttribute('aria-busy');
        });
    };
}

/**
 * Shows the authentication screen overlay.
 */
function showAuthScreen() {
    const authScreen = document.getElementById('auth-screen');
    if (authScreen) authScreen.classList.remove('is-hidden');
    document.querySelector('.app-container').classList.add('is-hidden');
}

/**
 * Hides auth screen and shows the main app.
 */
function hideAuthScreen() {
    const authScreen = document.getElementById('auth-screen');
    if (authScreen) authScreen.classList.add('is-hidden');
    document.querySelector('.app-container').classList.remove('is-hidden');
}

/**
 * Binds login/signup form handlers.
 */
function bindAuthHandlers() {
    if (authHandlersBound) return;
    authHandlersBound = true;

    // Toggle between login and signup
    document.getElementById('show-signup').addEventListener('click', (e) => {
        e.preventDefault();
        document.getElementById('auth-login-box').classList.add('is-hidden');
        document.getElementById('auth-signup-box').classList.remove('is-hidden');
    });

    document.getElementById('show-login').addEventListener('click', (e) => {
        e.preventDefault();
        document.getElementById('auth-signup-box').classList.add('is-hidden');
        document.getElementById('auth-forgot-box').classList.add('is-hidden');
        document.getElementById('auth-login-box').classList.remove('is-hidden');
    });

    // Show forgot password
    document.getElementById('show-forgot-password').addEventListener('click', (e) => {
        e.preventDefault();
        document.getElementById('auth-login-box').classList.add('is-hidden');
        document.getElementById('auth-forgot-box').classList.remove('is-hidden');
    });

    document.getElementById('show-login-from-forgot').addEventListener('click', (e) => {
        e.preventDefault();
        document.getElementById('auth-forgot-box').classList.add('is-hidden');
        document.getElementById('auth-login-box').classList.remove('is-hidden');
    });

    // Forgot password form
    document.getElementById('forgot-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const email = document.getElementById('forgot-email').value.trim();
        const errorEl = document.getElementById('forgot-error');
        errorEl.hidden = true;
        const unlock = lockForm(e.currentTarget);
        if (!unlock) return;

        try {
            const { error } = await db.supabase.auth.resetPasswordForEmail(email, {
                redirectTo: window.location.origin
            });
            if (error) throw error;
            errorEl.textContent = 'Password reset link sent! Check your email inbox.';
            errorEl.hidden = false;
            errorEl.style.borderColor = 'var(--success)';
            errorEl.style.color = 'var(--success)';
            errorEl.style.background = 'rgba(40, 167, 69, 0.1)';
        } catch (err) {
            errorEl.textContent = err.message || 'Failed to send reset link.';
            errorEl.hidden = false;
            errorEl.style.borderColor = 'var(--danger)';
            errorEl.style.color = 'var(--danger-text)';
            errorEl.style.background = 'rgba(220, 53, 69, 0.1)';
        } finally {
            unlock();
        }
    });

    // Login form
    document.getElementById('login-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const email = document.getElementById('login-email').value.trim();
        const password = document.getElementById('login-password').value;
        const errorEl = document.getElementById('login-error');
        errorEl.hidden = true;
        const unlock = lockForm(e.currentTarget);
        if (!unlock) return;

        try {
            await db.signIn(email, password);
            hideAuthScreen();
            await initializeApp();
        } catch (err) {
            errorEl.textContent = err.message || 'Sign in failed. Check your credentials.';
            errorEl.hidden = false;
        } finally {
            unlock();
        }
    });

    // Signup form
    document.getElementById('signup-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fullName = document.getElementById('signup-name').value.trim();
        const farm = document.getElementById('signup-farm').value.trim();
        const email = document.getElementById('signup-email').value.trim();
        const password = document.getElementById('signup-password').value;
        const confirm = document.getElementById('signup-password-confirm').value;
        const errorEl = document.getElementById('signup-error');
        errorEl.hidden = true;

        if (password.length < 8) {
            errorEl.textContent = 'The password must be at least 8 characters.';
            errorEl.hidden = false;
            return;
        }
        if (password !== confirm) {
            errorEl.textContent = 'Passwords do not match.';
            errorEl.hidden = false;
            return;
        }

        const unlock = lockForm(e.currentTarget);
        if (!unlock) return;
        try {
            const result = await db.signUp(email, password, farm, fullName);
            
            // If email confirmation is required, show a message
            if (!result.session) {
                errorEl.textContent = 'Check your email to confirm your account, then sign in.';
                errorEl.hidden = false;
                errorEl.style.borderColor = 'var(--success)';
                errorEl.style.color = 'var(--success)';
                errorEl.style.background = 'rgba(40, 167, 69, 0.1)';
                return;
            }

            // Session is active - save farm name if they created one
            if (farm) {
                try {
                    await db.saveSetting('farm_name', farm);
                } catch (settingsErr) {
                    console.warn("Could not save farm name setting:", settingsErr.message);
                }
            }
            hideAuthScreen();
            await initializeApp();
        } catch (err) {
            errorEl.textContent = err.message || 'Sign up failed. Please try again.';
            errorEl.hidden = false;
        } finally {
            unlock();
        }
    });
}

/**
 * Core app initialization (called after auth is confirmed or in local/offline mode).
 */
async function initializeApp() {
    showAppLoading('Loading your herd...');
    try {
        await runInitializeApp();
    } finally {
        hideAppLoading();
        updateOfflineBanner();
    }
}

async function runInitializeApp() {
        document.body.dataset.mode = db.mode;
        // Show storage mode status badge in the sidebar
        const shutdownRow = document.getElementById('btn-shutdown-server');
        if (shutdownRow) shutdownRow.hidden = db.mode !== 'server';
        const statusBadge = document.getElementById('storage-status-badge');
        if (statusBadge) {
            const isCloud = db.mode === 'supabase';
            const isServer = db.mode === 'server';
            const color = (isCloud || isServer) ? 'var(--success)' : 'var(--warning)';
            statusBadge.innerHTML = `<i class="fa-solid fa-circle" style="color: ${color}; font-size: 0.55rem; margin-right: 0.25rem;"></i> ${esc(storageLabel(db))}`;
        }

        if (db.mode === 'supabase') {

            // Add sign out option
            addSignOutButton();

            let cattle, hasCompletedOnboarding, farms = null;
            try {
                // A failed lookup at start-up must not look like "you have no farm".
                if (db.farmContextError) throw db.farmContextError;

                // Initialize farm switcher, admin panel, team members
                await initFarmSwitcher();
                initAdminPanel();

                // Check if this is a new user (no cattle yet) - show onboarding
                cattle = await db.getAllCattle();
                hasCompletedOnboarding = await db.getSetting('onboarding_complete').catch(() => null);

                // Check if they're a member of any farm
                if (!db.farmId) farms = await db.getUserFarms();
            } catch (err) {
                console.error("Could not load the farm:", err);
                // No signal and a saved copy of this farm exists: show it read-only instead.
                if (!db.readOnly && isNetworkError(err) && await db.enterSnapshotMode(db.farmId || undefined)) {
                    updateOfflineBanner();
                    return runInitializeApp();
                }
                showBlockingScreen('fa-triangle-exclamation', 'Could not load your farm',
                    'Your farm could not be loaded just now (' + (err && err.message ? err.message : 'connection problem') + '). Your records are safe. Check your connection and try again.');
                return;
            }
            updateSupportBar();

            // If user has no farm at all, they're a member-only user waiting to be added
            if (!db.farmId) {
                if (farms && farms.length === 0) {
                    // No farm access at all — show waiting message
                    document.querySelector('.app-container').classList.add('is-hidden');
                    const authScreen = document.getElementById('auth-screen');
                    if (authScreen) {
                        authScreen.classList.remove('is-hidden');
                        authScreen.querySelector('.auth-container').innerHTML = `
                            <div class="auth-logo">
                                <div class="logo-icon" style="width: 60px; height: 60px; font-size: 1.5rem;">CT</div>
                                <h1 style="color: var(--gold); font-size: 1.8rem; margin-top: 0.75rem;">Cattleitics</h1>
                            </div>
                            <div class="auth-form-box">
                                <h3><i class="fa-solid fa-clock"></i> Awaiting Farm Access</h3>
                                <p style="color: var(--text-muted); line-height: 1.6; margin-bottom: 1rem;">Your account is ready, but you haven't been added to a farm yet.</p>
                                ${db.farmCreateError ? `<p style="color: var(--danger-text); line-height: 1.6; margin-bottom: 1rem;">We tried to set up a farm for you but could not: ${esc(db.farmCreateError.message || 'unknown problem')}. Reload the page to try again.</p>` : ''}
                                <p style="color: var(--text-muted); line-height: 1.6; margin-bottom: 1rem;">Ask your farm manager or owner to invite your email address and give you the invitation code. They can do this from their <strong>Data Settings → Farm Team Members</strong> section.</p>
                                ${JOIN_FARM_FORM}
                                <p style="color: var(--text-muted); font-size: 0.85rem; border-top: 1px dashed var(--border-color); padding-top: 0.75rem;">Want to manage your own farm instead? Sign out and create a new account with a farm name.</p>
                                <button class="btn btn-secondary" style="width: 100%; justify-content: center; margin-top: 1rem;" data-action="sign-out-reload">
                                    <i class="fa-solid fa-arrow-right-from-bracket"></i> Sign Out
                                </button>
                            </div>
                        `;
                    }
                    return;
                }
            }
            
            // Only an owner or admin sets the farm up; other members of an empty farm go straight in.
            if (db.farmId && !db.readOnly && cattle.length === 0 && !hasCompletedOnboarding && (db.mode !== 'supabase' || db.isFarmAdmin())) {
                showOnboardingScreen();
                // Pre-fill farm name from signup if available
                const savedFarm = await db.getSetting('farm_name').catch(() => null);
                if (savedFarm) {
                    const nameInput = document.getElementById('onboarding-farm-name');
                    if (nameInput) nameInput.value = savedFarm;
                }
                bindOnboardingHandlers();
                return;
            }
        }

        await seedDemoData();
        
        // Load initial state from Database
        await loadAppState();

        // Bind core application event listeners (once only)
        bindAppOnce();

        // Initial render
        renderDashboard();
        renderCattleHerd();
        renderPasturesView();
        renderTasks();

        console.log("Cattleitics Application fully loaded in storage mode: " + db.storageMode);
}

/**
 * Binds the screens' event listeners the first time only. Running this twice
 * (double click on Sign in, a retry after an error) would otherwise make every
 * later click run twice.
 */
function bindAppOnce() {
    if (appBound) return;
    appBound = true;
    bindViewRouting();
    bindFiltering();
    bindFormHandlers();
    bindModals();
    bindDataOperations();
    bindFarmLocation();
}

/**
 * Shows the onboarding screen for new users.
 */
function showOnboardingScreen() {
    document.getElementById('onboarding-screen').classList.remove('is-hidden');
    document.querySelector('.app-container').classList.add('is-hidden');

    // Initialize the onboarding map after a brief delay (DOM needs to be visible)
    setTimeout(() => {
        initOnboardingMap();
    }, 200);
}

/** Onboarding map instance and marker */
let onboardingMap = null;
let onboardingMarker = null;
const ONBOARDING_DEFAULT_VIEW = { lat: -31.5, lng: 26.5 }; // where the map first opens (central Eastern Cape)
let onboardingCoords = null; // set only when the owner clicks the map

/**
 * Initializes the Leaflet map on the onboarding screen.
 */
function initOnboardingMap() {
    if (onboardingMap) return; // Already initialized

    onboardingMap = L.map('onboarding-map').setView([ONBOARDING_DEFAULT_VIEW.lat, ONBOARDING_DEFAULT_VIEW.lng], 6);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap',
        maxZoom: 18
    }).addTo(onboardingMap);

    // Tap to place marker
    onboardingMap.on('click', (e) => placeOnboardingMarker(e.latlng));
}

/** Puts (or moves) the farm pin and remembers where it is. */
function placeOnboardingMarker(latlng) {
    onboardingCoords = { lat: latlng.lat, lng: latlng.lng };
    if (onboardingMarker) {
        onboardingMarker.setLatLng(latlng);
    } else {
        onboardingMarker = L.marker(latlng, { draggable: true }).addTo(onboardingMap);
        onboardingMarker.on('dragend', (ev) => {
            const pos = ev.target.getLatLng();
            onboardingCoords = { lat: pos.lat, lng: pos.lng };
            document.getElementById('onboarding-coords').textContent = `Pin at ${pos.lat.toFixed(4)}, ${pos.lng.toFixed(4)}`;
        });
    }
    document.getElementById('onboarding-coords').textContent = `Pin at ${latlng.lat.toFixed(4)}, ${latlng.lng.toFixed(4)}`;
}

/**
 * Hides onboarding and launches the main app.
 */
async function finishOnboarding(options) {
    const skip = !!(options && options.skip);
    // Save farm name
    const farmNameInput = document.getElementById('onboarding-farm-name');
    const farmName = (!skip && farmNameInput) ? farmNameInput.value.trim() : '';
    if (farmName) {
        try { await db.saveSetting('farm_name', farmName); } catch (e) { console.warn(e); }
    }

    // Save farm location coordinates
    if (onboardingCoords && !skip) {
        try { await db.saveSetting('farm_location', onboardingCoords); } catch (e) { console.warn(e); }
    }

    // Mark onboarding complete
    try { await db.saveSetting('onboarding_complete', true); } catch (e) { console.warn(e); }

    // Clean up onboarding map
    if (onboardingMap) {
        onboardingMap.remove();
        onboardingMap = null;
        onboardingMarker = null;
    }
    onboardingCoords = null;

    document.getElementById('onboarding-screen').classList.add('is-hidden');
    document.querySelector('.app-container').classList.remove('is-hidden');

    await seedDemoData();
    await loadAppState();
    bindAppOnce();
    renderDashboard();
    renderCattleHerd();
    renderPasturesView();
    renderTasks();
}

/** Saves a file the app has made to the device. */
function saveBlob(blob, filename) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
}

/** The columns of the herd spreadsheet, in the template and in the export. */
const HERD_SHEET_HEADERS = [
    'Tag ID', 'Other ID', 'Name', 'Breed', 'Gender', 'Date of Birth', 'Status',
    'Current Paddock', 'Is Pregnant (TRUE/FALSE)', 'Expected Calving Date',
    'Insemination Method', 'Dam Tag', 'Sire Tag', 'Estimated Weight (kg)', 'Purchase Date',
    'Purchase Price (ZAR)', 'Supplier', 'Sale Date', 'Sale Price (ZAR)', 'Buyer'
];
const HERD_SHEET_WIDTHS = [14, 14, 16, 12, 10, 14, 10, 18, 12, 14, 18, 12, 12, 12, 14, 12, 18, 14, 12, 18];

/** Downloads the example Excel sheet (same file from first-run and Data Settings). */
function downloadHerdTemplate() {
    saveBlob(writeXlsx([
        HERD_SHEET_HEADERS,
        ['NGU-001', 'B19-07', 'Bessie', 'Nguni', 'Cow', '2019-05-15', 'Active', '', 'TRUE', '2027-11-01', 'Bull (Themba)', '', '', '380', '2020-03-10', '12000', 'Local Auction', '', '', ''],
        ['NGU-014', '', '', 'Nguni', 'Heifer', '15/09/2025', 'Active', '', '', '', '', 'NGU-001', '', '', '', '', '', '', '', '']
    ], { sheetName: 'Herd', widths: HERD_SHEET_WIDTHS }), 'cattleitics_herd_template.xlsx');
}

/**
 * Binds onboarding screen event handlers.
 */
let onboardingHandlersBound = false;
function bindOnboardingHandlers() {
    if (onboardingHandlersBound) return;
    onboardingHandlersBound = true;

    // Download the Excel template
    document.getElementById('btn-download-template').addEventListener('click', downloadHerdTemplate);

    // Use the phone's location for the farm pin
    document.getElementById('btn-onboarding-locate').addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        if (btn.disabled) return;
        if (!onboardingMap) initOnboardingMap();
        btn.disabled = true;
        showToast('Your browser will ask to share your location. It is only used to place your farm pin on this map.', 'info');
        try {
            const here = await getCurrentLocation();
            placeOnboardingMarker(L.latLng(here.lat, here.lng));
            onboardingMap.setView([here.lat, here.lng], 15);
        } catch (err) {
            showToast(err.message, 'error');
        } finally {
            btn.disabled = false;
        }
    });

    // Upload CSV file
    const uploadBox = document.getElementById('onboarding-upload-box');
    const fileInput = document.getElementById('onboarding-import-file');
    const statusEl = document.getElementById('onboarding-upload-status');

    uploadBox.addEventListener('click', () => fileInput.click());

    fileInput.addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (!file) return;

        statusEl.classList.remove('is-hidden');
        statusEl.style.color = 'var(--text-muted)';
        statusEl.style.whiteSpace = 'pre-line';
        statusEl.innerHTML = '<i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i> Processing file...';

        try {
            const lowerName = file.name.toLowerCase();

            if (lowerName.endsWith('.json')) {
                let cattleList = JSON.parse(await file.text());
                if (!Array.isArray(cattleList)) cattleList = (cattleList && cattleList.cattle) || [];
                if (cattleList.length === 0) {
                    statusEl.style.color = 'var(--danger-text)';
                    statusEl.textContent = 'No valid cattle records found in file.';
                    return;
                }
                await importCattle(cattleList);
                statusEl.style.color = 'var(--success)';
                statusEl.textContent = `Successfully imported ${cattleList.length} cattle records!`;
            } else if (isSpreadsheetName(lowerName)) {
                const outcome = await importSpreadsheet(await readSpreadsheetFile(file));
                if (!outcome) {
                    statusEl.textContent = 'Nothing was imported.';
                    return;
                }
                const { parsed, result } = outcome;
                const problems = describeCsvProblems(parsed);
                if (!result) {
                    statusEl.style.color = 'var(--danger-text)';
                    statusEl.textContent = 'No animals were imported.\n' + problems;
                    return;
                }
                statusEl.style.color = problems ? 'var(--text-muted)' : 'var(--success)';
                statusEl.textContent = `Imported ${result.added + result.updated} animals.` + (problems ? '\n' + problems : '');
            } else {
                statusEl.style.color = 'var(--danger-text)';
                statusEl.textContent = SPREADSHEET_FILE_HINT;
            }
        } catch (err) {
            console.error('Import error:', err);
            statusEl.style.color = 'var(--danger-text)';
            statusEl.textContent = 'Could not import this file: ' + (err.message || 'unknown problem.');
        } finally {
            e.target.value = ''; // so choosing the same file again works
        }
    });

    // Skip everything and go to the app
    document.getElementById('btn-onboarding-skip').addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        if (btn.disabled) return;
        const restore = setBusy([btn]);
        try {
            await finishOnboarding({ skip: true });
        } catch (err) {
            console.error('Could not skip setup:', err);
            showToast('Could not skip setup: ' + (err.message || err), 'error');
        } finally {
            restore();
        }
    });

    // Finish onboarding
    document.getElementById('btn-onboarding-finish').addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        if (btn.disabled) return;
        const restore = setBusy([btn]);
        try {
            await finishOnboarding();
        } catch (err) {
            console.error('Could not finish setup:', err);
            showToast('Could not finish setup: ' + (err.message || err), 'error');
        } finally {
            restore();
        }
    });
}

/**
 * ==================== SPREADSHEET IMPORT (one reader for onboarding and Settings) ====================
 */

const SPREADSHEET_FILE_HINT = 'Please choose an Excel (.xlsx), .csv or .json file.';
const isSpreadsheetName = name => /\.(xlsx|xls|csv|txt)$/i.test(name);

/** The rows of an Excel or CSV file, each an array of strings with its `line`. */
async function readSpreadsheetFile(file) {
    const name = file.name.toLowerCase();
    if (name.endsWith('.xlsx')) return readXlsx(await file.arrayBuffer());
    if (name.endsWith('.xls')) throw new Error('This is an old .xls file. In Excel choose File, Save As, Excel Workbook (.xlsx) and try again.');
    return parseCSV(await file.text());
}

/**
 * Reads CSV text (RFC 4180): quoted cells, "" for a quote inside a cell, line
 * breaks inside quotes, \r\n, a leading BOM, and "," ";" or tab as the
 * separator (South African Excel often uses ";"). Returns an array of rows;
 * each row is an array of strings with a `line` property (1-based). Rows with
 * no content are dropped.
 */
function parseCSV(text) {
    text = String(text || '').replace(/^\uFEFF/, '');
    const counts = { ',': 0, ';': 0, '\t': 0 };
    let inQuotes = false;
    for (const ch of text) {
        if (ch === '"') inQuotes = !inQuotes;
        else if (!inQuotes) {
            if (ch === '\n') break;
            if (ch in counts) counts[ch]++;
        }
    }
    const delim = [',', ';', '\t'].reduce((best, d) => (counts[d] > counts[best] ? d : best), ',');

    const rows = [];
    let row = [], cell = '', q = false, line = 1, rowLine = 1;
    const endRow = () => {
        row.push(cell);
        cell = '';
        if (row.some(c => c.trim() !== '')) { row.line = rowLine; rows.push(row); }
        row = [];
    };
    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (q) {
            if (ch === '"') {
                if (text[i + 1] === '"') { cell += '"'; i++; } else q = false;
            } else {
                if (ch === '\n') line++;
                cell += ch;
            }
        } else if (ch === '"' && cell === '') {
            q = true;
        } else if (ch === delim) {
            row.push(cell); cell = '';
        } else if (ch === '\r' || ch === '\n') {
            if (ch === '\r' && text[i + 1] === '\n') i++;
            line++;
            endRow();
            rowLine = line;
        } else {
            cell += ch;
        }
    }
    if (cell !== '' || row.length > 0) endRow();
    return rows;
}

/** Column headers (letters and digits only, lower case) mapped to animal fields. */
const CSV_HEADER_ALIASES = {
    tagid: 'tagId', tag: 'tagId', eartag: 'tagId', tagnumber: 'tagId',
    otherid: 'otherId', birthid: 'otherId', birthnumber: 'otherId', oldtag: 'otherId', secondid: 'otherId',
    name: 'name', breed: 'breed', gender: 'gender', sex: 'gender',
    dateofbirth: 'dob', dob: 'dob', birthdate: 'dob',
    status: 'status', currentpasture: 'pasture', currentpaddock: 'pasture', pasture: 'pasture', paddock: 'pasture',
    ispregnant: 'pregnant', ispregnanttruefalse: 'pregnant', pregnant: 'pregnant',
    expectedcalvingdate: 'expectedCalvingDate', inseminationmethod: 'inseminationMethod',
    damtag: 'dam', dam: 'dam', siretag: 'sire', sire: 'sire',
    purchasedate: 'purchaseDate', purchasepricezar: 'purchasePrice', purchaseprice: 'purchasePrice',
    weight: 'weightKg', weightkg: 'weightKg', estimatedweight: 'weightKg', estimatedweightkg: 'weightKg', lastweight: 'weightKg', lastweightkg: 'weightKg',
    supplier: 'supplier', saledate: 'saleDate', salepricezar: 'salePrice', saleprice: 'salePrice', buyer: 'buyer'
};

/** A date as YYYY-MM-DD from YYYY-MM-DD, YYYY/MM/DD or DD/MM/YYYY (also - or .). null if it is not a real date. */
function normaliseCsvDate(value) {
    const v = String(value).trim();
    let y, m, d, match;
    // A bare day count is how Excel holds a date that lost its formatting (20000 is 1954, 80000 is 2119)
    if (/^\d{5}$/.test(v) && +v >= 20000 && +v <= 80000) return new Date(Date.UTC(1899, 11, 30) + v * 86400000).toISOString().slice(0, 10);
    if ((match = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T].*)?$/.exec(v))) { y = +match[1]; m = +match[2]; d = +match[3]; }
    else if ((match = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(v))) { d = +match[1]; m = +match[2]; y = +match[3]; }
    else return null;
    const dt = new Date(y, m - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
    return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** A money amount from "12000", "R12 000", "12,000" or "12000,50". NaN if it is not a number. */
function normaliseCsvNumber(value) {
    let v = String(value).replace(/[Rr\s\u00A0]/g, '');
    if (v.includes(',') && v.includes('.')) v = v.replace(/,/g, '');
    else if (/^\d{1,3}(,\d{3})+$/.test(v)) v = v.replace(/,/g, '');
    else v = v.replace(',', '.');
    return /^\d+(\.\d+)?$/.test(v) ? Number(v) : NaN;
}

/**
 * Turns the rows of a spreadsheet into animals. Columns are found by their header
 * names, so an extra or reordered column is harmless. Only cells that are filled in
 * are returned. A bad row is left out and listed in `errors` ({ line, message });
 * `notes` lists things that were left blank but did not stop the row.
 */
function parseCattleCsv(text, paddocks = []) {
    return parseCattleTable(parseCSV(text), paddocks);
}

function parseCattleTable(table, paddocks = []) {
    const errors = [], notes = [], rows = [];
    if (table.length === 0) return { rows, errors: [{ line: 1, message: 'The file is empty.' }], notes };

    const fields = table[0].map(h => CSV_HEADER_ALIASES[String(h).toLowerCase().replace(/[^a-z0-9]/g, '')] || null);
    if (!fields.includes('tagId')) {
        return { rows, errors: [{ line: 1, message: 'The first row must name the columns, and one must be "Tag ID".' }], notes };
    }
    const genders = { cow: 'Cow', bull: 'Bull', heifer: 'Heifer', steer: 'Steer', calf: 'Calf', female: 'Cow', male: 'Bull' };
    const statuses = { active: 'Active', sold: 'Sold', deceased: 'Deceased', dead: 'Deceased', died: 'Deceased', missing: 'Missing', lost: 'Missing', stolen: 'Missing' };
    const plain = v => String(v).trim().replace(/^'(?=[=+\-@])/, ''); // undo the export's formula guard
    const findPaddock = v => {
        const k = v.toLowerCase();
        const hit = paddocks.find(p => String(p.id).toLowerCase() === k) || paddocks.find(p => String(p.name || '').trim().toLowerCase() === k);
        return hit ? hit.id : null;
    };

    const firstLineOfTag = new Map();
    for (let r = 1; r < table.length; r++) {
        const cols = table[r];
        const cow = {};
        const problems = [];
        fields.forEach((field, c) => {
            if (!field) return;
            const cell = cols[c] === undefined ? '' : plain(cols[c]);
            if (cell === '') return;
            if (field === 'tagId' || field === 'otherId' || field === 'dam' || field === 'sire') cow[field] = normaliseTag(cell);
            else if (field === 'gender') {
                if (genders[cell.toLowerCase()]) cow.gender = genders[cell.toLowerCase()];
                else problems.push(`Gender "${cell}" is not one of Cow, Bull, Heifer, Steer, Calf`);
            } else if (field === 'status') {
                if (statuses[cell.toLowerCase()]) cow.status = statuses[cell.toLowerCase()];
                else problems.push(`Status "${cell}" is not one of Active, Sold, Deceased, Missing`);
            } else if (field === 'pregnant') {
                const u = cell.toUpperCase();
                if (['TRUE', 'YES', 'Y', '1'].includes(u)) cow.pregnant = true;
                else if (['FALSE', 'NO', 'N', '0'].includes(u)) cow.pregnant = false;
                else problems.push(`"${cell}" is not TRUE or FALSE`);
            } else if (['dob', 'expectedCalvingDate', 'purchaseDate', 'saleDate'].includes(field)) {
                const d = normaliseCsvDate(cell);
                if (d) cow[field] = d;
                else problems.push(`Date "${cell}" is not a real date (use YYYY-MM-DD or DD/MM/YYYY)`);
            } else if (field === 'purchasePrice' || field === 'salePrice') {
                const n = normaliseCsvNumber(cell);
                if (Number.isNaN(n)) problems.push(`"${cell}" is not an amount`);
                else cow[field] = n;
            } else if (field === 'weightKg') {
                const n = normaliseCsvNumber(cell);
                if (!(n > 0) || n > 2500) problems.push(`Weight "${cell}" is not a weight in kilograms`);
                else cow.weightKg = n;
            } else if (field === 'pasture') {
                const id = findPaddock(cell);
                if (id) cow.pasture = id;
                else notes.push({ line: cols.line, message: `Paddock "${cell}" is not on this farm, so the paddock was not set (use a paddock name from Paddocks, or leave it empty)` });
            } else cow[field] = cell;
        });
        if (!cow.tagId) {
            if (problems.length === 0) problems.push('No ear tag');
        }
        if (problems.length > 0) {
            problems.forEach(message => errors.push({ line: cols.line, message: `${cow.tagId ? cow.tagId + ': ' : ''}${message}` }));
            continue;
        }
        const tagKey = normaliseTag(cow.tagId);
        if (firstLineOfTag.has(tagKey)) {
            notes.push({ line: cols.line, message: `${cow.tagId}: the tag is already on line ${firstLineOfTag.get(tagKey)}, so this duplicate row was skipped and the first one kept` });
            continue;
        }
        firstLineOfTag.set(tagKey, cols.line);
        cow.history = [newHistoryEntry(todayLocal(), (cow.purchasePrice > 0 || cow.purchaseDate) ? 'Financial' : 'General', CSV_IMPORT_NOTE, currentPerformer())];
        if (cow.weightKg) cow.history.push(newHistoryEntry(todayLocal(), 'Weight', 'Estimated ' + formatKg(cow.weightKg) + ' (from a spreadsheet).', currentPerformer(), { weightKg: cow.weightKg, estimated: true }));
        delete cow.weightKg;
        rows.push(cow);
    }
    return { rows, errors, notes };
}

/** Plain-words summary of what went wrong in a CSV file (first few only). */
function describeCsvProblems(parsed, limit = 8) {
    const lines = [];
    const add = (list, label) => list.slice(0, limit - lines.length).forEach(e => lines.push(`Line ${e.line}: ${e.message}${label}`));
    if (parsed.errors.length) {
        lines.push(`${parsed.errors.length} problem(s), those rows were not imported:`);
        add(parsed.errors, '');
    }
    if (parsed.notes.length && lines.length < limit) add(parsed.notes, '');
    const shown = lines.length;
    const total = parsed.errors.length + parsed.notes.length;
    if (total > shown && shown > 0) lines.push('...and more.');
    return lines.join('\n');
}

/**
 * What a file would do to the herd: rows whose tag is already here update that animal, and
 * `lookalikes` are new tags that are probably an animal already here ({ row, match }).
 * An animal is only offered once, so two rows can never be folded into one.
 */
function planImport(allRows, herd) {
    // A row that looks like an earlier row of the same file ({ row, first }) is set aside first
    const twins = [], rows = [];
    const byTag = new Map(herd.map(c => [normaliseTag(c.tagId), c]));
    allRows.forEach(row => {
        const first = byTag.has(row.tagId) ? null : findLookalike(row, rows);   // a tag already in the herd is a known animal
        if (first) twins.push({ row, first }); else rows.push(row);
    });
    const taken = new Set(rows.map(r => r.tagId).filter(t => byTag.has(t)));
    const plan = { updates: taken.size, fresh: 0, lookalikes: [], twins };
    rows.forEach(row => {
        if (byTag.has(row.tagId)) return;
        const match = findLookalike(row, herd.filter(c => !taken.has(normaliseTag(c.tagId))));
        if (!match) { plan.fresh++; return; }
        taken.add(normaliseTag(match.tagId));
        plan.lookalikes.push({ row, match });
    });
    return plan;
}

let importReviewResolver = null;

/**
 * Shows what the file would do and waits for the farmer. Resolves with the rows to save
 * (look-alikes that were left ticked carry the tag of the animal they update), or null on Cancel.
 */
function reviewImport(parsed, herd) {
    const plan = planImport(parsed.rows, herd);
    const count = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
    document.getElementById('import-summary').textContent =
        `This file has ${count(parsed.rows.length, 'animal')}: ${plan.fresh} new, ${plan.updates} already in your herd (they will be updated)` +
        (plan.lookalikes.length ? `, and ${plan.lookalikes.length} that may already be in your herd under another tag.` : '.') +
        (plan.twins.length ? ` ${count(plan.twins.length, 'row')} in the file ${plan.twins.length === 1 ? 'looks' : 'look'} like another row.` : '') +
        ' Nothing is deleted.';
    const list = document.getElementById('import-same-rows');
    list.innerHTML = '';
    plan.lookalikes.forEach((pair, i) => {
        const label = document.createElement('label');
        label.className = 'weigh-row import-same-row';
        label.innerHTML = '<input type="checkbox" checked data-index="' + i + '">' +
            '<span class="weigh-who"><strong>' + esc(pair.row.tagId) + '</strong>' + esc(pair.row.name && pair.row.name.toUpperCase() !== pair.row.tagId ? ' ' + pair.row.name : '') +
            '<small>Same animal as ' + esc(cowLabel(pair.match)) + (pair.match.dob ? ', born ' + esc(niceDate(pair.match.dob)) : '') + '. It keeps the tag ' + esc(pair.match.tagId) + (pair.match.otherId ? '' : ', and ' + esc(pair.row.tagId) + ' becomes its Other ID') + '.</small></span>';
        list.appendChild(label);
    });
    document.getElementById('import-same-group').hidden = plan.lookalikes.length === 0;
    const twinList = document.getElementById('import-twin-rows');
    twinList.innerHTML = '';
    plan.twins.forEach((pair, i) => {
        const label = document.createElement('label');
        label.className = 'weigh-row import-same-row';
        label.innerHTML = '<input type="checkbox" checked data-index="' + i + '">' +
            '<span class="weigh-who"><strong>' + esc(pair.row.tagId) + '</strong>' + esc(pair.row.name && pair.row.name.toUpperCase() !== pair.row.tagId ? ' ' + pair.row.name : '') +
            '<small>Same animal as the row ' + esc(cowLabel(pair.first)) + '. It keeps the tag ' + esc(pair.first.tagId) + ', and ' + esc(pair.row.tagId) + ' becomes its Other ID.</small></span>';
        twinList.appendChild(label);
    });
    document.getElementById('import-twin-group').hidden = plan.twins.length === 0;
    document.getElementById('import-problems').textContent = describeCsvProblems(parsed);

    if (importReviewResolver) importReviewResolver(null);
    return new Promise(resolve => {
        importReviewResolver = (go) => {
            importReviewResolver = null;
            if (!go) { resolve(null); return; }
            const same = new Map();
            list.querySelectorAll('input:checked').forEach(box => { const pair = plan.lookalikes[Number(box.dataset.index)]; same.set(pair.row, pair.match); });
            // Ticked twins are folded into their first row: it keeps its tag and takes what it lacks
            const folded = new Map(), gone = new Set();
            twinList.querySelectorAll('input:checked').forEach(box => {
                const pair = plan.twins[Number(box.dataset.index)];
                gone.add(pair.row);
                folded.set(pair.first, [...(folded.get(pair.first) || []), pair.row]);
            });
            resolve(parsed.rows.filter(row => !gone.has(row)).map(row => {
                const out = { ...row };
                (folded.get(row) || []).forEach(twin => {
                    Object.keys(twin).forEach(k => { if (k !== 'tagId' && k !== 'history' && (out[k] === undefined || out[k] === '')) out[k] = twin[k]; });
                    if (!out.otherId) out.otherId = twin.tagId;
                });
                if (same.has(row)) {
                    const match = same.get(row);
                    if (!match.otherId && !out.otherId) out.otherId = row.tagId;   // the number the file used is not lost
                    out.tagId = normaliseTag(match.tagId);
                }
                return out;
            }));
        };
        openModal('import-modal', { focusEl: document.getElementById('btn-confirm-import') });
    });
}

/**
 * Saves the animals in a spreadsheet's rows, after the farmer has seen what it will do.
 * The one import used by both the setup screen and Settings. Returns { parsed, result }
 * (result is null when no row was usable), or null when the farmer cancelled.
 */
async function importSpreadsheet(table) {
    const parsed = parseCattleTable(table, currentPaddockList || []);
    if (parsed.rows.length === 0) return { parsed, result: null };
    await flushPendingOps();
    const herd = await db.getAllCattle();
    if (herd.length > 0 || planImport(parsed.rows, []).twins.length > 0) {   // nothing to check when the herd is empty and no row is in twice
        const rows = await reviewImport(parsed, herd);
        if (!rows) return null;
        parsed.rows = rows;
    }
    return { parsed, result: await importCattle(parsed.rows) };
}

/**
 * Adds a sign-out button to the sidebar for cloud users.
 */
function addSignOutButton() {
    const nav = document.querySelector('.nav-links');
    if (!nav || document.getElementById('btn-signout')) return;

    const li = document.createElement('li');
    li.className = 'nav-item signout-item';
    li.id = 'btn-signout';
    li.style.marginTop = '1rem';
    li.style.borderTop = '1px dashed rgba(255,255,255,0.1)';
    li.innerHTML = `<a href="#"><i class="fa-solid fa-arrow-right-from-bracket"></i> <span>Sign Out</span></a>`;
    li.addEventListener('click', async (e) => {
        e.preventDefault();
        await signOutNow();
    });
    nav.appendChild(li);
}

/** Signs out (doing any held-back deletes first) and reloads. */
async function signOutNow() {
    await flushPendingOps();
    // Events recorded without signal: send them, or ask before they are lost.
    try { await db.flushOutbox(); } catch (err) { console.warn('Waiting events not sent:', err && err.message); }
    const waiting = db.waitingCount();
    if (waiting) {
        const ok = await confirmDialog({
            title: 'Some events are not sent yet',
            message: `${waiting} event${waiting === 1 ? ' is' : 's are'} still waiting on this device. Signing out deletes ${waiting === 1 ? 'it' : 'them'}. To keep ${waiting === 1 ? 'it' : 'them'}, stay signed in until you have signal.`,
            confirmLabel: 'Delete and sign out', cancelLabel: 'Stay signed in', danger: true
        });
        if (!ok) return;
        db.discardWaiting();
        await modalHistorySettled();
    }
    await db.signOut();
    window.location.reload();
}

/**
 * ==================== SETTINGS: SAVE BUTTONS THAT WAKE UP ONLY WHEN SOMETHING CHANGED ====================
 */

/** Disables `button` until one of `fields` differs from the value it had when markClean() was last called. */
function watchDirty(button, fields) {
    if (!button) return;
    const els = fields.map(id => document.getElementById(id)).filter(Boolean);
    button._dirtyFields = els;
    const refresh = () => { button.disabled = !els.some(el => el.value !== (el.dataset.clean || '')); };
    button._refreshDirty = refresh;
    els.forEach(el => {
        if (!el._dirtyBound) { el._dirtyBound = true; el.addEventListener('input', refresh); }
    });
    markClean(button);
}

function markClean(button) {
    if (!button || !button._dirtyFields) return;
    button._dirtyFields.forEach(el => { el.dataset.clean = el.value; });
    button._refreshDirty();
}

/**
 * ==================== BACKUP REMINDER ====================
 */
function backupStorageKey() {
    return 'cattleitics-last-backup-' + (db.farmId || db.mode || 'local');
}

function recordBackupDone() {
    try { localStorage.setItem(backupStorageKey(), new Date().toISOString()); } catch (e) { /* private mode: no reminder */ }
    updateBackupNote();
}

function updateBackupNote() {
    const note = document.getElementById('last-backup-note');
    if (!note) return;
    let iso = null;
    try { iso = localStorage.getItem(backupStorageKey()); } catch (e) { /* ignore */ }
    const when = iso ? new Date(iso) : null;
    if (!when || isNaN(when.getTime())) {
        note.textContent = 'Last full backup: never on this device. Download one now.';
        note.classList.add('is-stale');
        return;
    }
    const days = Math.floor((Date.now() - when.getTime()) / 86400000);
    const dateText = when.toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' });
    note.textContent = `Last full backup: ${dateText}` + (days <= 0 ? ' (today)' : days === 1 ? ' (yesterday)' : ` (${days} days ago)`);
    note.classList.toggle('is-stale', days > 30);
}

/**
 * Initializes farm switcher if user belongs to multiple farms.
 */
async function initFarmSwitcher() {
    if (db.mode !== 'supabase') return;
    const farms = await db.getUserFarms();
    if (farms.length <= 1) return;

    const switcher = document.getElementById('farm-switcher');
    const select = document.getElementById('farm-switcher-select');
    if (!switcher || !select) return;

    switcher.classList.remove('is-hidden');
    select.innerHTML = farms.map(f => 
        `<option value="${esc(f.id)}" ${esc(f.id === db.farmId ? 'selected' : '')}>${esc(f.name)} (${esc(f.role)})</option>`
    ).join('');

    // Assigned (not added), so calling this again never stacks a second listener.
    select.onchange = async () => {
        const newFarmId = select.value;
        const previousFarmId = db.farmId;
        try {
            await flushPendingOps();
            await db.switchFarm(newFarmId);
            // Reset the previous farm's screen state, then reload for the new farm
            await afterFarmChange();
        } catch (err) {
            showToast('Could not switch farm: ' + (err.message || err), 'error');
            select.value = previousFarmId || select.value;
        }
    };
}

/**
 * Shows admin panel nav item for superadmins.
 */
function initAdminPanel() {
    if (!db.isSuperAdmin()) return;
    const adminNav = document.getElementById('nav-admin-panel');
    if (adminNav) adminNav.classList.remove('is-hidden');
}

/**
 * Renders the admin panel content (farms list, users list).
 */
let adminStatsCache = null;

function adminDate(iso) {
    if (!iso) return 'Never';
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? 'Unknown' : d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

/** Usage figures at the top of the Admin Panel. */
async function renderAdminStats() {
    const totalsBox = document.getElementById('admin-stats-totals');
    const farmsBox = document.getElementById('admin-stats-farms');
    const accountsBox = document.getElementById('admin-stats-accounts');
    if (!totalsBox || !farmsBox || !accountsBox) return;
    try {
        const stats = await db.adminGetUsageStats();
        adminStatsCache = stats;
        const t = stats.totals || {};
        const tile = (value, label, note) => `<div class="admin-stat"><strong>${esc(String(value ?? 0))}</strong><span>${esc(label)}</span>${note ? `<small>${esc(note)}</small>` : ''}</div>`;
        totalsBox.innerHTML = [
            tile(t.accounts, 'Accounts', `${t.accounts_new_30d || 0} new in 30 days`),
            tile(t.accounts_active_30d, 'Signed in, last 30 days', `${t.accounts_active_7d || 0} in the last 7 days`),
            tile(t.accounts_without_farm, 'Accounts with no farm', `${t.accounts_unconfirmed || 0} email not confirmed`),
            tile(t.farms, 'Farms', `${t.farms_new_30d || 0} new in 30 days`),
            tile(t.farms_empty, 'Farms with no cattle', ''),
            tile(t.cattle, 'Cattle', `${t.history || 0} history entries`),
            tile(t.paddocks, 'Paddocks', ''),
            tile(t.tasks, 'Tasks', '')
        ].join('');

        const farms = stats.farms || [];
        farmsBox.innerHTML = farms.length === 0 ? '<p class="admin-note">No farms yet.</p>' : `
            <table class="admin-table">
                <thead><tr><th>Farm</th><th>Owner</th><th>Created</th><th class="num">Members</th><th class="num">Cattle</th><th class="num">Paddocks</th><th class="num">Tasks</th><th>Last change</th></tr></thead>
                <tbody>${farms.map(f => `<tr><td>${esc(f.name || 'Unnamed farm')}</td><td>${esc(f.owner || 'No owner')}</td><td>${esc(adminDate(f.created_at))}</td><td class="num">${esc(String(f.members))}</td><td class="num">${esc(String(f.cattle))}</td><td class="num">${esc(String(f.paddocks))}</td><td class="num">${esc(String(f.tasks))}</td><td>${esc(adminDate(f.last_change))}</td></tr>`).join('')}</tbody>
            </table>`;

        const accounts = stats.accounts || [];
        accountsBox.innerHTML = accounts.length === 0 ? '<p class="admin-note">No accounts yet.</p>' : `
            <table class="admin-table">
                <thead><tr><th>Name</th><th>Email</th><th>Signed up</th><th>Last sign-in</th><th class="num">Farms</th><th>Email confirmed</th></tr></thead>
                <tbody>${accounts.map(a => `<tr><td>${esc(a.name || 'No name set')}${a.global_role === 'superadmin' ? ' (super admin)' : ''}</td><td>${esc(a.email || '')}</td><td>${esc(adminDate(a.created_at))}</td><td>${esc(adminDate(a.last_sign_in_at))}</td><td class="num">${esc(String(a.farm_count))}</td><td>${a.confirmed ? 'Yes' : 'No'}</td></tr>`).join('')}</tbody>
            </table>`;

        const stamp = document.getElementById('admin-stats-time');
        if (stamp) stamp.textContent = 'Figures as of ' + new Date(stats.generated_at).toLocaleString();
    } catch (err) {
        adminStatsCache = null;
        totalsBox.innerHTML = `<p style="color: var(--danger-text);">Could not load the figures: ${esc(err.message || String(err))}</p>`;
        farmsBox.innerHTML = '';
        accountsBox.innerHTML = '';
    }
}

/** Downloads the usage figures as one CSV file (farms, then accounts). */
function downloadAdminStatsCsv() {
    if (!adminStatsCache) { showToast('The figures have not loaded yet.', 'error'); return; }
    const cell = v => {
        let text = v === null || v === undefined ? '' : String(v);
        if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
        return '"' + text.replace(/"/g, '""') + '"';
    };
    const day = iso => iso ? String(iso).slice(0, 10) : '';
    const rows = [];
    rows.push(['Farms']);
    rows.push(['Farm', 'Owner', 'Created', 'Members', 'Cattle', 'Paddocks', 'Tasks', 'History entries', 'Last change']);
    (adminStatsCache.farms || []).forEach(f => rows.push([f.name, f.owner, day(f.created_at), f.members, f.cattle, f.paddocks, f.tasks, f.history, day(f.last_change)]));
    rows.push([]);
    rows.push(['Accounts']);
    rows.push(['Name', 'Email', 'Role', 'Signed up', 'Last sign-in', 'Farms', 'Email confirmed']);
    (adminStatsCache.accounts || []).forEach(a => rows.push([a.name, a.email, a.global_role, day(a.created_at), day(a.last_sign_in_at), a.farm_count, a.confirmed ? 'Yes' : 'No']));
    const csv = '\uFEFF' + rows.map(r => r.map(cell).join(',')).join('\r\n');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    link.download = 'cattleitics-usage-' + new Date().toISOString().slice(0, 10) + '.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

/** Where an invited person types the code they got from the farm's owner. Shown wherever the page has [data-join-farm]. */
const JOIN_FARM_FORM = `
    <form class="join-farm-form" style="margin: 0.75rem 0;">
        <div class="form-group">
            <label>Invitation code
                <input type="text" class="form-control" name="code" autocomplete="off" autocapitalize="none" spellcheck="false" required style="width: 100%; margin-top: 0.3rem;">
            </label>
        </div>
        <button type="submit" class="btn btn-secondary" data-busy-label="Joining..." style="margin-top: 0.5rem;"><i class="fa-solid fa-user-group" aria-hidden="true"></i> Join farm</button>
        <div role="status" aria-live="polite" style="margin-top: 0.5rem; font-size: 0.85rem; color: var(--danger-text);"></div>
    </form>`;

document.addEventListener('submit', async (e) => {
    const form = e.target;
    if (!form.matches('.join-farm-form')) return;
    e.preventDefault();
    const unlock = lockForm(form);
    if (!unlock) return;
    const statusEl = form.querySelector('[role="status"]');
    statusEl.textContent = '';
    try {
        await flushPendingOps();
        await db.joinFarm(form.elements.code.value);
        window.location.reload(); // the joined farm is now the active one
    } catch (err) {
        statusEl.textContent = (err && err.message) || 'Could not join the farm.';
    } finally {
        unlock();
    }
});

/** Delegated click handler for data-action attributes (replaces inline onclick handlers). */
function handleDataAction(e, root) {
    const el = e.target.closest ? e.target.closest('[data-action]') : null;
    if (!el || (root && !root.contains(el))) return;
    switch (el.dataset.action) {
        case 'reload-page':
            window.location.reload();
            break;
        case 'sign-out-reload':
            signOutNow();
            break;
        case 'admin-access-farm':
            adminAccessFarm(el.dataset.farmId, el.dataset.farmName);
            break;
        case 'toggle-admin-detail': {
            const detail = el.querySelector('.admin-detail');
            if (detail) detail.classList.toggle('is-hidden');
            break;
        }
        case 'cancel-farm-invitation':
            cancelFarmInvitation(el.dataset.invitationId);
            break;
        case 'remove-farm-member':
            removeFarmMember(el.dataset.userId);
            break;
        case 'open-cattle':
            openCattleDetailsModal(el.dataset.tag);
            break;
        case 'goto-view': {
            const nav = document.querySelector('[data-target="' + el.dataset.navTarget + '"]');
            if (nav) nav.click();
            break;
        }
    }
}
document.addEventListener('click', (e) => handleDataAction(e));

/** Paddock thumbnail buttons sit inside clickable cards, so they bind directly and stop the click reaching the card. */
function bindThumbButtons(root) {
    root.querySelectorAll('[data-action="open-cattle-thumb"]').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            openCattleDetailsModal(btn.dataset.tag);
        });
    });
}

document.addEventListener('click', (e) => {
    const target = e.target.closest ? e.target.closest('#btn-admin-stats-refresh, #btn-admin-stats-csv') : null;
    if (!target || !db.isSuperAdmin()) return;
    if (target.id === 'btn-admin-stats-refresh') renderAdminStats();
    else downloadAdminStatsCsv();
});

async function renderAdminPanel() {
    if (!db.isSuperAdmin()) return;
    renderAdminStats();

    // Render farms
    const farmsContainer = document.getElementById('admin-farms-list');
    if (farmsContainer) {
        try {
            const farms = await db.adminGetAllFarms();
            if (farms.length === 0) {
                farmsContainer.innerHTML = '<p style="color: var(--text-muted);">No farms found.</p>';
            } else {
                farmsContainer.innerHTML = farms.map(f => {
                    const memberCount = f.farm_members ? f.farm_members.length : 0;
                    return `
                        <div class="admin-item">
                            <div class="admin-item-info">
                                <strong>${esc(f.name || 'Unnamed Farm')}</strong>
                                <span>${memberCount} member${memberCount !== 1 ? 's' : ''}</span>
                            </div>
                            <button class="btn btn-secondary btn-sm" data-farm-id="${esc(f.id)}" data-farm-name="${esc(f.name || '')}" data-action="admin-access-farm">
                                <i class="fa-solid fa-right-to-bracket"></i> Access
                            </button>
                        </div>
                    `;
                }).join('');
            }
        } catch (err) {
            farmsContainer.innerHTML = `<p style="color: var(--danger-text);">${esc(err.message)}</p>`;
        }
    }

    // Render users
    const usersContainer = document.getElementById('admin-users-list');
    if (usersContainer) {
        try {
            const users = await db.adminGetAllUsers();
            if (users.length === 0) {
                usersContainer.innerHTML = '<p style="color: var(--text-muted);">No users found.</p>';
            } else {
                usersContainer.innerHTML = users.map(u => {
                    const farmsList = u.memberships.map(m => 
                        `<span style="display: inline-block; background: var(--bg-main); border: 1px solid var(--border-color); border-radius: 4px; padding: 0.15rem 0.5rem; font-size: 0.75rem; margin: 0.15rem;">${esc(m.farm_name)} <em style="color: var(--text-muted);">(${esc(m.role)})</em></span>`
                    ).join(' ') || '<em style="color: var(--text-muted); font-size: 0.8rem;">No farm assigned</em>';
                    const createdDate = u.created_at ? (Number.isNaN(new Date(u.created_at).getTime()) ? 'Unknown' : new Date(u.created_at).toLocaleDateString()) : 'Unknown';

                    return `
                        <div class="admin-item" style="flex-direction: column; align-items: stretch; cursor: pointer;" data-action="toggle-admin-detail">
                            <div style="display: flex; justify-content: space-between; align-items: center;">
                                <div class="admin-item-info">
                                    <strong>${esc(u.owner_name || 'No name set')}</strong>
                                    <span>${esc(u.global_role || 'user')} · Joined ${esc(createdDate)}</span>
                                </div>
                                <i class="fa-solid fa-chevron-down" style="color: var(--text-muted); font-size: 0.75rem;"></i>
                            </div>
                            <div class="admin-detail is-hidden" style="margin-top: 0.75rem; padding-top: 0.75rem; border-top: 1px dashed var(--border-color); font-size: 0.85rem;">
                                <p style="margin-bottom: 0.3rem;"><strong style="color: var(--text-muted);">User ID:</strong> <code style="font-size: 0.75rem;">${esc(u.id)}</code></p>
                                <p style="margin-bottom: 0.3rem;"><strong style="color: var(--text-muted);">Email:</strong> (see Auth panel in Supabase)</p>
                                <p style="margin-bottom: 0.5rem;"><strong style="color: var(--text-muted);">Farms:</strong></p>
                                <div>${farmsList}</div>
                            </div>
                        </div>
                    `;
                }).join('');
            }
        } catch (err) {
            usersContainer.innerHTML = `<p style="color: var(--danger-text);">${esc(err.message)}</p>`;
        }
    }
}

/**
 * Admin: access a specific farm.
 */
async function adminAccessFarm(farmId, farmName) {
    const proceed = await confirmDialog({
        title: 'Open this farm for support?',
        message: `Switch to farm "${farmName}" for support access? This is only for this visit; the next time you sign in you will be back in your own farm.`,
        confirmLabel: 'Open farm'
    });
    if (!proceed) return;
    try {
        await db.adminAccessFarm(farmId);
        await afterFarmChange();
        showToast(`Now viewing: ${farmName}`, 'info');
    } catch (err) {
        showToast('Could not open that farm: ' + (err.message || err), 'error');
    }
}

/**
 * Initializes the account settings card.
 */
async function initAccountSettings() {
    if (db.mode !== 'supabase') return;

    const card = document.getElementById('account-settings-card');
    if (!card) return;
    card.classList.remove('is-hidden');

    // Load current profile data
    const { data: profile } = await db.supabase
        .from('profiles')
        .select('owner_name')
        .eq('id', db.user.id)
        .single();

    const nameInput = document.getElementById('account-name');
    const emailInput = document.getElementById('account-email');
    if (nameInput) nameInput.value = profile?.owner_name || '';
    if (emailInput) emailInput.value = db.user.email || '';
    const signedIn = document.getElementById('account-signed-in');
    if (signedIn) signedIn.textContent = 'Signed in as ' + (db.user.email || 'your account') + '.';
    const signOutBtn = document.getElementById('btn-settings-signout');
    if (signOutBtn && !signOutBtn._bound) {
        signOutBtn._bound = true;
        signOutBtn.addEventListener('click', async () => {
            signOutBtn.disabled = true;
            try { await signOutNow(); } finally { signOutBtn.disabled = false; }
        });
    }

    // Save account button (stays off until the name is changed)
    const saveBtn = document.getElementById('btn-save-account');
    watchDirty(saveBtn, ['account-name']);
    if (saveBtn && !saveBtn._bound) {
        saveBtn._bound = true;
        saveBtn.addEventListener('click', async () => {
            const newName = document.getElementById('account-name').value.trim();
            const statusEl = document.getElementById('account-status');
            try {
                unwrap(await db.supabase.from('profiles')
                    .update({ owner_name: newName })
                    .eq('id', db.user.id));
                db.userName = newName;
                markClean(saveBtn);
                statusEl.classList.remove('is-hidden');
                statusEl.style.color = 'var(--success)';
                statusEl.textContent = 'Account updated successfully.';
                setTimeout(() => { statusEl.classList.add('is-hidden'); }, 3000);
            } catch (err) {
                statusEl.classList.remove('is-hidden');
                statusEl.style.color = 'var(--danger-text)';
                statusEl.textContent = 'Error: ' + err.message;
            }
        });
    }

    // Change password form
    const pwForm = document.getElementById('change-password-form');
    if (pwForm && !pwForm._bound) {
        pwForm._bound = true;
        pwForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const statusEl = document.getElementById('password-status');
            const show = (ok, text) => {
                statusEl.classList.remove('is-hidden');
                statusEl.style.color = ok ? 'var(--success)' : 'var(--danger-text)';
                statusEl.textContent = text;
            };
            const current = document.getElementById('account-current-password').value;
            const pw = document.getElementById('account-new-password').value;
            const again = document.getElementById('account-confirm-password').value;
            if (pw.length < 8) return show(false, 'The password must be at least 8 characters.');
            if (pw !== again) return show(false, 'The two passwords do not match. Please type them again.');
            const unlock = lockForm(pwForm);
            if (!unlock) return;
            try {
                await db.changePassword(current, pw);
                pwForm.reset();
                show(true, 'Your password has been changed. Use the new one next time you sign in.');
            } catch (err) {
                show(false, 'Your password was not changed. ' + (err && err.message ? err.message : 'Please try again.'));
            } finally {
                unlock();
            }
        });
    }
}

/**
 * Initializes team members section in settings.
 */
async function initTeamMembers() {
    if (db.mode !== 'supabase') return;

    const card = document.getElementById('team-members-card');
    if (!card) return;

    // Only show for farm admins/owners
    if (!db.isFarmAdmin()) {
        card.classList.add('is-hidden');
        return;
    }
    card.classList.remove('is-hidden');

    await renderTeamMembers();

    // Invite button handler
    const inviteBtn = document.getElementById('btn-invite-member');
    if (inviteBtn && !inviteBtn._bound) {
        inviteBtn._bound = true;
        inviteBtn.addEventListener('click', async () => {
            const email = document.getElementById('invite-email').value.trim();
            const statusEl = document.getElementById('invite-status');

            if (!email) return;
            statusEl.classList.remove('is-hidden');
            statusEl.style.color = 'var(--text-muted)';
            statusEl.textContent = 'Saving the invitation...';

            try {
                const invited = await db.inviteByEmail(email);
                document.getElementById('invite-email').value = '';
                await renderTeamMembers();
                statusEl.style.color = 'var(--success)';
                statusEl.textContent = `The invitation for ${invited} is saved. Give them the code next to their email address in the list above. They join as a member when they sign in, or sign up, at cattle.seagers.co.za with exactly this email address and type the code.`;
            } catch (err) {
                statusEl.style.color = 'var(--danger-text)';
                statusEl.textContent = err.message || 'Failed to invite member.';
            }
        });
    }
}

/** Owners (and system administrators) manage owners and admins. Admins manage ordinary members only. */
function canManageElevatedRoles() {
    return db.globalRole === 'superadmin' || db.farmRole === 'owner';
}

/** Shows a message under the team list. */
function showTeamStatus(ok, text) {
    const el = document.getElementById('team-status');
    if (!el) return;
    el.classList.toggle('is-hidden', !text);
    el.style.color = ok ? 'var(--success)' : 'var(--danger-text)';
    el.textContent = text || '';
}

/**
 * Renders the list of current farm team members.
 */
async function renderTeamMembers() {
    const container = document.getElementById('team-members-list');
    if (!container) return;
    if (db.readOnly) {
        container.innerHTML = '<p style="color: var(--text-muted); font-size: 0.85rem;">The team list needs a connection.</p>';
        return;
    }

    try {
        const members = await db.getFarmMembers();
        if (members.length === 0) {
            container.innerHTML = '<p style="color: var(--text-muted); font-size: 0.85rem;">You are the only member so far. To share this farm, invite someone below.</p>';
            await renderFarmInvitations(container);
            return;
        }

        const elevated = canManageElevatedRoles();
        const ownerCount = members.filter(m => m.role === 'owner').length;
        container.innerHTML = members.map(m => {
            const isCurrentUser = m.user_id === db.user.id;
            const isSoleOwner = m.role === 'owner' && ownerCount <= 1;
            // Admins can only touch ordinary members; nobody can remove the last owner.
            const canChange = !isCurrentUser && !isSoleOwner && (elevated || m.role === 'member');
            const displayName = m.profiles?.farm_name || m.profiles?.owner_name || m.user_id.substring(0, 8) + '...';
            const roleColor = m.role === 'owner' ? 'var(--gold)' : m.role === 'admin' ? 'var(--info)' : 'var(--text-muted)';
            const removeBtn = canChange
                ? `<button type="button" class="btn btn-sm" aria-label="Remove ${esc(displayName)} from this farm" style="color: var(--danger-text); border: 1px solid var(--danger); background: transparent; padding: 0.2rem 0.5rem; font-size: 0.75rem;" data-action="remove-farm-member" data-user-id="${esc(m.user_id)}"><i class="fa-solid fa-xmark"></i></button>`
                : '';
            const roleControl = (canChange && elevated)
                ? `<select class="select-filter" data-member-role="${esc(m.user_id)}" aria-label="Role of ${esc(displayName)}" style="width: auto; padding: 0.2rem 0.4rem; font-size: 0.8rem;">
                        ${['member', 'admin', 'owner'].map(r => `<option value="${r}"${r === m.role ? ' selected' : ''}>${r.charAt(0).toUpperCase() + r.slice(1)}</option>`).join('')}
                   </select>`
                : '';
            const roleLabel = roleControl || `<span style="color: ${esc(roleColor)}; font-size: 0.8rem; text-transform: capitalize;">${esc(m.role)}${isSoleOwner ? ' (the only owner)' : ''}</span>`;
            return `
                <div class="admin-item" style="padding: 0.5rem 0; border-bottom: 1px dashed var(--border-color);">
                    <div class="admin-item-info">
                        <strong>${esc(displayName)}${esc(isCurrentUser ? ' (you)' : '')}</strong>
                        ${roleLabel}
                    </div>
                    ${removeBtn}
                </div>
            `;
        }).join('');

        container.querySelectorAll('select[data-member-role]').forEach(sel => {
            sel.addEventListener('change', async () => {
                showTeamStatus(true, '');
                try {
                    await db.updateFarmMemberRole(sel.dataset.memberRole, sel.value);
                    showTeamStatus(true, 'Role changed.');
                } catch (err) {
                    showTeamStatus(false, (err && err.message) || 'The role could not be changed.');
                }
                await renderTeamMembers();
            });
        });
        await renderFarmInvitations(container);
    } catch (err) {
        container.innerHTML = `<p style="color: var(--danger-text); font-size: 0.85rem;">${esc(err.message)}</p>`;
    }
}

/** Adds the list of people invited by email who have not joined yet, with the code each of them needs. */
async function renderFarmInvitations(container) {
    if (!db.isFarmAdmin()) return;
    let invitations = [];
    try { invitations = await db.getFarmInvitations(); }
    catch (err) { console.warn('Could not load invitations:', err && err.message); return; }
    if (invitations.length === 0) return;
    container.insertAdjacentHTML('beforeend', `
        <p style="color: var(--text-muted); font-size: 0.8rem; margin: 0.75rem 0 0.25rem;">Invited, waiting for them to join:</p>
        ${invitations.map(i => `
            <div class="admin-item" style="padding: 0.5rem 0; border-bottom: 1px dashed var(--border-color);">
                <div class="admin-item-info">
                    <strong style="overflow-wrap: anywhere;">${esc(i.email)}</strong>
                    <span style="color: var(--text-muted); font-size: 0.8rem;">${Date.now() - new Date(i.created_at) > 30 * 24 * 60 * 60 * 1000
                        ? 'Expired. Cancel it and invite them again.'
                        : `Code <strong>${esc(i.id.slice(0, 8))}</strong>, invited ${esc(String(i.created_at || '').slice(0, 10))}, works for 30 days`}</span>
                </div>
                <button type="button" class="btn btn-sm" aria-label="Cancel the invitation for ${esc(i.email)}" style="color: var(--danger-text); border: 1px solid var(--danger); background: transparent; padding: 0.2rem 0.5rem; font-size: 0.75rem;" data-action="cancel-farm-invitation" data-invitation-id="${esc(i.id)}"><i class="fa-solid fa-xmark"></i></button>
            </div>`).join('')}`);
}

async function cancelFarmInvitation(id) {
    showTeamStatus(true, '');
    try {
        await db.cancelFarmInvitation(id);
        await renderTeamMembers();
        showTeamStatus(true, 'Invitation cancelled.');
    } catch (err) {
        showTeamStatus(false, (err && err.message) || 'The invitation could not be cancelled.');
    }
}

/**
 * Remove a member from the farm.
 */
async function removeFarmMember(userId) {
    if (!(await confirmDialog({ title: 'Remove member', message: 'Remove this member from your farm?', confirmLabel: 'Remove', danger: true }))) return;
    showTeamStatus(true, '');
    try {
        await db.removeFarmMember(userId);
        await renderTeamMembers();
        showTeamStatus(true, 'Member removed.');
    } catch (err) {
        showTeamStatus(false, (err && err.message) || 'The member could not be removed.');
        await renderTeamMembers();
    }
}

/**
 * Seeds demo data into an empty local or offline install (mockData.js). Demo
 * paddocks are only added once, so deleting them all keeps them gone.
 */
async function seedDemoData() {
    // initializeDatabaseIfEmpty only seeds demo paddocks once ('paddocks_seeded').
    await initializeDatabaseIfEmpty(db);
}

/** Medicines the farmer plans to give (setting "dose_products"): see doseBudget in records.js. */
let currentDoseProducts = [];
/** The farmer's own selling prices (setting "price_table"), or null. Loaded with the records. */
let currentPriceTable = null;

/** Sends events recorded without signal. Never throws: what cannot be sent stays on the device. */
async function sendWaitingEvents() {
    if (db.mode !== 'supabase' || db.readOnly || db.outbox().length === 0) return;
    try {
        const { sent, stuck } = await db.flushOutbox();
        if (sent) showToast(sent + (sent === 1 ? ' event' : ' events') + ' recorded without signal ' + (sent === 1 ? 'has' : 'have') + ' been sent.', 'success');
        if (stuck.length) {
            const tags = [...new Set(stuck.map(i => i.tagId))].join(', ');
            showToast(stuck.length + (stuck.length === 1 ? ' event' : ' events') + ' recorded without signal cannot be sent: no animal on this farm has the tag ' + tags + '. If the tag was changed, change it back for a moment and reload.', 'error', {
                actionLabel: 'Discard', onAction: () => db.dropFromOutbox(new Set(stuck.map(i => i.event.id)))
            });
        }
    } catch (err) {
        console.warn('Waiting events not sent yet:', err);
        if (!isNetworkError(err)) showToast('Events recorded without signal could not be sent: ' + err.message + '. They are still kept on this device.', 'error');
    }
}

/**
 * With no connection: keeps new history entries on this device to send later. `pairs` is
 * [[animal as it was, animal as it would be saved], ...]. Returns false, and keeps nothing, when there
 * is a connection, or when anything besides new history entries changed (that could clash with others).
 */
function keepForLater(pairs, err) {
    if (db.mode !== 'supabase' || !(db.readOnly || navigator.onLine === false || isNetworkError(err))) return false;
    const rest = c => JSON.stringify({ ...c, history: null });
    const items = [];
    for (const [before, after] of pairs) {
        if (rest(before) !== rest(after)) return false;
        const had = new Set((before.history || []).map(h => h.id));
        after.history.filter(h => !had.has(h.id)).forEach(event => items.push({ tagId: after.tagId, event }));
    }
    if (items.length === 0) return false;
    try { db.queueEvents(items); } catch (e) { console.error('Event not kept', e); return false; }
    applyPendingChanges();
    updateOfflineBanner();
    showToast((items.length === 1 ? 'Event kept' : items.length + ' events kept') + ' on this device. ' + (items.length === 1 ? 'It is' : 'They are') + ' sent when the connection is back.', 'info');
    return true;
}

/**
 * Loads list values from IndexedDB into memory.
 */
async function loadAppState() {
    let rawCattle, rawTasks, paddocksSetting;
    await sendWaitingEvents();
    try {
        rawCattle = await db.getAllCattle();
        rawTasks = await db.getAllTasks();
        // Load Paddocks using dedicated method supporting server API or offline fallback
        paddocksSetting = await db.getAllPaddocks();
    } catch (err) {
        // The connection dropped part-way: show this farm's saved copy read-only.
        if (db.mode === 'supabase' && !db.readOnly && isNetworkError(err) && await db.enterSnapshotMode(db.farmId)) {
            updateOfflineBanner();
            return loadAppState();
        }
        throw err;
    }
    // Keep a copy for use with no signal (cloud mode, in the background; a copy taken now cannot be changed later)
    if (db.mode === 'supabase' && !db.readOnly && db.farmId) {
        try {
            const copy = (typeof structuredClone === 'function')
                ? structuredClone({ cattle: rawCattle, tasks: rawTasks, paddocks: paddocksSetting || [] })
                : JSON.parse(JSON.stringify({ cattle: rawCattle, tasks: rawTasks, paddocks: paddocksSetting || [] }));
            db.saveSnapshot(db.farmId, copy);
        } catch (err) { console.warn('Could not prepare the offline copy:', err && err.message); }
    }
    currentCattleList = rawCattle.map(normaliseCow);
    currentTaskList = rawTasks;
    // Older photos are held as text on each record: move them to file storage quietly, a few seconds after loading.
    if (db.mode === 'supabase' && !db.readOnly) {
        const list = currentCattleList;
        setTimeout(() => { db.movePhotosToStorage(list).catch(() => {}); }, 4000);
    }

    if (db.mode === 'supabase') {
        // Cloud users: use whatever they have (empty for new users)
        currentPaddockList = paddocksSetting || [];
    } else {
        // Local/offline: demo paddocks are seeded once into storage, so zero means zero.
        currentPaddockList = paddocksSetting || [];
    }

    applyPendingChanges();

    currentPriceTable = await db.getSetting('price_table').catch(() => null) || null;
    const doseProducts = await db.getSetting('dose_products').catch(() => null);
    currentDoseProducts = Array.isArray(doseProducts) ? doseProducts : [];

    // Load farm name setup
    let farmName = 'My Farm';
    try {
        farmName = await db.getSetting('farm_name') || (db.mode === 'supabase' ? 'My Farm' : 'My Farm');
    } catch (err) {
        console.warn("Could not load farm name:", err.message);
    }
    document.querySelector('.logo-text span').textContent = farmName;
    const farmNameLabel = document.getElementById('farm-name-label');
    if (farmNameLabel) farmNameLabel.textContent = farmName;
    document.getElementById('settings-farm-name').value = farmName;
    refreshFarmLocationText();
    markClean(document.getElementById('btn-save-farm-settings'));
    updateBackupNote();
    
    // Breed lists (herd filter and Add/Edit form) include breeds already used on this farm
    if (typeof window.setBreedOptions === 'function') {
        window.setBreedOptions(currentCattleList.map(c => c.breed).filter(Boolean));
    }

    // Populate form pasture and parent selectors
    populateFormSelectors();

    // Role or farm may have changed: show or hide the Emergency card
    applyEmergencyCard();
    renderUpdatesCard(currentCattleList.length);
}

/**
 * Handles view switching in the Single Page Application.
 */
function bindViewRouting() {
    const navItems = document.querySelectorAll('.nav-item');
    const views = document.querySelectorAll('.app-view');
    const viewTitle = document.getElementById('view-title');
    const viewSubtitle = document.getElementById('view-subtitle');

    // Close the phone "More" sheet when the user taps outside it or presses Escape
    const moreToggleEl = document.getElementById('nav-more-toggle');
    if (moreToggleEl && !moreToggleEl._bound) {
        moreToggleEl._bound = true;
        document.addEventListener('click', (e) => {
            if (!moreToggleEl.checked) return;
            if (e.target.closest && e.target.closest('.nav-more-item, .nav-secondary')) return;
            moreToggleEl.checked = false;
        });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && moreToggleEl.checked) {
                moreToggleEl.checked = false;
                moreToggleEl.focus();
            }
        });
    }

    navItems.forEach(item => {
        item.addEventListener('click', (e) => {
            e.preventDefault();
            const target = item.dataset.target;

            // Any tap on a menu row closes the phone "More" sheet
            const moreToggle = document.getElementById('nav-more-toggle');
            if (moreToggle) moreToggle.checked = false;
            if (!target) return; // sign out and shutdown rows have their own handlers
            if (herdSelectMode && target !== 'cattle-view') setHerdSelectMode(false); // leaving the Herd ends the selection

            // One history step for each change of screen, so the phone's Back button returns to the last screen
            const showing = document.querySelector('.app-view.active');
            if (!viewFromHistory && showing && showing.id !== target) {
                try { history.pushState({ view: target }, ''); } catch (err) { /* history not available */ }
            }

            // Update navigation active status
            navItems.forEach(i => {
                i.classList.remove('active');
                const l = i.querySelector('.nav-link');
                if (l) l.removeAttribute('aria-current');
            });
            item.classList.add('active');
            const activeLink = item.querySelector('.nav-link');
            if (activeLink) activeLink.setAttribute('aria-current', 'page');

            // Show appropriate panel
            views.forEach(v => {
                if (v.id === target) {
                    v.classList.add('active');
                } else {
                    v.classList.remove('active');
                }
            });

            // Set Header context text
            switch(target) {
                case 'dashboard-view':
                    viewTitle.textContent = "Dashboard";
                    viewSubtitle.textContent = "Your herd and tasks at a glance";
                    renderDashboard();
                    break;
                case 'cattle-view':
                    viewTitle.textContent = "Cattle Herd";
                    viewSubtitle.textContent = "Every animal, its records and its family tree";
                    renderCattleHerd();
                    break;
                case 'pastures-view':
                    viewTitle.textContent = "Paddock Map";
                    viewSubtitle.textContent = "Your paddocks, who is grazing where, and animal moves";
                    renderPasturesView();
                    if (farmMap) {
                        setTimeout(() => farmMap.invalidateSize(), 100);
                    }
                    break;
                case 'tasks-view':
                    viewTitle.textContent = "Task Board";
                    viewSubtitle.textContent = "Vaccinations, dipping and other jobs to do";
                    renderTasks();
                    break;
                case 'settings-view':
                    viewTitle.textContent = "Data Settings";
                    viewSubtitle.textContent = "Backups, imports and your farm settings";
                    initTeamMembers();
                    initAccountSettings();
                    break;
                case 'reports-view':
                    viewTitle.textContent = "Reports";
                    viewSubtitle.textContent = "Lists and summaries you can print or save as a PDF";
                    openReportsView();
                    break;
                case 'readme-view':
                    viewTitle.textContent = "App Guide";
                    viewSubtitle.textContent = "How to use Cattleitics";
                    break;
                case 'admin-view':
                    viewTitle.textContent = "Admin Panel";
                    viewSubtitle.textContent = "All farms and users (system administrators only)";
                    renderAdminPanel();
                    break;
            }
        });
    });
}

/**
 * Computes metrics and populates the Dashboard view.
 */
function renderDashboard() {
    // 1. Calculations
    const activeCattle = currentCattleList.filter(c => c.status === 'Active');
    const totalHerdCount = activeCattle.length;
    
    // Active pregnancies
    const activePregnancies = activeCattle.filter(c => c.pregnant === true).length;

    // Upcoming urgent tasks
    const urgentTasks = currentTaskList.filter(t => t.status === 'Urgent').length;

    // 2. Set stats values in header block
    document.getElementById('stat-total-count').textContent = currentCattleList.length;
    document.getElementById('stat-active-count').textContent = `${totalHerdCount} active cattle`;
    const held = activeCattle.map(c => activeWithdrawal(c, todayLocal())).filter(Boolean);
    document.getElementById('stat-withdrawal-count').textContent = held.length;
    document.getElementById('stat-withdrawal-details').textContent = held.length
        ? 'All clear from ' + niceDate(held.map(w => w.clearFrom).sort().pop()) : 'No medicine to wait for';
    document.getElementById('stat-pregnancy-count').textContent = activePregnancies;
    document.getElementById('stat-tasks-count').textContent = urgentTasks;
    const taskNote = document.getElementById('stat-tasks-summary');
    taskNote.textContent = urgentTasks ? 'Action required' : 'Nothing urgent';
    taskNote.style.color = urgentTasks ? 'var(--danger-text)' : '';

    renderAttention();

    // A brand-new farm gets one clear next step instead of rows of zeros
    const emptyBox = document.getElementById('dashboard-empty');
    if (emptyBox) {
        emptyBox.innerHTML = '';
        const noAnimals = currentCattleList.length === 0;
        emptyBox.hidden = !noAnimals;
        if (noAnimals) {
            emptyBox.appendChild(buildEmptyState({
                icon: 'fa-cow',
                title: 'Welcome. Your herd is empty.',
                text: 'Start by adding your first animal, or import a spreadsheet of your herd. Paddocks and tasks come after that.',
                actions: emptyHerdActions()
            }));
        }
    }

    // 3. Render Pasture load grid
    const pastureGrid = document.getElementById('dashboard-pasture-grid');
    pastureGrid.innerHTML = '';
    if (currentPaddockList.length === 0) {
        pastureGrid.appendChild(buildEmptyState({
            icon: 'fa-map-location-dot',
            title: 'No paddocks yet',
            text: 'Add your paddocks to see which animals are grazing where.',
            small: true,
            actions: [{ label: 'Add a paddock', icon: 'fa-plus', secondary: true, onClick: () => { showView('pastures-view'); openPaddockFormModal(); } }]
        }));
    }

    currentPaddockList.forEach(paddock => {
        // Count active cattle in this paddock
        const paddockCows = activeCattle.filter(c => c.pasture === paddock.id);
        const count = paddockCows.length;

        const cell = document.createElement('div');
        cell.className = `paddock-cell category-${(paddock.category || 'Grassland').toLowerCase()}`;
        cell.dataset.id = paddock.id;
        makeActivatable(cell);
        
        // Build mini scrollable thumbnails of cows currently in this paddock
        let thumbsHTML = '';
        if (count > 0) {
            thumbsHTML = '<div class="paddock-thumbs-scroll">';
            paddockCows.slice(0, 5).forEach(cow => {
                thumbsHTML += `<button type="button" class="mini-thumb-btn" aria-label="View photo of ${esc(cow.tagId)}${cow.name ? ' (' + esc(cow.name) + ')' : ''}" data-tag="${esc(cow.tagId)}" data-action="open-cattle-thumb"><img src="${esc(cow.image || 'assets/images/nguni_cow.png')}" class="paddock-mini-thumb" alt="" title="${esc(cow.tagId)} - ${esc(cow.name || 'Unnamed')}"></button>`;
            });
            if (count > 5) {
                thumbsHTML += `<span style="font-size: 0.6rem; color: var(--text-muted); align-self: center; margin-left: 0.15rem;">+${count - 5}</span>`;
            }
            thumbsHTML += '</div>';
        }

        cell.innerHTML = `
            <div class="paddock-icon"><i class="fa-solid ${getPaddockIcon(paddock.category)}"></i></div>
            <div>
                <div class="paddock-name">${esc(paddock.name)}</div>
                <div class="paddock-type">${esc(paddock.type)} • ${esc(paddock.size)}</div>
                ${thumbsHTML}
            </div>
            <div class="paddock-count">${count} <span style="font-size: 0.75rem; font-weight: normal; color: var(--text-muted);">head</span></div>
        `;
        bindThumbButtons(cell);

        cell.addEventListener('click', () => {
            // Select paddock cell visually
            document.querySelectorAll('.paddock-cell').forEach(c => c.classList.remove('selected'));
            cell.classList.add('selected');
            
            // Show Mini Drawer for this paddock
            renderMiniPaddockDrawer(paddock);
        });

        pastureGrid.appendChild(cell);
    });

    const dashUnassigned = activeCattle.filter(isUnassigned);
    if (dashUnassigned.length > 0) {
        pastureGrid.appendChild(buildUnassignedCell(dashUnassigned, cell => {
            document.querySelectorAll('.paddock-cell').forEach(c => c.classList.remove('selected'));
            cell.classList.add('selected');
            renderMiniPaddockDrawer(UNASSIGNED_PADDOCK);
        }));
    }

    // 4. Render Upcoming Tasks (Limit to top 4)
    const taskContainer = document.getElementById('dashboard-task-list');
    taskContainer.innerHTML = '';

    const activeTasks = currentTaskList
        .filter(t => t.status !== 'Completed')
        .sort((a, b) => {
            // Soonest due date first (overdue ones are the earliest); no date last; urgent breaks ties.
            const da = a.dueDate || '9999-99-99', db_ = b.dueDate || '9999-99-99';
            if (da !== db_) return da < db_ ? -1 : 1;
            return (b.status === 'Urgent' ? 1 : 0) - (a.status === 'Urgent' ? 1 : 0);
        })
        .slice(0, 4);

    if (activeTasks.length === 0) {
        taskContainer.appendChild(buildEmptyState({
            icon: 'fa-calendar-check',
            title: currentTaskList.length === 0 ? 'No tasks yet' : 'Nothing to do right now',
            text: currentTaskList.length === 0
                ? 'Add jobs such as vaccinations and dipping so you do not forget them.'
                : 'All your tasks are done.',
            small: true,
            actions: [{ label: 'Add a task', icon: 'fa-plus', secondary: true, onClick: () => openTaskFormModal() }]
        }));
    } else {
        activeTasks.forEach(task => {
            const item = document.createElement('div');
            item.className = `task-item ${task.status.toLowerCase()}`;
            item.innerHTML = `
                <div class="task-content">
                    <div class="task-title">${esc(task.title)}</div>
                    <div class="task-meta"><i class="fa-regular fa-calendar-days" aria-hidden="true"></i> Due: ${esc(task.dueDate)} • Target: ${esc(task.targetCattle)}</div>
                </div>
                <div class="task-checkbox" role="checkbox" tabindex="0" aria-checked="false" aria-label="Mark done: ${esc(task.title)}" data-id="${esc(task.id)}"></div>
            `;

            // Complete Task Checkmark Handler
            item.querySelector('.task-checkbox').addEventListener('click', async (e) => {
                e.stopPropagation();
                await toggleTaskComplete(task.id);
            });

            taskContainer.appendChild(item);
        });
    }
}

/**
 * Renders the mini Paddock detail drawer on the dashboard.
 */
function renderMiniPaddockDrawer(paddock) {
    const drawer = document.getElementById('mini-paddock-drawer');
    const title = document.getElementById('mini-paddock-title');
    const container = document.getElementById('mini-paddock-list');

    title.textContent = paddock.unassigned ? 'Cattle with no paddock yet:' : `Cattle in ${paddock.name}:`;
    container.innerHTML = '';

    const paddockCattle = cattleInPaddock(paddock);

    if (paddockCattle.length === 0) {
        container.innerHTML = `<div class="pasture-desc">No cattle currently grazing here.</div>`;
    } else {
        paddockCattle.forEach(cow => {
            const pill = document.createElement('div');
            pill.className = 'pasture-cow-pill';
            makeActivatable(pill, cowLabel(cow));
            pill.innerHTML = `
                <img src="${esc(cow.image || 'assets/images/nguni_cow.png')}" class="pasture-cow-thumb" alt="">
                <div class="pasture-cow-info">
                    <span class="pasture-cow-tag">${esc(cow.tagId)}</span>
                    <span class="pasture-cow-name">${esc(cow.name || 'Unnamed')}</span>
                </div>
            `;
            pill.addEventListener('click', () => openCattleDetailsModal(cow.tagId));
            container.appendChild(pill);
        });
    }

    drawer.hidden = false;
}

/**
 * ==================== EMPTY STATES ====================
 * One short message and one clear action for every list that can be empty.
 *   opts: { icon, title, text, small, actions: [{ label, icon, secondary, onClick }] }
 */
function buildEmptyState(opts) {
    const box = document.createElement('div');
    box.className = 'empty-state' + (opts.small ? ' empty-state-sm' : '');
    if (opts.icon) {
        const i = document.createElement('i');
        i.className = 'fa-solid ' + opts.icon;
        i.setAttribute('aria-hidden', 'true');
        box.appendChild(i);
    }
    if (opts.title) {
        const h = document.createElement(opts.small ? 'h4' : 'h3');
        h.textContent = opts.title;
        box.appendChild(h);
    }
    if (opts.text) {
        const p = document.createElement('p');
        p.textContent = opts.text;
        box.appendChild(p);
    }
    if (opts.actions && opts.actions.length) {
        const row = document.createElement('div');
        row.className = 'empty-state-actions';
        opts.actions.forEach(a => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'btn ' + (a.secondary ? 'btn-secondary' : 'btn-gold');
            b.innerHTML = (a.icon ? `<i class="fa-solid ${a.icon}" aria-hidden="true"></i> ` : '') + esc(a.label);
            b.addEventListener('click', a.onClick);
            row.appendChild(b);
        });
        box.appendChild(row);
    }
    return box;
}

/** Opens one of the main views the same way the menu does. */
function showView(viewId) {
    const item = document.querySelector(`.nav-item[data-target="${viewId}"]`);
    if (item) item.click();
}

/** Takes the user to Settings, ready to import a file. */
function goToImport() {
    showView('settings-view');
    const box = document.getElementById('csv-import-box');
    if (box) {
        box.scrollIntoView({ block: 'center' });
        box.focus();
    }
}

function emptyHerdActions() {
    return [
        { label: 'Add your first animal', icon: 'fa-plus', onClick: () => openCattleFormModal() },
        { label: 'Import a spreadsheet', icon: 'fa-file-import', secondary: true, onClick: goToImport }
    ];
}

function clearHerdFilters() {
    document.getElementById('search-cattle').value = '';
    document.getElementById('filter-paddock').value = '';
    document.getElementById('filter-breed').value = '';
    document.getElementById('filter-gender').value = '';
    document.getElementById('filter-pregnancy').value = '';
    document.getElementById('filter-status').value = 'Active';
    renderCattleHerd();
}

/**
 * ==================== UNDO FOR DELETES AND TASK COMPLETION ====================
 * Deleting an animal, task or paddock, and completing a task, are held back for
 * UNDO_SECONDS. The item disappears from the screen straight away and the toast
 * has an Undo button; only when the time is up is the database changed. Nothing
 * is half done if the tab is closed during that time: the change simply did not happen.
 */
const UNDO_SECONDS = 8;
const pendingDeletes = { cattle: new Set(), tasks: new Set(), paddocks: new Set(), history: new Set() };
const pendingTaskDone = new Map(); // task id -> the completed copy shown on screen
const pendingOps = new Map();      // key -> { timer, commit, cancel, dismiss }

/** Applies the held-back changes to the lists loaded from the database. */
function applyPendingChanges() {
    // Events recorded without signal show on the animal straight away
    const waiting = db.outbox();
    if (waiting.length) currentCattleList = currentCattleList.map(c => {
        const mine = waiting.filter(i => i.tagId === c.tagId && !c.history.some(h => h.id === i.event.id)).map(i => i.event);
        return mine.length ? { ...c, history: [...c.history, ...mine] } : c;
    });
    if (pendingDeletes.cattle.size) currentCattleList = currentCattleList.filter(c => !pendingDeletes.cattle.has(c.tagId));
    if (pendingDeletes.tasks.size) currentTaskList = currentTaskList.filter(t => !pendingDeletes.tasks.has(t.id));
    if (pendingDeletes.paddocks.size) currentPaddockList = currentPaddockList.filter(p => !pendingDeletes.paddocks.has(p.id));
    if (pendingTaskDone.size) currentTaskList = currentTaskList.map(t => pendingTaskDone.get(t.id) || t);
    if (pendingDeletes.history.size) {
        currentCattleList = currentCattleList.map(c => (c.history || []).some(h => pendingDeletes.history.has(c.tagId + '|' + h.id))
            ? { ...c, history: c.history.filter(h => !pendingDeletes.history.has(c.tagId + '|' + h.id)) }
            : c);
    }
}

function renderAfterPending() {
    renderDashboard();
    renderCattleHerd();
    renderPasturesView();
    renderTasks();
    // Keep an open History tab in step with a deleted (or put-back) event
    const detail = document.getElementById('cow-details-modal');
    const openCow = detail && detail.classList.contains('active') && activeTargetCowTag
        ? currentCattleList.find(c => c.tagId === activeTargetCowTag) : null;
    if (openCow) renderProfileTimeline(openCow);
}

/** False (with a message) when cloud mode has no connection, so nothing is hidden that cannot be saved. */
function canChangeNow() {
    if (db.mode === 'supabase' && db.readOnly) {
        showToast(READ_ONLY_MESSAGE, 'error');
        return false;
    }
    if (db.mode === 'supabase' && navigator.onLine === false) {
        showToast('You are offline, so this cannot be saved. Try again when the connection is back.', 'error');
        return false;
    }
    return true;
}

/**
 * Holds back a change with an Undo button.
 *   key      unique name of this change
 *   message  toast text, such as "Deleted A001."
 *   hide     puts the change on screen only (adds to the pending sets)
 *   unhide   takes it off the pending sets again
 *   commit   does the real database work (async)
 *   error    prefix for the error toast if commit fails
 */
function startUndoable({ key, message, hide, unhide, commit, error }) {
    if (pendingOps.has(key)) return;
    hide();
    applyPendingChanges();
    renderAfterPending();
    const farmAtStart = db.farmId;
    const op = { timer: null, dismiss: null };
    const finish = () => { clearTimeout(op.timer); pendingOps.delete(key); };
    op.cancel = () => { if (op.dismiss) op.dismiss(); finish(); unhide(); };
    op.commit = async () => {
        if (op.dismiss) op.dismiss();
        finish();
        if (db.farmId !== farmAtStart) { unhide(); return; }
        try {
            await commit();
        } catch (err) {
            console.error(error, err);
            showToast(`${error}: ${(err && err.message) ? err.message : err}`, 'error');
        } finally {
            unhide();
            try { await loadAppState(); } catch (e) { /* offline: keep what we have */ }
            renderAfterPending();
        }
    };
    op.dismiss = showToast(message, 'success', {
        actionLabel: 'Undo',
        duration: UNDO_SECONDS * 1000,
        onAction: async () => {
            op.cancel();
            try { await loadAppState(); } catch (e) { /* offline: the lists on screen are rebuilt on the next load */ }
            renderAfterPending();
            showToast('Put back.', 'info');
        }
    });
    op.timer = setTimeout(op.commit, UNDO_SECONDS * 1000);
    pendingOps.set(key, op);
}

/** Does every held-back change now (before signing out, switching farm, an import or a new animal with the same tag). */
async function flushPendingOps() {
    for (const op of [...pendingOps.values()]) await op.commit();
}

async function flushPendingOp(key) {
    const op = pendingOps.get(key);
    if (op) await op.commit();
}

/** Drops every held-back change without doing it (the farm or the sign-in changed under it). */
function cancelPendingOps() {
    [...pendingOps.values()].forEach(op => op.cancel());
    pendingDeletes.cattle.clear(); pendingDeletes.tasks.clear(); pendingDeletes.paddocks.clear();
    pendingTaskDone.clear();
}

/**
 * Toggles a task between done and not done. Completing is held back with Undo
 * (and writes the history entry only if it goes through); un-completing is immediate.
 */
const tasksBeingToggled = new Set();

async function toggleTaskComplete(taskId) {
    const original = currentTaskList.find(t => t.id === taskId);
    if (!original || tasksBeingToggled.has(taskId)) return;

    // Ticking a task that is waiting to be saved as done counts as Undo
    if (pendingTaskDone.has(taskId)) {
        const op = pendingOps.get('task-done:' + taskId);
        if (op) {
            op.cancel();
            try { await loadAppState(); } catch (e) { /* offline */ }
            renderAfterPending();
        }
        return;
    }

    if (original.status !== 'Completed') {
        if (!canChangeNow()) return;
        // Offer to record it on the animals' history (the task's target is an animal or the whole active herd)
        let recordTags = [];
        const target = original.targetCattle;
        const isAll = !target || target === 'All Active' || target === 'All';
        const targets = isAll
            ? currentCattleList.filter(c => c.status === 'Active').map(c => c.tagId)
            : currentCattleList.filter(c => c.tagId === target).map(c => c.tagId);
        if (targets.length > 0) {
            const n = targets.length;
            tasksBeingToggled.add(taskId);
            let yes;
            try { yes = await confirmDialog({
                title: `Record on ${n} ${n === 1 ? "animal's" : "animals'"} history?`,
                message: isAll
                    ? `"${original.title}" is for all active animals. Add it to the history of all ${n}?`
                    : `Add "${original.title}" to the history of ${target}?`,
                confirmLabel: n === 1 ? 'Yes, record it' : `Yes, record on ${n}`,
                cancelLabel: 'No, just complete the task'
            }); } finally { tasksBeingToggled.delete(taskId); }
            if (yes) recordTags = targets;
            // The task may have changed while the question was open
            if (!currentTaskList.find(t => t.id === taskId) || pendingTaskDone.has(taskId)) return;
        }
        const task = { ...original };
        task.status = 'Completed';
        if (original.status === 'Urgent') task.priority = 'high';
        startUndoable({
            key: 'task-done:' + taskId,
            message: `Task completed: ${original.title}.`,
            hide: () => pendingTaskDone.set(taskId, task),
            unhide: () => pendingTaskDone.delete(taskId),
            error: 'Could not update this task',
            commit: async () => {
                await db.saveTask({ ...task });
                // One bulk write of the history entry, if the user asked for it
                if (recordTags.length > 0) {
                    await db.addHistoryBulk(recordTags, {
                        date: todayLocal(), type: 'Health',
                        description: `Completed task: ${task.title}. ${task.description || ''}`.trim(),
                        performer: currentPerformer()
                    });
                }
            }
        });
        return;
    }

    // Un-completing restores Urgent from the stored priority
    tasksBeingToggled.add(taskId);
    try {
        await runSave(null, async () => {
            const task = { ...original };
            task.status = original.priority === 'high' ? 'Urgent' : 'Pending';
            await db.saveTask(task);
            await loadAppState();
            renderDashboard();
            renderTasks();
        }, 'Could not update this task');
    } finally {
        tasksBeingToggled.delete(taskId);
    }
}

/**
 * Renders the filterable Cattle Herd inventory card grid.
 */
function renderCattleHerd() {
    const container = document.getElementById('cattle-cards-grid');
    container.innerHTML = '';

    // Filter values
    const searchClearBtn = document.getElementById('btn-clear-search');
    if (searchClearBtn) searchClearBtn.hidden = document.getElementById('search-cattle').value === '';
    const searchVal = document.getElementById('search-cattle').value.toLowerCase().trim();
    const breedVal = document.getElementById('filter-breed').value;
    const genderVal = document.getElementById('filter-gender').value;
    const pregVal = document.getElementById('filter-pregnancy').value;
    const statusVal = document.getElementById('filter-status').value;
    const paddockVal = fillHerdPaddockFilter();

    const filtered = currentCattleList.filter(cow => {
        // Search matches Name, Tag, Breed
        const matchesSearch = !searchVal || 
            cow.tagId.toLowerCase().includes(searchVal) || 
            String(cow.otherId || '').toLowerCase().includes(searchVal) || 
            (cow.name && cow.name.toLowerCase().includes(searchVal)) || 
            String(cow.breed || '').toLowerCase().includes(searchVal);

        const matchesBreed = !breedVal || String(cow.breed || '').toLowerCase() === breedVal.toLowerCase();
        
        // Gender match (Heifers/Cows mapped to female, Bulls/Steers mapped to male)
        let matchesGender = true;
        if (genderVal) {
            if (genderVal === 'Calf') {
                const ageMonths = computeAgeMonths(cow.dob);
                matchesGender = cow.gender === 'Calf' || (ageMonths !== null && ageMonths <= 8);
            } else {
                matchesGender = cow.gender === genderVal;
            }
        }

        // Pregnancy match
        let matchesPregnancy = true;
        if (pregVal === 'pregnant') {
            matchesPregnancy = cow.pregnant === true;
        } else if (pregVal === 'not_pregnant') {
            matchesPregnancy = !cow.pregnant;
        }

        const matchesStatus = !statusVal || cow.status === statusVal;

        const matchesPaddock = !paddockVal || (paddockVal === HERD_NO_PADDOCK ? isUnassigned(cow) : cow.pasture === paddockVal);

        return matchesSearch && matchesBreed && matchesGender && matchesPregnancy && matchesStatus && matchesPaddock;
    });

    // What is on screen now, for "Select all shown"; a choice that is no longer shown is dropped
    herdShownTags = filtered.map(c => c.tagId);
    [...herdSelected].forEach(tag => { if (!herdShownTags.includes(tag)) herdSelected.delete(tag); });
    const countEl = document.getElementById('herd-count');
    if (countEl) countEl.textContent = filtered.length === 1 ? '1 animal' : filtered.length + ' animals';
    updateBulkBar();

    if (filtered.length === 0) {
        if (currentCattleList.length === 0) {
            container.appendChild(buildEmptyState({
                icon: 'fa-cow',
                title: 'No animals yet',
                text: 'Add your first animal, or bring in a whole herd from a spreadsheet.',
                actions: emptyHerdActions()
            }));
        } else {
            container.appendChild(buildEmptyState({
                icon: 'fa-magnifying-glass',
                title: 'No animals match',
                text: 'Nothing fits the search and filters you chose.',
                actions: [{ label: 'Clear search and filters', icon: 'fa-xmark', secondary: true, onClick: clearHerdFilters }]
            }));
        }
        return;
    }

    filtered.forEach(cow => {
        const card = document.createElement('div');
        card.className = 'cow-card';
        const held = cow.status === 'Active' ? activeWithdrawal(cow, todayLocal()) : null;
        makeActivatable(card, cowLabel(cow));
        card.innerHTML = `
            <div class="cow-image-wrapper">
                <img src="${esc(cow.image || 'assets/images/nguni_cow.png')}" class="cow-image" alt="">
                <div class="cow-tag-badge">${esc(cow.tagId)}</div>
                <div class="cow-status-badge cow-status-${esc(cow.status.toLowerCase())}">${esc(cow.status)}</div>
                ${held ? `<div class="cow-withdrawal-badge" title="${esc(held.product)}: may not be slaughtered before ${esc(niceDate(held.clearFrom))}"><i class="fa-solid fa-hourglass-half" aria-hidden="true"></i> Withdrawal, ${held.daysLeft} ${held.daysLeft === 1 ? 'day' : 'days'}</div>` : ''}
            </div>
            <div class="cow-card-content">
                <div class="cow-card-header">
                    <div>
                        <div class="cow-name">${esc(cow.name || 'Unnamed')}</div>
                        <div class="cow-breed">${esc(cow.breed)}</div>
                    </div>
                    <div class="cow-indicators">
                        ${cow.pregnant ? '<div class="indicator-badge pregnant" title="Pregnant Cow"><i class="fa-solid fa-baby-carriage"></i></div>' : ''}
                        <div class="indicator-badge" title="${esc(cow.gender)}">
                            <i class="fa-solid ${cow.gender === 'Bull' ? 'fa-mars' : cow.gender === 'Cow' || cow.gender === 'Heifer' ? 'fa-venus' : 'fa-genderless'}"></i>
                        </div>
                    </div>
                </div>
                
                <div class="cow-details-row">
                    <div class="detail-item">
                        <span class="detail-label">Location</span>
                        <span class="detail-val">${esc(getPaddockName(cow.pasture))}</span>
                    </div>
                    <div class="detail-item">
                        <span class="detail-label">Age</span>
                        <span class="detail-val">${esc(formatAgeString(cow.dob))}</span>
                    </div>
                </div>
            </div>
        `;

        if (herdSelectMode) {
            card.classList.add('is-selecting');
            card.classList.toggle('is-selected', herdSelected.has(cow.tagId));
            card.setAttribute('aria-pressed', herdSelected.has(cow.tagId) ? 'true' : 'false');
        }
        card.addEventListener('click', () => {
            if (!herdSelectMode) { openCattleDetailsModal(cow.tagId); return; }
            if (herdSelected.has(cow.tagId)) herdSelected.delete(cow.tagId); else herdSelected.add(cow.tagId);
            card.classList.toggle('is-selected', herdSelected.has(cow.tagId));
            card.setAttribute('aria-pressed', herdSelected.has(cow.tagId) ? 'true' : 'false');
            updateBulkBar();
        });
        container.appendChild(card);
    });
}

/**
 * ==================== CHOOSING SEVERAL ANIMALS (FEAT-02) ====================
 * "Select several" on the Herd screen turns a tap on a card into a tick. The bar at the
 * bottom then moves the ticked animals or logs one event for all of them. Every animal
 * gets its own history entry.
 */
const HERD_NO_PADDOCK = '__none__';
let herdSelectMode = false;
const herdSelected = new Set();
let herdShownTags = [];
let bulkActionTags = null;   // set while the move or event form is open for several animals

/** Keeps the paddock filter's options in step with the paddocks; returns the chosen value. */
function fillHerdPaddockFilter() {
    const select = document.getElementById('filter-paddock');
    if (!select) return '';
    const chosen = select.value;
    const wanted = [['', 'All Paddocks']].concat((currentPaddockList || []).map(p => [p.id, p.name]), [[HERD_NO_PADDOCK, 'No paddock yet']]);
    const have = [...select.options].map(o => o.value + '|' + o.textContent).join('\n');
    if (have !== wanted.map(w => w[0] + '|' + w[1]).join('\n')) {
        select.innerHTML = '';
        wanted.forEach(w => { const o = document.createElement('option'); o.value = w[0]; o.textContent = w[1]; select.appendChild(o); });
        select.value = wanted.some(w => w[0] === chosen) ? chosen : '';
    }
    return select.value;
}

function setHerdSelectMode(on) {
    herdSelectMode = !!on;
    if (!herdSelectMode) herdSelected.clear();
    const btn = document.getElementById('btn-herd-select');
    if (btn) {
        btn.setAttribute('aria-pressed', herdSelectMode ? 'true' : 'false');
        const label = btn.querySelector('span');
        if (label) label.textContent = herdSelectMode ? 'Stop selecting' : 'Select several';
    }
    document.body.classList.toggle('herd-selecting', herdSelectMode);
    renderCattleHerd();
}

function updateBulkBar() {
    const bar = document.getElementById('bulk-bar');
    if (!bar) return;
    bar.classList.toggle('is-hidden', !herdSelectMode);
    const n = herdSelected.size;
    document.getElementById('bulk-count').textContent = n + ' selected';
    const all = document.getElementById('btn-bulk-all');
    const allChosen = herdShownTags.length > 0 && n === herdShownTags.length;
    all.textContent = allChosen ? 'Clear selection' : 'Select all shown (' + herdShownTags.length + ')';
    all.hidden = herdShownTags.length === 0;
    document.getElementById('btn-bulk-move').disabled = n === 0;
    document.getElementById('btn-bulk-event').disabled = n === 0;
    document.getElementById('btn-bulk-status').disabled = n === 0;
    document.getElementById('btn-bulk-weigh').disabled = n === 0;
}

function animalsPhrase(n) { return n === 1 ? '1 animal' : n + ' animals'; }

function openBulkMoveModal() {
    if (herdSelected.size === 0) return;
    document.getElementById('pasture-movement-form').reset();
    document.getElementById('move-date').value = todayLocal();
    document.getElementById('move-cow-tag').value = '';
    document.getElementById('move-cow-info-text').textContent = animalsPhrase(herdSelected.size);
    document.getElementById('move-target-pasture').value = '';
    document.getElementById('move-reason').value = 'Paddock rotation';
    bulkActionTags = [...herdSelected];
    openModal('movement-form-modal');
}

function openBulkEventModal() {
    if (herdSelected.size === 0) return;
    openEventLoggerModal('');
    bulkActionTags = [...herdSelected];
    const info = document.getElementById('event-bulk-info');
    info.innerHTML = 'Logging for <strong>' + esc(animalsPhrase(bulkActionTags.length)) + '</strong>. Each one gets this entry in its history.';
    info.hidden = false;
    updateEventFields();
}

/**
 * Saves the same change to several animals, one after the other. `change(cow)` edits a
 * copy and returns false to leave that animal alone. Returns { done, skipped, failed }
 * or null when nothing could be started (offline, or already saving).
 */
async function saveForSeveral(form, tags, change, errorLabel) {
    const result = { done: 0, skipped: 0, failed: [] };
    if (db.mode === 'supabase' && (db.readOnly || navigator.onLine === false)) {
        const pairs = [];
        tags.forEach(tag => {
            const found = currentCattleList.find(c => c.tagId === tag);
            const cow = found && cloneRecord(found);
            if (found && change(cow) !== false) pairs.push([found, cow]);
        });
        if (keepForLater(pairs)) return { done: pairs.length, skipped: tags.length - pairs.length, failed: [], kept: true };
    }
    const ok = await runSave(form, async () => {
        for (const tag of tags) {
            const found = currentCattleList.find(c => c.tagId === tag);
            if (!found) { result.skipped++; continue; }
            const cow = cloneRecord(found);
            cow.history = cow.history || [];
            if (change(cow) === false) { result.skipped++; continue; }
            try {
                await db.saveCow(cow);
                result.done++;
            } catch (err) {
                if (keepForLater([[found, cow]], err)) { result.done++; result.kept = true; continue; }
                console.error(errorLabel, tag, err);
                result.failed.push(tag);
                // Nothing will get through without a connection: stop instead of failing one by one
                if (navigator.onLine === false || db.readOnly === true) throw err;
            }
        }
        await loadAppState();
    }, errorLabel);
    if (!ok && result.done === 0 && result.failed.length === 0) return null;
    return result;
}

/** Tells the farmer what a change to several animals did, and tidies up when it all worked. */
function finishBulk(result, doneText, modalId, skippedText) {
    if (!result) return;
    const parts = [];
    if (result.done > 0) parts.push(doneText(result.done));
    if (result.skipped > 0) parts.push(skippedText ? skippedText(result.skipped) : animalsPhrase(result.skipped) + ' left as ' + (result.skipped === 1 ? 'it was' : 'they were') + '.');
    if (result.failed.length > 0) parts.push('Could not save ' + result.failed.join(', ') + '. Try those again.');
    if (parts.length === 0) parts.push('Nothing needed changing.');
    // Kept on the device: that message was already shown, and "recorded" would say too much
    if (!result.kept || result.failed.length > 0) showToast(parts.join(' '), result.failed.length > 0 ? 'error' : 'success');
    bulkActionTags = null;
    closeModal(modalId);
    if (result.failed.length === 0) {
        setHerdSelectMode(false);
    } else {
        herdSelected.clear();
        result.failed.forEach(tag => herdSelected.add(tag));
        renderCattleHerd();
    }
    renderDashboard();
    renderPasturesView();
}

/** Adds one history entry to an animal and applies what a pregnancy entry means. */
function applyEventToCow(cow, event, outcome) {
    cow.history = cow.history || [];
    if (outcome) {
        const outcomeText = { confirmed: 'Confirmed pregnant', open: 'Open (not pregnant)', calved: 'Calved' }[outcome];
        if (outcomeText && !event.description.toLowerCase().includes(outcomeText.toLowerCase())) {
            event.description = `${event.description} Result: ${outcomeText}.`;
        }
    }
    cow.history.push(event);
    if ((outcome === 'calved' || (event.details && event.details.calving)) && cow.gender === 'Heifer') cow.gender = 'Cow';   // she has calved
    if (outcome === 'confirmed') {
        cow.pregnant = true;
    } else if (outcome === 'open' || outcome === 'calved') {
        cow.pregnant = false;
        cow.expectedCalvingDate = null;
    } else if (event.type === 'Pregnancy') {
        const text = event.description.toLowerCase();
        const negated = /\b(not|un-?confirmed|negative|open|empty|no)\b/.test(text);
        if (!negated && (text.includes('confirmed pregnant') || text.includes('inseminated'))) {
            cow.pregnant = true;
        } else if (text.includes('calved') || text.includes('gave birth')) {
            cow.pregnant = false;
            cow.expectedCalvingDate = null;
        }
    }
}

/**
 * ==================== DEATHS AND LOSSES (FEAT-09) ====================
 * When the status changes to Deceased or Missing the form asks when and why, and the
 * answer goes into the animal's history. Head counts only ever count Active animals;
 * the others stay in the herd list (Status filter) and in pedigrees.
 */
const LEAVE_REASONS = {
    Deceased: ['Unknown', 'Illness or disease', 'Calving difficulty', 'Stillborn or died as a young calf', 'Predator', 'Snake bite', 'Lightning', 'Poisonous plant', 'Tick-borne disease', 'Drought or poor condition', 'Accident or injury', 'Old age', 'Slaughtered for own use', 'Other'],
    Missing: ['Unknown', 'Strayed', 'Theft suspected', 'Other']
};

/** Shows the sale fields for Sold, and the date and reason fields when an animal has just died or gone missing. */
function updateStatusFields() {
    const form = document.getElementById('cattle-add-edit-form');
    const status = document.getElementById('form-status').value;
    document.querySelectorAll('.form-sale-group').forEach(f => f.classList.toggle('is-hidden', status !== 'Sold'));
    setWithdrawalSaleNote(document.querySelector('.form-sale-group'), 'form-withdrawal-note',
        status === 'Sold' && form.dataset.originalStatus !== 'Sold' && form.dataset.editingTag ? [form.dataset.editingTag] : []);
    const asking = !!LEAVE_REASONS[status] && status !== (form.dataset.originalStatus || '');
    document.querySelectorAll('.form-leave-group').forEach(f => f.classList.toggle('is-hidden', !asking));
    if (!asking) return;
    document.getElementById('form-leave-date-label').textContent = status === 'Deceased' ? 'Date of death' : 'Date last seen';
    document.getElementById('form-leave-reason-label').textContent = status === 'Deceased' ? 'Cause' : 'What happened';
    const select = document.getElementById('form-leave-reason');
    if (select.dataset.forStatus !== status) {
        select.innerHTML = '';
        LEAVE_REASONS[status].forEach(r => { const o = document.createElement('option'); o.value = r; o.textContent = r; select.appendChild(o); });
        select.dataset.forStatus = status;
    }
    const dateField = document.getElementById('form-leave-date');
    if (!dateField.value) dateField.value = todayLocal();
}

/** The history entry for a change of status, or null when the status did not change. */
function statusChangeEntry(previous, cow, details) {
    if (cow.status === previous) return null;
    details = details || {
        reason: document.getElementById('form-leave-reason').value,
        note: document.getElementById('form-leave-note').value,
        date: document.getElementById('form-leave-date').value
    };
    const sentence = t => (/[.!?]$/.test(t) ? t : t + '.');
    if (LEAVE_REASONS[cow.status]) {
        const reason = details.reason || 'Unknown';
        const note = String(details.note || '').trim();
        const date = details.date || todayLocal();
        const text = (cow.status === 'Deceased' ? 'Died. Cause: ' : 'Went missing. What happened: ') + reason + '.' + (note ? ' ' + sentence(note) : '');
        return newHistoryEntry(date, 'General', text, currentPerformer());
    }
    if (cow.status === 'Sold') {
        const text = 'Sold' + (cow.buyer ? ' to ' + cow.buyer : '') + (cow.salePrice > 0 ? ' for ' + formatCurrencyZAR(cow.salePrice) : '') + '.';
        return newHistoryEntry(cow.saleDate || todayLocal(), 'Financial', text, currentPerformer());
    }
    if (cow.status === 'Active' && previous) {
        return newHistoryEntry(todayLocal(), 'General', 'Back in the herd (was ' + previous.toLowerCase() + ').', currentPerformer());
    }
    return null;
}

/** Change of status for the ticked animals: shows the fields that fit the chosen status. */
function updateBulkStatusFields() {
    const status = document.getElementById('bulk-status-value').value;
    const leaving = !!LEAVE_REASONS[status];
    document.querySelectorAll('.bulk-sale-group').forEach(f => f.classList.toggle('is-hidden', status !== 'Sold'));
    setWithdrawalSaleNote(document.querySelector('.bulk-sale-group'), 'bulk-withdrawal-note', status === 'Sold' ? (bulkActionTags || []) : []);
    document.querySelectorAll('.bulk-leave-group').forEach(f => f.classList.toggle('is-hidden', !leaving));
    document.getElementById('bulk-status-date-group').classList.toggle('is-hidden', status === 'Active');
    document.getElementById('bulk-status-date-label').textContent = status === 'Sold' ? 'Sale Date' : status === 'Deceased' ? 'Date of death' : 'Date last seen';
    if (leaving) {
        document.getElementById('bulk-status-reason-label').textContent = status === 'Deceased' ? 'Cause' : 'What happened';
        const select = document.getElementById('bulk-status-reason');
        if (select.dataset.forStatus !== status) {
            select.innerHTML = '';
            LEAVE_REASONS[status].forEach(r => { const o = document.createElement('option'); o.value = r; o.textContent = r; select.appendChild(o); });
            select.dataset.forStatus = status;
        }
    }
}

function openBulkStatusModal() {
    if (herdSelected.size === 0) return;
    document.getElementById('bulk-status-form').reset();
    bulkActionTags = [...herdSelected];
    document.getElementById('bulk-status-info').textContent = animalsPhrase(bulkActionTags.length);
    document.getElementById('bulk-status-date').value = todayLocal();
    updateBulkStatusFields();
    openModal('bulk-status-modal');
}

async function submitBulkStatus() {
    const form = document.getElementById('bulk-status-form');
    const tags = bulkActionTags || [];
    const status = document.getElementById('bulk-status-value').value;
    const date = document.getElementById('bulk-status-date').value || todayLocal();
    const price = Number(document.getElementById('bulk-status-price').value) || 0;
    const buyer = document.getElementById('bulk-status-buyer').value.trim();
    const details = { date, reason: document.getElementById('bulk-status-reason').value, note: document.getElementById('bulk-status-note').value };

    const result = await saveForSeveral(form, tags, (cow) => {
        const previous = cow.status;
        if (previous === status) return false;   // already has this status
        cow.status = status;
        if (status === 'Sold') {
            cow.saleDate = date;
            cow.salePrice = price > 0 ? price : null;
            cow.buyer = buyer || null;
        } else {
            cow.saleDate = null; cow.salePrice = null; cow.buyer = null;
        }
        if (LEAVE_REASONS[status]) { cow.pregnant = false; cow.expectedCalvingDate = null; cow.inseminationMethod = null; }
        const entry = statusChangeEntry(previous, cow, details);
        if (entry) cow.history.push(entry);
    }, 'Could not change the status');
    const word = { Sold: 'sold', Deceased: 'deceased', Missing: 'missing', Active: 'active' }[status];
    finishBulk(result, n => 'Marked ' + animalsPhrase(n) + ' as ' + word + '.', 'bulk-status-modal',
        n => animalsPhrase(n) + (n === 1 ? ' was' : ' were') + ' already ' + word + '.');
}

/**
 * Helper to style paddock polygon colors based on landscape category
 */
function getCategoryColor(category) {
    switch (category) {
        case 'Homestead': return '#d4af37'; // gold
        case 'Riverine': return '#00b4d8'; // blue
        case 'Ridge': return '#8fa89b'; // sage/gray
        case 'Wooded': return '#52b788'; // forest green
        case 'Grassland': return '#f77f00'; // warm orange
        default: return '#70e000';
    }
}

/**
 * Renders the detailed GIS Pastures Satellite Map and overlays.
 */
async function renderPasturesView() {
    const mapContainer = document.getElementById('farm-gis-map');
    if (!mapContainer) return;
    
    // Clear any previous polygon layers
    for (const pid in paddockPolygons) {
        if (paddockPolygons[pid]) {
            paddockPolygons[pid].remove();
        }
    }
    paddockPolygons = {};

    // 1. Initialize Map once if not already done
    let mapIsNew = false;
    if (!farmMap) {
        mapIsNew = true;
        // Create the map right away (before any await) so two overlapping calls
        // can never both create it. It is centred on the farm further down.
        farmMap = L.map('farm-gis-map', {
            zoomControl: false
        }).setView([-29, 24], 5);

        L.control.zoom({
            position: 'topleft'
        }).addTo(farmMap);

        // Esri high-res satellite tile server (free & zero-dependency)
        farmMapTiles = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
            maxZoom: 19,
            attribution: 'Tiles &copy; Esri &mdash; Source: Esri, i-cubed, USDA, USGS, AEX, GeoEye, Getmapping, Aerogrid, IGN, IGP, UPR-EGP, and the GIS User Community'
        }).addTo(farmMap);
        bindFarmMapControls();

        // On a phone an open pop-up would sit on top of the map buttons, so they step aside
        farmMap.on('popupopen popupclose', (ev) => {
            const bar = document.querySelector('.map-toolbar');
            if (bar) bar.classList.toggle('is-behind-popup', ev.type === 'popupopen');
            farmMap.getContainer().classList.toggle('has-popup', ev.type === 'popupopen');
        });
        farmMap.on('zoomend moveend', updatePaddockLabels);

        // Bind map clicks for drawing coordinates
        farmMap.on('click', (e) => {
            if (drawingMode) {
                addPointToDrawing(e.latlng);
            }
        });
    }

    if (mapIsNew) {
        // Centre on this farm's paddocks or saved location, else all of South Africa
        try {
            const startView = await getDefaultMapView();
            farmMap.setView(startView.center, startView.zoom);
        } catch (err) {
            console.warn('Could not centre the map on the farm:', err);
        }
    }

    // 2. Draw all paddock polygons on the Leaflet map
    const activeCattle = currentCattleList.filter(c => c.status === 'Active');
    
    currentPaddockList.forEach(paddock => {
        if (paddock.coordinates && paddock.coordinates.length > 0) {
            const color = getCategoryColor(paddock.category);
            const polygon = L.polygon(paddock.coordinates, {
                color: color,
                fillColor: color,
                fillOpacity: 0.25,
                weight: 2
            }).addTo(farmMap);

            const paddockCattle = activeCattle.filter(c => c.pasture === paddock.id);
            const count = paddockCattle.length;

            // Permanent text tooltips showing pasture names
            polygon.bindTooltip(`<strong>${esc(paddock.name)}</strong>`, {
                permanent: true,
                direction: 'center',
                className: 'leaflet-tooltip'
            });

            // Interactive popup with the paddock details
            let popupHTML = `<h4>${esc(paddock.name)}</h4>`;
            popupHTML += `<p style="margin: 0.2rem 0;"><strong>Veld type:</strong> ${esc(paddock.type)}</p>`;
            popupHTML += `<p style="margin: 0.2rem 0;"><strong>Hectares:</strong> ${esc(paddock.size)}</p>`;
            popupHTML += `<p style="margin: 0.2rem 0;"><strong>Headcount:</strong> ${count} active stock</p>`;
            const popupGrazing = grazingFor(paddock.id);
            if (popupGrazing && popupGrazing.state !== 'unknown') popupHTML += `<p style="margin: 0.2rem 0;"><strong>Grazing:</strong> ${esc(grazingLine(popupGrazing))}</p>`;
            if (count > 0) {
                popupHTML += `<div style="border-top: 1px dashed var(--border-color); padding-top: 0.5rem; margin-top: 0.5rem; max-height: 120px; overflow-y: auto;">`;
                paddockCattle.forEach(cow => {
                    popupHTML += `
                        <div style="display: flex; align-items: center; gap: 0.5rem; margin-bottom: 0.4rem; cursor: pointer;" data-tag="${esc(cow.tagId)}" data-action="open-cattle">
                            <img src="${esc(cow.image || 'assets/images/nguni_cow.png')}" style="width: 24px; height: 24px; border-radius: 50%; object-fit: cover;" alt=""/>
                            <strong style="color: var(--gold);">${esc(cow.tagId)}</strong> - ${esc(cow.name || 'Unnamed')}
                        </div>
                    `;
                });
                popupHTML += `</div>`;
            } else {
                popupHTML += `<p style="font-style: italic; color: var(--text-muted); margin: 0.5rem 0 0 0;">No stock currently grazing here.</p>`;
            }

            // Leaflet stops click bubbling at the popup, so listen on the popup content itself.
            const popupEl = document.createElement('div');
            popupEl.innerHTML = popupHTML;
            popupEl.addEventListener('click', (ev) => handleDataAction(ev, popupEl));
            polygon.bindPopup(popupEl, {
                maxWidth: 240
            });

            polygon.on('click', () => {
                if (drawingMode) return;
                
                // Set active select visual class on list cards
                document.querySelectorAll('#map-pasture-grid .paddock-cell').forEach(c => c.classList.remove('selected'));
                const cardEl = document.querySelector(`#map-pasture-grid .paddock-cell[data-id="${CSS.escape(paddock.id)}"]`);
                if (cardEl) cardEl.classList.add('selected');

                selectedPaddockId = paddock.id;
                renderPaddockDetailsPanel(paddock, paddockCattle);
                farmMap.panTo(polygon.getBounds().getCenter());
            });

            paddockPolygons[paddock.id] = polygon;
        }
    });

    updatePaddockLabels();

    // 3. Populate Paddock Directory List below the map
    const grid = document.getElementById('map-pasture-grid');
    if (grid) {
        grid.innerHTML = '';
        if (currentPaddockList.length === 0) {
            grid.appendChild(buildEmptyState({
                icon: 'fa-draw-polygon',
                title: 'No paddocks yet',
                text: 'Add a paddock, then draw its boundary on the map.',
                small: true,
                actions: [{ label: 'Add a paddock', icon: 'fa-plus', onClick: () => openPaddockFormModal() }]
            }));
        }
        currentPaddockList.forEach(paddock => {
            const paddockCattle = activeCattle.filter(c => c.pasture === paddock.id);
            const count = paddockCattle.length;

            const cell = document.createElement('div');
            cell.className = `paddock-cell category-${(paddock.category || 'Grassland').toLowerCase()}`;
            cell.dataset.id = paddock.id;
            makeActivatable(cell);

            if (selectedPaddockId === paddock.id) {
                cell.classList.add('selected');
            }

            // Build mini scrollable thumbnails of cows currently in this paddock
            let thumbsHTML = '';
            if (count > 0) {
                thumbsHTML = '<div class="paddock-thumbs-scroll">';
                const paddockCows = paddockCattle;
                paddockCows.slice(0, 5).forEach(cow => {
                    thumbsHTML += `<button type="button" class="mini-thumb-btn" aria-label="View photo of ${esc(cow.tagId)}${cow.name ? ' (' + esc(cow.name) + ')' : ''}" data-tag="${esc(cow.tagId)}" data-action="open-cattle-thumb"><img src="${esc(cow.image || 'assets/images/nguni_cow.png')}" class="paddock-mini-thumb" alt="" title="${esc(cow.tagId)} - ${esc(cow.name || 'Unnamed')}"></button>`;
                });
                if (count > 5) {
                    thumbsHTML += `<span style="font-size: 0.6rem; color: var(--text-muted); align-self: center; margin-left: 0.15rem;">+${count - 5}</span>`;
                }
                thumbsHTML += '</div>';
            }

            // Boundary drawn check badge for clear UX guidance
            const hasCoords = paddock.coordinates && paddock.coordinates.length > 0;
            const coordStatusHTML = hasCoords 
                ? `<span style="color: var(--success); font-size: 0.75rem; font-weight: 500; display: inline-flex; align-items: center; gap: 0.25rem; margin-top: 0.2rem;"><i class="fa-solid fa-square-check"></i> GPS Boundary Saved</span>`
                : `<span style="color: var(--warning); font-size: 0.75rem; font-weight: 500; display: inline-flex; align-items: center; gap: 0.25rem; margin-top: 0.2rem;"><i class="fa-solid fa-draw-polygon"></i> Boundary needed</span>`;

            cell.innerHTML = `
                <div class="paddock-icon"><i class="fa-solid ${getPaddockIcon(paddock.category)}"></i></div>
                <div>
                    <div class="paddock-name">${esc(paddock.name)}</div>
                    <div class="paddock-type">${esc(paddock.type)} • ${esc(paddock.size)}</div>
                    <div style="margin-bottom: 0.25rem;">${coordStatusHTML}</div>
                    ${grazingBadgeHTML(grazingFor(paddock.id))}
                    ${thumbsHTML}
                </div>
                <div class="paddock-count">${count} <span style="font-size: 0.75rem; font-weight: normal; color: var(--text-muted);">head</span></div>
            `;
            bindThumbButtons(cell);

            cell.addEventListener('click', () => {
                document.querySelectorAll('#map-pasture-grid .paddock-cell').forEach(c => c.classList.remove('selected'));
                cell.classList.add('selected');
                
                selectedPaddockId = paddock.id;
                renderPaddockDetailsPanel(paddock, paddockCattle);
                
                // Sync visual centering & zoom on map if boundaries exist
                if (paddockPolygons[paddock.id]) {
                    const poly = paddockPolygons[paddock.id];
                    farmMap.panTo(poly.getBounds().getCenter());
                    poly.openPopup();
                } else {
                    // Fallback centering for paddocks without map points defined yet
                    recentreFarmMap();
                }
            });

            grid.appendChild(cell);
        });

        const mapUnassigned = activeCattle.filter(isUnassigned);
        if (mapUnassigned.length > 0) {
            const uCell = buildUnassignedCell(mapUnassigned, cell => {
                document.querySelectorAll('#map-pasture-grid .paddock-cell').forEach(c => c.classList.remove('selected'));
                cell.classList.add('selected');
                selectedPaddockId = null;
                renderPaddockDetailsPanel(UNASSIGNED_PADDOCK, mapUnassigned);
            });
            grid.appendChild(uCell);
        }
    }

    // If a paddock was previously selected, refresh its details panel automatically
    if (selectedPaddockId) {
        const selPaddock = currentPaddockList.find(p => p.id === selectedPaddockId);
        if (selPaddock) {
            const selCattle = activeCattle.filter(c => c.pasture === selectedPaddockId);
            renderPaddockDetailsPanel(selPaddock, selCattle);
        }
    }
}

/**
 * Populates the detailed pasture animals sub-sheet.
 */
function renderPaddockDetailsPanel(paddock, paddockCattle) {
    const panel = document.getElementById('pasture-details-panel');
    const name = document.getElementById('paddock-detail-name');
    const meta = document.getElementById('paddock-detail-meta');
    const desc = document.getElementById('paddock-detail-desc');
    const list = document.getElementById('paddock-cows-list');

    name.textContent = paddock.name;
    const grazing = paddock.unassigned ? null : grazingFor(paddock.id);
    meta.textContent = paddock.unassigned ? 'No paddock yet' : `${paddock.size} | ${paddock.type}${grazing && grazing.state !== 'unknown' ? ' | ' + grazingLine(grazing) : ''}`;
    desc.textContent = paddock.unassigned ? 'These animals are not in a paddock. Open an animal and use Move to put it in one.' : paddock.description;
    list.innerHTML = '';
    ['btn-edit-paddock-shortcut', 'btn-delete-paddock-shortcut'].forEach(id => {
        const b = document.getElementById(id);
        if (b) b.hidden = !!paddock.unassigned;
    });

    if (paddockCattle.length === 0) {
        list.innerHTML = `<div class="pasture-desc">No cattle currently grazing here. Select another paddock.</div>`;
    } else {
        paddockCattle.forEach(cow => {
            const pill = document.createElement('div');
            pill.className = 'pasture-cow-pill';
            makeActivatable(pill, cowLabel(cow));
            pill.innerHTML = `
                <img src="${esc(cow.image || 'assets/images/nguni_cow.png')}" class="pasture-cow-thumb" alt="">
                <div class="pasture-cow-info">
                    <span class="pasture-cow-tag">${esc(cow.tagId)}</span>
                    <span class="pasture-cow-name">${esc(cow.name || 'Unnamed')}</span>
                </div>
            `;
            pill.addEventListener('click', () => openCattleDetailsModal(cow.tagId));
            list.appendChild(pill);
        });
    }

    panel.hidden = false;
}

/**
 * Renders full task list with priority filters.
 */
function renderTasks() {
    const listContainer = document.getElementById('full-task-list');
    listContainer.innerHTML = '';

    const filterBtn = document.querySelector('.filter-task-btn.active');
    const filter = filterBtn ? filterBtn.dataset.filter : 'All';

    const filteredTasks = currentTaskList.filter(task => {
        if (filter === 'All') return true;
        if (filter === 'Completed') return task.status === 'Completed';
        if (filter === 'Pending') return task.status === 'Pending';
        if (filter === 'Urgent') return task.status === 'Urgent';
        return true;
    });

    if (filteredTasks.length === 0) {
        listContainer.appendChild(buildEmptyState(currentTaskList.length === 0
            ? {
                icon: 'fa-calendar-check',
                title: 'No tasks yet',
                text: 'Add jobs such as vaccinations, dipping and weighing so you do not forget them.',
                actions: [{ label: 'Add your first task', icon: 'fa-plus', onClick: () => openTaskFormModal() }]
            }
            : {
                icon: 'fa-filter',
                title: 'No tasks in this group',
                text: 'Choose "All Tasks" to see everything.',
                actions: [{ label: 'Show all tasks', secondary: true, onClick: () => {
                    document.querySelectorAll('.filter-task-btn').forEach(b => {
                        const on = b.dataset.filter === 'All';
                        b.classList.toggle('active', on);
                        b.setAttribute('aria-pressed', on ? 'true' : 'false');
                    });
                    renderTasks();
                } }]
            }));
        return;
    }

    filteredTasks.forEach(task => {
        const item = document.createElement('div');
        item.className = `task-item ${task.status.toLowerCase()}`;
        item.innerHTML = `
            <div style="display: flex; gap: 1rem; align-items: center; width: 100%;">
                <div class="task-checkbox ${esc(task.status === 'Completed' ? 'checked' : '')}" role="checkbox" tabindex="0" aria-checked="${task.status === 'Completed' ? 'true' : 'false'}" aria-label="${esc(task.status === 'Completed' ? 'Completed' : 'Mark done')}: ${esc(task.title)}" data-id="${esc(task.id)}"></div>
                <div class="task-content" style="flex-grow: 1;">
                    <div class="task-title" style="font-size: 1.1rem;">${esc(task.title)}</div>
                    <div class="task-meta" style="margin-top: 0.15rem;">
                        <span style="color: var(--gold); font-weight: 600;">Category:</span> ${esc(task.category)} &nbsp;•&nbsp; 
                        <span style="color: var(--gold); font-weight: 600;">Due:</span> ${esc(task.dueDate)} &nbsp;•&nbsp; 
                        <span style="color: var(--gold); font-weight: 600;">Target:</span> ${esc(task.targetCattle)}
                    </div>
                    <p style="font-size: 0.85rem; color: var(--text-muted); margin-top: 0.35rem; line-height: 1.3;">${esc(task.description || '')}</p>
                </div>
                <div style="display: flex; gap: 0.5rem;">
                    <button type="button" class="btn btn-secondary btn-sm edit-task-btn" data-id="${esc(task.id)}" aria-label="Edit task: ${esc(task.title)}" style="padding: 0.4rem 0.6rem;"><i class="fa-solid fa-pen" aria-hidden="true"></i></button>
                    <button type="button" class="btn btn-secondary btn-sm delete-task-btn" data-id="${esc(task.id)}" aria-label="Delete task: ${esc(task.title)}" style="padding: 0.4rem 0.6rem; color: var(--danger-text); border-color: rgba(217, 4, 41, 0.2);"><i class="fa-solid fa-trash" aria-hidden="true"></i></button>
                </div>
            </div>
        `;

        // Checkbox click
        item.querySelector('.task-checkbox').addEventListener('click', async (e) => {
            e.stopPropagation();
            await toggleTaskComplete(task.id);
        });

        // Edit button click
        item.querySelector('.edit-task-btn').addEventListener('click', (e) => {
            e.stopPropagation();
            openTaskFormModal(task.id);
        });

        // Delete button click (held back for a few seconds, with Undo)
        item.querySelector('.delete-task-btn').addEventListener('click', (e) => {
            e.stopPropagation();
            if (!canChangeNow()) return;
            startUndoable({
                key: 'task-del:' + task.id,
                message: `Deleted task: ${task.title}.`,
                hide: () => pendingDeletes.tasks.add(task.id),
                unhide: () => pendingDeletes.tasks.delete(task.id),
                error: 'Could not delete this task',
                commit: () => db.deleteTask(task.id)
            });
        });

        listContainer.appendChild(item);
    });
}

/**
 * Filter bindings (search inputs, task buttons).
 */
function bindFiltering() {
    // Cattle Inventory Filter events
    const searchBox = document.getElementById('search-cattle');
    const searchClear = document.getElementById('btn-clear-search');
    searchBox.addEventListener('input', () => {
        if (searchClear) searchClear.hidden = searchBox.value === '';
        renderCattleHerd();
    });
    if (searchClear) {
        searchClear.addEventListener('click', () => {
            searchBox.value = '';
            searchClear.hidden = true;
            renderCattleHerd();
            searchBox.focus();
        });
    }
    document.getElementById('filter-paddock').addEventListener('change', renderCattleHerd);
    document.getElementById('filter-breed').addEventListener('change', renderCattleHerd);
    document.getElementById('filter-gender').addEventListener('change', renderCattleHerd);
    document.getElementById('filter-pregnancy').addEventListener('change', renderCattleHerd);
    document.getElementById('filter-status').addEventListener('change', renderCattleHerd);

    // Task view filter tabs buttons
    const filterBtns = document.querySelectorAll('.filter-task-btn');
    filterBtns.forEach(b => b.setAttribute('aria-pressed', b.classList.contains('active') ? 'true' : 'false'));
    filterBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            filterBtns.forEach(b => { b.classList.remove('active'); b.setAttribute('aria-pressed', 'false'); });
            btn.classList.add('active');
            btn.setAttribute('aria-pressed', 'true');
            renderTasks();
        });
    });
}

/**
 * Pre-populates the Parent and Pasture selector dropdowns in Forms.
 */
function populateFormSelectors() {
    const paddockSelect = document.getElementById('form-pasture');
    const movePastureSelect = document.getElementById('move-target-pasture');
    const damSelect = document.getElementById('form-dam');
    const sireSelect = document.getElementById('form-sire');

    paddockSelect.innerHTML = '<option value="">No paddock yet</option>';
    movePastureSelect.innerHTML = '<option value="">Choose a paddock</option>';
    [...currentPaddockList].sort((a, b) => String(a.name).localeCompare(String(b.name))).forEach(p => {
        paddockSelect.innerHTML += `<option value="${esc(p.id)}">${esc(p.name)}</option>`;
        movePastureSelect.innerHTML += `<option value="${esc(p.id)}">${esc(p.name)}</option>`;
    });

    // Task target: "All Active" plus the ear tags of the active herd
    const targetSelect = document.getElementById('task-cattle-field');
    if (targetSelect) {
        const keep = targetSelect.value;
        targetSelect.innerHTML = '<option value="All Active">All Active</option>';
        currentCattleList.filter(c => c.status === 'Active').forEach(c => {
            targetSelect.innerHTML += `<option value="${esc(c.tagId)}">${esc(c.tagId)}${c.name ? ' - ' + esc(c.name) : ''}</option>`;
        });
        if (keep) { ensureSelectOption(targetSelect, keep, keep); targetSelect.value = keep; }
    }

    damSelect.innerHTML = '<option value="">Unknown / None</option>';
    sireSelect.innerHTML = '<option value="">Unknown / None</option>';

    // Filter dams (female Cows/Heifers) and sires (male Bulls)
    currentCattleList.forEach(c => {
        if (c.gender === 'Cow' || c.gender === 'Heifer') {
            damSelect.innerHTML += `<option value="${esc(c.tagId)}">${esc(c.tagId)} - ${esc(c.name || 'Unnamed')}</option>`;
        } else if (c.gender === 'Bull') {
            sireSelect.innerHTML += `<option value="${esc(c.tagId)}">${esc(c.tagId)} - ${esc(c.name || 'Unnamed')}</option>`;
        }
    });
}

/**
 * Form Submit Handlers (Cattle adding/editing, Vet logging, Task creating).
 */
function bindFormHandlers() {
    const cowForm = document.getElementById('cattle-add-edit-form');
    const eventForm = document.getElementById('timeline-event-form');
    const taskForm = document.getElementById('task-add-edit-form');
    const movementForm = document.getElementById('pasture-movement-form');

    // The pregnancy result choice only makes sense for a pregnancy check
    ['event-type', 'event-preg-outcome', 'event-calf-result', 'event-date'].forEach(id =>
        document.getElementById(id).addEventListener('change', updateEventFields));
    ['event-product', 'event-withdrawal'].forEach(id =>
        document.getElementById(id).addEventListener('input', updateEventFields));

    // 1. Cattle Profile Add/Edit Submit
    cowForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        clearFormError(cowForm);

        const tagId = normaliseTag(document.getElementById('form-tag-id').value);
        const originalTag = cowForm.dataset.editingTag;

        if (!tagId) {
            showFormError(cowForm, 'Please enter an ear tag.', document.getElementById('form-tag-id'));
            return;
        }

        // An animal with this tag that is waiting to be deleted is deleted now, so the tag is free
        if (pendingDeletes.cattle.has(tagId)) await flushPendingOp('cow-del:' + tagId);

        // Validation: Unique tag ID checking (new animals, and renamed ones)
        if ((!originalTag || tagId !== originalTag) && currentCattleList.some(c => c.tagId === tagId)) {
            showFormError(cowForm, `Cattle record with Tag ID "${tagId}" already exists! Please use a unique ear tag.`, document.getElementById('form-tag-id'));
            return;
        }

        // Get file/photo preview source
        const photoPreviewBox = document.getElementById('form-photo-preview');
        const imgStyle = photoPreviewBox.style.backgroundImage;
        let base64Image = null;
        if (imgStyle && imgStyle.includes('data:image')) {
            base64Image = imgStyle.replace(/^url\(["']?/, '').replace(/["']?\)$/, '');
        } else if (originalTag && photoPreviewBox.dataset.removed !== '1') {
            const originalCow = currentCattleList.find(c => c.tagId === originalTag);
            if (originalCow) base64Image = originalCow.image;
        }

        const isPregChecked = document.getElementById('form-pregnant').checked;
        let chosenBreed = document.getElementById('form-breed').value;
        if (chosenBreed === 'Other') {
            chosenBreed = document.getElementById('form-breed-other').value.trim();
            if (!chosenBreed) {
                showFormError(cowForm, 'Please type the breed, or pick one from the list.', document.getElementById('form-breed-other'));
                return;
            }
        }
        const newCow = {
            tagId: tagId,
            otherId: normaliseTag(document.getElementById('form-other-id').value),
            name: document.getElementById('form-name').value.trim(),
            breed: chosenBreed,
            gender: document.getElementById('form-gender').value,
            dob: document.getElementById('form-dob').value,
            status: document.getElementById('form-status').value,
            pasture: document.getElementById('form-pasture').value || '',
            pregnant: isPregChecked,
            expectedCalvingDate: isPregChecked ? document.getElementById('form-calving-date').value : null,
            inseminationMethod: isPregChecked ? document.getElementById('form-insemination').value : null,
            purchaseDate: document.getElementById('form-purchase-date').value || null,
            purchasePrice: Number(document.getElementById('form-purchase-price').value) || 0,
            supplier: document.getElementById('form-supplier').value.trim() || null,
            saleDate: document.getElementById('form-status').value === 'Sold' ? document.getElementById('form-sale-date').value : null,
            salePrice: document.getElementById('form-status').value === 'Sold' ? Number(document.getElementById('form-sale-price').value) : null,
            buyer: document.getElementById('form-status').value === 'Sold' ? document.getElementById('form-buyer').value.trim() : null,
            dam: document.getElementById('form-dam').value || '',
            sire: document.getElementById('form-sire').value || '',
            image: base64Image,
            // Version this edit started from; the cloud refuses to overwrite a newer one (BUG-04).
            updatedAt: originalTag ? ((currentCattleList.find(c => c.tagId === originalTag) || {}).updatedAt || null) : null,
            history: originalTag ? [...(currentCattleList.find(c => c.tagId === originalTag).history || [])] : [
                newHistoryEntry(todayLocal(), (Number(document.getElementById('form-purchase-price').value) > 0 || document.getElementById('form-purchase-date').value) ? 'Financial' : 'General', 'Cattle profile initial registration.', '')
            ]
        };

        // A change of status (died, went missing, sold, back in the herd) goes into the history
        const previousStatus = originalTag ? ((currentCattleList.find(c => c.tagId === originalTag) || {}).status || '') : 'Active';
        if (LEAVE_REASONS[newCow.status]) { newCow.pregnant = false; newCow.expectedCalvingDate = null; newCow.inseminationMethod = null; }
        const statusEntry = statusChangeEntry(previousStatus, newCow);
        if (statusEntry) newCow.history.push(statusEntry);

        // A paddock chosen or changed in this form is a move too, so the grazing days stay right
        const previousPasture = originalTag ? ((currentCattleList.find(c => c.tagId === originalTag) || {}).pasture || '') : '';
        if (newCow.status === 'Active' && (newCow.pasture || '') !== previousPasture) {
            newCow.history.push(newHistoryEntry(todayLocal(), 'Move',
                originalTag ? `Relocated from ${getPaddockName(previousPasture)} to ${getPaddockName(newCow.pasture)}. Reason: Changed on the animal's record.`
                    : `Placed in ${getPaddockName(newCow.pasture)}.`,
                currentPerformer(), { from: previousPasture, to: newCow.pasture || '' }));
        }

        const saved = await runSave(cowForm, async () => {
            // A tag change is one rename (the row, its history and photo stay
            // together), never delete-then-save.
            if (originalTag && originalTag !== tagId) {
                const renamed = await db.renameCow(originalTag, tagId, newCow.updatedAt);
                if (typeof renamed === 'string') newCow.updatedAt = renamed;
                await db.replaceTagReferences(originalTag, tagId, tagId);
            }
            await db.saveCow(newCow);
            await loadAppState();
        }, 'Could not save this animal');
        if (!saved) return;

        // Hide Modal
        closeModal('cow-form-modal');

        // Refresh views
        renderCattleHerd();
        renderDashboard();
        renderPasturesView();
        renderTasks();

        showToast(`Cattle "${tagId}" saved successfully.`, 'success');
    });

    // 2. Timeline Vet/Health Event logging submit
    eventForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        
        clearFormError(eventForm);
        const built = buildEventFromForm();
        if (built.error) { showFormError(eventForm, built.error, built.field); return; }

        if (bulkActionTags) {
            const bulkOutcome = built.event.type === 'Pregnancy' ? document.getElementById('event-preg-outcome').value : '';
            const result = await saveForSeveral(eventForm, bulkActionTags, (cow) => {
                const ev = built.event;
                applyEventToCow(cow, newHistoryEntry(ev.date, ev.type, ev.description, ev.performer, ev.details ? { ...ev.details } : null), bulkOutcome);
            }, 'Could not save this event');
            finishBulk(result, n => 'Event logged for ' + animalsPhrase(n) + '.', 'event-form-modal');
            return;
        }

        const cowTag = document.getElementById('event-cow-tag').value;
        const found = currentCattleList.find(c => c.tagId === cowTag);

        if (found) {
            // Work on a copy; the animal on screen changes only after the save worked.
            const cow = cloneRecord(found);
            cow.history = cow.history || [];
            const event = built.event;
            const outcome = event.type === 'Pregnancy' ? document.getElementById('event-preg-outcome').value : '';

            // A calving can add the calf to the herd in the same step
            let calf = null;
            if (outcome === 'calved') {
                const calving = buildCalvingFromForm(cow, event);
                if (calving.error) { showFormError(eventForm, calving.error, calving.field); return; }
                calf = calving.calf;
                if (cow.gender === 'Heifer') cow.gender = 'Cow';   // she has calved, so she is a cow now
            }
            applyEventToCow(cow, event, outcome);

            if (!calf && keepForLater([[found, cow]])) {
                closeModal('event-form-modal');
                openCattleDetailsModal(cowTag);
                renderDashboard();
                return;
            }
            const saved = await runSave(eventForm, async () => {
                // A calving saves the cow and her calf together: both or neither (in the cloud, one database step).
                if (calf) await db.saveCowWithCalf(cow, calf);
                else {
                    try { await db.saveCow(cow); }
                    catch (err) { if (!keepForLater([[found, cow]], err)) throw err; }
                }
                await loadAppState();
            }, 'Could not save this event');
            if (!saved) return;

            // Refresh modal tabs and UI
            closeModal('event-form-modal');
            openCattleDetailsModal(cowTag);
            renderDashboard();
        }
    });

    // 3. Task schedule creation/edit submit
    taskForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        clearFormError(taskForm);

        const taskId = document.getElementById('task-id-field').value;
        const taskData = {
            title: document.getElementById('task-title-field').value.trim(),
            description: document.getElementById('task-desc-field').value.trim(),
            dueDate: document.getElementById('task-date-field').value,
            category: document.getElementById('task-category-field').value,
            targetCattle: document.getElementById('task-cattle-field').value.trim() || 'All Active',
            status: document.getElementById('task-status-field').value
        };

        // Target: "All Active" or the tag of an animal on this farm (case does not matter).
        // An older task may carry free text from before this was a list; that value is kept if it was not changed.
        const earlier = taskId ? currentTaskList.find(t => String(t.id) === String(taskId)) : null;
        const keepsOldValue = !!earlier && String(earlier.targetCattle) === taskData.targetCattle;
        if (/^all( active)?$/i.test(taskData.targetCattle)) {
            taskData.targetCattle = 'All Active';
        } else if (!keepsOldValue) {
            const targetTag = normaliseTag(taskData.targetCattle);
            const match = currentCattleList.find(c => normaliseTag(c.tagId) === targetTag);
            if (!match) {
                showFormError(taskForm, `There is no animal with the tag "${taskData.targetCattle}". Pick an ear tag from your herd, or leave it as "All Active".`, document.getElementById('task-cattle-field'));
                return;
            }
            taskData.targetCattle = match.tagId;
        }

        if (taskId) {
            taskData.id = /^\d+$/.test(taskId) ? Number(taskId) : taskId;
        }
        // Keep the stored priority: Urgent is "high", anything else keeps what it had.
        const previous = taskId ? currentTaskList.find(t => String(t.id) === String(taskId)) : null;
        taskData.priority = taskData.status === 'Urgent' ? 'high'
            : (previous && previous.priority && previous.priority !== 'high' ? previous.priority : 'medium');
        if (taskData.status === 'Completed' && previous && previous.status === 'Urgent') taskData.priority = 'high';

        const saved = await runSave(taskForm, async () => {
            await db.saveTask(taskData);
            await loadAppState();
        }, 'Could not save this task');
        if (!saved) return;

        closeModal('task-form-modal');
        renderTasks();
        renderDashboard();
    });

    // 4. Relocation Movement logs submit
    movementForm.addEventListener('submit', async (e) => {
        e.preventDefault();

        const cowTag = document.getElementById('move-cow-tag').value;
        const newPasture = document.getElementById('move-target-pasture').value;
        const reason = document.getElementById('move-reason').value.trim() || 'Paddock rotation';
        const moveDate = document.getElementById('move-date').value || todayLocal();

        if (bulkActionTags) {
            const targetName = getPaddockName(newPasture);
            const result = await saveForSeveral(movementForm, bulkActionTags, (cow) => {
                if ((cow.pasture || '') === (newPasture || '')) return false;   // already there
                const from = getPaddockName(cow.pasture);
                const fromId = cow.pasture || '';
                cow.pasture = newPasture;
                cow.history.push(newHistoryEntry(moveDate, 'Move', `Relocated from ${from} to ${targetName}. Reason: ${reason}.`, currentPerformer(), { from: fromId, to: newPasture || '' }));
            }, 'Could not move these animals');
            finishBulk(result, n => 'Moved ' + animalsPhrase(n) + ' to ' + targetName + '.', 'movement-form-modal',
                n => animalsPhrase(n) + (n === 1 ? ' was' : ' were') + ' already there.');
            return;
        }

        const found = currentCattleList.find(c => c.tagId === cowTag);
        if (found) {
            // Work on a copy; the animal on screen changes only after the save worked.
            const cow = cloneRecord(found);
            cow.history = cow.history || [];
            const oldPastureName = getPaddockName(cow.pasture);
            const oldPastureId = cow.pasture || '';
            const newPastureName = getPaddockName(newPasture);

            cow.pasture = newPasture;

            // Automatically log movement in historical timeline
            cow.history.push(newHistoryEntry(
                moveDate, 'Move',
                `Relocated from ${oldPastureName} to ${newPastureName}. Reason: ${reason}.`,
                currentPerformer(), { from: oldPastureId, to: newPasture || '' }
            ));

            const saved = await runSave(movementForm, async () => {
                await db.saveCow(cow);
                await loadAppState();
            }, 'Could not move this animal');
            if (!saved) return;

            closeModal('movement-form-modal');
            
            // Reload context details if details modal is active
            const detailModal = document.getElementById('cow-details-modal');
            if (detailModal.classList.contains('active')) {
                openCattleDetailsModal(cowTag);
            }

            renderDashboard();
            renderPasturesView();
            renderCattleHerd();
        }
    });

    // Photo input picker logic
    const photoFileInput = document.getElementById('form-file-photo');
    photoFileInput.addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (file) {
            try {
                // Compress and Preview immediately
                const compressedBase64 = await compressImage(file, 600, 0.7);
                const previewBox = document.getElementById('form-photo-preview');
                previewBox.style.backgroundImage = `url('${compressedBase64}')`;
                previewBox.innerHTML = ''; // Clear icon
                delete previewBox.dataset.removed;
                updateRemovePhotoButton();
            } catch (err) {
                console.error("Image compression error:", err);
                showToast((err && err.message) ? err.message : "Failed to process image. Try a smaller file.", 'error');
            }
        }
    });

    // Remove the photo (the animal goes back to the standard picture once saved)
    document.getElementById('btn-remove-photo').addEventListener('click', () => {
        const previewBox = document.getElementById('form-photo-preview');
        previewBox.style.backgroundImage = 'none';
        previewBox.innerHTML = '<i class="fa-solid fa-image"></i>';
        previewBox.dataset.removed = '1';
        document.getElementById('form-file-photo').value = '';
        updateRemovePhotoButton();
        showToast('Photo removed. Save the animal to keep this change.', 'info');
    });

    // Toggle reproduction fields based on Gender
    const genderSelect = document.getElementById('form-gender');
    genderSelect.addEventListener('change', () => {
        const val = genderSelect.value;
        const reproFields = document.querySelectorAll('.reproduction-field');
        if (val === 'Cow' || val === 'Heifer') {
            reproFields.forEach(f => f.classList.remove('is-hidden'));
            // The pregnancy details only show once "Pregnant" is ticked
            const isPregnant = document.getElementById('form-pregnant').checked;
            document.querySelectorAll('.pregnancy-details-group').forEach(g => g.classList.toggle('is-hidden', !isPregnant));
        } else {
            reproFields.forEach(f => f.classList.add('is-hidden'));
            document.getElementById('form-pregnant').checked = false;
            document.querySelector('.pregnancy-details-group').classList.add('is-hidden');
        }
    });

    // Toggle pregnancy sub-fields
    const pregCheckbox = document.getElementById('form-pregnant');
    pregCheckbox.addEventListener('change', () => {
        const pregGroups = document.querySelectorAll('.pregnancy-details-group');
        if (pregCheckbox.checked) {
            pregGroups.forEach(g => g.classList.remove('is-hidden'));
        } else {
            pregGroups.forEach(g => g.classList.add('is-hidden'));
        }
    });

    // Toggle sales fields based on Status
    const statusSelect = document.getElementById('form-status');
    statusSelect.addEventListener('change', updateStatusFields);

    // Choosing several animals on the Herd screen
    document.getElementById('btn-herd-select').addEventListener('click', () => setHerdSelectMode(!herdSelectMode));
    document.getElementById('btn-bulk-done').addEventListener('click', () => setHerdSelectMode(false));
    document.getElementById('btn-bulk-all').addEventListener('click', () => {
        const allChosen = herdShownTags.length > 0 && herdSelected.size === herdShownTags.length;
        herdSelected.clear();
        if (!allChosen) herdShownTags.forEach(tag => herdSelected.add(tag));
        renderCattleHerd();
    });
    document.getElementById('btn-bulk-move').addEventListener('click', openBulkMoveModal);
    document.getElementById('btn-bulk-event').addEventListener('click', openBulkEventModal);
    document.getElementById('btn-bulk-weigh').addEventListener('click', openWeighModal);
    document.getElementById('weigh-form').addEventListener('submit', submitWeighForm);
    document.getElementById('import-form').addEventListener('submit', (e) => { e.preventDefault(); const go = importReviewResolver; importReviewResolver = null; closeModal('import-modal'); if (go) go(true); });
    ['btn-close-import', 'btn-cancel-import'].forEach(id => document.getElementById(id).addEventListener('click', () => closeModal('import-modal')));
    document.getElementById('weigh-rows').addEventListener('keydown', weighRowsEnter);
    document.getElementById('btn-close-weigh').addEventListener('click', () => requestCloseModal('weigh-modal'));
    document.getElementById('btn-cancel-weigh').addEventListener('click', () => requestCloseModal('weigh-modal'));
    document.getElementById('btn-bulk-status').addEventListener('click', openBulkStatusModal);
    document.getElementById('bulk-status-value').addEventListener('change', updateBulkStatusFields);
    document.getElementById('btn-close-bulk-status').addEventListener('click', () => requestCloseModal('bulk-status-modal'));
    document.getElementById('btn-cancel-bulk-status').addEventListener('click', () => requestCloseModal('bulk-status-modal'));
    document.getElementById('bulk-status-form').addEventListener('submit', (e) => { e.preventDefault(); submitBulkStatus(); });

    document.getElementById('paddock-add-edit-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const paddockForm = document.getElementById('paddock-add-edit-form');
        clearFormError(paddockForm);

        const idField = document.getElementById('paddock-id-field').value;
        const nameVal = document.getElementById('paddock-name-field').value.trim();
        const sizeVal = document.getElementById('paddock-size-field').value.trim();
        const typeVal = document.getElementById('paddock-type-field').value;
        const catVal = document.getElementById('paddock-category-field').value;
        const descVal = document.getElementById('paddock-desc-field').value.trim();
        const restRaw = document.getElementById('paddock-rest-field').value.trim();
        const restVal = restRaw === '' ? null : Number(restRaw);
        if (restVal !== null && (!Number.isInteger(restVal) || restVal < 0 || restVal > 3650)) {
            showFormError(paddockForm, 'Please type the rest period as a whole number of days, or leave it empty.', document.getElementById('paddock-rest-field'));
            return;
        }

        const coordsFieldVal = document.getElementById('paddock-coordinates-field').value;
        let coordsParsed = null;
        if (coordsFieldVal) {
            try {
                coordsParsed = JSON.parse(coordsFieldVal);
            } catch (err) {
                console.error("Error parsing paddock coordinates:", err);
                showFormError(paddockForm, 'The drawn boundary could not be read, so nothing was saved. Draw the boundary again.', null);
                return;
            }
        }

        // Size: stored as a number of hectares ("12.5ha"), so sizes can be compared and added up.
        const sizeNumber = Number(sizeVal.replace(/\s*ha\s*$/i, '').replace(/\s/g, '').replace(',', '.'));
        if (!sizeVal || !Number.isFinite(sizeNumber) || sizeNumber <= 0) {
            showFormError(paddockForm, 'Please enter the paddock size as a number of hectares, for example 12 or 12.5.', document.getElementById('paddock-size-field'));
            return;
        }
        const sizeFormatted = `${sizeNumber}ha`;

        if (!nameVal) {
            showFormError(paddockForm, 'Please give the paddock a name.', document.getElementById('paddock-name-field'));
            return;
        }
        // The id never comes from the name (names can be all accents or symbols); only new paddocks get one.
        const newPaddockId = () => (nameVal.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-+|-+$)/g, '').slice(0, 24) || 'paddock') + '-' + newId().slice(0, 8);
        if (idField && !currentPaddockList.some(p => p.id === idField)) {
            showFormError(paddockForm, 'This paddock no longer exists (someone may have deleted it), so nothing was saved.', null);
            return;
        }
        if (currentPaddockList.some(p => p.id !== idField && String(p.name || '').trim().toLowerCase() === nameVal.toLowerCase())) {
            showFormError(paddockForm, `A paddock called "${nameVal}" already exists. Please choose a different name.`, document.getElementById('paddock-name-field'));
            return;
        }

        const paddockData = {
            id: idField ? idField : newPaddockId(),
            name: nameVal,
            size: sizeFormatted,
            type: typeVal,
            category: catVal,
            description: descVal,
            coordinates: coordsParsed,
            restDays: restVal
        };

        // Only this one paddock is written; the others are never touched.
        const savedPaddock = await runSave(e.currentTarget, async () => {
            await db.savePaddock(paddockData);
            await loadAppState();
        }, 'Could not save this paddock');
        if (!savedPaddock) return;

        closeModal('paddock-form-modal');
        
        // Refresh views
        renderDashboard();
        renderPasturesView();
        
        // Select newly saved paddock visual cell if in Pastures tab
        const newlyCreatedCell = document.querySelector(`#map-pasture-grid .paddock-cell[data-id="${CSS.escape(paddockData.id)}"]`);
        if (newlyCreatedCell) newlyCreatedCell.click();

        showToast(`Paddock "${nameVal}" saved successfully.`, 'success');
    });
}

/**
 * Binds generic details view modals overlays and closures.
 */
function bindModals() {
    // Dashboard Stat Card Clicks
    const totalHerdCard = document.getElementById('card-total-herd');
    if (totalHerdCard) {
        totalHerdCard.addEventListener('click', () => {
            // Reset filters to show entire active herd
            document.getElementById('search-cattle').value = '';
            document.getElementById('filter-breed').value = '';
            document.getElementById('filter-gender').value = '';
            document.getElementById('filter-pregnancy').value = '';
            document.getElementById('filter-status').value = 'Active';
            
            renderCattleHerd();
            document.querySelector('[data-target=cattle-view]').click();
        });
    }

    const pregnanciesCard = document.getElementById('card-pregnancies');
    if (pregnanciesCard) {
        pregnanciesCard.addEventListener('click', () => {
            // Filter to only show pregnant cows
            document.getElementById('search-cattle').value = '';
            document.getElementById('filter-breed').value = '';
            document.getElementById('filter-gender').value = '';
            document.getElementById('filter-pregnancy').value = 'pregnant';
            document.getElementById('filter-status').value = 'Active';
            
            renderCattleHerd();
            document.querySelector('[data-target=cattle-view]').click();
        });
    }

    const showTreatments = () => openReport('treatments');
    const withdrawalCard = document.getElementById('card-withdrawal');
    withdrawalCard.addEventListener('click', showTreatments);
    withdrawalCard.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); showTreatments(); } });

    const urgentTasksCard = document.getElementById('card-urgent-tasks');
    if (urgentTasksCard) {
        urgentTasksCard.addEventListener('click', () => {
            // Select the Urgent tasks filter tab button
            const urgentBtn = document.querySelector('.filter-task-btn[data-filter=Urgent]');
            if (urgentBtn) {
                document.querySelectorAll('.filter-task-btn').forEach(b => { b.classList.remove('active'); b.setAttribute('aria-pressed', 'false'); });
                urgentBtn.classList.add('active');
                urgentBtn.setAttribute('aria-pressed', 'true');
            }
            
            renderTasks();
            document.querySelector('[data-target=tasks-view]').click();
        });
    }

    // Global add cow shortcut button
    document.getElementById('btn-add-cow-shortcut').addEventListener('click', () => openCattleFormModal());

    // 1. Cattle detail modal tab triggers
    const tabBtns = document.querySelectorAll('.profile-tabs .tab-btn');
    const tabPanels = document.querySelectorAll('.profile-main-content .tab-panel');

    tabBtns.forEach((btn, i) => {
        btn.addEventListener('click', () => selectProfileTab(i));
        // Arrow keys, Home and End move between tabs
        btn.addEventListener('keydown', (e) => {
            const last = tabBtns.length - 1;
            let next = null;
            if (e.key === 'ArrowRight') next = i === last ? 0 : i + 1;
            else if (e.key === 'ArrowLeft') next = i === 0 ? last : i - 1;
            else if (e.key === 'Home') next = 0;
            else if (e.key === 'End') next = last;
            if (next === null) return;
            e.preventDefault();
            selectProfileTab(next);
            tabBtns[next].focus();
        });
    });

    // 2. Modals Close triggers
    const overlays = document.querySelectorAll('.modal-overlay');
    overlays.forEach(overlay => {
        // Only a tap that starts and ends on the backdrop closes it (not a text selection dragged outside the card).
        let pressedBackdrop = false;
        overlay.addEventListener('pointerdown', (e) => { pressedBackdrop = (e.target === overlay); });
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay && pressedBackdrop) requestCloseModal(overlay.id);
            pressedBackdrop = false;
        });
    });

    document.getElementById('btn-close-details').addEventListener('click', () => {
        closeModal('cow-details-modal');
    });

    document.getElementById('btn-close-form').addEventListener('click', () => {
        requestCloseModal('cow-form-modal');   // asks first if something was typed
    });

    document.getElementById('btn-cancel-form').addEventListener('click', () => {
        requestCloseModal('cow-form-modal');   // asks first if something was typed
    });

    document.getElementById('btn-close-event-form').addEventListener('click', () => {
        requestCloseModal('event-form-modal');   // asks first if something was typed
    });

    document.getElementById('btn-cancel-event-form').addEventListener('click', () => {
        requestCloseModal('event-form-modal');   // asks first if something was typed
    });

    document.getElementById('btn-close-task-modal').addEventListener('click', () => {
        requestCloseModal('task-form-modal');   // asks first if something was typed
    });

    document.getElementById('btn-cancel-task-form').addEventListener('click', () => {
        requestCloseModal('task-form-modal');   // asks first if something was typed
    });

    document.getElementById('btn-close-movement-form').addEventListener('click', () => {
        requestCloseModal('movement-form-modal');   // asks first if something was typed
    });

    document.getElementById('btn-cancel-movement-form').addEventListener('click', () => {
        requestCloseModal('movement-form-modal');   // asks first if something was typed
    });

    // Profile detail shortcuts
    document.getElementById('btn-profile-edit').addEventListener('click', () => {
        if (activeTargetCowTag) {
            pendingOpener = getModalOpener('cow-details-modal');
            closeModal('cow-details-modal', { restoreFocus: false });
            openCattleFormModal(activeTargetCowTag);
        }
    });

    document.getElementById('btn-profile-move').addEventListener('click', () => {
        if (activeTargetCowTag) {
            openRelocationModal(activeTargetCowTag);
        }
    });

    document.getElementById('btn-profile-log-event').addEventListener('click', () => {
        if (activeTargetCowTag) {
            openEventLoggerModal(activeTargetCowTag);
        }
    });

    document.getElementById('btn-add-timeline-event-shortcut').addEventListener('click', () => {
        if (activeTargetCowTag) {
            openEventLoggerModal(activeTargetCowTag);
        }
    });

    document.getElementById('btn-profile-merge').addEventListener('click', () => {
        const keep = currentCattleList.find(c => c.tagId === activeTargetCowTag);
        if (!keep) return;
        if (db.mode === 'supabase' && (!db.isFarmAdmin() || db.supportMode)) {
            showToast('Only a farm owner or admin can merge animals.', 'error');
            return;
        }
        if (!canChangeNow()) return;
        const others = currentCattleList.filter(c => c.tagId !== keep.tagId)
            .sort((a, b) => String(a.tagId).localeCompare(String(b.tagId), undefined, { numeric: true }));
        if (others.length === 0) { showToast('There is no other animal in the herd.', 'info'); return; }
        const guess = findLookalike(keep, others);
        const form = document.getElementById('merge-form');
        clearFormError(form);
        form.dataset.keep = keep.tagId;
        document.getElementById('merge-keep-label').textContent = cowLabel(keep);
        document.getElementById('merge-other').innerHTML = '<option value="">Choose the other record</option>' +
            others.map(c => '<option value="' + esc(c.tagId) + '"' + (c === guess ? ' selected' : '') + '>' + esc(cowLabel(c)) + (c.status !== 'Active' ? ' (' + esc(c.status) + ')' : '') + '</option>').join('');
        openModal('merge-modal');
    });
    ['btn-close-merge', 'btn-cancel-merge'].forEach(id => document.getElementById(id).addEventListener('click', () => closeModal('merge-modal')));
    document.getElementById('merge-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const form = e.currentTarget, keep = form.dataset.keep, drop = document.getElementById('merge-other').value;
        if (!drop) { showFormError(form, 'Choose the other record of this animal.', document.getElementById('merge-other')); return; }
        if (!canChangeNow()) return;
        const done = await runSave(form, async () => {
            await flushPendingOps();
            await db.mergeCows(keep, drop, currentPerformer());
            await loadAppState();
        }, 'Could not merge these animals');
        if (!done) return;
        closeAllModals();
        showToast(`${drop} is now part of ${keep}.`, 'success');
    });

    document.getElementById('btn-profile-delete').addEventListener('click', async () => {
        if (!activeTargetCowTag) return;
        const tag = activeTargetCowTag;
        if (db.mode === 'supabase' && (!db.isFarmAdmin() || db.supportMode)) {
            showToast('Only a farm owner or admin can delete animals.', 'error');
            return;
        }
        if (!canChangeNow()) return;
        const doomed = currentCattleList.find(c => c.tagId === tag);
        if (!doomed) return;
        const sure = await confirmDialog({
            title: `Delete ${tag}?`,
            message: `Delete ${tag}${doomed.name ? ' (' + doomed.name + ')' : ''} and all its history? You will have a few seconds to undo it.`,
            confirmLabel: 'Delete animal',
            danger: true
        });
        if (!sure) return;
        if (!canChangeNow()) return;
        const dependants = currentCattleList.filter(c => c.tagId !== tag && (c.dam === tag || c.sire === tag));
        const linkedTasks = currentTaskList.filter(t => t.targetCattle === tag);
        let note = '';
        if (dependants.length > 0 || linkedTasks.length > 0) {
            note = ' Links to it from other animals and tasks will be cleared.';
        }
        closeModal('cow-details-modal');
        startUndoable({
            key: 'cow-del:' + tag,
            message: `Deleted ${tag}.${note}`,
            hide: () => pendingDeletes.cattle.add(tag),
            unhide: () => pendingDeletes.cattle.delete(tag),
            error: 'Could not delete this animal',
            commit: async () => {
                await db.deleteCow(tag);
                await db.replaceTagReferences(tag, '', 'All Active');
            }
        });
    });

    // Chore Tasks shortcuts
    document.getElementById('btn-add-task').addEventListener('click', () => openTaskFormModal());

    // Paddock shortcuts
    document.getElementById('btn-add-paddock').addEventListener('click', () => openPaddockFormModal());
    
    document.getElementById('btn-close-paddock-modal').addEventListener('click', () => {
        requestCloseModal('paddock-form-modal');   // asks first if something was typed
    });
    
    document.getElementById('btn-cancel-paddock-form').addEventListener('click', () => {
        requestCloseModal('paddock-form-modal');   // asks first if something was typed
    });

    // Paddock Boundaries visual drawer click
    document.getElementById('btn-draw-paddock-boundaries').addEventListener('click', () => {
        // Hide the paddock form modal temporarily (it comes back, with what was typed, when drawing ends)
        closeModal('paddock-form-modal', { suspend: true });
        
        // Start visual drawing mode
        const idField = document.getElementById('paddock-id-field').value;
        const coordsFieldVal = document.getElementById('paddock-coordinates-field').value;
        
        let existingCoords = [];
        if (coordsFieldVal) {
            try {
                existingCoords = JSON.parse(coordsFieldVal);
            } catch (err) {}
        }
        
        startPaddockDrawingMode(idField || 'new_paddock', existingCoords);
    });

    // Paddock Edit shortcut click
    document.getElementById('btn-edit-paddock-shortcut').addEventListener('click', () => {
        if (selectedPaddockId) {
            openPaddockFormModal(selectedPaddockId);
        }
    });

    // Paddock Delete shortcut click
    document.getElementById('btn-delete-paddock-shortcut').addEventListener('click', async (e) => {
        if (!selectedPaddockId) return;
        const paddockId = selectedPaddockId;
        
        // Safeguard: Check if any active cattle are grazing here!
        const activeCattle = currentCattleList.filter(c => c.status === 'Active' && c.pasture === paddockId);
        if (activeCattle.length > 0) {
            showToast(`This paddock cannot be deleted yet: ${activeCattle.length} cattle are grazing in it. Move them to another paddock first.`, 'error');
            return;
        }
        // Sold and deceased animals keep a pasture reference too; do not orphan them.
        const otherCattle = currentCattleList.filter(c => c.pasture === paddockId);
        if (otherCattle.length > 0) {
            showToast(`This paddock cannot be deleted yet: ${otherCattle.length} sold or deceased animal${otherCattle.length > 1 ? 's' : ''} (${otherCattle.slice(0, 5).map(c => c.tagId).join(', ')}${otherCattle.length > 5 ? ', ...' : ''}) still ${otherCattle.length > 1 ? 'have' : 'has'} this paddock on record. Edit ${otherCattle.length > 1 ? 'them' : 'it'} and pick another paddock before deleting this one.`, 'error');
            return;
        }

        const paddock = currentPaddockList.find(p => p.id === paddockId);
        if (!paddock) {
            document.getElementById('pasture-details-panel').hidden = true;
            selectedPaddockId = null;
            return;
        }
        if (await confirmDialog({ title: `Delete ${paddock.name}?`, message: `Delete the paddock "${paddock.name}"? You will have a few seconds to undo it.`, confirmLabel: 'Delete paddock', danger: true })) {
            if (db.mode === 'supabase' && (!db.isFarmAdmin() || db.supportMode)) {
                showToast('Only a farm owner or admin can delete paddocks.', 'error');
                return;
            }
            if (!canChangeNow()) return;
            // Close detail drawer
            document.getElementById('pasture-details-panel').hidden = true;
            selectedPaddockId = null;
            startUndoable({
                key: 'paddock-del:' + paddockId,
                message: `Deleted paddock: ${paddock.name}.`,
                hide: () => pendingDeletes.paddocks.add(paddockId),
                unhide: () => pendingDeletes.paddocks.delete(paddockId),
                error: 'Could not delete this paddock',
                commit: () => db.deletePaddock(paddockId)
            });
        }
    });

    // 3. Shutdown Server click listener
    const shutdownBtn = document.getElementById('btn-shutdown-server');
    if (shutdownBtn) {
        shutdownBtn.hidden = db.mode !== 'server'; // only the local server has anything to shut down
        if (db.mode === 'server') {
            shutdownBtn.addEventListener('click', async (e) => {
                e.preventDefault();
                if (await confirmDialog({ title: 'Shut down the server?', message: 'Are you sure you want to save all data and shutdown the Cattleitics server? This browser tab will be closed automatically.', confirmLabel: 'Shut down', danger: true })) {
                    try {
                        const response = await fetch('/api/shutdown', { method: 'POST' });
                        if (response.ok) {
                            // Show premium shutdown confirmation overlay
                            document.body.innerHTML = `
                                <div style="display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100vh; background-color: #060a07; color: var(--text-main); font-family: 'Outfit', sans-serif; text-align: center; padding: 2rem;">
                                    <div style="width: 80px; height: 80px; border-radius: 50%; background-color: rgba(217, 4, 41, 0.1); border: 2px solid var(--danger); display: flex; align-items: center; justify-content: center; color: var(--danger-text); font-size: 2.5rem; margin-bottom: 1.5rem; animation: pulse 2s infinite;"><i class="fa-solid fa-power-off"></i></div>
                                    <h1 style="color: var(--gold); margin-bottom: 0.5rem; font-size: 2rem;">Server Shutdown Successful</h1>
                                    <p style="color: var(--text-muted); max-width: 450px; line-height: 1.5; font-size: 1rem;">Cattleitics database has been physically synchronized and saved. The local Node.js server process was terminated successfully. You can now close this tab safely.</p>
                                </div>
                            `;
                            // Try to auto-close browser tab
                            setTimeout(() => {
                                window.close();
                            }, 3000);
                        } else {
                            showToast("Failed to send shutdown command to server.", 'error');
                        }
                    } catch (err) {
                        console.error("Shutdown failed:", err);
                        showToast("Failed to communicate with server. It may have already been shut down.", 'error');
                    }
                }
            });
        }
    }
}

/**
 * Core dynamic profile detail popup module.
 */
function openCattleDetailsModal(tagId) {
    const cow = currentCattleList.find(c => c.tagId === tagId);
    if (!cow) return;

    activeTargetCowTag = tagId;

    // Reset default active tabs
    selectProfileTab(0);

    // 1. Populate main sidebar details
    document.getElementById('profile-image').src = cow.image || 'assets/images/nguni_cow.png';
    document.getElementById('profile-image').alt = 'Photo of ' + cowLabel(cow);
    document.getElementById('profile-tag-id').textContent = cow.tagId;
    document.getElementById('profile-cow-name').textContent = cow.name || 'Unnamed';
    document.getElementById('profile-cow-breed').textContent = cow.breed;
    
    document.getElementById('profile-stat-gender').textContent = cow.gender;
    
    const statusVal = document.getElementById('profile-stat-status');
    statusVal.textContent = cow.status;
    statusVal.style.color = cow.status === 'Active' ? 'var(--success)' : cow.status === 'Sold' ? 'var(--info)' : 'var(--danger-text)';
    
    document.getElementById('profile-stat-location').textContent = getPaddockName(cow.pasture);
    document.getElementById('profile-stat-age').textContent = formatAgeString(cow.dob);

    // 2. Populate Bio Tab
    document.getElementById('bio-tag').textContent = cow.tagId;
    document.getElementById('bio-name').textContent = cow.name || 'Unnamed';
    document.getElementById('bio-other-line').hidden = !cow.otherId;
    document.getElementById('bio-other').textContent = cow.otherId || '';
    document.getElementById('bio-breed').textContent = cow.breed;
    document.getElementById('bio-dob').textContent = parseDob(cow.dob) ? cow.dob : 'Unknown';

    // Repro logs
    const reproBox = document.getElementById('pregnancy-details-box');
    reproBox.innerHTML = '';
    if (cow.gender === 'Cow' || cow.gender === 'Heifer') {
        reproBox.innerHTML = `
            <p style="margin-bottom: 0.4rem;"><strong class="text-muted">Pregnancy Status:</strong> 
                <span class="btn btn-sm" style="font-size: 0.75rem; padding: 0.15rem 0.5rem; pointer-events: none; background: ${cow.pregnant ? 'rgba(247, 127, 0, 0.2); color: var(--warning); border: 1px solid var(--warning);' : 'rgba(255,255,255,0.05)'}">
                    ${cow.pregnant ? 'Pregnant' : 'Not Pregnant'}
                </span>
            </p>
            ${cow.pregnant ? `
                <p style="margin-bottom: 0.4rem;"><strong class="text-muted">Calving Due Date:</strong> <span>${esc(cow.expectedCalvingDate || 'Not specified')}</span></p>
                <p style="margin-bottom: 0.4rem;"><strong class="text-muted">Insemination:</strong> <span>${esc(cow.inseminationMethod || 'Bull-run')}</span></p>
            ` : ''}
        `;
    } else {
        reproBox.innerHTML = `<p class="pasture-desc" style="font-style: italic;">Not applicable for male animals.</p>`;
    }

    // Financial logs
    document.getElementById('fin-purchase-date').textContent = cow.purchaseDate || '-';
    document.getElementById('fin-purchase-price').textContent = Number(cow.purchasePrice) > 0 ? formatCurrencyZAR(cow.purchasePrice) : '-';
    document.getElementById('fin-supplier').textContent = cow.supplier || '-';
    const estimate = estimateValue(cow, currentPriceTable, todayLocal());
    document.getElementById('fin-estimate-line').hidden = !estimate;
    if (estimate) document.getElementById('fin-estimate').textContent = formatCurrencyZAR(estimate.value) + ' (' + valueBasis(estimate) + ')';

    document.getElementById('fin-sale-date').textContent = cow.saleDate || '-';
    document.getElementById('fin-sale-price').textContent = Number(cow.salePrice) > 0 ? formatCurrencyZAR(cow.salePrice) : '-';
    document.getElementById('fin-buyer').textContent = cow.buyer || '-';

    renderWeightBox(cow);
    renderWithdrawalBanner(cow);

    // 3. Populate Pedigree Tree Tab
    renderPedigreeTree(cow);

    // 4. Populate timeline
    renderProfileTimeline(cow);

    // Toggle display details overlay
    openModal('cow-details-modal');
}

/** True when this person may delete history events (cloud: owners and admins only, as the database enforces). */
function canDeleteHistory() {
    return db.mode !== 'supabase' || (db.isFarmAdmin() && !db.supportMode);
}

/** Draws the History tab of the open animal profile. */
function renderProfileTimeline(cow) {
    const timeline = document.getElementById('profile-timeline');
    timeline.innerHTML = '';

    const sortedHistory = [...(cow.history || [])].sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0));

    if (sortedHistory.length === 0) {
        timeline.appendChild(buildEmptyState({
            icon: 'fa-notes-medical',
            title: 'Nothing logged yet',
            text: 'Record vaccinations, treatments and other events here. They build the animal\'s history.',
            small: true,
            actions: [{ label: 'Log Vet/Event', icon: 'fa-plus', secondary: true, onClick: () => { if (activeTargetCowTag) openEventLoggerModal(activeTargetCowTag); } }]
        }));
        return;
    }
    const mayDelete = canDeleteHistory();
    const waitingIds = new Set(db.outbox().map(i => i.event.id));
    sortedHistory.forEach(event => {
        const node = document.createElement('div');
        node.className = `timeline-event event-${String(event.type || 'general').toLowerCase()}`;
        node.innerHTML = `
            <div class="timeline-meta">
                <strong>${esc(event.date)}</strong> &nbsp;•&nbsp; 
                <span style="color: var(--gold); text-transform: uppercase; font-size: 0.7rem;">${esc(event.type)}</span>
            </div>
            <div class="timeline-desc">${esc(event.description)}</div>
            <div class="timeline-perf">Recorded by: ${esc(event.performer)}${waitingIds.has(event.id) ? '. Waiting to be sent.' : ''}</div>
        `;
        if (mayDelete && event.id !== undefined && event.id !== null && event.id !== '') {
            const del = document.createElement('button');
            del.type = 'button';
            del.className = 'btn btn-secondary btn-sm timeline-delete';
            del.style.marginTop = '0.4rem';
            del.setAttribute('aria-label', `Delete this ${event.type || ''} event from ${event.date || ''}`.replace(/\s+/g, ' '));
            del.innerHTML = '<i class="fa-solid fa-trash-can" aria-hidden="true"></i> Delete event';
            del.addEventListener('click', () => deleteHistoryEvent(cow.tagId, event.id));
            node.appendChild(del);
        }
        timeline.appendChild(node);
    });
}

/** Removes one history event, with Undo. */
function deleteHistoryEvent(tag, eventId) {
    if (!canChangeNow()) return;
    const mark = tag + '|' + eventId;
    startUndoable({
        key: 'hist-del:' + mark,
        message: 'Event deleted.',
        hide: () => pendingDeletes.history.add(mark),
        unhide: () => pendingDeletes.history.delete(mark),
        error: 'Could not delete this event',
        commit: async () => { await db.deleteHistoryEntry(tag, eventId); }
    });
}

/**
 * Builds and draws pedigree charts.
 */
function renderPedigreeTree(cow) {
    const container = document.getElementById('pedigree-content');
    container.innerHTML = '';

    // Nodes retrieval
    const damObj = cow.dam ? currentCattleList.find(c => c.tagId === cow.dam) : null;
    const sireObj = cow.sire ? currentCattleList.find(c => c.tagId === cow.sire) : null;
    
    // Offspring retrieval
    const offsprings = currentCattleList.filter(c => c.dam === cow.tagId || c.sire === cow.tagId);

    // Tree Structure HTML generator
    container.innerHTML = `
        <!-- Parents Row -->
        <div class="pedigree-parents-row">
            <!-- Dam (Mother) -->
            <div class="pedigree-node" id="pedigree-node-dam">
                <span class="pedigree-role">Dam (Mother)</span>
                ${damObj ? `
                    <div class="pedigree-tag">${esc(damObj.tagId)}</div>
                    <div class="pedigree-name">${esc(damObj.name || 'Unnamed')}</div>
                ` : '<div class="pedigree-name" style="color: var(--text-muted);">Not linked</div>'}
            </div>

            <!-- Sire (Father) -->
            <div class="pedigree-node" id="pedigree-node-sire">
                <span class="pedigree-role">Sire (Father)</span>
                ${sireObj ? `
                    <div class="pedigree-tag">${esc(sireObj.tagId)}</div>
                    <div class="pedigree-name">${esc(sireObj.name || 'Unnamed')}</div>
                ` : '<div class="pedigree-name" style="color: var(--text-muted);">Not linked</div>'}
            </div>
        </div>

        <!-- Focus Node -->
        <div class="pedigree-node active-focus">
            <span class="pedigree-role">Active Focus</span>
            <div class="pedigree-tag">${esc(cow.tagId)}</div>
            <div class="pedigree-name">${esc(cow.name || 'Unnamed')}</div>
        </div>

        <!-- Offsprings Row -->
        <div style="width: 100%; border-top: 1px dashed var(--border-color); padding-top: 1rem; margin-top: 0.5rem; text-align: center;">
            <span class="pedigree-role" style="margin-bottom: 0.75rem;">Offsprings</span>
            <div class="pedigree-offspring-row" id="pedigree-offsprings-container">
                <!-- Loaded dynamically -->
            </div>
        </div>
    `;

    // Click nodes listeners to switch focus
    if (damObj) {
        makeActivatable(document.getElementById('pedigree-node-dam'), 'Dam: ' + cowLabel(damObj));
        document.getElementById('pedigree-node-dam').addEventListener('click', () => openCattleDetailsModal(damObj.tagId));
    }
    if (sireObj) {
        makeActivatable(document.getElementById('pedigree-node-sire'), 'Sire: ' + cowLabel(sireObj));
        document.getElementById('pedigree-node-sire').addEventListener('click', () => openCattleDetailsModal(sireObj.tagId));
    }

    const offspringContainer = document.getElementById('pedigree-offsprings-container');
    if (offsprings.length === 0) {
        offspringContainer.innerHTML = `<div class="pasture-desc" style="width:100%;">No offspring registered.</div>`;
    } else {
        offsprings.forEach(off => {
            const node = document.createElement('div');
            node.className = 'pedigree-node';
            makeActivatable(node, 'Offspring: ' + cowLabel(off));
            node.innerHTML = `
                <span class="pedigree-role">${esc(off.gender)}</span>
                <div class="pedigree-tag">${esc(off.tagId)}</div>
                <div class="pedigree-name">${esc(off.name || 'Unnamed')}</div>
            `;
            node.addEventListener('click', () => openCattleDetailsModal(off.tagId));
            offspringContainer.appendChild(node);
        });
    }
}

/**
 * Selects a breed in the Add/Edit form. A breed that is not in the list (matched
 * ignoring capitals) is added just before "Other" so it is kept on save.
 */
function selectBreed(breed) {
    const select = document.getElementById('form-breed');
    const other = document.getElementById('form-breed-other');
    if (other) { other.value = ''; other.hidden = true; other.required = false; }
    if (!select) return;
    const wanted = String(breed || '').trim();
    if (!wanted) { select.value = 'Nguni'; return; }
    let option = [...select.options].find(o => o.value.toLowerCase() === wanted.toLowerCase());
    if (!option) {
        option = document.createElement('option');
        option.value = wanted;
        option.textContent = wanted;
        const otherOption = [...select.options].find(o => o.value === 'Other');
        select.insertBefore(option, otherOption || null);
    }
    select.value = option.value;
}

/** Adds an option for a stored value that the dropdown does not list, so it is kept on save. */
function ensureSelectOption(select, value, label) {
    if (!select || !value) return;
    if ([...select.options].some(o => o.value === value)) return;
    const option = document.createElement('option');
    option.value = value;
    option.textContent = label;
    select.appendChild(option);
}

/** Shows "Remove photo" only while the form has a photo. */
function updateRemovePhotoButton() {
    const box = document.getElementById('form-photo-preview');
    const btn = document.getElementById('btn-remove-photo');
    if (!box || !btn) return;
    const bg = box.style.backgroundImage;
    btn.hidden = !bg || bg === 'none';
}

/**
 * Pre-populates and reveals the Add/Edit cow form modal.
 */
function openCattleFormModal(tagId = null) {
    const form = document.getElementById('cattle-add-edit-form');
    const title = document.getElementById('form-modal-title');
    const tagInput = document.getElementById('form-tag-id');
    const photoPreviewBox = document.getElementById('form-photo-preview');

    form.reset();
    populateFormSelectors();

    // Default form setup state
    photoPreviewBox.style.backgroundImage = 'none';
    photoPreviewBox.innerHTML = '<i class="fa-solid fa-image"></i>';
    delete photoPreviewBox.dataset.removed;
    updateRemovePhotoButton();
    document.querySelectorAll('.reproduction-field').forEach(f => f.classList.remove('is-hidden')); // Default Cow/Heifer
    document.querySelectorAll('.pregnancy-details-group').forEach(g => g.classList.add('is-hidden'));
    document.querySelectorAll('.form-sale-group').forEach(f => f.classList.add('is-hidden'));
    document.getElementById('form-file-photo').value = '';

    if (tagId) {
        // EDIT MODE
        const cow = currentCattleList.find(c => c.tagId === tagId);
        if (!cow) return;

        title.innerHTML = `<i class="fa-solid fa-pen-to-square"></i> Edit Cattle Record: ${esc(tagId)}`;
        form.dataset.editingTag = tagId;
        tagInput.value = cow.tagId;

        document.getElementById('form-name').value = cow.name || '';
        document.getElementById('form-other-id').value = cow.otherId || '';
        ensureSelectOption(document.getElementById('form-gender'), cow.gender, cow.gender);
        ensureSelectOption(document.getElementById('form-status'), cow.status, cow.status);
        selectBreed(cow.breed);
        document.getElementById('form-gender').value = cow.gender;
        document.getElementById('form-dob').value = parseDob(cow.dob) ? cow.dob : '';
        document.getElementById('form-status').value = cow.status;
        // Keep a stored value that is not in the list (deleted pasture, bought-in dam,
        // steer as sire, ...) so saving the form does not silently clear it.
        ensureSelectOption(document.getElementById('form-pasture'), cow.pasture, `${cow.pasture} (not in your paddocks)`);
        document.getElementById('form-pasture').value = cow.pasture || '';

        // Photo loading
        if (cow.image) {
            photoPreviewBox.style.backgroundImage = 'url(' + JSON.stringify(String(cow.image)) + ')';
            photoPreviewBox.innerHTML = '';
        }
        updateRemovePhotoButton();

        // Gender toggling checks
        if (cow.gender === 'Cow' || cow.gender === 'Heifer') {
            document.querySelectorAll('.reproduction-field').forEach(f => f.classList.remove('is-hidden'));
            document.getElementById('form-pregnant').checked = cow.pregnant;
            if (cow.pregnant) {
                document.querySelectorAll('.pregnancy-details-group').forEach(g => g.classList.remove('is-hidden'));
                document.getElementById('form-calving-date').value = cow.expectedCalvingDate || '';
                document.getElementById('form-insemination').value = cow.inseminationMethod || '';
            }
        } else {
            document.querySelectorAll('.reproduction-field').forEach(f => f.classList.add('is-hidden'));
        }

        // Financial checks
        document.getElementById('form-purchase-date').value = cow.purchaseDate || '';
        document.getElementById('form-purchase-price').value = cow.purchasePrice || '';
        document.getElementById('form-supplier').value = cow.supplier || '';

        // Status checks
        if (cow.status === 'Sold') {
            document.querySelectorAll('.form-sale-group').forEach(f => f.classList.remove('is-hidden'));
            document.getElementById('form-sale-date').value = cow.saleDate || '';
            document.getElementById('form-sale-price').value = cow.salePrice || '';
            document.getElementById('form-buyer').value = cow.buyer || '';
        }

        // Pedigree values
        const parentLabel = (tag) => {
            const known = currentCattleList.find(c => c.tagId === tag);
            return known ? `${tag} - ${known.name || 'Unnamed'}` : `${tag} (not in herd)`;
        };
        ensureSelectOption(document.getElementById('form-dam'), cow.dam, parentLabel(cow.dam));
        ensureSelectOption(document.getElementById('form-sire'), cow.sire, parentLabel(cow.sire));
        document.getElementById('form-dam').value = cow.dam || '';
        document.getElementById('form-sire').value = cow.sire || '';

    } else {
        // ADD NEW MODE
        title.innerHTML = `<i class="fa-solid fa-cow"></i> Add Cattle Record`;
        delete form.dataset.editingTag;
        
        // Defaults
        document.getElementById('form-status').value = 'Active';
        selectBreed('Nguni');
        document.getElementById('form-gender').value = 'Cow';
        document.getElementById('form-dob').value = '';
    }

    // The date and reason are asked only when the status changes away from this one
    form.dataset.originalStatus = tagId ? document.getElementById('form-status').value : 'Active';
    updateStatusFields();

    openModal('cow-form-modal');
}

/**
 * Event Logger Modal.
 */
function openEventLoggerModal(tagId, type) {
    document.getElementById('timeline-event-form').reset();
    document.getElementById('event-cow-tag').value = tagId;
    document.getElementById('event-date').value = todayLocal();
    document.getElementById('event-performer').value = currentPerformer();
    bulkActionTags = null;
    document.getElementById('event-bulk-info').hidden = true;
    if (type) document.getElementById('event-type').value = type;
    fillEventProducts();
    updateEventFields();

    openModal('event-form-modal');
}

/**
 * Task Creation Modal.
 */
function openTaskFormModal(taskId = null) {
    const form = document.getElementById('task-add-edit-form');
    const title = document.getElementById('task-modal-title');
    const idField = document.getElementById('task-id-field');

    form.reset();
    idField.value = '';

    if (taskId) {
        const task = currentTaskList.find(t => t.id === taskId);
        if (task) {
            title.innerHTML = `<i class="fa-solid fa-pen"></i> Edit Schedule Task`;
            idField.value = task.id;
            document.getElementById('task-title-field').value = task.title;
            document.getElementById('task-desc-field').value = task.description || '';
            document.getElementById('task-date-field').value = task.dueDate;
            document.getElementById('task-category-field').value = task.category;
            // An old target that is no longer in the list (free text, or an animal that was sold) is kept as an option.
            const targetSelect = document.getElementById('task-cattle-field');
            ensureSelectOption(targetSelect, task.targetCattle, task.targetCattle);
            targetSelect.value = task.targetCattle || 'All Active';
            document.getElementById('task-status-field').value = task.status;
        }
    } else {
        title.innerHTML = `<i class="fa-solid fa-list-check"></i> Add Schedule Task`;
        document.getElementById('task-date-field').value = todayLocal();
        document.getElementById('task-status-field').value = 'Pending';
        document.getElementById('task-category-field').value = 'Vaccination';
    }

    openModal('task-form-modal');
}

/**
 * Relocation pastures movement modal.
 */
function openRelocationModal(tagId) {
    const cow = currentCattleList.find(c => c.tagId === tagId);
    if (!cow) return;

    bulkActionTags = null;
    document.getElementById('pasture-movement-form').reset();
    document.getElementById('move-date').value = todayLocal();
    document.getElementById('move-cow-tag').value = tagId;
    document.getElementById('move-cow-info-text').textContent = `${cow.tagId} - ${cow.name || 'Unnamed'}`;
    
    // Select current pasture
    document.getElementById('move-target-pasture').value = cow.pasture || '';
    document.getElementById('move-reason').value = 'Paddock rotation';

    openModal('movement-form-modal');
}

/**
 * Bind CSV import/export database buttons and handlers.
 */
function bindDataOperations() {
    // 1. Export the herd as an Excel sheet
    document.getElementById('btn-export-csv').addEventListener('click', () => {
        exportHerdToExcel();
    });

    // 2. Export JSON File trigger
    document.getElementById('btn-export-json').addEventListener('click', () => {
        exportHerdToJSON();
    });

    // 3. Trigger file click
    const importBox = document.getElementById('csv-import-box');
    document.getElementById('btn-settings-download-template').addEventListener('click', downloadHerdTemplate);
    const importInput = document.getElementById('settings-import-file');
    
    importBox.addEventListener('click', () => {
        importInput.click();
    });

    importInput.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (file) {
            importDataFile(file);
        }
        e.target.value = ''; // so choosing the same file again works
    });

    // 4. Save Setup settings (button stays off until the name is changed)
    const saveFarmBtn = document.getElementById('btn-save-farm-settings');
    watchDirty(saveFarmBtn, ['settings-farm-name']);
    saveFarmBtn.addEventListener('click', async () => {
        const farmName = document.getElementById('settings-farm-name').value.trim();
        if (farmName) {
            try {
                // Update farm name on the farm itself (for multi-user visibility)
                if (db.mode === 'supabase' && db.farmId) {
                    await db.updateFarm({ name: farmName });
                }
                await db.saveSetting('farm_name', farmName);
                await loadAppState();
                markClean(saveFarmBtn);
                showToast(`Farm name changed successfully to: ${farmName}`, 'success');
            } catch (err) {
                showToast('Error saving farm name: ' + err.message, 'error');
            }
        }
    });

    // 5. Database Wipe
    document.getElementById('btn-clear-db').addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        if (db.mode === 'supabase' && (!db.isFarmAdmin() || db.supportMode)) {
            showToast('Only a farm owner or admin can wipe the herd.', 'error');
            return;
        }
        const farmName = (document.querySelector('.logo-text span').textContent || '').trim();
        const count = currentCattleList.length;
        if (count === 0) {
            showToast('There are no animals to delete.', 'info');
            return;
        }
        const confirmed = await confirmDialog({
            title: 'Delete all herd data?',
            message: `This permanently deletes all ${count} animals and their history in "${farmName}". Tasks, paddocks and settings are kept. It cannot be undone. Download a backup first.`,
            confirmLabel: 'Delete all animals',
            danger: true,
            requireText: farmName,
            extraLabel: 'Download backup first',
            onExtra: () => exportHerdToJSON()
        });
        if (!confirmed) return;
        const done = await runSave(btn, async () => {
            await db.clearAllCattle();
            await loadAppState();
            renderDashboard();
            renderCattleHerd();
            renderPasturesView();
        }, 'Could not wipe the herd');
        if (done) showToast('All animals and their history were deleted.', 'success');
    });

    // 6. Reload Mock data (demo and offline use only, never in cloud mode)
    document.getElementById('btn-reload-mocks').addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        if (db.mode === 'supabase') {
            showToast('Demo data is not available for cloud farms.', 'info');
            return;
        }
        if (!(await confirmDialog({ title: 'Replace everything with demo data?', message: 'This DELETES all your current cattle, history, tasks and paddocks, and replaces them with demo data. This cannot be undone. Export a backup first.', confirmLabel: 'Replace with demo data', danger: true }))) return;

        await runSave(btn, async () => {
            // Keep a copy so a failure part-way can be put back.
            const snapshot = {
                cattle: await db.getAllCattle(),
                tasks: await db.getAllTasks(),
                paddocks: await db.getAllPaddocks()
            };
            try {
                await db.clearAllCattle();
                for (const t of snapshot.tasks) await db.deleteTask(t.id);
                await db.bulkSaveCattle(MOCK_CATTLE);
                for (const task of MOCK_TASKS) await db.saveTask({ ...task });
                await db.savePaddocks(MOCK_PADDOCKS);
                await db.saveSetting('paddocks_seeded', true);
            } catch (err) {
                try {
                    await db.clearAllCattle();
                    for (const t of await db.getAllTasks()) await db.deleteTask(t.id);
                    await db.bulkSaveCattle(snapshot.cattle);
                    for (const t of snapshot.tasks) await db.saveTask({ ...t });
                    await db.savePaddocks(snapshot.paddocks);
                } catch (restoreErr) {
                    console.error('Could not put the herd back after a failed demo load:', restoreErr);
                    throw new Error(`${err.message}. Your previous data could not be fully put back, so restore from your backup.`);
                }
                throw new Error(`${err.message}. Your previous data was put back.`);
            }

            await loadAppState();
            renderDashboard();
            renderCattleHerd();
            renderPasturesView();
            renderTasks();
            showToast("Demo data loaded successfully (" + MOCK_CATTLE.length + " cattle records).", 'success');
        }, 'Could not load demo data');
    });

    applyEmergencyCard();
}

/**
 * Shows the Emergency card only to people who may use it, and removes the
 * demo-data button in cloud mode. The card's own text is set here because it
 * differs by mode.
 */
function applyEmergencyCard() {
    document.body.dataset.mode = db.mode;
    const wipeBtn = document.getElementById('btn-clear-db');
    const mockBtn = document.getElementById('btn-reload-mocks');
    if (!wipeBtn) return;
    const card = wipeBtn.closest('.settings-card');
    const cloud = db.mode === 'supabase';
    const allowed = !cloud || (db.isFarmAdmin() && !db.supportMode);
    if (card) {
        card.classList.toggle('is-hidden', !allowed);
        const text = card.querySelector('p');
        if (text) {
            text.textContent = cloud
                ? 'Delete every animal and its history from this farm. Tasks, paddocks and settings are kept. You will be asked to type the farm name. Download a backup first.'
                : 'Delete every animal and its history stored on this computer, or replace everything with demo data. Export a backup first.';
        }
    }
    if (mockBtn) mockBtn.classList.toggle('is-hidden', cloud);
}

/**
 * The herd as an Excel sheet with the same columns as the template (no photos or history),
 * so it can be changed in Excel and imported again.
 */
function exportHerdToExcel() {
    if (currentCattleList.length === 0) {
        showToast("No cattle records found to export.", 'info');
        return;
    }
    const rows = currentCattleList.map(c => {
        const weight = weightSummary(c);
        return [
            c.tagId, c.otherId, c.name, c.breed, c.gender, c.dob, c.status,
            (currentPaddockList.find(p => p.id === c.pasture) || {}).name || c.pasture,
            c.pregnant ? 'TRUE' : 'FALSE', c.expectedCalvingDate, c.inseminationMethod, c.dam, c.sire,
            weight ? weight.latest.kg : '', c.purchaseDate, c.purchasePrice || '', c.supplier, c.saleDate, c.salePrice || '', c.buyer
        ];
    });
    saveBlob(writeXlsx([HERD_SHEET_HEADERS, ...rows], { sheetName: 'Herd', widths: HERD_SHEET_WIDTHS }), `cattleitics_herd_${todayLocal()}.xlsx`);
}

/**
 * JSON Exporter (Includes pictures and full histories!)
 */
const BACKUP_SCHEMA_VERSION = 2;

/**
 * For a backup: photos kept as links (cloud file storage) are fetched and put
 * inside the file as pictures, so the backup still has them if the cloud copy
 * is ever gone. A photo that cannot be fetched keeps its link.
 */
async function cattleWithPhotosInside(list) {
    const out = [];
    for (const cow of list) {
        if (typeof cow.image === 'string' && /^https?:/.test(cow.image)) {
            try {
                const res = await fetch(cow.image);
                if (!res.ok) throw new Error('HTTP ' + res.status);
                const blob = await res.blob();
                const dataUrl = await new Promise((resolve, reject) => {
                    const reader = new FileReader();
                    reader.onload = () => resolve(reader.result);
                    reader.onerror = () => reject(reader.error);
                    reader.readAsDataURL(blob);
                });
                out.push({ ...cow, image: dataUrl });
                continue;
            } catch (err) { console.warn('Photo of ' + cow.tagId + ' left as a link in the backup:', err && err.message); }
        }
        out.push(cow);
    }
    return out;
}

async function exportHerdToJSON() {
    if (currentCattleList.length === 0 && currentPaddockList.length === 0 && currentTaskList.length === 0) {
        showToast("No records found to export.", 'info');
        return;
    }

    let farmLocation = null;
    try { farmLocation = await db.getSetting('farm_location'); } catch (err) { console.warn("Could not read farm location for the backup:", err.message); }

    const backupData = {
        schemaVersion: BACKUP_SCHEMA_VERSION,
        farmName: document.querySelector('.logo-text span').textContent,
        exportDate: new Date().toISOString(),
        farm_location: farmLocation,
        price_table: currentPriceTable,
        dose_products: currentDoseProducts,
        cattle: await cattleWithPhotosInside(currentCattleList),
        tasks: currentTaskList,
        paddocks: currentPaddockList
    };

    const blob = new Blob([JSON.stringify(backupData, null, 2)], { type: 'application/json' });
    const link = document.createElement('a');
    const dateStr = todayLocal();
    link.href = URL.createObjectURL(blob);
    link.setAttribute('download', `cattleitics_backup_${dateStr}.json`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    recordBackupDone();
}

/**
 * Checks the shape of a JSON backup. Returns a plain-English problem, or
 * null if the file is safe to restore.
 */
function validateBackupFile(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return 'it does not look like a Cattleitics backup.';
    if (!Array.isArray(data.cattle)) return 'the list of animals ("cattle") is missing.';
    for (let i = 0; i < data.cattle.length; i++) {
        const c = data.cattle[i];
        if (!c || typeof c !== 'object' || typeof c.tagId !== 'string' || !normaliseTag(c.tagId)) {
            return `animal number ${i + 1} has no ear tag.`;
        }
        if (c.history !== undefined && !Array.isArray(c.history)) return `the history of animal ${c.tagId} is not a list.`;
    }
    if (data.tasks !== undefined) {
        if (!Array.isArray(data.tasks)) return 'the task list is not a list.';
        for (let i = 0; i < data.tasks.length; i++) {
            const t = data.tasks[i];
            if (!t || typeof t !== 'object' || typeof t.title !== 'string' || !t.title.trim()) return `task number ${i + 1} has no title.`;
        }
    }
    if (data.paddocks !== undefined) {
        if (!Array.isArray(data.paddocks)) return 'the paddock list is not a list.';
        for (let i = 0; i < data.paddocks.length; i++) {
            const p = data.paddocks[i];
            if (!p || typeof p !== 'object' || typeof p.id !== 'string' || !p.id || typeof p.name !== 'string') return `paddock number ${i + 1} has no id or name.`;
        }
    }
    return null;
}

/**
 * General parser for file inputs (JSON/CSV).
 */
function importDataFile(file) {
    if (!canChangeNow()) return;
    const reader = new FileReader();
    const lowerName = file.name.toLowerCase();

    if (lowerName.endsWith('.json')) {
        reader.onload = async (event) => {
            let parsed;
            try {
                parsed = JSON.parse(event.target.result);
            } catch (err) {
                console.error("JSON Import Error:", err);
                showToast("Failed to read this file. Ensure it is a valid Cattleitics backup (.json).", 'error');
                return;
            }
            // Check the whole file before anything is written.
            const problem = validateBackupFile(parsed);
            if (problem) {
                showToast("This file is not a usable backup: " + problem + "\n\nNothing was changed.", 'error');
                return;
            }

            const existingTags = new Set(currentCattleList.map(c => normaliseTag(c.tagId)));
            const newAnimals = parsed.cattle.filter(c => !existingTags.has(normaliseTag(c.tagId))).length;
            const existingPaddockIds = new Set(currentPaddockList.map(p => p.id));
            const backupPaddocks = Array.isArray(parsed.paddocks) ? parsed.paddocks : [];
            const newPaddocks = backupPaddocks.filter(p => !existingPaddockIds.has(p.id));
            const taskKey = t => [t.title, t.dueDate, t.targetCattle].map(v => String(v || '').trim().toLowerCase()).join('|');
            const knownTaskKeys = new Set(currentTaskList.map(taskKey));
            const newTasks = [];
            (Array.isArray(parsed.tasks) ? parsed.tasks : []).forEach(t => {
                const k = taskKey(t);
                if (!knownTaskKeys.has(k)) { knownTaskKeys.add(k); newTasks.push(t); }
            });

            const preview = `This backup has ${parsed.cattle.length} animals (${newAnimals} new, ${parsed.cattle.length - newAnimals} already here and will be updated), `
                + `${backupPaddocks.length} paddocks (${newPaddocks.length} new) and ${(parsed.tasks || []).length} tasks (${newTasks.length} new).\n\n`
                + 'Nothing is deleted. Animals not in the file are left as they are.';
            if (!(await confirmDialog({ title: 'Restore this backup?', message: preview, confirmLabel: 'Restore' }))) return;

            const currentName = (document.querySelector('.logo-text span').textContent || '').trim();
            let renameFarm = false;
            if (parsed.farmName && String(parsed.farmName).trim() && String(parsed.farmName).trim() !== currentName) {
                renameFarm = await confirmDialog({
                    title: 'Rename your farm?',
                    message: `The backup is from a farm called "${parsed.farmName}". Your farm is called "${currentName}".`,
                    confirmLabel: `Rename to "${parsed.farmName}"`,
                    cancelLabel: `Keep "${currentName}"`
                });
            }

            let result = null;
            const done = await runSave(document.getElementById('csv-import-box'), async () => {
                // Paddocks first, so the animals' pasture ids have something to point at.
                for (const p of newPaddocks) await db.savePaddock(p);
                result = await importCattle(parsed.cattle);
                for (const t of newTasks) {
                    const { id, ...fresh } = t; // ids from another farm mean nothing here
                    await db.saveTask(fresh);
                }
                if (parsed.farm_location) {
                    let current = null;
                    try { current = await db.getSetting('farm_location'); } catch (e) { /* ignore */ }
                    if (!current) await db.saveSetting('farm_location', parsed.farm_location);
                }
                if (parsed.price_table && typeof parsed.price_table === 'object' && !currentPriceTable) await db.saveSetting('price_table', parsed.price_table);
                if (Array.isArray(parsed.dose_products) && currentDoseProducts.length === 0) await db.saveSetting('dose_products', parsed.dose_products);
                if (renameFarm) {
                    const name = String(parsed.farmName).trim();
                    if (db.mode === 'supabase' && db.farmId) await db.updateFarm({ name });
                    await db.saveSetting('farm_name', name);
                }
                await loadAppState();
                renderDashboard();
                renderCattleHerd();
                renderPasturesView();
                renderTasks();
            }, 'Could not restore this backup');

            if (done) {
                showToast(`Restored: ${result.added} animals added, ${result.updated} updated, ${newPaddocks.length} paddocks added, ${newTasks.length} tasks added. Cattle that were not in the file were left as they are.`, 'success');
            }
        };
        reader.readAsText(file);

    } else if (isSpreadsheetName(lowerName)) {
        (async () => {
            let outcome;
            try {
                outcome = await importSpreadsheet(await readSpreadsheetFile(file));
            } catch (err) {
                console.error("Spreadsheet import error:", err);
                showToast(`The spreadsheet could not be imported: ${(err && err.message) || err}`, 'error');
                try { await loadAppState(); } catch (e2) { /* keep what we have */ }
                return;
            }
            if (!outcome) return;   // cancelled at the check
            const { parsed, result } = outcome;
            const problems = describeCsvProblems(parsed);
            if (result) {
                await loadAppState();
                renderDashboard();
                renderCattleHerd();
                renderPasturesView();
                showToast(`Imported: ${result.added} cattle added, ${result.updated} updated. Existing photos and history were kept, and cattle that were not in the file were left as they are.` + (problems ? '\n\n' + problems : ''), 'success');
            } else {
                showToast('No animals were imported.\n\n' + problems, 'error');
            }
        })();
    } else {
        showToast(SPREADSHEET_FILE_HINT, 'error');
    }
}

/**
 * ==================== HELPER UTILITIES ====================
 */

function formatCurrencyZAR(value) {
    if (value === null || value === undefined || isNaN(value)) return 'R0';
    return 'R' + Number(value).toLocaleString('en-ZA', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
}

/** Plain-words text for the sidebar storage badge. */
function storageLabel(database) {
    if (database.mode === 'supabase') return 'Saved online';
    if (database.mode === 'server') return 'Saved on this computer';
    if (/unreachable/i.test(database.storageMode || '')) return 'Online service not reachable, saved in this browser only';
    return 'Saved in this browser only';
}

function getPaddockName(paddockId) {
    const paddock = currentPaddockList.find(p => p.id === paddockId);
    if (!paddockId) return 'No paddock yet';
    return paddock ? paddock.name : 'Unknown paddock';
}

/** Pseudo-paddock used to group animals that are not in any paddock. */
const UNASSIGNED_PADDOCK = { id: '', name: 'Unassigned', unassigned: true };

/** True when an animal has no paddock yet (or its paddock no longer exists). */
function isUnassigned(cow) {
    return !cow.pasture || !currentPaddockList.some(p => p.id === cow.pasture);
}

/** Active animals in a paddock; the Unassigned group when the paddock is the pseudo one. */
function cattleInPaddock(paddock) {
    return currentCattleList.filter(c => c.status === 'Active' && (paddock.unassigned ? isUnassigned(c) : c.pasture === paddock.id));
}

/** A card for animals with no paddock, shaped like a paddock cell. */
function buildUnassignedCell(cows, onClick) {
    const cell = document.createElement('div');
    cell.className = 'paddock-cell category-grassland unassigned-cell';
    cell.dataset.id = '';
    makeActivatable(cell);
    cell.innerHTML = `
        <div class="paddock-icon"><i class="fa-solid fa-circle-question"></i></div>
        <div>
            <div class="paddock-name">Unassigned</div>
            <div class="paddock-type">No paddock yet</div>
        </div>
        <div class="paddock-count">${cows.length} <span style="font-size: 0.75rem; font-weight: normal; color: var(--text-muted);">head</span></div>
    `;
    cell.addEventListener('click', () => onClick(cell));
    return cell;
}

function getPaddockIcon(category) {
    switch (category) {
        case 'Homestead': return 'fa-house-chimney';
        case 'Riverine': return 'fa-water';
        case 'Ridge': return 'fa-mountain';
        case 'Wooded': return 'fa-tree';
        case 'Grassland': return 'fa-wheat-awn';
        default: return 'fa-compass';
    }
}

/** Today's date as YYYY-MM-DD in the device's own time zone (not UTC, which is a day behind in the early morning in South Africa). */
function todayLocal() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Parses a YYYY-MM-DD date. Returns null when it is empty or not a real date. */
function parseDob(dobString) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dobString || '').trim());
    if (!m) return null;
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return Number.isNaN(d.getTime()) ? null : d;
}

/** Age in whole months, or null when the date of birth is not known. */
function computeAgeMonths(dobString) {
    const dob = parseDob(dobString);
    if (!dob) return null;
    const now = new Date();
    let months = (now.getFullYear() - dob.getFullYear()) * 12 + (now.getMonth() - dob.getMonth());
    if (now.getDate() < dob.getDate()) months -= 1;
    if (dob > now) return null; // a date of birth in the future is not an age
    return Math.max(0, months);
}

function formatAgeString(dobString) {
    const totalMonths = computeAgeMonths(dobString);
    if (totalMonths === null) {
        const dob = parseDob(dobString);
        return dob && dob > new Date() ? 'Date of birth in the future' : 'Unknown';
    }
    
    if (totalMonths < 1) {
        return 'Calf (<1 mo)';
    } else if (totalMonths < 12) {
        return `${totalMonths} month${totalMonths > 1 ? 's' : ''}`;
    } else {
        const years = Math.floor(totalMonths / 12);
        const remainingMonths = totalMonths % 12;
        if (remainingMonths === 0) {
            return `${years} year${years > 1 ? 's' : ''}`;
        }
        return `${years} yr ${remainingMonths} mo`;
    }
}

/**
 * ==================== MESSAGES AND DIALOGS (no alert, confirm or prompt) ====================
 */

/**
 * Shows a short message. "success" and "info" announce politely and go away after
 * about four seconds; "error" stays until dismissed and is announced at once.
 * options: { actionLabel, onAction, duration } adds a button (such as Undo) and sets how
 * long the message stays, in milliseconds.
 * Returns a function that removes the message.
 */
function showToast(message, type, options) {
    options = options || {};
    type = type || 'success';
    const isError = type === 'error';
    const region = document.getElementById(isError ? 'toast-alert' : 'toast-status');
    let text = String(message === null || message === undefined ? '' : message);
    // Every blocked change in read-only mode shows the same single message
    if (text.indexOf(READ_ONLY_MESSAGE) !== -1) text = READ_ONLY_MESSAGE;
    if (!region) { console.warn(text); return function () {}; }

    // The same message twice in a row is shown once.
    const existing = options.actionLabel ? null : [...region.querySelectorAll('.toast-message')].find(el => el.textContent === text);
    if (existing) return function () {};

    const toast = document.createElement('div');
    toast.className = 'toast toast-' + type;
    const body = document.createElement('span');
    body.className = 'toast-message';
    body.textContent = text;
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'toast-close';
    close.setAttribute('aria-label', 'Dismiss message');
    close.innerHTML = '<i class="fa-solid fa-xmark" aria-hidden="true"></i>';
    toast.appendChild(body);
    if (options.actionLabel && typeof options.onAction === 'function') {
        const action = document.createElement('button');
        action.type = 'button';
        action.className = 'toast-action';
        action.textContent = options.actionLabel;
        action.addEventListener('click', () => { dismiss(); options.onAction(); });
        toast.appendChild(action);
    }
    toast.appendChild(close);
    region.appendChild(toast);
    while (region.children.length > 4) region.removeChild(region.firstChild);

    let timer = null;
    const dismiss = function () {
        if (timer) clearTimeout(timer);
        if (toast.parentNode) toast.parentNode.removeChild(toast);
    };
    close.addEventListener('click', dismiss);
    if (!isError) timer = setTimeout(dismiss, options.duration || Math.min(10000, 4000 + Math.max(0, text.length - 80) * 40));
    return dismiss;
}

/** Removes the inline messages from a form (or any container) and the invalid marks on its fields. */
function clearFormError(form) {
    if (!form) return;
    form.querySelectorAll('.field-error').forEach(el => el.remove());
    form.querySelectorAll('[aria-invalid="true"]').forEach(el => {
        el.removeAttribute('aria-invalid');
        el.removeAttribute('aria-describedby');
    });
}

/**
 * Shows a validation message next to the field (or at the top of the form when
 * no field is given), marks the field invalid and moves focus to it.
 */
function showFormError(form, message, field) {
    if (!form) { showToast(message, 'error'); return; }
    clearFormError(form);
    const box = document.createElement('div');
    box.className = 'field-error';
    box.setAttribute('role', 'alert');
    box.id = (form.id || 'form') + '-error';
    box.textContent = message;
    if (field && field.parentNode) {
        field.setAttribute('aria-invalid', 'true');
        field.setAttribute('aria-describedby', box.id);
        field.parentNode.insertBefore(box, field.nextSibling);
        const clear = () => { clearFormError(form); field.removeEventListener('input', clear); field.removeEventListener('change', clear); };
        field.addEventListener('input', clear);
        field.addEventListener('change', clear);
        if (typeof field.focus === 'function') field.focus();
    } else {
        form.insertBefore(box, form.firstChild);
    }
    if (typeof box.scrollIntoView === 'function') box.scrollIntoView({ block: 'nearest' });
}

let confirmResolver = null;
let confirmDialogBound = false;

/**
 * One styled "are you sure?" dialog for the whole app.
 *   const ok = await confirmDialog({ title, message, confirmLabel, cancelLabel, danger, requireText, extraLabel, onExtra });
 * Resolves true on confirm and false on Cancel, Escape or a tap outside.
 * requireText: the confirm button stays disabled until that exact text is typed.
 * extraLabel/onExtra: an optional third button that runs onExtra and leaves the dialog open.
 */
function confirmDialog(options) {
    const o = options || {};
    bindConfirmDialog();
    if (confirmResolver) settleConfirm(false);

    document.getElementById('confirm-title').textContent = o.title || 'Are you sure?';
    document.getElementById('confirm-message').textContent = o.message || '';
    const ok = document.getElementById('confirm-ok');
    const cancel = document.getElementById('confirm-cancel');
    const extra = document.getElementById('confirm-extra');
    const group = document.getElementById('confirm-require-group');
    const input = document.getElementById('confirm-require-input');

    ok.textContent = o.confirmLabel || 'OK';
    ok.className = 'btn ' + (o.danger ? 'btn-danger' : 'btn-gold');
    cancel.textContent = o.cancelLabel || 'Cancel';
    extra.hidden = !o.extraLabel;
    extra.textContent = o.extraLabel || '';
    extra.onclick = o.onExtra ? async () => {
        extra.disabled = true;
        try { await o.onExtra(); } finally { extra.disabled = false; }
    } : null;

    const required = o.requireText ? String(o.requireText).trim() : '';
    group.hidden = !required;
    input.value = '';
    document.getElementById('confirm-require-label').textContent = required ? `Type "${required}" to confirm` : '';
    ok.disabled = !!required;
    input.oninput = () => { ok.disabled = input.value.trim() !== required; };

    return new Promise(resolve => {
        confirmResolver = resolve;
        openModal('confirm-dialog', { focusEl: required ? input : (o.danger ? cancel : ok) });
    });
}

function settleConfirm(result) {
    const resolve = confirmResolver;
    confirmResolver = null;
    closeModal('confirm-dialog');
    if (resolve) resolve(result);
}

function bindConfirmDialog() {
    if (confirmDialogBound) return;
    confirmDialogBound = true;
    document.getElementById('confirm-ok').addEventListener('click', () => {
        if (!document.getElementById('confirm-ok').disabled) settleConfirm(true);
    });
    document.getElementById('confirm-cancel').addEventListener('click', () => settleConfirm(false));
    document.getElementById('confirm-require-input').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            if (!document.getElementById('confirm-ok').disabled) settleConfirm(true);
        }
    });
}

/**
 * ==================== KEYBOARD AND SCREEN READER HELPERS ====================
 */

/** Makes a clickable element reachable and usable from the keyboard (Enter or Space act as a click). */
function makeActivatable(el, label) {
    if (!el) return el;
    el.setAttribute('role', 'button');
    el.tabIndex = 0;
    if (label) el.setAttribute('aria-label', label);
    return el;
}

/** "GT002, Nandi": how an animal is named to a screen reader. */
function cowLabel(cow) {
    return String(cow.tagId) + (cow.name ? ', ' + cow.name : '');
}

let activationKeysBound = false;
function bindActivationKeys() {
    if (activationKeysBound) return;
    activationKeysBound = true;
    document.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        const el = e.target;
        if (!el || !el.matches || !el.matches('[role="button"]:not(button):not(a), [role="checkbox"]')) return;
        e.preventDefault();
        el.click();
    });
    // Skip link: move focus to the main area without changing the address
    const skip = document.querySelector('.skip-link');
    if (skip) {
        skip.addEventListener('click', (e) => {
            e.preventDefault();
            const main = document.getElementById('main');
            if (main) main.focus();
        });
    }
}

/** Shows one tab of the animal profile and keeps the tab semantics in step. */
function selectProfileTab(index) {
    const tabs = [...document.querySelectorAll('.profile-tabs .tab-btn')];
    tabs.forEach((btn, i) => {
        const on = i === index;
        btn.classList.toggle('active', on);
        btn.setAttribute('aria-selected', on ? 'true' : 'false');
        btn.tabIndex = on ? 0 : -1;
        const panel = document.getElementById(btn.dataset.tab);
        if (panel) panel.classList.toggle('active', on);
    });
}

/**
 * ==================== MODALS (one open/close helper for every dialog) ====================
 * openModal/closeModal give every modal the same behaviour: focus moves in on
 * open and returns to whatever opened it, Tab stays inside, Escape and a tap
 * on the backdrop ask to close (and ask "Discard changes?" when a form was
 * edited), and the page behind does not scroll.
 */
const modalStack = [];          // open modals, the last one is on top: { id, opener, snapshot }
const suspendedModals = {};     // a form hidden on purpose (drawing a boundary) that will come back
let pendingOpener = null;       // set when one modal hands over to another

const FOCUSABLE_SELECTOR = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function isShown(el) {
    return !!(el && (el.offsetWidth || el.offsetHeight || el.getClientRects().length));
}

function modalFocusables(overlay) {
    return [...overlay.querySelectorAll(FOCUSABLE_SELECTOR)].filter(isShown);
}

/** A text fingerprint of the form inside a modal, to tell whether anything was typed since it opened. */
function modalFormSnapshot(overlay) {
    const form = overlay.querySelector('form');
    if (!form) return null;
    let snap = [...form.elements].map(el => (el.id || el.name || el.tagName) + '=' + ((el.type === 'checkbox' || el.type === 'radio') ? el.checked : el.value)).join('|');
    const photo = overlay.querySelector('#form-photo-preview');
    if (photo) snap += '|photo=' + (photo.style.backgroundImage || '').length;
    return snap;
}

function getModalOpener(id) {
    const entry = modalStack.find(m => m.id === id);
    return entry ? entry.opener : null;
}

/**
 * Opens a modal. options: focusEl (what gets focus), opener (what gets focus
 * again on close), resume (bring back a form hidden with suspend).
 */
function openModal(id, options) {
    options = options || {};
    const overlay = document.getElementById(id);
    if (!overlay || modalStack.some(m => m.id === id)) return;

    let entry = options.resume ? suspendedModals[id] : null;
    delete suspendedModals[id];
    if (!entry) {
        entry = { id, opener: options.opener || pendingOpener || document.activeElement, snapshot: modalFormSnapshot(overlay) };
    }
    pendingOpener = null;

    modalStack.forEach(m => { const lower = document.getElementById(m.id); if (lower) lower.inert = true; });
    modalStack.push(entry);
    modalHistoryPush(id);
    overlay.classList.add('active');
    document.documentElement.classList.add('modal-open');
    document.body.classList.add('modal-open');

    const card = overlay.querySelector('.modal-card');
    const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    let target = options.focusEl;
    if (!target && !coarse) {
        // On a phone the keyboard would cover the form, so the dialog itself gets focus there.
        target = overlay.querySelector('form input:not([type="hidden"]):not([disabled]), form select:not([disabled]), form textarea:not([disabled])');
        if (!isShown(target)) target = null;
    }
    target = target || card;
    if (target && typeof target.focus === 'function') target.focus();
}

/**
 * Closes a modal and gives focus back to what opened it. options.suspend keeps
 * the form's state so openModal(id, { resume: true }) can bring it back.
 */
function closeModal(id, options) {
    options = options || {};
    const overlay = document.getElementById(id);
    if (overlay) {
        overlay.classList.remove('active');
        overlay.inert = false;
    }
    const index = modalStack.findIndex(m => m.id === id);
    if (index === -1) return;
    if (id === 'import-modal' && importReviewResolver) importReviewResolver(null);
    const entry = modalStack.splice(index, 1)[0];
    modalHistoryRelease(id);
    if (options.suspend) suspendedModals[id] = entry;

    const top = modalStack[modalStack.length - 1];
    if (top) {
        const topOverlay = document.getElementById(top.id);
        if (topOverlay) topOverlay.inert = false;
    } else {
        document.documentElement.classList.remove('modal-open');
        document.body.classList.remove('modal-open');
    }

    if (options.suspend || options.restoreFocus === false) return;
    const opener = entry.opener;
    if (opener && opener.isConnected && isShown(opener) && typeof opener.focus === 'function') {
        opener.focus();
    } else if (top) {
        const topCard = document.querySelector('#' + top.id + ' .modal-card');
        if (topCard) topCard.focus();
    }
}

/** Closes every open modal (after sign-out or a change of farm). */
function closeAllModals() {
    if (confirmResolver) settleConfirm(false);
    [...modalStack].reverse().forEach(m => closeModal(m.id, { restoreFocus: false }));
    document.querySelectorAll('.modal-overlay.active').forEach(m => { m.classList.remove('active'); m.inert = false; });
    Object.keys(suspendedModals).forEach(k => delete suspendedModals[k]);
    document.documentElement.classList.remove('modal-open');
    document.body.classList.remove('modal-open');
}

/** A request to close (Escape, tap outside): asks first when a form has unsaved changes. */
async function requestCloseModal(id) {
    if (id === 'confirm-dialog') { settleConfirm(false); return; }
    const entry = modalStack.find(m => m.id === id);
    const overlay = document.getElementById(id);
    if (entry && overlay && entry.snapshot !== null && modalFormSnapshot(overlay) !== entry.snapshot) {
        const discard = await confirmDialog({
            title: 'Discard changes?',
            message: 'You have unsaved changes in this form. If you close it now, they will be lost.',
            confirmLabel: 'Discard',
            cancelLabel: 'Keep editing',
            danger: true
        });
        if (!discard) return;
    }
    closeModal(id);
}

/*
 * The phone's Back button. While any pop-up is open the app keeps one extra step in the
 * browser history, so Back closes the top pop-up (like its X) instead of leaving the app.
 * When the last pop-up is closed another way, that step is taken back quietly.
 */
let viewFromHistory = false;    // a change of screen caused by Back, which must not add a history step
let modalHistoryHeld = false;   // the extra history step is in place
let modalHistoryIgnore = 0;     // Back moves made by the app itself, to be ignored

function modalHistoryHold() {
    // A quiet Back is still on its way: the step is added once it has landed (see popstate)
    if (modalHistoryHeld || modalHistoryIgnore > 0) return;
    try { history.pushState({ modal: true }, ''); modalHistoryHeld = true; } catch (e) { /* history not available */ }
}

function modalHistoryPush() { modalHistoryHold(); }

function modalHistoryRelease() {
    // Wait a moment: one pop-up often closes just as the next one opens
    setTimeout(() => {
        if (!modalHistoryHeld || modalStack.length > 0) return;
        modalHistoryHeld = false;
        modalHistoryIgnore++;
        try { history.back(); } catch (e) { modalHistoryIgnore--; }
    }, 0);
}

/** Waits (at most a second) for the quiet Back to land: it would cancel a reload started before that. */
async function modalHistorySettled() {
    for (let i = 0; i < 50 && (modalHistoryHeld || modalHistoryIgnore > 0); i++) await new Promise(r => setTimeout(r, 20));
}

window.addEventListener('popstate', async () => {
    if (modalHistoryIgnore > 0) {
        modalHistoryIgnore--;
        if (modalStack.length > 0) modalHistoryHold();
        return;
    }
    modalHistoryHeld = false;
    const top = modalStack[modalStack.length - 1];
    if (!top) {
        // Nothing is open, so Back means the screen before this one
        const wanted = (history.state && history.state.view) || 'dashboard-view';
        const showing = document.querySelector('.app-view.active');
        if (showing && showing.id !== wanted && document.querySelector('.nav-item[data-target="' + wanted + '"]')) {
            viewFromHistory = true;
            try { showView(wanted); } finally { viewFromHistory = false; }
        }
        return;
    }
    await requestCloseModal(top.id);
    // Something is still open (a pop-up underneath, or "Keep editing" was chosen)
    if (modalStack.length > 0) modalHistoryHold();
});

let modalKeysBound = false;
function bindModalKeys() {
    if (modalKeysBound) return;
    modalKeysBound = true;
    document.addEventListener('keydown', (e) => {
        const top = modalStack[modalStack.length - 1];
        if (!top) return;
        const overlay = document.getElementById(top.id);
        if (!overlay) return;
        if (e.key === 'Escape') {
            e.preventDefault();
            requestCloseModal(top.id);
            return;
        }
        if (e.key !== 'Tab') return;
        const card = overlay.querySelector('.modal-card');
        const items = modalFocusables(overlay);
        if (items.length === 0) { e.preventDefault(); if (card) card.focus(); return; }
        const first = items[0];
        const last = items[items.length - 1];
        const active = document.activeElement;
        if (!overlay.contains(active)) {
            e.preventDefault();
            first.focus();
        } else if (e.shiftKey && (active === first || active === card)) {
            e.preventDefault();
            last.focus();
        } else if (!e.shiftKey && active === last) {
            e.preventDefault();
            first.focus();
        }
    });
}

/**
 * Escapes text before it is placed into HTML, so names and notes typed by a
 * user can never run as code in someone else's browser.
 */
function esc(value) {
    if (value === null || value === undefined) return '';
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

/** Makes sure an animal has the text fields the screens read (a missing breed or status must not blank the herd view). */
function normaliseCow(cow) {
    const c = { ...cow };
    c.tagId = String(c.tagId === null || c.tagId === undefined ? '' : c.tagId);
    c.name = c.name || '';
    c.breed = String(c.breed || 'Unknown');
    c.gender = String(c.gender || 'Cow');
    c.status = String(c.status || 'Active');
    if (!Array.isArray(c.history)) c.history = [];
    return c;
}

/** One rule for ear tags everywhere: trimmed and upper case. */
function normaliseTag(value) {
    return String(value === null || value === undefined ? '' : value).trim().toUpperCase();
}

/** A new unique id (used for history entries so they never collide). */
function newId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    // Fallback for very old browsers: RFC 4122 version 4 shape.
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, ch => {
        const r = Math.random() * 16 | 0;
        return (ch === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
    });
}

/** A deep copy, so a record can be changed and saved without touching the one on screen. */
function cloneRecord(record) {
    return (typeof structuredClone === 'function') ? structuredClone(record) : JSON.parse(JSON.stringify(record));
}

/** Builds a history entry with its own unique id. */
function newHistoryEntry(date, type, description, performer, details) {
    const entry = { id: newId(), date, type, description, performer: performer || '' };
    if (details) entry.details = details;
    return entry;
}

/**
 * Runs a save action with a visible error, a disabled submit button while it
 * runs, and protection against a double click. `el` is the form or button.
 * Returns true when the action finished without an error.
 */
async function runSave(el, action, errorLabel = 'Could not save') {
    if (el && el.dataset && el.dataset.saving === '1') return false;
    // Cloud mode cannot save without a connection; say so instead of failing slowly.
    if (db.mode === 'supabase' && navigator.onLine === false) {
        showToast('You are offline, so this cannot be saved. Try again when the connection is back.', 'error');
        return false;
    }
    const buttons = !el ? [] : (el.matches('button, input') ? [el]
        : [...el.querySelectorAll('button[type="submit"], button:not([type]), input[type="submit"]')]);
    if (el && el.dataset) el.dataset.saving = '1';
    if (el && el.classList) el.classList.add('is-busy');
    const restore = setBusy(buttons);
    try {
        await action();
        return true;
    } catch (err) {
        console.error(errorLabel, err);
        showToast(`${errorLabel}: ${(err && err.message) ? err.message : err}`, 'error');
        // Show what is really stored, in case part of the action did go through.
        try { await loadAppState(); } catch (e) { /* offline: keep what we have */ }
        return false;
    } finally {
        if (el && el.dataset) delete el.dataset.saving;
        if (el && el.classList) el.classList.remove('is-busy');
        restore();
    }
}

/** Name recorded against history entries made by the signed-in person. */
function currentPerformer() {
    return db.userName || (db.user && db.user.email) || 'Farm staff';
}

const CSV_IMPORT_NOTE = 'Profile imported from a spreadsheet.';
const OLD_IMPORT_NOTE = 'Profile imported via CSV spreadsheet.';   // what it said before Excel files

/**
 * Saves imported cattle without destroying anything: animals are matched by
 * tag, existing photos and history are kept, and animals that are not in the
 * file are left untouched.
 */
async function importCattle(incoming) {
    await flushPendingOps();
    const existing = new Map((await db.getAllCattle()).map(c => [normaliseTag(c.tagId), c]));
    const key = h => [h.date || '', h.type || '', h.description || ''].join('|');
    // A cell counts as "present" only if it has a value (false and 0 do).
    const isBlank = v => v === undefined || v === null || v === '' || (typeof v === 'number' && Number.isNaN(v));
    const present = obj => Object.fromEntries(Object.entries(obj).filter(([, v]) => !isBlank(v)));
    // Defaults are applied when an animal is created, never when it is updated.
    const newAnimalDefaults = {
        otherId: '', name: '', breed: 'Nguni', gender: 'Cow', dob: '', status: 'Active', pasture: '',
        pregnant: false, expectedCalvingDate: null, inseminationMethod: null, dam: '', sire: '',
        purchaseDate: '', purchasePrice: 0, supplier: '', saleDate: null, salePrice: null, buyer: null, image: ''
    };
    const seenTags = new Set();
    const merged = [];
    incoming.forEach(raw => {
        if (!raw || !normaliseTag(raw.tagId)) return;
        const tag = normaliseTag(raw.tagId);
        if (seenTags.has(tag)) return; // same tag twice in one file: first row wins
        seenTags.add(tag);
        const patch = present({ ...raw, tagId: tag });
        if (patch.dam) patch.dam = normaliseTag(patch.dam);
        if (patch.sire) patch.sire = normaliseTag(patch.sire);
        const old = existing.get(tag);
        if (!old) {
            merged.push({ ...newAnimalDefaults, ...patch, history: raw.history || [], isNew: true });
            return;
        }
        const oldHistory = old.history || [];
        const seen = new Set(oldHistory.map(key));
        const seenIds = new Set(oldHistory.map(h => String(h.id)));
        const lastWeight = weightSummary(old);
        const sameWeight = h => h.details && h.details.estimated && lastWeight && lastWeight.latest.kg === h.details.weightKg;   // an export imported back
        const extra = (raw.history || []).filter(h => h.description !== CSV_IMPORT_NOTE && h.description !== OLD_IMPORT_NOTE && !seenIds.has(String(h.id)) && !seen.has(key(h)) && !sameWeight(h));
        delete patch.history;
        delete patch.image;
        merged.push({ ...old, ...patch, tagId: old.tagId, image: raw.image || old.image || '', history: [...oldHistory, ...extra] });
    });
    const toSave = merged.map(({ isNew, ...cow }) => cow);
    await db.bulkSaveCattle(toSave);
    return { added: merged.filter(c => c.isNew).length, updated: merged.filter(c => !c.isNew).length };
}

/**
 * Pre-populates and opens the Paddock form modal overlay.
 */
/**
 * Pre-populates and opens the Paddock form modal overlay.
 */
function openPaddockFormModal(paddockId = null) {
    const form = document.getElementById('paddock-add-edit-form');
    const title = document.getElementById('paddock-modal-title');
    const idField = document.getElementById('paddock-id-field');
    const boundaryStatus = document.getElementById('paddock-boundary-status');

    form.reset();
    idField.value = '';
    document.getElementById('paddock-coordinates-field').value = '';
    boundaryStatus.textContent = 'No boundary drawn (0 points)';

    if (paddockId) {
        // EDIT MODE
        const paddock = currentPaddockList.find(p => p.id === paddockId);
        if (paddock) {
            title.innerHTML = `<i class="fa-solid fa-map-location-dot"></i> Edit Paddock: ${esc(paddock.name)}`;
            idField.value = paddock.id;
            document.getElementById('paddock-name-field').value = paddock.name;
            document.getElementById('paddock-size-field').value = paddock.size;
            document.getElementById('paddock-type-field').value = paddock.type;
            document.getElementById('paddock-category-field').value = paddock.category || 'Grassland';
            document.getElementById('paddock-desc-field').value = paddock.description || '';
            document.getElementById('paddock-rest-field').value = (paddock.restDays === null || paddock.restDays === undefined) ? '' : paddock.restDays;
            
            if (paddock.coordinates && paddock.coordinates.length > 0) {
                document.getElementById('paddock-coordinates-field').value = JSON.stringify(paddock.coordinates);
                boundaryStatus.textContent = `Boundary saved (${paddock.coordinates.length} points)`;
            }
        }
    } else {
        // ADD MODE
        title.innerHTML = `<i class="fa-solid fa-map-location-dot"></i> Add Paddock`;
        document.getElementById('paddock-type-field').value = 'Sweetveld';
        document.getElementById('paddock-category-field').value = 'Grassland';
    }

    openModal('paddock-form-modal');
}

/**
 * Visual click-to-draw paddock drawing engine.
 */
function startPaddockDrawingMode(paddockId, existingCoords) {
    drawingMode = true;
    activeDrawingPaddockId = paddockId;
    currentDrawingCoords = [];
    drawingMarkers = [];
    drawingPolyline = null;

    // Show floating active banner in map
    let banner = document.getElementById('map-drawing-active-banner');
    if (!banner) {
        banner = document.createElement('div');
        banner.id = 'map-drawing-active-banner';
        banner.className = 'map-drawing-banner';
        document.getElementById('farm-gis-map').appendChild(banner);
    }
    banner.classList.remove('is-hidden');
    banner.innerHTML = `
        <span>
            <i class="fa-solid fa-draw-polygon" style="color: var(--gold); margin-right: 0.5rem;" aria-hidden="true"></i> 
            Drawing <strong>${esc(document.getElementById('paddock-name-field').value || 'New Paddock')}</strong> boundary
            <span id="map-drawing-size-status" style="margin-left: 0.5rem; color: var(--gold); font-weight: bold;"></span>
            <small class="map-drawing-hint">Tap the map to place each corner. Drag a corner to move it.</small>
        </span>
        <div class="map-drawing-actions">
            <button type="button" class="btn btn-gold btn-sm" id="btn-finish-drawing"><i class="fa-solid fa-check" aria-hidden="true"></i> Finish</button>
            <button type="button" class="btn btn-secondary btn-sm" id="btn-undo-drawing"><i class="fa-solid fa-rotate-left" aria-hidden="true"></i> Undo point</button>
            <button type="button" class="btn btn-danger btn-sm" id="btn-clear-drawing"><i class="fa-solid fa-trash-can" aria-hidden="true"></i> Clear</button>
            <button type="button" class="btn btn-secondary btn-sm" id="btn-cancel-drawing"><i class="fa-solid fa-xmark" aria-hidden="true"></i> Cancel</button>
        </div>
    `;

    // Bind event listeners for drawing action buttons
    document.getElementById('btn-finish-drawing').addEventListener('click', finishPaddockDrawing);
    document.getElementById('btn-undo-drawing').addEventListener('click', undoDrawingPoint);
    document.getElementById('btn-clear-drawing').addEventListener('click', clearPaddockDrawing);
    document.getElementById('btn-cancel-drawing').addEventListener('click', cancelPaddockDrawing);

    // On a phone, drawing happens full screen so the whole boundary fits under thumbs
    if (isPhoneLayout() && !farmMapFullscreen) {
        farmMapAutoFullscreen = true;
        setFarmMapFullscreen(true);
    } else if (!farmMapFullscreen) {
        document.getElementById('farm-gis-map').scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    updateFarmMapLock();

    // Load existing coordinates if editing
    if (existingCoords && existingCoords.length > 0) {
        existingCoords.forEach(coords => {
            addPointToDrawing(L.latLng(coords[0], coords[1]));
        });
        
        // Pan/Fit bounds to existing coords
        if (farmMap && existingCoords.length > 1) {
            farmMap.fitBounds(L.polyline(existingCoords).getBounds());
        }
    }
}

function addPointToDrawing(latlng) {
    const coords = [latlng.lat, latlng.lng];
    currentDrawingCoords.push(coords);
    
    // Create node marker
    const marker = L.marker(latlng, {
        draggable: true,
        icon: L.divIcon({
            className: 'drawing-node-marker',
            iconSize: [26, 26]
        })
    }).addTo(farmMap);
    
    drawingMarkers.push(marker);
    const index = drawingMarkers.length - 1;
    
    // Drag node support!
    marker.on('drag', (e) => {
        const newPos = e.target.getLatLng();
        currentDrawingCoords[index] = [newPos.lat, newPos.lng];
        updateDrawingPolyline();
    });
    
    updateDrawingPolyline();
}

function updateDrawingPolyline() {
    if (currentDrawingCoords.length < 2) return;
    
    if (!drawingPolyline) {
        drawingPolyline = L.polyline(currentDrawingCoords, {
            color: '#d4af37',
            weight: 3,
            dashArray: '5, 10'
        }).addTo(farmMap);
    } else {
        drawingPolyline.setLatLngs(currentDrawingCoords);
    }

    // Dynamic real-time area calculation
    const sizeSpan = document.getElementById('map-drawing-size-status');
    if (sizeSpan) {
        if (currentDrawingCoords.length >= 3) {
            const hectares = calculatePolygonAreaHectares(currentDrawingCoords);
            sizeSpan.innerHTML = `(${hectares.toFixed(2)} ha)`;
        } else {
            sizeSpan.innerHTML = '';
        }
    }
}

/** Removes the last corner placed (a slipped thumb should not mean starting again). */
function undoDrawingPoint() {
    if (currentDrawingCoords.length === 0) return;
    currentDrawingCoords.pop();
    const marker = drawingMarkers.pop();
    if (marker) marker.remove();
    if (drawingPolyline) {
        if (currentDrawingCoords.length < 2) { drawingPolyline.remove(); drawingPolyline = null; }
        else drawingPolyline.setLatLngs(currentDrawingCoords);
    }
    const sizeSpan = document.getElementById('map-drawing-size-status');
    if (sizeSpan) {
        sizeSpan.textContent = currentDrawingCoords.length >= 3
            ? `(${calculatePolygonAreaHectares(currentDrawingCoords).toFixed(2)} ha)` : '';
    }
}

function clearPaddockDrawing() {
    drawingMarkers.forEach(m => m.remove());
    if (drawingPolyline) drawingPolyline.remove();
    drawingMarkers = [];
    currentDrawingCoords = [];
    drawingPolyline = null;
    
    const sizeSpan = document.getElementById('map-drawing-size-status');
    if (sizeSpan) sizeSpan.innerHTML = '';
}

function finishPaddockDrawing() {
    if (currentDrawingCoords.length < 3) {
        showToast("A paddock boundary must have at least 3 points. Tap the map to place the corners of the field.", 'error');
        return;
    }

    // Save coords to form field
    document.getElementById('paddock-coordinates-field').value = JSON.stringify(currentDrawingCoords);
    document.getElementById('paddock-boundary-status').textContent = `Boundary saved (${currentDrawingCoords.length} points)`;

    // Auto-calculate pasture size!
    const hectares = calculatePolygonAreaHectares(currentDrawingCoords);
    document.getElementById('paddock-size-field').value = `${hectares.toFixed(1)}ha`;

    stopPaddockDrawingMode();
    
    // Show paddock form modal again
    openModal('paddock-form-modal', { resume: true });
}

function cancelPaddockDrawing() {
    stopPaddockDrawingMode();
    openModal('paddock-form-modal', { resume: true });
}

function stopPaddockDrawingMode() {
    drawingMode = false;
    activeDrawingPaddockId = null;
    clearPaddockDrawing();
    
    const banner = document.getElementById('map-drawing-active-banner');
    if (banner) {
        banner.classList.add('is-hidden');
    }
    if (farmMapAutoFullscreen) {
        farmMapAutoFullscreen = false;
        setFarmMapFullscreen(false);
    }
    updateFarmMapLock();
}

/**
 * ==================== PADDOCK MAP ON A PHONE ====================
 */

function isPhoneLayout() {
    return window.matchMedia('(max-width: 768px)').matches;
}

/** True on touch screens, where one finger on the map would otherwise trap page scrolling. */
function isTouchLayout() {
    return window.matchMedia('(pointer: coarse)').matches || isPhoneLayout();
}

/**
 * On a touch screen the map is "locked" (the page scrolls under a finger) until
 * the user taps "Tap to use the map". It stays open while full screen or drawing.
 */
function updateFarmMapLock() {
    if (!farmMap) return;
    const cover = document.getElementById('map-tap-cover');
    const lock = isTouchLayout() && !farmMapUnlocked && !farmMapFullscreen && !drawingMode;
    if (lock) {
        farmMap.dragging.disable();
        farmMap.touchZoom.disable();
    } else {
        farmMap.dragging.enable();
        farmMap.touchZoom.enable();
    }
    if (cover) cover.hidden = !lock;
}

function setFarmMapFullscreen(on) {
    const wrap = document.getElementById('farm-map-wrap');
    const btn = document.getElementById('btn-map-fullscreen');
    if (!wrap) return;
    farmMapFullscreen = !!on;
    wrap.classList.toggle('is-fullscreen', farmMapFullscreen);
    document.body.classList.toggle('map-fullscreen', farmMapFullscreen);
    if (btn) {
        btn.setAttribute('aria-pressed', farmMapFullscreen ? 'true' : 'false');
        btn.innerHTML = farmMapFullscreen
            ? '<i class="fa-solid fa-compress" aria-hidden="true"></i> <span>Exit full screen</span>'
            : '<i class="fa-solid fa-expand" aria-hidden="true"></i> <span>Full screen</span>';
    }
    updateFarmMapLock();
    if (farmMap) setTimeout(() => farmMap.invalidateSize(), 50);
}

const MAP_NEEDS_CONNECTION = 'Map background needs a connection';

function showFarmMapNote(show, text) {
    const note = document.getElementById('map-offline-note');
    if (!note) return;
    if (text) note.textContent = text;
    note.hidden = !show;
}

/** Asks the browser for the current position. Rejects with an Error whose message is ready to show. */
function getCurrentLocation() {
    return new Promise((resolve, reject) => {
        if (!navigator.geolocation) {
            reject(new Error('This browser cannot share your location. Move the map by hand instead.'));
            return;
        }
        navigator.geolocation.getCurrentPosition(
            pos => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy }),
            err => {
                if (err && err.code === 1) {
                    reject(new Error('Location is turned off for this site. To use it, allow location for this site in your browser settings, or move the map by hand.'));
                } else {
                    reject(new Error('Could not find your location. Try again in the open, or move the map by hand.'));
                }
            },
            { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 }
        );
    });
}

async function locateOnFarmMap() {
    const btn = document.getElementById('btn-map-locate');
    if (!farmMap || !btn || btn.classList.contains('is-busy')) return;
    btn.classList.add('is-busy');
    showToast('Your browser will ask to share your location. It is only used to show where you are on this map and is not saved.', 'info');
    try {
        const here = await getCurrentLocation();
        farmLocationLayers.forEach(l => l.remove());
        farmLocationLayers = [
            L.circle([here.lat, here.lng], { radius: Math.min(here.accuracy || 20, 500), color: '#00b4d8', weight: 1, fillOpacity: 0.12, interactive: false }).addTo(farmMap),
            L.circleMarker([here.lat, here.lng], { radius: 8, color: '#fff', weight: 2, fillColor: '#00b4d8', fillOpacity: 1, interactive: false }).addTo(farmMap)
        ];
        farmMap.setView([here.lat, here.lng], Math.max(farmMap.getZoom(), 16));
    } catch (err) {
        showToast(err.message, 'error');
    } finally {
        btn.classList.remove('is-busy');
    }
}

/** Wires the map buttons, the tap cover and the "map could not load" message. Runs once. */
function bindFarmMapControls() {
    if (farmMapControlsBound || !farmMap) return;
    farmMapControlsBound = true;

    document.getElementById('btn-map-locate').addEventListener('click', locateOnFarmMap);
    document.getElementById('btn-map-fullscreen').addEventListener('click', () => {
        farmMapAutoFullscreen = false;
        setFarmMapFullscreen(!farmMapFullscreen);
    });
    document.getElementById('map-tap-cover').addEventListener('click', () => {
        farmMapUnlocked = true;
        updateFarmMapLock();
    });

    // Touching anywhere outside the map locks it again, so the page can be scrolled
    document.addEventListener('touchstart', (e) => {
        if (!farmMapUnlocked || farmMapFullscreen || drawingMode) return;
        const wrap = document.getElementById('farm-map-wrap');
        if (wrap && !wrap.contains(e.target)) {
            farmMapUnlocked = false;
            updateFarmMapLock();
        }
    }, { passive: true });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && farmMapFullscreen && !drawingMode) {
            if (!document.body.classList.contains('modal-open')) setFarmMapFullscreen(false);
        }
    });

    window.addEventListener('resize', () => { updateFarmMapLock(); if (farmMap) farmMap.invalidateSize(); });

    // Satellite pictures need a connection: say so instead of showing a grey box
    farmMapTiles.on('tileerror', () => {
        farmMapTileErrors++;
        if (farmMapTileErrors >= 2) {
            showFarmMapNote(true, MAP_NEEDS_CONNECTION);
        }
    });
    farmMapTiles.on('tileload', () => {
        farmMapTileErrors = 0;
        showFarmMapNote(false);
    });
    window.addEventListener('online', () => { farmMapTileErrors = 0; if (farmMapTiles) farmMapTiles.redraw(); });
    if (navigator.onLine === false) showFarmMapNote(true, MAP_NEEDS_CONNECTION);

    updateFarmMapLock();
}

/**
 * Calculates the geographical area of a polygon coordinates array in hectares
 * using the Shoelace formula on meter-scaled lat/lng projection relative offsets.
 */
function calculatePolygonAreaHectares(coords) {
    if (!coords || coords.length < 3) return 0;
    
    // Average latitude to adjust longitude scaling relative to Earth circumference
    let latSum = 0;
    coords.forEach(c => latSum += c[0]);
    const avgLat = latSum / coords.length;
    
    const latToMeters = 111132;
    const lngToMeters = 111320 * Math.cos(avgLat * Math.PI / 180);
    
    // Convert geographic coordinates to flat meters relative to origin
    const points = coords.map(c => {
        return {
            x: (c[1] - coords[0][1]) * lngToMeters,
            y: (c[0] - coords[0][0]) * latToMeters
        };
    });
    
    // Shoelace Formula for planar polygon area
    let area = 0;
    const n = points.length;
    for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        area += points[i].x * points[j].y;
        area -= points[j].x * points[i].y;
    }
    area = Math.abs(area) / 2; // Area in square meters
    
    // 1 Hectare = 10,000 square meters
    const hectares = area / 10000;
    return hectares;
}
