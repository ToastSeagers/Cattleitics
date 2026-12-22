// Getting a herd in from Excel: the template, the check before saving, and no duplicates.
const { test, expect } = require('@playwright/test');
const os = require('os');
const path = require('path');
const fs = require('fs');

async function openSettings(page) {
    await page.goto('/');
    await expect.poll(() => page.evaluate(() => currentCattleList.length)).toBeGreaterThan(0);
    await page.locator('.nav-item[data-target="settings-view"] .nav-link').click();
    await expect(page.locator('#settings-view')).toBeVisible();
}

/** Writes an Excel file with the app's own writer and returns its path. */
async function sheet(page, rows, name = 'herd.xlsx') {
    const b64 = await page.evaluate(async r => {
        const bytes = new Uint8Array(await writeXlsx(r).arrayBuffer());
        return btoa(Array.from(bytes, b => String.fromCharCode(b)).join(''));
    }, rows);
    const file = path.join(os.tmpdir(), 'cattleitics-' + Date.now() + '-' + name);
    fs.writeFileSync(file, Buffer.from(b64, 'base64'));
    return file;
}

const herd = page => page.evaluate(() => currentCattleList.map(c => ({ tagId: c.tagId, otherId: c.otherId || '', name: c.name, dob: c.dob, weights: weightRecords(c) })));

test('the template is an Excel file that the import can read back', async ({ page }) => {
    await openSettings(page);
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#btn-settings-download-template').click()]);
    expect(download.suggestedFilename()).toBe('cattleitics_herd_template.xlsx');
    const bytes = fs.readFileSync(await download.path()).toString('base64');
    const parsed = await page.evaluate(async b64 => {
        const rows = await readXlsx(Uint8Array.from(atob(b64), c => c.charCodeAt(0)).buffer);
        const p = parseCattleTable(rows, []);
        return { tags: p.rows.map(r => r.tagId), dobs: p.rows.map(r => r.dob), errors: p.errors };
    }, bytes);
    expect(parsed).toEqual({ tags: ['NGU-001', 'NGU-014'], dobs: ['2019-05-15', '2025-09-15'], errors: [] });
});

test('an animal written differently is offered as the same animal, and nothing is saved before the farmer agrees', async ({ page }) => {
    await openSettings(page);
    const before = await herd(page);
    const [a, b] = before;
    await page.evaluate(async tag => {   // give the second animal a name and birth date to match on
        const c = currentCattleList.find(x => x.tagId === tag);
        await db.bulkSaveCattle([{ ...c, name: 'Zenobia', dob: '2024-11-09' }]);
        await loadAppState();
    }, b.tagId);

    const file = await sheet(page, [
        ['Tag ID', 'Name', 'Date of Birth', 'Estimated Weight (kg)'],
        [a.tagId.toLowerCase(), 'Renamed', '', '385'],                  // exact tag: an update
        [a.tagId.replace(/-/g, ' - ') + ' "EXTRA"', 'Other', '', ''],   // the same tag again, written differently: offered as the same row
        ['X-99', 'zenobia', '09/11/2024', ''],                          // same name and birth date under another tag
        ['NEW-501', 'Brand New', '', '']
    ]);

    // Cancel first: nothing changes
    await page.locator('#settings-import-file').setInputFiles(file);
    await expect(page.locator('#import-modal')).toHaveClass(/active/);
    await expect(page.locator('#import-summary')).toContainText('4 animals: 1 new, 1 already in your herd');
    await expect(page.locator('#import-twin-rows label')).toHaveCount(1);
    await expect(page.locator('#import-same-rows label')).toHaveCount(1);
    await expect(page.locator('#import-same-rows')).toContainText('Same animal as ' + b.tagId);
    await page.locator('#btn-cancel-import').click();
    expect((await herd(page)).length).toBe(before.length);

    // Then agree
    await page.locator('#settings-import-file').setInputFiles(file);
    await page.locator('#btn-confirm-import').click();
    await expect.poll(async () => (await herd(page)).length).toBe(before.length + 1);
    const after = await herd(page);
    expect(after.find(c => c.tagId === a.tagId).name).toBe('Renamed');
    expect(after.find(c => c.tagId === a.tagId).otherId).toContain('EXTRA');   // the second row's tag became the Other ID
    expect(after.find(c => c.tagId === a.tagId).weights.at(-1)).toMatchObject({ kg: 385, estimated: true });
    expect(after.some(c => c.tagId === 'X-99')).toBe(false);            // folded into the animal we had
    expect(after.find(c => c.tagId === b.tagId).otherId).toBe('X-99');   // and the file's number is kept
    expect(after.some(c => c.tagId === 'NEW-501')).toBe(true);

    // The export, imported straight back, changes nothing
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#btn-export-csv').click()]);
    expect(download.suggestedFilename()).toMatch(/^cattleitics_herd_.*\.xlsx$/);
    const again = path.join(os.tmpdir(), 'cattleitics-again-' + Date.now() + '.xlsx');
    await download.saveAs(again);
    await page.locator('#settings-import-file').setInputFiles(again);
    await expect(page.locator('#import-summary')).toContainText(`${after.length} animals: 0 new, ${after.length} already in your herd`);
    await page.locator('#btn-confirm-import').click();
    await expect(page.locator('#import-modal')).not.toHaveClass(/active/);
    await expect.poll(async () => JSON.stringify(await herd(page))).toBe(JSON.stringify(after));
});

