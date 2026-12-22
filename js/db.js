/**
 * Cattleitics - Database Module (db.js)
 * Provides seamless environment-aware storage with three modes:
 * 1. Supabase Cloud: When hosted online (authenticated users, farm-based cloud database)
 * 2. Local Server: When served via localhost Node.js (physical file sync)
 * 3. Offline IndexedDB: Fallback for file:// or no connectivity
 *
 * V2: Multi-user farm model. Data belongs to farms, not individual users.
 */

// Supabase Configuration
const SUPABASE_URL = 'https://pgerylvrwlyhviptwtym.supabase.co';
const SUPABASE_KEY = 'sb_publishable_s-Ckau-hOE1wxEbQaiTziw_URHdCODa';

/**
 * supabase-js does not throw; it returns { data, error }. This throws the
 * error (so a failure can never look like success) and returns the data.
 */
function unwrap(result) {
    if (result && result.error) throw result.error;
    return result ? result.data : null;
}

/** A finite number, or null. A numeric column must never receive '' or NaN. */
function numOrNull(value) {
    if (value === null || value === undefined || value === '') return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
}

/** Shown (once) whenever a change is attempted while the app is showing saved, read-only records. */
const READ_ONLY_MESSAGE = 'You are offline, so this cannot be saved. Weights, treatments and notes can still be recorded; other changes must wait for the connection.';

/** True when an error is the network being down (as opposed to the server refusing something). */
function isNetworkError(err) {
    if (!err) return false;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
    const text = String((err.name || '') + ' ' + (err.message || err));
    return /failed to fetch|networkerror|network request failed|load failed|fetch failed|AuthRetryableFetchError|ERR_INTERNET|ERR_NETWORK/i.test(text);
}

/** Supabase returns at most this many rows per request. */
const PAGE_SIZE = 1000;

const PHOTO_BUCKET = 'cattle-photos';
const PHOTO_URL_MARK = '/storage/v1/object/public/' + PHOTO_BUCKET + '/';

/**
 * An email link signs the browser in by itself. Someone could send a farmer a link to an account of
 * their own, to get the herd recorded there, so ask whose account it is. The sign-in library calls this
 * with the values it is about to use, and ignores the link when the answer is no.
 */
