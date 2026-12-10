#!/usr/bin/env node
/*
 * Takes the screenshots used in the help pages (docs/user/**) from the real app.
 *
 *   npm run screenshots
 *   npm run screenshots -- add-cattle-form move-form     (only the named shots)
 *   then: npm run build:help
 *
 * - Starts server.js on port 4611 with DATA_DIR pointing at a throwaway copy of data/
 *   (tests/.shots-data, gitignored), so the real sample data is never touched.
 * - Drives chromium (Playwright) with a phone-sized screen, because farmers use phones.
 * - Saves JPEGs into docs/user/images/. build-help.js copies that folder into help/images/.
 * - Every shot is a small named function in SHOTS. One failing shot is reported by name,
 *   the rest carry on, and the exit code is non-zero if any failed.
 * - No shot saves anything in the app; forms are filled in and then left unsaved.
 *
 * Shots that cannot be taken in local mode (sign-up form, first-run setup screen,
 * team invite section) are not here: they only exist when signed in to the cloud version.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');
const { chromium } = require('@playwright/test');

const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'docs', 'user', 'images');
const DATA_DIR = path.join(ROOT, 'tests', '.shots-data');
const PORT = 4611;
const BASE = `http://127.0.0.1:${PORT}`;
const PHONE = { width: 390, height: 800 };

// ---------- the throwaway copy of the sample data ----------
function prepareData() {
    fs.rmSync(DATA_DIR, { recursive: true, force: true });
    fs.cpSync(path.join(ROOT, 'data'), DATA_DIR, { recursive: true });

    // Give the sample herd a family the pedigree page can show: Thandi (DM002) has a dam, a sire and two calves.
    const cattlePath = path.join(DATA_DIR, 'cattle.json');
    const cattle = JSON.parse(fs.readFileSync(cattlePath, 'utf8'));
    const thandi = cattle.find(c => c.tagId === 'DM002');
    if (thandi) { thandi.dam = 'DM003'; thandi.sire = 'DM001'; }
    fs.writeFileSync(cattlePath, JSON.stringify(cattle, null, 2));

    // A backup file to restore: the sample farm plus three animals that are not in it yet.
    const tasks = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'tasks.json'), 'utf8'));
    const paddocks = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'paddocks.json'), 'utf8'));
    const extra = ['DM009', 'DM010', 'DM011'].map((tagId, i) => ({
        tagId, name: ['Mpho', 'Sizwe', 'Annie'][i], breed: 'Nguni', gender: 'Cow', dob: '2022-09-01',
        status: 'Active', pregnant: false, pasture: 'river_field', history: []
    }));
    fs.writeFileSync(path.join(DATA_DIR, 'backup-to-restore.json'), JSON.stringify({
        farmName: 'Marula Creek Demo Farm',
        cattle: [...cattle, ...extra],
        paddocks,
        tasks
    }));
}

// ---------- the server ----------
let server = null;

function ping() {
    return new Promise(resolve => {
        const req = http.get(BASE + '/', res => { res.resume(); resolve(res.statusCode === 200); });
        req.on('error', () => resolve(false));
        req.setTimeout(1000, () => { req.destroy(); resolve(false); });
    });
}

async function startServer() {
    if (await ping()) throw new Error(`Port ${PORT} is already in use. Stop whatever is using it and try again.`);
    server = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
        cwd: ROOT,
        env: { ...process.env, PORT: String(PORT), DATA_DIR },
        stdio: 'ignore'
    });
    for (let i = 0; i < 50; i++) {
        if (await ping()) return;
        await new Promise(r => setTimeout(r, 200));
    }
    throw new Error('The server did not start.');
}

function stopServer() {
    if (!server) return;
    try { server.kill(); } catch (e) { /* already gone */ }
    server = null;
}

// ---------- helpers ----------
const wait = ms => new Promise(r => setTimeout(r, ms));

async function openApp(page) {
    await page.goto(BASE + '/');
    await page.locator('#dashboard-view').waitFor({ state: 'visible' });
    await page.waitForFunction(() => typeof currentCattleList !== 'undefined' && currentCattleList.length > 0);
    await wait(400);
}

/** Opens a screen from the tab bar; settings and reports are under More on a phone. */
async function goTo(page, view) {
    const item = page.locator(`.nav-item[data-target="${view}"]`);
    if (!(await item.isVisible())) await page.locator('#nav-more-toggle').check();
    await item.locator('.nav-link').click();
    await page.locator('#' + view).waitFor({ state: 'visible' });
    await wait(500);
}