test('an old .xls file is refused in plain words', async ({ page }) => {
    await openSettings(page);
    const file = path.join(os.tmpdir(), 'cattleitics-old-' + Date.now() + '.xls');
    fs.writeFileSync(file, Buffer.from([0xD0, 0xCF, 0x11, 0xE0, 0, 0, 0, 0]));
    await page.locator('#settings-import-file').setInputFiles(file);
    await expect(page.locator('.toast, [role="alert"], [role="status"]').filter({ hasText: 'old .xls file' }).first()).toBeVisible();
});

test('one animal entered twice is merged into one, and its calf follows', async ({ page }) => {
    await openSettings(page);
    await page.evaluate(async () => {
        const blank = { breed: 'Nguni', gender: 'Heifer', status: 'Active', history: [] };
        await db.bulkSaveCattle([
            { ...blank, tagId: 'MRG-13', name: '', dob: '' },
            { ...blank, tagId: 'MB24-18', name: 'Zenith', dob: '2024-11-09', history: [{ id: 'h-zen', date: '2025-01-01', type: 'General', description: 'Dehorned.', performer: 'Test' }] },
            { ...blank, tagId: 'MCALF-1', name: '', dam: 'MB24-18' }
        ]);
        await loadAppState();
        openCattleDetailsModal('MRG-13');
    });
    await page.locator('#btn-profile-merge').click();
    await page.locator('#merge-other').selectOption('MB24-18');
    await page.locator('#merge-form button[type="submit"]').click();
    await expect.poll(() => page.evaluate(() => currentCattleList.some(c => c.tagId === 'MB24-18'))).toBe(false);
    const got = await page.evaluate(() => {
        const k = currentCattleList.find(c => c.tagId === 'MRG-13');
        return { name: k.name, dob: k.dob, otherId: k.otherId, notes: k.history.map(h => h.description), calfDam: currentCattleList.find(c => c.tagId === 'MCALF-1').dam };
    });
    expect(got).toMatchObject({ name: 'Zenith', dob: '2024-11-09', otherId: 'MB24-18', calfDam: 'MRG-13' });
    expect(got.notes).toEqual(expect.arrayContaining(['Dehorned.', 'Merged with MB24-18 (Zenith), the same animal.']));

    // The Other ID finds her in the herd search, and an import row with that number updates her
    expect(await page.evaluate(() => findLookalike({ tagId: 'mb24 - 18', name: '' }, currentCattleList).tagId)).toBe('MRG-13');
    // A heifer that calves becomes a cow
    expect(await page.evaluate(() => { const c = { gender: 'Heifer', history: [] }; applyEventToCow(c, { type: 'Pregnancy', description: 'Calved.', details: { calving: {} } }); return c.gender; })).toBe('Cow');
});

test('updates are listed, and important ones show on the dashboard until dismissed', async ({ page }) => {
    await page.goto('/');
    await expect.poll(() => page.evaluate(() => currentCattleList.length)).toBeGreaterThan(0);
    await page.evaluate(() => { localStorage.removeItem('cattleitics_updates_seen'); renderUpdatesCard(currentCattleList.length); });
    await expect(page.locator('#dashboard-updates')).toContainText('New in Cattleitics');
    await page.locator('#btn-updates-all').click();
    await expect(page.locator('#updates-list h4')).toHaveCount(await page.evaluate(() => APP_UPDATES.length));
    await page.locator('#btn-done-updates').click();
    await page.locator('#btn-updates-seen').click();
    await expect(page.locator('#dashboard-updates')).toBeHidden();
    await page.reload();
    await expect.poll(() => page.evaluate(() => currentCattleList.length)).toBeGreaterThan(0);
    await expect(page.locator('#dashboard-updates')).toBeHidden();
});
