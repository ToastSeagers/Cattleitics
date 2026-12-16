// Weights and growth, medicine with a withdrawal period, calving that adds the calf,
// and grazing and rest days. Runs after smoke.spec.js against the same local server.
const { test, expect } = require('@playwright/test');
const records = require('../js/records.js');

function watchErrors(page) {
    const errors = [];
    page.on('pageerror', err => errors.push(String(err)));
    return errors;
}

async function openApp(page) {
    await page.goto('/');
    await expect(page.locator('#dashboard-view')).toBeVisible();
    await expect.poll(() => page.evaluate(() => currentCattleList.length)).toBeGreaterThan(0);
}

async function goTo(page, view) {
    await page.locator(`.nav-item[data-target="${view}"] .nav-link`).click();
    await expect(page.locator('#' + view)).toBeVisible();
}

const cow = (page, tag) => page.evaluate(t => currentCattleList.find(c => c.tagId === t) || null, tag);
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

test.describe('the sums', () => {
    test('growth, withdrawal and rest days are worked out correctly', () => {
        const animal = {
            tagId: 'A', status: 'Active', pasture: 'new',
            history: [
                { date: '2026-10-01', type: 'Weight', details: { weightKg: 300 } },
                { date: '2026-11-30', type: 'Weight', details: { weightKg: 342 } },
                { date: '2026-12-05', type: 'Health', details: { product: 'Ivermectin', withdrawalDays: 21 } },
                { date: '2026-12-01', type: 'Move', description: 'Relocated from Old Camp to New Camp. Reason: rotation.' }
            ]
        };
        const growth = records.weightSummary(animal);
        expect(growth.latest.kg).toBe(342);
        expect(growth.recent).toEqual({ kg: 42, days: 60, perDay: 0.7 });

        const held = records.activeWithdrawal(animal, '2026-12-10');
        expect(held.clearFrom).toBe('2026-12-26');
        expect(held.daysLeft).toBe(16);
        expect(records.activeWithdrawal(animal, '2026-12-26')).toBe(null);

        const paddocks = [{ id: 'new', name: 'New Camp' }, { id: 'old', name: 'Old Camp', restDays: 30 }, { id: 'far', name: 'Far Camp' }];
        const grazing = records.paddockGrazing(paddocks, [animal], '2026-12-10');
        expect(records.grazingLine(grazing.get('new'))).toBe('Grazed 9 days');
        expect(records.grazingLine(grazing.get('old'))).toBe('Rested 9 of 30 days');
        expect(records.grazingLine(grazing.get('far'))).toBe('Empty');
        expect(records.grazingLine(records.paddockGrazing(paddocks, [animal], '2027-01-05').get('old'))).toBe('Ready to graze, rested 35 days');

        // The dashboard list: late first, then soon, then ready
        const dueCow = { tagId: 'C', name: 'Bella', status: 'Active', pasture: 'new', pregnant: true, expectedCalvingDate: '2026-12-20', history: [] };
        const list = records.attentionItems(paddocks, [], [], '2026-12-10');
        expect(list).toEqual([]);
        const items = records.attentionItems([animal, dueCow], paddocks,
            [{ title: 'Dip the herd', dueDate: '2026-12-07', status: 'Pending' }, { title: 'Done job', dueDate: '2026-12-01', status: 'Completed' }], '2027-01-05');
        expect(items.map(i => i.level + ': ' + i.text)).toEqual([
            'late: Dip the herd is 29 days late',
            'late: C Bella was due to calve 16 days ago',
            'ready: Old Camp has rested 35 days and is ready to graze'
        ]);
        expect(records.attentionItems([animal, dueCow], paddocks, [], '2026-12-10').map(i => i.text)).toEqual([
            'C Bella is due to calve in 10 days', 'A is under withdrawal for another 16 days'
        ]);

        // An animal put in a paddock with no recorded move: grazing, start unknown
        const noMove = { tagId: 'B', status: 'Active', pasture: 'far', history: [] };
        expect(records.paddockGrazing(paddocks, [noMove], '2026-12-10').get('far')).toMatchObject({ state: 'grazing', since: null, days: null });
    });
});

