/**
 * Cattleitics - Local Native Server (server.js)
 * Zero-dependency Node.js HTTP server for personal use on one computer.
 * Handles static file serving, REST API routing, and bi-directional Excel CSV synchronization.
 * Includes dynamic farm paddock layouts configuration storage.
 *
 * Security: listens on 127.0.0.1 only, sends no CORS headers (same-origin use only),
 * rejects cross-origin and non-JSON POSTs, caps request bodies, and serves only an
 * allow-list of static paths (never .git, data/ or server.js).
 */

const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 3000;
const HOST = '127.0.0.1';
const MAX_BODY_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_ORIGINS = new Set([`http://localhost:${PORT}`, `http://127.0.0.1:${PORT}`]);
// Static allow-list: exact files and top-level folders that may be served
const STATIC_FILES = new Set(['index.html', 'README.md', 'favicon.ico', 'favicon.png', 'favicon.svg', 'sw.js', 'manifest.webmanifest']);
const STATIC_DIRS = new Set(['css', 'js', 'assets', 'help', 'vendor']);
// DATA_DIR can point somewhere else, so the automatic tests never touch the real files
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(__dirname, 'data');
const CATTLE_JSON = path.join(DATA_DIR, 'cattle.json');
const CATTLE_CSV = path.join(DATA_DIR, 'cattle.csv');
const TASKS_JSON = path.join(DATA_DIR, 'tasks.json');
const SETTINGS_JSON = path.join(DATA_DIR, 'settings.json');
const PADDOCKS_JSON = path.join(DATA_DIR, 'paddocks.json');

// Ensure data directory exists
if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DEFAULT_PADDOCKS = [
    {id:'house_paddock',name:'House Paddock',size:'5ha',type:'Sweetveld',category:'Homestead',description:'Close to the homestead, ideal for maternity and young calves.',coordinates:[[-28.5980,27.2010],[-28.5980,27.2030],[-28.5990,27.2030],[-28.5990,27.2010]]},
    {id:'river_field',name:'River Field',size:'12ha',type:'Sourveld/Sweetveld mix',category:'Riverine',description:'Grass near the stream with good water access.',coordinates:[[-28.5990,27.2010],[-28.5990,27.2030],[-28.6005,27.2030],[-28.6005,27.2010]]},
    {id:'ridge_pasture',name:'Ridge Pasture',size:'18ha',type:'Rocky sweetveld',category:'Ridge',description:'Higher ground with good drainage, used for general grazing.',coordinates:[[-28.5970,27.2030],[-28.5970,27.2055],[-28.5995,27.2055],[-28.5995,27.2030]]},
    {id:'slope_paddock',name:'Slope Paddock',size:'8ha',type:'Wooded grass pasture',category:'Wooded',description:'Shaded areas, useful during hot summer afternoons.',coordinates:[[-28.5995,27.2030],[-28.5995,27.2055],[-28.6015,27.2055],[-28.6015,27.2030]]}
];

// Seed default paddocks on server startup if not present
if (!fs.existsSync(PADDOCKS_JSON)) {
    fs.writeFileSync(PADDOCKS_JSON, JSON.stringify(DEFAULT_PADDOCKS, null, 2), 'utf8');
}

// MIME Types lookup
const MIME_TYPES = {
    '.html': 'text/html',
    '.css': 'text/css',
    '.js': 'text/javascript',
    '.json': 'application/json',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.webp': 'image/webp',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.ico': 'image/x-icon',
    '.webmanifest': 'application/manifest+json',
    '.woff2': 'font/woff2',
    '.ttf': 'font/ttf',
    '.csv': 'text/csv',
    '.md': 'text/markdown'
};

function sendJSON(res, status, obj) {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(obj));
}

/**
 * Reads a request body with a size cap. Replies 413 and stops if it is too big.
 */
function readBody(req, res, callback) {
    let body = '';
    let size = 0;
    let aborted = false;
    req.on('data', chunk => {
        if (aborted) return;
        size += chunk.length;
        if (size > MAX_BODY_BYTES) {
            aborted = true;
            res.writeHead(413, { 'Content-Type': 'application/json', 'Connection': 'close' });
            res.end(JSON.stringify({ error: 'Request body too large' }));
            return;
        }
        body += chunk.toString();
    });
    req.on('end', () => { if (!aborted) callback(body); });
}

