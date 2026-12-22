/*
 * ==================== REPORTS AND PRINTOUTS (FEAT-08) ====================
 * The Reports screen builds a plain, printable page from the records already loaded
 * in app.js (currentCattleList). Nothing here saves anything. The report is drawn as a
 * white "sheet" on screen, and the print stylesheet prints only that sheet.
 *
 * Uses these from app.js: currentCattleList, esc, getPaddockName, formatCurrencyZAR,
 * formatAgeString, todayLocal, parseDob, showView, closeModal, db.
 */

const REPORT_TYPES = {
    register: { title: 'Herd register', range: false },
    calving: { title: 'Calving summary', range: true },
    money: { title: 'Sales and purchases', range: true },
    losses: { title: 'Deaths and losses', range: true },
    weights: { title: 'Weights and growth', range: false },
    treatments: { title: 'Treatments and withdrawal', range: true },
    grazing: { title: 'Grazing and rest', range: false },
    value: { title: 'Herd value', range: false },
    hints: { title: 'Sell or keep', range: false },
    dosing: { title: 'Dosing and budget', range: false },
    animal: { title: 'Animal record', range: false }
};

let reportFarmName = '';

/** 2026-12-10 becomes 10 Dec 2026. Anything that is not a date comes back as a dash. */
function reportDate(iso) {
    const d = iso ? parseDob(String(iso).slice(0, 10)) : null;
    if (!d) return '-';
    return d.toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' });
}

function reportInRange(iso, from, to) {
    if (!iso) return false;
    const day = String(iso).slice(0, 10);
    return (!from || day >= from) && (!to || day <= to);
}

function reportAnimalName(cow) {
    return cow.name ? cow.name : '';
}

/** Builds a table. `columns` is [{ label, num }], `rows` is an array of arrays of plain text. */
function reportTable(columns, rows, emptyText) {
    if (rows.length === 0) return '<p class="report-empty">' + esc(emptyText || 'Nothing to show.') + '</p>';
    const head = columns.map(c => '<th' + (c.num ? ' class="num"' : '') + '>' + esc(c.label) + '</th>').join('');
    const body = rows.map(r => '<tr>' + r.map((cell, i) =>
        '<td' + (columns[i] && columns[i].num ? ' class="num"' : '') + '>' + esc(cell === null || cell === undefined || cell === '' ? '-' : cell) + '</td>').join('') + '</tr>').join('');
    return '<div class="report-table-wrap"><table class="report-table"><thead><tr>' + head + '</tr></thead><tbody>' + body + '</tbody></table></div>';
}

function reportFacts(pairs) {
    return '<dl class="report-facts">' + pairs.map(p =>
        '<div><dt>' + esc(p[0]) + '</dt><dd>' + esc(p[1] === null || p[1] === undefined || p[1] === '' ? '-' : p[1]) + '</dd></div>').join('') + '</dl>';
}

function byTag(a, b) {
    return String(a.tagId).localeCompare(String(b.tagId), undefined, { numeric: true });
}

/* ---------- the five reports: each returns { subtitle, html } ---------- */

function buildRegisterReport(options) {
    const list = currentCattleList.filter(c => options.who === 'all' || c.status === 'Active').slice().sort(byTag);
    const rows = list.map(c => [
        c.tagId, reportAnimalName(c), c.breed, c.gender, reportDate(c.dob), c.dob ? formatAgeString(c.dob) : '-',
        c.status === 'Active' ? getPaddockName(c.pasture) : '-', c.status, c.dam, c.sire,
        c.pregnant ? (c.expectedCalvingDate ? 'Due ' + reportDate(c.expectedCalvingDate) : 'Yes') : ''
    ]);
    const counts = {};
    list.forEach(c => { counts[c.gender || 'Unknown'] = (counts[c.gender || 'Unknown'] || 0) + 1; });
    const summary = Object.keys(counts).sort().map(k => [k, String(counts[k])]);
    return {
        subtitle: options.who === 'all' ? 'All animals, including sold, deceased and missing' : 'Active animals',
        html: reportFacts([['Animals', String(list.length)]].concat(summary)) +
            reportTable([{ label: 'Tag' }, { label: 'Name' }, { label: 'Breed' }, { label: 'Sex' }, { label: 'Born' }, { label: 'Age' },
                { label: 'Paddock' }, { label: 'Status' }, { label: 'Dam' }, { label: 'Sire' }, { label: 'Pregnant' }], rows, 'No animals yet.')
    };
}

