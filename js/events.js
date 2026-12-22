/*
 * ==================== WEIGHTS, MEDICINE, CALVING, GRAZING: THE SCREEN PARTS ====================
 * The event form's extra fields, weighing several animals, the profile's weight card and
 * withdrawal notice, and the grazing line on paddock cards. The sums are in records.js.
 *
 * Uses these from app.js: currentCattleList, currentPaddockList, bulkActionTags, herdSelected,
 * esc, parseDob, todayLocal, newHistoryEntry, currentPerformer, normaliseTag, cowLabel,
 * showFormError, clearFormError, saveForSeveral, finishBulk, animalsPhrase, openModal,
 * openEventLoggerModal, db.
 */

/** 412 becomes "412 kg", 412.5 becomes "412.5 kg". */
function formatKg(kg) {
    const n = Number(kg);
    return (Number.isInteger(n) ? String(n) : n.toFixed(1)) + ' kg';
}

/** 2026-12-26 becomes "26 Dec 2026". */
function niceDate(iso) {
    const d = parseDob(String(iso || '').slice(0, 10));
    return d ? d.toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' }) : String(iso || '');
}

/* ---------- the event form ---------- */

/** Shows only the fields that fit the chosen kind of event, and says when a withdrawal ends. */
function updateEventFields() {
    const el = id => document.getElementById(id);
    const type = el('event-type').value;
    const bulk = !!bulkActionTags;
    // One weight for many animals makes no sense; the Weigh button gives each its own box
    const weightOption = el('event-type').querySelector('option[value="Weight"]');
    if (weightOption) weightOption.disabled = bulk;
    if (type !== 'Pregnancy') el('event-preg-outcome').value = '';
    const calving = type === 'Pregnancy' && el('event-preg-outcome').value === 'calved' && !bulk;

    el('event-weight-group').hidden = type !== 'Weight';
    el('event-weight').required = type === 'Weight';
    el('event-medicine-group').hidden = type !== 'Health';
    el('event-preg-outcome-group').hidden = type !== 'Pregnancy';
    el('event-calving-group').hidden = !calving;
    el('event-calf-fields').hidden = el('event-calf-result').value === 'stillborn';

    // The description is only needed when nothing else says what happened
    const said = type === 'Weight' || calving || (type === 'Health' && el('event-product').value.trim() !== '');
    el('event-desc').required = !said;
    el('event-desc-label').textContent = said ? 'Notes' : 'Detailed Description *';
    el('event-desc').placeholder = type === 'Weight' ? 'Optional, e.g. weighed at weaning'
        : calving ? 'Optional, e.g. born at night, both doing well'
        : 'e.g. Anthrax vaccination administered. No adverse reactions.';

    const days = Number(el('event-withdrawal').value);
    const clear = days > 0 ? recordAddDays(el('event-date').value, days) : null;
    el('event-withdrawal-until').textContent = clear
        ? 'Clear from ' + niceDate(clear) + '. Until then the animal is flagged in the herd and when you sell it.'
        : 'The withdrawal period is on the label: the days to wait before the animal may be slaughtered.';
}

/** Offers the medicines used before, so a name is typed the same way each time. */
function fillEventProducts() {
    const products = new Set();
    currentCattleList.forEach(c => (c.history || []).forEach(h => { if (h.details && h.details.product) products.add(String(h.details.product)); }));
    const options = document.getElementById('event-product-list');
    options.innerHTML = '';
    [...products].sort().forEach(p => { const o = document.createElement('option'); o.value = p; options.appendChild(o); });
}

