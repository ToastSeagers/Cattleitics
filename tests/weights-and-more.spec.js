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

test.describe('value and sell or keep', () => {
    const today = '2026-12-10';
    const weighed = (kg, date) => [{ date, details: { weightKg: kg } }];
    const bull = (tagId, dob, kg, more) => ({ tagId, gender: 'Bull', status: 'Active', dob, history: kg ? weighed(kg, '2026-12-01') : [], ...more });

    test('an estimate uses the weight, then the typical weight, and the price per head for an animal in calf', () => {
        const table = { date: today, inCalf: 18000, groups: { weaner: { perKg: 46.5, typicalKg: 180 }, steer: { perKg: 40 }, cow: { perKg: 30, typicalKg: 400 } } };
        const value = (cow) => records.estimateValue({ status: 'Active', history: [], ...cow }, table, today);
        expect(value({ gender: 'Heifer', dob: '2026-04-01', history: weighed(200, '2026-12-01') })).toMatchObject({ value: 9300, basis: 'weighed' });
        expect(value({ gender: 'Heifer', dob: '2026-04-01' })).toMatchObject({ value: 8370, basis: 'typical' });
        // He has grown out of the weaner price; with no weight and no typical weight there is nothing to go on
        expect(value({ gender: 'Bull', dob: '2025-06-01', history: weighed(300, '2026-12-01') })).toMatchObject({ value: 12000, perKg: 40 });
        expect(value({ gender: 'Bull', dob: '2025-06-01' })).toBeNull();
        expect(value({ gender: 'Cow', pregnant: true })).toMatchObject({ value: 18000, basis: 'head' });
        // Due long ago: the record is out of date, so she is valued by weight
        expect(value({ gender: 'Cow', pregnant: true, expectedCalvingDate: '2025-09-15' })).toMatchObject({ value: 12000, basis: 'typical' });
        expect(value({ gender: 'Cow', status: 'Sold' })).toBeNull();
        expect(records.estimateValue({ gender: 'Cow', status: 'Active', history: [] }, null, today)).toBeNull();
    });

    test('young bulls are compared with males of their age, and cows by their calves', () => {
        const calf = (tagId, dam, dob) => ({ tagId, dam, dob, gender: 'Heifer', status: 'Sold', history: [] });
        const herd = [
            bull('B1', '2025-12-01', 260, { dam: 'GOOD' }), bull('B2', '2025-12-10', 200),
            bull('B3', '2025-11-20', 215), bull('B4', '2025-12-05', 230), bull('B5', '2026-03-01', null),
            { tagId: 'GOOD', gender: 'Cow', status: 'Active', pregnant: true, history: [] },
            { tagId: 'OPEN', gender: 'Cow', status: 'Active', history: [] },
            { tagId: 'OLD', gender: 'Bull', status: 'Active', dob: '2020-01-01', history: [] },
            { tagId: 'D1', gender: 'Heifer', status: 'Active', dob: '2025-01-01', sire: 'OLD', history: [] },
            calf('c1', 'GOOD', '2024-12-01'), calf('c2', 'OPEN', '2025-01-01')
        ];
        const hints = new Map(records.saleHints(herd, today).map(h => [h.cow.tagId, h]));
        expect(hints.get('B1').verdict).toBe('keep');
        expect(hints.get('B2').verdict).toBe('sell');
        expect(hints.get('B4').verdict).toBe('look');      // heavy enough, but nothing known of his dam
        expect(hints.get('B5').reasons.join(' ')).toContain('Weigh him together');
        expect(hints.get('OPEN').reasons[0]).toContain('23 months ago');
        expect(hints.get('OLD').reasons[0]).toContain('1 of his daughters is');
        expect(hints.has('GOOD')).toBe(false);
        expect(hints.has('D1')).toBe(false);
        // Marked pregnant, but due over a year ago: said once on the dashboard, and on the list
        const late = t => ({ tagId: t, gender: 'Cow', status: 'Active', pregnant: true, expectedCalvingDate: '2025-10-15', history: [] });
        expect(records.saleHints([late('L1')], today)[0].reasons).toEqual(['She is marked pregnant but was due 14 months ago. Record the calving, or untick Pregnant.']);
        expect(records.attentionItems([late('L1'), late('L2')], [], [], today)).toMatchObject([{ level: 'late', report: 'hints' }]);
        // Twins are one calving
        expect(records.calvingRecord('X', [calf('t1', 'X', '2024-01-01'), calf('t2', 'X', '2024-01-01'), calf('t3', 'X', '2025-01-01')])).toEqual({ calves: 3, last: '2025-01-01', interval: 366 });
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

    test('set prices and see the herd value, which is not on the dashboard', async ({ page }) => {
        const errors = watchErrors(page);
        await openApp(page);
        await expect(page.locator('.stats-grid')).not.toContainText('value');
        await goTo(page, 'reports-view');
        await expect(page.locator('#btn-price-table')).toBeHidden();
        await page.locator('#report-type').selectOption('value');
        await expect(page.locator('#report-output')).toContainText('Set prices');
        await page.locator('#btn-price-table').click();
        const box = (group, field) => page.locator('#price-rows input[data-group="' + group + '"][data-field="' + field + '"]');
        await box('steer', 'perKg').fill('4000');
        await page.locator('#price-form button[type="submit"]').click();
        await expect(page.locator('#price-form')).toContainText('looks too high');
        await box('steer', 'perKg').fill('40');
        await box('cow', 'perKg').fill('30');
        await box('cow', 'typicalKg').fill('450');
        await page.locator('#price-form button[type="submit"]').click();
        await expect(page.locator('#price-modal')).not.toHaveClass(/active/);
        await expect(page.locator('#report-output')).toContainText('Typical 450 kg at R30 a kg');

        // Still there after a reload, and on the animal's profile
        await openApp(page);
        await page.evaluate(() => openCattleDetailsModal('DM005'));
        await expect(page.locator('#fin-estimate')).toContainText('at R40 a kg');
        await page.evaluate(() => closeModal('cow-details-modal'));
        await goTo(page, 'reports-view');
        await page.locator('#report-type').selectOption('hints');
        await expect(page.locator('#report-output')).toContainText('DM001');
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

test('a long overdue calving on the dashboard opens the sell or keep report', async ({ page }) => {
    const errors = watchErrors(page);
    await openApp(page);
    await page.evaluate(() => {
        currentCattleList.filter(c => c.gender === 'Cow').forEach(c => { c.pregnant = true; c.expectedCalvingDate = '2025-01-01'; });
        renderDashboard();
    });
    await page.locator('#dashboard-attention .attention-item', { hasText: 'should have calved' }).click();
    await expect(page.locator('#report-output')).toContainText('was due');
    expect(errors).toEqual([]);
});

test.describe('dosing and budget', () => {
    test('the sums: doses by weight round up, packs cover the year, animals with no weight are left out', () => {
        const herd = [
            { tagId: 'A', gender: 'Cow', status: 'Active', history: [{ date: '2026-12-01', details: { weightKg: 412 } }] },
            { tagId: 'B', gender: 'Cow', status: 'Active', history: [{ date: '2026-12-01', details: { weightKg: 380, estimated: true } }] },
            { tagId: 'C', gender: 'Bull', dob: '2020-01-01', status: 'Active', history: [] },
            { tagId: 'D', gender: 'Heifer', dob: '2024-01-01', status: 'Active', history: [] },
            { tagId: 'E', gender: 'Cow', status: 'Sold', history: [] }
        ];
        const table = { groups: { bull: { typicalKg: 560 } } };
        expect(records.doseWeight(herd[1], table, '2026-12-22')).toEqual({ kg: 380, basis: 'estimated', date: '2026-12-01' });
        expect(records.doseWeight(herd[3], table, '2026-12-22')).toBeNull();
        const byWeight = records.doseBudget({ dose: 1, perKg: 50, packSize: 50, packPrice: 300, times: 2, who: 'all' }, herd, table, '2026-12-22');
        expect([...byWeight.doses]).toEqual([['A', 8.5], ['B', 8], ['C', 11.5]]);   // 8.24, 7.6 and 11.2 ml
        expect(byWeight).toMatchObject({ animals: 4, noWeight: 1, perRound: 28, year: 56, packs: 2, cost: 600 });
        const flat = records.doseBudget({ dose: 2, perKg: 0, packSize: 0, who: 'cow' }, herd, table, '2026-12-22');
        expect(flat).toMatchObject({ animals: 2, noWeight: 0, perRound: 4, year: 4, packs: null, cost: null });
    });

    test('a product typed into the report shows what to buy and each dose, and an estimate counts as a weight', async ({ page }) => {
        const errors = watchErrors(page);
        await openApp(page);
        await goTo(page, 'reports-view');
        await page.locator('#report-type').selectOption('dosing');
        await expect(page.locator('#report-output')).toContainText('choose "Set products"');
        await page.locator('#btn-dose-products').click();
        const first = page.locator('#dose-rows .dose-row').first();
        await first.locator('[data-field="dose"]').fill('1');
        await page.locator('#dose-form button[type="submit"]').click();
        await expect(page.locator('#dose-form .field-error')).toContainText('Give this product a name');
        await first.locator('[data-field="name"]').fill('Test Dewormer');
        await first.locator('[data-field="perKg"]').fill('50');
        await first.locator('[data-field="packSize"]').fill('50');
        await first.locator('[data-field="packPrice"]').fill('300');
        await page.locator('#dose-typical-rows input[data-group="cow"]').fill('400');
        if (process.env.SHOTS) await page.locator('#dose-modal .modal-card').screenshot({ path: process.env.SHOTS + '/dose-modal-' + page.viewportSize().width + '.png' });
        await page.locator('#dose-form button[type="submit"]').click();
        await expect(page.locator('#dose-modal')).not.toHaveClass(/active/);
        const out = page.locator('#report-output');
        await expect(out).toContainText('What to buy');
        await expect(out).toContainText('Test Dewormer');
        await expect(out).toContainText('Typical 400 kg');
        expect(await page.evaluate(() => currentPriceTable.groups.cow.typicalKg)).toBe(400);
        const budget = await page.evaluate(() => { const b = doseBudget(currentDoseProducts[0], currentCattleList, currentPriceTable, todayLocal()); return { packs: b.packs, cost: b.cost }; });
        await expect(out).toContainText(budget.packs + ' of 50 ml');
        if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/dose-report-' + page.viewportSize().width + '.png', fullPage: true });

        // An estimate recorded on an animal replaces the typical weight
        const tag = await page.evaluate(() => currentCattleList.find(c => c.status === 'Active' && c.gender === 'Cow' && !weightSummary(c)).tagId);
        await page.evaluate(t => openEventLoggerModal(t, 'Weight'), tag);
        await page.locator('#event-weight').fill('455');
        await page.locator('#event-weight-estimated').check();
        await page.locator('#timeline-event-form button[type="submit"]').click();
        await expect.poll(async () => (await cow(page, tag)).history.some(h => h.details && h.details.estimated && h.details.weightKg === 455 && h.description.startsWith('Estimated 455 kg'))).toBe(true);
        expect(await page.evaluate(t => doseWeight(currentCattleList.find(c => c.tagId === t), currentPriceTable, todayLocal()).basis, tag)).toBe('estimated');
        expect(errors).toEqual([]);
    });
});