function buildCalvingReport(options) {
    // Bought-in animals have a date of birth too, but were not born here
    const boughtIn = c => !!(c.purchaseDate || Number(c.purchasePrice) > 0 || c.supplier);
    const born = currentCattleList.filter(c => reportInRange(c.dob, options.from, options.to) && !boughtIn(c))
        .slice().sort((a, b) => String(a.dob).localeCompare(String(b.dob)));
    const due = currentCattleList.filter(c => c.status === 'Active' && c.pregnant)
        .slice().sort((a, b) => String(a.expectedCalvingDate || '9999').localeCompare(String(b.expectedCalvingDate || '9999')));
    const females = currentCattleList.filter(c => c.status === 'Active' && (c.gender === 'Cow' || c.gender === 'Heifer')).length;
    const lost = born.filter(c => c.status === 'Deceased' || c.status === 'Missing').length;
    const sexes = {};
    born.forEach(c => { sexes[c.gender || 'Unknown'] = (sexes[c.gender || 'Unknown'] || 0) + 1; });
    const sexText = Object.keys(sexes).sort().map(k => sexes[k] + ' ' + k.toLowerCase()).join(', ');

    return {
        html: reportFacts([
            ['Born on the farm in this period', String(born.length)],
            ['What they are now', sexText || '-'],
            ['Of those, since died or missing', String(lost)],
            ['Cows and heifers in the herd now', String(females)],
            ['Pregnant now', String(due.length)]
        ]) +
        '<h3>Born in this period</h3>' +
        reportTable([{ label: 'Born' }, { label: 'Tag' }, { label: 'Name' }, { label: 'Sex' }, { label: 'Breed' }, { label: 'Dam' }, { label: 'Sire' }, { label: 'Status' }],
            born.map(c => [reportDate(c.dob), c.tagId, reportAnimalName(c), c.gender, c.breed, c.dam, c.sire, c.status]),
            'No animals born on the farm in this period.') +
        '<h3>Pregnant now</h3>' +
        reportTable([{ label: 'Due' }, { label: 'Tag' }, { label: 'Name' }, { label: 'Paddock' }, { label: 'Method' }],
            due.map(c => [c.expectedCalvingDate ? reportDate(c.expectedCalvingDate) : 'No date', c.tagId, reportAnimalName(c), getPaddockName(c.pasture), c.inseminationMethod]),
            'No animals are marked pregnant.') +
        '<p class="report-note">Calves are counted from the date of birth on each animal\'s record. Bought-in animals are left out, and a calf that was never added to the herd is not counted.</p>'
    };
}

function buildMoneyReport(options) {
    const bought = currentCattleList.filter(c => reportInRange(c.purchaseDate, options.from, options.to))
        .slice().sort((a, b) => String(a.purchaseDate).localeCompare(String(b.purchaseDate)));
    const sold = currentCattleList.filter(c => c.status === 'Sold' && reportInRange(c.saleDate, options.from, options.to))
        .slice().sort((a, b) => String(a.saleDate).localeCompare(String(b.saleDate)));
    const soldNoDate = currentCattleList.filter(c => c.status === 'Sold' && !c.saleDate).length;
    const spent = bought.reduce((sum, c) => sum + (Number(c.purchasePrice) || 0), 0);
    const earned = sold.reduce((sum, c) => sum + (Number(c.salePrice) || 0), 0);
    const noPrice = sold.filter(c => !(Number(c.salePrice) > 0)).length;
    const money = v => (Number(v) > 0 ? formatCurrencyZAR(v) : '-');

    return {
        html: reportFacts([
            ['Animals bought', String(bought.length)],
            ['Paid for purchases', formatCurrencyZAR(spent)],
            ['Animals sold', String(sold.length)],
            ['Received from sales', formatCurrencyZAR(earned)],
            ['Sales less purchases', (earned - spent < 0 ? '-' : '') + formatCurrencyZAR(Math.abs(earned - spent))]
        ]) +
        '<h3>Sales</h3>' +
        reportTable([{ label: 'Date' }, { label: 'Tag' }, { label: 'Name' }, { label: 'Sex' }, { label: 'Sold to' }, { label: 'Price', num: true }],
            sold.map(c => [reportDate(c.saleDate), c.tagId, reportAnimalName(c), c.gender, c.buyer, money(c.salePrice)]),
            'No sales with a sale date in this period.') +
        '<h3>Purchases</h3>' +
        reportTable([{ label: 'Date' }, { label: 'Tag' }, { label: 'Name' }, { label: 'Sex' }, { label: 'Bought from' }, { label: 'Price', num: true }],
            bought.map(c => [reportDate(c.purchaseDate), c.tagId, reportAnimalName(c), c.gender, c.supplier, money(c.purchasePrice)]),
            'No purchases with a purchase date in this period.') +
        (noPrice > 0 ? '<p class="report-note">' + noPrice + ' of these sales ' + (noPrice === 1 ? 'has' : 'have') + ' no price, so the total received is too low.</p>' : '') +
        (soldNoDate > 0 ? '<p class="report-note">' + soldNoDate + ' sold ' + (soldNoDate === 1 ? 'animal has' : 'animals have') + ' no sale date and cannot be placed in any period.</p>' : '') +
        '<p class="report-note">This is a summary of what was typed into Cattleitics. It is not a tax or accounting record.</p>'
    };
}

