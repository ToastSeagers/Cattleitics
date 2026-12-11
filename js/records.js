/*
 * ==================== WEIGHTS, WITHDRAWAL, GRAZING ====================
 * Small calculations over the records already loaded. Nothing here saves or draws
 * anything, and nothing depends on the page, so each function can be checked alone.
 *
 * A history entry may carry `details`:
 *   weight      { weightKg }
 *   medicine    { product, dose, withdrawalDays }
 *   calving     { calving: { result, calfTag, calfSex, ease } }
 *   move        { from, to }   (paddock ids, '' for no paddock)
 */

const RECORD_DAY_MS = 24 * 60 * 60 * 1000;

/** '2026-12-10' as a UTC day number, or null when it is not a date. */
function recordDayNumber(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
    if (!m) return null;
    const t = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return Number.isFinite(t) ? Math.round(t / RECORD_DAY_MS) : null;
}

/** Whole days from one date to another (negative when `to` is earlier). Null when either is not a date. */
function recordDaysBetween(from, to) {
    const a = recordDayNumber(from), b = recordDayNumber(to);
    return a === null || b === null ? null : b - a;
}

function recordAddDays(iso, days) {
    const n = recordDayNumber(iso);
    if (n === null) return null;
    return new Date((n + Number(days || 0)) * RECORD_DAY_MS).toISOString().slice(0, 10);
}

/* ---------- weights ---------- */

/** Every weighing of an animal, oldest first: [{ date, kg }]. */
function weightRecords(cow) {
    return (cow.history || [])
        .filter(h => h.details && Number.isFinite(Number(h.details.weightKg)) && Number(h.details.weightKg) > 0 && recordDayNumber(h.date) !== null)
        .map(h => ({ date: String(h.date).slice(0, 10), kg: Number(h.details.weightKg) }))
        .sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
}

/**
 * Latest weight and growth. Null when the animal was never weighed.
 * `recent` compares the last two weighings, `overall` the first and last;
 * each is { kg, days, perDay } or null when there is nothing to compare.
 */
function weightSummary(cow) {
    const list = weightRecords(cow);
    if (list.length === 0) return null;
    const gain = (a, b) => {
        const days = recordDaysBetween(a.date, b.date);
        if (!days || days <= 0) return null;
        return { kg: b.kg - a.kg, days, perDay: (b.kg - a.kg) / days };
    };
    const last = list[list.length - 1];
    return {
        list,
        latest: last,
        recent: list.length > 1 ? gain(list[list.length - 2], last) : null,
        overall: list.length > 2 ? gain(list[0], last) : null
    };
}

/* ---------- medicine and withdrawal ---------- */

/** Every treatment with a named product, newest first. `clearFrom` is the first day the animal is clear. */
function treatmentRecords(cow) {
    return (cow.history || [])
        .filter(h => h.details && h.details.product)
        .map(h => {
            const days = Number(h.details.withdrawalDays);
            const has = Number.isFinite(days) && days > 0;
            return {
                date: String(h.date || '').slice(0, 10),
                product: String(h.details.product),
                dose: h.details.dose ? String(h.details.dose) : '',
                withdrawalDays: has ? days : 0,
                clearFrom: has ? recordAddDays(h.date, days) : null,
                performer: h.performer || ''
            };
        })
        .sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0);
}

/** The withdrawal this animal is still under today, or null. Picks the one that ends last. */
function activeWithdrawal(cow, today) {
    let worst = null;
    treatmentRecords(cow).forEach(t => {
        if (t.clearFrom && t.clearFrom > today && (!worst || t.clearFrom > worst.clearFrom)) worst = t;
    });
    return worst ? { ...worst, daysLeft: recordDaysBetween(today, worst.clearFrom) } : null;
}

/* ---------- grazing and rest ---------- */

/** Works out which paddocks a move entry went from and to. Old entries only have the names in their text. */
function moveEnds(entry, paddocks) {
    if (entry.details && (entry.details.to !== undefined || entry.details.from !== undefined)) {
        return { from: entry.details.from || '', to: entry.details.to || '' };
    }
    const m = /^Relocated from (.+) to (.+?)\. Reason:/.exec(String(entry.description || ''));
    if (!m) return null;
    const idOf = name => { const p = paddocks.find(x => String(x.name || '').trim() === name.trim()); return p ? p.id : ''; };
    return { from: idOf(m[1]), to: idOf(m[2]) };
}

/**
 * For every paddock: is it being grazed, and for how long; or resting, and for how long.
 * Returns a Map of paddock id to
 *   { head, state: 'grazing' | 'resting' | 'unknown', since, days, restDays, ready, daysToGo }
 * `since` is null when the records do not say (animals put there without a recorded move).
 */
