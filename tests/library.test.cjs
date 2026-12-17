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