function buildLossesReport(options) {
    const rows = [];
    const dated = new Set();
    currentCattleList.forEach(c => {
        (c.history || []).forEach(h => {
            const text = String(h.description || '');
            const died = /^Died\./.test(text);
            const missing = /^Went missing\./.test(text);
            if (!died && !missing) return;
            dated.add(c.tagId);
            if (!reportInRange(h.date, options.from, options.to)) return;
            const cause = (text.match(/^(?:Died\. Cause|Went missing\. What happened): ([^.]*)\./) || [])[1] || '';
            const rest = text.replace(/^(?:Died\. Cause|Went missing\. What happened): [^.]*\.\s*/, '');
            rows.push({ date: String(h.date), cells: [reportDate(h.date), c.tagId, reportAnimalName(c), c.gender, died ? 'Died' : 'Went missing', cause, rest, c.status] });
        });
    });
    rows.sort((a, b) => a.date.localeCompare(b.date));
    const undated = currentCattleList.filter(c => (c.status === 'Deceased' || c.status === 'Missing') && !dated.has(c.tagId)).sort(byTag);
    const causes = {};
    rows.forEach(r => { const k = r.cells[5] || 'Unknown'; causes[k] = (causes[k] || 0) + 1; });
    const causeText = Object.keys(causes).sort((a, b) => causes[b] - causes[a]).map(k => k + ': ' + causes[k]).join(', ');

    return {
        html: reportFacts([
            ['Died in this period', String(rows.filter(r => r.cells[4] === 'Died').length)],
            ['Went missing in this period', String(rows.filter(r => r.cells[4] === 'Went missing').length)],
            ['By cause', causeText || '-']
        ]) +
        reportTable([{ label: 'Date' }, { label: 'Tag' }, { label: 'Name' }, { label: 'Sex' }, { label: 'What' }, { label: 'Cause' }, { label: 'Notes' }, { label: 'Status now' }],
            rows.map(r => r.cells), 'No deaths or missing animals recorded in this period.') +
        (undated.length > 0
            ? '<h3>Recorded without a date or cause</h3>' +
              reportTable([{ label: 'Tag' }, { label: 'Name' }, { label: 'Sex' }, { label: 'Status' }], undated.map(c => [c.tagId, reportAnimalName(c), c.gender, c.status])) +
              '<p class="report-note">These animals were marked deceased or missing before the app asked for a date and cause, so they are not counted above.</p>'
            : '')
    };
}

function buildAnimalReport(options) {
    const cow = currentCattleList.find(c => c.tagId === options.tag);
    if (!cow) return { subtitle: '', html: '<p class="report-empty">Choose an animal above.</p>' };
    const parent = tag => {
        if (!tag) return '-';
        const p = currentCattleList.find(c => c.tagId === tag);
        return p && p.name ? tag + ' (' + p.name + ')' : tag;
    };
    const calves = currentCattleList.filter(c => c.dam === cow.tagId || c.sire === cow.tagId)
        .slice().sort((a, b) => String(a.dob || '').localeCompare(String(b.dob || '')));
    const history = (cow.history || []).slice().sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const facts = [
        ['Tag', cow.tagId], ['Name', cow.name], ['Breed', cow.breed], ['Sex', cow.gender],
        ['Born', reportDate(cow.dob)], ['Age', cow.dob ? formatAgeString(cow.dob) : '-'],
        ['Status', cow.status], ['Paddock', cow.status === 'Active' ? getPaddockName(cow.pasture) : '-'],
        ['Dam', parent(cow.dam)], ['Sire', parent(cow.sire)]
    ];
    if (cow.gender === 'Cow' || cow.gender === 'Heifer') {
        facts.push(['Pregnant', cow.pregnant ? (cow.expectedCalvingDate ? 'Yes, due ' + reportDate(cow.expectedCalvingDate) : 'Yes') : 'No']);
    }
    const weighed = weightSummary(cow);
    if (weighed) facts.push(['Last weight', formatKg(weighed.latest.kg) + ' on ' + reportDate(weighed.latest.date)]);
    if (cow.purchaseDate || Number(cow.purchasePrice) > 0 || cow.supplier) {
        facts.push(['Bought', [cow.purchaseDate ? reportDate(cow.purchaseDate) : '', cow.supplier ? 'from ' + cow.supplier : '',
            Number(cow.purchasePrice) > 0 ? 'for ' + formatCurrencyZAR(cow.purchasePrice) : ''].filter(Boolean).join(' ')]);
    }
    if (cow.status === 'Sold') {
        facts.push(['Sold', [cow.saleDate ? reportDate(cow.saleDate) : '', cow.buyer ? 'to ' + cow.buyer : '',
            Number(cow.salePrice) > 0 ? 'for ' + formatCurrencyZAR(cow.salePrice) : ''].filter(Boolean).join(' ')]);
    }
    const photo = cow.image ? '<img class="report-photo" src="' + esc(cow.image) + '" alt="">' : '';
    return {
        subtitle: cow.tagId + (cow.name ? ' - ' + cow.name : ''),
        html: '<div class="report-animal-top">' + photo + reportFacts(facts) + '</div>' +
            '<h3>Calves</h3>' +
            reportTable([{ label: 'Born' }, { label: 'Tag' }, { label: 'Name' }, { label: 'Sex' }, { label: 'Status' }],
                calves.map(c => [reportDate(c.dob), c.tagId, reportAnimalName(c), c.gender, c.status]), 'No calves linked to this animal.') +
            '<h3>History</h3>' +
            reportTable([{ label: 'Date' }, { label: 'Type' }, { label: 'What happened' }, { label: 'By' }],
                history.map(h => [reportDate(h.date), h.type, h.description, h.performer]), 'No history yet.')
    };
}

/* ---------- the screen ---------- */

function reportOptions() {
    return {
        type: document.getElementById('report-type').value,
        who: document.getElementById('report-who').value,
        from: document.getElementById('report-from').value,
        to: document.getElementById('report-to').value,
        tag: document.getElementById('report-animal').value
    };
}

