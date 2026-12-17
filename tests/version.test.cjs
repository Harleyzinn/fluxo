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

test('every stylesheet and script the page loads ships in the installer', () => {
    const { build } = require(path.join(root, 'package.json'));
    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const shipped = file => build.files.some(entry => entry === file || (entry.endsWith('/**/*') && file.startsWith(entry.slice(0, -4))));
    const assets = [...html.matchAll(/(?:href|src)="([^"]+\.(?:css|js))"/g)].map(match => match[1]).filter(href => !href.startsWith('node_modules/') && !href.startsWith('http'));
    assert.ok(assets.length > 5);
    for (const asset of assets) {
        assert.ok(shipped(asset), `${asset} missing from build.files`);
        assert.ok(fs.existsSync(path.join(root, asset)), `${asset} does not exist`);
    }
});

test('theme ids are unique across every collection', () => {
    const registry = fs.readFileSync(path.join(root, 'themes-registry.js'), 'utf8');
    const ids = [...registry.matchAll(/\{ id: '([a-z0-9]+)', name: '/g)].map(match => match[1]);
    assert.ok(ids.length >= 132, `only ${ids.length} themes found`);
    const duplicates = ids.filter((id, index) => ids.indexOf(id) !== index);
    assert.deepEqual(duplicates, []);
});
