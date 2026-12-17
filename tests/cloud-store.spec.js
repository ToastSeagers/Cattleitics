// The signed-in (cloud) code path of js/db.js, run in plain Node against an in-memory fake
// of the Supabase client (tests/fake-supabase.js). No browser page is used.
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const nodeCrypto = require('crypto');
const { createFakeSupabase } = require('./fake-supabase');

// db.js is a browser script (top-level class, no exports): run it in a sandbox with a minimal window.
const source = fs.readFileSync(path.join(__dirname, '..', 'js', 'db.js'), 'utf8');
const sandbox = {
    window: { location: { protocol: 'https:', hostname: 'cattle.example.test' } },
    navigator: { onLine: true },
    crypto: nodeCrypto.webcrypto,
    atob, Blob,
    localStorage: new Proxy({ store: {}, getItem(k) { return k in this.store ? this.store[k] : null; }, setItem(k, v) { this.store[k] = String(v); }, removeItem(k) { delete this.store[k]; } }, {
        ownKeys: t => Object.keys(t.store), // as in a browser: the keys are the stored ones
        getOwnPropertyDescriptor: (t, k) => k in t.store ? { value: t.store[k], enumerable: true, configurable: true } : undefined
    }),
    URL,
    // Reading an uploaded photo back: answered from the fake's files (set per test).
    fetch: async url => sandbox.__fetch(url),
    console
};
sandbox.__fetch = async () => ({ ok: false, blob: async () => ({ size: 0 }) });
vm.runInNewContext(source + '\nthis.CattleiticsDB = CattleiticsDB;', sandbox, { filename: 'js/db.js' });
const CattleiticsDB = sandbox.CattleiticsDB;

const FARM = '11111111-1111-4111-8111-111111111111';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function makeStore() {
    const fake = createFakeSupabase();
    const db = new CattleiticsDB();
    sandbox.localStorage.store = {};
    db.supabase = fake.client;
    db.mode = 'supabase';
    db.farmId = FARM;
    db.user = { id: 'user-1' };
    sandbox.__fetch = async url => {
        const key = decodeURIComponent(String(url).split('/storage/v1/object/public/')[1] || '');
        const file = fake.files.get(key);
        return { ok: !!file, blob: async () => ({ size: file ? file.size : 0 }) };
    };
    // db.js runs in a vm context, so its promises and errors are from another realm and
    // expect().rejects refuses them. Re-wrap the async methods under test so callers get native promises.
    for (const name of ['saveCow', 'getAllCattle', 'getCow', 'addHistoryBulk', 'deleteHistoryEntry', 'deleteCow', 'bulkSaveCattle', 'getAllPaddocks', 'savePaddock', 'savePaddocks', 'deletePaddock', 'movePhotosToStorage', 'clearAllCattle', 'saveCowWithCalf', 'inviteByEmail', 'getFarmInvitations', 'cancelFarmInvitation', 'joinFarm', 'renameCow', 'replaceTagReferences', 'flushOutbox']) {
        const original = db[name];
        db[name] = async (...args) => original.apply(db, args);
    }
    return { db, fake };
}

const newCow = (tag, history = []) => ({ tagId: tag, name: 'Daisy', gender: 'Cow', status: 'Active', history });
const entry = (over = {}) => ({ id: nodeCrypto.randomUUID(), date: '2026-12-01', type: 'Weight', description: 'Weighed', performer: 'Toast', ...over });

