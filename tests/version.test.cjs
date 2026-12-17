const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const script = fs.readFileSync(path.join(root, 'script.js'), 'utf8');

test('in-app changelog leads with the packaged version', () => {
    const { version } = require(path.join(root, 'package.json'));
    const first = script.match(/const FLUXO_CHANGELOG = \[\s*\{\s*version: '([^']+)'/);
    assert.equal(first?.[1], version);
});

test('every theme stylesheet the page loads ships in the installer', () => {
    const { build } = require(path.join(root, 'package.json'));
    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const sheets = [...html.matchAll(/href="([^"]+\.css)"/g)].map(match => match[1]).filter(href => !href.startsWith('node_modules/') && !href.startsWith('http'));
    for (const sheet of sheets) assert.ok(build.files.includes(sheet), `${sheet} missing from build.files`);
});

test('theme ids are unique across every collection', () => {
    const ids = [...script.matchAll(/\{ id: '([a-z0-9]+)', name: '/g)].map(match => match[1]);
    const duplicates = ids.filter((id, index) => ids.indexOf(id) !== index);
    assert.deepEqual(duplicates, []);
});