/** Reads the event form. Returns { event } or { error, field }. */
function buildEventFromForm() {
    const el = id => document.getElementById(id);
    const type = el('event-type').value;
    const date = el('event-date').value;
    const note = el('event-desc').value.trim();
    const performer = el('event-performer').value.trim() || currentPerformer();
    let description = note;
    let details = null;

    if (type === 'Weight') {
        const kg = Number(el('event-weight').value);
        if (!(kg > 0) || kg > 2500) return { error: 'Please type the weight in kilograms, for example 412.', field: el('event-weight') };
        const estimated = el('event-weight-estimated').checked;
        details = estimated ? { weightKg: kg, estimated: true } : { weightKg: kg };
        description = (estimated ? 'Estimated ' : 'Weighed ') + formatKg(kg) + '.' + (note ? ' ' + note : '');
    } else if (type === 'Health') {
        const product = el('event-product').value.trim();
        const dose = el('event-dose').value.trim();
        const days = Number(el('event-withdrawal').value);
        if (!product && (dose || days > 0)) return { error: 'Please name the medicine or product, or clear the dose and withdrawal boxes.', field: el('event-product') };
        if (el('event-withdrawal').value !== '' && (!Number.isInteger(days) || days < 0 || days > 730)) return { error: 'Please type the withdrawal period as a whole number of days.', field: el('event-withdrawal') };
        if (product) {
            details = { product };
            if (dose) details.dose = dose;
            if (days > 0) details.withdrawalDays = days;
            description = 'Treated with ' + product + (dose ? ', ' + dose : '') + '.' +
                (days > 0 ? ' Withdrawal ' + days + (days === 1 ? ' day' : ' days') + ', clear from ' + niceDate(recordAddDays(date, days)) + '.' : '') +
                (note ? ' ' + note : '');
        }
    }
    return { event: newHistoryEntry(date, type, description, performer, details) };
}

/**
 * Reads the calving part of the event form for one cow. Fills in the event's text and details,
 * and returns { calf } (a new animal, or null) or { error, field }.
 */
function buildCalvingFromForm(dam, event) {
    const el = id => document.getElementById(id);
    const result = el('event-calf-result').value === 'stillborn' ? 'stillborn' : 'live';
    const ease = el('event-calving-ease').value;
    const sex = el('event-calf-sex').value === 'Bull' ? 'Bull' : 'Heifer';
    const calfTag = result === 'live' ? normaliseTag(el('event-calf-tag').value) : '';
    const birthKg = result === 'live' ? Number(el('event-calf-weight').value) : 0;
    if (calfTag && currentCattleList.some(c => c.tagId === calfTag)) {
        return { error: 'An animal with the tag "' + calfTag + '" already exists. Give the calf a different tag.', field: el('event-calf-tag') };
    }
    if (el('event-calf-weight').value !== '' && result === 'live' && !(birthKg > 0 && birthKg <= 120)) {
        return { error: 'Please type the birth weight in kilograms, for example 34.', field: el('event-calf-weight') };
    }
    const note = event.description;
    event.description = 'Calved: ' + (result === 'live'
        ? 'live ' + (sex === 'Heifer' ? 'heifer' : 'bull') + ' calf' + (calfTag ? ', tag ' + calfTag : '')
        : 'stillborn calf') + '.' + (ease ? ' ' + ease + '.' : '') + (note ? ' ' + note : '');
    event.details = { calving: { result, ease: ease || '', calfTag: calfTag || '', calfSex: result === 'live' ? sex : '' } };
    if (!calfTag) return { calf: null };

    // The sire, when the cow's service record names a bull that is in the herd
    const service = String(dam.inseminationMethod || '').toLowerCase();
    const words = service.split(/[^a-z0-9\-_]+/).filter(Boolean);   // whole words only, so DM001 does not match DM0010
    const sire = service ? currentCattleList.find(c => c.gender === 'Bull' &&
        (words.includes(String(c.tagId).toLowerCase()) || (c.name && words.includes(String(c.name).toLowerCase())))) : null;
    const born = 'Born on the farm to ' + dam.tagId + (dam.name ? ' (' + dam.name + ')' : '') + '.';
    const history = [newHistoryEntry(event.date, 'General', born, event.performer)];
    if (birthKg > 0) history.push(newHistoryEntry(event.date, 'Weight', 'Birth weight ' + formatKg(birthKg) + '.', event.performer, { weightKg: birthKg }));
    return {
        calf: {
            tagId: calfTag, name: el('event-calf-name').value.trim(), breed: dam.breed, gender: sex,
            dob: event.date, status: 'Active', pasture: dam.pasture || '',
            pregnant: false, expectedCalvingDate: null, inseminationMethod: null,
            purchaseDate: null, purchasePrice: 0, supplier: null, saleDate: null, salePrice: null, buyer: null,
            dam: dam.tagId, sire: sire ? sire.tagId : '', image: null, updatedAt: null, history
        }
    };
}