function paddockGrazing(paddocks, cattle, today) {
    const lastArrival = new Map();   // tag -> { to, date } of the animal's latest move
    const lastLeft = new Map();      // paddock id -> latest date an animal left it
    const noteLeft = (id, date) => {
        if (!id || recordDayNumber(date) === null) return;
        const day = String(date).slice(0, 10);
        if (!lastLeft.has(id) || lastLeft.get(id) < day) lastLeft.set(id, day);
    };
    cattle.forEach(cow => {
        const history = cow.history || [];
        history.forEach(h => {
            if (h.type !== 'Move') return;
            const ends = moveEnds(h, paddocks);
            if (!ends || recordDayNumber(h.date) === null) return;
            const day = String(h.date).slice(0, 10);
            noteLeft(ends.from, day);
            const seen = lastArrival.get(cow.tagId);
            if (!seen || seen.date <= day) lastArrival.set(cow.tagId, { to: ends.to, date: day });
        });
        // An animal that was sold, died or went missing left its paddock on the day that was recorded.
        if (cow.status !== 'Active' && cow.pasture) {
            const dates = history.map(h => String(h.date || '').slice(0, 10)).filter(d => recordDayNumber(d) !== null).sort();
            noteLeft(cow.pasture, cow.saleDate || dates[dates.length - 1]);
        }
    });

    const result = new Map();
    paddocks.forEach(p => {
        const here = cattle.filter(c => c.status === 'Active' && c.pasture === p.id);
        const restDays = Number.isFinite(Number(p.restDays)) && p.restDays !== null && p.restDays !== '' ? Number(p.restDays) : null;
        const row = { head: here.length, state: 'unknown', since: null, days: null, restDays, ready: null, daysToGo: null };
        if (here.length > 0) {
            row.state = 'grazing';
            // Grazed since the first of today's animals arrived. Unknown if any of them has no recorded arrival.
            let earliest = null, allKnown = true;
            here.forEach(c => {
                const a = lastArrival.get(c.tagId);
                if (!a || a.to !== p.id) { allKnown = false; return; }
                if (!earliest || a.date < earliest) earliest = a.date;
            });
            if (allKnown && earliest) { row.since = earliest; row.days = Math.max(0, recordDaysBetween(earliest, today)); }
        } else if (lastLeft.has(p.id)) {
            row.state = 'resting';
            row.since = lastLeft.get(p.id);
            row.days = Math.max(0, recordDaysBetween(row.since, today));
            if (restDays !== null) {
                row.ready = row.days >= restDays;
                row.daysToGo = Math.max(0, restDays - row.days);
            }
        }
        result.set(p.id, row);
    });
    return result;
}

/** One short line for a paddock card: "Grazed 12 days", "Rested 30 of 45 days", "Ready to graze". */
function grazingLine(row) {
    if (!row) return '';
    const d = n => n + (n === 1 ? ' day' : ' days');
    if (row.state === 'grazing') return row.days === null ? 'Being grazed' : (row.days === 0 ? 'Grazed since today' : 'Grazed ' + d(row.days));
    if (row.state === 'resting') {
        if (row.restDays === null) return row.days === 0 ? 'Empty since today' : 'Rested ' + d(row.days);
        return row.ready ? 'Ready to graze, rested ' + d(row.days) : 'Rested ' + row.days + ' of ' + d(row.restDays);
    }
    return 'Empty';
}

/* ---------- what needs attention today ---------- */

/**
 * The short list for the dashboard: late and coming tasks, cows due to calve, animals under
 * withdrawal, paddocks that have rested long enough. Each item is
 *   { level: 'late' | 'soon' | 'ready', text, tag?, view? }
 * sorted with the most pressing first.
 */
function attentionItems(cattle, paddocks, tasks, today) {
    const items = [];
    const d = n => n + (n === 1 ? ' day' : ' days');
    const who = c => c.tagId + (c.name ? ' ' + c.name : '');

    (tasks || []).forEach(t => {
        if (t.status === 'Completed') return;
        const left = recordDaysBetween(today, t.dueDate);
        if (left === null || left > 7) return;
        items.push({ level: left < 0 ? 'late' : 'soon', order: left, view: 'tasks-view',
            text: left < 0 ? t.title + ' is ' + d(-left) + ' late' : left === 0 ? t.title + ' is due today' : t.title + ' is due in ' + d(left) });
    });

    const active = cattle.filter(c => c.status === 'Active');
    active.forEach(c => {
        if (!c.pregnant || !c.expectedCalvingDate) return;
        const left = recordDaysBetween(today, c.expectedCalvingDate);
        if (left === null || left > 21 || left < -60) return;
        items.push({ level: left < 0 ? 'late' : 'soon', order: left, tag: c.tagId,
            text: left < 0 ? who(c) + ' was due to calve ' + d(-left) + ' ago' : left === 0 ? who(c) + ' is due to calve today' : who(c) + ' is due to calve in ' + d(left) });
    });

    const held = active.map(c => ({ c, w: activeWithdrawal(c, today) })).filter(x => x.w).sort((x, y) => x.w.clearFrom < y.w.clearFrom ? 1 : -1);
    if (held.length === 1) {
        items.push({ level: 'soon', order: 30, tag: held[0].c.tagId, text: who(held[0].c) + ' is under withdrawal for another ' + d(held[0].w.daysLeft) });
    } else if (held.length > 1) {
        items.push({ level: 'soon', order: 30, view: 'cattle-view', text: held.length + ' animals are under withdrawal, the last for another ' + d(held[0].w.daysLeft) });
    }

    const grazing = paddockGrazing(paddocks, cattle, today);
    paddocks.forEach(p => {
        const g = grazing.get(p.id);
        if (g && g.state === 'resting' && g.ready === true) {
            items.push({ level: 'ready', order: 100 - Math.min(99, g.days - g.restDays), view: 'pastures-view', text: p.name + ' has rested ' + d(g.days) + ' and is ready to graze' });
        }
    });

    const rank = { late: 0, soon: 1, ready: 2 };
    return items.sort((x, y) => rank[x.level] - rank[y.level] || x.order - y.order);
}

if (typeof module !== 'undefined') {
    module.exports = { recordDaysBetween, recordAddDays, weightRecords, weightSummary, treatmentRecords, activeWithdrawal, moveEnds, paddockGrazing, grazingLine, attentionItems };
}
