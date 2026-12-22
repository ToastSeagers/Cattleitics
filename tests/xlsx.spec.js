// Excel files in and out (js/xlsx.js).
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { execFileSync } = require('child_process');

test.beforeEach(async ({ page }) => {
    await page.goto('/');
});

/** Reads bytes in the page. Returns { rows: [[line, ...cells]] } or { error }. */
function read(page, bytes) {
    return page.evaluate(async b64 => {
        try {
            const buf = Uint8Array.from(atob(b64), c => c.charCodeAt(0)).buffer;
            return { rows: (await readXlsx(buf)).map(r => [r.line, ...r]) };
        } catch (e) {
            return { error: e.message };
        }
    }, Buffer.from(bytes).toString('base64'));
}

const write = async (page, rows, options) => Buffer.from(await page.evaluate(async ([r, o]) => {
    const bytes = new Uint8Array(await writeXlsx(r, o).arrayBuffer());
    return btoa(Array.from(bytes, b => String.fromCharCode(b)).join(''));
}, [rows, options]), 'base64');

/** A deflated zip, built here so the reader is not only tested against its own writer. */
function zip(files) {
    const locals = [], central = [];
    let offset = 0;
    for (const [name, text] of Object.entries(files)) {
        const data = zlib.deflateRawSync(Buffer.from(text));
        const head = Buffer.alloc(30), dir = Buffer.alloc(46);
        head.writeUInt32LE(0x04034b50, 0);
        head.writeUInt16LE(8, 8);
        head.writeUInt32LE(data.length, 18);
        head.writeUInt16LE(name.length, 26);
        dir.writeUInt32LE(0x02014b50, 0);
        dir.writeUInt16LE(8, 10);
        dir.writeUInt32LE(data.length, 20);
        dir.writeUInt16LE(name.length, 28);
        dir.writeUInt32LE(offset, 42);
        locals.push(head, Buffer.from(name), data);
        central.push(dir, Buffer.from(name));
        offset += 30 + name.length + data.length;
    }
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(central.length / 2, 10);
    end.writeUInt32LE(offset, 16);
    return Buffer.concat([...locals, ...central, end]);
}

const workbook = (sheet, extra = {}) => zip({
    'xl/workbook.xml': '<workbook xmlns:r="urn:r"><workbookPr date1904="1"/><sheets><sheet name="A" r:id="rId7"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId7" Type="x/worksheet" Target="/xl/worksheets/odd.xml"/></Relationships>',
    'xl/worksheets/odd.xml': `<worksheet><sheetData>${sheet}</sheetData></worksheet>`,
    ...extra
});

test('what is written reads back the same', async ({ page }) => {
    const rows = [
        ['Tag ID', 'Name', 'Notes'],
        ['22-7', 'Bessie', 'says "moo" <loud> & long'],
        ['0012', 'Daisy', 'café, naïve, 🐄\nsecond line _x0041_'],
        ['', '', ''],
        ['T-003', '', 'sparse'],
        [12000, '=1+1', 'bad\u0001char']
    ];
    const got = await read(page, await write(page, rows, { sheetName: 'Herd', widths: [12, 20, 40] }));
    expect(got.rows).toEqual([
        [1, ...rows[0]], [2, ...rows[1]], [3, ...rows[2]], [5, 'T-003', '', 'sparse'], [6, '12000', '=1+1', 'badchar']
    ]);
});

test('reads a file made by openpyxl', async ({ page }) => {
    const got = await read(page, fs.readFileSync(path.join(__dirname, 'fixtures', 'herd.xlsx')));
    expect(got.rows).toEqual([
        [1, 'Tag ID', 'Name', 'Date of Birth', 'Weight', 'Pregnant', 'Bought'],
        [2, 'T-001', 'Bessie', '2021-03-01', '12000', 'TRUE', '2024-12-31'],
        [4, '22-7', 'Daisy & <Co>', '', '450.5', 'FALSE', '2023-07-15']
    ]);
});

test('rich text, inline strings, formulas, errors, gaps and 1904 dates', async ({ page }) => {
    const got = await read(page, workbook(
        '<row r="3"><c r="B3" t="s"><v>0</v></c><c r="D3" t="inlineStr"><is><t>in</t></is></c>' +
        '<c r="E3" t="str"><f>x</f><v>cached</v></c><c r="F3" t="e"><v>#N/A</v></c><c r="G3" s="1"><v>1</v></c><c r="H3"><f>y</f><v>0.1</v></c></row>', {
            'xl/sharedStrings.xml': '<sst><si><r><t>Bes</t></r><r><t>sie</t></r><rPh><t>no</t></rPh></si></sst>',
            'xl/styles.xml': '<styleSheet><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs></styleSheet>'
        }));
    expect(got.rows).toEqual([[3, '', 'Bessie', '', 'in', 'cached', '', '1904-01-02', '0.1']]);
});

test('refuses what it cannot read, in plain words', async ({ page }) => {
    const error = async bytes => (await read(page, bytes)).error;
    const ole = Buffer.from([0xD0, 0xCF, 0x11, 0xE0, 0, 0, 0, 0]);
    expect(await error(Buffer.from('Tag ID,Name\nT-001,Bessie\n'))).toMatch(/not an Excel file/);
    expect(await error(Buffer.alloc(0))).toMatch(/not an Excel file/);
    expect(await error(ole)).toBe('This is an old .xls file. In Excel choose File, Save As, Excel Workbook (.xlsx) and try again.');
    expect(await error(Buffer.concat([ole, Buffer.from('EncryptedPackage', 'utf16le')]))).toMatch(/password/);
    expect(await error(zip({ 'hello.txt': 'hi' }))).toMatch(/not an Excel workbook/);
    expect(await error(workbook('<row>'))).toMatch(/damaged/);
    expect(await error(workbook(' '.repeat(21 * 1024 * 1024)))).toMatch(/far more data/);
    expect(await error(Buffer.alloc(5 * 1024 * 1024 + 1))).toMatch(/over 5 MB/);
});

test('openpyxl opens what is written, with every cell as text', async ({ page }, testInfo) => {
    let hasOpenpyxl = true;
    try { execFileSync('python', ['-c', 'import openpyxl'], { stdio: 'ignore' }); } catch { hasOpenpyxl = false; }
    test.skip(!hasOpenpyxl, 'needs Python with openpyxl');
    const file = testInfo.outputPath('written.xlsx');
    fs.writeFileSync(file, await write(page, [['Tag ID', 'Born'], ['22-7', '2024-01-05']], { sheetName: 'Herd' }));
    const out = execFileSync('python', ['-c', [
        'import sys, json, openpyxl',
        'ws = openpyxl.load_workbook(sys.argv[1]).active',
        'print(json.dumps([ws.title, ws.freeze_panes, ws["A1"].font.b, ws.column_dimensions["A"].number_format,',
        '    [[c.value, c.data_type, c.number_format] for r in ws.iter_rows() for c in r]]))'
    ].join('\n'), file]);
    expect(JSON.parse(out)).toEqual(['Herd', 'A2', true, '@',
        ['Tag ID', 'Born', '22-7', '2024-01-05'].map(v => [v, 's', '@'])]);
});