/** Opens an animal's profile from the herd list. */
async function openProfile(page, tag) {
    await goTo(page, 'cattle-view');
    await page.locator('.cow-card', { has: page.locator('.cow-tag-badge', { hasText: new RegExp('^' + tag + '$') }) }).click();
    await page.locator('#cow-details-modal.active').waitFor();
    await wait(500);
}

/** Takes a picture of one element and saves it as docs/user/images/<name>.jpg. */
async function capture(page, locator, name) {
    await page.evaluate(() => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); });
    await wait(500);   // modals fade in
    fs.mkdirSync(OUT_DIR, { recursive: true });
    await locator.screenshot({ path: path.join(OUT_DIR, name + '.jpg'), type: 'jpeg', quality: 80, animations: 'disabled' });
}

/** Takes a picture of the whole phone screen (used for screens that are not a modal). */
async function capturePage(page, name) {
    await page.evaluate(() => {
        if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
        window.scrollTo(0, 0);
    });
    await wait(500);
    fs.mkdirSync(OUT_DIR, { recursive: true });
    await page.screenshot({ path: path.join(OUT_DIR, name + '.jpg'), type: 'jpeg', quality: 80, animations: 'disabled' });
}

const modalCard = (page, modalId) => page.locator(`#${modalId} .modal-card`);

/** Scrolls the open form so the given field sits near the top of the card. */
async function scrollFormTo(page, selector) {
    await page.evaluate(sel => {
        const el = document.querySelector(sel);
        const group = el.closest('.form-group') || el;
        const body = group.closest('.modal-body');
        body.scrollTop = group.offsetTop - body.offsetTop - 8;
        // offsetTop is relative to the nearest positioned ancestor, so fall back to a plain scroll
        group.scrollIntoView({ block: 'start' });
    }, selector);
    await wait(200);
}

async function shortViewport(page, height) {
    await page.setViewportSize({ width: PHONE.width, height });
}

async function waitForTiles(page) {
    try { await page.waitForSelector('.leaflet-tile-loaded', { timeout: 15000 }); } catch (e) { console.log('    (map tiles did not load; carrying on)'); }
    await wait(1500);
}

async function openAddPaddock(page, name) {
    await goTo(page, 'pastures-view');
    await page.locator('#btn-add-paddock').click();
    await page.locator('#paddock-form-modal.active').waitFor();
    if (name) await page.locator('#paddock-name-field').fill(name);
}

async function drawSquare(page) {
    const box = await page.locator('#farm-gis-map').boundingBox();
    // Clicks on an existing paddock do not add a corner, so draw in the open ground above the paddocks.
    const points = [[0.14, 0.17], [0.80, 0.15], [0.86, 0.29], [0.12, 0.31]];
    for (const [fx, fy] of points) {
        await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
        await wait(250);
    }
}

