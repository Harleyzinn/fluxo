const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const loadMain = require('./helpers/main-context.cjs');

const deezerTrack = { id: 3135556, title: 'Harder, Better, Faster, Stronger', duration: 224, link: 'https://www.deezer.com/track/3135556', artist: { name: 'Daft Punk' }, album: { cover_medium: 'cover-a' } };

test('Deezer playlists follow API pages and map rows to searchable ghost tracks', async () => {
    const calls = [];
    const { handlers } = loadMain({ fetch: async url => {
        calls.push(url);
        if (url === 'https://api.deezer.com/playlist/908622995') {
            return { ok: true, json: async () => ({ title: 'Mix', picture_medium: 'pl', tracks: { data: [deezerTrack, { title: '' }], next: 'https://api.deezer.com/playlist/908622995/tracks?index=2' } }) };
        }
        return { ok: true, json: async () => ({ data: [{ ...deezerTrack, id: 7, title: 'One More Time', album: {} }] }) };
    } });
    const result = await handlers.get('get-deezer-info')(null, 'https://www.deezer.com/br/playlist/908622995');
    assert.equal(result.source, 'Deezer');
    assert.equal(result.tracks.length, 2);
    assert.equal(result.tracks[0].id, 'ghost_deezer_3135556');
    assert.equal(result.tracks[0].duration, '3:44');
    assert.equal(result.tracks[0].query, 'Harder, Better, Faster, Stronger Daft Punk');
    assert.equal(result.tracks[1].thumbnail, 'pl');
    assert.equal(calls.length, 2);
});

test('Deezer rejects foreign hosts, foreign redirects and API errors', async () => {
    const { handlers, run } = loadMain({ fetch: async url => url.startsWith('https://link.deezer.com/')
        ? { status: 302, headers: new Headers({ location: 'https://127.0.0.1/x' }) }
        : { ok: true, json: async () => ({ error: { message: 'no data' } }) } });
    await assert.rejects(run("resolveDeezerUrl('https://deezer.com.evil.test/track/1')"), /Deezer/);
    await assert.rejects(run("resolveDeezerUrl('https://link.deezer.com/s/abc')"), /link publico/);
    assert.match((await handlers.get('get-deezer-info')(null, 'https://www.deezer.com/album/1')).error, /privada/);
});

test('offline library lists audio files and never resolves paths outside its folder', async () => {
    const { run, handlers } = loadMain();
    const root = run('getLocalLibraryRoot()');
    fs.mkdirSync(path.join(root, 'Festa'), { recursive: true });
    try {
        fs.writeFileSync(path.join(root, 'Artista - Musica.mp3'), 'x');
        fs.writeFileSync(path.join(root, 'Festa', 'Sozinha.m4a'), 'x');
        fs.writeFileSync(path.join(root, 'notas.txt'), 'x');
        const library = await handlers.get('local-library-list')();
        const ids = JSON.parse(JSON.stringify(library.tracks.map(t => t.id))).sort();
        assert.deepEqual(Array.from(ids), ['local:Artista - Musica.mp3', 'local:Festa/Sozinha.m4a']);
        const named = library.tracks.find(t => t.id === 'local:Artista - Musica.mp3');
        assert.equal(named.artist, 'Artista');
        assert.equal(named.title, 'Musica');
        assert.equal(run("resolveLocalLibraryFile('local:../../package.json')"), null);
        assert.equal(run("resolveLocalLibraryFile('local:notas.txt')"), null);
        assert.equal(run("resolveLocalLibraryFile('local:/etc/passwd.mp3')"), null);
        assert.ok(run("resolveLocalLibraryFile('local:Festa/Sozinha.m4a')").endsWith('Sozinha.m4a'));
        const converted = await handlers.get('convert-current-track')(null, { id: 'local:Festa/Sozinha.m4a', title: 'x' });
        assert.equal(converted.success, false);
    } finally {
        fs.rmSync(root, { recursive: true, force: true });
    }
});

test('cover palette keeps accents readable on its dark panel and refuses local addresses', () => {
    const { run } = loadMain();
    // 4x4 BGRA image: mostly deep red with some yellow.
    const pixels = [];
    for (let i = 0; i < 16; i++) pixels.push(...(i < 11 ? [30, 20, 200, 255] : [20, 210, 240, 255]));
    const palette = run(`computeCoverPalette(Buffer.from(${JSON.stringify(pixels)}))`);
    for (const key of ['bg', 'panel', 'text', 'muted', 'accent', 'second']) assert.match(palette[key], /^#[0-9a-f]{6}$/);
    const hex = value => [1, 3, 5].map(i => parseInt(value.slice(i, i + 2), 16));
    assert.ok(run(`contrastRatio(${JSON.stringify(hex(palette.accent))}, ${JSON.stringify(hex(palette.panel))})`) >= 4.5);
    assert.ok(run(`contrastRatio(${JSON.stringify(hex(palette.text))}, ${JSON.stringify(hex(palette.panel))})`) >= 7);
    for (const url of ['http://i.ytimg.com/a.jpg', 'https://127.0.0.1/a.jpg', 'https://localhost/a.jpg', 'https://[::1]/a.jpg', 'file:///etc/passwd']) {
        assert.equal(run(`isPublicImageUrl(${JSON.stringify(url)})`), false, url);
    }
    assert.equal(run("isPublicImageUrl('https://i.ytimg.com/vi/x/hqdefault.jpg')"), true);
});

test('invite links only accept fluxo://sala/CODE and fluxo://join/CODE', () => {
    const { run } = loadMain();
    assert.equal(run("parseInviteLink('fluxo://sala/abcd')"), 'ABCD');
    assert.equal(run("parseInviteLink('fluxo://join/X9Z1/')"), 'X9Z1');
    for (const bad of ['https://sala/ABCD', 'fluxo://sala/AB', 'fluxo://sala/ABCD/extra', 'fluxo://theme/ABCD', 'fluxo://sala/<img>', 'nada']) {
        assert.equal(run(`parseInviteLink(${JSON.stringify(bad)})`), '', bad);
    }
    assert.equal(run("findInviteInArgs(['app.exe', '--flag', 'fluxo://sala/QWER'])"), 'QWER');
});
