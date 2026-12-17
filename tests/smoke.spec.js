// The main things a farmer does, done in a real browser against the local server.
// If one of these breaks, a push should not go out.
const { test, expect } = require('@playwright/test');

const TAG = 'SMOKE-1';

/** Fails the test if the page throws a script error. */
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

const card = (page, tag) => page.locator('.cow-card', { has: page.locator('.cow-tag-badge', { hasText: new RegExp('^' + tag + '$') }) });
const cow = (page, tag) => page.evaluate(t => currentCattleList.find(c => c.tagId === t) || null, tag);

test.describe.serial('main flows on a laptop', () => {
    test.use({ viewport: { width: 1280, height: 900 } });

    test('dashboard loads with the sample herd', async ({ page }) => {
        const errors = watchErrors(page);
        await openApp(page);
        await expect(page.locator('#view-title')).toContainText('Dashboard');
        const active = await page.evaluate(() => currentCattleList.filter(c => c.status === 'Active').length);
        await expect(page.locator('.stats-grid')).toContainText(String(active));
        expect(errors).toEqual([]);
    });

    test('add, move, log an event, record a death, report, delete', async ({ page }) => {
        const errors = watchErrors(page);
        await openApp(page);
        await goTo(page, 'cattle-view');

        // Add
        await page.locator('#btn-add-cow-shortcut').click();
        await expect(page.locator('#cow-form-modal')).toHaveClass(/active/);
        await page.locator('#form-tag-id').fill(TAG);
        await page.locator('#form-name').fill('Smoke Test');
        await page.locator('#cattle-add-edit-form button[type="submit"]').click();
        await expect(page.locator('#cow-form-modal')).not.toHaveClass(/active/);
        await expect(card(page, TAG)).toBeVisible();

        // A second animal with the same tag is refused
        await page.locator('#btn-add-cow-shortcut').click();
        await page.locator('#form-tag-id').fill(TAG);
        await page.locator('#cattle-add-edit-form button[type="submit"]').click();
        await expect(page.locator('#cow-form-modal')).toHaveClass(/active/);
        await page.locator('#cow-form-modal .modal-close-btn').click();
        const discard = page.locator('#confirm-dialog.active #confirm-ok');
        if (await discard.isVisible().catch(() => false)) await discard.click();
        await expect(page.locator('#cow-form-modal')).not.toHaveClass(/active/);
        expect(await page.evaluate(t => currentCattleList.filter(c => c.tagId === t).length, TAG)).toBe(1);

        // Move
        await card(page, TAG).click();
        await expect(page.locator('#cow-details-modal')).toHaveClass(/active/);
        await page.locator('#btn-profile-move').click();
        const target = await page.evaluate(() => currentPaddockList[0].id);
        await page.locator('#move-target-pasture').selectOption(target);
        await page.locator('#pasture-movement-form button[type="submit"]').click();
        await expect(page.locator('#movement-form-modal')).not.toHaveClass(/active/);
        expect((await cow(page, TAG)).pasture).toBe(target);

        // Log an event
        await page.locator('#btn-profile-log-event').click();
        await page.locator('#event-desc').fill('Smoke test event');
        await page.locator('#timeline-event-form button[type="submit"]').click();
        await expect(page.locator('#event-form-modal')).not.toHaveClass(/active/);
        expect((await cow(page, TAG)).history.some(h => h.description === 'Smoke test event')).toBe(true);

        // The Back button closes the profile instead of leaving the app
        await expect(page.locator('#cow-details-modal')).toHaveClass(/active/);
        await page.goBack();
        await expect(page.locator('#cow-details-modal')).not.toHaveClass(/active/);
        await expect(page.locator('#cattle-view')).toBeVisible();

        // Record a death: the form asks for a date and a cause, and the head count drops
        const headBefore = await page.evaluate(() => currentCattleList.filter(c => c.status === 'Active').length);
        await card(page, TAG).click();
        await page.locator('#btn-profile-edit').click();
        await page.locator('#form-status').selectOption('Deceased');
        await expect(page.locator('#form-leave-reason')).toBeVisible();
        await page.locator('#form-leave-reason').selectOption('Snake bite');
        await page.locator('#cattle-add-edit-form button[type="submit"]').click();
        await expect(page.locator('#cow-form-modal')).not.toHaveClass(/active/);
        const dead = await cow(page, TAG);
        expect(dead.status).toBe('Deceased');
        expect(dead.history.some(h => /^Died\. Cause: Snake bite\./.test(h.description))).toBe(true);
        expect(await page.evaluate(() => currentCattleList.filter(c => c.status === 'Active').length)).toBe(headBefore - 1);
        await expect(card(page, TAG)).toHaveCount(0);            // the Herd shows active animals by default

        // Reports: the death is in the losses report, and the register lists the active herd
        await goTo(page, 'reports-view');
        await expect(page.locator('#report-output h2')).toHaveText('Herd register');
        await expect(page.locator('#report-output tbody tr')).toHaveCount(headBefore - 1);
        await page.locator('#report-type').selectOption('losses');
        await expect(page.locator('#report-output')).toContainText(TAG);
        await expect(page.locator('#report-output')).toContainText('Snake bite');
        await page.locator('#report-type').selectOption('animal');
        await page.locator('#report-animal').selectOption(TAG);
        await expect(page.locator('#report-output')).toContainText('Smoke test event');

        // Delete
        await goTo(page, 'cattle-view');
        await page.locator('#filter-status').selectOption('');
        await card(page, TAG).click();
        await page.locator('#btn-profile-delete').click();
        await page.locator('#confirm-dialog.active #confirm-ok').click();
        await expect(card(page, TAG)).toHaveCount(0);

        expect(errors).toEqual([]);
    });

    test('several animals at once: move and log an event', async ({ page }) => {
        const errors = watchErrors(page);
        await openApp(page);
        await goTo(page, 'cattle-view');
        await page.locator('#btn-herd-select').click();
        await expect(page.locator('#bulk-bar')).toBeVisible();
        await page.locator('#btn-bulk-all').click();
        const count = await page.locator('.cow-card.is-selected').count();
        expect(count).toBeGreaterThan(1);

        const target = await page.evaluate(() => currentPaddockList[1].id);
        await page.locator('#btn-bulk-move').click();
        await page.locator('#move-target-pasture').selectOption(target);
        await page.locator('#pasture-movement-form button[type="submit"]').click();
        await expect(page.locator('#movement-form-modal')).not.toHaveClass(/active/);
        expect(await page.evaluate(t => currentCattleList.filter(c => c.status === 'Active').every(c => c.pasture === t), target)).toBe(true);
        await expect(page.locator('#bulk-bar')).toBeHidden();

        await page.locator('#btn-herd-select').click();
        await page.locator('.cow-card').nth(0).click();
        await page.locator('.cow-card').nth(1).click();
        await page.locator('#btn-bulk-event').click();
        await page.locator('#event-desc').fill('Smoke group event');
        await page.locator('#timeline-event-form button[type="submit"]').click();
        await expect(page.locator('#event-form-modal')).not.toHaveClass(/active/);
        expect(await page.evaluate(() => currentCattleList.filter(c => c.history.some(h => h.description === 'Smoke group event')).length)).toBe(2);

        expect(errors).toEqual([]);
    });

    test('map and tasks screens open', async ({ page }) => {
        const errors = watchErrors(page);
        await openApp(page);
        await goTo(page, 'pastures-view');
        await expect(page.locator('.leaflet-container')).toBeVisible();
        await goTo(page, 'tasks-view');
        await expect(page.locator('#view-title')).toHaveText('Task Board');
        await goTo(page, 'settings-view');
        await expect(page.locator('#view-title')).toHaveText('Data Settings');

        // The Back button steps back through the screens
        await page.goBack();
        await expect(page.locator('#tasks-view')).toBeVisible();
        await page.goBack();
        await expect(page.locator('#pastures-view')).toBeVisible();
        expect(errors).toEqual([]);
    });

    test('cancel asks before throwing away what was typed', async ({ page }) => {
        const errors = watchErrors(page);
        await openApp(page);
        await goTo(page, 'cattle-view');
        await page.locator('#btn-add-cow-shortcut').click();
        await page.locator('#btn-cancel-form').click();                 // nothing typed: closes straight away
        await expect(page.locator('#cow-form-modal')).not.toHaveClass(/active/);

        await page.locator('#btn-add-cow-shortcut').click();
        await page.locator('#form-tag-id').fill('SMOKE-2');
        await page.locator('#btn-cancel-form').click();
        await expect(page.locator('#confirm-dialog')).toHaveClass(/active/);
        await page.locator('#confirm-cancel').click();                      // keep editing
        await expect(page.locator('#cow-form-modal')).toHaveClass(/active/);
        await expect(page.locator('#form-tag-id')).toHaveValue('SMOKE-2');
        await page.locator('#btn-cancel-form').click();
        await page.locator('#confirm-ok').click();                          // discard
        await expect(page.locator('#cow-form-modal')).not.toHaveClass(/active/);
        expect(await page.evaluate(() => currentCattleList.some(c => c.tagId === 'SMOKE-2'))).toBe(false);
        expect(errors).toEqual([]);
    });
});

