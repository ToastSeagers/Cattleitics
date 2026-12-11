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
    console
};
vm.runInNewContext(source + '\nthis.CattleiticsDB = CattleiticsDB;', sandbox, { filename: 'js/db.js' });
const CattleiticsDB = sandbox.CattleiticsDB;

const FARM = '11111111-1111-4111-8111-111111111111';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function makeStore() {
    const fake = createFakeSupabase();
    const db = new CattleiticsDB();
    db.supabase = fake.client;
    db.mode = 'supabase';
    db.farmId = FARM;
    db.user = { id: 'user-1' };
    // db.js runs in a vm context, so its promises and errors are from another realm and
    // expect().rejects refuses them. Re-wrap the async methods under test so callers get native promises.
    for (const name of ['saveCow', 'getAllCattle', 'getCow', 'addHistoryBulk', 'deleteHistoryEntry', 'deleteCow', 'bulkSaveCattle', 'getAllPaddocks', 'savePaddock', 'savePaddocks', 'deletePaddock']) {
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

    test('with no active farm, writes refuse instead of saving nowhere', async () => {
        const { db } = makeStore();
        db.farmId = null;
        await expect(db.saveCow(newCow('A1'))).rejects.toThrow('No active farm');
        expect(await db.getAllCattle()).toEqual([]);
    });
});