test.describe.serial('weights, medicine, calving and grazing in the app', () => {
    test.use({ viewport: { width: 1280, height: 900 } });

    test('record a weight from the profile and see the growth', async ({ page }) => {
        const errors = watchErrors(page);
        await openApp(page);
        await page.evaluate(() => openCattleDetailsModal('DM005'));
        await expect(page.locator('#profile-weight-box .growth-kg')).toHaveText('331');
        await expect(page.locator('#profile-weight-box .growth-chart')).toBeVisible();

        await page.locator('#profile-weight-box [data-action="weigh"]').click();
        await expect(page.locator('#event-weight-group')).toBeVisible();
        await expect(page.locator('#event-medicine-group')).toBeHidden();
        await page.locator('#event-weight').fill('350');
        await page.locator('#timeline-event-form button[type="submit"]').click();
        await expect(page.locator('#event-form-modal')).not.toHaveClass(/active/);

        const saved = await cow(page, 'DM005');
        expect(saved.history.some(h => h.details && h.details.weightKg === 350 && h.type === 'Weight')).toBe(true);
        await expect(page.locator('#profile-weight-box .growth-kg')).toHaveText('350');
        await expect(page.locator('#profile-weight-box .growth-up')).toContainText('Gained 19 kg');
        expect(errors).toEqual([]);
    });

    test('with no signal a weight is kept on the device, and a change to the animal is refused', async ({ page }) => {
        const errors = watchErrors(page);
        await openApp(page);
        // Put the page in the state a signed-in phone is in without signal
        await page.evaluate(() => { db.mode = 'supabase'; db.user = { id: 'u1' }; db.farmId = 'f1'; db.readOnly = true; updateOfflineBanner(); });
        await page.evaluate(() => openEventLoggerModal('DM006', 'Weight'));
        await page.locator('#event-weight').fill('222');
        await page.locator('#timeline-event-form button[type="submit"]').click();
        await expect(page.locator('#event-form-modal')).not.toHaveClass(/active/);
        await expect(page.locator('#profile-weight-box .growth-kg')).toHaveText('222');
        await expect(page.locator('#profile-timeline')).toContainText('Waiting to be sent');
        await expect(page.locator('#offline-banner-text')).toContainText('1 event is waiting on this device');
        expect(await page.evaluate(() => db.outbox().map(i => i.tagId + ' ' + i.event.details.weightKg))).toEqual(['DM006 222']);

        // Several animals at once
        await page.evaluate(() => saveForSeveral(null, ['DM001', 'DM002'], c => { c.history.push(newHistoryEntry('2026-12-10', 'Health', 'Dipped', 'x')); }, 'x'));
        expect(await page.evaluate(() => db.outbox().length)).toBe(3);
        // A move changes the animal itself, so it must wait for the connection
        const moved = await page.evaluate(() => keepForLater([[currentCattleList[0], { ...currentCattleList[0], pasture: 'elsewhere', history: [...currentCattleList[0].history, { id: 'n' }] }]]));
        expect(moved).toBe(false);
        expect(await page.evaluate(() => db.outbox().length)).toBe(3);
        expect(errors).toEqual([]);
    });

    test('a medicine with a withdrawal period flags the animal', async ({ page }) => {
        const errors = watchErrors(page);
        await openApp(page);
        await page.evaluate(() => openEventLoggerModal('DM003'));
        await page.locator('#event-product').fill('Terramycin LA');
        await page.locator('#event-dose').fill('20 ml');
        await page.locator('#event-withdrawal').fill('28');
        await expect(page.locator('#event-withdrawal-until')).toContainText('Clear from');
        await page.locator('#timeline-event-form button[type="submit"]').click();
        await expect(page.locator('#event-form-modal')).not.toHaveClass(/active/);

        const saved = await cow(page, 'DM003');
        const entry = saved.history.find(h => h.details && h.details.product === 'Terramycin LA');
        expect(entry.details).toEqual({ product: 'Terramycin LA', dose: '20 ml', withdrawalDays: 28 });
        expect(entry.description).toContain('Withdrawal 28 days');

        await page.evaluate(() => closeModal('cow-details-modal'));
        await goTo(page, 'cattle-view');
        const card = page.locator('.cow-card', { has: page.locator('.cow-tag-badge', { hasText: /^DM003$/ }) });
        await expect(card.locator('.cow-withdrawal-badge')).toContainText('Withdrawal, 28 days');
        await card.click();
        await expect(page.locator('#profile-withdrawal')).toContainText('Withdrawal until');

        // Selling her now warns about it
        await page.locator('#btn-profile-edit').click();
        await page.locator('#form-status').selectOption('Sold');
        await expect(page.locator('#form-withdrawal-note')).toContainText('under withdrawal');
        await page.locator('#form-status').selectOption('Active');
        await expect(page.locator('#form-withdrawal-note')).toHaveCount(0);
        // It shows on the dashboard too
        await page.evaluate(() => closeModal('cow-form-modal'));
        await page.evaluate(() => closeModal('cow-details-modal'));
        await page.evaluate(() => showView('dashboard-view'));
        await expect(page.locator('#dashboard-attention')).toContainText('under withdrawal');
        await page.locator('#dashboard-attention .attention-item', { hasText: 'under withdrawal' }).click();
        await expect(page.locator('#cow-details-modal')).toHaveClass(/active/);
        expect(errors).toEqual([]);
    });

    test('a calving adds the calf with its dam, sire and birth weight', async ({ page }) => {
        const errors = watchErrors(page);
        await openApp(page);
        const before = await cow(page, 'DM002');
        expect(before.pregnant).toBe(true);

        await page.evaluate(() => openEventLoggerModal('DM002'));
        await page.locator('#event-type').selectOption('Pregnancy');
        await expect(page.locator('#event-calving-group')).toBeHidden();
        await page.locator('#event-preg-outcome').selectOption('calved');
        await expect(page.locator('#event-calving-group')).toBeVisible();

        // A tag that is already used is refused
        await page.locator('#event-calf-tag').fill('DM001');
        await page.locator('#timeline-event-form button[type="submit"]').click();
        await expect(page.locator('#event-form-modal')).toHaveClass(/active/);
        await expect(page.locator('#event-form-modal')).toContainText('already exists');

        await page.locator('#event-calf-tag').fill('WM-CALF');
        await page.locator('#event-calf-sex').selectOption('Bull');
        await page.locator('#event-calf-weight').fill('34');
        await page.locator('#event-calving-ease').selectOption('Unassisted');
        await page.locator('#timeline-event-form button[type="submit"]').click();
        await expect(page.locator('#event-form-modal')).not.toHaveClass(/active/);

        const dam = await cow(page, 'DM002');
        expect(dam.pregnant).toBe(false);
        expect(dam.history.some(h => h.details && h.details.calving && h.details.calving.calfTag === 'WM-CALF')).toBe(true);
        const calf = await cow(page, 'WM-CALF');
        expect(calf).toMatchObject({ dam: 'DM002', sire: 'DM001', gender: 'Bull', dob: today(), breed: dam.breed, pasture: dam.pasture, status: 'Active' });
        expect(calf.history.some(h => h.details && h.details.weightKg === 34)).toBe(true);
        expect(errors).toEqual([]);
    });

    test('weigh several animals, one box each', async ({ page }) => {
        const errors = watchErrors(page);
        await openApp(page);
        await goTo(page, 'cattle-view');
        await page.locator('#btn-herd-select').click();
        await page.locator('.cow-card').nth(0).click();
        await page.locator('.cow-card').nth(1).click();
        await page.locator('#btn-bulk-weigh').click();
        await expect(page.locator('#weigh-rows .weigh-row')).toHaveCount(2);
        const tag = await page.locator('#weigh-rows input').first().getAttribute('data-tag');
        await page.locator('#weigh-rows input').first().fill('512.5');
        await page.locator('#weigh-form button[type="submit"]').click();
        await expect(page.locator('#weigh-modal')).not.toHaveClass(/active/);
        const saved = await cow(page, tag);
        expect(saved.history.some(h => h.details && h.details.weightKg === 512.5)).toBe(true);
        expect(errors).toEqual([]);
    });

    test('a move starts the grazing count, and the paddock left behind starts resting', async ({ page }) => {
        const errors = watchErrors(page);
        await openApp(page);
        const plan = await page.evaluate(() => {
            const animal = currentCattleList.find(c => c.tagId === 'DM001');
            const target = currentPaddockList.find(p => p.id !== animal.pasture && !currentCattleList.some(c => c.status === 'Active' && c.pasture === p.id))
                || currentPaddockList.find(p => p.id !== animal.pasture);
            return { from: animal.pasture, to: target.id };
        });
        await page.evaluate(() => openRelocationModal('DM001'));
        await page.locator('#move-target-pasture').selectOption(plan.to);
        await page.locator('#pasture-movement-form button[type="submit"]').click();
        await expect(page.locator('#movement-form-modal')).not.toHaveClass(/active/);

        const moved = await cow(page, 'DM001');
        expect(moved.history[moved.history.length - 1].details).toEqual({ from: plan.from, to: plan.to });
        const state = await page.evaluate(ids => ({ to: grazingFor(ids.to), from: grazingFor(ids.from) }), plan);
        expect(state.to.state).toBe('grazing');
        if (state.from.head === 0) expect(state.from).toMatchObject({ state: 'resting', days: 0 });

        await goTo(page, 'pastures-view');
        await expect(page.locator('#map-pasture-grid .paddock-grazing').first()).toBeVisible();

        // A rest target is kept when the paddock is edited
        await page.evaluate(id => openPaddockFormModal(id), plan.to);
        await page.locator('#paddock-rest-field').fill('40');
        await page.locator('#paddock-add-edit-form button[type="submit"]').click();
        await expect(page.locator('#paddock-form-modal')).not.toHaveClass(/active/);
        expect(await page.evaluate(id => currentPaddockList.find(p => p.id === id).restDays, plan.to)).toBe(40);
        expect(errors).toEqual([]);
    });

    test('the three new reports show these records', async ({ page }) => {
        const errors = watchErrors(page);
        await openApp(page);
        await goTo(page, 'reports-view');
        await page.locator('#report-type').selectOption('weights');
        await expect(page.locator('#report-output')).toContainText('Weights and growth');
        await expect(page.locator('#report-output')).toContainText('DM005');
        await page.locator('#report-type').selectOption('treatments');
        await expect(page.locator('#report-output')).toContainText('Under withdrawal today');
        await expect(page.locator('#report-output')).toContainText('Terramycin LA');
        await page.locator('#report-type').selectOption('grazing');
        await expect(page.locator('#report-output')).toContainText('Being grazed');
        expect(errors).toEqual([]);
    });
});