const server = http.createServer((req, res) => {
    let pathname;
    try {
        pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
        if (pathname.includes('\0')) throw new Error('Null byte in path'); // fs throws on these
    } catch (e) {
        res.writeHead(400, { 'Content-Type': 'text/plain' });
        res.end('Bad request');
        return;
    }

    // No CORS headers are sent: the app is served from this same origin, so other
    // websites must not be able to read the herd data.
    res.setHeader('X-Content-Type-Options', 'nosniff');
    // Nor may they show the app in a frame and trick someone into clicking in it.
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Content-Security-Policy', "frame-ancestors 'none'");

    // Another website can point its own name at this computer; the Host header then gives it away.
    if (!ALLOWED_ORIGINS.has('http://' + String(req.headers.host).toLowerCase())) {
        return sendJSON(res, 403, { error: 'Unknown host' });
    }

    if (req.method === 'OPTIONS') {
        res.writeHead(405, { 'Allow': 'GET, POST' });
        res.end();
        return;
    }

    // Guard every POST: same-origin only, and JSON only (except the body-less shutdown call)
    if (req.method === 'POST') {
        const origin = req.headers.origin;
        if (origin !== undefined && !ALLOWED_ORIGINS.has(origin)) {
            return sendJSON(res, 403, { error: 'Cross-origin request refused' });
        }
        if (origin === undefined && req.headers.referer) {
            let refOrigin = '';
            try { refOrigin = new URL(req.headers.referer).origin; } catch (e) { /* ignore */ }
            if (!ALLOWED_ORIGINS.has(refOrigin)) {
                return sendJSON(res, 403, { error: 'Cross-origin request refused' });
            }
        }
        // /api/shutdown takes no body, so it is exempt from the JSON check
        // (a cross-site page cannot get past the Origin check above in a browser).
        if (pathname !== '/api/shutdown') {
            const ct = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
            if (ct !== 'application/json') {
                return sendJSON(res, 415, { error: 'Content-Type must be application/json' });
            }
        }
    }

    // ==================== API ROUTING ====================
    
    // 1. GET /api/data - Fetches cattle data, checking for Excel CSV updates
    if (pathname === '/api/data' && req.method === 'GET') {
        try {
            const data = syncCattleDatabase();
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(data));
        } catch (err) {
            console.error("API error reading cattle:", err);
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: "Failed to read cattle database" }));
        }
        return;
    }

    // 2. POST /api/save - Saves updated cattle list and regenerates CSV spreadsheet
    if (pathname === '/api/save' && req.method === 'POST') {
        readBody(req, res, (body) => {
            try {
                const cattleList = JSON.parse(body);
                saveCattleDatabase(cattleList);
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: true, count: cattleList.length }));
            } catch (err) {
                console.error("API error saving cattle:", err);
                res.writeHead(500, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: "Failed to save cattle data" }));
            }
        });
        return;
    }

    // 3. GET /api/tasks - Fetches task records
    if (pathname === '/api/tasks' && req.method === 'GET') {
        try {
            let tasks = [];
            if (fs.existsSync(TASKS_JSON)) {
                tasks = JSON.parse(fs.readFileSync(TASKS_JSON, 'utf8'));
            }
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(tasks));
        } catch (err) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: "Failed to read tasks" }));
        }
        return;
    }

    // 4. POST /api/tasks - Saves task list
    if (pathname === '/api/tasks' && req.method === 'POST') {
        readBody(req, res, (body) => {
            try {
                const tasks = JSON.parse(body);
                fs.writeFileSync(TASKS_JSON, JSON.stringify(tasks, null, 2), 'utf8');
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: true }));
            } catch (err) {
                res.writeHead(500, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: "Failed to save tasks" }));
            }
        });
        return;
    }

    // 5. GET /api/settings - Fetches farm settings
    if (pathname === '/api/settings' && req.method === 'GET') {
        try {
            let settings = {};
            if (fs.existsSync(SETTINGS_JSON)) {
                settings = JSON.parse(fs.readFileSync(SETTINGS_JSON, 'utf8'));
            }
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(settings));
        } catch (err) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: "Failed to read settings" }));
        }
        return;
    }

    // 6. POST /api/settings - Saves settings key-value
    if (pathname === '/api/settings' && req.method === 'POST') {
        readBody(req, res, (body) => {
            try {
                const payload = JSON.parse(body);
                let currentSettings = {};
                if (fs.existsSync(SETTINGS_JSON)) {
                    currentSettings = JSON.parse(fs.readFileSync(SETTINGS_JSON, 'utf8'));
                }
                currentSettings[payload.key] = payload.value;
                fs.writeFileSync(SETTINGS_JSON, JSON.stringify(currentSettings, null, 2), 'utf8');
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: true }));
            } catch (err) {
                res.writeHead(500, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: "Failed to save settings" }));
            }
        });
        return;
    }

    // 7. GET /api/paddocks - Fetches pastures
    if (pathname === '/api/paddocks' && req.method === 'GET') {
        try {
            let paddocks = DEFAULT_PADDOCKS;
            if (fs.existsSync(PADDOCKS_JSON)) {
                paddocks = JSON.parse(fs.readFileSync(PADDOCKS_JSON, 'utf8'));
            }
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(paddocks));
        } catch (err) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: "Failed to read paddocks" }));
        }
        return;
    }

    // 8. POST /api/paddocks - Saves pastures
    if (pathname === '/api/paddocks' && req.method === 'POST') {
        readBody(req, res, (body) => {
            try {
                const paddocks = JSON.parse(body);
                fs.writeFileSync(PADDOCKS_JSON, JSON.stringify(paddocks, null, 2), 'utf8');
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: true }));
            } catch (err) {
                res.writeHead(500, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: "Failed to save paddocks" }));
            }
        });
        return;
    }

    // 9. POST /api/shutdown - Synchronizes, saves database files, and terminates server process
    if (pathname === '/api/shutdown' && req.method === 'POST') {
        try {
            console.log("=======================================================");
            console.log("  SHUTDOWN REQUESTED: Saving and securing database...");
            
            // Sync database files physically
            const data = syncCattleDatabase();
            
            console.log(`  Synchronized ${data.length} stock profiles to cattle.json and cattle.csv.`);
            console.log("  Terminating Cattleitics Node server process...");
            console.log("=======================================================");
            
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: true, message: "Server shutting down." }));
            
            // Delay exit slightly to allow response to reach the browser cleanly
            setTimeout(() => {
                process.exit(0);
            }, 500);
        } catch (err) {
            console.error("Shutdown error:", err);
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: "Failed to shutdown cleanly" }));
        }
        return;
    }

    // ==================== STATIC FILE SERVING ====================
    
    // Only GET/HEAD for static files
    if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405, { 'Allow': 'GET, HEAD' });
        res.end();
        return;
    }

    if (pathname.endsWith('/')) pathname += 'index.html';

    // Allow-list: index.html, a favicon, and files under css/, js/ and assets/ only
    const relPath = path.normalize(pathname.replace(/^\/+/, ''));
    const parts = relPath.split(path.sep);
    const allowed = !relPath.startsWith('..') && !path.isAbsolute(relPath) &&
        ((parts.length === 1 && STATIC_FILES.has(parts[0])) || (parts.length > 1 && STATIC_DIRS.has(parts[0])));
    const filePath = path.join(__dirname, relPath);
    if (!allowed || path.relative(__dirname, filePath).startsWith('..')) {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('File not found');
        return;
    }

    fs.stat(filePath, (err, stats) => {
        if (err || !stats.isFile()) {
            res.writeHead(404, { 'Content-Type': 'text/plain' });
            res.end("File not found");
            return;
        }

        const ext = path.extname(filePath).toLowerCase();
        const contentType = MIME_TYPES[ext] || 'application/octet-stream';

        res.writeHead(200, { 'Content-Type': contentType });
        const stream = fs.createReadStream(filePath);
        stream.pipe(res);
    });
});

