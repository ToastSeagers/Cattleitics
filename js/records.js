/*
 * ==================== WEIGHTS, WITHDRAWAL, GRAZING ====================
 * Small calculations over the records already loaded. Nothing here saves or draws
 * anything, and nothing depends on the page, so each function can be checked alone.
 *
 * A history entry may carry `details`:
 *   weight      { weightKg, estimated }   (estimated: judged by eye or a tape, not weighed)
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
    const date = new Date((n + Number(days || 0)) * RECORD_DAY_MS);
    return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10); // toISOString throws on an impossible date
}

/* ---------- weights ---------- */

/** Every weight of an animal, oldest first: [{ date, kg, estimated }]. */
function weightRecords(cow) {
    return (cow.history || [])
        .filter(h => h.details && Number.isFinite(Number(h.details.weightKg)) && Number(h.details.weightKg) > 0 && recordDayNumber(h.date) !== null)
        .map(h => ({ date: String(h.date).slice(0, 10), kg: Number(h.details.weightKg), estimated: h.details.estimated === true }))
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
            const has = days > 0 && days <= 3650; // anything longer is a mistake, and would not be a real date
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

/** Days since a cow marked pregnant should have calved, when that is more than 60: the record was never updated. Else 0. */
function longOverdue(cow, today) {
    const late = cow.pregnant ? recordDaysBetween(cow.expectedCalvingDate, today) : null;
    return late > 60 ? late : 0;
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

    const forgotten = active.filter(c => longOverdue(c, today));
    if (forgotten.length === 1) {
        items.push({ level: 'late', order: 0, tag: forgotten[0].tagId, text: who(forgotten[0]) + ' should have calved more than 2 months ago. Record the calving, or untick Pregnant' });
    } else if (forgotten.length > 1) {
        items.push({ level: 'late', order: 0, report: 'hints', text: forgotten.length + ' cows should have calved more than 2 months ago. Record the calvings, or untick Pregnant' });
    }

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

/* ---------- what the animals might sell for ---------- */

/** The rows of the farmer's price table. Prices are rand per kilogram of live weight. */
const PRICE_GROUPS = [
    ['weaner', 'Calves and weaners, under 12 months'],
    ['heifer', 'Heifers, 12 months and older'],
    ['steer', 'Steers, and bulls under 2 years'],
    ['cow', 'Cows'],
    ['bull', 'Bulls, 2 years and older']
];

/** Age in whole months on a day, or null when the date of birth is not known. */
function ageInMonths(cow, today) {
    const days = recordDaysBetween(cow.dob, today);
    return days === null || days < 0 ? null : Math.floor(days / 30.4375);
}

function priceGroup(cow, today) {
    const months = ageInMonths(cow, today);
    if (cow.gender === 'Calf' || (months !== null && months < 12)) return 'weaner';
    if (cow.gender === 'Bull') return months !== null && months < 24 ? 'steer' : 'bull';
    return cow.gender.toLowerCase();
}

/**
 * What an active animal might sell for, from the farmer's own prices:
 *   table = { date, inCalf, groups: { weaner: { perKg, typicalKg }, ... } }
 * Returns { value, basis: 'weighed' | 'typical' | 'head', kg, weighed, perKg }, or null when the
 * table has no price (or no weight) to work with. An animal in calf uses the price per head if there is one.
 */
function estimateValue(cow, table, today) {
    if (!table || cow.status !== 'Active') return null;
    if (cow.pregnant && !longOverdue(cow, today) && Number(table.inCalf) > 0) return { value: Number(table.inCalf), basis: 'head', kg: null, weighed: null, perKg: null };
    const row = (table.groups || {})[priceGroup(cow, today)] || {};
    const perKg = Number(row.perKg);
    const weight = weightSummary(cow);
    const kg = weight ? weight.latest.kg : Number(row.typicalKg);
    if (!(perKg > 0) || !(kg > 0)) return null;
    return { value: Math.round(kg * perKg), basis: weight ? 'weighed' : 'typical', kg, weighed: weight ? weight.latest.date : null, estimated: !!(weight && weight.latest.estimated), perKg };
}

/** A cow's calvings from the calves that name her as dam: { calves, last, interval } (interval in days, or null). */
function calvingRecord(tag, cattle) {
    const dates = cattle.filter(c => c.dam === tag && recordDayNumber(c.dob) !== null).map(c => String(c.dob).slice(0, 10)).sort();
    const calvings = dates.filter((d, i) => i === 0 || recordDaysBetween(dates[i - 1], d) > 200);   // twins count once
    const last = calvings[calvings.length - 1] || null;
    return { calves: dates.length, last, interval: calvings.length > 1 ? Math.round(recordDaysBetween(calvings[0], last) / (calvings.length - 1)) : null };
}

/** Kilograms per day of life at the last weighing, when the animal was 5 months to 3 years old. */
function weightForAge(cow) {
    const w = weightSummary(cow);
    const age = w ? recordDaysBetween(cow.dob, w.latest.date) : null;
    return age !== null && age >= 150 && age <= 1100 ? { age, perDay: w.latest.kg / age } : null;
}

const DAYS_OPEN_LONG = 460;    // about 15 months since the last calf
const INTERVAL_GOOD = 420;     // an average Nguni cow calves every 408 days or so
const INTERVAL_SLOW = 500;

/**
 * Animals worth a decision, each with its reasons: [{ cow, verdict: 'sell' | 'look' | 'keep', reasons: [text] }].
 * These are prompts from the records, not advice: the app cannot see condition, temperament, veld or the market.
 */
function saleHints(cattle, today) {
    const hints = [];
    const active = cattle.filter(c => c.status === 'Active');
    const males = cattle.filter(c => c.gender === 'Bull' || c.gender === 'Steer').map(c => ({ c, g: weightForAge(c) })).filter(x => x.g);

    active.forEach(cow => {
        const months = ageInMonths(cow, today);
        const reasons = [];
        let verdict = null;

        if (cow.gender === 'Bull' && months !== null && months >= 6 && months < 24) {
            // A young bull: how he grew against males of his own age, and how regularly his mother calves
            const mine = weightForAge(cow);
            const peers = mine ? males.filter(x => x.c.tagId !== cow.tagId && Math.abs(x.g.age - mine.age) <= 90) : [];
            const beaten = peers.length >= 3 ? peers.filter(x => x.g.perDay < mine.perDay).length / peers.length : null;
            if (beaten !== null) reasons.push('Heavier for his age than ' + Math.round(beaten * peers.length) + ' of ' + peers.length + ' males about as old as he is.');
            else reasons.push(mine ? 'Fewer than 3 other males of his age have been weighed, so his growth cannot be compared.' : 'Weigh him together with the others of his age to compare his growth.');
            const dam = cow.dam ? calvingRecord(cow.dam, cattle) : null;
            if (dam && dam.interval) reasons.push('His dam ' + cow.dam + ' has ' + dam.calves + ' calves on record, one every ' + dam.interval + ' days on average.');
            else reasons.push('There are not enough calves on record to judge his dam.');
            verdict = 'look';
            if ((beaten !== null && beaten < 0.5) || (dam && dam.interval > INTERVAL_SLOW)) verdict = 'sell';
            else if (beaten >= 0.75 && dam && dam.interval && dam.interval <= INTERVAL_GOOD) verdict = 'keep';
        } else if (cow.gender === 'Bull') {
            const daughters = active.filter(c => c.sire === cow.tagId && (c.gender === 'Heifer' || c.gender === 'Cow') && ageInMonths(c, today) >= 15).length;
            if (daughters > 0) {
                verdict = 'look';
                reasons.push(daughters + (daughters === 1 ? ' of his daughters is' : ' of his daughters are') + ' old enough to breed. Keep them apart from him, or think about another bull.');
            }
        } else if ((cow.gender === 'Cow' || cow.gender === 'Heifer') && (!cow.pregnant || longOverdue(cow, today))) {
            const late = longOverdue(cow, today);
            const notInCalf = late ? '.' : ', and she is not marked pregnant.';
            if (late) reasons.push('She is marked pregnant but was due ' + Math.round(late / 30.4375) + ' months ago. Record the calving, or untick Pregnant.');
            const record = calvingRecord(cow.tagId, cattle);
            const open = record.last ? recordDaysBetween(record.last, today) : null;
            if (open !== null && open > DAYS_OPEN_LONG) reasons.push('Her last calf on record was born ' + Math.round(open / 30.4375) + ' months ago' + notInCalf);
            if (record.interval > INTERVAL_SLOW) reasons.push('She calves every ' + record.interval + ' days on average, which is slow.');
            if (cow.gender === 'Heifer' && months !== null && months >= 36 && record.calves === 0) reasons.push('She is ' + months + ' months old with no calf on record' + notInCalf);
            if (reasons.length) verdict = 'look';
        }
        if (!verdict) return;
        const held = activeWithdrawal(cow, today);
        if (held) reasons.push('Under withdrawal, so not for slaughter before ' + held.clearFrom + '.');
        hints.push({ cow, verdict, reasons });
    });
    const rank = { sell: 0, look: 1, keep: 2 };
    return hints.sort((a, b) => rank[a.verdict] - rank[b.verdict] || String(a.cow.tagId).localeCompare(String(b.cow.tagId), undefined, { numeric: true }));
}

/* ---------- dosing: how much to buy and what it costs ---------- */

/** The weight to dose an animal by: its last weight (weighed or estimated), else your typical weight for its kind. Null when there is neither. */
function doseWeight(cow, table, today) {
    const w = weightSummary(cow);
    if (w) return { kg: w.latest.kg, basis: w.latest.estimated ? 'estimated' : 'weighed', date: w.latest.date };
    const kg = Number((((table || {}).groups || {})[priceGroup(cow, today)] || {}).typicalKg);
    return kg > 0 ? { kg, basis: 'typical', date: null } : null;
}

/**
 * One product over the active herd.
 *   product = { name, dose, perKg, unit, packSize, packPrice, times, who }
 * `dose` units for every `perKg` kilograms (perKg 0: the same dose for every animal); `who` is 'all' or a
 * price group. A dose by weight is rounded up to the next half unit, as a syringe is read.
 * Returns { animals, noWeight, kg, perRound, year, packs, cost, doses: Map(tag -> dose) }.
 */
function doseBudget(product, cattle, table, today) {
    const dose = Number(product.dose), perKg = Number(product.perKg) || 0;
    const animals = cattle.filter(c => c.status === 'Active' && (!product.who || product.who === 'all' || priceGroup(c, today) === product.who));
    const doses = new Map();
    let perRound = 0, kg = 0, noWeight = 0;
    animals.forEach(c => {
        const w = perKg > 0 ? doseWeight(c, table, today) : null;
        if (perKg > 0 && !w) { noWeight++; return; }
        const d = w ? Math.ceil(dose * w.kg / perKg * 2 - 1e-9) / 2 : dose;
        doses.set(c.tagId, d);
        perRound += d;
        if (w) kg += w.kg;
    });
    const year = perRound * Math.max(1, Math.round(Number(product.times)) || 1);
    const packs = Number(product.packSize) > 0 ? Math.ceil(year / Number(product.packSize) - 1e-9) : null;
    const cost = packs !== null && Number(product.packPrice) > 0 ? packs * Number(product.packPrice) : null;
    return { animals: animals.length, noWeight, kg, perRound, year, packs, cost, doses };
}

/* ---------- importing: is this row an animal we already have under another tag? ---------- */

function looseTag(tag) {
    return String(tag || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/**
 * The animal in `cattle` that a spreadsheet row most likely is, when its tag is not an exact match:
 * the same tag written differently ("B24 - 18" or "B24-18 ZEN" for B24-18), or the same name with a
 * date of birth that does not disagree. Only a suggestion: the farmer decides.
 */
function findLookalike(row, cattle) {
    const tag = looseTag(row.tagId), other = looseTag(row.otherId);
    const extends_ = (long, short) => short.length >= 3 && long.startsWith(short) && !/\d/.test(long.charAt(short.length));
    const byTag = cattle.find(c => {
        const t = looseTag(c.tagId), o = looseTag(c.otherId);
        return (tag && t && (t === tag || extends_(tag, t) || extends_(t, tag))) || (tag && o === tag) || (other && (t === other || o === other));
    });
    if (byTag) return byTag;
    const name = nameKey(row.name);
    if (!name || looseTag(row.name) === tag) return null;
    const near = (a, b) => !a || !b || Math.abs(recordDaysBetween(a, b)) <= 62;   // "born 11/22" in one list, the exact day in another
    return cattle.find(c => looseTag(c.name) !== looseTag(c.tagId) && nameKey(c.name) === name && near(row.dob, c.dob)) || null;
}

/** A name without what people add after it: "Zen 11/24" and "zen" are both "zen". Under 3 letters is no name. */
function nameKey(name) {
    const key = String(name || '').toLowerCase().split(/\d/)[0].replace(/[^a-z]/g, '');
    return key.length >= 3 ? key : '';
}

/** `keep` with the gaps filled from `drop` (the same animal entered twice), both histories, and a note. Used where there is no database to do it. */
function mergedAnimal(keep, drop, performer) {
    const out = { ...keep };
    const blank = v => v === undefined || v === null || v === '' || v === 0;
    ['name', 'dob', 'dam', 'sire', 'pasture', 'purchaseDate', 'purchasePrice', 'supplier', 'image'].forEach(f => { if (blank(out[f]) && !blank(drop[f])) out[f] = drop[f]; });
    if (out.dam === drop.tagId || out.dam === keep.tagId) out.dam = '';
    if (out.sire === drop.tagId || out.sire === keep.tagId) out.sire = '';
    if (!out.otherId) out.otherId = drop.tagId;
    const today = new Date(), two = n => String(n).padStart(2, '0');
    out.history = [...(keep.history || []), ...(drop.history || []), {
        id: 'merge-' + Date.now(), date: today.getFullYear() + '-' + two(today.getMonth() + 1) + '-' + two(today.getDate()), type: 'General',
        description: 'Merged with ' + drop.tagId + (drop.name ? ' (' + drop.name + ')' : '') + ', the same animal.', performer: performer || ''
    }];
    return out;
}

if (typeof module !== 'undefined') {
    module.exports = { recordDaysBetween, recordAddDays, weightRecords, weightSummary, treatmentRecords, activeWithdrawal, moveEnds, paddockGrazing, grazingLine, attentionItems, priceGroup, estimateValue, calvingRecord, saleHints, doseWeight, doseBudget, findLookalike, nameKey, mergedAnimal };
}
