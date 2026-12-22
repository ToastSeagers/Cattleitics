/*
 * ==================== EXCEL (.xlsx) FILES ====================
 * readXlsx gives the first worksheet in the same shape as parseCSV: rows of strings,
 * each with its spreadsheet row number in `line`. writeXlsx makes a one-sheet, all-text
 * workbook. An .xlsx is a zip of XML files, so no library is needed.
 */

const XLSX_MAX_FILE = 5 * 1024 * 1024;
const XLSX_MAX_ENTRY = 20 * 1024 * 1024;
const XLSX_MAX_CELLS = 2000000; // a few far-right cells on many rows would otherwise fill memory with ''
const XLSX_DAMAGED = 'This Excel file is damaged and could not be read. Open it in Excel, save it again and retry.';
const XLSX_PASSWORD = 'This workbook is protected with a password. Remove the password in Excel, save and try again.';

/* ---------- reading ---------- */

function xlsxZipEntries(bytes) {
    if (bytes[0] === 0xD0 && bytes[1] === 0xCF && bytes[2] === 0x11 && bytes[3] === 0xE0) {
        // Excel wraps a password-protected .xlsx in the same container as .xls; the stream name tells them apart.
        let ascii = '';
        for (let i = 0; i < bytes.length; i++) if (bytes[i]) ascii += String.fromCharCode(bytes[i]);
        throw new Error(ascii.includes('EncryptedPackage') ? XLSX_PASSWORD
            : 'This is an old .xls file. In Excel choose File, Save As, Excel Workbook (.xlsx) and try again.');
    }
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let end = bytes.length - 22;
    while (end >= 0 && end > bytes.length - 65558 && view.getUint32(end, true) !== 0x06054b50) end--;
    if (bytes[0] !== 0x50 || bytes[1] !== 0x4B || end < 0 || view.getUint32(end, true) !== 0x06054b50) {
        throw new Error('This is not an Excel file. Choose a file ending in .xlsx.');
    }
    const entries = new Map();
    try {
        let at = view.getUint32(end + 16, true);
        for (let i = view.getUint16(end + 10, true); i > 0; i--) {
            if (view.getUint32(at, true) !== 0x02014b50) throw new Error();
            const nameLength = view.getUint16(at + 28, true);
            const local = view.getUint32(at + 42, true);
            const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
            entries.set(new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength)), {
                encrypted: view.getUint16(at + 8, true) & 1,
                method: view.getUint16(at + 10, true),
                data: bytes.subarray(start, start + view.getUint32(at + 20, true))
            });
            at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
        }
    } catch (e) {
        throw new Error(XLSX_DAMAGED);
    }
    return entries;
}

async function xlsxInflate(data) {
    let stream;
    try {
        stream = new DecompressionStream('deflate-raw');
    } catch (e) {
        throw new Error('This browser is too old to open Excel files. Update it, or save the sheet as CSV.');
    }
    const reader = new Blob([data]).stream().pipeThrough(stream).getReader();
    const chunks = [];
    let size = 0;
    for (;;) {
        let part;
        try { part = await reader.read(); } catch (e) { throw new Error(XLSX_DAMAGED); }
        if (part.done) break;
        size += part.value.length;
        if (size > XLSX_MAX_ENTRY) {
            reader.cancel().catch(() => {});
            throw new Error('This file unpacks to far more data than a herd list should, so it was not opened.');
        }
        chunks.push(part.value);
    }
    return new Uint8Array(await new Blob(chunks).arrayBuffer());
}

/** The parsed XML of one file in the zip, or null when it is not there. */
async function xlsxXml(entries, name) {
    const entry = entries.get(name);
    if (!entry) return null;
    if (entry.encrypted) throw new Error(XLSX_PASSWORD);
    if (entry.method !== 0 && entry.method !== 8) throw new Error(XLSX_DAMAGED);
    if (entry.data.length > XLSX_MAX_ENTRY) throw new Error(XLSX_DAMAGED);
    const bytes = entry.method === 8 ? await xlsxInflate(entry.data) : entry.data;
    const doc = new DOMParser().parseFromString(new TextDecoder().decode(bytes), 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error(XLSX_DAMAGED);
    return doc;
}

// '*' namespace: some programs prefix every tag (<x:row>).
const xlsxTags = (node, name) => node ? Array.from(node.getElementsByTagNameNS('*', name)) : [];

// Excel stores characters XML cannot hold as _x000D_.
const xlsxUnescape = s => s.replace(/_x([0-9A-Fa-f]{4})_/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));

/** Text of a shared or inline string: every run, without the phonetic guide. */
function xlsxText(node) {
    return xlsxUnescape(xlsxTags(node, 't').filter(t => t.parentNode.localName !== 'rPh').map(t => t.textContent).join(''));
}

