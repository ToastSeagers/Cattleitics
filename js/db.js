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

/** Supabase returns at most this many rows per request. */
const PAGE_SIZE = 1000;

class CattleiticsDB {
    constructor() {
        this.dbName = 'CattleiticsDB';
        this.dbVersion = 2;
        this.db = null;
        this.supabase = null;
        this.user = null;
        this.farmId = null;       // Active farm UUID
        this.farmRole = null;     // 'owner', 'admin', 'member'
        this.globalRole = null;   // 'user' or 'superadmin'
        this.mode = 'offline';    // 'supabase', 'server', 'offline'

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
                this.supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
                const { data: { session } } = await this.supabase.auth.getSession();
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
                    }
                    console.log("Cattleitics: Authenticated. Farm:", this.farmId);
                    return this;
                }
            } catch (err) {
                console.warn("Supabase connection failed:", err.message);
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

    // ==================== FARM CONTEXT ====================

    /**
     * Loads the user's active farm and role after authentication.
     */
    _loadFarmContext() {
        // Calls that arrive while a load is already running share that load.
        if (this._farmContextPromise) return this._farmContextPromise;
        this._farmContextPromise = this._loadFarmContextNow().finally(() => { this._farmContextPromise = null; });
        return this._farmContextPromise;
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
        if (!this.supabase) return [];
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

    /**
     * Invite a user to the current farm by email.
     */
    async inviteFarmMember(userId, role = 'member') {
        if (!this.farmId) throw new Error("No active farm");
        const { error } = await this.supabase
            .from('farm_members')
            .insert({ farm_id: this.farmId, user_id: userId, role });
        if (error) throw error;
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
        const { data, error } = await this.supabase.auth.signUp({ email, password });
        if (error) throw error;

        if (data.session) {
            this.user = data.session.user;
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

    async signOut() {
        if (!this.supabase) return;
        this.supportMode = false;
        await this.supabase.auth.signOut();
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

    async saveCow(cowData) {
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

    async deleteCow(tagId) {
        if (this.mode === 'supabase') {
            if (!this.farmId) throw new Error("No active farm");
            // Only owners and admins may delete. A refused delete returns no error and no rows.
            const { data, error } = await this.supabase.from('cattle').delete()
                .eq('tag_id', tagId).eq('farm_id', this.farmId).select('id');
            if (error) throw error;
            if (!data || data.length === 0) throw new Error(`"${tagId}" was not deleted (it may already be gone, or only a farm owner or admin can delete animals).`);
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
        if (this.mode === 'supabase') {
            if (!this.farmId) throw new Error("No active farm");
            let cattleChanged = 0;
            for (const col of ['dam', 'sire']) {
                const { data, error } = await this.supabase.from('cattle').update({ [col]: newCattleValue, updated_at: new Date().toISOString() })
                    .eq('farm_id', this.farmId).eq(col, oldTag).select('id');
                if (error) throw error;
                cattleChanged += data.length;
            }
            const { data: tData, error: tErr } = await this.supabase.from('tasks').update({ cattle_tag: newTaskValue })
                .eq('farm_id', this.farmId).eq('cattle_tag', oldTag).select('id');
            if (tErr) throw tErr;
            return { cattle: cattleChanged, tasks: tData.length };
        }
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
            const { error } = await this.supabase.from('cattle').delete().eq('farm_id', this.farmId);
            if (error) throw error;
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
        if (this.mode === 'supabase') {
            if (!this.farmId) return [];
            const { data, error } = await this.supabase.from('paddocks').select('*')
                .eq('farm_id', this.farmId);
            if (error) throw error;
            return data.map(p => ({ id: p.paddock_id, name: p.name, size: p.size, type: p.type, category: p.category, description: p.description, coordinates: p.coordinates }));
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
        return { farm_id: this.farmId, paddock_id: p.id, name: p.name, size: (p.size === null || p.size === undefined) ? null : String(p.size), type: p.type, category: p.category, description: p.description, coordinates: p.coordinates };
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
                performer: h.performer || ''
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

    _dbRowToAppFormat(row, historyRows = []) {
        return {
            tagId: row.tag_id, name: row.name || '', breed: row.breed || 'Nguni',
            gender: row.gender || 'Cow', dob: row.dob || '', status: row.status || 'Active',
            pregnant: row.pregnant || false, expectedCalvingDate: row.expected_calving_date || null,
            inseminationMethod: row.insemination_method || null, dam: row.dam || '',
            sire: row.sire || '', pasture: row.pasture || '',
            purchasePrice: row.purchase_price, purchaseDate: row.purchase_date || '',
            supplier: row.supplier || '', salePrice: row.sale_price,
            saleDate: row.sale_date || null, buyer: row.buyer || null,
            image: row.image || '',
            updatedAt: row.updated_at || null,
            history: historyRows.map(h => ({ id: h.id, date: h.date, type: h.type, description: h.description, performer: h.performer }))
        };
    }

    _appFormatToDbRow(cowData) {
        return {
            farm_id: this.farmId,
            tag_id: cowData.tagId, name: cowData.name || '', breed: cowData.breed || 'Nguni',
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

    // ==================== EXPORT ====================

    async exportCSV() {
        const cattle = await this.getAllCattle();
        const headers = ['Tag ID','Name','Breed','Gender','Date of Birth','Status','Current Pasture','Is Pregnant','Expected Calving Date','Insemination Method','Dam Tag','Sire Tag','Purchase Date','Purchase Price (ZAR)','Supplier','Sale Date','Sale Price (ZAR)','Buyer'];
        let csv = headers.join(',') + '\n';
        cattle.forEach(c => {
            const row = [c.tagId, c.name, c.breed, c.gender, c.dob, c.status, c.pasture, c.pregnant ? 'TRUE' : 'FALSE', c.expectedCalvingDate || '', c.inseminationMethod || '', c.dam, c.sire, c.purchaseDate || '', c.purchasePrice || '', c.supplier || '', c.saleDate || '', c.salePrice || '', c.buyer || ''].map(v => { const s = String(v || ''); return s.includes(',') ? `"${s}"` : s; });
            csv += row.join(',') + '\n';
        });
        return csv;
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

/**
 * Image Compression Utility
 */
function compressImage(file, maxDimension = 600, quality = 0.7) {
    return new Promise((resolve, reject) => {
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
                ctx.drawImage(img, 0, 0, width, height);
                resolve(canvas.toDataURL('image/jpeg', quality));
            };
            img.onerror = (err) => reject(err);
        };
        reader.onerror = (err) => reject(err);
    });
}
