// Browser smoke test of the main flows (CODE-11). Run with: npm run test:smoke
const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
    testDir: './tests',
    testMatch: '*.spec.js',
    fullyParallel: false,
    workers: 1,               // the tests share one server and one set of data files
    retries: process.env.CI ? 1 : 0,
    timeout: 60000,
    reporter: process.env.CI ? [['github'], ['list']] : 'list',
    use: {
        baseURL: 'http://localhost:4599',
        serviceWorkers: 'block',   // always test the files on disk, never a cached copy
        trace: 'retain-on-failure',
        screenshot: 'only-on-failure'
    },
    webServer: {
        command: 'node tests/start-server.js',
        url: 'http://localhost:4599/',
        reuseExistingServer: false,
        timeout: 30000
    }
});