/* ---------- weighing several animals: one box each ---------- */

function openWeighModal() {
    if (herdSelected.size === 0) return;
    const tags = [...herdSelected].sort((a, b) => String(a).localeCompare(String(b), undefined, { numeric: true }));
    document.getElementById('weigh-form').reset();
    document.getElementById('weigh-date').value = todayLocal();
    const rows = document.getElementById('weigh-rows');
    rows.innerHTML = '';
    tags.forEach(tag => {
        const cow = currentCattleList.find(c => c.tagId === tag);
        if (!cow) return;
        const last = weightSummary(cow);
        const row = document.createElement('label');
        row.className = 'weigh-row';
        row.innerHTML = '<span class="weigh-who"><strong>' + esc(cow.tagId) + '</strong>' + (cow.name ? ' ' + esc(cow.name) : '') +
            '<small>' + (last ? 'Last: ' + esc(formatKg(last.latest.kg)) + (last.latest.estimated ? ' (estimated)' : '') + ', ' + esc(niceDate(last.latest.date)) : 'No weight yet') + '</small></span>' +
            '<span class="weigh-box"><input type="number" class="form-control" min="1" max="2500" step="0.5" inputmode="decimal" enterkeyhint="next" data-tag="' + esc(cow.tagId) + '" aria-label="Weight of ' + esc(cowLabel(cow)) + ' in kilograms"><span aria-hidden="true">kg</span></span>';
        rows.appendChild(row);
    });
    openModal('weigh-modal');
}

/** Enter moves to the next box, so a list can be typed straight down at the crush. */
function weighRowsEnter(e) {
    if (e.key !== 'Enter' || e.target.tagName !== 'INPUT') return;
    const boxes = [...document.querySelectorAll('#weigh-rows input')];
    const next = boxes[boxes.indexOf(e.target) + 1];
    if (next) { e.preventDefault(); next.focus(); }
}

async function submitWeighForm(e) {
    e.preventDefault();
    const form = document.getElementById('weigh-form');
    clearFormError(form);
    const date = document.getElementById('weigh-date').value;
    const estimated = document.getElementById('weigh-estimated').checked;
    const weights = new Map();
    for (const box of form.querySelectorAll('#weigh-rows input')) {
        if (box.value === '') continue;
        const kg = Number(box.value);
        if (!(kg > 0) || kg > 2500) { showFormError(form, 'The weight for ' + box.dataset.tag + ' does not look right. Type it in kilograms, for example 412.', box); return; }
        weights.set(box.dataset.tag, kg);
    }
    if (weights.size === 0) { showFormError(form, 'Type at least one weight.', form.querySelector('#weigh-rows input')); return; }
    const result = await saveForSeveral(form, [...weights.keys()], (cow) => {
        const kg = weights.get(cow.tagId);
        cow.history.push(newHistoryEntry(date, 'Weight', (estimated ? 'Estimated ' : 'Weighed ') + formatKg(kg) + '.', currentPerformer(), estimated ? { weightKg: kg, estimated: true } : { weightKg: kg }));
    }, 'Could not save these weights');
    finishBulk(result, n => 'Weight recorded for ' + animalsPhrase(n) + '.', 'weigh-modal');
}

/* ---------- the profile: weight and growth, and the withdrawal notice ---------- */

