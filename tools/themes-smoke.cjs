const { _electron: electron } = require('playwright');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');

async function main() {
    const root = path.resolve(__dirname, '..');
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'fluxo-themes-'));
    const packaged = process.env.FLUXO_EXECUTABLE;
    const app = await electron.launch({ executablePath: packaged || require('electron'), args: [...(packaged ? [] : [root]), `--user-data-dir=${profile}`] });
    const failures = [], errors = [];
    try {
        const page = await app.firstWindow();
        page.setDefaultTimeout(15000);
        page.on('pageerror', error => { if (!error.stack?.includes('logSecurityWarnings')) errors.push(error.message); });
        await page.waitForFunction(() => typeof currentHotkeys !== 'undefined');
        await page.evaluate(() => {
            prefetchStream = () => {}; smartPrefetchUpcoming = () => {};
            const titles = ['Carnaval', 'Botas Verdes de Neon', 'Morgana', 'Lana', 'Fantasia Sombria', 'Acustico', 'Chuva', 'Noite'];
            queue = titles.map((title, i) => ({ id: `fixture-${i}`, title, artist: 'Kamaitachi', thumbnail: 'https://i.ytimg.com/vi/a7SkWyLhLbY/hqdefault.jpg' }));
            originalQueue = [...queue];
            titleEl.innerText = 'Carnaval'; artistEl.innerText = 'Kamaitachi';
            coverEl.style.backgroundImage = `url('${queue[0].thumbnail}')`; coverIcon.style.display = 'none';
        });
        const themes = await page.evaluate(volume => (volume === '11' ? VOLUME_ELEVEN_THEMES : volume === '10' ? VOLUME_TEN_THEMES : volume === '9' ? VOLUME_NINE_THEMES : volume === '8' ? VOLUME_EIGHT_THEMES : volume === 'r' ? REWORKED_THEMES : volume === '7' ? VOLUME_SEVEN_THEMES : volume === '6' ? VOLUME_SIX_THEMES : volume === '5' ? VOLUME_FIVE_THEMES : volume === '4' ? VOLUME_FOUR_THEMES : volume === '3' ? VOLUME_THREE_THEMES : volume === '2' ? VOLUME_TWO_THEMES : COLLECTION_THEMES).map(theme => theme.id), process.env.FLUXO_THEME_VOLUME || 'all');
        // FLUXO_THEME_SHARD=2/4 checks every fourth theme starting at the second, so CI can split the run.
        const shard = /^(\d+)\/(\d+)$/.exec(process.env.FLUXO_THEME_SHARD || '');
        if (shard) {
            const [part, total] = [Number(shard[1]), Number(shard[2])];
            themes.splice(0, themes.length, ...themes.filter((_, index) => index % total === part - 1));
        }
        async function checkButton(id, context) {
            const state = await page.locator(`#${id}`).evaluate(el => {
                const r = el.getBoundingClientRect();
                const visible = r.width > 0 && r.height > 0 && r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight + 1 && r.right <= innerWidth + 1;
                const target = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
                return { visible, reachable: !!target && (el === target || el.contains(target)), rect: { x: r.x, y: r.y, width: r.width, height: r.height } };
            });
            if (!state.visible || !state.reachable) failures.push({ context, id, ...state });
        }
        for (const [width, height] of [[1200, 800], [800, 600]]) {
            await app.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0].setSize(...size), [width, height]);
            for (const theme of themes) {
                await page.locator('#btnThemes').click();
                await page.locator('#themeSearchInput').fill(theme);
                await page.locator(`[data-theme-id="${theme}"] .theme-select-button`).click();
                const widgetPalette = await page.evaluate(() => {
                    const payload = getCurrentThemePayload(), style = getComputedStyle(document.body);
                    return { accent: payload.palette.accent, expected: style.getPropertyValue('--neon-cyan').trim(), badge: payload.badge };
                });
                if (widgetPalette.accent !== widgetPalette.expected || !widgetPalette.badge || widgetPalette.badge === 'FLUXO THEME') failures.push({ context: `${theme}/${width}/widget`, ...widgetPalette });
                await page.locator('#btnQueueView').click();
                await page.waitForTimeout(350);
                for (const id of ['playPauseBtn', 'prevBtn', 'nextBtn', 'shuffleBtn', 'loopBtn', 'autoMixBtn', 'crossfadeBtn', 'btnSpeedFx', 'btnToggleVideo', 'btnPiP', 'btnFullscreen', 'volumeSlider', 'btnSearch', 'searchInput']) await checkButton(id, `${theme}/${width}/queue`);
                await page.screenshot({ path: path.join(profile, `${theme}-${width}-queue.png`) });
                await page.locator('#btnEQ').click();
                await page.waitForTimeout(100);
                const overflow = await page.locator('#resultsList').evaluate(el => el.scrollWidth > el.clientWidth + 3);
                if (overflow) failures.push({ context: `${theme}/${width}/equalizer`, overflow });
                await page.locator('.eq-band').last().scrollIntoViewIfNeeded();
                await page.screenshot({ path: path.join(profile, `${theme}-${width}-eq.png`) });
                await page.locator('#btnPartyMode').click();
                await page.waitForTimeout(300);
                for (const id of ['playPauseBtn', 'prevBtn', 'nextBtn', 'btnExitParty']) await checkButton(id, `${theme}/${width}/party`);
                await page.screenshot({ path: path.join(profile, `${theme}-${width}-party.png`) });
                await page.locator('#btnExitParty').click();
                await page.locator('#btnMiniPlayer').click();
                await page.waitForTimeout(300);
                for (const id of ['playPauseBtn', 'btnExitMini', 'btnPinMini']) await checkButton(id, `${theme}/${width}/mini`);
                await page.screenshot({ path: path.join(profile, `${theme}-${width}-mini.png`) });
                await page.locator('#btnExitMini').click();
                await page.waitForTimeout(300);
                console.log('Checked', theme, width);
            }
        }
        fs.writeFileSync(path.join(profile, 'results.json'), JSON.stringify({ failures, errors }, null, 2));
        console.log(JSON.stringify({ profile, failures, errors }));
        assert.deepEqual(errors, []);
        assert.deepEqual(failures, []);
    } finally { await Promise.race([app.close(), new Promise(resolve => setTimeout(resolve, 15000))]).catch(() => {}); }
}
main().then(() => process.exit(process.exitCode || 0), error => { console.error(error.stack); process.exit(1); });