/**
 * Smart synchronization: Merges Excel CSV changes back into JSON if CSV is newer.
 */
function syncCattleDatabase() {
    let jsonCattle = [];
    if (fs.existsSync(CATTLE_JSON)) {
        try {
            jsonCattle = JSON.parse(fs.readFileSync(CATTLE_JSON, 'utf8'));
        } catch (e) {
            console.error("Malformed cattle.json file, reloading blank list.");
        }
    }

    // If CSV does not exist, write it immediately from the JSON list
    if (!fs.existsSync(CATTLE_CSV)) {
        if (jsonCattle.length > 0) {
            writeCSVSpreadsheet(jsonCattle);
        }
        return jsonCattle;
    }

    // Check modification times
    const jsonMtime = fs.existsSync(CATTLE_JSON) ? fs.statSync(CATTLE_JSON).mtimeMs : 0;
    const csvMtime = fs.statSync(CATTLE_CSV).mtimeMs;

    // If CSV is newer than JSON (user edited it in Excel!), merge the spreadsheet edits
    if (csvMtime > jsonMtime + 2000) { // Add small 2s buffer
        console.log("DETECTED: cattle.csv spreadsheet has been updated more recently than app records. Synchronizing Excel changes...");
        const csvCattle = parseCSVSpreadsheet();
        
        if (csvCattle.length > 0) {
            const mergedList = mergeCattleData(jsonCattle, csvCattle);
            // Save back to JSON and keep them locked
            fs.writeFileSync(CATTLE_JSON, JSON.stringify(mergedList, null, 2), 'utf8');
            // Update CSV timestamp so we don't trigger recursive loads
            fs.utimesSync(CATTLE_CSV, new Date(), new Date());
            return mergedList;
        }
    }

    return jsonCattle;
}

