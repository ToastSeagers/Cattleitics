/**
 * Updates: what changed in Cattleitics, newest first, in the words a farmer would use.
 * Add a new entry at the TOP with the next id. `important: true` also shows it once on
 * the Dashboard until the person taps "Got it"; the full list is always under Updates.
 */
const APP_UPDATES = [
    {
        id: 3, date: '2026-12-22', title: 'One animal, two numbers', important: true,
        items: [
            'Other ID: an animal can now carry a second number, such as a birth number or an old tag. You can search by it, and an import matches on it.',
            'Same animal in twice? Open one of them and tap "Same as another animal" to fold the two into one. History and photos are kept.',
            'An import now also spots the same animal listed twice in one file.',
            'A heifer becomes a cow when you record her first calving.',
            'This Updates list is new. You will find it in the menu.'
        ]
    },
    {
        id: 2, date: '2026-12-22', title: 'Excel, estimated weights and a dosing budget', important: true,
        items: [
            'Import and export are now Excel files, so there is no saving as CSV.',
            'Before an import is saved you see what it will do, and which rows look like animals you already have.',
            'A weight can be marked as an estimate, for herds without a scale.',
            'New report, Dosing and budget: how much of a product to buy, what it costs for the year, and the dose for each animal.'
        ]
    },
    {
        id: 1, date: '2026-12-17', title: 'Safer sign-in and joining a farm', important: false,
        items: [
            'Joining a farm now needs the code from your invitation.',
            'Changing your password asks for the current one first.'
        ]
    }
];

const UPDATES_SEEN_KEY = 'cattleitics_updates_seen';

function updatesSeen() {
    try { return Number(localStorage.getItem(UPDATES_SEEN_KEY)) || 0; } catch (err) { return APP_UPDATES[0].id; }
}

function markUpdatesSeen() {
    try { localStorage.setItem(UPDATES_SEEN_KEY, String(APP_UPDATES[0].id)); } catch (err) { /* private mode: it shows again next time */ }
    const card = document.getElementById('dashboard-updates');
    if (card) card.hidden = true;
}

function updateEntryHtml(u) {
    return '<h4>' + esc(u.title) + ' <small class="text-muted">' + esc(niceDate(u.date)) + '</small></h4><ul>' +
        u.items.map(i => '<li>' + esc(i) + '</li>').join('') + '</ul>';
}

/** The Dashboard card: important updates this person has not seen. Someone with no herd yet is new, and is not told what changed. */
function renderUpdatesCard(herdSize) {
    const card = document.getElementById('dashboard-updates');
    if (!card) return;
    if (herdSize === 0) { markUpdatesSeen(); return; }
    const fresh = APP_UPDATES.filter(u => u.important && u.id > updatesSeen());
    card.hidden = fresh.length === 0;
    if (fresh.length === 0) return;
    card.innerHTML = '<div class="panel-header"><h3><i class="fa-solid fa-bullhorn" aria-hidden="true"></i> New in Cattleitics</h3></div>' +
        '<ul>' + fresh.map(u => '<li>' + esc(u.title) + '</li>').join('') + '</ul>' +
        '<div class="updates-actions"><button type="button" class="btn btn-gold" id="btn-updates-all">See what is new</button>' +
        '<button type="button" class="btn btn-secondary" id="btn-updates-seen">Got it</button></div>';
    document.getElementById('btn-updates-all').addEventListener('click', openUpdates);
    document.getElementById('btn-updates-seen').addEventListener('click', markUpdatesSeen);
}

function openUpdates() {
    document.getElementById('updates-list').innerHTML = APP_UPDATES.map(updateEntryHtml).join('');
    openModal('updates-modal');
}

(function bindUpdates() {
    const nav = document.getElementById('nav-updates');
    if (nav) nav.addEventListener('click', openUpdates);
    ['btn-close-updates', 'btn-done-updates'].forEach(id => { const b = document.getElementById(id); if (b) b.addEventListener('click', () => closeModal('updates-modal')); });
})();
