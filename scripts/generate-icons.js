/**
 * Generates the app icons with no dependencies (PNG written with Node's zlib).
 *   node scripts/generate-icons.js
 * Writes assets/icons/{icon-192,icon-512,icon-maskable-512,apple-touch-icon}.png,
 * assets/icons/icon.svg and favicon.ico (a 48x48 PNG inside an ICO file).
 * The mark is "CT" in dark green on the gold to emerald gradient used by the logo in index.html.
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const GOLD = [212, 175, 55];
const EMERALD = [45, 106, 79];
const DARK = [8, 28, 21];

// Mark geometry in a 512 x 512 design space
const C = { cx: 180, cy: 256, r1: 60, r2: 100, gap: 40 };   // C: ring with an opening on the right
const T = { barX0: 290, barX1: 440, barY0: 156, barY1: 204, stemX0: 342, stemX1: 388, stemY1: 356 };

function inMark(x, y) {
    const dx = x - C.cx, dy = y - C.cy;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d >= C.r1 && d <= C.r2) {
        const ang = Math.abs(Math.atan2(dy, dx)) * 180 / Math.PI;
        if (ang > C.gap) return true;
    }
    if (x >= T.barX0 && x <= T.barX1 && y >= T.barY0 && y <= T.barY1) return true;
    if (x >= T.stemX0 && x <= T.stemX1 && y >= T.barY0 && y <= T.stemY1) return true;
    return false;
}

function inRoundRect(x, y, size, rad) {
    if (x < 0 || y < 0 || x > size || y > size) return false;
    const cx = Math.min(Math.max(x, rad), size - rad);
    const cy = Math.min(Math.max(y, rad), size - rad);
    const dx = x - cx, dy = y - cy;
    return dx * dx + dy * dy <= rad * rad;
}

// opts: { maskable } maskable = full-bleed background, mark shrunk into the safe zone
function pixel(px, py, size, opts) {
    const u = (px / size) * 512, v = (py / size) * 512;
    const scale = opts.maskable ? 0.68 : 1;
    const mx = (u - 256) / scale + 256, my = (v - 256) / scale + 256;
    if (!opts.maskable && !inRoundRect(u, v, 512, 112)) return [0, 0, 0, 0];
    if (inMark(mx, my)) return [DARK[0], DARK[1], DARK[2], 255];
    const t = Math.min(1, Math.max(0, (u + v) / 1024));
    const bg = [0, 1, 2].map(i => Math.round(GOLD[i] + (EMERALD[i] - GOLD[i]) * t * 0.9));
    return [bg[0], bg[1], bg[2], 255];
}

function render(size, opts) {
    const SS = 3; // 3 x 3 supersampling for smooth edges
    const raw = Buffer.alloc((size * 4 + 1) * size);
    for (let y = 0; y < size; y++) {
        raw[y * (size * 4 + 1)] = 0;
        for (let x = 0; x < size; x++) {
            let r = 0, g = 0, b = 0, a = 0;
            for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
                const p = pixel(x + (sx + 0.5) / SS, y + (sy + 0.5) / SS, size, opts);
                r += p[0] * p[3]; g += p[1] * p[3]; b += p[2] * p[3]; a += p[3];
            }
            const o = y * (size * 4 + 1) + 1 + x * 4;
            if (a > 0) { raw[o] = Math.round(r / a); raw[o + 1] = Math.round(g / a); raw[o + 2] = Math.round(b / a); }
            raw[o + 3] = Math.round(a / (SS * SS));
        }
    }
    return raw;
}

const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
    return t;
})();
function crc32(buf) {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
}
function png(size, opts) {
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
    ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
    return Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        chunk('IHDR', ihdr),
        chunk('IDAT', zlib.deflateSync(render(size, opts), { level: 9 })),
        chunk('IEND', Buffer.alloc(0))
    ]);
}
function ico(pngBuf, size) {
    const head = Buffer.alloc(22);
    head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(1, 4);
    head[6] = size; head[7] = size; head.writeUInt16LE(1, 10); head.writeUInt16LE(32, 12);
    head.writeUInt32LE(pngBuf.length, 14); head.writeUInt32LE(22, 18);
    return Buffer.concat([head, pngBuf]);
}

const arcX = (C.cx + 80 * Math.cos(C.gap * Math.PI / 180)).toFixed(1);
const arcY1 = (C.cy - 80 * Math.sin(C.gap * Math.PI / 180)).toFixed(1);
const arcY2 = (C.cy + 80 * Math.sin(C.gap * Math.PI / 180)).toFixed(1);
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-label="Cattleitics">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#d4af37"/>
      <stop offset="1" stop-color="#2d6a4f" stop-opacity="1"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="112" fill="url(#g)"/>
  <path d="M${arcX} ${arcY1} A80 80 0 1 0 ${arcX} ${arcY2}" fill="none" stroke="#081c15" stroke-width="40"/>
  <rect x="${T.barX0}" y="${T.barY0}" width="${T.barX1 - T.barX0}" height="${T.barY1 - T.barY0}" fill="#081c15"/>
  <rect x="${T.stemX0}" y="${T.barY0}" width="${T.stemX1 - T.stemX0}" height="${T.stemY1 - T.barY0}" fill="#081c15"/>
</svg>
`;

const root = path.join(__dirname, '..');
const outDir = path.join(root, 'assets', 'icons');
fs.mkdirSync(outDir, { recursive: true });
const files = [
    ['icon-192.png', png(192, {})],
    ['icon-512.png', png(512, {})],
    ['icon-maskable-512.png', png(512, { maskable: true })],
    ['apple-touch-icon.png', png(180, { maskable: true })],
    ['icon.svg', Buffer.from(svg)]
];
files.forEach(([name, buf]) => { fs.writeFileSync(path.join(outDir, name), buf); console.log('assets/icons/' + name, buf.length + ' bytes'); });
const fav = ico(png(48, {}), 48);
fs.writeFileSync(path.join(root, 'favicon.ico'), fav);
console.log('favicon.ico', fav.length + ' bytes');