/**
 * Saves cattle list in JSON and exports the updated Excel CSV file.
 */
function saveCattleDatabase(cattleList) {
    fs.writeFileSync(CATTLE_JSON, JSON.stringify(cattleList, null, 2), 'utf8');
    writeCSVSpreadsheet(cattleList);
}

/**
 * Merges spreadsheets edits into core cattle database.
 */
function mergeCattleData(originalList, csvList) {
    const originalMap = new Map(originalList.map(c => [c.tagId, c]));
    
    const merged = csvList.map(csvCow => {
        const orig = originalMap.get(csvCow.tagId);
        
        if (orig) {
            return {
                ...orig,
                name: csvCow.name,
                breed: csvCow.breed,
                gender: csvCow.gender,
                dob: csvCow.dob,
                status: csvCow.status,
                pasture: csvCow.pasture,
                pregnant: csvCow.pregnant,
                expectedCalvingDate: csvCow.expectedCalvingDate,
                inseminationMethod: csvCow.inseminationMethod,
                dam: csvCow.dam,
                sire: csvCow.sire,
                purchaseDate: csvCow.purchaseDate,
                purchasePrice: csvCow.purchasePrice,
                supplier: csvCow.supplier,
                saleDate: csvCow.saleDate,
                salePrice: csvCow.salePrice,
                buyer: csvCow.buyer
            };
        } else {
            return {
                ...csvCow,
                image: null,
                history: [
                    { id: Date.now(), date: new Date().toISOString().split('T')[0], type: 'General', description: 'Cattle profile registered directly via Excel CSV editor.', performer: 'System' }
                ]
            };
        }
    });

    const csvTags = new Set(csvList.map(c => c.tagId));
    originalList.forEach(orig => {
        if (!csvTags.has(orig.tagId)) {
            merged.push(orig);
        }
    });

    return merged;
}

/**
 * Regenerates the physical CSV spreadsheet inside `./data/cattle.csv`.
 */
