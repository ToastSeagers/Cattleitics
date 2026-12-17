// A tiny in-memory stand-in for the supabase-js client, covering only the query-builder
// calls js/db.js makes. Any other method throws, so a new call in db.js fails loudly here.
// Usage: const fake = createFakeSupabase(); fake.client.from('cattle')...; fake.tables.cattle
const crypto = require('crypto');

// Unique keys per table, like the database constraints (the first is also used by upsert's default).
const UNIQUE = {
    cattle: [['id'], ['farm_id', 'tag_id']],
    cattle_history: [['id']],
    paddocks: [['farm_id', 'paddock_id']],
    tasks: [['id']],
    settings: [['farm_id', 'key']],
    farm_invitations: [['id'], ['farm_id', 'email']]
};
const WITH_ID = new Set(['cattle', 'cattle_history', 'tasks', 'farm_invitations']);   // tables whose id defaults to a uuid
const WITH_STAMPS = new Set(['cattle']);                          // created_at / updated_at defaults

function createFakeSupabase() {
    const tables = {};
    const failures = [];      // { table, op, message }
    let clock = Date.UTC(2026, 0, 1);
    const tick = () => new Date(clock += 1000).toISOString();
    const rowsOf = t => tables[t] || (tables[t] = []);

    /** Make the next matching write/read fail with { message } in `error` (like a refused request). */
    function failNext(table, op, message = 'fake failure') { failures.push({ table, op, message }); }

    function project(row, columns) {
        if (!columns || columns === '*') return { ...row };
        if (/[()]/.test(columns)) throw new Error(`fake-supabase: embedded select not implemented: ${columns}`);
        const out = {};
        columns.split(',').map(c => c.trim()).forEach(c => { out[c] = row[c]; });
        return out;
    }

    function applyDefaults(table, row) {
        const r = { ...row };
        if (WITH_ID.has(table) && !r.id) r.id = crypto.randomUUID();
        if (WITH_STAMPS.has(table)) {
            if (!r.created_at) r.created_at = tick();
            if (!r.updated_at) r.updated_at = tick();
        }
        return r;
    }

    // As the database: history is never rewritten, and a record stays on its farm (migration 20261217080000).
    const refuseMove = (table, row, changes) => {
        if (table === 'cattle_history') throw new Error('permission denied for table cattle_history');
        if ('farm_id' in changes && changes.farm_id !== row.farm_id) throw new Error('A record cannot be moved to another farm');
    };
    const sameKey = (a, b, cols) => cols.every(c => a[c] === b[c]);

    class Query {
        constructor(table) {
            this.table = table;
            this.op = null; this.payload = null; this.opts = {};
            this.filters = []; this.orders = [];
            this.selectCols = null; this.wantRows = false;
            this.rangeFrom = null; this.rangeTo = null; this.max = null; this.one = false;
        }
        select(cols = '*') {
            if (this.op === null) this.op = 'select';
            this.selectCols = cols; this.wantRows = true; return this;
        }
        insert(rows) { this.op = 'insert'; this.payload = rows; return this; }
        update(values) { this.op = 'update'; this.payload = values; return this; }
        upsert(rows, opts = {}) {
            if (!opts.onConflict) throw new Error('fake-supabase: upsert without onConflict not implemented');
            this.op = 'upsert'; this.payload = rows; this.opts = opts; return this;
        }
        delete() { this.op = 'delete'; return this; }
        eq(col, val) { this.filters.push(r => r[col] === val); return this; }
        in(col, vals) { this.filters.push(r => vals.includes(r[col])); return this; }
        order(col, o = {}) { this.orders.push({ col, asc: o.ascending !== false }); return this; }
        range(from, to) { this.rangeFrom = from; this.rangeTo = to; return this; }
        limit(n) { this.max = n; return this; }
        single() { this.one = true; return this; }

        then(resolve, reject) {
            let result;
            try { result = this._run(); } catch (e) { result = { data: null, error: { message: e.message, fake: true, ...(e.code ? { code: e.code } : {}) } }; if (e.fatal) return Promise.reject(e).then(resolve, reject); }
            return Promise.resolve(result).then(resolve, reject);
        }

        _run() {
            const i = failures.findIndex(f => f.table === this.table && f.op === this.op);
            if (i >= 0) { const f = failures.splice(i, 1)[0]; return { data: null, error: { message: f.message } }; }
            const all = rowsOf(this.table);
            const matching = () => all.filter(r => this.filters.every(f => f(r)));
            let affected;
            if (this.op === 'select') {
                affected = matching();
            } else if (this.op === 'insert' || this.op === 'upsert') {
                const incoming = (Array.isArray(this.payload) ? this.payload : [this.payload]).map(r => applyDefaults(this.table, r));
                affected = [];
                const keys = UNIQUE[this.table];
                if (!keys) throw this._fatal(`no unique keys declared for table ${this.table}`);
                const conflictCols = this.op === 'upsert' ? this.opts.onConflict.split(',').map(s => s.trim()) : null;
                for (const row of incoming) {
                    if (this.op === 'upsert') {
                        const hit = all.find(r => sameKey(r, row, conflictCols));
                        if (hit) {
                            if (!this.opts.ignoreDuplicates) {
                                const keep = { id: hit.id, created_at: hit.created_at };
                                refuseMove(this.table, hit, row);
                                Object.assign(hit, row, WITH_ID.has(this.table) ? { id: keep.id } : {}, WITH_STAMPS.has(this.table) ? { created_at: keep.created_at } : {});
                                affected.push(hit);
                            }
                            continue;   // ignoreDuplicates: skipped rows are not returned, like Postgres
                        }
                    }
                    const clash = all.find(r => keys.some(k => sameKey(r, row, k)));
                    if (clash) throw Object.assign(new Error(`duplicate key value violates unique constraint on ${this.table}`), { code: '23505' });
                    all.push(row); affected.push(row);
                }
            } else if (this.op === 'update') {
                affected = matching();
                affected.forEach(r => refuseMove(this.table, r, this.payload));
                affected.forEach(r => Object.assign(r, this.payload));
            } else if (this.op === 'delete') {
                affected = matching();
                tables[this.table] = all.filter(r => !affected.includes(r));
            } else {
                throw this._fatal('query has no operation');
            }

            if (this.op === 'select') {
                this.orders.slice().reverse().forEach(({ col, asc }) => {
                    affected = affected.slice().sort((a, b) => (a[col] === b[col] ? 0 : (a[col] < b[col] ? -1 : 1)) * (asc ? 1 : -1));
                });
                if (this.rangeFrom !== null) affected = affected.slice(this.rangeFrom, this.rangeTo + 1);
                if (this.max !== null) affected = affected.slice(0, this.max);
            }
            if (!this.wantRows) return { data: null, error: null };
            const data = affected.map(r => project(r, this.selectCols));
            if (this.one) {
                if (data.length !== 1) return { data: null, error: { message: `expected one row, got ${data.length}` } };
                return { data: data[0], error: null };
            }
            return { data, error: null };
        }
        _fatal(msg) { const e = new Error('fake-supabase: ' + msg); e.fatal = true; return e; }
    }

    // Anything not listed here (auth, ...) throws, so new db.js calls cannot pass silently.
    const known = new Set(Object.getOwnPropertyNames(Query.prototype));
    // A query-builder method that is not implemented throws instead of returning undefined.
    const guard = q => new Proxy(q, { get(t, p, r) { if (typeof p === 'string' && !(p in t) && !known.has(p)) throw new Error(`fake-supabase: query.${p}() is not implemented`); return Reflect.get(t, p, r); } });
    // Storage: files by "bucket/path". Only the three calls db.js makes.
    const files = new Map();
    const storageFailures = [];   // op names: 'upload' | 'remove'
    function failNextStorage(op, message = 'fake storage failure') { storageFailures.push({ op, message }); }
    const takeStorageFailure = op => {
        const i = storageFailures.findIndex(f => f.op === op);
        return i < 0 ? null : storageFailures.splice(i, 1)[0];
    };
    const storage = {
        from(bucket) {
            return {
                async upload(filePath, body, options = {}) {
                    const fail = takeStorageFailure('upload');
                    if (fail) return { data: null, error: { message: fail.message } };
                    const key = bucket + '/' + filePath;
                    if (files.has(key) && !options.upsert) return { data: null, error: { message: 'The resource already exists' } };
                    files.set(key, { size: body.size, type: options.contentType || body.type });
                    return { data: { path: filePath }, error: null };
                },
                getPublicUrl(filePath) {
                    return { data: { publicUrl: 'https://fake.supabase.co/storage/v1/object/public/' + bucket + '/' + filePath } };
                },
                async remove(paths) {
                    const fail = takeStorageFailure('remove');
                    if (fail) return { data: null, error: { message: fail.message } };
                    paths.forEach(p => files.delete(bucket + '/' + p));
                    return { data: paths.map(name => ({ name })), error: null };
                }
            };
        }
    };
    // Database functions: a test registers a stand-in with fake.rpcs[name] = async args => ({ data, error }).
    const rpcs = {};
    const rpc = async (name, args) => {
        if (!rpcs[name]) throw new Error(`fake-supabase: rpc ${name} is not registered`);
        return rpcs[name](args);
    };
    const client = new Proxy({ from: table => guard(new Query(table)), storage, rpc }, {
        get(target, prop) {
            if (prop in target) return target[prop];
            if (prop === 'then') return undefined;
            throw new Error(`fake-supabase: client.${String(prop)} is not implemented`);
        }
    });
    return { client, tables, rowsOf, failNext, files, failNextStorage, rpcs };
}

module.exports = { createFakeSupabase };