/** For each cell style, whether it displays a date. */
function xlsxDateStyles(styles) {
    const custom = new Map(xlsxTags(styles, 'numFmt').map(f => [Number(f.getAttribute('numFmtId')), f.getAttribute('formatCode') || '']));
    return xlsxTags(xlsxTags(styles, 'cellXfs')[0], 'xf').map(xf => {
        const id = Number(xf.getAttribute('numFmtId'));
        if (custom.has(id)) return /[dmy]/i.test(custom.get(id).replace(/"[^"]*"|\[[^\]]*\]|[\\_*]./g, ''));
        return (id >= 14 && id <= 22) || (id >= 27 && id <= 36) || (id >= 45 && id <= 47) || (id >= 50 && id <= 58);
    });
}

function xlsxNumber(raw, isDate, date1904) {
    const n = Number(raw);
    if (raw.trim() === '' || !Number.isFinite(n)) return raw;
    // Below 1 is a time of day, not a date.
    if (isDate && n >= 1 && n < 2958466) {
        // 1900 system: Excel counts a 29 February 1900 that never happened.
        const epoch = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, n < 60 ? 31 : 30);
        return new Date(epoch + Math.floor(n) * 86400000).toISOString().slice(0, 10);
    }
    return String(Number(n.toPrecision(15))); // 15 digits is what Excel shows; drops float noise
}

async function readXlsx(arrayBuffer) {
    if (arrayBuffer.byteLength > XLSX_MAX_FILE) throw new Error('This file is over 5 MB. Keep only the herd list sheet and try again.');
    const entries = xlsxZipEntries(new Uint8Array(arrayBuffer));
    if (entries.has('EncryptedPackage')) throw new Error(XLSX_PASSWORD);

    const notWorkbook = 'This file is not an Excel workbook. In Excel choose File, Save As, Excel Workbook (.xlsx) and try again.';
    const workbook = await xlsxXml(entries, 'xl/workbook.xml');
    const rels = await xlsxXml(entries, 'xl/_rels/workbook.xml.rels');
    if (!workbook || !rels) throw new Error(notWorkbook);
    const targets = new Map(xlsxTags(rels, 'Relationship').map(r => [r.getAttribute('Id'), r]));
    const rel = xlsxTags(workbook, 'sheet')
        .map(s => targets.get((Array.from(s.attributes).find(a => a.localName === 'id' && a.prefix) || {}).value))
        .find(r => r && /\/worksheet$/.test(r.getAttribute('Type'))); // a chart tab can come first
    if (!rel) throw new Error(notWorkbook);
    const target = rel.getAttribute('Target');
    const path = new URL(target, 'http://zip/xl/').pathname.slice(1);
    const sheet = await xlsxXml(entries, decodeURIComponent(path));
    if (!sheet) throw new Error(XLSX_DAMAGED);

    const shared = xlsxTags(await xlsxXml(entries, 'xl/sharedStrings.xml'), 'si').map(xlsxText);
    const dateStyles = xlsxDateStyles(await xlsxXml(entries, 'xl/styles.xml'));
    const pr = xlsxTags(workbook, 'workbookPr')[0];
    const date1904 = !!pr && ['1', 'true'].includes(pr.getAttribute('date1904'));

    const rows = [];
    let line = 0, cells = 0;
    for (const rowNode of xlsxTags(sheet, 'row')) {
        line = Number(rowNode.getAttribute('r')) || line + 1;
        const row = [];
        let col = -1;
        for (const c of xlsxTags(rowNode, 'c')) {
            const letters = /^[A-Z]{1,3}/.exec(c.getAttribute('r') || '');
            col = letters ? [...letters[0]].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1 : col + 1;
            if (col > 16383) throw new Error(XLSX_DAMAGED);
            const type = c.getAttribute('t') || 'n';
            const v = xlsxTags(c, 'v')[0];
            const raw = v ? v.textContent : '';
            let value = '';
            if (type === 'inlineStr') value = xlsxText(xlsxTags(c, 'is')[0]);
            else if (!v || type === 'e') value = '';
            else if (type === 's') value = shared[Number(raw)] || '';
            else if (type === 'str') value = xlsxUnescape(raw);
            else if (type === 'b') value = raw === '1' ? 'TRUE' : 'FALSE';
            else if (type === 'd') value = raw.slice(0, 10);
            else value = xlsxNumber(raw, dateStyles[Number(c.getAttribute('s') || 0)], date1904);
            if (value === '') continue;
            while (row.length < col) { row.push(''); cells++; }
            row[col] = value;
            cells++;
            if (cells > XLSX_MAX_CELLS) throw new Error('This sheet has too many cells. Keep only the herd list and try again.');
        }
        if (row.some(c => c.trim() !== '')) { row.line = line; rows.push(row); }
    }
    return rows;
}

