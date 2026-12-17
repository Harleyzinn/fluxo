// End-to-end check of the music player with real audio, no network needed.
// It writes three short WAV files into a temporary "Fluxo Music" folder, points the
// app's Downloads folder at it, and drives the player through the UI like a person:
// offline library, play/pause, next/previous, seek, end of track, repeat, shuffle,
// volume, loudness, queue removal and the taskbar/phone state. Run:
//   ELECTRON_DISABLE_SANDBOX=1 xvfb-run -a node tools/player-e2e.cjs
const { _electron: electron } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const root = path.resolve(__dirname, '..');

function writeTone(file, frequency, seconds, amplitude) {
    const rate = 22050;
    const samples = Math.round(rate * seconds);
    const data = Buffer.alloc(samples * 2);
    for (let i = 0; i < samples; i++) {
        data.writeInt16LE(Math.round(Math.sin(2 * Math.PI * frequency * i / rate) * amplitude * 32767), i * 2);
    }
    const header = Buffer.alloc(44);
    header.write('RIFF', 0); header.writeUInt32LE(36 + data.length, 4); header.write('WAVE', 8);
    header.write('fmt ', 12); header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(1, 22);
    header.writeUInt32LE(rate, 24); header.writeUInt32LE(rate * 2, 28); header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34);
    header.write('data', 36); header.writeUInt32LE(data.length, 40);
    fs.writeFileSync(file, Buffer.concat([header, data]));
}

const results = [];
async function step(name, fn) {
    try {
        await fn();
        results.push({ name, ok: true });
        console.log(`PASS ${name}`);
    } catch (error) {
        results.push({ name, ok: false, error: error.message });
        console.log(`FAIL ${name}: ${error.message.split('\n')[0]}`);
    }
}