function fillReportAnimals() {
    const select = document.getElementById('report-animal');
    const chosen = select.value;
    const list = currentCattleList.slice().sort(byTag);
    select.innerHTML = '';
    const first = document.createElement('option');
    first.value = '';
    first.textContent = 'Choose an animal';
    select.appendChild(first);
    list.forEach(c => {
        const o = document.createElement('option');
        o.value = c.tagId;
        o.textContent = c.tagId + (c.name ? ' - ' + c.name : '') + (c.status !== 'Active' ? ' (' + c.status.toLowerCase() + ')' : '');
        select.appendChild(o);
    });
    if (list.some(c => c.tagId === chosen)) select.value = chosen;
}

/** Draws the chosen report. Called when the Reports screen opens and when an option changes. */
function renderReport() {
    const out = document.getElementById('report-output');
    if (!out) return;
    const fromField = document.getElementById('report-from');
    const toField = document.getElementById('report-to');
    if (!toField.value && !fromField.value) {
        // First visit: the last twelve months
        const today = todayLocal();
        toField.value = today;
        fromField.value = (Number(today.slice(0, 4)) - 1) + today.slice(4);
    }
    fillReportAnimals();

    const options = reportOptions();
    const type = REPORT_TYPES[options.type] ? options.type : 'register';
    document.getElementById('report-who-group').classList.toggle('is-hidden', type !== 'register');
    document.querySelectorAll('.report-range-group').forEach(g => g.classList.toggle('is-hidden', !REPORT_TYPES[type].range));
    document.getElementById('report-animal-group').classList.toggle('is-hidden', type !== 'animal');
    document.getElementById('btn-price-table').classList.toggle('is-hidden', type !== 'value');
    document.getElementById('btn-dose-products').classList.toggle('is-hidden', type !== 'dosing');

    let built;
    if (REPORT_TYPES[type].range && options.from && options.to && options.from > options.to) {
        built = { html: '<p class="report-empty">The "From" date is after the "To" date. Change one of them.</p>' };
    } else {
        built = { register: buildRegisterReport, calving: buildCalvingReport, money: buildMoneyReport, losses: buildLossesReport, animal: buildAnimalReport, weights: buildWeightsReport, treatments: buildTreatmentsReport, grazing: buildGrazingReport, value: buildValueReport, hints: buildHintsReport, dosing: buildDosingReport }[type](options);
    }
    const period = REPORT_TYPES[type].range
        ? (options.from ? reportDate(options.from) : 'the start') + ' to ' + (options.to ? reportDate(options.to) : 'today')
        : (built.subtitle || '');

    out.innerHTML =
        '<header class="report-head">' +
            '<div><p class="report-farm">' + esc(reportFarmName || 'My Farm') + '</p>' +
            '<h2>' + esc(REPORT_TYPES[type].title) + '</h2>' +
            (period ? '<p class="report-period">' + esc(period) + '</p>' : '') + '</div>' +
            '<p class="report-printed">Printed ' + esc(reportDate(todayLocal())) + '<br>Cattleitics</p>' +
        '</header>' + built.html;

    // The farm name comes from the settings; fetch it once and redraw
    if (!reportFarmName && typeof db !== 'undefined' && db.getSetting) {
        Promise.resolve(db.getSetting('farm_name')).then(name => {
            if (name && !reportFarmName) { reportFarmName = String(name); renderReport(); }
        }).catch(() => { /* keep the default */ });
    }
}

/** Opens the Reports screen on one kind of report. */
function openReport(type) {
    showView('reports-view');
    document.getElementById('report-type').value = type;
    renderReport();
    window.scrollTo(0, 0);
}

/** Opens the Reports screen on one animal's record sheet (from the profile). */
function openAnimalReport(tagId) {
    closeModal('cow-details-modal');
    showView('reports-view');
    document.getElementById('report-type').value = 'animal';
    fillReportAnimals();
    document.getElementById('report-animal').value = tagId;
    renderReport();
    window.scrollTo(0, 0);
}

(function bindReports() {
    const ids = ['report-type', 'report-who', 'report-from', 'report-to', 'report-animal'];
    ids.forEach(id => {
        const el = document.getElementById(id);
        if (el) el.addEventListener('change', renderReport);
    });
    document.getElementById('btn-price-table').addEventListener('click', openPriceTable);
    document.getElementById('price-form').addEventListener('submit', submitPriceTable);
    ['btn-close-price', 'btn-cancel-price'].forEach(id => document.getElementById(id).addEventListener('click', () => requestCloseModal('price-modal')));
    document.getElementById('btn-dose-products').addEventListener('click', openDoseProducts);
    document.getElementById('dose-form').addEventListener('submit', submitDoseProducts);
    ['btn-close-dose', 'btn-cancel-dose'].forEach(id => document.getElementById(id).addEventListener('click', () => requestCloseModal('dose-modal')));
    const print = document.getElementById('btn-report-print');
    if (print) print.addEventListener('click', () => { renderReport(); window.print(); });
    const fromProfile = document.getElementById('btn-profile-print');
    if (fromProfile) fromProfile.addEventListener('click', () => {
        const tag = document.getElementById('profile-tag-id').textContent.trim();
        if (tag) openAnimalReport(tag);
    });
})();