// ---------- the shots ----------
const SHOTS = [
    {
        name: 'backup-card',
        async run(page) {
            await openApp(page);
            await goTo(page, 'settings-view');
            await capture(page, page.locator('.settings-card').first(), 'backup-card');
        }
    },
    {
        name: 'import-card',
        async run(page) {
            await openApp(page);
            await goTo(page, 'settings-view');
            const card = page.locator('.settings-card', { has: page.locator('#csv-import-box') });
            await card.scrollIntoViewIfNeeded();
            await capture(page, card, 'import-card');
        }
    },
    {
        name: 'restore-backup-dialog',
        async run(page) {
            await openApp(page);
            await goTo(page, 'settings-view');
            await page.locator('#settings-import-file').setInputFiles(path.join(DATA_DIR, 'backup-to-restore.json'));
            await page.locator('#confirm-dialog.active').waitFor();
            await capture(page, modalCard(page, 'confirm-dialog'), 'restore-backup-dialog');
        }
    },
    {
        name: 'reports-register',
        async run(page) {
            await openApp(page);
            await goTo(page, 'reports-view');
            await page.locator('#report-output h2').waitFor();
            await capturePage(page, 'reports-register');
        }
    },
    {
        name: 'add-cattle-form',
        async run(page) {
            await openApp(page);
            await goTo(page, 'cattle-view');
            await page.locator('#btn-add-cow-shortcut').click();
            await page.locator('#cow-form-modal.active').waitFor();
            await page.locator('#form-tag-id').fill('DEMO-001');
            await page.locator('#form-breed').selectOption({ label: 'Nguni' });
            await page.locator('#form-gender').selectOption('Cow');
            await capture(page, modalCard(page, 'cow-form-modal'), 'add-cattle-form');
        }
    },
    {
        name: 'pedigree-form',
        async run(page) {
            await openApp(page);
            await goTo(page, 'cattle-view');
            await page.locator('#btn-add-cow-shortcut').click();
            await page.locator('#cow-form-modal.active').waitFor();
            await page.locator('#form-tag-id').fill('DEMO-003');
            await page.locator('#form-dam').selectOption({ index: 1 });
            await page.locator('#form-sire').selectOption({ index: 1 });
            await scrollFormTo(page, '#form-dam');
            await capture(page, modalCard(page, 'cow-form-modal'), 'pedigree-form');
        }
    },
    {
        name: 'photo-box',
        async run(page) {
            await openApp(page);
            await goTo(page, 'cattle-view');
            await page.locator('#btn-add-cow-shortcut').click();
            await page.locator('#cow-form-modal.active').waitFor();
            await page.locator('#form-file-photo').setInputFiles(path.join(ROOT, 'assets', 'images', 'nguni_cow.png'));
            await page.locator('#btn-remove-photo').waitFor({ state: 'visible', timeout: 10000 });
            await wait(500);
            await capture(page, modalCard(page, 'cow-form-modal'), 'photo-box');
        }
    },
    {
        name: 'pregnant-form',
        async run(page) {
            await openApp(page);
            await openProfile(page, 'DM003');
            await page.locator('#btn-profile-edit').click();
            await page.locator('#cow-form-modal.active').waitFor();
            await page.locator('#form-pregnant').check();
            await page.locator('#form-insemination').fill('AI');
            await page.locator('#form-calving-date').fill('2027-03-15');
            await scrollFormTo(page, '#form-status');
            await capture(page, modalCard(page, 'cow-form-modal'), 'pregnant-form');
        }
    },
    {
        name: 'sold-form',
        async run(page) {
            await shortViewport(page, 1120);
            await openApp(page);
            await openProfile(page, 'DM003');
            await page.locator('#btn-profile-edit').click();
            await page.locator('#cow-form-modal.active').waitFor();
            await page.locator('#form-status').selectOption('Sold');
            await page.locator('#form-sale-date').waitFor({ state: 'visible' });
            await page.locator('#form-sale-date').fill('2026-12-01');
            await page.locator('#form-sale-price').fill('9500');
            await page.locator('#form-buyer').fill('J. Smith');
            await scrollFormTo(page, '#form-status');
            await capture(page, modalCard(page, 'cow-form-modal'), 'sold-form');
        }
    },
    {
        name: 'deceased-form',
        async run(page) {
            await shortViewport(page, 1120);
            await openApp(page);
            await openProfile(page, 'DM003');
            await page.locator('#btn-profile-edit').click();
            await page.locator('#cow-form-modal.active').waitFor();
            await page.locator('#form-status').selectOption('Deceased');
            await page.locator('#form-leave-reason').waitFor({ state: 'visible' });
            await page.locator('#form-leave-reason').selectOption('Snake bite');
            await page.locator('#form-leave-note').fill('Found near the dam.');
            await scrollFormTo(page, '#form-status');
            await capture(page, modalCard(page, 'cow-form-modal'), 'deceased-form');
        }
    },
    {
        name: 'pedigree-tab',
        async run(page) {
            // On a normal phone screen the area under the tabs is squashed to a few pixels
            // (the profile grid has height 100% and the photo and buttons use the rest), so use a tall
            // screen here and picture just the tabs and what is under them.
            await shortViewport(page, 1500);
            await openApp(page);
            await openProfile(page, 'DM002');
            await page.evaluate(() => document.getElementById('tabbtn-pedigree').click());
            await page.locator('#tab-pedigree.active').waitFor();
            await wait(300);
            await capture(page, page.locator('#cow-details-modal .profile-main-content'), 'pedigree-tab');
        }
    },
    {
        name: 'move-form',
        async run(page) {
            await shortViewport(page, 520);
            await openApp(page);
            await openProfile(page, 'DM003');
            await page.locator('#btn-profile-move').click();
            await page.locator('#movement-form-modal.active').waitFor();
            await page.locator('#move-target-pasture').selectOption({ label: 'House Paddock' });
            await page.locator('#move-reason').fill('Fresh grazing');
            await capture(page, modalCard(page, 'movement-form-modal'), 'move-form');
        }
    },
    {
        name: 'event-form',
        async run(page) {
            await shortViewport(page, 680);
            await openApp(page);
            await openProfile(page, 'DM003');
            await page.locator('#btn-profile-log-event').click();
            await page.locator('#event-form-modal.active').waitFor();
            await page.locator('#event-type').selectOption('Health');
            await page.locator('#event-desc').fill('Example vaccine, 2 ml, batch 123.');
            await capture(page, modalCard(page, 'event-form-modal'), 'event-form');
        }
    },
    {
        name: 'event-form-pregnancy',
        async run(page) {
            await shortViewport(page, 680);
            await openApp(page);
            await openProfile(page, 'DM003');
            await page.locator('#btn-profile-log-event').click();
            await page.locator('#event-form-modal.active').waitFor();
            await page.locator('#event-type').selectOption('Pregnancy');
            await page.locator('#event-preg-outcome-group').waitFor({ state: 'visible' });
            await page.locator('#event-preg-outcome').selectOption('confirmed');
            await page.locator('#event-desc').fill('Vet confirmed she is in calf.');
            await capture(page, modalCard(page, 'event-form-modal'), 'event-form-pregnancy');
        }
    },
    {
        name: 'event-form-medicine',
        async run(page) {
            await shortViewport(page, 900);
            await openApp(page);
            await openProfile(page, 'DM003');
            await page.locator('#btn-profile-log-event').click();
            await page.locator('#event-form-modal.active').waitFor();
            await page.locator('#event-type').selectOption('Health');
            await page.locator('#event-product').fill('Example dewormer');
            await page.locator('#event-dose').fill('8 ml');
            await page.locator('#event-withdrawal').fill('28');
            await page.locator('#event-withdrawal').blur();
            await wait(200);
            await capture(page, modalCard(page, 'event-form-modal'), 'event-form-medicine');
        }
    },
    {
        name: 'weight-growth-card',
        async run(page) {
            // Tall screen, as for pedigree-tab: on a normal phone screen the profile is squashed.
            await shortViewport(page, 1500);
            await openApp(page);
            await openProfile(page, 'DM005');
            const card = page.locator('#cow-details-modal .growth-card');
            await card.scrollIntoViewIfNeeded();
            await capture(page, card, 'weight-growth-card');
        }
    },
    {
        name: 'event-form-calving',
        async run(page) {
            await shortViewport(page, 1000);
            await openApp(page);
            await openProfile(page, 'DM003');
            await page.locator('#btn-profile-log-event').click();
            await page.locator('#event-form-modal.active').waitFor();
            await page.locator('#event-type').selectOption('Pregnancy');
            await page.locator('#event-preg-outcome').selectOption('calved');
            await page.locator('#event-calving-group').waitFor({ state: 'visible' });
            await page.locator('#event-calving-ease').selectOption('Unassisted');
            await page.locator('#event-calf-tag').fill('DM020');
            await page.locator('#event-calf-sex').selectOption('Heifer');
            await page.locator('#event-calf-weight').fill('34');
            await scrollFormTo(page, '#event-preg-outcome');
            await capture(page, modalCard(page, 'event-form-modal'), 'event-form-calving');
        }
    },
    {
        name: 'weigh-list',
        async run(page) {
            await shortViewport(page, 640);
            await openApp(page);
            await goTo(page, 'cattle-view');
            await page.locator('#btn-herd-select').click();
            for (const tag of ['DM005', 'DM007', 'DM008']) {
                await page.locator('.cow-card', { has: page.locator('.cow-tag-badge', { hasText: new RegExp('^' + tag + '$') }) }).click();
            }
            await page.locator('#btn-bulk-weigh').click();
            await page.locator('#weigh-modal.active').waitFor();
            const boxes = page.locator('#weigh-rows input');
            const kgs = ['348', '326', '262'];
            for (let i = 0; i < kgs.length; i++) await boxes.nth(i).fill(kgs[i]);
            await capture(page, modalCard(page, 'weigh-modal'), 'weigh-list');
        }
    },
    {
        name: 'task-form-dipping',
        async run(page) {
            await shortViewport(page, 700);
            await openApp(page);
            await goTo(page, 'tasks-view');
            await page.locator('#btn-add-task').click();
            await page.locator('#task-form-modal.active').waitFor();
            await page.locator('#task-title-field').fill('Tick dipping');
            await page.locator('#task-date-field').fill('2026-12-20');
            await page.locator('#task-category-field').selectOption('Treatment');
            await capture(page, modalCard(page, 'task-form-modal'), 'task-form-dipping');
        }
    },
    {
        name: 'task-form-vaccination',
        async run(page) {
            await shortViewport(page, 780);
            await openApp(page);
            await goTo(page, 'tasks-view');
            await page.locator('#btn-add-task').click();
            await page.locator('#task-form-modal.active').waitFor();
            await page.locator('#task-title-field').fill('Example vaccine, whole herd');
            await page.locator('#task-desc-field').fill('Product and dose as given by your vet.');
            await page.locator('#task-date-field').fill('2026-12-20');
            await page.locator('#task-category-field').selectOption('Vaccination');
            await page.locator('#task-cattle-field').selectOption('All Active');
            await page.locator('#task-status-field').selectOption('Pending');
            await capture(page, modalCard(page, 'task-form-modal'), 'task-form-vaccination');
        }
    },
    {
        name: 'task-board',
        async run(page) {
            await shortViewport(page, 1250);
            await openApp(page);
            await goTo(page, 'tasks-view');
            await page.locator('.filter-task-btn[data-filter="Pending"]').click();
            await wait(400);
            await capturePage(page, 'task-board');
        }
    },
    {
        name: 'paddock-form',
        async run(page) {
            await shortViewport(page, 900);
            await openApp(page);
            await openAddPaddock(page, 'Ridge Paddock');
            await page.locator('#paddock-size-field').fill('10');
            await page.locator('#paddock-type-field').selectOption('Sweetveld');
            await page.locator('#paddock-category-field').selectOption('Riverine');
            await capture(page, modalCard(page, 'paddock-form-modal'), 'paddock-form');
        }
    },
    {
        name: 'draw-boundary',
        async run(page) {
            await openApp(page);
            await openAddPaddock(page, 'House Paddock');
            await page.locator('#btn-draw-paddock-boundaries').click();
            await page.locator('#map-drawing-active-banner').waitFor();
            await page.locator('.leaflet-control-zoom-in').click();
            await waitForTiles(page);
            await drawSquare(page);
            await wait(500);
            await capture(page, page.locator('#farm-map-wrap'), 'draw-boundary');
        }
    },
    {
        name: 'map-popup',
        async run(page) {
            await openApp(page);
            await goTo(page, 'pastures-view');
            await page.locator('#map-tap-cover').click();
            await waitForTiles(page);
            await page.locator('#map-pasture-grid .paddock-cell').first().click();
            await page.locator('.leaflet-popup').waitFor({ timeout: 10000 });
            await wait(800);
            await page.locator('#farm-gis-map').scrollIntoViewIfNeeded();
            await capture(page, page.locator('#farm-map-wrap'), 'map-popup');
        }
    }
];

