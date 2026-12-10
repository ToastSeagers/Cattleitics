// Starts the local server on a fresh copy of the sample data, so a test run never changes data/.
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const dataDir = path.join(__dirname, '.data');
fs.rmSync(dataDir, { recursive: true, force: true });
fs.cpSync(path.join(root, 'data'), dataDir, { recursive: true });

process.env.DATA_DIR = dataDir;
process.env.PORT = process.env.PORT || '4599';
require(path.join(root, 'server.js'));