/** A small line chart of an animal's weighings, as an SVG string. */
function weightChartSVG(list) {
    const W = 320, H = 96, padX = 6, padTop = 10, padBottom = 6;
    const span = Math.max(1, recordDaysBetween(list[0].date, list[list.length - 1].date));
    const kgs = list.map(p => p.kg);
    const low = Math.min(...kgs), high = Math.max(...kgs), range = Math.max(1, high - low);
    const x = p => padX + (W - 2 * padX) * (recordDaysBetween(list[0].date, p.date) / span);
    const y = p => padTop + (H - padTop - padBottom) * (1 - (p.kg - low) / range);
    const points = list.map(p => x(p).toFixed(1) + ',' + y(p).toFixed(1));
    const last = list[list.length - 1];
    const area = 'M' + points.join(' L') + ' L' + x(last).toFixed(1) + ',' + H + ' L' + x(list[0]).toFixed(1) + ',' + H + ' Z';
    const label = 'Weight from ' + formatKg(list[0].kg) + ' on ' + niceDate(list[0].date) + ' to ' + formatKg(last.kg) + ' on ' + niceDate(last.date) + ', ' + list.length + ' weighings';
    return '<svg class="growth-chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(label) + '" preserveAspectRatio="none">' +
        '<path class="growth-area" d="' + area + '"/>' +
        '<polyline class="growth-line" points="' + points.join(' ') + '" vector-effect="non-scaling-stroke"/>' +
        '</svg>' +
        '<div class="growth-axis"><span>' + esc(niceDate(list[0].date)) + ', ' + esc(formatKg(list[0].kg)) + '</span><span>' + esc(niceDate(last.date)) + '</span></div>';
}

function renderWeightBox(cow) {
    const box = document.getElementById('profile-weight-box');
    const summary = weightSummary(cow);
    const button = '<button type="button" class="btn btn-secondary btn-sm" data-action="weigh"><i class="fa-solid fa-weight-scale" aria-hidden="true"></i> Record a weight</button>';
    if (!summary) {
        box.innerHTML = '<p class="pasture-desc">No weight yet. A weight now, even an estimate, gives you something to dose by and to compare against later.</p>' + button;
    } else {
        const gainLine = g => (g.kg >= 0 ? 'Gained ' : 'Lost ') + formatKg(Math.abs(g.kg)) + ' in ' + g.days + (g.days === 1 ? ' day' : ' days') +
            ', ' + Math.abs(g.perDay).toFixed(2) + ' kg a day';
        const recent = summary.recent;
        box.innerHTML =
            '<div class="growth-top">' +
                '<p class="growth-now"><span class="growth-kg">' + esc(formatKg(summary.latest.kg).replace(' kg', '')) + '</span> kg' +
                    '<small>' + esc(niceDate(summary.latest.date)) + (summary.latest.estimated ? ', estimated' : '') + '</small></p>' +
                '<div class="growth-facts">' +
                    (recent ? '<p class="' + (recent.kg < 0 ? 'growth-down' : 'growth-up') + '">' + esc(gainLine(recent)) + '</p>' : '<p>One weighing so far. The next one shows the gain.</p>') +
                    (summary.overall ? '<p class="text-muted">Since the first weighing: ' + esc(gainLine(summary.overall).toLowerCase()) + '</p>' : '') +
                '</div>' +
            '</div>' +
            (summary.list.length > 1 ? weightChartSVG(summary.list) : '') + button;
    }
    const btn = box.querySelector('[data-action="weigh"]');
    if (btn) btn.addEventListener('click', () => openEventLoggerModal(cow.tagId, 'Weight'));
}