test.describe('cloud store (Supabase mode, fake client)', () => {
    test('a new animal with two history entries lands in both tables with farm_id, and reads back with details', async () => {
        const { db, fake } = makeStore();
        const withDetails = entry({ description: '412 kg', details: { kg: 412 } });
        const plain = entry({ type: 'Note', description: 'Looks well' });
        const saved = await db.saveCow(newCow('A1', [withDetails, plain]));

        expect(saved.updatedAt).toBeTruthy();
        expect(fake.tables.cattle).toHaveLength(1);
        expect(fake.tables.cattle[0]).toMatchObject({ farm_id: FARM, tag_id: 'A1' });
        expect(fake.tables.cattle_history).toHaveLength(2);
        fake.tables.cattle_history.forEach(h => expect(h).toMatchObject({ farm_id: FARM, cattle_id: fake.tables.cattle[0].id }));
        expect(fake.tables.cattle_history.find(h => h.id === withDetails.id).details).toEqual({ kg: 412 });
        expect(fake.tables.cattle_history.find(h => h.id === plain.id).details).toBeNull();

        const [back] = await db.getAllCattle();
        expect(back.tagId).toBe('A1');
        expect(back.history).toHaveLength(2);
        expect(back.history.find(h => h.id === withDetails.id).details).toEqual({ kg: 412 });
        expect(back.history.find(h => h.id === plain.id)).not.toHaveProperty('details');
        expect((await db.getCow('A1')).history).toHaveLength(2);
    });

    test('saving the same animal again does not duplicate history', async () => {
        const { db, fake } = makeStore();
        const cow = await db.saveCow(newCow('A1', [entry(), entry({ type: 'Note' })]));
        await db.saveCow(cow);
        await db.saveCow(cow);
        expect(fake.tables.cattle).toHaveLength(1);
        expect(fake.tables.cattle_history).toHaveLength(2);
    });

    test('legacy history entries (numeric ids) get a uuid once and are not duplicated by a second save', async () => {
        const { db, fake } = makeStore();
        const cow = await db.saveCow(newCow('A1', [{ id: 17, date: '2020-01-01', type: 'Note', description: 'old', performer: '' }]));
        expect(cow.history[0].id).toMatch(UUID);
        await db.saveCow(cow);
        // A copy loaded from an old backup (numeric id again) is matched by date, type and text.
        await db.saveCow({ ...cow, history: [{ id: 17, date: '2020-01-01', type: 'Note', description: 'old' }] });
        expect(fake.tables.cattle_history).toHaveLength(1);
    });

    test('a second save with a stale updatedAt throws CONFLICT and writes nothing', async () => {
        const { db, fake } = makeStore();
        const mine = await db.saveCow(newCow('A1', [entry()]));
        const staleStamp = mine.updatedAt;
        // Someone else saves the animal in between.
        fake.tables.cattle[0].updated_at = '2030-01-01T00:00:00.000Z';
        fake.tables.cattle[0].name = 'Theirs';

        const stale = { ...mine, name: 'Mine', updatedAt: staleStamp, history: [...mine.history, entry({ type: 'Note', description: 'must not land' })] };
        let err;
        try { await db.saveCow(stale); } catch (e) { err = e; }
        expect(err).toBeTruthy();
        expect(err.code).toBe('CONFLICT');
        expect(fake.tables.cattle[0].name).toBe('Theirs');
        expect(fake.tables.cattle[0].updated_at).toBe('2030-01-01T00:00:00.000Z');
        expect(fake.tables.cattle_history).toHaveLength(1);
    });

    test('a save with the current updatedAt updates the row and hands back the new stamp', async () => {
        const { db, fake } = makeStore();
        const first = await db.saveCow(newCow('A1'));
        await new Promise(r => setTimeout(r, 5));   // db.js stamps with the real clock
        const second = await db.saveCow({ ...first, name: 'Renamed' });
        expect(fake.tables.cattle).toHaveLength(1);
        expect(fake.tables.cattle[0].name).toBe('Renamed');
        expect(second.updatedAt).not.toBe(first.updatedAt);
        expect(second.updatedAt).toBe(fake.tables.cattle[0].updated_at);
    });

    test('adding a history entry appends exactly one row', async () => {
        const { db, fake } = makeStore();
        const cow = await db.saveCow(newCow('A1', [entry()]));
        const extra = entry({ type: 'Treatment', description: 'Dip', details: { product: 'X' } });
        await db.saveCow({ ...cow, history: [...cow.history, extra] });
        expect(fake.tables.cattle_history).toHaveLength(2);
        const row = fake.tables.cattle_history.find(h => h.id === extra.id);
        expect(row).toMatchObject({ farm_id: FARM, type: 'Treatment', details: { product: 'X' } });
    });

    test('addHistoryBulk gives each animal its own row and id', async () => {
        const { db, fake } = makeStore();
        await db.saveCow(newCow('A1'));
        await db.saveCow(newCow('A2'));
        await db.saveCow(newCow('A3'));
        const n = await db.addHistoryBulk(['A1', 'A2', 'nope'], { date: '2026-12-05', type: 'Treatment', description: 'Vaccine', performer: 'Toast', details: { dose: '2ml' } });
        expect(n).toBe(2);
        const rows = fake.tables.cattle_history;
        expect(rows).toHaveLength(2);
        expect(new Set(rows.map(r => r.id)).size).toBe(2);
        expect(new Set(rows.map(r => r.cattle_id)).size).toBe(2);
        rows.forEach(r => { expect(r.id).toMatch(UUID); expect(r).toMatchObject({ farm_id: FARM, type: 'Treatment', details: { dose: '2ml' } }); });
        expect(await db.addHistoryBulk(['nope'], { type: 'Note' })).toBe(0);
        expect(await db.addHistoryBulk([], { type: 'Note' })).toBe(0);
    });

    test('deleteHistoryEntry removes one row, and refuses a non-UUID id', async () => {
        const { db, fake } = makeStore();
        const a = entry(), b = entry({ type: 'Note' });
        await db.saveCow(newCow('A1', [a, b]));
        expect(await db.deleteHistoryEntry('A1', a.id)).toBe(true);
        expect(fake.tables.cattle_history.map(h => h.id)).toEqual([b.id]);

        await expect(db.deleteHistoryEntry('A1', 12345)).rejects.toThrow(/not been saved to the cloud/);
        await expect(db.deleteHistoryEntry('A1', 'not-a-uuid')).rejects.toThrow(/not been saved to the cloud/);
        expect(fake.tables.cattle_history).toHaveLength(1);
        // Already gone (or refused by row-level security): zero rows back must not look like success.
        await expect(db.deleteHistoryEntry('A1', a.id)).rejects.toThrow(/was not deleted/);
    });

    test('deleteCow removes the animal, and says so when nothing was deleted', async () => {
        const { db, fake } = makeStore();
        await db.saveCow(newCow('A1'));
        await db.saveCow(newCow('A2'));
        expect(await db.deleteCow('A1')).toBe(true);
        expect(fake.tables.cattle.map(c => c.tag_id)).toEqual(['A2']);
        await expect(db.deleteCow('A1')).rejects.toThrow(/was not deleted/);
    });

    test('paddock save and load round-trips restDays, including null', async () => {
        const { db, fake } = makeStore();
        await db.savePaddock({ id: 'p1', name: 'North', size: 12.5, type: 'Camp', category: 'Grazing', description: 'd', coordinates: [[1, 2]], restDays: 45 });
        await db.savePaddock({ id: 'p2', name: 'South', size: null, restDays: null });
        await db.savePaddock({ id: 'p3', name: 'East', restDays: '' });
        expect(fake.tables.paddocks.find(p => p.paddock_id === 'p1')).toMatchObject({ farm_id: FARM, rest_days: 45, size: '12.5' });
        expect(fake.tables.paddocks.find(p => p.paddock_id === 'p2').rest_days).toBeNull();

        const list = await db.getAllPaddocks();
        expect(list).toHaveLength(3);
        expect(list.find(p => p.id === 'p1')).toMatchObject({ name: 'North', restDays: 45, coordinates: [[1, 2]] });
        expect(list.find(p => p.id === 'p2').restDays).toBeNull();
        expect(list.find(p => p.id === 'p3').restDays).toBeNull();

        // Saving again updates in place (composite key farm_id,paddock_id), never duplicates.
        await db.savePaddock({ id: 'p1', name: 'North', restDays: 60 });
        expect(fake.tables.paddocks).toHaveLength(3);
        expect((await db.getAllPaddocks()).find(p => p.id === 'p1').restDays).toBe(60);

        await db.savePaddocks([{ id: 'p4', name: 'West', restDays: 30 }, { id: 'p1', name: 'North', restDays: 10 }]);
        expect(fake.tables.paddocks).toHaveLength(4);
        expect(await db.deletePaddock('p4')).toBe(true);
        await expect(db.deletePaddock('p4')).rejects.toThrow(/was not deleted/);
    });

    test('getAllCattle pages correctly with 2,300 animals and groups history per animal', async () => {
        const { db, fake } = makeStore();
        const cattle = fake.rowsOf('cattle'), history = fake.rowsOf('cattle_history');
        for (let i = 0; i < 2300; i++) {
            const id = nodeCrypto.randomUUID();
            cattle.push({ id, farm_id: FARM, tag_id: 'T' + String(i).padStart(4, '0'), created_at: new Date(Date.UTC(2026, 0, 1) + i * 1000).toISOString(), updated_at: '2026-01-01T00:00:00.000Z' });
            if (i % 2 === 0) history.push({ id: nodeCrypto.randomUUID(), farm_id: FARM, cattle_id: id, date: '2026-02-01', type: 'Note', description: 'n' + i, performer: '' });
        }
        // Another farm's animals must never show up.
        cattle.push({ id: nodeCrypto.randomUUID(), farm_id: '22222222-2222-4222-8222-222222222222', tag_id: 'OTHER', created_at: '2026-01-01T00:00:00.000Z' });

        const list = await db.getAllCattle();
        expect(list).toHaveLength(2300);
        expect(new Set(list.map(c => c.tagId)).size).toBe(2300);
        expect(list[0].tagId).toBe('T0000');
        expect(list[2299].tagId).toBe('T2299');
        expect(list.some(c => c.tagId === 'OTHER')).toBe(false);
        expect(list.reduce((n, c) => n + c.history.length, 0)).toBe(1150);
        expect(list[10].history[0].description).toBe('n10');
        expect(list[11].history).toHaveLength(0);
    });

    test('bulkSaveCattle (imports) merges by tag, keeps others, and appends history once', async () => {
        const { db, fake } = makeStore();
        await db.saveCow(newCow('KEEP', [entry()]));
        const h = entry({ type: 'Note', description: 'imported' });
        const batch = [];
        for (let i = 0; i < 120; i++) batch.push(newCow('I' + i, i === 0 ? [h] : []));
        batch.push(newCow('I1'));   // duplicate tag in the file: last one wins, one row only
        await db.bulkSaveCattle(batch);
        await db.bulkSaveCattle(batch);   // re-import changes nothing
        expect(fake.tables.cattle).toHaveLength(121);
        expect(fake.tables.cattle.some(c => c.tag_id === 'KEEP')).toBe(true);
        expect(fake.tables.cattle_history).toHaveLength(2);
        expect(fake.tables.cattle_history.filter(x => x.id === h.id)).toHaveLength(1);
    });

    test('a write error from the client is thrown, not swallowed', async () => {
        const { db, fake } = makeStore();
        fake.failNext('cattle', 'upsert', 'permission denied');
        await expect(db.saveCow(newCow('A1'))).rejects.toMatchObject({ message: 'permission denied' });
        expect(fake.tables.cattle || []).toHaveLength(0);

        const cow = await db.saveCow(newCow('A1'));
        fake.failNext('cattle_history', 'upsert', 'history refused');
        await expect(db.saveCow({ ...cow, history: [entry()] })).rejects.toMatchObject({ message: 'history refused' });

        fake.failNext('cattle', 'update', 'update refused');
        await expect(db.saveCow({ ...cow })).rejects.toMatchObject({ message: 'update refused' });
        fake.failNext('paddocks', 'upsert', 'paddock refused');
        await expect(db.savePaddock({ id: 'p1', name: 'N' })).rejects.toMatchObject({ message: 'paddock refused' });
        fake.failNext('cattle_history', 'delete', 'delete refused');
        await expect(db.deleteHistoryEntry('A1', nodeCrypto.randomUUID())).rejects.toMatchObject({ message: 'delete refused' });
        fake.failNext('cattle', 'select', 'read refused');
        await expect(db.getAllCattle()).rejects.toMatchObject({ message: 'read refused' });
    });

    // ---- photos ----
    const PHOTO = 'data:image/jpeg;base64,' + Buffer.from('a small picture').toString('base64');
    const PHOTO_2 = 'data:image/jpeg;base64,' + Buffer.from('another, different picture').toString('base64');
    const settle = () => new Promise(r => setTimeout(r, 20));   // old files are removed in the background

    test('a new photo goes to storage in the farm folder and the record keeps only its link', async () => {
        const { db, fake } = makeStore();
        const cow = { ...newCow('P1'), image: PHOTO };
        await db.saveCow(cow);
        expect(fake.files.size).toBe(1);
        const [key, file] = [...fake.files.entries()][0];
        expect(key).toMatch(new RegExp('^cattle-photos/' + FARM + '/[0-9a-f-]{36}\\.jpg$'));
        expect(file).toEqual({ size: 15, type: 'image/jpeg' });
        const row = fake.rowsOf('cattle')[0];
        expect(row.image).toBe('https://fake.supabase.co/storage/v1/object/public/' + key);
        expect(cow.image).toBe(row.image);
        expect((await db.getAllCattle())[0].image).toBe(row.image);

        // Saving again with the link changes nothing in storage
        await db.saveCow(cow);
        await settle();
        expect(fake.files.size).toBe(1);
    });

    test('if storage refuses the upload, the photo is saved on the record as before', async () => {
        const { db, fake } = makeStore();
        fake.failNextStorage('upload', 'bucket not found');
        const cow = { ...newCow('P1'), image: PHOTO };
        await db.saveCow(cow);
        expect(fake.files.size).toBe(0);
        expect(fake.rowsOf('cattle')[0].image).toBe(PHOTO);
        expect(cow.image).toBe(PHOTO);
    });

    test('if the record cannot be saved, the uploaded file is removed and the form keeps its picture', async () => {
        const { db, fake } = makeStore();
        const cow = { ...newCow('P1'), image: PHOTO };
        fake.failNext('cattle', 'upsert', 'row refused');
        await expect(db.saveCow(cow)).rejects.toMatchObject({ message: 'row refused' });
        await settle();
        expect(fake.files.size).toBe(0);
        expect(cow.image).toBe(PHOTO);
        expect(fake.rowsOf('cattle')).toEqual([]);
    });

    test('replacing or removing a photo, or deleting the animal, removes the old file', async () => {
        const { db, fake } = makeStore();
        await db.saveCow({ ...newCow('P1'), image: PHOTO });
        await db.saveCow({ ...newCow('P2'), image: PHOTO });
        let [p1, p2] = await db.getAllCattle();
        const first = p1.image;

        p1.image = PHOTO_2;
        await db.saveCow(p1);
        await settle();
        expect(fake.files.size).toBe(2);
        expect(p1.image).not.toBe(first);
        expect(fake.files.has(decodeURIComponent(first.split('/public/')[1]))).toBe(false);

        p1.image = '';
        await db.saveCow(p1);
        await settle();
        expect(fake.files.size).toBe(1);
        expect(fake.rowsOf('cattle').find(r => r.tag_id === 'P1').image).toBe('');

        await db.deleteCow('P2');
        await settle();
        expect(fake.files.size).toBe(0);
    });

    test('a link to a file outside this farm folder is never removed', async () => {
        const { db, fake } = makeStore();
        const foreign = 'cattle-photos/22222222-2222-4222-8222-222222222222/x.jpg';
        fake.files.set(foreign, { size: 3, type: 'image/jpeg' });
        const url = 'https://fake.supabase.co/storage/v1/object/public/' + foreign;
        await db.saveCow({ ...newCow('P1'), image: url });
        const [cow] = await db.getAllCattle();
        cow.image = '';
        await db.saveCow(cow);
        await db.saveCow({ ...newCow('P3'), image: url });
        await db.deleteCow('P3');
        await settle();
        expect(fake.files.has(foreign)).toBe(true);
    });

    test('older photos move to storage: file first, checked, then the record, with its stamp untouched', async () => {
        const { db, fake } = makeStore();
        // Three animals saved the old way (picture as text), one without a photo
        for (const tag of ['M1', 'M2', 'M3']) fake.rowsOf('cattle').push({ id: nodeCrypto.randomUUID(), farm_id: FARM, tag_id: tag, name: tag, image: tag === 'M2' ? PHOTO_2 : PHOTO, created_at: '2026-01-0' + tag[1] + 'T00:00:00.000Z', updated_at: '2026-06-01T00:00:00.000Z' });
        fake.rowsOf('cattle').push({ id: nodeCrypto.randomUUID(), farm_id: FARM, tag_id: 'M4', name: 'M4', image: '', created_at: '2026-01-04T00:00:00.000Z', updated_at: '2026-06-01T00:00:00.000Z' });
        const list = await db.getAllCattle();
        // Someone saves M3 after this copy was loaded: it must be left alone
        fake.rowsOf('cattle').find(r => r.tag_id === 'M3').updated_at = '2026-06-02T00:00:00.000Z';

        expect(await db.movePhotosToStorage(list)).toBe(2);
        await settle();
        const rows = Object.fromEntries(fake.rowsOf('cattle').map(r => [r.tag_id, r]));
        expect(rows.M1.image).toMatch(/^https:\/\/fake\.supabase\.co\/storage\/v1\/object\/public\/cattle-photos\//);
        expect(rows.M2.image).toMatch(/^https:/);
        expect(rows.M1.updated_at).toBe('2026-06-01T00:00:00.000Z');
        expect(rows.M3.image).toBe(PHOTO);
        expect(rows.M4.image).toBe('');
        expect(fake.files.size).toBe(2);
        expect(list.map(c => c.image.slice(0, 5))).toEqual(['https', 'https', 'data:', '']);
        // The moved animal can still be saved from the copy that was open (its stamp did not change)
        list[0].name = 'Renamed';
        await db.saveCow(list[0]);
        await settle();
        expect(fake.files.size).toBe(2);

        // A second run has nothing left it is allowed to move
        expect(await db.movePhotosToStorage(list)).toBe(0);
        expect(fake.files.size).toBe(2);
    });

    test('moving stops, and changes nothing, when the upload fails or the file cannot be read back', async () => {
        const { db, fake } = makeStore();
        fake.rowsOf('cattle').push({ id: nodeCrypto.randomUUID(), farm_id: FARM, tag_id: 'M1', image: PHOTO, created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-06-01T00:00:00.000Z' });
        const list = await db.getAllCattle();

        fake.failNextStorage('upload', 'no room');
        expect(await db.movePhotosToStorage(list)).toBe(0);
        expect(fake.rowsOf('cattle')[0].image).toBe(PHOTO);

        sandbox.__fetch = async () => ({ ok: false, blob: async () => ({ size: 0 }) });
        expect(await db.movePhotosToStorage(list)).toBe(0);
        await settle();
        expect(fake.rowsOf('cattle')[0].image).toBe(PHOTO);
        expect(list[0].image).toBe(PHOTO);
        expect(fake.files.size).toBe(0);

        fake.failNext('cattle', 'update', 'row refused');
        sandbox.__fetch = async () => ({ ok: true, blob: async () => ({ size: 15 }) });
        expect(await db.movePhotosToStorage(list)).toBe(0);
        await settle();
        expect(fake.rowsOf('cattle')[0].image).toBe(PHOTO);
        expect(fake.files.size).toBe(0);
    });

    // ---- a calving: cow and calf together ----
    // A stand-in for the database function save_cow_with_calf (supabase/migrations/20261211213000_...).
    // The real function was tested against the database itself; this checks what the app sends and how it reads the answer.
    function calvingFunction(fake) {
        const calls = [];
        fake.rpcs.save_cow_with_calf = async args => {
            calls.push(JSON.parse(JSON.stringify(args)));
            const rows = fake.rowsOf('cattle');
            const dam = rows.find(r => r.farm_id === args.p_farm_id && r.tag_id === args.p_dam.tag_id && r.updated_at === args.p_dam_stamp);
            if (!dam) return { data: null, error: { message: 'CONFLICT', code: 'P0001' } };
            if (rows.some(r => r.farm_id === args.p_farm_id && r.tag_id === args.p_calf.tag_id)) return { data: null, error: { message: 'duplicate key value', code: '23505' } };
            const stamp = '2027-01-01T00:00:00.000+00:00';
            Object.assign(dam, args.p_dam, { updated_at: stamp });
            const calfId = nodeCrypto.randomUUID();
            rows.push({ id: calfId, farm_id: args.p_farm_id, ...args.p_calf, updated_at: stamp, created_at: stamp });
            const history = fake.rowsOf('cattle_history');
            const add = (cattleId, list) => list.forEach(h => { if (!history.some(x => x.id === h.id)) history.push({ ...h, farm_id: args.p_farm_id, cattle_id: cattleId }); });
            add(dam.id, args.p_dam_history); add(calfId, args.p_calf_history);
            return { data: { updated_at: stamp }, error: null };
        };
        return calls;
    }
    const newCalf = () => ({ tagId: 'C1', name: 'Calf', gender: 'Heifer', status: 'Active', dam: 'A1', image: null, updatedAt: null, history: [{ date: '2026-12-11', type: 'Weight', description: 'Birth weight', details: { weightKg: 32 } }] });

    test('a calving sends the cow and her calf to the database in one call', async () => {
        const { db, fake } = makeStore();
        const calls = calvingFunction(fake);
        await db.saveCow(newCow('A1', [entry()]));
        const [cow] = await db.getAllCattle();
        cow.gender = 'Cow';
        cow.history.push(entry({ type: 'Pregnancy', description: 'Calved', details: { calving: { calfTag: 'C1' } } }));
        const calf = newCalf();

        await db.saveCowWithCalf(cow, calf);
        expect(calls.length).toBe(1);
        const sent = calls[0];
        expect(sent.p_farm_id).toBe(FARM);
        expect(sent.p_dam.tag_id).toBe('A1');
        expect(sent.p_dam.farm_id).toBeUndefined();
        expect(sent.p_dam_history.length).toBe(2);
        expect(sent.p_calf).toMatchObject({ tag_id: 'C1', dam: 'A1', gender: 'Heifer', image: '' });
        expect(sent.p_calf_history.length).toBe(1);
        expect(sent.p_calf_history[0].id).toMatch(UUID);
        expect(sent.p_calf_history[0].details).toEqual({ weightKg: 32 });

        const herd = await db.getAllCattle();
        expect(herd.map(c => c.tagId).sort()).toEqual(['A1', 'C1']);
        expect(herd.find(c => c.tagId === 'A1').history.length).toBe(2);
        expect(herd.find(c => c.tagId === 'C1').history.length).toBe(1);
        // Both can be saved again straight away from the copies in hand
        expect(cow.updatedAt).toBe('2027-01-01T00:00:00.000+00:00');
        cow.name = 'Again';
        await db.saveCow(cow);
        expect(fake.rowsOf('cattle_history').length).toBe(3);
    });

    test('a calving saves nothing when the cow changed meanwhile or the calf tag is taken', async () => {
        const { db, fake } = makeStore();
        calvingFunction(fake);
        await db.saveCow(newCow('A1'));
        await db.saveCow(newCow('C1'));
        const herd = await db.getAllCattle();
        const cow = herd.find(c => c.tagId === 'A1');

        await expect(db.saveCowWithCalf({ ...cow, name: 'Changed' }, newCalf())).rejects.toMatchObject({ code: 'TAG_IN_USE' });
        const stale = { ...cow, name: 'Changed', updatedAt: '2020-01-01T00:00:00.000Z' };
        await expect(db.saveCowWithCalf(stale, { ...newCalf(), tagId: 'C2' })).rejects.toMatchObject({ code: 'CONFLICT' });
        fake.rpcs.save_cow_with_calf = async () => ({ data: null, error: { message: 'permission denied', code: '42501' } });
        await expect(db.saveCowWithCalf(cow, { ...newCalf(), tagId: 'C2' })).rejects.toMatchObject({ message: 'permission denied' });

        expect(fake.rowsOf('cattle').map(r => r.tag_id + ':' + r.name)).toEqual(['A1:Daisy', 'C1:Daisy']);
        expect(fake.rowsOf('cattle_history')).toEqual([]);
    });

    // ---- invitations ----
    test('an invitation is stored with a tidy email, listed, refused twice, and can be cancelled', async () => {
        const { db, fake } = makeStore();
        expect(await db.inviteByEmail('  Thabo@Example.COM ')).toBe('thabo@example.com');
        expect(fake.rowsOf('farm_invitations')[0]).toMatchObject({ farm_id: FARM, email: 'thabo@example.com', invited_by: 'user-1' });
        await expect(db.inviteByEmail('not an email')).rejects.toThrow('does not look like an email');
        await expect(db.inviteByEmail('THABO@example.com')).rejects.toThrow('already been invited');
        fake.rowsOf('farm_invitations').push({ id: 'other', farm_id: 'another-farm', email: 'x@example.com' });

        const list = await db.getFarmInvitations();
        expect(list.map(i => i.email)).toEqual(['thabo@example.com']);
        await db.cancelFarmInvitation(list[0].id);
        expect(await db.getFarmInvitations()).toEqual([]);
        await expect(db.cancelFarmInvitation(list[0].id)).rejects.toThrow('could not be cancelled');
        await expect(db.cancelFarmInvitation('other')).rejects.toThrow('could not be cancelled');
        expect(fake.rowsOf('farm_invitations').length).toBe(1);
    });

    test('joining a farm sends the typed code, and passes on the refusal of the database', async () => {
        const { db, fake } = makeStore();
        const calls = [];
        fake.rpcs.join_farm = async args => { calls.push({ ...args }); return { data: null, error: null }; };
        await db.joinFarm('1a2b3c4d');
        expect(calls).toEqual([{ invitation_code: '1a2b3c4d' }]);
        fake.rpcs.join_farm = async () => ({ data: null, error: { message: 'No invitation with this code' } });
        await expect(db.joinFarm('ffffffff')).rejects.toMatchObject({ message: 'No invitation with this code' });
    });

    test('a rename is one update, and the app leaves the pedigree and task links to the database', async () => {
        const { db, fake } = makeStore();
        await db.saveCow(newCow('A1'));
        await db.saveCow({ ...newCow('K1'), dam: 'A1' });
        const [cow] = await db.getAllCattle();
        const stamp = await db.renameCow('A1', 'A2', cow.updatedAt);
        expect(typeof stamp).toBe('string');
        expect(fake.rowsOf('cattle').map(r => r.tag_id).sort()).toEqual(['A2', 'K1']);
        await expect(db.renameCow('A2', 'K1')).rejects.toThrow('already used');
        // No request at all: the trigger cascade_cattle_tag (tested against the database) moves the links
        fake.failNext('cattle', 'update', 'must not be called');
        expect(await db.replaceTagReferences('A1', 'A2', 'A2')).toEqual({ cattle: 0, tasks: 0 });
    });

    // ---- events recorded without signal ----
    test('waiting events are sent once, and leave the device only when the database has them', async () => {
        const { db, fake } = makeStore();
        await db.saveCow(newCow('A1'));
        const weight = entry({ details: { weightKg: 300 } });
        db.queueEvents([{ tagId: 'A1', event: weight }]);
        db.queueEvents([{ tagId: 'GONE', event: entry() }]);
        expect(db.outbox().length).toBe(2);

        // Refused: everything stays on the device
        fake.failNext('cattle_history', 'upsert', 'refused');
        await expect(db.flushOutbox()).rejects.toMatchObject({ message: 'refused' });
        expect(db.outbox().length).toBe(2);
        // Still no signal: nothing is tried
        db.readOnly = true;
        expect((await db.flushOutbox()).sent).toBe(0);
        db.readOnly = false;

        const result = await db.flushOutbox();
        expect(result.sent).toBe(1);
        expect(result.stuck.map(i => i.tagId)).toEqual(['GONE']);
        expect(fake.rowsOf('cattle_history')).toMatchObject([{ id: weight.id, farm_id: FARM, details: { weightKg: 300 } }]);
        // Sent again after the reply was lost: still one row
        db.queueEvents([{ tagId: 'A1', event: weight }]);
        await db.flushOutbox();
        expect(fake.rowsOf('cattle_history').length).toBe(1);

        // Signing out counts and deletes this person's events for every farm, and nobody else's
        const store = sandbox.localStorage.store;
        store['cattleitics-outbox-user-1-other-farm'] = JSON.stringify([{ tagId: 'B1', event: entry() }]);
        store['cattleitics-outbox-user-2-' + FARM] = JSON.stringify([{ tagId: 'C1', event: entry() }]);
        expect(db.waitingCount()).toBe(2);
        db.discardWaiting();
        expect(db.waitingCount()).toBe(0);
        expect(Object.keys(store)).toEqual(['cattleitics-outbox-user-2-' + FARM]);
        delete store['cattleitics-outbox-user-2-' + FARM];

        // Another person on the same phone does not see or send them
        db.user = { id: 'user-2' };
        expect(db.outbox()).toEqual([]);
    });

    test('signing out without signal still removes the stored sign-in', async () => {
        const { db } = makeStore();
        sandbox.localStorage.store[db._authKey()] = '{"user":{"id":"user-1"}}';
        db.supabase.auth = { signOut: async () => ({ error: { message: 'Failed to fetch' } }) };
        await db.signOut();
        expect(sandbox.localStorage.store).toEqual({});
        expect(db.user).toBe(null);
    });

    test('a password is changed only when the current one is right', async () => {
        const { db } = makeStore();
        const sent = [];
        db.user = { id: 'user-1', email: 'a@example.com' };
        db.supabase.auth = {
            signInWithPassword: async ({ password }) => ({ error: password === 'old-one' ? null : { code: 'invalid_credentials', message: 'Invalid login credentials' } }),
            updateUser: async a => { sent.push({ ...a }); return { data: {}, error: null }; }
        };
        const message = await db.changePassword('guess', 'new-one').then(() => '', e => e.message);
        expect(message).toBe('The current password is not right.');
        expect(sent).toEqual([]);
        await db.changePassword('old-one', 'new-one');
        expect(sent).toEqual([{ password: 'new-one', current_password: 'old-one' }]);
    });

    test('with no active farm, writes refuse instead of saving nowhere', async () => {
        const { db } = makeStore();
        db.farmId = null;
        await expect(db.saveCow(newCow('A1'))).rejects.toThrow('No active farm');
        expect(await db.getAllCattle()).toEqual([]);
    });
});