// ---------- run ----------
(async () => {
    const wanted = process.argv.slice(2);
    const shots = wanted.length ? SHOTS.filter(s => wanted.includes(s.name)) : SHOTS;
    if (!shots.length) { console.error('No shot matches: ' + wanted.join(', ')); process.exit(1); }

    prepareData();
    const failed = [];
    let browser;
    try {
        await startServer();
        browser = await chromium.launch();
        for (const shot of shots) {
            const context = await browser.newContext({
                viewport: PHONE, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
                serviceWorkers: 'block', locale: 'en-ZA', timezoneId: 'Africa/Johannesburg'
            });
            const page = await context.newPage();
            try {
                await shot.run(page);
                console.log('ok      ' + shot.name);
            } catch (err) {
                failed.push(shot.name);
                console.error('FAILED  ' + shot.name + ': ' + String(err.message || err).split('\n').slice(0, 8).join('\n'));
            } finally {
                await context.close();
            }
        }
    } catch (err) {
        console.error(String(err.message || err));
        failed.push('(setup)');
    } finally {
        if (browser) await browser.close();
        stopServer();
        fs.rmSync(DATA_DIR, { recursive: true, force: true });
    }
    if (failed.length) {
        console.error(`\n${failed.length} shot(s) failed: ${failed.join(', ')}`);
        process.exit(1);
    }
    console.log(`\nSaved ${shots.length} screenshot(s) in docs/user/images/. Now run: npm run build:help`);
})();
