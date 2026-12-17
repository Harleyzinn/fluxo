const { test } = require('node:test');
const assert = require('node:assert/strict');
const loadMain = require('./helpers/main-context.cjs');

test('download file names stay inside the folder and are valid on Windows', () => {
    const { run } = loadMain();
    const name = value => run(`sanitizeFileName(${JSON.stringify(value)})`);
    assert.equal(name('..'), 'Fluxo Track');
    assert.equal(name('../../evil'), 'evil');
    assert.equal(name('Song. . '), 'Song');
    assert.equal(name('CON'), '_CON');
    assert.equal(name('nul.mp3'), '_nul.mp3');
    assert.equal(name('Bad\u0007Bell'), 'BadBell');
    assert.equal(name('A/B: C?'), 'AB C');
});

test('a literal percent in a title is escaped for the yt-dlp output template', () => {
    const { run } = loadMain();
    assert.equal(run("escapeYtDlpTemplate('100% Hits')"), '100%% Hits');
});

test('the control server accepts local tools and refuses web pages', () => {
    const { run } = loadMain();
    const host = value => run(`isLocalControlHost(${JSON.stringify(value)})`);
    assert.equal(host('127.0.0.1:38995'), true);
    assert.equal(host('localhost:38996'), true);
    assert.equal(host('evil.example:38995'), false);
    assert.equal(host('127.0.0.1.evil.example'), false);
    const crossSite = headers => run(`isCrossSiteBrowserRequest({ headers: ${JSON.stringify(headers)} })`);
    assert.equal(crossSite({}), false);
    assert.equal(crossSite({ 'sec-fetch-site': 'none' }), false);
    assert.equal(crossSite({ 'sec-fetch-site': 'same-origin', origin: 'http://127.0.0.1:38995' }), false);
    assert.equal(crossSite({ 'sec-fetch-site': 'cross-site' }), true);
    assert.equal(crossSite({ origin: 'https://evil.example' }), true);
});

test('global shortcuts never take plain typing keys away from other programs', () => {
    const { run } = loadMain();
    const safe = value => run(`isSafeGlobalAccelerator(${JSON.stringify(value)})`);
    for (const key of ['Space', 'Up', 'Down', 'K', 'Shift+K', 'Shift+Space', '']) assert.equal(safe(key), false, key);
    for (const key of ['Ctrl+Space', 'Alt+Up', 'Shift+Right', 'CommandOrControl+Shift+P', 'F9', 'MediaPlayPause']) assert.equal(safe(key), true, key);
});

test('the window keeps a script policy and no inline event handlers', () => {
    const fs = require('node:fs');
    const path = require('node:path');
    const root = path.join(__dirname, '..');
    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const policy = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)?.[1] || '';
    const scriptSrc = policy.split(';').map(part => part.trim()).find(part => part.startsWith('script-src')) || '';
    assert.ok(scriptSrc, 'script-src missing');
    assert.doesNotMatch(scriptSrc, /'unsafe-inline'|'unsafe-eval'|\*(?!\.)/);
    assert.match(policy, /object-src 'none'/);
    // An inline handler would need 'unsafe-inline' and silently stop working under this policy.
    for (const file of ['index.html', 'script.js', 'themes-registry.js']) {
        assert.doesNotMatch(fs.readFileSync(path.join(root, file), 'utf8'), /\son(click|change|input|load|error|submit)="/, file);
    }
});