function renderWithdrawalBanner(cow) {
    const banner = document.getElementById('profile-withdrawal');
    const w = cow.status === 'Active' ? activeWithdrawal(cow, todayLocal()) : null;
    banner.hidden = !w;
    if (!w) { banner.textContent = ''; return; }
    banner.innerHTML = '<i class="fa-solid fa-hourglass-half" aria-hidden="true"></i><div><strong>Withdrawal until ' + esc(niceDate(w.clearFrom)) + '</strong>' +
        '<span>' + esc(w.product) + ' given on ' + esc(niceDate(w.date)) + '. ' + w.daysLeft + (w.daysLeft === 1 ? ' day' : ' days') + ' to go before this animal may be slaughtered.</span></div>';
}

/** Adds or removes a note in a sale form about animals still under withdrawal. */
function setWithdrawalSaleNote(anchor, noteId, tags) {
    let note = document.getElementById(noteId);
    const today = todayLocal();
    const held = (tags || []).map(t => currentCattleList.find(c => c.tagId === t)).filter(Boolean)
        .map(c => ({ cow: c, w: activeWithdrawal(c, today) })).filter(x => x.w);
    if (held.length === 0 || !anchor) { if (note) note.remove(); return; }
    if (!note) {
        note = document.createElement('p');
        note.id = noteId;
        note.className = 'bulk-form-note withdrawal-note';
        anchor.parentNode.insertBefore(note, anchor);
    }
    note.textContent = held.length === 1
        ? held[0].cow.tagId + ' is under withdrawal until ' + niceDate(held[0].w.clearFrom) + ' (' + held[0].w.product + '). It may not go for slaughter before then.'
        : held.length + ' of these animals are still under withdrawal (' + held.map(x => x.cow.tagId).slice(0, 6).join(', ') + (held.length > 6 ? ' and more' : '') + '). They may not go for slaughter yet.';
}

/* ---------- paddocks: grazing and rest ---------- */

/** Grazing and rest for one paddock, worked out from the recorded moves. */
function grazingFor(paddockId) {
    return paddockGrazing(currentPaddockList, currentCattleList, todayLocal()).get(paddockId) || null;
}

/** The grazing or rest line on a paddock card. */
function grazingBadgeHTML(row) {
    if (!row || row.state === 'unknown') return '';
    const cls = row.state === 'grazing' ? 'is-grazing' : row.ready === true ? 'is-ready' : row.ready === false ? 'is-resting' : 'is-empty';
    const bar = row.state === 'resting' && row.restDays ? '<span class="paddock-rest-bar" aria-hidden="true"><span style="width:' + Math.min(100, Math.round(100 * row.days / row.restDays)) + '%"></span></span>' : '';
    return '<div class="paddock-grazing ' + cls + '">' + esc(grazingLine(row)) + bar + '</div>';
}

/* ---------- the dashboard: what needs attention ---------- */

function renderAttention() {
    const panel = document.getElementById('dashboard-attention');
    if (!panel) return;
    const items = attentionItems(currentCattleList, currentPaddockList, currentTaskList, todayLocal());
    panel.hidden = items.length === 0;
    if (items.length === 0) { panel.innerHTML = ''; return; }
    const shown = items.slice(0, 8);
    const word = { late: 'Late', soon: 'Soon', ready: 'Ready' };
    panel.innerHTML = '<h3 class="attention-title">Needs attention</h3><ul class="attention-list">' + shown.map(i =>
        '<li><button type="button" class="attention-item is-' + i.level + '" ' +
            (i.tag ? 'data-action="open-cattle" data-tag="' + esc(i.tag) + '"' : i.report ? 'data-report="' + esc(i.report) + '"' : 'data-action="goto-view" data-nav-target="' + esc(i.view) + '"') + '>' +
            '<span class="attention-level">' + word[i.level] + '</span><span class="attention-text">' + esc(i.text) + '</span>' +
            '<i class="fa-solid fa-chevron-right" aria-hidden="true"></i></button></li>').join('') + '</ul>' +
        (items.length > shown.length ? '<p class="attention-more">and ' + (items.length - shown.length) + ' more</p>' : '');
    panel.querySelectorAll('[data-report]').forEach(b => b.addEventListener('click', () => openReport(b.dataset.report)));
}