/** Called by the menu each time the Reports screen opens (the farm may have changed). */
function openReportsView() {
    reportFarmName = '';
    renderReport();
}

/* ---------- weights, treatments, grazing (the sums are in records.js) ---------- */

function buildWeightsReport() {
    const active = currentCattleList.filter(c => c.status === 'Active').slice().sort(byTag);
    const weighed = active.map(c => ({ cow: c, w: weightSummary(c) })).filter(x => x.w);
    const kg = n => (Number.isInteger(n) ? String(n) : n.toFixed(1));
    const rows = weighed.map(x => {
        const g = x.w.recent;
        return [x.cow.tagId, reportAnimalName(x.cow), x.cow.gender, x.cow.dob ? formatAgeString(x.cow.dob) : '-',
            reportDate(x.w.latest.date) + (x.w.latest.estimated ? ' (estimate)' : ''), kg(x.w.latest.kg),
            g ? (g.kg >= 0 ? '+' : '-') + kg(Math.abs(g.kg)) : '-', g ? g.days : '-', g ? g.perDay.toFixed(2) : '-'];
    });
    const gains = weighed.filter(x => x.w.recent).map(x => x.w.recent.perDay);
    const facts = [['Active animals', active.length], ['With a weight', weighed.length], ['No weight yet', active.length - weighed.length]];
    if (gains.length > 0) facts.push(['Average gain', (gains.reduce((a, b) => a + b, 0) / gains.length).toFixed(2) + ' kg a day']);
    return {
        subtitle: 'Active animals, latest weighing',
        html: reportFacts(facts) +
            reportTable([{ label: 'Tag' }, { label: 'Name' }, { label: 'Sex' }, { label: 'Age' }, { label: 'Weighed' }, { label: 'Weight (kg)', num: true },
                { label: 'Change (kg)', num: true }, { label: 'Over days', num: true }, { label: 'Kg a day', num: true }],
                rows, 'No weights recorded yet. Open an animal and use Log Vet/Event, Weight, or select several in the herd and choose Weigh.') +
            '<p class="report-note">Change and kg a day compare each animal\'s last two weighings.</p>'
    };
}

function buildTreatmentsReport(options) {
    const today = todayLocal();
    const all = [];
    currentCattleList.forEach(c => treatmentRecords(c).forEach(t => all.push({ cow: c, t })));
    const held = currentCattleList.filter(c => c.status === 'Active').map(c => ({ cow: c, w: activeWithdrawal(c, today) })).filter(x => x.w)
        .sort((a, b) => a.w.clearFrom.localeCompare(b.w.clearFrom));
    const inRange = all.filter(x => reportInRange(x.t.date, options.from, options.to))
        .sort((a, b) => a.t.date.localeCompare(b.t.date) || byTag(a.cow, b.cow));
    return {
        html: '<h3>Under withdrawal today</h3>' +
            reportTable([{ label: 'Tag' }, { label: 'Name' }, { label: 'Medicine' }, { label: 'Given' }, { label: 'Clear from' }, { label: 'Days to go', num: true }],
                held.map(x => [x.cow.tagId, reportAnimalName(x.cow), x.w.product, reportDate(x.w.date), reportDate(x.w.clearFrom), x.w.daysLeft]),
                'No animal is under withdrawal today.') +
            '<h3>Treatments in this period</h3>' +
            reportTable([{ label: 'Date' }, { label: 'Tag' }, { label: 'Name' }, { label: 'Medicine' }, { label: 'Dose' }, { label: 'Withdrawal (days)', num: true }, { label: 'Clear from' }, { label: 'By' }],
                inRange.map(x => [reportDate(x.t.date), x.cow.tagId, reportAnimalName(x.cow), x.t.product, x.t.dose, x.t.withdrawalDays || '-', x.t.clearFrom ? reportDate(x.t.clearFrom) : '-', x.t.performer]),
                'No treatments with a named medicine in this period.') +
            '<p class="report-note">Only health events where a medicine or product was named are listed. Withdrawal periods are the ones typed in from the label.</p>'
    };
}

function buildGrazingReport() {
    const today = todayLocal();
    const grazing = paddockGrazing(currentPaddockList, currentCattleList, today);
    const rows = currentPaddockList.slice().sort((a, b) => String(a.name).localeCompare(String(b.name))).map(p => {
        const g = grazing.get(p.id);
        const state = g.state === 'grazing' ? 'Being grazed' : g.state === 'resting' ? (g.ready === true ? 'Ready to graze' : 'Resting') : 'Empty';
        return [p.name, p.size, g.head, state, g.since ? reportDate(g.since) : (g.state === 'grazing' ? 'Not recorded' : '-'),
            g.days === null ? '-' : g.days, g.restDays === null ? '-' : g.restDays,
            g.state === 'resting' && g.restDays !== null ? (g.ready ? 'Now' : reportDate(recordAddDays(g.since, g.restDays))) : '-'];
    });
    return {
        subtitle: 'As at ' + reportDate(today),
        html: reportTable([{ label: 'Paddock' }, { label: 'Size' }, { label: 'Head', num: true }, { label: 'Now' }, { label: 'Since' }, { label: 'Days', num: true },
            { label: 'Rest wanted (days)', num: true }, { label: 'Ready from' }], rows, 'No paddocks yet.') +
            '<p class="report-note">Worked out from the moves recorded in the app. A paddock whose animals were put there without a recorded move shows "Not recorded". Set the rest wanted on each paddock under Edit Paddock.</p>'
    };
}