function acceptSignInLink(url, params) {
    if (!params.access_token) return !!(params.error || params.error_description || params.error_code);
    let email = 'an unknown account';
    try { email = JSON.parse(atob(params.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).email || email; } catch (e) { /* not a token */ }
    // The browser's own box, because this must be answered before the library goes on.
    if (window.confirm(`This link signs you in as ${email}.\n\nContinue only if that is your own email address.`)) return true;
    window.history.replaceState(null, '', window.location.pathname);
    return false;
}

class CattleiticsDB {
    constructor() {
        this.dbName = 'CattleiticsDB';
        this.dbVersion = 2;
        this.db = null;
        this.supabase = null;
        this.user = null;
        this.farmId = null;       // Active farm UUID
        this.farmRole = null;     // 'owner', 'admin', 'member'
        this._photoByTag = new Map(); // tag -> photo as last read from the cloud
        this.globalRole = null;   // 'user' or 'superadmin'
        this.mode = 'offline';    // 'supabase', 'server', 'offline'
        this.readOnly = false;    // true while showing the saved offline snapshot (cloud mode, no connection)
        this.snapshot = null;     // the snapshot being shown

        // Environment Detection
        this.isLocalServer = window.location.protocol.startsWith('http') &&
            (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
    }

    /**
     * Initializes storage based on environment.
     */
    async init() {
        // Mode 1: Local development server
        if (this.isLocalServer) {
            try {
                const res = await fetch('/api/settings');
                if (res.ok) {
                    this.mode = 'server';
                    this.storageMode = 'Local Server File Sync';
                    console.log("Cattleitics: Local Node.js server detected.");
                    return this;
                }
            } catch (err) {
                console.warn("Local server not responding, checking Supabase...");
            }
        }

        // Mode 2: Supabase cloud
        let cloudFailed = true;
        if (window.supabase) {
            try {
                this.supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { detectSessionInUrl: acceptSignInLink } });
                // Only the library knows that a reset link was real; the address alone can be typed by anyone.
                this.supabase.auth.onAuthStateChange(event => { if (event === 'PASSWORD_RECOVERY') this.passwordRecovery = true; });
                // With no connection, getSession() would wait for a token refresh that cannot happen: skip it.
                const session = navigator.onLine === false ? null : (await this.supabase.auth.getSession()).data.session;
                cloudFailed = false;
                if (session) {
                    this.user = session.user;
                    this.mode = 'supabase';
                    this.storageMode = 'Cloud Sync (Supabase)';
                    try {
                        await this._loadFarmContext();
                    } catch (ctxErr) {
                        // Stay in cloud mode. The app shows a "could not load your farm, retry" screen.
                        console.warn("Could not load farm context:", ctxErr.message);
                        this.farmContextError = ctxErr;
                        // Network down and a saved copy of the farm exists: show it read-only instead.
                        if (isNetworkError(ctxErr)) await this.enterSnapshotMode();
                    }
                    console.log("Cattleitics: Authenticated. Farm:", this.farmId);
                    return this;
                }
            } catch (err) {
                console.warn("Supabase connection failed:", err.message);
            }
        }

        // No usable session, but there is no signal (or the service is unreachable): Supabase keeps the
        // sign-in in localStorage, so use it to find the saved offline copy instead of showing the sign-in screen.
        if (this.mode !== 'supabase' && this.supabase && (cloudFailed || navigator.onLine === false)) {
            const stored = this._storedUser();
            if (stored) {
                this.user = stored;
                this.mode = 'supabase';
                this.storageMode = 'Cloud Sync (Supabase)';
                if (await this.enterSnapshotMode()) return this;
                // Signed in, but nothing saved on this phone yet: say the service cannot be reached.
                this.user = null;
                this.mode = 'unavailable';
                this.storageMode = 'Cloud service unreachable';
                return this;
            }
        }

        // On the hosted site, never fall back to demo data kept in this browser
        // when the cloud service could not be reached (blocked script, outage).
        const hosted = window.location.protocol.startsWith('http') && !this.isLocalServer;
        if (hosted && cloudFailed) {
            this.mode = 'unavailable';
            this.storageMode = 'Cloud service unreachable';
            return this;
        }

        // Mode 3: Offline IndexedDB fallback
        this.mode = 'offline';
        this.storageMode = 'Offline Browser Mode';
        return new Promise((resolve, reject) => {
            const request = indexedDB.open(this.dbName, this.dbVersion);
            request.onerror = (event) => reject(event.target.error);
            request.onsuccess = (event) => {
                this.db = event.target.result;
                console.log("Cattleitics: Offline browser storage active.");
                resolve(this);
            };
            request.onupgradeneeded = (event) => {
                const db = event.target.result;
                if (!db.objectStoreNames.contains('cattle')) {
                    const s = db.createObjectStore('cattle', { keyPath: 'tagId' });
                    s.createIndex('gender', 'gender', { unique: false });
                    s.createIndex('pasture', 'pasture', { unique: false });
                    s.createIndex('status', 'status', { unique: false });
                }
                if (!db.objectStoreNames.contains('tasks')) {
                    const s = db.createObjectStore('tasks', { keyPath: 'id', autoIncrement: true });
                    s.createIndex('dueDate', 'dueDate', { unique: false });
                    s.createIndex('status', 'status', { unique: false });
                }
                if (!db.objectStoreNames.contains('settings')) {
                    db.createObjectStore('settings', { keyPath: 'key' });
                }
            };
        });
    }

    // ==================== OFFLINE SNAPSHOT (read-only) ====================

    /** The signed-in user Supabase keeps in localStorage (identity only; the tokens are not used or copied). */
    _authKey() { return 'sb-' + new URL(SUPABASE_URL).hostname.split('.')[0] + '-auth-token'; }

    _storedUser() {
        try {
            const raw = localStorage.getItem(this._authKey());
            const parsed = raw ? JSON.parse(raw) : null;
            const u = parsed && (parsed.user || (parsed.currentSession && parsed.currentSession.user));
            return u && u.id ? { id: u.id, email: u.email || '', user_metadata: u.user_metadata || {} } : null;
        } catch (e) { return null; }
    }

    /**
     * If a saved copy of this user's farm exists, switch to read-only mode showing it.
     * Returns true when that happened.
     */
    async enterSnapshotMode(expectFarmId) {
        if (!this.user || typeof SnapshotStore === 'undefined') return false;
        const farmId = await SnapshotStore.lastFarmId(this.user.id);
        if (!farmId || (expectFarmId && farmId !== expectFarmId)) return false;
        const snap = await SnapshotStore.get(farmId);
        if (!snap || snap.userId !== this.user.id) return false;
        this.snapshot = snap;
        this.readOnly = true;
        this.farmId = farmId;
        this.farmRole = snap.farmRole || 'member';
        this.globalRole = snap.globalRole || 'user';
        this.userName = snap.userName || '';
        this.supportMode = false;
        this.farmContextError = null;
        return true;
    }

    /** Leaves read-only mode (the caller reloads fresh data). */
    leaveSnapshotMode() {
        this.readOnly = false;
        this.snapshot = null;
    }

    /** Reads the farm's settings as { key: value }. Used for the snapshot. */
    async getAllSettings() {
        if (!this.farmId) return {};
        const { data, error } = await this.supabase.from('settings').select('key, value').eq('farm_id', this.farmId);
        if (error) throw error;
        const out = {};
        (data || []).forEach(r => { out[r.key] = r.value; });
        return out;
    }

    /**
     * Saves the records just loaded as the offline copy. Cloud mode only, never in support mode
     * (that is someone else's farm). Never throws.
     */
    async saveSnapshot(farmId, data) {
        try {
            if (this.mode !== 'supabase' || this.readOnly || this.supportMode || !this.user || !farmId || farmId !== this.farmId) return;
            const settings = await this.getAllSettings();
            if (farmId !== this.farmId || this.readOnly) return;
            await SnapshotStore.save(farmId, this.user.id, {
                cattle: data.cattle, tasks: data.tasks, paddocks: data.paddocks, settings,
                farmRole: this.farmRole, globalRole: this.globalRole, userName: this.userName || ''
            });
        } catch (err) {
            console.warn('Could not save the offline copy:', err && err.message);
        }
    }

    // ==================== EVENTS RECORDED WITHOUT SIGNAL ====================
    // History is only ever added to and every entry has its own id, so an event kept on this
    // device can be sent later, twice if need be, without clashing with anyone's changes.

    _outboxKey() { return 'cattleitics-outbox-' + (this.user && this.user.id) + '-' + this.farmId; }

    /** Storage keys of this person's waiting events, for every farm. */
    _outboxKeys() {
        const mine = 'cattleitics-outbox-' + (this.user && this.user.id) + '-';
        return Object.keys(localStorage).filter(k => k.startsWith(mine));
    }

    /** How many events of this person are waiting on this device, for every farm. */
    waitingCount() {
        return this._outboxKeys().reduce((n, k) => {
            try { return n + JSON.parse(localStorage.getItem(k)).length; } catch (e) { return n; }
        }, 0);
    }

    discardWaiting() { this._outboxKeys().forEach(k => localStorage.removeItem(k)); }

    /** Events waiting to be sent for this person and farm: [{ tagId, event }]. */
    outbox() {
        if (this.mode !== 'supabase' || !this.user || !this.farmId) return [];
        try { return JSON.parse(localStorage.getItem(this._outboxKey())) || []; } catch (e) { return []; }
    }

    /** Keeps events on this device. Throws if the browser will not store them. */
    queueEvents(items) {
        const key = this._outboxKey();
        const all = JSON.stringify([...this.outbox(), ...items]);
        localStorage.setItem(key, all);
        if (localStorage.getItem(key) !== all) throw new Error('This device could not keep the event.');
    }

    dropFromOutbox(ids) {
        const rest = this.outbox().filter(i => !ids.has(i.event.id));
        if (rest.length) localStorage.setItem(this._outboxKey(), JSON.stringify(rest));
        else localStorage.removeItem(this._outboxKey());
    }

    /**
     * Sends the waiting events. An event leaves the device only after the database has it.
     * Returns { sent, stuck }: stuck events belong to a tag that is no longer on the farm.
     */
    async flushOutbox() {
        const items = this.readOnly ? [] : this.outbox();
        if (items.length === 0) return { sent: 0, stuck: [] };
        const tags = [...new Set(items.map(i => i.tagId))];
        const ids = new Map();
        for (let i = 0; i < tags.length; i += 100) {
            const { data, error } = await this.supabase.from('cattle').select('id, tag_id')
                .eq('farm_id', this.farmId).in('tag_id', tags.slice(i, i + 100));
            if (error) throw error;
            data.forEach(r => ids.set(r.tag_id, r.id));
        }
        const ready = items.filter(i => ids.has(i.tagId));
        for (let i = 0; i < ready.length; i += 200) {
            const part = ready.slice(i, i + 200);
            const { error } = await this.supabase.from('cattle_history').upsert(part.map(({ tagId, event }) => ({
                id: event.id, farm_id: this.farmId, cattle_id: ids.get(tagId), date: event.date || '', type: event.type || 'General',
                description: event.description || '', performer: event.performer || '', details: event.details || null
            })), { onConflict: 'id', ignoreDuplicates: true });
            if (error) throw error;
            this.dropFromOutbox(new Set(part.map(p => p.event.id)));
        }
        return { sent: ready.length, stuck: items.filter(i => !ids.has(i.tagId)) };
    }

    _snap(part) {
        const value = this.snapshot ? this.snapshot[part] : null;
        return value ? JSON.parse(JSON.stringify(value)) : (part === 'settings' ? {} : []);
    }

    // ==================== FARM CONTEXT ====================

    /**
     * Loads the user's active farm and role after authentication.
     */
    _loadFarmContext() {
        // Calls that arrive while a load is already running share that load.
        if (this._farmContextPromise) return this._farmContextPromise;
        this._farmContextPromise = this._loadFarmContextNow()
            .then(() => this._ensureFarm())
            .finally(() => { this._farmContextPromise = null; });
        return this._farmContextPromise;
    }

    /**
     * A user with no farm at all (sign-up with email confirmation creates no
     * session, so the farm could not be made then) gets one now, once, from the
     * farm name saved at sign-up (or "My Farm"). If it fails, farmCreateError is
     * set and the app shows the "Awaiting Farm Access" screen.
     */
    async _ensureFarm() {
        if (this.farmId || !this.user || this.globalRole === 'superadmin') return;
        if (this._farmCreateTried === this.user.id) return;
        this._farmCreateTried = this.user.id;
        this.farmCreateError = null;
        try {
            const { data: memberships, error: mErr } = await this.supabase
                .from('farm_members').select('farm_id').eq('user_id', this.user.id).limit(1);
            if (mErr) throw mErr;
            if (memberships && memberships.length > 0) return; // has a farm; context load will pick it up
            const meta = this.user.user_metadata || {};
            const name = String(meta.farm_name || '').trim() || 'My Farm';
            const { data: newFarmId, error } = await this.supabase.rpc('create_farm', { farm_name: name });
            if (error) throw error;
            if (newFarmId) {
                this.farmId = newFarmId;
                this.farmRole = 'owner';
                const fullName = String(meta.full_name || '').trim();
                if (fullName && !this.userName) {
                    const { error: pErr } = await this.supabase.from('profiles').update({ owner_name: fullName }).eq('id', this.user.id);
                    if (!pErr) this.userName = fullName;
                }
            }
        } catch (err) {
            console.warn('Could not create a farm for this user:', err && err.message);
            this.farmCreateError = err;
        }
    }

    /**
     * Throws if the profile or memberships cannot be read, so the app can show
     * "could not load your farm, retry" instead of "you have no farm".
     */
    async _loadFarmContextNow() {
        this.farmContextError = null;
        // Get profile with active_farm_id and global_role
        const { data: profile, error } = await this.supabase
            .from('profiles')
            .select('active_farm_id, global_role, owner_name')
            .eq('id', this.user.id)
            .maybeSingle();
        if (error) throw error;
        if (!profile) {
            // No profile row yet: nothing to load (the user has no farm).
            this.farmId = null;
            this.farmRole = null;
            return;
        }

        this.globalRole = profile.global_role || 'user';
        this.userName = profile.owner_name || '';
        this.farmId = profile.active_farm_id;
        this.farmRole = null;
        this.supportMode = false;

        if (this.farmId) {
            // Make sure the user really belongs to the farm they were last in.
            const { data: membership, error: mErr } = await this.supabase
                .from('farm_members')
                .select('role')
                .eq('farm_id', this.farmId)
                .eq('user_id', this.user.id)
                .maybeSingle();
            if (mErr) throw mErr;
            if (membership) {
                this.farmRole = membership.role;
            } else if (this.globalRole === 'superadmin') {
                // A superadmin looking at someone else's farm.
                this.farmRole = 'owner';
                this.supportMode = true;
            } else {
                // Removed from that farm: forget it and pick another one, if any.
                this.farmId = null;
            }
        }

        // If no (valid) active farm, try to find one they're a member of
        if (!this.farmId) {
            const { data: memberships, error: msErr } = await this.supabase
                .from('farm_members')
                .select('farm_id, role')
                .eq('user_id', this.user.id)
                .limit(1);
            if (msErr) throw msErr;
            const next = memberships && memberships.length > 0 ? memberships[0] : null;
            this.farmId = next ? next.farm_id : null;
            this.farmRole = next ? next.role : null;
            if (profile.active_farm_id !== this.farmId) {
                // Save as active (or clear a farm the user can no longer see)
                unwrap(await this.supabase.from('profiles')
                    .update({ active_farm_id: this.farmId })
                    .eq('id', this.user.id));
            }
        }
    }

    /**
     * Get list of farms the user belongs to. Throws if they cannot be read.
     */
    async getUserFarms() {
        if (!this.supabase || this.readOnly) return [];
        const { data, error } = await this.supabase
            .from('farm_members')
            .select('farm_id, role, farms(id, name, location)')
            .eq('user_id', this.user.id);
        if (error) throw error;
        return data.filter(m => m.farms).map(m => ({ id: m.farms.id, name: m.farms.name, location: m.farms.location, role: m.role }));
    }

    /**
     * Switch active farm context.
     */
    async switchFarm(farmId) {
        // Check the membership first, then change the active farm only after
        // the database accepted it.
        const { data: membership, error: mErr } = await this.supabase
            .from('farm_members')
            .select('role')
            .eq('farm_id', farmId)
            .eq('user_id', this.user.id)
            .maybeSingle();
        if (mErr) throw mErr;
        if (!membership && this.globalRole !== 'superadmin') throw new Error("You are not a member of that farm");
        unwrap(await this.supabase.from('profiles')
            .update({ active_farm_id: farmId })
            .eq('id', this.user.id));
        this.farmId = farmId;
        this.farmRole = membership ? membership.role : 'owner';
        this.supportMode = false;
    }

    /**
     * Get members of the current farm.
     */
    async getFarmMembers() {
        if (!this.farmId) return [];
        const { data, error } = await this.supabase
            .from('farm_members_with_profiles')
            .select('*')
            .eq('farm_id', this.farmId);
        if (error) throw error;
        return data.map(m => ({
            user_id: m.user_id,
            role: m.role,
            joined_at: m.joined_at,
            profiles: { farm_name: m.profile_farm_name, owner_name: m.profile_owner_name }
        }));
    }

    // ---- invitations: the only way onto someone else's farm ----

    /** Tidies an email address the way the database stores it. */
    _cleanEmail(email) { return String(email || '').trim().toLowerCase(); }

    /**
     * Saves an invitation: the person with this (confirmed) email address can
     * join the current farm as a member by typing the invitation's code.
     */
    async inviteByEmail(email) {
        if (!this.farmId) throw new Error("No active farm");
        const clean = this._cleanEmail(email);
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) throw new Error('That does not look like an email address.');
        const { error } = await this.supabase.from('farm_invitations')
            .insert({ farm_id: this.farmId, email: clean, invited_by: this.user.id });
        if (error) {
            if (error.code === '23505') throw new Error(clean + ' has already been invited to this farm.');
            throw error;
        }
        return clean;
    }

    /** Invitations to the current farm that have not been taken up yet (owners and admins only). */
    async getFarmInvitations() {
        if (!this.farmId) return [];
        const { data, error } = await this.supabase.from('farm_invitations')
            .select('id, email, created_at').eq('farm_id', this.farmId).order('created_at');
        if (error) throw error;
        return data || [];
    }

    async cancelFarmInvitation(id) {
        if (!this.farmId) throw new Error("No active farm");
        const { data, error } = await this.supabase.from('farm_invitations')
            .delete().eq('farm_id', this.farmId).eq('id', id).select('id');
        if (error) throw error;
        if (!data || data.length === 0) throw new Error('That invitation could not be cancelled (it may already have been used).');
    }

    /** Joins the farm whose invitation, for this signed-in person's own email address, has this code. */
    async joinFarm(code) {
        unwrap(await this.supabase.rpc('join_farm', { invitation_code: code }));
    }

    /**
     * Remove a member from the current farm.
     */
    async removeFarmMember(userId) {
        if (!this.farmId) throw new Error("No active farm");
        // A delete that row-level security refuses returns no error and no rows.
        const { data, error } = await this.supabase
            .from('farm_members')
            .delete()
            .eq('farm_id', this.farmId)
            .eq('user_id', userId)
            .select('user_id');
        if (error) throw error;
        if (!data || data.length === 0) throw new Error("That member could not be removed (they may already be gone, or you may not have permission).");
        // The removed person's own profile still points at this farm; only they can
        // change that. _loadFarmContext handles it on their next sign-in.
    }

    /**
     * Change a member's role. The database only allows owners (and superadmins)
     * to do this for owners and admins, and keeps at least one owner.
     */
    async updateFarmMemberRole(userId, role) {
        if (!this.farmId) throw new Error("No active farm");
        const { data, error } = await this.supabase
            .from('farm_members')
            .update({ role })
            .eq('farm_id', this.farmId)
            .eq('user_id', userId)
            .select('user_id');
        if (error) throw error;
        if (!data || data.length === 0) throw new Error("The role was not changed (you may not have permission).");
    }

    /**
     * Update farm details (name, location).
     */
    async updateFarm(updates) {
        if (!this.farmId) throw new Error("No active farm");
        const { data, error } = await this.supabase
            .from('farms')
            .update(updates)
            .eq('id', this.farmId)
            .select('id');
        if (error) throw error;
        if (!data || data.length === 0) throw new Error("The farm was not updated (you may not have permission).");
    }

    /**
     * Check if user is superadmin.
     */
    isSuperAdmin() {
        return this.globalRole === 'superadmin';
    }

    /**
     * Check if user is farm admin/owner.
     */
    isFarmAdmin() {
        return this.globalRole === 'superadmin' || this.farmRole === 'owner' || this.farmRole === 'admin';
    }

    // ==================== AUTH METHODS ====================

    async signUp(email, password, farmName, fullName) {
        if (!this.supabase) throw new Error("Cloud mode not available");
        const { data, error } = await this.supabase.auth.signUp({
            email, password,
            // Kept so the farm can be created at first sign-in when email confirmation delays it
            options: { data: { farm_name: farmName || '', full_name: fullName || '' } }
        });
        if (error) throw error;

        if (data.session) {
            this.user = data.session.user;
            this._farmCreateTried = this.user.id; // this method creates the farm itself, below
            this.mode = 'supabase';
            this.storageMode = 'Cloud Sync (Supabase)';

            // Update profile with full name
            if (this.user) {
                const { error: profileErr } = await this.supabase.from('profiles')
                    .update({ owner_name: fullName || '' })
                    .eq('id', this.user.id);
                if (profileErr) console.warn("Profile update error:", profileErr.message);
            }

            // Create the farm and make this user its owner. Both steps happen
            // together in the database (see supabase/migrations: create_farm).
            if (farmName) {
                const { data: newFarmId, error: farmErr } = await this.supabase
                    .rpc('create_farm', { farm_name: farmName });
                if (farmErr) {
                    console.error("Farm creation error:", farmErr.message);
                    throw new Error(`Your account was created, but the farm could not be set up (${farmErr.message}). Please sign in and try again, or contact support.`);
                } else if (newFarmId) {
                    this.farmId = newFarmId;
                    this.farmRole = 'owner';
                }
            }

            // Load farm context if we didn't just create one
            if (!this.farmId) {
                await this._loadFarmContext();
            }
        } else if (data.user) {
            this.user = data.user;
            this.mode = 'supabase';
            this.storageMode = 'Cloud Sync (Supabase)';
        }
        return data;
    }

    async signIn(email, password) {
        if (!this.supabase) throw new Error("Cloud mode not available");
        const { data, error } = await this.supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        this.user = data.user;
        this.mode = 'supabase';
        this.storageMode = 'Cloud Sync (Supabase)';
        await this._loadFarmContext();
        return data;
    }

    /** Sets a new password for the signed-in user (used after a reset-email link). */
    async updatePassword(newPassword) {
        if (!this.supabase) throw new Error("Cloud mode not available");
        unwrap(await this.supabase.auth.updateUser({ password: newPassword }));
    }

    /**
     * Changes the password of someone already signed in, who must know the current one.
     * The database side only insists on it when "Require current password" is on in Supabase Auth.
     */
    async changePassword(currentPassword, newPassword) {
        const { error } = await this.supabase.auth.signInWithPassword({ email: this.user.email, password: currentPassword });
        if (error) throw new Error(error.code === 'invalid_credentials' ? 'The current password is not right.' : error.message);
        unwrap(await this.supabase.auth.updateUser({ password: newPassword, current_password: currentPassword }));
    }

    async signOut() {
        if (!this.supabase) return;
        this._farmCreateTried = null;
        this.supportMode = false;
        const uid = this.user && this.user.id;
        this.leaveSnapshotMode();
        try {
            if (uid && typeof SnapshotStore !== 'undefined') await SnapshotStore.clearForUser(uid);
            const { error } = await this.supabase.auth.signOut();
            if (error) throw error;
        } catch (err) {
            console.warn('Sign-out problem:', err && err.message);
        }
        // Without signal the library keeps the sign-in, and the next person would be let in.
        localStorage.removeItem(this._authKey());
        this.user = null;
        this.farmId = null;
        this.farmRole = null;
        this.globalRole = null;
        this.mode = 'offline';
        this.storageMode = 'Offline Browser Mode';
    }

    getUser() { return this.user; }
    isAuthenticated() { return this.mode === 'supabase' && this.user !== null; }

    onAuthStateChange(callback) {
        if (!this.supabase) return;
        // Keep this callback synchronous: awaiting other Supabase calls inside it
        // can deadlock the auth lock. Heavy work is deferred with setTimeout.
        this.supabase.auth.onAuthStateChange((event, session) => {
            const newUser = session?.user || null;
            if (event === 'SIGNED_OUT') {
                if (this.user && typeof SnapshotStore !== 'undefined') SnapshotStore.clearForUser(this.user.id);
                this.readOnly = false;
                this.snapshot = null;
                this.user = null;
                this.farmId = null;
                this.farmRole = null;
                this.globalRole = null;
                this.supportMode = false;
            } else if (newUser) {
                const changedUser = !this.user || this.user.id !== newUser.id;
                this.user = newUser;
                this.mode = 'supabase';
                this.storageMode = 'Cloud Sync (Supabase)';
                // Only a real sign-in needs the farm looked up; a token refresh must
                // not reset the active farm. A sign-in through signIn() loads it itself.
                if (event === 'SIGNED_IN' && changedUser) {
                    setTimeout(() => {
                        if (this.user && !this.farmId) {
                            this._loadFarmContext().catch(err => { this.farmContextError = err; });
                        }
                    }, 0);
                }
            }
            callback(event, session);
        });
    }

    // ==================== CATTLE METHODS ====================

    async getAllCattle() {
        if (this.readOnly) return this._snap('cattle');
        if (this.mode === 'supabase') {
            if (!this.farmId) return [];
            const farmId = this.farmId;
            const cattleRows = await this._fetchAll(() => this.supabase
                .from('cattle').select('*')
                .eq('farm_id', farmId)
                .order('created_at').order('id'));
            if (cattleRows.length === 0) return [];
            // History by farm (not a long list of ids), page by page.
            const historyRows = await this._fetchAll(() => this.supabase
                .from('cattle_history').select('*')
                .eq('farm_id', farmId)
                .order('date').order('id'));
            const byCow = new Map();
            historyRows.forEach(h => {
                if (!byCow.has(h.cattle_id)) byCow.set(h.cattle_id, []);
                byCow.get(h.cattle_id).push(h);
            });
            this._photoByTag = new Map(cattleRows.map(row => [row.tag_id, row.image || '']));
            return cattleRows.map(row => this._dbRowToAppFormat(row, byCow.get(row.id) || []));
        }
        if (this.mode === 'server') {
            const r = await fetch('/api/data');
            if (!r.ok) throw new Error("Failed to load cattle from server");
            return await r.json();
        }
        return new Promise((resolve, reject) => {
            const tx = this.db.transaction(['cattle'], 'readonly');
            const req = tx.objectStore('cattle').getAll();
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
    }

    async getCow(tagId) {
        if (this.readOnly) return this._snap('cattle').find(c => c.tagId === tagId) || null;
        if (this.mode === 'supabase') {
            if (!this.farmId) return null;
            const { data: rows, error } = await this.supabase
                .from('cattle').select('*')
                .eq('farm_id', this.farmId)
                .eq('tag_id', tagId).limit(1);
            if (error) throw error;
            if (rows.length === 0) return null;
            const history = await this._fetchAll(() => this.supabase
                .from('cattle_history').select('*')
                .eq('cattle_id', rows[0].id).order('date').order('id'));
            return this._dbRowToAppFormat(rows[0], history);
        }
        const cattle = await this.getAllCattle();
        return cattle.find(c => c.tagId === tagId) || null;
    }

    /**
     * Saves one animal. In the cloud a new photo (a data: picture from the
     * form) is first put in Storage and only its link is kept on the row. If
     * the upload fails, the photo is saved on the row as before, so a photo is
     * never lost because Storage is unavailable.
     */
    async saveCow(cowData) {
        if (this.mode !== 'supabase' || !this.farmId) return this._saveCow(cowData);
        const previous = this._photoByTag.get(cowData.tagId) || '';
        const original = cowData.image;
        let uploaded = null;
        if (this._isInlinePhoto(original)) {
            try { uploaded = await this._uploadPhoto(original); }
            catch (err) { console.warn('Photo kept on the record (storage upload failed):', err && err.message); }
        }
        if (uploaded) cowData.image = uploaded;
        let result;
        try {
            result = await this._saveCow(cowData);
        } catch (err) {
            if (uploaded) { cowData.image = original; this._removePhotos([uploaded]); }
            throw err;
        }
        const now = cowData.image || '';
        if (previous && previous !== now && this._isStoredPhoto(previous)) this._removePhotos([previous]);
        this._photoByTag.set(cowData.tagId, now);
        return result;
    }

    /**
     * A calving: saves the cow and adds her calf as one step. In the cloud a
     * database function does both in one transaction, so it is never the case
     * that the calving is recorded and the calf is missing. Throws, with
     * nothing saved, if the cow changed meanwhile (code CONFLICT) or the
     * calf's tag is already in use (code TAG_IN_USE).
     * Local modes save one after the other, as before.
     */
    async saveCowWithCalf(cow, calf) {
        if (this.mode !== 'supabase') {
            await this.saveCow(cow);
            try { await this.saveCow(calf); }
            catch (first) {
                try { await this.saveCow(calf); }
                catch (second) {
                    throw new Error(`The calving is recorded on ${cow.tagId}, but the calf ${calf.tagId} could not be added. Add it with Add Cattle and choose ${cow.tagId} as its dam.`);
                }
            }
            return { cow, calf };
        }
        if (!this.farmId) throw new Error("No active farm");
        if (!cow.updatedAt) throw new Error(`"${cow.tagId}" has not been saved yet.`);
        const row = data => { const r = this._appFormatToDbRow(data); delete r.farm_id; return r; };
        const entries = data => (data.history || []).filter(h => this._isUuid(h.id))
            .map(h => ({ id: h.id, date: h.date || '', type: h.type || 'General', description: h.description || '', performer: h.performer || '', details: h.details || null }));
        // The calf's own entries need ids before they are sent, so a retry cannot add them twice.
        (calf.history || []).forEach(h => { if (!this._isUuid(h.id)) h.id = this._newUuid(); });
        const { data, error } = await this.supabase.rpc('save_cow_with_calf', {
            p_farm_id: this.farmId,
            p_dam: row(cow), p_dam_stamp: cow.updatedAt, p_dam_history: entries(cow),
            p_calf: row(calf), p_calf_history: entries(calf)
        });
        if (error) {
            if (error.message === 'CONFLICT') {
                const err = new Error(`"${cow.tagId}" was changed or removed by someone else since you opened it. Nothing was saved. The latest version has been loaded, so please check it and try again.`);
                err.code = 'CONFLICT';
                throw err;
            }
            if (error.code === '23505') {
                const err = new Error(`The tag "${calf.tagId}" is already in use on this farm. Nothing was saved. Give the calf a different tag.`);
                err.code = 'TAG_IN_USE';
                throw err;
            }
            throw error;
        }
        cow.updatedAt = calf.updatedAt = data && data.updated_at;
        this._photoByTag.set(calf.tagId, calf.image || '');
        return { cow, calf };
    }

    async _saveCow(cowData) {
        if (this.mode === 'supabase') {
            if (!this.farmId) throw new Error("No active farm");
            const dbRow = this._appFormatToDbRow(cowData);
            dbRow.updated_at = new Date().toISOString();
            let upserted;
            if (cowData.updatedAt) {
                // Optimistic check: only overwrite the row if nobody changed it since
                // this copy was loaded. Zero rows back means it changed (or was removed).
                const { data, error } = await this.supabase
                    .from('cattle')
                    .update(dbRow)
                    .eq('farm_id', this.farmId)
                    .eq('tag_id', cowData.tagId)
                    .eq('updated_at', cowData.updatedAt)
                    .select();
                if (error) throw error;
                if (!data || data.length === 0) {
                    const err = new Error(`"${cowData.tagId}" was changed or removed by someone else since you opened it. Nothing was saved. The latest version has been loaded, so please check it and try again.`);
                    err.code = 'CONFLICT';
                    throw err;
                }
                upserted = data[0];
            } else {
                const { data, error } = await this.supabase
                    .from('cattle')
                    .upsert(dbRow, { onConflict: 'farm_id,tag_id' })
                    .select().single();
                if (error) throw error;
                upserted = data;
            }
            cowData.updatedAt = upserted.updated_at;

            // Add any history entries the database does not have yet.
            // Existing entries are never deleted or rewritten, so two people
            // editing the same animal cannot wipe each other's records.
            await this._appendNewHistory([{ cattleId: upserted.id, history: cowData.history || [] }]);
            return cowData;
        }
        if (this.mode === 'server') {
            const list = await this.getAllCattle();
            const idx = list.findIndex(c => c.tagId === cowData.tagId);
            if (idx > -1) list[idx] = cowData; else list.push(cowData);
            const r = await fetch('/api/save', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(list) });
            if (!r.ok) throw new Error("Failed to save cow to server");
            return cowData;
        }
        return new Promise((resolve, reject) => {
            const tx = this.db.transaction(['cattle'], 'readwrite');
            const req = tx.objectStore('cattle').put(cowData);
            req.onsuccess = () => resolve(cowData);
            req.onerror = () => reject(req.error);
        });
    }

    /**
     * Adds the same history event to many animals in one write (one insert in
     * the cloud, one request to the server, one transaction in the browser).
     * `event` is { date, type, description, performer }; each animal gets its own id.
     * Returns how many animals were found.
     */
    async addHistoryBulk(tagIds, event) {
        const wanted = new Set(tagIds);
        const make = () => ({ id: this._newUuid(), date: event.date || '', type: event.type || 'General', description: event.description || '', performer: event.performer || '', ...(event.details ? { details: event.details } : {}) });
        if (wanted.size === 0) return 0;
        if (this.mode === 'supabase') {
            if (!this.farmId) throw new Error("No active farm");
            const tags = [...wanted];
            const idRows = [];
            for (let i = 0; i < tags.length; i += 100) {
                const { data, error } = await this.supabase.from('cattle').select('id, tag_id')
                    .eq('farm_id', this.farmId).in('tag_id', tags.slice(i, i + 100));
                if (error) throw error;
                idRows.push(...data);
            }
            if (idRows.length === 0) return 0;
            const rows = idRows.map(r => ({ ...make(), farm_id: this.farmId, cattle_id: r.id }));
            const { error } = await this.supabase.from('cattle_history').insert(rows);
            if (error) throw error;
            return rows.length;
        }
        if (this.mode === 'server') {
            const list = await this.getAllCattle();
            let n = 0;
            list.forEach(c => { if (wanted.has(c.tagId)) { c.history = [...(c.history || []), make()]; n++; } });
            if (n === 0) return 0;
            const r = await fetch('/api/save', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(list) });
            if (!r.ok) throw new Error("Failed to save history to server");
            return n;
        }
        const list = (await this.getAllCattle()).filter(c => wanted.has(c.tagId));
        if (list.length === 0) return 0;
        return new Promise((resolve, reject) => {
            const tx = this.db.transaction(['cattle'], 'readwrite');
            const store = tx.objectStore('cattle');
            list.forEach(c => { c.history = [...(c.history || []), make()]; store.put(c); });
            tx.oncomplete = () => resolve(list.length);
            tx.onerror = () => reject(tx.error);
            tx.onabort = () => reject(tx.error || new Error('The history could not be saved.'));
        });
    }

    /** Removes one history event of an animal. */
    async deleteHistoryEntry(tagId, entryId) {
        if (this.mode === 'supabase') {
            if (!this.farmId) throw new Error("No active farm");
            if (!this._isUuid(entryId)) throw new Error("This event has not been saved to the cloud yet, so it cannot be deleted.");
            // A delete that row-level security refuses returns no error and no rows.
            const { data, error } = await this.supabase.from('cattle_history').delete()
                .eq('id', entryId).eq('farm_id', this.farmId).select('id');
            if (error) throw error;
            if (!data || data.length === 0) throw new Error("The event was not deleted (it may already be gone, or only a farm owner or admin can delete events).");
            return true;
        }
        const cow = (await this.getAllCattle()).find(c => c.tagId === tagId);
        if (!cow) throw new Error(`"${tagId}" was not found.`);
        cow.history = (cow.history || []).filter(h => String(h.id) !== String(entryId));
        await this.saveCow(cow);
        return true;
    }

    async deleteCow(tagId) {
        if (this.mode === 'supabase') {
            if (!this.farmId) throw new Error("No active farm");
            // Only owners and admins may delete. A refused delete returns no error and no rows.
            const { data, error } = await this.supabase.from('cattle').delete()
                .eq('tag_id', tagId).eq('farm_id', this.farmId).select('id,image');
            if (error) throw error;
            if (!data || data.length === 0) throw new Error(`"${tagId}" was not deleted (it may already be gone, or only a farm owner or admin can delete animals).`);
            this._removePhotos(data.map(r => r.image));
            this._photoByTag.delete(tagId);
            return true;
        }
        if (this.mode === 'server') {
            const list = await this.getAllCattle();
            const r = await fetch('/api/save', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(list.filter(c => c.tagId !== tagId)) });
            if (!r.ok) throw new Error("Failed to delete cow from server");
            return true;
        }
        return new Promise((resolve, reject) => {
            const tx = this.db.transaction(['cattle'], 'readwrite');
            const req = tx.objectStore('cattle').delete(tagId);
            req.onsuccess = () => resolve(true);
            req.onerror = () => reject(req.error);
        });
    }

    /**
     * Folds `dropTag` into `keepTag`: they are the same animal entered twice. The kept
     * animal keeps its tag and details, takes what it lacks from the other, and gets the
     * other's history; links to the other tag move to the kept one. In the cloud one
     * database function does all of it, so it can never be left half done.
     */
    async mergeCows(keepTag, dropTag, performer) {
        if (this.mode === 'supabase') {
            if (!this.farmId) throw new Error("No active farm");
            const { data, error } = await this.supabase.rpc('merge_cattle', { p_farm_id: this.farmId, p_keep: keepTag, p_drop: dropTag, p_performer: performer || '' });
            if (error) {
                if (error.message === 'NOT_FOUND') throw new Error(`"${keepTag}" or "${dropTag}" was changed or removed by someone else. Nothing was merged.`);
                throw error;
            }
            if (data && data.spare_image) this._removePhotos([data.spare_image]);
            this._photoByTag.delete(dropTag);
            return true;
        }
        const list = await this.getAllCattle();
        const keep = list.find(c => c.tagId === keepTag), drop = list.find(c => c.tagId === dropTag);
        if (!keep || !drop || keep === drop) throw new Error(`"${keepTag}" or "${dropTag}" is no longer in the herd. Nothing was merged.`);
        await this.saveCow(mergedAnimal(keep, drop, performer));
        await this.replaceTagReferences(dropTag, keepTag, keepTag);
        await this.deleteCow(dropTag);
        return true;
    }

    /**
     * Renames an animal's tag as one operation. In the cloud the same row is
     * updated (so its history stays attached); offline the new record is
     * written and the old one removed inside a single transaction.
     * Throws, and changes nothing, if the new tag is already in use.
     */
    async renameCow(oldTag, newTag, expectedUpdatedAt) {
        if (!oldTag || !newTag) throw new Error("Both the old and new tag are needed");
        if (oldTag === newTag) return true;
        if (this.mode === 'supabase') {
            if (!this.farmId) throw new Error("No active farm");
            const { data: clash, error: clashErr } = await this.supabase.from('cattle').select('id')
                .eq('farm_id', this.farmId).eq('tag_id', newTag).limit(1);
            if (clashErr) throw clashErr;
            if (clash.length > 0) throw new Error(`Tag "${newTag}" is already used by another animal`);
            let q = this.supabase.from('cattle').update({ tag_id: newTag, updated_at: new Date().toISOString() })
                .eq('farm_id', this.farmId).eq('tag_id', oldTag);
            if (expectedUpdatedAt) q = q.eq('updated_at', expectedUpdatedAt);
            const { data, error } = await q.select('id, updated_at');
            if (error) throw error;
            if (!data || data.length === 0) {
                if (expectedUpdatedAt) {
                    const err = new Error(`"${oldTag}" was changed or removed by someone else since you opened it. Nothing was saved. The latest version has been loaded, so please check it and try again.`);
                    err.code = 'CONFLICT';
                    throw err;
                }
                throw new Error(`Animal "${oldTag}" was not found`);
            }
            return data[0].updated_at || true;
        }
        if (this.mode === 'server') {
            const list = await this.getAllCattle();
            if (list.some(c => c.tagId === newTag)) throw new Error(`Tag "${newTag}" is already used by another animal`);
            const idx = list.findIndex(c => c.tagId === oldTag);
            if (idx === -1) throw new Error(`Animal "${oldTag}" was not found`);
            list[idx] = { ...list[idx], tagId: newTag };
            const r = await fetch('/api/save', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(list) });
            if (!r.ok) throw new Error("Failed to rename cow on server");
            return true;
        }
        return new Promise((resolve, reject) => {
            const tx = this.db.transaction(['cattle'], 'readwrite');
            const store = tx.objectStore('cattle');
            let failure = null;
            tx.oncomplete = () => resolve(true);
            tx.onerror = () => reject(failure || tx.error);
            tx.onabort = () => reject(failure || tx.error || new Error("Rename was cancelled"));
            const getNew = store.get(newTag);
            getNew.onsuccess = () => {
                if (getNew.result) { failure = new Error(`Tag "${newTag}" is already used by another animal`); tx.abort(); return; }
                const getOld = store.get(oldTag);
                getOld.onsuccess = () => {
                    if (!getOld.result) { failure = new Error(`Animal "${oldTag}" was not found`); tx.abort(); return; }
                    store.put({ ...getOld.result, tagId: newTag });
                    store.delete(oldTag);
                };
            };
        });
    }

    /**
     * Points every other animal's dam/sire, and every task's target, that is
     * oldTag at a new value. Used after a rename (newTag) or a delete ('' for
     * pedigree, a task target such as 'All Active' for tasks).
     * Returns how many records changed.
     */
    async replaceTagReferences(oldTag, newCattleValue, newTaskValue) {
        if (!oldTag) return { cattle: 0, tasks: 0 };
        // In the cloud the database does this itself, in the same step as the rename or delete
        // (trigger cascade_cattle_tag), so the links can never be left half changed.
        if (this.mode === 'supabase') return { cattle: 0, tasks: 0 };
        const list = await this.getAllCattle();
        const touched = [];
        list.forEach(c => {
            let changed = false;
            if (c.dam === oldTag) { c.dam = newCattleValue; changed = true; }
            if (c.sire === oldTag) { c.sire = newCattleValue; changed = true; }
            if (changed) touched.push(c);
        });
        if (touched.length > 0) {
            if (this.mode === 'server') {
                const r = await fetch('/api/save', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(list) });
                if (!r.ok) throw new Error("Failed to update pedigree links on server");
            } else {
                await new Promise((resolve, reject) => {
                    const tx = this.db.transaction(['cattle'], 'readwrite');
                    tx.oncomplete = () => resolve(true);
                    tx.onerror = () => reject(tx.error);
                    touched.forEach(c => tx.objectStore('cattle').put(c));
                });
            }
        }
        const tasks = (await this.getAllTasks()).filter(t => t.targetCattle === oldTag);
        for (const t of tasks) {
            await this.saveTask({ ...t, targetCattle: newTaskValue });
        }
        return { cattle: touched.length, tasks: tasks.length };
    }

    async bulkSaveCattle(cattleList) {
        if (this.mode === 'supabase') {
            if (!this.farmId) throw new Error("No active farm");
            // Merge: animals in the list are added or updated by tag.
            // Animals that are not in the list are left alone.
            const byTag = new Map();
            cattleList.forEach(cow => { if (cow && cow.tagId) byTag.set(cow.tagId, cow); });
            const cows = [...byTag.values()];
            const saved = [];
            for (let i = 0; i < cows.length; i += 50) {
                const stamp = new Date().toISOString();
                const rows = cows.slice(i, i + 50).map(c => ({ ...this._appFormatToDbRow(c), updated_at: stamp }));
                const { data, error } = await this.supabase
                    .from('cattle')
                    .upsert(rows, { onConflict: 'farm_id,tag_id' })
                    .select('id, tag_id');
                if (error) throw error;
                saved.push(...data);
            }
            await this._appendNewHistory(saved.map(row => ({
                cattleId: row.id,
                history: (byTag.get(row.tag_id) || {}).history || []
            })));
            return true;
        }
        if (this.mode === 'server') {
            // The local server replaces the whole file, so merge with what is there first.
            const merged = new Map((await this.getAllCattle()).map(c => [c.tagId, c]));
            cattleList.forEach(cow => { if (cow && cow.tagId) merged.set(cow.tagId, cow); });
            const r = await fetch('/api/save', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify([...merged.values()]) });
            if (!r.ok) throw new Error("Failed to bulk save cattle to server");
            return true;
        }
        return new Promise((resolve, reject) => {
            const tx = this.db.transaction(['cattle'], 'readwrite');
            const store = tx.objectStore('cattle');
            tx.oncomplete = () => resolve(true);
            tx.onerror = () => reject(tx.error);
            cattleList.forEach(cow => store.put(cow));
        });
    }

    async clearAllCattle() {
        if (this.mode === 'supabase') {
            if (!this.farmId) throw new Error("No active farm");
            // Row-level security silently skips rows a member may not delete, so check first.
            if (!this.isFarmAdmin()) throw new Error("Only a farm owner or admin can delete animals.");
            const { data, error } = await this.supabase.from('cattle').delete().eq('farm_id', this.farmId).select('id,image');
            if (error) throw error;
            this._removePhotos((data || []).map(r => r.image));
            this._photoByTag = new Map();
            return true;
        }
        if (this.mode === 'server') {
            const r = await fetch('/api/save', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify([]) });
            if (!r.ok) throw new Error("Failed to clear cattle");
            return true;
        }
        return new Promise((resolve, reject) => {
            const tx = this.db.transaction(['cattle'], 'readwrite');
            const req = tx.objectStore('cattle').clear();
            req.onsuccess = () => resolve(true);
            req.onerror = () => reject(req.error);
        });
    }

    // ==================== TASKS METHODS ====================

    async getAllTasks() {
        if (this.readOnly) return this._snap('tasks');
        if (this.mode === 'supabase') {
            if (!this.farmId) return [];
            const farmId = this.farmId;
            const data = await this._fetchAll(() => this.supabase.from('tasks').select('*')
                .eq('farm_id', farmId).order('created_at').order('id'));
            return data.map(t => ({
                id: t.id, title: t.title, description: t.description, dueDate: t.due_date,
                status: this._normaliseTaskStatus(t.status),
                category: t.category || 'General',
                targetCattle: t.cattle_tag || 'All Active',
                priority: t.priority
            }));
        }
        if (this.mode === 'server') {
            const r = await fetch('/api/tasks');
            if (!r.ok) throw new Error("Failed to fetch tasks");
            return await r.json();
        }
        return new Promise((resolve, reject) => {
            const tx = this.db.transaction(['tasks'], 'readonly');
            const req = tx.objectStore('tasks').getAll();
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
    }

    async saveTask(taskData) {
        if (this.mode === 'supabase') {
            if (!this.farmId) throw new Error("No active farm");
            const row = {
                farm_id: this.farmId, title: taskData.title, description: taskData.description,
                due_date: taskData.dueDate,
                status: this._normaliseTaskStatus(taskData.status),
                priority: taskData.priority || 'medium',
                cattle_tag: taskData.targetCattle || taskData.cattleTag || null,
                category: taskData.category || null
            };
            const isExisting = taskData.id && typeof taskData.id === 'string' && taskData.id.includes('-');
            const write = async (r) => {
                if (isExisting) {
                    const res = await this.supabase.from('tasks').update(r)
                        .eq('id', taskData.id).eq('farm_id', this.farmId).select();
                    if (res.error) return res;
                    if (res.data.length > 0) return { data: res.data[0], error: null };
                    // Not in this farm (for example a task restored from a backup): add it.
                }
                return this.supabase.from('tasks').insert(r).select().single();
            };
            let { data, error } = await write(row);
            if (error && error.code === 'PGRST204') {
                // The tasks.category column has not been added yet (see supabase/migrations).
                // Save without it rather than failing.
                const { category, ...withoutCategory } = row;
                ({ data, error } = await write(withoutCategory));
            }
            if (error) throw error;
            taskData.id = data.id;
            return taskData;
        }
        if (this.mode === 'server') {
            const list = await this.getAllTasks();
            if (taskData.id) {
                const i = list.findIndex(t => t.id === taskData.id);
                if (i > -1) list[i] = taskData; else list.push(taskData);
            } else { taskData.id = Date.now(); list.push(taskData); }
            const r = await fetch('/api/tasks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(list) });
            if (!r.ok) throw new Error("Failed to save task");
            return taskData;
        }
        return new Promise((resolve, reject) => {
            const tx = this.db.transaction(['tasks'], 'readwrite');
            const req = tx.objectStore('tasks').put(taskData);
            req.onsuccess = (e) => { if (!taskData.id) taskData.id = e.target.result; resolve(taskData); };
            req.onerror = () => reject(req.error);
        });
    }

    async deleteTask(taskId) {
        if (this.mode === 'supabase') {
            if (!this.farmId) throw new Error("No active farm");
            const { error } = await this.supabase.from('tasks').delete().eq('id', taskId).eq('farm_id', this.farmId);
            if (error) throw error;
            return true;
        }
        if (this.mode === 'server') {
            const list = await this.getAllTasks();
            const r = await fetch('/api/tasks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(list.filter(t => t.id !== taskId)) });
            if (!r.ok) throw new Error("Failed to delete task");
            return true;
        }
        return new Promise((resolve, reject) => {
            const tx = this.db.transaction(['tasks'], 'readwrite');
            const req = tx.objectStore('tasks').delete(taskId);
            req.onsuccess = () => resolve(true);
            req.onerror = () => reject(req.error);
        });
    }

    // ==================== PADDOCKS METHODS ====================

    async getAllPaddocks() {
        if (this.readOnly) return this._snap('paddocks');
        if (this.mode === 'supabase') {
            if (!this.farmId) return [];
            const { data, error } = await this.supabase.from('paddocks').select('*')
                .eq('farm_id', this.farmId);
            if (error) throw error;
            return data.map(p => ({ id: p.paddock_id, name: p.name, size: p.size, type: p.type, category: p.category, description: p.description, coordinates: p.coordinates, restDays: (p.rest_days === null || p.rest_days === undefined) ? null : p.rest_days }));
        }
        if (this.mode === 'server') {
            const r = await fetch('/api/paddocks');
            if (!r.ok) throw new Error("Failed to fetch paddocks");
            return await r.json();
        }
        const offline = await this.getSetting('paddocks');
        return offline || [];
    }

    _paddockRow(p) {
        return { farm_id: this.farmId, paddock_id: p.id, name: p.name, size: (p.size === null || p.size === undefined) ? null : String(p.size), type: p.type, category: p.category, description: p.description, coordinates: p.coordinates, rest_days: (p.restDays === null || p.restDays === undefined || p.restDays === '') ? null : Number(p.restDays) };
    }

    /** Adds or updates one paddock. Never touches the others. */
    async savePaddock(paddock) {
        if (!paddock || !paddock.id) throw new Error("Paddock has no id");
        if (this.mode === 'supabase') {
            if (!this.farmId) throw new Error("No active farm");
            const { error } = await this.supabase.from('paddocks')
                .upsert(this._paddockRow(paddock), { onConflict: 'farm_id,paddock_id' });
            if (error) throw error;
            return paddock;
        }
        const list = (await this.getAllPaddocks()) || [];
        const idx = list.findIndex(p => p.id === paddock.id);
        if (idx > -1) list[idx] = paddock; else list.push(paddock);
        await this.savePaddocks(list);
        return paddock;
    }

    /** Removes one paddock. Never touches the others. */
    async deletePaddock(paddockId) {
        if (this.mode === 'supabase') {
            if (!this.farmId) throw new Error("No active farm");
            // Only owners and admins may delete. A refused delete returns no error and no rows.
            const { data, error } = await this.supabase.from('paddocks').delete()
                .eq('farm_id', this.farmId).eq('paddock_id', paddockId).select('paddock_id');
            if (error) throw error;
            if (!data || data.length === 0) throw new Error("The paddock was not deleted (it may already be gone, or only a farm owner or admin can delete paddocks).");
            return true;
        }
        const list = (await this.getAllPaddocks()) || [];
        await this.savePaddocks(list.filter(p => p.id !== paddockId));
        return true;
    }

    /**
     * Saves a list of paddocks. In the cloud this only adds or updates (it
     * never deletes; use deletePaddock for that). In local and offline modes
     * it writes the whole list.
     */
    async savePaddocks(paddocksList) {
        if (this.mode === 'supabase') {
            if (!this.farmId) throw new Error("No active farm");
            if (paddocksList.length > 0) {
                const { error } = await this.supabase.from('paddocks')
                    .upsert(paddocksList.map(p => this._paddockRow(p)), { onConflict: 'farm_id,paddock_id' });
                if (error) throw error;
            }
            return true;
        }
        if (this.mode === 'server') {
            const r = await fetch('/api/paddocks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(paddocksList) });
            if (!r.ok) throw new Error("Failed to save paddocks");
            return true;
        }
        await this.saveSetting('paddocks', paddocksList);
        return true;
    }

    // ==================== SETTINGS METHODS ====================

    async saveSetting(key, value) {
        if (this.mode === 'supabase') {
            if (!this.farmId) throw new Error("No active farm");
            const { error } = await this.supabase.from('settings')
                .upsert({ farm_id: this.farmId, key, value }, { onConflict: 'farm_id,key' });
            if (error) throw error;
            return value;
        }
        if (this.mode === 'server') {
            const r = await fetch('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key, value }) });
            if (!r.ok) throw new Error("Failed to save setting");
            return value;
        }
        return new Promise((resolve, reject) => {
            const tx = this.db.transaction(['settings'], 'readwrite');
            const req = tx.objectStore('settings').put({ key, value });
            req.onsuccess = () => resolve(value);
            req.onerror = () => reject(req.error);
        });
    }

    async getSetting(key) {
        if (this.readOnly) {
            const v = this._snap('settings')[key];
            return v === undefined ? null : v;
        }
        if (this.mode === 'supabase') {
            if (!this.farmId) return null;
            const { data, error } = await this.supabase.from('settings')
                .select('value').eq('farm_id', this.farmId).eq('key', key).limit(1);
            if (error) throw error;
            return data.length > 0 ? data[0].value : null;
        }
        if (this.mode === 'server') {
            const r = await fetch('/api/settings');
            if (!r.ok) throw new Error("Failed to get settings");
            const settings = await r.json();
            return settings[key] || null;
        }
        return new Promise((resolve, reject) => {
            const tx = this.db.transaction(['settings'], 'readonly');
            const req = tx.objectStore('settings').get(key);
            req.onsuccess = () => resolve(req.result ? req.result.value : null);
            req.onerror = () => reject(req.error);
        });
    }

    // ==================== DATA FORMAT HELPERS ====================

    /** The app uses 'Pending' / 'Completed'; older rows were saved as 'pending'. */
    _normaliseTaskStatus(status) {
        const s = String(status || 'Pending').trim();
        return s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : 'Pending';
    }

    _historyKey(h) {
        return [h.date || '', h.type || 'General', h.description || ''].join('|');
    }

    /**
     * Inserts history entries that are not in the database yet.
     * entries: [{ cattleId, history: [...] }]. Nothing is ever deleted here.
     */
    async _appendNewHistory(entries) {
        const wanted = entries.filter(e => e.cattleId && e.history && e.history.length > 0);
        if (wanted.length === 0) return;

        const existing = [];
        const ids = wanted.map(e => e.cattleId);
        for (let i = 0; i < ids.length; i += 100) {
            const chunk = ids.slice(i, i + 100);
            const rows = await this._fetchAll(() => this.supabase
                .from('cattle_history')
                .select('id, cattle_id, date, type, description')
                .in('cattle_id', chunk)
                .order('id'));
            existing.push(...rows);
        }
        const knownIds = new Set(existing.map(h => String(h.id)));
        const knownKeys = new Set(existing.map(h => h.cattle_id + '|' + this._historyKey(h)));

        // Entries created by the app carry their own UUID, so identity is the id:
        // two genuine entries with the same text are two rows, and sending the
        // same entry twice is harmless. Only legacy entries (numeric or missing
        // ids, from old backups and local storage) are matched by date, type
        // and text, because they have no usable id.
        const fresh = [];
        const queued = new Set();
        wanted.forEach(e => e.history.forEach(h => {
            let id = h.id;
            if (this._isUuid(id)) {
                if (knownIds.has(String(id)) || queued.has(String(id))) return;
            } else {
                if (knownKeys.has(e.cattleId + '|' + this._historyKey(h))) return;
                id = this._newUuid();
                h.id = id; // remember it so a retry or second save does not insert it again
            }
            queued.add(String(id));
            fresh.push({
                id: id,
                farm_id: this.farmId,
                cattle_id: e.cattleId,
                date: h.date || '',
                type: h.type || 'General',
                description: h.description || '',
                performer: h.performer || '',
                details: h.details || null
            });
        }));

        for (let i = 0; i < fresh.length; i += 200) {
            const { error } = await this.supabase
                .from('cattle_history')
                .upsert(fresh.slice(i, i + 200), { onConflict: 'id', ignoreDuplicates: true });
            if (error) throw error;
        }
    }

    /**
     * Reads every row of a query, PAGE_SIZE at a time (the server returns at most
     * 1000 rows per request). makeQuery must return a fresh, ordered query each
     * call. Throws on any error, so a failure never looks like a short list.
     */
    async _fetchAll(makeQuery) {
        const all = [];
        for (let from = 0; ; from += PAGE_SIZE) {
            const { data, error } = await makeQuery().range(from, from + PAGE_SIZE - 1);
            if (error) throw error;
            all.push(...data);
            if (data.length < PAGE_SIZE) break;
        }
        return all;
    }

    _isUuid(value) {
        return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
    }

    _newUuid() {
        if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
        return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, ch => {
            const r = Math.random() * 16 | 0;
            return (ch === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
        });
    }

    // ==================== PHOTOS IN STORAGE ====================

    /** True for a picture held as text on the record (how photos were saved before December 2026). */
    _isInlinePhoto(value) {
        return typeof value === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(value);
    }

    /** True for a link to a file in this app's photo bucket. */
    _isStoredPhoto(value) {
        return typeof value === 'string' && value.includes(PHOTO_URL_MARK);
    }

    /** Puts a data: picture in Storage under this farm's folder and returns its public link. */
    async _uploadPhoto(dataUrl) {
        const m = /^data:(image\/(jpeg|png|webp));base64,(.+)$/.exec(dataUrl);
        if (!m) throw new Error('Not a photo this app can store.');
        const binary = atob(m[3]);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        const filePath = this.farmId + '/' + crypto.randomUUID() + '.' + (m[2] === 'jpeg' ? 'jpg' : m[2]);
        const bucket = this.supabase.storage.from(PHOTO_BUCKET);
        // The name is random and never reused, so the file can be cached for a year.
        const { error } = await bucket.upload(filePath, new Blob([bytes], { type: m[1] }), { contentType: m[1], cacheControl: '31536000', upsert: false });
        if (error) throw error;
        const url = bucket.getPublicUrl(filePath).data.publicUrl;
        if (!this._isStoredPhoto(url)) throw new Error('Storage returned an unexpected link.');
        return url;
    }

    /** Removes photo files (best effort, in the background). Only files inside this farm's folder. */
    _removePhotos(urls) {
        if (this.mode !== 'supabase' || !this.farmId) return;
        const paths = (urls || []).filter(u => this._isStoredPhoto(u))
            .map(u => decodeURIComponent(u.split(PHOTO_URL_MARK)[1].split('?')[0]))
            .filter(p => p.startsWith(this.farmId + '/'));
        if (paths.length === 0) return;
        Promise.resolve()
            .then(() => this.supabase.storage.from(PHOTO_BUCKET).remove(paths))
            .then(res => { if (res && res.error) console.warn('Old photo file not removed:', res.error.message); })
            .catch(err => console.warn('Old photo file not removed:', err && err.message));
    }

    /**
     * Moves photos still held as text on the record into Storage, one at a
     * time. Each file is uploaded and read back before the record is pointed
     * at it, and the record is only changed if nobody has saved it meanwhile.
     * Stops at the first problem and leaves the rest as they are.
     * The animals in the list are updated in place. Returns how many moved.
     */
    async movePhotosToStorage(cattleList) {
        if (this.mode !== 'supabase' || !this.farmId || this.readOnly || this._movingPhotos) return 0;
        this._movingPhotos = true;
        const farmId = this.farmId;
        let moved = 0;
        try {
            for (const cow of cattleList || []) {
                if (this.farmId !== farmId || this.readOnly) break;
                if (!this._isInlinePhoto(cow.image) || !cow.updatedAt) continue;
                const url = await this._uploadPhoto(cow.image);
                let pointed = false;
                try {
                    const check = await fetch(url, { cache: 'no-store' });
                    const size = check.ok ? (await check.blob()).size : 0;
                    if (size === 0) throw new Error('The uploaded photo could not be read back.');
                    // updated_at is left alone on purpose: an open edit form stays valid.
                    const { data, error } = await this.supabase.from('cattle')
                        .update({ image: url })
                        .eq('farm_id', farmId).eq('tag_id', cow.tagId).eq('updated_at', cow.updatedAt)
                        .select('id');
                    if (error) throw error;
                    pointed = !!(data && data.length);
                } finally {
                    if (!pointed) this._removePhotos([url]);
                }
                if (!pointed) continue; // someone saved this animal meanwhile: it moves on a later visit
                cow.image = url;
                this._photoByTag.set(cow.tagId, url);
                moved++;
            }
        } catch (err) {
            console.warn('Photos not moved to storage this time:', err && err.message);
        } finally {
            this._movingPhotos = false;
        }
        return moved;
    }

    _dbRowToAppFormat(row, historyRows = []) {
        return {
            tagId: row.tag_id, otherId: row.other_id || '', name: row.name || '', breed: row.breed || 'Nguni',
            gender: row.gender || 'Cow', dob: row.dob || '', status: row.status || 'Active',
            pregnant: row.pregnant || false, expectedCalvingDate: row.expected_calving_date || null,
            inseminationMethod: row.insemination_method || null, dam: row.dam || '',
            sire: row.sire || '', pasture: row.pasture || '',
            purchasePrice: row.purchase_price, purchaseDate: row.purchase_date || '',
            supplier: row.supplier || '', salePrice: row.sale_price,
            saleDate: row.sale_date || null, buyer: row.buyer || null,
            image: row.image || '',
            updatedAt: row.updated_at || null,
            history: historyRows.map(h => ({ id: h.id, date: h.date, type: h.type, description: h.description, performer: h.performer, ...(h.details ? { details: h.details } : {}) }))
        };
    }

    _appFormatToDbRow(cowData) {
        return {
            farm_id: this.farmId,
            tag_id: cowData.tagId, other_id: cowData.otherId || '', name: cowData.name || '', breed: cowData.breed || 'Nguni',
            gender: cowData.gender || 'Cow', dob: cowData.dob || '', status: cowData.status || 'Active',
            pregnant: cowData.pregnant || false, expected_calving_date: cowData.expectedCalvingDate || null,
            insemination_method: cowData.inseminationMethod || null, dam: cowData.dam || '',
            sire: cowData.sire || '', pasture: cowData.pasture || '',
            purchase_price: numOrNull(cowData.purchasePrice) || null, purchase_date: cowData.purchaseDate || '',
            supplier: cowData.supplier || '', sale_price: numOrNull(cowData.salePrice) || null,
            sale_date: cowData.saleDate || null, buyer: cowData.buyer || null,
            image: cowData.image || ''
        };
    }

    // ==================== ADMIN METHODS (Superadmin only) ====================

    /**
     * Get all farms (superadmin only - RLS allows it).
     */
    async adminGetAllFarms() {
        if (!this.isSuperAdmin()) throw new Error("Not authorized");
        const { data, error } = await this.supabase.from('farms').select('*, farm_members(user_id, role)');
        if (error) throw error;
        return data;
    }

    /**
     * Access a specific farm as superadmin (switch context).
     */
    async adminAccessFarm(farmId) {
        if (!this.isSuperAdmin()) throw new Error("Not authorized");
        // Support access lives in memory only. It is never saved to the profile,
        // so the next sign-in puts the superadmin back in their own farm.
        this.farmId = farmId;
        this.farmRole = 'owner';
        this.supportMode = true;
    }

    /** Leaves support mode and returns to the signed-in person's own farm. */
    async exitSupportMode() {
        this.supportMode = false;
        await this._loadFarmContext();
    }

    /**
     * Usage figures for the Admin Panel (superadmin only, enforced in the database).
     */
    async adminGetUsageStats() {
        if (!this.isSuperAdmin()) throw new Error("Not authorized");
        const { data, error } = await this.supabase.rpc('admin_usage_stats');
        if (error) throw error;
        return data;
    }

    /**
     * Get all user profiles (superadmin only).
     */
    async adminGetAllUsers() {
        if (!this.isSuperAdmin()) throw new Error("Not authorized");
        // Get profiles
        const { data: profiles, error } = await this.supabase.from('profiles').select('*');
        if (error) throw error;

        // Get farm memberships for all users
        const { data: allMembers, error: memErr } = await this.supabase.from('farm_members').select('user_id, farm_id, role, farms(name)');
        if (memErr) throw memErr;

        // Merge memberships into profiles
        return profiles.map(p => ({
            ...p,
            memberships: (allMembers || []).filter(m => m.user_id === p.id).map(m => ({
                farm_id: m.farm_id,
                farm_name: m.farms?.name || 'Unknown',
                role: m.role
            }))
        }));
    }
}

// While the app shows the saved offline copy, every method that changes data refuses with one clear message
// (the app shows it as a single toast), so nothing can fail in an odd way half-way through.
['saveCow', 'addHistoryBulk', 'deleteHistoryEntry', 'deleteCow', 'renameCow', 'replaceTagReferences',
 'bulkSaveCattle', 'mergeCows', 'clearAllCattle', 'saveTask', 'deleteTask', 'savePaddock', 'deletePaddock', 'savePaddocks',
 'saveSetting', 'updateFarm', 'joinFarm', 'removeFarmMember', 'updateFarmMemberRole', 'switchFarm',
 'adminAccessFarm', 'exitSupportMode', 'updatePassword', 'changePassword'].forEach(function (name) {
    const original = CattleiticsDB.prototype[name];
    if (typeof original !== 'function') return;
    CattleiticsDB.prototype[name] = function () {
        if (this.readOnly) return Promise.reject(Object.assign(new Error(READ_ONLY_MESSAGE), { code: 'READ_ONLY' }));
        return original.apply(this, arguments);
    };
});

/**
 * Image Compression Utility
 */
function compressImage(file, maxDimension = 600, quality = 0.7) {
    return new Promise((resolve, reject) => {
        if (!file || !String(file.type || '').startsWith('image/')) {
            reject(new Error('Please choose a photo (an image file).'));
            return;
        }
        if (file.size > 15 * 1024 * 1024) {
            reject(new Error('That photo is too large (over 15 MB). Please choose a smaller one.'));
            return;
        }
        const reader = new FileReader();
        reader.readAsDataURL(file);
        reader.onload = (event) => {
            const img = new Image();
            img.src = event.target.result;
            img.onload = () => {
                const canvas = document.createElement('canvas');
                let width = img.width, height = img.height;
                if (width > height) { if (width > maxDimension) { height = Math.round((height * maxDimension) / width); width = maxDimension; } }
                else { if (height > maxDimension) { width = Math.round((width * maxDimension) / height); height = maxDimension; } }
                canvas.width = width; canvas.height = height;
                const ctx = canvas.getContext('2d');
                ctx.fillStyle = '#ffffff'; // transparent PNGs become white, not black
                ctx.fillRect(0, 0, width, height);
                ctx.drawImage(img, 0, 0, width, height);
                resolve(canvas.toDataURL('image/jpeg', quality));
            };
            img.onerror = () => reject(new Error('That file could not be read as a picture.'));
        };
        reader.onerror = () => reject(new Error('That file could not be read.'));
    });
}