test('the owner sees the code of an invitation, and the invited person joins by typing it', async ({ page }) => {
    const errors = watchErrors(page);
    await openApp(page);
    // A signed-in owner, with a stand-in for the database
    await page.evaluate(() => {
        const invitations = [];
        db.mode = 'supabase'; db.user = { id: 'u1', email: 'owner@example.com' }; db.farmId = 'f1'; db.farmRole = 'owner';
        db.getFarmMembers = async () => [];
        db.getFarmInvitations = async () => invitations;
        db.inviteByEmail = async email => { invitations.push({ id: '1a2b3c4d-0000-4000-8000-000000000000', email, created_at: new Date().toISOString() }); return email; };
        db.supabase = {
            from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { owner_name: 'Thandi' } }) }) }) }),
            rpc: async (name, args) => {
                if (args.invitation_code !== '1a2b3c4d') return { error: { message: 'No invitation with this code' } };
                sessionStorage.setItem('joined', name);
                return { data: null, error: null };
            }
        };
    });
    await goTo(page, 'settings-view');
    await page.locator('#invite-email').fill('thabo@example.com');
    await page.locator('#btn-invite-member').click();
    await expect(page.locator('#invite-status')).toContainText('The invitation for thabo@example.com is saved');
    await expect(page.locator('#team-members-list')).toContainText('1a2b3c4d');

    const form = page.locator('#account-settings-card .join-farm-form');
    await form.getByLabel('Invitation code').fill('wrong');
    await form.getByRole('button', { name: 'Join farm' }).click();
    await expect(form.getByRole('status')).toHaveText('No invitation with this code');
    await form.getByLabel('Invitation code').fill('1a2b3c4d');
    await Promise.all([page.waitForEvent('load'), form.getByRole('button', { name: 'Join farm' }).click()]);
    expect(await page.evaluate(() => sessionStorage.getItem('joined'))).toBe('join_farm');
    expect(errors).toEqual([]);
});