/* ---------- herd value and sell or keep (the sums are in records.js) ---------- */

/** How an estimate was worked out, in words. */
function valueBasis(e) {
    if (e.basis === 'head') return 'Price per animal in calf';
    const rate = ' at R' + e.perKg + ' a kg';
    return e.basis === 'weighed' ? formatKg(e.kg) + (e.estimated ? ' estimated' : '') + ' on ' + reportDate(e.weighed) + rate : 'Typical ' + formatKg(e.kg) + rate;
}

function buildValueReport() {
    const today = todayLocal();
    const active = currentCattleList.filter(c => c.status === 'Active').slice().sort(byTag);
    const bought = active.filter(c => Number(c.purchasePrice) > 0);
    const cost = ['Paid for the ' + bought.length + ' with a purchase price', formatCurrencyZAR(bought.reduce((sum, c) => sum + Number(c.purchasePrice), 0))];
    if (!currentPriceTable) {
        return { subtitle: 'Active animals', html: reportFacts([['Active animals', active.length], cost]) +
            '<p class="report-empty">To see what the herd might sell for, choose "Set prices" above and type in what cattle are fetching near you.</p>' };
    }
    const rows = active.map(c => ({ c, e: estimateValue(c, currentPriceTable, today) }));
    const valued = rows.filter(x => x.e);
    const guessed = valued.filter(x => x.e.basis === 'typical').length;
    const old = valued.filter(x => x.e.weighed && recordDaysBetween(x.e.weighed, today) > 180).length;
    const priceAge = recordDaysBetween(currentPriceTable.date, today);
    const note = (n, one, many) => n ? '<p class="report-note">' + esc(n + (n === 1 ? one : many)) + '</p>' : '';
    return {
        subtitle: 'Active animals, at your prices of ' + reportDate(currentPriceTable.date),
        html: reportFacts([['Estimated value', formatCurrencyZAR(valued.reduce((sum, x) => sum + x.e.value, 0))], ['Animals counted', valued.length + ' of ' + active.length], cost]) +
            (priceAge > 60 ? '<p class="report-note"><strong>These prices are ' + priceAge + ' days old.</strong> Choose "Set prices" to bring them up to date.</p>' : '') +
            reportTable([{ label: 'Tag' }, { label: 'Name' }, { label: 'Sex' }, { label: 'Age' }, { label: 'Worked out from' }, { label: 'Estimate', num: true }, { label: 'Paid', num: true }],
                rows.map(x => [x.c.tagId, reportAnimalName(x.c), x.c.gender, x.c.dob ? formatAgeString(x.c.dob) : '-', x.e ? valueBasis(x.e) : 'No price or weight',
                    x.e ? formatCurrencyZAR(x.e.value) : '-', Number(x.c.purchasePrice) > 0 ? formatCurrencyZAR(x.c.purchasePrice) : '-']), 'No active animals.') +
            note(guessed, ' animal was never weighed, so your typical weight was used.', ' animals were never weighed, so your typical weight was used.') +
            note(old, ' weight is more than 6 months old.', ' weights are more than 6 months old.') +
            '<p class="report-note">A rough estimate from your own prices. Condition, breed, fertility and the buyer all change what an animal really fetches. A stud animal is worth more than its weight.</p>'
    };
}

function buildHintsReport() {
    const hints = saleHints(currentCattleList, todayLocal());
    const words = { sell: 'Think about selling', look: 'Worth a look', keep: 'Possible herd bull' };
    return {
        subtitle: 'Young bulls from 6 months, herd bulls, and cows without a recent calf',
        html: (hints.length === 0 ? '<p class="report-empty">Nothing stands out in the records today.</p>'
                : '<ul class="hint-list">' + hints.map(h => '<li><strong>' + esc([h.cow.tagId, h.cow.name].filter(Boolean).join(' ')) + '</strong>, ' +
                    esc(h.cow.gender.toLowerCase() + (h.cow.dob ? ', ' + formatAgeString(h.cow.dob) : '')) + '. <span class="hint-verdict">' + words[h.verdict] + '.</span>' +
                    '<p>' + esc(h.reasons.join(' ')) + '</p></li>').join('') + '</ul>') +
            '<p class="report-note">These are prompts from your records, not advice. They can only be as good as what was recorded: a calf that does not name its dam makes her look barren. Look at the animal, its temperament and its condition, and have a vet test a young bull before you use him. Check the foot-and-mouth movement rules for your area before any sale.</p>'
    };
}

function openPriceTable() {
    const table = currentPriceTable || {};
    const form = document.getElementById('price-form');
    form.reset();
    clearFormError(form);
    document.getElementById('price-date').value = todayLocal();
    document.getElementById('price-in-calf').value = table.inCalf || '';
    document.getElementById('price-rows').innerHTML = PRICE_GROUPS.map(([key, label]) => {
        const row = (table.groups || {})[key] || {};
        const box = (field, text) => '<label>' + text + '<input type="number" inputmode="decimal" min="0" step="any" class="form-control" data-group="' + key + '" data-field="' + field +
            '" aria-label="' + esc(label + ', ' + text) + '" value="' + (Number(row[field]) > 0 ? Number(row[field]) : '') + '"></label>';
        return '<div class="price-row"><span>' + esc(label) + '</span>' + box('perKg', 'Rand a kg') + box('typicalKg', 'Typical kg') + '</div>';
    }).join('');
    openModal('price-modal');
}

