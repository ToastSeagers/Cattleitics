// Holes found by the security scan of December 2026, kept shut.
const { test, expect } = require('@playwright/test');
const http = require('http');
const { recordAddDays, activeWithdrawal } = require('../js/records.js');

/** A raw request, so the Host header and the path can be anything. */
const get = (path, host = 'localhost:4599') => new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port: 4599, path, headers: { Host: host } }, res => {
        let body = '';
        res.on('data', c => { body += c; }).on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
    }).on('error', reject);
});

test('the local server refuses other host names, survives a null byte, and cannot be framed', async () => {
    expect((await get('/api/data', 'attacker.example:4599')).status).toBe(403);
    expect((await get('/css/%00')).status).toBe(400);
    const page = await get('/');
    expect(page.status).toBe(200);
    expect(page.headers['x-frame-options']).toBe('DENY');
});

test('an impossible withdrawal period or rest time does not stop the app', () => {
    expect(recordAddDays('2026-12-01', 1e15)).toBe(null);
    expect(activeWithdrawal({ history: [{ date: '2026-12-01', details: { product: 'x', withdrawalDays: 1e15 } }] }, '2026-12-02')).toBe(null);
    expect(activeWithdrawal({ history: [{ date: '2026-12-01', details: { product: 'x', withdrawalDays: 14 } }] }, '2026-12-02').clearFrom).toBe('2026-12-15');
});

test('an email link signs in only after the person says it is their account', async ({ page }) => {
    const jwt = email => 'h.' + Buffer.from(JSON.stringify({ email })).toString('base64url') + '.s';
    const rest = '&refresh_token=r&expires_in=3600&token_type=bearer';
    const asked = [];
    let answer = false;
    page.on('dialog', d => { asked.push(d.message()); return answer ? d.accept() : d.dismiss(); });
    const sentOn = [];      // what the library asks the server about
    await page.route('https://*.supabase.co/**', route => { sentOn.push(route.request().url()); return route.fulfill({ status: 401, json: {} }); });
    const open = async link => {
        await page.goto('about:blank');
        await page.goto(link);
        await page.evaluate(() => window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { detectSessionInUrl: acceptSignInLink } }).auth.getSession());
    };
    await open('/#access_token=' + jwt('stranger@example.com') + rest);
    // The name of the value in disguise, and a second, false one: the library takes the one after the "?"
    await open('/#%61ccess_token=' + jwt('stranger@example.com') + rest);
    await open('/?access_token=' + jwt('stranger@example.com') + '#access_token=' + jwt('me@example.com') + rest);
    expect(asked.length).toBe(3);
    asked.forEach(a => expect(a).toContain('stranger@example.com'));
    expect(page.url()).not.toContain('access_token');
    expect(sentOn).toEqual([]);
    answer = true;
    await open('/#access_token=' + jwt('me@example.com') + rest);
    expect(asked[3]).toContain('me@example.com');
    expect(sentOn.some(u => u.includes('/auth/v1/user'))).toBe(true);
});

test('signing out asks before it deletes events that were never sent', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#dashboard-view')).toBeVisible();
    await page.evaluate(() => {
        db.mode = 'supabase'; db.user = { id: 'u1' }; db.farmId = 'f1'; db.readOnly = true;
        db.signOut = async () => { sessionStorage.setItem('signedOut', '1'); };
        db.queueEvents([{ tagId: 'DM001', event: { id: 'e1' } }]);
        signOutNow();
    });
    await expect(page.locator('#confirm-message')).toContainText('1 event is still waiting');
    await page.locator('#confirm-cancel').click();
    expect(await page.evaluate(() => [db.waitingCount(), sessionStorage.getItem('signedOut')])).toEqual([1, null]);
    await page.evaluate(() => { signOutNow(); });
    await Promise.all([page.waitForEvent('load'), page.locator('#confirm-ok').click()]);
    expect(await page.evaluate(() => [Object.keys(localStorage).filter(k => k.includes('outbox')), sessionStorage.getItem('signedOut')])).toEqual([[], '1']);
});

test('clearing the saved copy also removes photos and map pictures', async ({ page }) => {
    await page.goto('/');
    const left = await page.evaluate(async () => {
        await SnapshotStore.save('f1', 'u1', { cattle: [] });
        await caches.open('cattleitics-photos-v1'); await caches.open('cattleitics-tiles-v1'); await caches.open('cattleitics-shell-v1');
        await SnapshotStore.clearAll();
        return [await SnapshotStore.get('f1'), await caches.keys()];
    });
    expect(left).toEqual([null, ['cattleitics-shell-v1']]);
});