function writeCSVSpreadsheet(cattleList) {
    const headers = [
        'Tag ID', 'Name', 'Breed', 'Gender', 'Date of Birth', 'Status', 'Current Pasture', 
        'Is Pregnant (TRUE/FALSE)', 'Expected Calving Date', 'Insemination Method', 
        'Dam Tag', 'Sire Tag', 'Purchase Date', 'Purchase Price (ZAR)', 'Supplier',
        'Sale Date', 'Sale Price (ZAR)', 'Buyer'
    ];

    let content = headers.join(',') + '\r\n';

    cattleList.forEach(c => {
        const row = [
            escapeCSV(c.tagId),
            escapeCSV(c.name || ''),
            escapeCSV(c.breed),
            escapeCSV(c.gender),
            escapeCSV(c.dob),
            escapeCSV(c.status),
            escapeCSV(c.pasture),
            c.pregnant ? 'TRUE' : 'FALSE',
            escapeCSV(c.expectedCalvingDate || ''),
            escapeCSV(c.inseminationMethod || ''),
            escapeCSV(c.dam || ''),
            escapeCSV(c.sire || ''),
            escapeCSV(c.purchaseDate || ''),
            Number(c.purchasePrice) || 0,
            escapeCSV(c.supplier || ''),
            escapeCSV(c.saleDate || ''),
            Number(c.salePrice) || '',
            escapeCSV(c.buyer || '')
        ];
        content += row.join(',') + '\r\n';
    });

    fs.writeFileSync(CATTLE_CSV, content, 'utf8');
}

/**
 * Parses the physical CSV spreadsheet inside `./data/cattle.csv`.
 */
function parseCSVSpreadsheet() {
    const results = [];
    if (!fs.existsSync(CATTLE_CSV)) return results;

    const content = fs.readFileSync(CATTLE_CSV, 'utf8');
    const lines = content.split(/\r?\n/);
    
    if (lines.length < 2) return results;

    for (let i = 1; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line) continue;

        const cols = parseCSVRow(line).map(v => v.replace(/^'(?=[=+\-@\t\r])/, '')); // undo the formula guard
        if (cols.length < 6) continue;

        const tagId = cols[0].toUpperCase().trim();
        if (!tagId) continue;

        results.push({
            tagId: tagId,
            name: cols[1] || '',
            breed: cols[2] || 'Nguni',
            gender: cols[3] || 'Cow',
            dob: cols[4] || '',
            status: cols[5] || 'Active',
            pasture: cols[6] || 'house_paddock',
            pregnant: cols[7] ? cols[7].toUpperCase() === 'TRUE' : false,
            expectedCalvingDate: cols[8] || null,
            inseminationMethod: cols[9] || null,
            dam: cols[10] || '',
            sire: cols[11] || '',
            purchaseDate: cols[12] || null,
            purchasePrice: Number(cols[13]) || 0,
            supplier: cols[14] || null,
            saleDate: cols[15] || null,
            salePrice: cols[16] ? Number(cols[16]) : null,
            buyer: cols[17] || null
        });
    }

    return results;
}

/**
 * Helper to escape CSV columns.
 */
function escapeCSV(val) {
    if (val === null || val === undefined) return '';
    let str = String(val);
    // A cell starting with = + - or @ would run as a formula in Excel: prefix an apostrophe (as js/app.js does).
    if (/^[=+\-@\t\r]/.test(str) && !/^-?\d+(\.\d+)?$/.test(str)) str = "'" + str;
    if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
        str = str.replace(/"/g, '""');
        return `"${str}"`;
    }
    return str;
}

/**
 * Robust CSV parser that handles quotes and nested commas correctly.
 */
function parseCSVRow(text) {
    let p = '', c = '', r = [];
    let q = false;
    for (let i = 0; i < text.length; i++) {
        c = text[i];
        if (c === '"') {
            q = !q;
        } else if (c === ',' && !q) {
            r.push(p);
            p = '';
        } else {
            p += c;
        }
    }
    r.push(p);
    return r;
}

// Start Server
server.listen(PORT, HOST, () => {
    console.log(`=======================================================`);
    console.log(`  Cattleitics Node server running locally!`);
    console.log(`  Access the app at: http://${HOST}:${PORT}`);
    console.log(`  Database files are secured in: ./data/`);
    console.log(`  - Excel Spreadsheet: ./data/cattle.csv`);
    console.log(`  - Raw Database: ./data/cattle.json`);
    console.log(`  - Farm Pastures: ./data/paddocks.json`);
    console.log(`=======================================================`);
});