async function submitPriceTable(e) {
    e.preventDefault();
    const form = document.getElementById('price-form');
    clearFormError(form);
    const table = { date: document.getElementById('price-date').value, inCalf: Number(document.getElementById('price-in-calf').value) || 0, groups: {} };
    for (const box of form.querySelectorAll('#price-rows input')) {
        const value = Number(box.value) || 0;
        // Typing a price per animal in the per-kg box is the easy mistake
        if (box.dataset.field === 'perKg' && value > 500) { showFormError(form, 'R' + value + ' a kg looks too high. Type the price for one kilogram of live weight, for example 46.50.', box); return; }
        (table.groups[box.dataset.group] = table.groups[box.dataset.group] || {})[box.dataset.field] = value;
    }
    if (!table.inCalf && !Object.values(table.groups).some(g => g.perKg > 0)) { showFormError(form, 'Type at least one price.', form.querySelector('#price-rows input')); return; }
    const saved = await runSave(form, () => db.saveSetting('price_table', table), 'Could not save the prices');
    if (!saved) return;
    currentPriceTable = table;
    closeModal('price-modal');
    renderReport();
    showToast('Prices saved.', 'success');
}

/* ---------- dosing and budget (the sums are doseBudget in records.js) ---------- */

const DOSE_GROUPS = [['all', 'The whole herd'], ...PRICE_GROUPS];

function buildDosingReport() {
    const today = todayLocal();
    const active = currentCattleList.filter(c => c.status === 'Active').slice().sort(byTag);
    if (currentDoseProducts.length === 0) {
        return { subtitle: 'Active animals', html: reportFacts([['Active animals', active.length]]) +
            '<p class="report-empty">To see how much of a medicine the herd needs and what it costs, choose "Set products" above. Type in the product, the dose from its label, and the pack size and price.</p>' };
    }
    const amount = n => (Number.isInteger(n) ? String(n) : n.toFixed(1));
    const budgets = currentDoseProducts.map(p => ({ p, b: doseBudget(p, currentCattleList, currentPriceTable, today) }));
    const who = key => (DOSE_GROUPS.find(g => g[0] === key) || DOSE_GROUPS[0])[1];
    const unit = p => p.unit || 'ml';
    const weights = active.map(c => doseWeight(c, currentPriceTable, today));
    const count = basis => weights.filter(w => (w ? w.basis : 'none') === basis).length;
    const total = budgets.reduce((sum, x) => sum + (x.b.cost || 0), 0);
    const unpriced = budgets.filter(x => x.b.cost === null).length;
    const usedText = w => !w ? 'No weight' : w.basis === 'typical' ? 'Typical ' + formatKg(w.kg) : formatKg(w.kg) + (w.basis === 'estimated' ? ' estimated ' : ' weighed ') + reportDate(w.date);
    const note = (n, one, many) => n ? '<p class="report-note">' + esc(n + (n === 1 ? one : many)) + '</p>' : '';
    return {
        subtitle: 'Active animals, at each animal\'s last weight',
        html: reportFacts([['Cost for the year', total > 0 ? formatCurrencyZAR(total) : '-'], ['Active animals', active.length],
                ['Weighed', count('weighed')], ['Estimated', count('estimated')], ['On a typical weight', count('typical')], ['No weight', count('none')]]) +
            '<h3>What to buy</h3>' +
            reportTable([{ label: 'Product' }, { label: 'For' }, { label: 'Animals', num: true }, { label: 'Dose' }, { label: 'One round', num: true }, { label: 'Rounds a year', num: true },
                    { label: 'For the year', num: true }, { label: 'Packs', num: true }, { label: 'Cost', num: true }],
                budgets.map(({ p, b }) => [p.name, who(p.who), b.animals - b.noWeight,
                    amount(Number(p.dose)) + ' ' + unit(p) + (Number(p.perKg) > 0 ? ' for every ' + amount(Number(p.perKg)) + ' kg' : ' an animal'),
                    amount(b.perRound) + ' ' + unit(p), Math.max(1, Math.round(Number(p.times)) || 1), amount(b.year) + ' ' + unit(p),
                    b.packs === null ? '-' : b.packs + ' of ' + amount(Number(p.packSize)) + ' ' + unit(p), b.cost === null ? '-' : formatCurrencyZAR(b.cost)])) +
            note(unpriced, ' product has no pack size or price, so it is not in the cost.', ' products have no pack size or price, so they are not in the cost.') +
            note(count('none'), ' animal has no weight and no typical weight, so it is left out of doses by weight. Record an estimate, or type typical weights under "Set products".',
                ' animals have no weight and no typical weight, so they are left out of doses by weight. Record an estimate, or type typical weights under "Set products".') +
            '<h3>Dose for each animal</h3>' +
            reportTable([{ label: 'Tag' }, { label: 'Name' }, { label: 'Sex' }, { label: 'Weight used' }, ...budgets.map(x => ({ label: x.p.name + ' (' + unit(x.p) + ')', num: true }))],
                active.map((c, i) => [c.tagId, reportAnimalName(c), c.gender, usedText(weights[i]), ...budgets.map(x => x.b.doses.has(c.tagId) ? amount(x.b.doses.get(c.tagId)) : '-')]), 'No active animals.') +
            '<p class="report-note">A dose by weight is rounded up to the next half ' + esc(unit(budgets[0].p)) + ' for each animal. Packs are counted for the whole year and allow nothing for waste, so buy a little more.</p>' +
            '<p class="report-note">These are sums from the dose you typed, not advice. A dose from an estimated weight is only as good as the estimate. Read the product label and ask your vet about the dose, how often, and the withdrawal period.</p>'
    };
}

