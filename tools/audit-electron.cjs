const { _electron: electron } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// Silent PCM keeps state tests deterministic without depending on a media provider.
function fixtureAudio() {
    const samples = 8000 * 30;
    const wav = Buffer.alloc(44 + samples * 2);
    wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
    wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(16000, 28);
    wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
    wav.write('data', 36); wav.writeUInt32LE(samples * 2, 40);
    return `data:audio/wav;base64,${wav.toString('base64')}`;
}

async function main() {
    const root = path.resolve(__dirname, '..');
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'fluxo-audit-'));
    const packaged = process.env.FLUXO_EXECUTABLE;
    const app = await electron.launch({
        executablePath: packaged || require('electron'),
        args: [...(packaged ? [] : [root]), `--user-data-dir=${profile}`, '--autoplay-policy=no-user-gesture-required'],
        timeout: 30000
    });
    const failures = [], errors = [];
    try {
        const page = await app.firstWindow();
        page.setDefaultTimeout(15000);
        page.on('pageerror', error => {
            if (error.stack?.includes('logSecurityWarnings') && error.stack?.includes('node:electron/')) return;
            errors.push(error.message);
        });
        page.on('dialog', dialog => dialog.dismiss());
        await page.waitForFunction(() => typeof currentHotkeys !== 'undefined');
        await page.evaluate(url => {
            window.auditUrl = url;
            window.auditResolve = () => Promise.resolve({ url, mode: 'audio' });
            resolvePlayableStreamForTrack = window.auditResolve;
            prefetchStream = () => {};
            smartPrefetchUpcoming = () => {};
            audioPlayer.muted = true;
        }, fixtureAudio());
        async function test(name, fn) {
            if (process.env.FLUXO_AUDIT_FILTER && !name.includes(process.env.FLUXO_AUDIT_FILTER)) return;
            // A hung step fails on its own instead of holding the job until the CI time limit.
            const limit = Number(process.env.FLUXO_AUDIT_TEST_TIMEOUT) || 10 * 60000;
            let timer;
            const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`timed out after ${limit / 1000}s`)), limit); });
            const started = Date.now();
            try { await Promise.race([fn(), timeout]); console.log('PASS', name, `(${((Date.now() - started) / 1000).toFixed(1)}s)`); }
            catch (error) { failures.push({ name, error: error.message }); console.log('FAIL', name, error.message); }
            finally { clearTimeout(timer); }
        }
        const start = () => page.evaluate(async () => {
            resolvePlayableStreamForTrack = window.auditResolve;
            queue = [{ id: 'audit-first', title: 'First', artist: 'Audit' }, { id: 'audit-second', title: 'Second', artist: 'Audit' }];
            originalQueue = [...queue];
            isCrossfade = false;
            await loadAndPlayTrack(0);
        });
        await test('all sidebar menus', async () => {
            for (const id of ['btnQueueView', 'btnDonations', 'btnMultiplayer', 'btnRadio', 'btnLibrary', 'btnInbox', 'btnFavorites', 'btnHistory', 'btnLyrics', 'btnEQ', 'btnTimer', 'btnFluxoLab', 'btnThemes', 'btnHotkeys', 'btnChangelog']) {
                await page.locator(`#${id}`).click();
                await page.waitForTimeout(100);
                assert.ok(await page.locator('#resultsList').isVisible(), id);
            }
            assert.deepEqual(errors, []);
        });
        await test('clear queue then enqueue starts playback', async () => {
            await start();
            await page.locator('#btnQueueView').click();
            await page.locator('#btnClearQueue').click();
            await page.locator('#btnConfirmOk').click();
            await page.evaluate(() => enqueueTrack({ id: 'audit-new', title: 'New', artist: 'Audit' }));
            await page.waitForFunction(() => audioPlayer.dataset.id === 'audit-new' && !audioPlayer.paused, null, { timeout: 3000 });
        });
        await test('late video switch cannot replace a newer track', async () => {
            await start();
            const result = await page.evaluate(async () => {
                let finish;
                resolvePlayableStreamForTrack = () => new Promise(resolve => { finish = resolve; });
                const switching = reloadCurrentPlaybackStream('video');
                resolvePlayableStreamForTrack = window.auditResolve;
                await loadAndPlayTrack(1);
                finish({ url: window.auditUrl, mode: 'audio' });
                await switching;
                return { title: titleEl.innerText, id: audioPlayer.dataset.id };
            });
            assert.deepEqual(result, { title: 'Second', id: 'audit-second' });
        });
        await test('clearing queue cancels pending playback', async () => {
            await start();
            await page.evaluate(() => {
                resolvePlayableStreamForTrack = () => new Promise(resolve => { window.auditPending = resolve; });
                window.auditLoading = loadAndPlayTrack(1);
            });
            await page.locator('#btnClearQueue').click();
            await page.locator('#btnConfirmOk').click();
            await page.evaluate(async () => { auditPending({ url: auditUrl, mode: 'audio' }); await auditLoading; resolvePlayableStreamForTrack = auditResolve; });
            assert.equal(await page.evaluate(() => audioPlayer.getAttribute('src')), null);
            assert.equal(await page.evaluate(() => audioPlayer.dataset.id || ''), '');
        });
        await test('an old stream error cannot restart a newly selected pending track', async () => {
            await start();
            const retries = await page.evaluate(async () => {
                const realRetry = retryCurrentStreamAfterMediaError;
                let finish, retries = 0;
                resolvePlayableStreamForTrack = () => new Promise(resolve => { finish = resolve; });
                retryCurrentStreamAfterMediaError = () => { retries++; };
                try {
                    const pending = loadAndPlayTrack(1);
                    audioPlayer.onerror();
                    finish({ url: auditUrl, mode: 'audio' }); await pending;
                    return retries;
                } finally { retryCurrentStreamAfterMediaError = realRetry; resolvePlayableStreamForTrack = auditResolve; }
            });
            assert.equal(retries, 0);
        });
        await test('preview stops when leaving its page', async () => {
            await page.evaluate(async () => { setMediaElementSource(previewPlayer, auditUrl, 'preview'); previewPlayer.muted = true; await previewPlayer.play(); });
            await page.locator('#btnLibrary').click();
            assert.equal(await page.evaluate(() => previewPlayer.paused), true);
        });
        await test('failed mode switch restores an HLS manifest, not its revoked blob', async () => {
            await start();
            const restored = await page.evaluate(async () => {
                const RealHls = window.Hls;
                const realWait = waitForMediaMetadata;
                const bytes = await (await fetch(auditUrl)).arrayBuffer();
                const manifests = [];
                window.Hls = class {
                    static Events = { ERROR: 'error' };
                    static isSupported() { return true; }
                    on() {}
                    loadSource(url) { manifests.push(url); }
                    attachMedia(media) { this.url = URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' })); media.src = this.url; media.load(); }
                    destroy() { URL.revokeObjectURL(this.url); }
                };
                try {
                    setMediaElementSource(audioPlayer, 'https://fixture.invalid/previous.m3u8');
                    await realWait(audioPlayer);
                    await audioPlayer.play();
                    let first = true;
                    waitForMediaMetadata = player => { if (first) { first = false; return Promise.reject(new Error('Injected mode failure')); } return realWait(player); };
                    const changed = await reloadCurrentPlaybackStream('video');
                    return { changed, manifests, playing: !audioPlayer.paused, source: audioPlayer.dataset.streamUrl };
                } finally {
                    waitForMediaMetadata = realWait;
                    clearMediaElementSource(audioPlayer);
                    window.Hls = RealHls;
                }
            });
            assert.equal(restored.changed, false);
            assert.equal(restored.playing, true);
            assert.deepEqual(restored.manifests, ['https://fixture.invalid/previous.m3u8', 'https://fixture.invalid/previous.m3u8']);
        });
        await test('preview selection, navigation and failures cannot start stale audio', async () => {
            await page.evaluate(async () => {
                window.auditOriginalSearch = searchAudioTracks;
                searchAudioTracks = async () => ({ tracks: [{ id: 'preview-a', title: 'Preview A' }, { id: 'preview-b', title: 'Preview B' }] });
                searchInput.value = 'Preview audit';
                await executeSearch();
                window.auditPreviewRequests = {};
                resolvePlayableStreamForTrack = track => new Promise(resolve => { auditPreviewRequests[track.id] = resolve; });
                previewPlayer.muted = true;
            });
            try {
                const thumbs = page.locator('#resultsList .result-thumb');
                await thumbs.nth(0).click();
                await thumbs.nth(1).click();
                await page.evaluate(() => auditPreviewRequests['preview-b']({ url: auditUrl, mode: 'audio' }));
                await page.waitForFunction(() => previewPlayer.dataset.id === 'preview-b' && !previewPlayer.paused);
                await page.evaluate(async () => { auditPreviewRequests['preview-a']({ url: auditUrl, mode: 'audio' }); await new Promise(resolve => setTimeout(resolve, 0)); });
                assert.equal(await page.evaluate(() => previewPlayer.dataset.id), 'preview-b');
                await thumbs.nth(0).click();
                await page.locator('#btnLibrary').click();
                await page.evaluate(async () => { auditPreviewRequests['preview-a']({ url: auditUrl, mode: 'audio' }); await new Promise(resolve => setTimeout(resolve, 0)); });
                assert.deepEqual(await page.evaluate(() => ({ paused: previewPlayer.paused, src: previewPlayer.getAttribute('src') })), { paused: true, src: null });
                await page.evaluate(async () => {
                    await executeSearch();
                    resolvePlayableStreamForTrack = async () => { throw new Error('Injected preview failure'); };
                });
                await page.locator('#resultsList .result-thumb').first().click();
                await page.waitForFunction(() => document.querySelector('.btn-preview.ph-warning-circle'));
            } finally {
                await page.evaluate(() => { stopPreviewPlayback(); searchAudioTracks = auditOriginalSearch; resolvePlayableStreamForTrack = auditResolve; });
            }
        });
        await test('a stale crossfade cannot replace a direct track selection', async () => {
            await start();
            const result = await page.evaluate(async () => {
                const oldFade = fadeMainVolume;
                const oldBeat = getBeatSyncDelay;
                let finishFade;
                getBeatSyncDelay = () => 0;
                fadeMainVolume = () => new Promise(resolve => { finishFade = resolve; });
                try {
                    const fading = transitionToTrack(1, true);
                    await loadAndPlayTrack(0);
                    finishFade(); await fading;
                    return audioPlayer.dataset.id;
                } finally { fadeMainVolume = oldFade; getBeatSyncDelay = oldBeat; }
            });
            assert.equal(result, 'audit-first');
        });
        await test('DJ cancels an old Deck B load and restores the main volume on exit', async () => {
            await start();
            await page.evaluate(() => {
                queue.push({ id: 'audit-third', title: 'Third', artist: 'Audit' });
                originalQueue = [...queue];
                renderDjPanel();
                resolvePlayableStreamForTrack = () => new Promise(resolve => { window.auditDjFinish = resolve; });
            });
            try {
                await page.locator('#btnPreviewDeckB').click();
                await page.locator('#djDeckBSelect').selectOption('2');
                await page.evaluate(async () => { auditDjFinish({ url: auditUrl, mode: 'audio' }); await new Promise(resolve => setTimeout(resolve, 0)); });
                assert.equal(await page.evaluate(() => previewPlayer.getAttribute('src')), null);
                await page.evaluate(() => {
                    previewPlayer.playbackRate = 1.25;
                    const slider = document.getElementById('djCrossfader');
                    slider.value = '.75'; slider.dispatchEvent(new Event('input', { bubbles: true }));
                });
                assert.ok(await page.evaluate(() => audioPlayer.volume < getTargetVolume()));
                await page.locator('#btnLibrary').click();
                assert.ok(await page.evaluate(() => Math.abs(audioPlayer.volume - getTargetVolume()) < .001));
                assert.equal(await page.evaluate(() => previewPlayer.playbackRate), 1);
            } finally { await page.evaluate(() => { stopPreviewPlayback(); resolvePlayableStreamForTrack = auditResolve; }); }
        });
        await test('shared session follows a pause received during stream loading', async () => {
            const result = await page.evaluate(async () => {
                const realDb = db;
                db = null; currentRoom = 'AUDIT'; isHost = false;
                roomSettings = getDefaultRoomSettings(); lastAppliedSessionVideoMode = null;
                stopMainPlayback();
                let finish;
                resolvePlayableStreamForTrack = () => new Promise(resolve => { finish = resolve; });
                try {
                    const track = { id: 'shared-audit', title: 'Shared', artist: 'Audit' };
                    const loading = applyRemoteSessionPlayback({ track, state: 'playing', time: 1 });
                    while (!finish) await new Promise(resolve => setTimeout(resolve, 0));
                    await applyRemoteSessionPlayback({ track, state: 'paused', time: 8 });
                    finish({ url: auditUrl, mode: 'audio' });
                    await loading;
                    const paused = audioPlayer.paused, time = audioPlayer.currentTime;
                    queue.push({ id: 'must-not-start', title: 'Other' });
                    await audioPlayer.onended();
                    return { paused, time, id: audioPlayer.dataset.id };
                } finally {
                    currentRoom = null; latestRemotePlaybackState = null;
                    stopMainPlayback(); db = realDb; resolvePlayableStreamForTrack = auditResolve;
                }
            });
            assert.equal(result.paused, true);
            assert.equal(result.time, 8);
            assert.equal(result.id, 'shared-audit');
        });
        await test('radio ignores old recommendations after a new track or disabling radio', async () => {
            await start();
            const result = await page.evaluate(async () => {
                const originalRecommend = getSmartAutoMixTrack;
                let finish;
                getSmartAutoMixTrack = () => new Promise(resolve => { finish = resolve; });
                try {
                    queue = [queue[0]]; originalQueue = [...queue]; currentIndex = 0; isAutoMix = true;
                    const pending = ensureAutoMixNextTrack();
                    queue = [{ id: 'new-radio-seed', title: 'New seed', artist: 'Audit' }]; originalQueue = [...queue];
                    await loadAndPlayTrack(0);
                    finish({ id: 'stale-recommendation', title: 'Wrong recommendation' });
                    await pending;
                    const afterChange = queue.map(track => track.id);
                    queue = [queue[0]]; originalQueue = [...queue];
                    const disabled = ensureAutoMixNextTrack();
                    isAutoMix = false;
                    finish({ id: 'disabled-recommendation', title: 'Disabled recommendation' });
                    await disabled;
                    return { afterChange, afterDisable: queue.map(track => track.id) };
                } finally { getSmartAutoMixTrack = originalRecommend; isAutoMix = false; }
            });
            assert.deepEqual(result, { afterChange: ['new-radio-seed'], afterDisable: ['new-radio-seed'] });
        });
        await test('empty remote state cancels a pending shared track', async () => {
            const result = await page.evaluate(async () => {
                const realDb = db; db = null; currentRoom = 'AUDIT'; isHost = false;
                stopMainPlayback();
                let finish;
                resolvePlayableStreamForTrack = () => new Promise(resolve => { finish = resolve; });
                try {
                    const loading = applyRemoteSessionPlayback({ track: { id: 'removed', title: 'Removed' }, state: 'playing' });
                    while (!finish) await new Promise(resolve => setTimeout(resolve, 0));
                    await applyRemoteSessionPlayback({ track: null, state: 'paused' });
                    finish({ url: auditUrl, mode: 'audio' }); await loading;
                    return { src: audioPlayer.getAttribute('src'), id: audioPlayer.dataset.id, paused: audioPlayer.paused };
                } finally { currentRoom = null; latestRemotePlaybackState = null; db = realDb; resolvePlayableStreamForTrack = auditResolve; }
            });
            assert.deepEqual(result, { src: null, id: '', paused: true });
        });
        await test('queue insertion preserves playback and shuffle preserves every track', async () => {
            await start();
            await page.evaluate(() => { audioPlayer.currentTime = 7; enqueueTrack({ id: 'third', title: 'Third' }, 'next'); });
            assert.equal(await page.evaluate(() => audioPlayer.dataset.id), 'audit-first');
            assert.ok(await page.evaluate(() => audioPlayer.currentTime >= 7));
            await page.locator('#shuffleBtn').click();
            assert.deepEqual(await page.evaluate(() => ({ length: queue.length, index: currentIndex, id: queue[0].id })), { length: 3, index: 0, id: 'audit-first' });
            await page.locator('#shuffleBtn').click();
            assert.equal(await page.evaluate(() => queue.length), 3);
        });
        await test('selective playlist import and save above the old 200-track limit', async () => {
            await page.evaluate(() => renderYouTubePlaylistImportSelector({ title: 'Audit collection', tracks: Array.from({ length: 251 }, (_, i) => ({ id: `import-${i}`, title: `Track ${i}` })) }));
            assert.equal(await page.locator('.yt-import-check').count(), 251);
            await page.locator('#btnYtSelectNone').click();
            assert.equal(await page.locator('#btnYtImportSelected').isDisabled(), true);
            await page.locator('.yt-import-check').nth(1).check();
            await page.locator('.yt-import-check').nth(3).check();
            await page.locator('#btnYtSaveSelected').click();
            assert.deepEqual(await page.evaluate(() => savedPlaylists.at(-1).tracks.map(t => t.id)), ['import-1', 'import-3']);
            await page.locator('#btnYtSelectAll').click();
            assert.equal(await page.locator('#ytImportSelectedCount').innerText(), '251');
            await page.locator('#btnYtImportAll').click();
            assert.ok(await page.locator('#resultsList').innerText().then(text => text.includes('Track 250')));
        });
        await test('equalizer profiles update actual controls and reset to normal', async () => {
            await page.locator('#btnEQ').click();
            await page.locator('[data-profile="nightcore"]').click();
            assert.ok(Number(await page.locator('#speedRateSlider').inputValue()) > 1);
            await page.locator('#btnResetDsp').click();
            assert.equal(Number(await page.locator('#speedRateSlider').inputValue()), 1);
            assert.equal(Number(await page.locator('#reverbMixSlider').inputValue()), 0);
            assert.ok(await page.locator('.eq-slider').evaluateAll(sliders => sliders.every(slider => Number(slider.value) === 0)));
        });
        await test('library import ignores invalid rows and gives duplicate titles unique names', async () => {
            const titles = await page.evaluate(async () => {
                const input = JSON.stringify({ playlists: [null, { title: 'Duplicate', tracks: [] }, { title: 'Duplicate', tracks: [] }] });
                const count = await importPlaylistsJson({ text: async () => input });
                if (count !== 2) throw new Error('Expected two valid playlists');
                return savedPlaylists.slice(-2).map(pl => pl.title);
            });
            assert.deepEqual(titles, ['Duplicate', 'Duplicate (2)']);
        });
        await test('invalid backup leaves the existing library intact', async () => {
            const result = await page.evaluate(async () => {
                const before = localStorage.getItem('fluxo_playlists');
                let rejected = false;
                try { await restoreLibraryBackupJson({ text: async () => JSON.stringify({ localStorage: { fluxo_playlists: '{invalid' } }) }); }
                catch { rejected = true; }
                return { rejected, preserved: before === localStorage.getItem('fluxo_playlists') };
            });
            assert.deepEqual(result, { rejected: true, preserved: true });
        });
        await test('Spotify conversion releases old audio and ignores a late result', async () => {
            await start();
            const result = await page.evaluate(async () => {
                const original = resolveGhostTrack;
                let finish;
                try {
                    resolveGhostTrack = () => new Promise(resolve => { finish = resolve; });
                    queue.push({ id: 'ghost_spotify_pending', title: 'Pending import', isGhost: true, query: 'Pending' });
                    const pending = loadAndPlayTrack(2);
                    const released = !audioPlayer.dataset.streamUrl && audioPlayer.paused;
                    await loadAndPlayTrack(1);
                    finish({ id: 'late', title: 'Late Spotify result' });
                    await pending;
                    return { released, title: titleEl.innerText, id: audioPlayer.dataset.id };
                } finally { resolveGhostTrack = original; }
            });
            assert.deepEqual(result, { released: true, title: 'Second', id: 'audit-second' });
        });
        await test('theme favorites and categories preserve the selected theme', async () => {
            await page.locator('#btnThemes').click();
            await page.locator('#themeCategory').selectOption('all');
            await page.locator('#themeSearchInput').fill('hades');
            const selectedBefore = await page.evaluate(() => localStorage.getItem('fluxo_theme'));
            await page.locator('[data-theme-id="hades"] .theme-favorite-button').click();
            assert.equal(await page.evaluate(() => localStorage.getItem('fluxo_theme')), selectedBefore);
            await page.locator('#themeCategory').selectOption('favorites');
            assert.equal(await page.locator('.theme-result-item').count(), 1);
            await page.locator('[data-theme-id="hades"] .theme-select-button').click();
            assert.equal(await page.evaluate(() => localStorage.getItem('fluxo_theme')), 'hades');
            assert.deepEqual(await page.evaluate(() => JSON.parse(getFluxoLibraryBackupSnapshot().fluxo_theme_favorites)), ['hades']);
            await page.locator('[data-theme-id="hades"] .theme-favorite-button').click();
            assert.equal(await page.locator('.theme-result-item').count(), 0);
            await page.locator('#themeCategory').selectOption('new');
            await page.locator('#btnClearThemeSearch').click();
            assert.equal(await page.locator('.theme-result-item').count(), await page.evaluate(() => FLUXO_NEW_THEMES.length));
            await page.locator('#themeCategory').selectOption('games');
            assert.equal(await page.locator('[data-theme-id="default"]').count(), 0);
            await page.locator('#themeCategory').selectOption('all');
            await page.evaluate(() => { applyThemeClass('default'); localStorage.setItem('fluxo_theme', 'default'); });
        });
        await test('individual room permissions override the legacy all-controls switch', async () => {
            const result = await page.evaluate(() => {
                const legacy = normalizeRoomSettings({ controlsEnabled: true });
                const partial = normalizeRoomSettings({ ...legacy, allowGuestSeek: false });
                return { legacy, partial };
            });
            assert.equal(result.legacy.controlsEnabled, true);
            assert.equal(result.partial.allowGuestPlayPause, true);
            assert.equal(result.partial.allowGuestSeek, false);
            assert.equal(result.partial.allowGuestSkip, true);
            assert.equal(result.partial.controlsEnabled, false);
        });
        await test('accepting a music request twice adds once and preserves playback', async () => {
            await start();
            const result = await page.evaluate(async () => {
                const realDb = db, realPublish = publishRoomState, realSort = sortSessionQueueByPriority, realMessage = sendSessionSystemMessage;
                let finish, reads = 0;
                const request = { status: 'pending', sender: 'Guest', track: { id: 'accepted-once', title: 'Accepted once' } };
                db = { ref: () => ({ once: () => { reads++; return new Promise(resolve => { finish = resolve; }); }, update: async patch => Object.assign(request, patch) }) };
                publishRoomState = () => {}; sortSessionQueueByPriority = () => {}; sendSessionSystemMessage = () => {};
                currentRoom = 'TEST'; isHost = true;
                try {
                    audioPlayer.currentTime = 7;
                    const first = acceptMusic('request-1');
                    await acceptMusic('request-1');
                    finish({ val: () => request }); await first;
                    const tracks = queue.filter(track => track.id === 'accepted-once').length;
                    const preserved = audioPlayer.dataset.id === 'audit-first' && audioPlayer.currentTime >= 7;
                    const completed = acceptMusic('request-1');
                    finish({ val: () => request }); await completed;
                    const stale = acceptMusic('request-2');
                    currentRoom = null;
                    finish({ val: () => ({ ...request, status: 'pending' }) }); await stale;
                    return { tracks, preserved, reads, finalCount: queue.filter(track => track.id === 'accepted-once').length, status: request.status };
                } finally {
                    db = realDb; publishRoomState = realPublish; sortSessionQueueByPriority = realSort; sendSessionSystemMessage = realMessage;
                    currentRoom = null; isHost = false;
                }
            });
            assert.deepEqual(result, { tracks: 1, preserved: true, reads: 3, finalCount: 1, status: 'accepted' });
        });
        await test('seeking before metadata is safe and out-of-bounds clicks are clamped', async () => {
            await page.evaluate(() => { stopMainPlayback(); document.getElementById('progressBar').click(); });
            await start();
            const result = await page.evaluate(() => {
                const bar = document.getElementById('progressBar'), bounds = bar.getBoundingClientRect();
                bar.onclick({ clientX: bounds.left - 100 });
                const beginning = audioPlayer.currentTime;
                bar.onclick({ clientX: bounds.right + 100 });
                return { beginning, end: audioPlayer.currentTime, duration: audioPlayer.duration };
            });
            assert.equal(result.beginning, 0);
            assert.equal(result.end, result.duration);
        });
        await test('shared session menus fit both roles and narrow themed windows', async () => {
            await page.evaluate(() => {
                stopMainPlayback();
                window.auditRealDb = db; window.auditRealName = myName;
                db = {}; currentRoom = 'TEST'; myName = 'Audit';
                sessionUsers = { one: { name: 'Host', isHost: true }, two: { name: 'Guest', isHost: false } };
            });
            try {
                for (const theme of ['default', 'minecraft', 'tensura', 'adolla']) {
                    for (const host of [true, false]) {
                        await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(800, 750));
                        await page.evaluate(({ theme, host }) => { isHost = host; applyThemeClass(theme); renderMultiplayerPanel(); }, { theme, host });
                        for (const tab of await page.locator('.mp-tab').all()) {
                            await tab.click();
                            assert.equal(await page.locator('.mp-shell').evaluate(el => el.scrollWidth > el.clientWidth + 3), false, `${theme}/${host} room overflow`);
                        }
                    }
                }
                await page.evaluate(() => { activeMpTab = 'mp-info'; isHost = true; applyThemeClass('default'); renderMultiplayerPanel(); });
                await page.screenshot({ path: path.join(profile, 'session-800.png') });
            } finally {
                await page.evaluate(() => { currentRoom = null; isHost = false; db = auditRealDb; myName = auditRealName; });
            }
        });
        await test('update failure never traps the app behind a modal', async () => {
            await app.evaluate(({ BrowserWindow }) => {
                const web = BrowserWindow.getAllWindows()[0].webContents;
                web.send('update-message', 'Testing update'); web.send('update-error', 'Testing failed download');
            });
            await page.locator('#btnDismissUpdate').click();
            assert.equal(await page.locator('#updateModal').isVisible(), false);
        });
        await test('all themes, scroll, equalizer and compact exit', async () => {
            await page.locator('#btnThemes').click();
            const themes = await page.locator('.theme-result-item').evaluateAll(items => items.map(item => item.dataset.themeId));
            assert.ok(themes.length >= 40);
            const layoutIssues = [];
            for (const width of [800, 1200]) {
                await app.evaluate(({ BrowserWindow }, width) => BrowserWindow.getAllWindows()[0].setSize(width, 750), width);
                // setSize is async in the renderer: measure only once the new width has been laid out.
                await page.waitForFunction(width => Math.abs(window.outerWidth - width) < 4, width);
                await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
                for (const theme of themes) {
                    await page.evaluate(theme => { applyThemeClass(theme); document.getElementById('btnEQ').click(); }, theme);
                    const overflow = await page.locator('#resultsList').evaluate(el => ({ extra: el.scrollWidth - el.clientWidth, scroll: getComputedStyle(el).overflowY }));
                    if (overflow.extra > 3 || overflow.scroll === 'hidden') {
                        const outside = await page.locator('#resultsList').evaluate(el => {
                            const edge = el.getBoundingClientRect().right;
                            return Array.from(el.querySelectorAll('*')).filter(child => child.getBoundingClientRect().right > edge + 2).map(child => `${child.tagName}.${child.className}`).slice(0, 10);
                        });
                        layoutIssues.push({ theme, width, ...overflow, outside });
                        if (layoutIssues.length <= 2) await page.screenshot({ path: path.join(profile, `layout-${theme}-${width}.png`) });
                    }
                }
            }
            await page.evaluate(() => applyThemeClass('default'));
            await page.locator('#btnMiniPlayer').click();
            await page.locator('#btnExitMini').click();
            assert.equal(await page.evaluate(() => document.body.classList.contains('mini-mode')), false);
            await page.locator('#btnPartyMode').click();
            await page.locator('#btnExitParty').click();
            assert.equal(await page.evaluate(() => document.body.classList.contains('party-mode')), false);
            console.log('Themes checked:', themes.length);
            assert.deepEqual(layoutIssues, []);
        });
        await test('focus and ambient layouts fit and expose an exit across theme collections', async () => {
            const themes = await page.evaluate(() => COLLECTION_THEMES.map(theme => theme.id));
            const failures = [];
            const controlsFit = mode => page.evaluate(({ mode }) => ['prevBtn', 'playPauseBtn', 'nextBtn'].map(id => {
                const button = document.getElementById(id), r = button.getBoundingClientRect();
                const target = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
                return { mode, id, fits: r.width > 0 && r.height > 0 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && !!target && button.contains(target), rect: { x:r.x, y:r.y, width:r.width, height:r.height }, viewport: [innerWidth,innerHeight], target:target?.id || target?.className };
            }).filter(item => !item.fits), { mode });
            for (const width of [800, 1200]) {
                await app.evaluate(({ BrowserWindow }, width) => BrowserWindow.getAllWindows()[0].setSize(width, width === 800 ? 600 : 800), width);
                await page.waitForFunction(width => innerWidth === width && innerHeight === (width === 800 ? 600 : 800), width);
                for (const theme of themes) {
                    await page.evaluate(theme => { applyThemeClass(theme); setAmbientMode(true); }, theme);
                    const ambient = await page.locator('.player-deck').evaluate(el => {
                        const r = el.getBoundingClientRect();
                        return { width: r.width, height: r.height, expectedWidth: innerWidth, expectedHeight: innerHeight };
                    });
                    if (ambient.width < ambient.expectedWidth - 2 || ambient.height < ambient.expectedHeight - 2) failures.push({ theme, width, mode: 'ambient', ...ambient });
                    failures.push(...(await controlsFit('ambient')).map(item => ({ theme, width, ...item })));
                    await page.locator('#btnExitLayoutMode').click();
                    assert.equal(await page.evaluate(() => document.body.classList.contains('ambient-mode')), false);
                    await page.evaluate(() => { document.body.classList.add('focus-mode'); });
                    const content = await page.locator('.results-area').evaluate(el => ({ width: el.getBoundingClientRect().width, viewport: innerWidth }));
                    if (content.width < content.viewport - 70) failures.push({ theme, width, mode: 'focus', ...content });
                    failures.push(...(await controlsFit('focus')).map(item => ({ theme, width, ...item })));
                    await page.keyboard.press('Escape');
                    assert.equal(await page.evaluate(() => document.body.classList.contains('focus-mode')), false);
                }
            }
            await page.evaluate(() => { applyThemeClass('default'); exitImmersiveLayoutModes(); });
            assert.deepEqual(failures, []);
        });
        await test('invalid saved settings cannot prevent startup', async () => {
            await page.evaluate(() => {
                localStorage.setItem('fluxo_history', '{broken');
                localStorage.setItem('fluxo_playlists', JSON.stringify([null, { title: 'Keep me', tracks: [] }]));
                localStorage.setItem('fluxo_automix_memory', '{}');
                localStorage.setItem('fluxo_hotkeys', '{broken');
                localStorage.setItem('fluxo_queue_tabs', '[null]');
                localStorage.setItem('fluxo_playlist_trash', '[null]');
            });
            await page.reload();
            await page.waitForFunction(() => typeof currentHotkeys !== 'undefined', null, { timeout: 5000 });
            assert.equal(await page.evaluate(() => savedPlaylists[0]?.title), 'Keep me');
            await page.locator('#btnLibrary').click();
        });
        await test('icons load locally with external icon and font services blocked', async () => {
            await page.route('**/unpkg.com/**', route => route.abort());
            await page.route('**/fonts.googleapis.com/**', route => route.abort());
            await page.route('**/fonts.gstatic.com/**', route => route.abort());
            await page.reload();
            await page.waitForFunction(() => typeof currentHotkeys !== 'undefined');
            const fonts = await page.evaluate(async () => {
                const loaded = await document.fonts.load('24px "Phosphor"');
                const glyph = getComputedStyle(document.querySelector('#playPauseBtn i'), '::before').content;
                return { count: loaded.length, glyph, local: [...document.querySelectorAll('link[rel="stylesheet"]')].some(link => link.href.includes('node_modules/@phosphor-icons/web/')) };
            });
            assert.ok(fonts.count > 0 && fonts.local && !['none', 'normal', '""'].includes(fonts.glyph));
        });
        await test('imported titles and covers render as text, never markup', async () => {
            const result = await page.evaluate(() => {
                window.__fluxoInjected = 0;
                const evil = '<img src=x onerror="window.__fluxoInjected++">';
                const evilCover = `data:image/gif;base64,R0lGODlhAQABAAAAACw='); background:red; x:url('" onmouseover="window.__fluxoInjected++`;
                queue = [{ id: 'xss-1', title: evil, artist: evil, thumbnail: evilCover }];
                originalQueue = [...queue];
                savedPlaylists.unshift({ title: 'XSS', cover: evilCover, locked: false, tracks: [{ id: 'xss-2', title: evil, thumbnail: 'javascript:alert(1)' }] });
                return { evil, evilCover };
            });
            await page.locator('#btnQueueView').click();
            await page.locator('#btnLibrary').click();
            await page.waitForTimeout(300);
            const state = await page.evaluate(() => ({
                injected: window.__fluxoInjected,
                imgs: document.querySelectorAll('#resultsList img[src="x"]').length,
                handlers: document.querySelectorAll('#resultsList [onmouseover]').length,
                cssUrl: cssImageUrl('javascript:alert(1)'),
                quoted: cssImageUrl(`https://a.test/x.jpg") ; color:red`)
            }));
            await page.evaluate(() => { savedPlaylists.shift(); queue = []; originalQueue = []; });
            assert.equal(state.injected, 0);
            assert.equal(state.imgs, 0);
            assert.equal(state.handlers, 0);
            assert.equal(state.cssUrl, '');
            assert.ok(!state.quoted.slice(5, -2).includes('"'), state.quoted);
        });
        await test('theme picker keeps scroll position, filters new themes and shuffles', async () => {
            await page.locator('#btnThemes').click();
            await page.locator('#themeCategory').selectOption('all');
            await page.locator('#btnClearThemeSearch').click();
            // A mid-list row: the last one may be clamped by the end of the list.
            const rowId = await page.locator('.theme-result-item').nth(45).getAttribute('data-theme-id');
            const row = () => page.locator(`[data-theme-id="${rowId}"]`);
            await row().scrollIntoViewIfNeeded();
            const before = await row().boundingBox();
            await row().locator('.theme-select-button').click();
            // Where the row settles once the theme's fonts have loaded.
            await page.evaluate(() => document.fonts.ready.then(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))));
            const after = await row().boundingBox();
            assert.ok(Math.abs(before.y - after.y) < 4, `list jumped from ${before.y} to ${after.y}`);
            await page.locator('#themeCategory').selectOption('new');
            const fresh = await page.locator('.theme-result-item').evaluateAll(items => items.map(item => item.dataset.themeId));
            assert.deepEqual(fresh, await page.evaluate(() => FLUXO_NEW_THEMES.map(theme => theme.id)));
            assert.match(await page.locator('#themeCategory option[value="new"]').textContent(), new RegExp(`\\(${fresh.length}\\)$`));
            const previous = await page.evaluate(() => localStorage.getItem('fluxo_theme'));
            await page.locator('#btnRandomTheme').click();
            const picked = await page.evaluate(() => localStorage.getItem('fluxo_theme'));
            assert.notEqual(picked, previous);
            assert.ok(fresh.includes(picked));
            assert.ok(await page.evaluate(id => document.body.classList.contains(`theme-${id}`) && FLUXO_NEW_THEMES.some(theme => theme.id === id), picked));
            await page.locator('#themeCategory').selectOption('all');
            await page.evaluate(() => { applyThemeClass('default'); localStorage.setItem('fluxo_theme', 'default'); });
        });
        await test('day/night automation follows the clock and yields to manual picks', async () => {
            const schedule = await page.evaluate(() => {
                const at = (h, m) => { const d = new Date(); d.setHours(h, m, 0, 0); return d; };
                const cfg = { enabled: true, day: 'zen', night: 'noir', dayStart: '07:00', nightStart: '19:00' };
                const wrap = { ...cfg, dayStart: '20:00', nightStart: '06:00' };
                return [getAutoThemeFor(cfg, at(12, 0)), getAutoThemeFor(cfg, at(6, 59)), getAutoThemeFor(cfg, at(19, 0)), getAutoThemeFor(wrap, at(23, 0)), getAutoThemeFor(wrap, at(10, 0))];
            });
            assert.deepEqual(schedule, ['zen', 'noir', 'noir', 'zen', 'noir']);
            await page.locator('#btnThemes').click();
            const now = await page.evaluate(() => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); });
            const pad = n => String(n).padStart(2, '0'), hhmm = m => `${pad(Math.floor(((m + 1440) % 1440) / 60))}:${pad((m + 1440) % 60)}`;
            await page.locator('#themeAutoDay').selectOption('sakura');
            await page.locator('#themeAutoNight').selectOption('vhs');
            await page.locator('#themeAutoDayStart').fill(hhmm(now - 60));
            await page.locator('#themeAutoNightStart').fill(hhmm(now + 60));
            await page.locator('#themeAutoEnabled').check();
            assert.equal(await page.evaluate(() => localStorage.getItem('fluxo_theme')), 'sakura');
            assert.ok(await page.evaluate(() => document.body.classList.contains('theme-sakura')));
            assert.ok(JSON.parse(await page.evaluate(() => getFluxoLibraryBackupSnapshot().fluxo_theme_auto)).enabled);
            await page.locator('#themeCategory').selectOption('all');
            await page.locator('#themeSearchInput').fill('forest');
            await page.locator('[data-theme-id="forest"] .theme-select-button').click();
            assert.equal(await page.evaluate(() => readThemeAuto().enabled), false);
            assert.match(await page.locator('#themeAutoStatus').innerText(), /manualmente/);
            assert.equal(await page.evaluate(() => applyAutoThemeIfDue()), false);
            assert.equal(await page.evaluate(() => localStorage.getItem('fluxo_theme')), 'forest');
            await page.locator('#btnClearThemeSearch').click();
            await page.evaluate(() => { localStorage.removeItem('fluxo_theme_auto'); applyThemeClass('default'); localStorage.setItem('fluxo_theme', 'default'); });
        });
        await test('every theme keeps queue text and panel title legible', async () => {
            await page.evaluate(() => { queue = ['Um', 'Dois', 'Tres'].map((title, i) => ({ id: `c${i}`, title, artist: 'Audit' })); originalQueue = [...queue]; currentIndex = 0; });
            await page.locator('#btnThemes').click();
            const themes = await page.locator('.theme-result-item').evaluateAll(items => items.map(item => item.dataset.themeId));
            const issues = [];
            for (const theme of themes) {
                await page.evaluate(theme => applyThemeClass(theme), theme);
                await page.locator('#btnQueueView').click();
                await page.waitForTimeout(700);
                issues.push(...await page.evaluate(theme => {
                    const parse = c => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,\/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p[3] ?? 1 }; };
                    const lum = ({ r, g, b }) => [r, g, b].map(v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }).reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
                    const blend = (top, bottom) => ({ r: top.r * top.a + bottom.r * (1 - top.a), g: top.g * top.a + bottom.g * (1 - top.a), b: top.b * top.a + bottom.b * (1 - top.a), a: 1 });
                    const background = el => { const layers = []; for (let e = el; e; e = e.parentElement) { const cs = getComputedStyle(e); if (cs.backgroundImage !== 'none' && !layers.length) return null; const c = parse(cs.backgroundColor); if (c && c.a > 0) { layers.push(c); if (c.a >= 1) break; } } let acc = layers.pop() || { r: 255, g: 255, b: 255, a: 1 }; while (layers.length) acc = blend(layers.pop(), acc); return acc; };
                    return [['.result-item .result-info span', 'queue'], ['#panelTitle', 'title']].flatMap(([selector, label]) => {
                        const el = document.querySelector(selector); if (!el) return [];
                        const bg = background(el); if (!bg) return []; // gradients/images: covered by screenshots
                        let fg = parse(getComputedStyle(el).color); if (fg.a < 1) fg = blend(fg, bg);
                        const [hi, lo] = [lum(fg), lum(bg)].sort((a, b) => b - a), ratio = (hi + .05) / (lo + .05);
                        return ratio < 3 ? [{ theme, label, ratio: +ratio.toFixed(2) }] : [];
                    });
                }, theme));
            }
            await page.evaluate(() => applyThemeClass(localStorage.getItem('fluxo_theme') || 'default'));
            assert.deepEqual(issues, []);
        });
        await test('untrusted theme ids and web pages cannot break or take over the app', async () => {
            const stored = await page.evaluate(() => {
                const before = localStorage.getItem('fluxo_theme');
                handleRemoteControlAction({ action: 'theme', payload: { id: 'bad id' } });
                executePluginAction({ type: 'theme', value: 'x"y' });
                const result = [localStorage.getItem('fluxo_theme'), [...document.body.classList].some(name => /bad|x"y/.test(name))];
                applyThemeClass(before || 'default'); localStorage.setItem('fluxo_theme', before || 'default');
                return result;
            });
            assert.deepEqual(stored, ['default', false]);
            // Sent from Node, like Stream Deck; a browser tab adds the headers below.
            const base = await page.evaluate(async () => (await window.electronAPI.getAppInfo())?.controlServer?.url || 'http://127.0.0.1:38995');
            const status = async headers => (await fetch(`${base}/action/noop`, { method: 'POST', headers })).status;
            assert.equal(await status({}), 200);
            assert.equal(await status({ 'sec-fetch-site': 'cross-site' }), 403);
            assert.equal(await status({ origin: 'https://site.invalid' }), 403);
            const windows = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length);
            await page.evaluate(() => window.open('https://site.invalid/', '_blank'));
            await page.waitForTimeout(300);
            assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length), windows);
            assert.match(page.url(), /^file:/);
        });
        await test('no uncaught renderer exceptions', () => assert.deepEqual(errors, []));
        fs.writeFileSync(path.join(profile, 'results.json'), JSON.stringify({ failures, errors }, null, 2));
        console.log(JSON.stringify({ profile, failures, errors }));
        // On a headless CI display the final screenshot could hang forever after every test passed.
        await page.screenshot({ path: path.join(profile, 'audit.png'), timeout: 15000 }).catch(error => console.log('screenshot skipped:', error.message));
        assert.equal(failures.length, 0, 'Workflow regressions found');
    } finally {
        await Promise.race([app.close(), new Promise(resolve => setTimeout(resolve, 15000))]).catch(() => {});
    }
}
// Exit explicitly: a renderer or window left behind must not keep the job alive.
main().then(() => process.exit(process.exitCode || 0), error => { console.error(error.stack); process.exit(1); });