/* ---------- writing ---------- */

function xlsxCrc32(bytes) {
    let crc = -1;
    for (const b of bytes) {
        crc ^= b;
        for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (0xEDB88320 & -(crc & 1));
    }
    return (crc ^ -1) >>> 0;
}

/** A stored (uncompressed) zip of [name, text] pairs. */
function xlsxZip(files) {
    const u16 = n => [n & 255, (n >>> 8) & 255];
    const u32 = n => [...u16(n), ...u16(n >>> 16)];
    const parts = [], central = [];
    let offset = 0;
    for (const [name, text] of files) {
        const nameBytes = new TextEncoder().encode(name);
        const data = new TextEncoder().encode(text);
        // version, flags (UTF-8), method, time, date (1980-01-01), crc, sizes, name and extra lengths
        const common = [...u16(20), ...u16(0x800), ...u16(0), ...u16(0), ...u16(0x21),
            ...u32(xlsxCrc32(data)), ...u32(data.length), ...u32(data.length), ...u16(nameBytes.length), ...u16(0)];
        central.push(new Uint8Array([...u32(0x02014b50), ...u16(20), ...common, ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(offset)]), nameBytes);
        parts.push(new Uint8Array([...u32(0x04034b50), ...common]), nameBytes, data);
        offset += 30 + nameBytes.length + data.length;
    }
    const size = central.reduce((n, p) => n + p.length, 0);
    const end = new Uint8Array([...u32(0x06054b50), ...u32(0), ...u16(files.length), ...u16(files.length), ...u32(size), ...u32(offset), ...u16(0)]);
    return new Blob([...parts, ...central, end], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

function xlsxEscape(value) {
    return String(value)
        .replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
        .replace(/_(?=x[0-9A-Fa-f]{4}_)/g, '_x005F_') // so literal "_x0041_" is not decoded as "A"
        .replace(/[&<>"\r]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\r': '&#13;' }[c]));
}

function xlsxColumnName(i) {
    return (i >= 26 ? xlsxColumnName(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + i % 26);
}

function writeXlsx(rows, options = {}) {
    const widths = options.widths || [];
    const columns = Math.max(1, widths.length, ...rows.map(r => r.length));
    const sheetName = String(options.sheetName || '').replace(/[[\]:*?/\\]/g, ' ').slice(0, 31).replace(/^'+|'+$/g, '') || 'Sheet1';

    // Style 1 is text, style 2 bold text. Columns carry style 1 so new typing stays text ("22-7" is not a date).
    const cols = Array.from({ length: columns }, (_, i) =>
        `<col min="${i + 1}" max="${i + 1}" width="${Number(widths[i]) || 14}" style="1" customWidth="1"/>`).join('');
    const data = rows.map((row, r) => `<row r="${r + 1}">` + Array.from({ length: columns }, (_, c) => {
        const value = row[c] === undefined || row[c] === null ? '' : String(row[c]).slice(0, 32767); // Excel's cell limit
        const open = `<c r="${xlsxColumnName(c)}${r + 1}" s="${r === 0 ? 2 : 1}"`;
        return value === '' ? open + '/>' : `${open} t="inlineStr"><is><t xml:space="preserve">${xlsxEscape(value)}</t></is></c>`;
    }).join('') + '</row>').join('');

    const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
    const office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    const pack = 'http://schemas.openxmlformats.org/package/2006';
    const mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
    return xlsxZip([
        ['[Content_Types].xml', `${head}<Types xmlns="${pack}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${mime}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${mime}.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${mime}.styles+xml"/></Types>`],
        ['_rels/.rels', `${head}<Relationships xmlns="${pack}/relationships"><Relationship Id="rId1" Type="${office}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
        ['xl/workbook.xml', `${head}<workbook xmlns="${main}" xmlns:r="${office}"><bookViews><workbookView/></bookViews><sheets><sheet name="${xlsxEscape(sheetName)}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
        ['xl/_rels/workbook.xml.rels', `${head}<Relationships xmlns="${pack}/relationships"><Relationship Id="rId1" Type="${office}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${office}/styles" Target="styles.xml"/></Relationships>`],
        ['xl/styles.xml', `${head}<styleSheet xmlns="${main}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="49" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
        ['xl/worksheets/sheet1.xml', `${head}<worksheet xmlns="${main}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${cols}</cols><sheetData>${data}</sheetData></worksheet>`]
    ]);
}