function openDoseProducts() {
    const form = document.getElementById('dose-form');
    form.reset();
    clearFormError(form);
    const groups = (currentPriceTable || {}).groups || {};
    document.getElementById('dose-typical-rows').innerHTML = PRICE_GROUPS.map(([key, label]) =>
        '<label class="price-row dose-typical-row"><span>' + esc(label) + '</span><input type="number" inputmode="decimal" min="0" max="2500" step="any" class="form-control" data-group="' + key +
        '" value="' + (Number((groups[key] || {}).typicalKg) > 0 ? Number(groups[key].typicalKg) : '') + '"><span aria-hidden="true">kg</span></label>').join('');
    // The saved products, and two empty ones to type a new product into
    const value = v => (v === undefined || v === null || v === 0 || v === '' ? '' : esc(v));
    document.getElementById('dose-rows').innerHTML = [...currentDoseProducts, {}, {}].map((p, i) => {
        const n = 'Product ' + (i + 1) + ', ';
        const box = (field, text, attrs) => '<label>' + text + '<input class="form-control" data-field="' + field + '" aria-label="' + esc(n + text) + '" value="' + value(p[field]) + '" ' + attrs + '></label>';
        const number = 'type="number" inputmode="decimal" min="0" step="any"';
        return '<fieldset class="dose-row"><legend>Product ' + (i + 1) + '</legend>' +
            box('name', 'Name', 'type="text" maxlength="60" list="event-product-list" placeholder="' + (i === 0 ? 'e.g. Dewormer' : '') + '"') +
            '<label>For<select class="form-control" data-field="who" aria-label="' + esc(n + 'for') + '">' + DOSE_GROUPS.map(([key, label]) =>
                '<option value="' + key + '"' + (p.who === key ? ' selected' : '') + '>' + esc(label) + '</option>').join('') + '</select></label>' +
            box('dose', 'Dose', number) + box('unit', 'Unit', 'type="text" maxlength="12" placeholder="ml"') +
            box('perKg', 'For every (kg)', number + (i === 0 ? ' placeholder="e.g. 50"' : '')) + box('times', 'Rounds a year', 'type="number" inputmode="numeric" min="1" max="52" step="1" placeholder="1"') +
            box('packSize', 'Pack size', number) + box('packPrice', 'Pack price (rand)', number) + '</fieldset>';
    }).join('');
    fillEventProducts();
    openModal('dose-modal');
}

async function submitDoseProducts(e) {
    e.preventDefault();
    const form = document.getElementById('dose-form');
    clearFormError(form);
    const products = [];
    for (const row of form.querySelectorAll('.dose-row')) {
        const field = name => row.querySelector('[data-field="' + name + '"]');
        const number = name => Number(field(name).value) || 0;
        const name = field('name').value.trim();
        const typed = ['dose', 'perKg', 'packSize', 'packPrice'].some(f => field(f).value !== '');
        if (!name && !typed) continue;
        if (!name) { showFormError(form, 'Give this product a name, or clear its boxes.', field('name')); return; }
        if (!(number('dose') > 0)) { showFormError(form, 'Type the dose for ' + name + ' from the label, for example 1 ml for every 50 kg.', field('dose')); return; }
        products.push({ name, who: field('who').value, dose: number('dose'), unit: field('unit').value.trim() || 'ml', perKg: number('perKg'),
            times: Math.max(1, Math.round(number('times')) || 1), packSize: number('packSize'), packPrice: number('packPrice') });
    }
    // Typical weights live in the price table, so herd value and dosing agree
    const table = { date: todayLocal(), inCalf: 0, ...(currentPriceTable || {}), groups: { ...((currentPriceTable || {}).groups || {}) } };
    let weightsChanged = false;
    form.querySelectorAll('#dose-typical-rows input').forEach(box => {
        const old = table.groups[box.dataset.group] || {};
        const kg = Number(box.value) || 0;
        if ((Number(old.typicalKg) || 0) !== kg) weightsChanged = true;
        table.groups[box.dataset.group] = { ...old, typicalKg: kg };
    });
    const saved = await runSave(form, async () => {
        await db.saveSetting('dose_products', products);
        if (weightsChanged) await db.saveSetting('price_table', table);
    }, 'Could not save the products');
    if (!saved) return;
    currentDoseProducts = products;
    if (weightsChanged) currentPriceTable = table;
    closeModal('dose-modal');
    renderReport();
    showToast('Products saved.', 'success');
}