test.describe('on a phone', () => {
    test.use({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });

    test('every screen fits the width and the tab bar stays on screen', async ({ page }) => {
        const errors = watchErrors(page);
        await openApp(page);
        for (const view of ['dashboard-view', 'cattle-view', 'pastures-view', 'tasks-view', 'reports-view', 'settings-view']) {
            const item = page.locator(`.nav-item[data-target="${view}"]`);
            if (!(await item.isVisible())) await page.locator('#nav-more-toggle').check();   // it is in the More sheet
            await item.locator('.nav-link').click();
            await expect(page.locator('#' + view)).toBeVisible();
            await page.waitForTimeout(400);
            const size = await page.evaluate(() => ({
                inner: window.innerWidth,
                scroll: document.documentElement.scrollWidth,
                barBottom: Math.round(document.querySelector('.sidebar').getBoundingClientRect().bottom),
                height: window.innerHeight
            }));
            expect(size.inner, view + ' widened the page').toBe(360);
            expect(size.scroll, view + ' scrolls sideways').toBeLessThanOrEqual(360);
            expect(Math.abs(size.barBottom - size.height), view + ' moved the tab bar').toBeLessThanOrEqual(1);
        }
        expect(errors).toEqual([]);
    });

    test('the animal profile shows its tabs at a readable size', async ({ page }) => {
        const errors = watchErrors(page);
        await openApp(page);
        await page.evaluate(() => openCattleDetailsModal(currentCattleList[0].tagId));
        await expect(page.locator('#cow-details-modal')).toHaveClass(/active/);
        const size = await page.evaluate(() => {
            const main = document.querySelector('#cow-details-modal .profile-main-content').getBoundingClientRect();
            return { height: Math.round(main.height), width: Math.round(main.width) };
        });
        expect(size.height, 'the tabs area is squeezed').toBeGreaterThan(300);
        expect(size.width, 'the tabs area is wider than the screen').toBeLessThanOrEqual(360);
        expect(errors).toEqual([]);
    });
});