(async () => {
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'fluxo-player-'));
    const library = path.join(work, 'Fluxo Music');
    fs.mkdirSync(library, { recursive: true });
    // Names sort newest first in the library, so write them in reverse.
    writeTone(path.join(library, 'Banda C - Terceira.wav'), 660, 6, 0.5);
    await new Promise(resolve => setTimeout(resolve, 30));
    writeTone(path.join(library, 'Banda B - Segunda.wav'), 550, 6, 0.5);
    await new Promise(resolve => setTimeout(resolve, 30));
    writeTone(path.join(library, 'Banda A - Primeira.wav'), 440, 6, 0.08);

    const app = await electron.launch({ executablePath: require('electron'), args: [root, `--user-data-dir=${path.join(work, 'profile')}`] });
    const page = await app.firstWindow();
    const pageErrors = [];
    page.on('pageerror', error => {
        // Electron's own development-only security warning, not app code.
        if (!/Failed to construct 'URL': Invalid URL/.test(error.message)) pageErrors.push(error.message);
    });
    await page.waitForFunction(() => typeof currentHotkeys !== 'undefined');
    await app.evaluate(({ app: electronApp, BrowserWindow }, dir) => {
        electronApp.setPath('downloads', dir);
        BrowserWindow.getAllWindows()[0].setSize(1200, 800);
    }, work);
    await page.evaluate(() => localStorage.setItem('fluxo_continue_similar', 'off'));

    const state = () => page.evaluate(() => ({
        title: document.getElementById('title').textContent.trim(),
        artist: document.getElementById('artist').textContent.trim(),
        index: currentIndex,
        length: queue.length,
        paused: audioPlayer.paused,
        time: audioPlayer.currentTime,
        src: audioPlayer.src,
        error: audioPlayer.error?.code || 0
    }));
    const waitFor = (fn, arg, timeout = 8000) => page.waitForFunction(fn, arg, { timeout });

    await step('biblioteca offline lista os 3 arquivos', async () => {
        await page.locator('#btnFluxoLab').click();
        await page.locator('.lab-extra', { hasText: /Biblioteca offline/ }).click();
        await waitFor(() => document.querySelectorAll('.offline-track').length === 3);
        const names = await page.locator('.offline-track strong').allTextContents();
        assert.deepEqual(names, ['Primeira', 'Segunda', 'Terceira']);
    });

    await step('tocar tudo comeca a primeira musica', async () => {
        await page.locator('[data-offline="play"]').click();
        await waitFor(() => !audioPlayer.paused && audioPlayer.currentTime > 0.5);
        const now = await state();
        assert.equal(now.title, 'Primeira');
        assert.equal(now.artist, 'Banda A');
        assert.equal(now.length, 3);
        assert.match(now.src, /^http:\/\/127\.0\.0\.1:\d+\/local\//);
        assert.equal(now.error, 0);
    });

    await step('pausar e continuar', async () => {
        await page.locator('#playPauseBtn').click();
        await waitFor(() => audioPlayer.paused);
        const pausedAt = (await state()).time;
        await page.waitForTimeout(600);
        assert.ok(Math.abs((await state()).time - pausedAt) < 0.05, 'o tempo andou com a musica pausada');
        await page.locator('#playPauseBtn').click();
        await waitFor(t => !audioPlayer.paused && audioPlayer.currentTime > t + 0.2, pausedAt);
    });

    await step('proxima e anterior', async () => {
        await page.locator('#nextBtn').click();
        await waitFor(() => document.getElementById('title').textContent.trim() === 'Segunda' && !audioPlayer.paused);
        await page.locator('#prevBtn').click();
        await waitFor(() => document.getElementById('title').textContent.trim() === 'Primeira' && !audioPlayer.paused);
    });

    await step('clicar na barra de progresso avanca a musica', async () => {
        const box = await page.locator('#progressBar').boundingBox();
        await page.mouse.click(box.x + box.width * 0.75, box.y + box.height / 2);
        await waitFor(() => audioPlayer.currentTime > 3.5);
    });

    await step('fim da musica passa para a proxima sozinho', async () => {
        await waitFor(() => document.getElementById('title').textContent.trim() === 'Segunda' && !audioPlayer.paused, null, 10000);
    });

    await step('repetir uma vez recomeca a mesma musica', async () => {
        await page.locator('#loopBtn').click();
        await page.locator('#loopBtn').click();
        await waitFor(() => Number.isFinite(audioPlayer.duration) && audioPlayer.duration > 1);
        assert.equal(await page.evaluate(() => loopMode), 2);
        await page.evaluate(() => { audioPlayer.currentTime = Math.max(0, audioPlayer.duration - 0.4); });
        await waitFor(() => audioPlayer.currentTime < 2 && !audioPlayer.paused, null, 6000);
        assert.equal((await state()).title, 'Segunda');
        await page.locator('#loopBtn').click();
        assert.equal(await page.evaluate(() => loopMode), 0);
    });

    await step('fila termina e o player para', async () => {
        await page.locator('#nextBtn').click();
        await waitFor(() => document.getElementById('title').textContent.trim() === 'Terceira' && !audioPlayer.paused && Number.isFinite(audioPlayer.duration) && audioPlayer.duration > 1);
        await page.evaluate(() => { audioPlayer.currentTime = Math.max(0, audioPlayer.duration - 0.4); });
        await waitFor(() => audioPlayer.paused || audioPlayer.ended, null, 6000);
        await page.waitForTimeout(500);
        const now = await state();
        assert.equal(now.title, 'Terceira');
        assert.equal(now.index, 2);
    });

    await step('aleatorio mantem a atual e as 3 musicas', async () => {
        await page.locator('#prevBtn').click();
        await page.locator('#prevBtn').click();
        await waitFor(() => document.getElementById('title').textContent.trim() !== 'Terceira' && !audioPlayer.paused);
        const before = (await state()).title;
        await page.locator('#shuffleBtn').click();
        const after = await page.evaluate(() => ({ current: queue[currentIndex].title, titles: queue.map(track => track.title).sort(), active: document.getElementById('shuffleBtn').classList.contains('active') }));
        assert.equal(after.current, before);
        assert.deepEqual(after.titles, ['Primeira', 'Segunda', 'Terceira']);
        assert.ok(after.active);
        await page.locator('#shuffleBtn').click();
        assert.deepEqual(await page.evaluate(() => queue.map(track => track.title)), ['Primeira', 'Segunda', 'Terceira']);
    });

    await step('volume muda o audio e fica salvo', async () => {
        await page.locator('#volumeSlider').fill('0.35');
        const volume = await page.evaluate(() => [audioPlayer.volume, localStorage.getItem('fluxo_volume')]);
        assert.ok(Math.abs(volume[0] - 0.35) < 0.01);
        assert.equal(volume[1], '0.35');
    });

    await step('normalizacao sobe o volume da musica baixa', async () => {
        if (await page.evaluate(() => (document.getElementById('title').textContent.trim() !== 'Primeira'))) {
            await page.evaluate(() => loadAndPlayTrack(0));
        }
        await waitFor(() => document.getElementById('title').textContent.trim() === 'Primeira' && !audioPlayer.paused);
        await page.waitForTimeout(2500);
        const gain = await page.evaluate(() => window.FluxoLoudness?.currentGain());
        assert.ok(gain > 1.2, `ganho ${gain}`);
    });

    await step('tirar da fila remove a musica', async () => {
        await page.locator('#btnQueueView').click();
        const rows = page.locator('#resultsList .result-item');
        await waitFor(() => document.querySelectorAll('#resultsList .result-item').length === 3);
        const removeButton = rows.nth(2).locator('button', { hasText: /^X$/ });
        await removeButton.click();
        await waitFor(() => queue.length === 2);
        assert.deepEqual(await page.evaluate(() => queue.map(track => track.title)), ['Primeira', 'Segunda']);
    });

    await step('estado publico (celular, OBS, barra de tarefas) acompanha o player', async () => {
        await page.waitForTimeout(3200);
        const info = await page.evaluate(() => window.electronAPI.getAppInfo());
        const response = await fetch(`${info.controlServer.url}/obs/state`);
        const data = await response.json();
        assert.equal(data.title, 'Primeira');
        assert.equal(data.playing, true);
        assert.deepEqual(data.upNext, ['Segunda - Banda B']);
    });

    await step('nenhum erro de pagina', async () => {
        assert.deepEqual(pageErrors, []);
    });

    await app.close();
    fs.rmSync(work, { recursive: true, force: true });
    const failed = results.filter(result => !result.ok);
    console.log(JSON.stringify({ passed: results.length - failed.length, failed: failed.length }));
    process.exit(failed.length ? 1 : 0);
})().catch(error => {
    console.error(error);
    process.exit(1);
});
