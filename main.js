const { app, BrowserWindow, ipcMain, globalShortcut, shell, nativeImage, Tray, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { Readable } = require('stream');
const { execFile } = require('child_process');
const express = require('express');
const ytSearch = require('yt-search');
const { autoUpdater } = require('electron-updater'); // <-- ATUALIZADOR
const packageConfig = require('./package.json');
let DiscordRPC = null;
try {
    DiscordRPC = require('discord-rpc');
} catch (error) {
    console.log('Discord RPC indisponivel:', error.message);
}

// =========================================================================
// CORREÇÃO DEFINITIVA: EXTRA RESOURCES
// O ASAR esmaga executáveis. Essa rota tira o yt-dlp do ASAR e coloca na raiz do app.
// =========================================================================
const isPackaged = app.isPackaged;
function resolveYtDlpPath() {
  const candidates = isPackaged
    ? [
        path.join(process.resourcesPath, 'yt-dlp-bin', 'yt-dlp.exe'),
        path.join(process.resourcesPath, 'app.asar.unpacked', 'node_modules', 'yt-dlp-exec', 'bin', 'yt-dlp.exe')
      ]
    : [
        path.join(__dirname, 'node_modules', 'yt-dlp-exec', 'bin', 'yt-dlp.exe')
      ];

  return candidates.find(candidate => fs.existsSync(candidate)) || candidates[0];
}

const ytDlpPath = resolveYtDlpPath();
const jsRuntimePath = isPackaged
    ? path.join(process.resourcesPath, 'yt-dlp-bin', 'deno.exe')
    : path.join(__dirname, 'vendor', 'deno', 'deno.exe');

// Importa e vincula o yt-dlp ao caminho correto
const ytDlpBinary = require('yt-dlp-exec').create(ytDlpPath);
const ytDlp = (target, flags = {}, options = {}) => ytDlpBinary(target, {
    ignoreConfig: true,
    jsRuntimes: `deno:${jsRuntimePath}`,
    socketTimeout: 10,
    retries: 1,
    extractorRetries: 1,
    ...flags
}, { windowsHide: true, ...options });

function warmupYtDlp() {
    const startedAt = Date.now();
    ytDlpWarmupStatus = {
        ok: false,
        done: false,
        version: '',
        elapsedMs: 0,
        error: ''
    };

    if (!fs.existsSync(ytDlpPath)) {
        ytDlpWarmupStatus = {
            ok: false,
            done: true,
            version: '',
            elapsedMs: Date.now() - startedAt,
            error: 'yt-dlp.exe nao encontrado no pacote.'
        };
        return;
    }

    execFile(ytDlpPath, ['--version'], { timeout: 12000 }, (error, stdout, stderr) => {
        ytDlpWarmupStatus = {
            ok: !error,
            done: true,
            version: String(stdout || '').trim(),
            elapsedMs: Date.now() - startedAt,
            error: error ? String(stderr || error.message || error).slice(0, 600) : ''
        };
        if (error) console.log('Warmup do yt-dlp falhou:', ytDlpWarmupStatus.error);
        else console.log(`Warmup do yt-dlp ok (${ytDlpWarmupStatus.version}) em ${ytDlpWarmupStatus.elapsedMs}ms`);
    });
}

let mainWindow;
let normalBounds;
const STREAM_CACHE_TTL_MS = 45 * 60 * 1000;
const STREAM_PROXY_TTL_MS = 50 * 60 * 1000;
const SOUNDCLOUD_CLIENT_ID_TTL_MS = 6 * 60 * 60 * 1000;
const STREAM_CHUNK_BYTES = 1024 * 1024;
const streamUrlCache = new Map();
const streamUrlInflight = new Map();
const streamProxyEntries = new Map();
let ytDlpWarmupStatus = {
    ok: false,
    done: false,
    version: '',
    elapsedMs: 0,
    error: ''
};
let soundCloudClientId = '';
let soundCloudClientIdExpiresAt = 0;
let soundCloudClientIdRequest = null;

function withDeadline(promise, timeoutMs, label) {
    let timer;
    return Promise.race([
        promise,
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`${label}: timeout`)), timeoutMs); })
    ]).finally(() => clearTimeout(timer));
}

function fetchMedia(url, options = {}, timeoutMs = 8000) {
    return fetch(url, { ...options, signal: options.signal || AbortSignal.timeout(timeoutMs) });
}
let discordClient = null;
let discordLoginPromise = null;
let discordReady = false;
let lastDiscordPresenceRequest = null;
let discordRetryTimer = null;
let nextDiscordConnectAt = 0;
const discordClientId = packageConfig.discordClientId || '1487787955186565250';
const FLUXO_RPC_URL = packageConfig.homepage || 'https://github.com/Harleyzinn/fluxo';
let floatingWidgetWindow = null;
let streamerOverlayWindow = null;
let lastNowPlayingPayload = null;
let controlServer = null;
let controlServerStartup = null;
let controlServerInfo = {
    enabled: false,
    host: '127.0.0.1',
    port: null,
    url: '',
    lastError: ''
};
let discordStatus = {
    clientId: discordClientId,
    state: DiscordRPC ? 'idle' : 'unavailable',
    lastError: DiscordRPC ? '' : 'Pacote discord-rpc indisponivel.',
    buttonsSent: false,
    buttonsAccepted: false,
    lastButtons: [],
    payloadMode: 'sem botoes',
    lastUpdatedAt: null
};

function setDiscordStatus(patch) {
    discordStatus = {
        ...discordStatus,
        ...patch,
        clientId: discordClientId,
        lastUpdatedAt: new Date().toISOString()
    };

    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('discord-status-update', discordStatus);
    }
}

function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    }[char]));
}

function serializeForInlineScript(value) {
    return JSON.stringify(value).replace(/[<>&\u2028\u2029]/g, char => ({
        '<': '\\u003c',
        '>': '\\u003e',
        '&': '\\u0026',
        '\u2028': '\\u2028',
        '\u2029': '\\u2029'
    }[char]));
}

function stripCssString(value) {
    return String(value || '')
        .trim()
        .replace(/^['"]|['"]$/g, '')
        .replace(/\\"/g, '"')
        .trim();
}

function sanitizeWidgetClass(value) {
    return String(value || 'default').toLowerCase().replace(/[^a-z0-9_-]/g, '') || 'default';
}

function sanitizeWidgetCssValue(value, fallback) {
    const raw = String(value || '').trim();
    if (!raw) return fallback;
    if (/[<>;{}]/.test(raw) || /javascript:/i.test(raw) || /url\s*\(/i.test(raw)) return fallback;
    return raw.slice(0, 900);
}

function sanitizeWidgetFont(value, fallback = '"Segoe UI", Arial, sans-serif') {
    const raw = String(value || '').trim();
    if (!raw) return fallback;
    if (/[^a-zA-Z0-9\s"',._-]/.test(raw)) return fallback;
    return raw.slice(0, 160);
}

function getNowPlayingThemeStyle(payload = {}, isOverlay = false) {
    const theme = payload.theme || {};
    const palette = theme.palette || {};
    const themeId = sanitizeWidgetClass(theme.id || 'default');
    const accent = sanitizeWidgetCssValue(palette.accent, '#00ffcc');
    const secondary = sanitizeWidgetCssValue(palette.secondary, '#ff0055');
    const tertiary = sanitizeWidgetCssValue(palette.tertiary, '#ff00ff');
    const text = sanitizeWidgetCssValue(palette.text, '#f4f7fb');
    const muted = sanitizeWidgetCssValue(palette.muted, '#aeb6c2');
    const bg = sanitizeWidgetCssValue(palette.bg, '#05070c');
    const panel = sanitizeWidgetCssValue(palette.panel, 'rgba(5,7,12,.92)');
    const overlay = sanitizeWidgetCssValue(palette.overlay, panel);
    const partyBg = sanitizeWidgetCssValue(palette.partyBg, overlay);
    const partyFx = sanitizeWidgetCssValue(palette.partyFx, 'linear-gradient(90deg, transparent, rgba(255,255,255,.08), transparent)');
    const line = sanitizeWidgetCssValue(palette.line, `1px solid ${accent}`);
    const radius = sanitizeWidgetCssValue(palette.radius, '10px');
    const coverRadius = sanitizeWidgetCssValue(palette.coverRadius, radius);
    const coverBorder = sanitizeWidgetCssValue(palette.coverBorder, line);
    const coverFilter = sanitizeWidgetCssValue(palette.coverFilter, 'none');
    const meterFill = sanitizeWidgetCssValue(palette.meterFill, `linear-gradient(90deg, ${accent}, ${secondary})`);
    const font = sanitizeWidgetFont(palette.font);
    const rawLabel = isOverlay
        ? (theme.partyLabel || theme.badge || 'FLUXO OBS OVERLAY')
        : (theme.badge || theme.partyLabel || 'FLUXO WIDGET');
    const rawSigil = theme.sigil || 'FLX';

    return {
        themeId,
        accent,
        secondary,
        tertiary,
        text,
        muted,
        bg,
        surface: isOverlay ? partyBg : overlay,
        fx: isOverlay ? partyFx : 'linear-gradient(90deg, rgba(255,255,255,.05) 0 1px, transparent 1px 42px), radial-gradient(circle at 18% 20%, rgba(255,255,255,.08), transparent 24%)',
        line,
        radius,
        coverRadius,
        coverBorder,
        coverFilter,
        meterFill,
        font,
        label: stripCssString(rawLabel).slice(0, 64) || (isOverlay ? 'FLUXO OBS OVERLAY' : 'FLUXO WIDGET'),
        sigil: stripCssString(rawSigil).slice(0, 18) || 'FLX'
    };
}

function normalizeYouTubeTarget(input) {
    const raw = extractFirstHttpUrl(input);
    if (!raw) return '';
    if (/^https?:\/\//i.test(raw)) return raw;
    if (/^[a-zA-Z0-9_-]{11}$/.test(raw)) return `https://www.youtube.com/watch?v=${raw}`;
    return `ytsearch1:${raw}`;
}

function isDirectYouTubeTarget(input) {
    const raw = extractFirstHttpUrl(input);
    const parsed = getParsedMediaUrl(raw);
    return (parsed && isYouTubeHost(parsed.hostname)) || /^[a-zA-Z0-9_-]{11}$/.test(raw);
}

function isDirectSoundCloudTarget(input) {
    const parsed = getParsedMediaUrl(input);
    return Boolean(parsed && isSoundCloudHost(parsed.hostname));
}

function sanitizeFileName(name, fallback = 'Fluxo Track') {
    let safe = String(name || fallback)
        .replace(/[\u0000-\u001f\u007f]/g, '')
        .replace(/[\\/:*?"<>|]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 140)
        // Windows drops trailing dots and spaces, and "." or ".." would climb out of the folder.
        .replace(/^[.\s]+|[.\s]+$/g, '');

    // Names Windows reserves for devices cannot be used as files, with or without an extension.
    if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i.test(safe)) safe = `_${safe}`;
    return safe || fallback;
}

// yt-dlp reads the output path as a template: a literal % must be doubled.
function escapeYtDlpTemplate(value) {
    return String(value).replace(/%/g, '%%');
}

function getTrackTargetFromPayload(track) {
    if (!track) return '';
    const url = String(track.url || '').trim();
    if (url && !/spotify\.com|spotify\.link/i.test(url)) return normalizeYouTubeTarget(url);
    if (track.videoId) return normalizeYouTubeTarget(track.videoId);
    if (track.soundcloudId || /^soundcloud:/i.test(String(track.id || ''))) return normalizeYouTubeTarget(url || track.id);

    const id = String(track.id || '').trim();
    if (/^[a-zA-Z0-9_-]{11}$/.test(id) || /^https?:\/\//i.test(id)) return normalizeYouTubeTarget(id);
    if (/^ghost_|^spotify:/i.test(id) || /spotify\.com|spotify\.link/i.test(url)) return normalizeYouTubeTarget(track.query || track.title || '');

    return normalizeYouTubeTarget(track.query || track.title || id || '');
}

function formatSecondsLabel(seconds) {
    const total = Math.max(0, Math.floor(Number(seconds) || 0));
    const minutes = Math.floor(total / 60);
    const rest = total % 60;
    return `${minutes}:${rest < 10 ? '0' : ''}${rest}`;
}

function getFriendlyMediaError(error) {
    const message = String(error?.stderr || error?.message || error || '').replace(/\r/g, '');
    const lower = message.toLowerCase();

    if (lower.includes('drm protected')) {
        return 'Esse video tem DRM/protecao e nao permite converter ou cortar sample.';
    }
    if (lower.includes('private video')) {
        return 'Esse video esta privado e nao pode ser processado.';
    }
    if (lower.includes('video unavailable') || lower.includes('not available')) {
        return 'Esse video nao esta disponivel para processamento.';
    }
    if (lower.includes('sign in') || lower.includes('age-restricted')) {
        return 'O YouTube bloqueou esse video por login, idade ou restricao regional.';
    }
    if (lower.includes('ffmpeg') && (lower.includes('not found') || lower.includes('no such file'))) {
        return 'FFmpeg nao foi encontrado para finalizar a conversao.';
    }

    const usefulLine = message
        .split('\n')
        .map(line => line.trim())
        .find(line => line && !line.startsWith('Command failed:') && !line.startsWith('C:\\'));

    return usefulLine || 'Falha ao processar essa midia.';
}

function renderNowPlayingWidgetHtml(payload = {}, mode = 'widget') {
    const title = payload.title || 'Fluxo Music';
    const artist = payload.artist || 'Aguardando musica';
    const thumbnail = /^https?:\/\/[^\s"'<>]+$/i.test(String(payload.thumbnail || '').trim())
        ? String(payload.thumbnail || '').trim()
        : '';
    const progress = Math.max(0, Math.min(100, Number(payload.progressPercent) || 0));
    const current = payload.currentTimeLabel || '0:00';
    const duration = payload.durationLabel || '0:00';
    const isOverlay = mode === 'streamer';
    const theme = getNowPlayingThemeStyle(payload, isOverlay);
    const themeClass = `theme-${theme.themeId}`;
    const initialPayload = serializeForInlineScript({
        title,
        artist,
        thumbnail,
        progressPercent: progress,
        currentTimeLabel: current,
        durationLabel: duration
    });

    return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
:root {
    --accent:${theme.accent};
    --secondary:${theme.secondary};
    --tertiary:${theme.tertiary};
    --text:${theme.text};
    --muted:${theme.muted};
    --bg:${theme.bg};
    --surface:${theme.surface};
    --fx:${theme.fx};
    --line:${theme.line};
    --radius:${theme.radius};
    --cover-radius:${theme.coverRadius};
    --cover-border:${theme.coverBorder};
    --cover-filter:${theme.coverFilter};
    --meter-fill:${theme.meterFill};
    --font:${theme.font};
}
* { box-sizing:border-box; }
html, body { margin:0; width:100%; height:100%; background:transparent; overflow:hidden; font-family:var(--font), "Segoe UI", Arial, sans-serif; color:var(--text); }
body { -webkit-font-smoothing:antialiased; }
.wrap { position:relative; box-sizing:border-box; width:100%; height:100%; display:flex; align-items:center; gap:${isOverlay ? '18px' : '13px'}; padding:${isOverlay ? '18px 24px' : '12px'}; background:var(--surface); border:var(--line); border-radius:var(--radius); box-shadow:0 18px 54px rgba(0,0,0,.48), 0 0 34px color-mix(in srgb, var(--accent), transparent 78%); -webkit-app-region:drag; isolation:isolate; overflow:hidden; }
.wrap::before { content:""; position:absolute; inset:0; pointer-events:none; background:var(--fx); background-size:56px 56px; opacity:.72; z-index:-1; }
.wrap::after { content:""; position:absolute; left:0; right:0; bottom:0; height:3px; background:linear-gradient(90deg,var(--accent),var(--secondary),var(--tertiary)); box-shadow:0 0 18px var(--accent); pointer-events:none; }
.cover { flex:0 0 ${isOverlay ? '92px' : '64px'}; width:${isOverlay ? '92px' : '64px'}; height:${isOverlay ? '92px' : '64px'}; display:flex; align-items:center; justify-content:center; background-size:cover; background-position:center; border:var(--cover-border); border-radius:var(--cover-radius); box-shadow:0 16px 38px rgba(0,0,0,.46), 0 0 24px color-mix(in srgb, var(--secondary), transparent 72%); filter:var(--cover-filter); overflow:hidden; }
.cover.empty { color:var(--accent); background:linear-gradient(135deg, color-mix(in srgb, var(--accent), transparent 88%), rgba(0,0,0,.5)); font-weight:900; letter-spacing:2px; text-shadow:0 0 14px var(--accent); }
.cover span { max-width:100%; overflow:hidden; text-overflow:ellipsis; }
.meta { min-width:0; flex:1; position:relative; }
.kicker { color:var(--accent); font-size:${isOverlay ? '12px' : '10px'}; font-weight:900; letter-spacing:1.4px; text-transform:uppercase; margin-bottom:5px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.title { font-size:${isOverlay ? '28px' : '17px'}; line-height:1.05; font-weight:900; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; text-shadow:0 0 18px color-mix(in srgb, var(--accent), transparent 74%); }
.artist { color:var(--muted); font-size:${isOverlay ? '17px' : '12px'}; margin-top:5px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.bar { height:${isOverlay ? '7px' : '5px'}; background:color-mix(in srgb, var(--text), transparent 88%); margin-top:${isOverlay ? '12px' : '9px'}; overflow:hidden; border-radius:999px; border:1px solid color-mix(in srgb, var(--accent), transparent 72%); }
.fill { height:100%; width:0%; background:var(--meter-fill); box-shadow:0 0 18px var(--accent); transition:width .28s ease; }
.time { margin-top:5px; color:color-mix(in srgb, var(--text), transparent 20%); font-size:${isOverlay ? '13px' : '11px'}; font-weight:700; }
.sigil { flex:0 0 ${isOverlay ? '96px' : '42px'}; min-width:0; display:flex; align-items:center; justify-content:center; color:var(--secondary); font-size:${isOverlay ? '18px' : '10px'}; font-weight:900; letter-spacing:1px; text-transform:uppercase; opacity:.72; text-align:center; text-shadow:0 0 18px color-mix(in srgb, var(--secondary), transparent 44%); }
.close { position:absolute; top:6px; right:8px; width:22px; height:22px; border:1px solid color-mix(in srgb, var(--text), transparent 78%); background:rgba(0,0,0,.28); color:var(--text); border-radius:4px; -webkit-app-region:no-drag; cursor:pointer; opacity:.28; transition:.18s ease; z-index:2; }
.wrap:hover .close { opacity:.92; }
body.streamer .close { opacity:0; }
body.streamer .wrap:hover .close { opacity:.74; }
body.widget .sigil { flex-basis:34px; font-size:9px; }
body.theme-default .wrap { clip-path:polygon(10px 0,100% 0,100% calc(100% - 10px),calc(100% - 10px) 100%,0 100%,0 10px); }
body.theme-minecraft .wrap { image-rendering:pixelated; border:4px solid #111; box-shadow:inset 4px 4px 0 rgba(255,255,255,.12), inset -5px -5px 0 rgba(0,0,0,.45), 0 16px 0 rgba(0,0,0,.24); }
body.theme-minecraft .cover, body.theme-minecraft .bar, body.theme-minecraft .close { border-radius:0; }
body.theme-minecraft .wrap::after { height:9px; background:repeating-linear-gradient(90deg,#202020 0 48px,var(--accent) 48px 54px,#202020 54px 102px); }
body.theme-darkbrotherhood .wrap { box-shadow:inset 0 0 90px rgba(157,0,24,.18), 0 24px 70px rgba(0,0,0,.7); }
body.theme-darkbrotherhood .sigil { color:var(--accent); font-family:Georgia, serif; }
body.theme-error .wrap { box-shadow:inset 0 0 0 2px rgba(255,255,255,.55), 12px 12px 0 rgba(0,0,0,.36); }
body.theme-error .wrap::before { opacity:.9; background:linear-gradient(180deg, rgba(255,255,255,.14) 0 2px, transparent 2px 7px), var(--fx); }
body.theme-error .bar { border-radius:0; }
body.theme-matrix .wrap { font-family:"Fira Code", monospace; text-shadow:0 0 10px color-mix(in srgb, var(--accent), transparent 48%); }
body.theme-matrix .wrap::before { opacity:.88; background:repeating-linear-gradient(90deg, rgba(0,255,65,.14) 0 1px, transparent 1px 18px), repeating-linear-gradient(0deg, transparent 0 15px, rgba(0,255,65,.08) 15px 16px); }
body.theme-souleater .wrap { transform:skewX(-1deg); border-radius:18px 6px 22px 8px; box-shadow:-9px 9px 0 color-mix(in srgb, var(--secondary), transparent 44%), 0 20px 60px rgba(0,0,0,.6); }
body.theme-souleater .wrap::before { opacity:.92; background:radial-gradient(circle at 80% 16%, #ffcf32 0 42px, transparent 44px), var(--fx); }
body.theme-adolla .wrap { background:linear-gradient(180deg, rgba(245,245,245,.94), rgba(18,18,18,.92) 30%, #020202); color:#fff; border:2px solid rgba(255,255,255,.86); }
body.theme-adolla .wrap::before { opacity:.9; background:radial-gradient(ellipse at 50% 100%, rgba(255,255,255,.46), transparent 42%), repeating-linear-gradient(112deg, rgba(255,255,255,.18) 0 7px, rgba(0,0,0,.18) 7px 15px, transparent 15px 34px); }
body.theme-adolla .fill { background:linear-gradient(90deg,#fff,#8c8c8c,#050505); }
body.theme-persona5 .wrap { clip-path:polygon(0 0,96% 0,100% 19%,98% 100%,4% 100%,0 82%); border:3px solid #fff; }
body.theme-persona5 .cover { transform:rotate(-2deg); box-shadow:8px 8px 0 var(--accent), -5px -5px 0 #fff; }
body.theme-hollowknight .cover { border-radius:42% 42% 24% 24%; }
body.theme-eldenring .wrap::before { background:repeating-radial-gradient(circle at 50% 38%, color-mix(in srgb, var(--accent), transparent 72%) 0 1px, transparent 1px 26px), var(--fx); }
body.theme-zelda .wrap { clip-path:polygon(0 0,calc(100% - 16px) 0,100% 16px,100% 100%,16px 100%,0 calc(100% - 16px)); }
body.theme-onepiece .cover { border-radius:50%; }
body.theme-naruto .wrap { border-radius:8px 24px 8px 24px; }
body.theme-jujutsu .wrap::before { background:radial-gradient(circle at 70% 15%, color-mix(in srgb, var(--accent), transparent 58%), transparent 24%), repeating-linear-gradient(105deg, transparent 0 46px, rgba(255,255,255,.055) 46px 48px); }
body.theme-aot .wrap { box-shadow:inset 0 0 0 6px rgba(213,208,189,.08), 0 22px 54px rgba(0,0,0,.58); }
body.theme-evangelion .wrap { clip-path:polygon(0 0,92% 0,100% 28%,100% 100%,8% 100%,0 72%); }
body.theme-undertale .wrap { border:3px solid #fff; box-shadow:none; }
body.theme-undertale .bar { border:2px solid #fff; border-radius:0; }
</style>
</head>
<body class="${isOverlay ? 'streamer' : 'widget'} ${themeClass}">
<div class="wrap">
<button class="close" onclick="window.close()">x</button>
<div class="cover" id="cover"><span id="coverText"></span></div>
<div class="meta">
<div class="kicker">${escapeHtml(theme.label)}</div>
<div class="title" id="title"></div>
<div class="artist" id="artist"></div>
<div class="bar"><div class="fill"></div></div>
<div class="time"><span id="current"></span> / <span id="duration"></span></div>
</div>
<div class="sigil">${escapeHtml(theme.sigil)}</div>
</div>
<script>
const initialPayload = ${initialPayload};
function clampProgress(value) {
    return Math.max(0, Math.min(100, Number(value) || 0));
}
function safeImageUrl(value) {
    const url = String(value || '').trim();
    return /^https?:\\/\\/[^\\s"'<>]+$/i.test(url) ? url : '';
}
function applyPayload(payload) {
    document.getElementById('title').textContent = payload.title || 'Fluxo Music';
    document.getElementById('artist').textContent = payload.artist || 'Aguardando musica';
    document.getElementById('current').textContent = payload.currentTimeLabel || '0:00';
    document.getElementById('duration').textContent = payload.durationLabel || '0:00';
    document.querySelector('.fill').style.width = clampProgress(payload.progressPercent) + '%';

    const cover = document.getElementById('cover');
    const coverText = document.getElementById('coverText');
    const imageUrl = safeImageUrl(payload.thumbnail);
    cover.classList.toggle('empty', !imageUrl);
    cover.style.backgroundImage = imageUrl ? 'url("' + imageUrl.replace(/"/g, '%22') + '")' : '';
    coverText.textContent = imageUrl ? '' : 'FLX';
}
window.__applyFluxoPayload = applyPayload;
applyPayload(initialPayload);
</script>
</body>
</html>`;
}

function updateAuxNowPlayingWindows() {
    if (!lastNowPlayingPayload) return;

    const targets = [
        { win: floatingWidgetWindow, mode: 'widget' },
        { win: streamerOverlayWindow, mode: 'streamer' }
    ];

    for (const target of targets) {
        if (!target.win || target.win.isDestroyed()) continue;
        const html = renderNowPlayingWidgetHtml(lastNowPlayingPayload, target.mode);
        target.win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    }
}

function openNowPlayingWindow(mode = 'widget') {
    const isStreamer = mode === 'streamer';
    const existing = isStreamer ? streamerOverlayWindow : floatingWidgetWindow;
    if (existing && !existing.isDestroyed()) {
        existing.show();
        existing.focus();
        return true;
    }

    const win = new BrowserWindow({
        width: isStreamer ? 760 : 360,
        height: isStreamer ? 132 : 96,
        minWidth: isStreamer ? 520 : 280,
        minHeight: isStreamer ? 100 : 80,
        frame: false,
        transparent: true,
        alwaysOnTop: true,
        resizable: true,
        skipTaskbar: false,
        backgroundColor: '#00000000',
        icon: path.join(__dirname, 'icon.ico')
    });

    if (isStreamer) streamerOverlayWindow = win;
    else floatingWidgetWindow = win;

    win.on('closed', () => {
        if (isStreamer) streamerOverlayWindow = null;
        else floatingWidgetWindow = null;
    });

    updateAuxNowPlayingWindows();
    return true;
}

function getBestThumbnail(info) {
    if (Array.isArray(info?.thumbnails) && info.thumbnails.length > 0) {
        const sorted = [...info.thumbnails].sort((a, b) => (b.width || 0) - (a.width || 0));
        return sorted[0]?.url || info.thumbnail || '';
    }
    return info?.thumbnail || '';
}

function extractFirstHttpUrl(input) {
    const raw = String(input || '').trim();
    const match = raw.match(/https?:\/\/[^\s<>"']+/i);
    return (match ? match[0] : raw).replace(/[)\],.;]+$/g, '');
}

function getParsedMediaUrl(input) {
    const raw = extractFirstHttpUrl(input);
    try {
        return new URL(raw);
    } catch {
        return null;
    }
}

function isYouTubeHost(hostname) {
    const host = String(hostname || '').replace(/^www\./i, '').toLowerCase();
    return host === 'youtu.be'
        || host === 'youtube.com'
        || host === 'music.youtube.com'
        || host === 'm.youtube.com'
        || host.endsWith('.youtube.com')
        || host === 'youtube-nocookie.com'
        || host.endsWith('.youtube-nocookie.com');
}

function getYouTubeVideoId(input) {
    const raw = extractFirstHttpUrl(input);
    if (/^[a-zA-Z0-9_-]{11}$/.test(raw)) return raw;

    const parsed = getParsedMediaUrl(raw);
    if (!parsed || !isYouTubeHost(parsed.hostname)) return '';

    const pathname = parsed.pathname || '';
    if (parsed.hostname.replace(/^www\./i, '').toLowerCase() === 'youtu.be') {
        return pathname.split('/').filter(Boolean)[0] || '';
    }

    const queryId = parsed.searchParams.get('v');
    if (queryId) return queryId;

    const match = pathname.match(/\/(?:embed|shorts|live)\/([a-zA-Z0-9_-]{11})/i);
    return match?.[1] || '';
}

function getYouTubeListId(input) {
    const parsed = getParsedMediaUrl(input);
    if (!parsed || !isYouTubeHost(parsed.hostname)) return '';
    return parsed.searchParams.get('list') || '';
}

function isSoundCloudHost(hostname) {
    const host = String(hostname || '').replace(/^www\./i, '').toLowerCase();
    return host === 'soundcloud.com'
        || host.endsWith('.soundcloud.com')
        || host === 'on.soundcloud.com'
        || host.endsWith('.on.soundcloud.com')
        || host === 'snd.sc'
        || host.endsWith('.snd.sc')
        || host === 'soundcloud.app.goo.gl'
        || host.endsWith('.soundcloud.app.goo.gl');
}

function isSoundCloudShortHost(hostname) {
    const host = String(hostname || '').replace(/^www\./i, '').toLowerCase();
    return host === 'on.soundcloud.com'
        || host.endsWith('.on.soundcloud.com')
        || host === 'snd.sc'
        || host.endsWith('.snd.sc')
        || host === 'soundcloud.app.goo.gl'
        || host.endsWith('.soundcloud.app.goo.gl');
}

function mapYtDlpInfo(info, fallbackSource = 'YouTube') {
    if (!info) return null;
    const id = info.id || info.video_id || '';
    const source = info.extractor_key || info.extractor || fallbackSource;
    const artist = info.uploader || info.channel || info.artist || info.creator || fallbackSource;
    const webpageUrl = info.webpage_url || info.original_url || (isDirectSoundCloudTarget(info.url) ? info.url : '');

    return {
        id: id || webpageUrl,
        title: info.title || 'Sem titulo',
        url: webpageUrl || (id ? `https://www.youtube.com/watch?v=${id}` : ''),
        duration: info.duration_string || info.timestamp || formatSecondsLabel(info.duration) || '',
        thumbnail: getBestThumbnail(info),
        artist,
        author: artist,
        source: /soundcloud/i.test(source || webpageUrl) ? 'SoundCloud' : 'YouTube'
    };
}

function formatMillisecondsLabel(ms) {
    return formatSecondsLabel(Math.round((Number(ms) || 0) / 1000));
}

function getBestSoundCloudArtwork(track) {
    const artwork = track?.artwork_url || track?.user?.avatar_url || '';
    return artwork ? String(artwork).replace(/-large\./, '-t500x500.') : '';
}

function mapSoundCloudTrack(track) {
    if (!track || track.kind !== 'track') return null;
    const id = track.id ? `soundcloud:${track.id}` : track.permalink_url;
    const artist = track.user?.username || track.publisher_metadata?.artist || 'SoundCloud';

    return {
        id,
        soundcloudId: track.id || '',
        title: track.title || 'Faixa do SoundCloud',
        url: track.permalink_url || '',
        duration: formatMillisecondsLabel(track.duration),
        thumbnail: getBestSoundCloudArtwork(track),
        artist,
        author: artist,
        source: 'SoundCloud'
    };
}

async function resolveRedirectUrl(input) {
    const raw = extractFirstHttpUrl(input);
    if (!/^https?:\/\//i.test(raw)) return raw;

    try {
        const res = await fetch(raw, {
            method: 'HEAD',
            redirect: 'follow',
            headers: { 'User-Agent': 'Mozilla/5.0' }
        });
        return res.url || raw;
    } catch {
        const res = await fetch(raw, {
            redirect: 'follow',
            headers: { 'User-Agent': 'Mozilla/5.0' }
        });
        return res.url || raw;
    }
}

async function resolveSoundCloudUrl(input) {
    const raw = extractFirstHttpUrl(input);
    const parsed = getParsedMediaUrl(raw);
    if (!parsed || !isSoundCloudShortHost(parsed.hostname)) return raw;

    try {
        const resolved = await resolveRedirectUrl(raw);
        return isDirectSoundCloudTarget(resolved) ? resolved : raw;
    } catch (error) {
        console.log('Falha ao resolver link curto do SoundCloud:', error.message);
        return raw;
    }
}

async function getSoundCloudClientId(forceRefresh = false) {
    if (!forceRefresh && soundCloudClientId && Date.now() < soundCloudClientIdExpiresAt) {
        return soundCloudClientId;
    }
    if (soundCloudClientIdRequest) return soundCloudClientIdRequest;
    soundCloudClientIdRequest = discoverSoundCloudClientId();
    try { return await soundCloudClientIdRequest; }
    finally { soundCloudClientIdRequest = null; }
}

async function discoverSoundCloudClientId() {
    const fallbackClientId = 'IRnK0myxxLJdwXXjybXQo71mXyDGpaM6';

    try {
        const html = await (await fetchMedia('https://soundcloud.com/', {
            headers: { 'User-Agent': 'Mozilla/5.0' }
        })).text();
        const scripts = [...html.matchAll(/<script[^>]+src=["']([^"']+\.js)["']/gi)]
            .map(match => match[1])
            .filter(src => /sndcdn\.com\/assets\//i.test(src))
            .reverse();

        for (const src of scripts.slice(0, 12)) {
            const scriptUrl = src.startsWith('//') ? `https:${src}` : src;
            const js = await (await fetchMedia(scriptUrl, {
                headers: { 'User-Agent': 'Mozilla/5.0' }
            })).text();
            const match = js.match(/client_id\s*[:=]\s*["']([a-zA-Z0-9_-]{20,})["']/)
                || js.match(/client_id=([a-zA-Z0-9_-]{20,})/)
                || js.match(/clientId\s*[:=]\s*["']([a-zA-Z0-9_-]{20,})["']/);

            if (match?.[1]) {
                soundCloudClientId = match[1];
                soundCloudClientIdExpiresAt = Date.now() + SOUNDCLOUD_CLIENT_ID_TTL_MS;
                return soundCloudClientId;
            }
        }
    } catch (error) {
        console.log('Falha ao descobrir client_id do SoundCloud:', error.message);
    }

    soundCloudClientId = fallbackClientId;
    soundCloudClientIdExpiresAt = Date.now() + (30 * 60 * 1000);
    return soundCloudClientId;
}

async function fetchSoundCloudApi(pathname, params = {}, retry = true) {
    const clientId = await getSoundCloudClientId(!retry);
    const url = new URL(pathname, 'https://api-v2.soundcloud.com');
    Object.entries({ ...params, client_id: clientId }).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, value);
    });

    const response = await fetchMedia(url.toString(), {
        headers: {
            'Accept': 'application/json',
            'User-Agent': 'Mozilla/5.0'
        }
    });

    if ((response.status === 401 || response.status === 403) && retry) {
        await response.body?.cancel();
        soundCloudClientId = '';
        soundCloudClientIdExpiresAt = 0;
        return fetchSoundCloudApi(pathname, params, false);
    }

    if (!response.ok) {
        await response.body?.cancel();
        throw new Error(`SoundCloud API HTTP ${response.status}`);
    }

    return response.json();
}

async function resolveSoundCloudResource(input) {
    const resolvedUrl = await resolveSoundCloudUrl(input);
    return fetchSoundCloudApi('/resolve', { url: resolvedUrl });
}

async function searchSoundCloudTracks(query, limit = 6) {
    const data = await fetchSoundCloudApi('/search/tracks', {
        q: String(query || '').trim(),
        limit
    });

    return (data?.collection || [])
        .map(mapSoundCloudTrack)
        .filter(track => track && track.url);
}

async function getSoundCloudTranscodingUrl(transcoding) {
    const clientId = await getSoundCloudClientId();
    const response = await fetchMedia(`${transcoding.url}?client_id=${clientId}`, {
        headers: {
            'Accept': 'application/json',
            'User-Agent': 'Mozilla/5.0'
        }
    });

    if (!response.ok) return null;
    const data = await response.json();
    return data?.url || null;
}

async function isPlayableHlsUrl(url) {
    if (!/\.m3u8/i.test(String(url || ''))) return true;

    try {
        const response = await fetchMedia(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
        if (!response.ok) return false;
        const manifest = await response.text();
        return !/METHOD=SAMPLE-AES|KEYFORMAT=/i.test(manifest);
    } catch {
        return false;
    }
}

function scoreSoundCloudTranscoding(transcoding) {
    const protocol = transcoding?.format?.protocol || '';
    const preset = transcoding?.preset || '';
    if (protocol === 'progressive') return 0;
    if (protocol === 'hls' && /^mp3/i.test(preset)) return 1;
    if (protocol === 'hls') return 2;
    return 99;
}

async function getSoundCloudStreamUrl(input) {
    const resource = await resolveSoundCloudResource(input);
    const track = resource?.kind === 'track' ? resource : null;
    if (!track) return null;

    const candidates = (track.media?.transcodings || [])
        .filter(transcoding => transcoding?.url && ['progressive', 'hls'].includes(transcoding?.format?.protocol))
        .sort((a, b) => scoreSoundCloudTranscoding(a) - scoreSoundCloudTranscoding(b));

    for (const transcoding of candidates) {
        const streamUrl = await getSoundCloudTranscodingUrl(transcoding);
        if (streamUrl && await isPlayableHlsUrl(streamUrl)) return streamUrl;
    }

    return null;
}

function mapYtSearchVideo(video) {
    if (!video) return null;
    const id = video.videoId || video.id || getYouTubeVideoId(video.url);
    const url = video.url || (id ? `https://www.youtube.com/watch?v=${id}` : '');
    const author = video.author?.name || video.author || video.channel || 'YouTube';

    return {
        id: id || url,
        videoId: id,
        title: video.title || 'Sem titulo',
        url,
        duration: video.timestamp || video.duration?.timestamp || formatSecondsLabel(video.seconds || video.duration?.seconds),
        thumbnail: video.thumbnail || video.image || (id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : ''),
        artist: author,
        author,
        source: 'YouTube'
    };
}

async function searchYouTubeWithYtSearch(query, limit = 10) {
    const results = await withDeadline(ytSearch(query), 8000, 'YouTube');
    return (results?.videos || [])
        .slice(0, limit)
        .map(mapYtSearchVideo)
        .filter(track => track && track.url);
}

async function fetchYouTubeOEmbedTrack(videoId) {
    if (!videoId) return null;

    const videoUrl = `https://www.youtube.com/watch?v=${videoId}`;
    const response = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(videoUrl)}&format=json`);
    if (!response.ok) return null;

    const data = await response.json();
    return {
        id: videoId,
        videoId,
        title: data?.title || 'Video do YouTube',
        url: videoUrl,
        duration: '',
        thumbnail: data?.thumbnail_url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        artist: data?.author_name || 'YouTube',
        author: data?.author_name || 'YouTube',
        source: 'YouTube'
    };
}

async function extractYouTubeMetadataWithYtSearch(input) {
    const target = normalizeYouTubeTarget(input);
    const listId = getYouTubeListId(target);
    const videoId = getYouTubeVideoId(target);

    if (listId) {
        try {
            const playlist = await ytSearch({ listId });
            const tracks = (playlist?.videos || [])
                .map(mapYtSearchVideo)
                .filter(track => track && track.url);

            if (tracks.length > 0) {
                return {
                    title: playlist?.title || 'Playlist do YouTube',
                    tracks,
                    source: 'YouTube',
                    isCollection: true
                };
            }
        } catch (playlistError) {
            console.log('yt-search playlist/mix falhou:', playlistError.message);
        }
    }

    if (videoId) {
        let track = null;

        try {
            const video = await ytSearch({ videoId });
            track = mapYtSearchVideo({
                ...video,
                videoId,
                url: video?.url || `https://www.youtube.com/watch?v=${videoId}`
            });
        } catch (videoError) {
            console.log('yt-search video falhou:', videoError.message);
        }

        if (!track?.url) {
            try {
                track = await fetchYouTubeOEmbedTrack(videoId);
            } catch (oembedError) {
                console.log('YouTube oEmbed falhou:', oembedError.message);
            }
        }

        if (track?.url) {
            return {
                title: track.title,
                tracks: [track],
                source: 'YouTube',
                isCollection: false
            };
        }
    }

    return null;
}

async function extractSoundCloudTracks(url) {
    const target = await resolveSoundCloudUrl(url);

    try {
        const resource = await resolveSoundCloudResource(target);
        const collectionTracks = Array.isArray(resource?.tracks) ? resource.tracks : [];
        const tracks = (resource?.kind === 'track' ? [resource] : collectionTracks)
            .map(mapSoundCloudTrack)
            .filter(track => track && track.url);

        if (tracks.length > 0) {
            return {
                title: resource?.title || (tracks.length > 1 ? 'Playlist do SoundCloud' : 'SoundCloud'),
                tracks,
                source: 'SoundCloud',
                isCollection: tracks.length > 1 || resource?.kind === 'playlist' || resource?.kind === 'system-playlist'
            };
        }
    } catch (apiError) {
        console.log('SoundCloud API falhou, tentando yt-dlp:', apiError.message);
    }

    let output = null;
    try {
        output = await ytDlp(target, {
            dumpSingleJson: true,
            noWarnings: true,
            ignoreErrors: true
        });
    } catch (error) {
        console.log('yt-dlp falhou ao importar SoundCloud:', error.message);
        return {
            title: 'SoundCloud',
            tracks: [],
            source: 'SoundCloud',
            isCollection: false
        };
    }

    const entries = Array.isArray(output?.entries) && output.entries.length > 0 ? output.entries.filter(Boolean) : [output].filter(Boolean);
    const tracks = entries
        .map(entry => mapYtDlpInfo({
            ...entry,
            extractor_key: entry?.extractor_key || output?.extractor_key || 'SoundCloud'
        }, 'SoundCloud'))
        .filter(track => track && track.url);

    return {
        title: output?.title || 'SoundCloud',
        tracks,
        source: 'SoundCloud',
        isCollection: tracks.length > 1
    };
}

function isYouTubeCollectionTarget(input) {
    const parsed = getParsedMediaUrl(input);
    if (!parsed || !isYouTubeHost(parsed.hostname)) return false;
    return Boolean(parsed.searchParams.get('list'))
        || /^\/playlist\/?$/i.test(parsed.pathname)
        || /^\/mix\/?$/i.test(parsed.pathname);
}

async function extractYouTubeTracks(input) {
    const target = normalizeYouTubeTarget(input);
    const isCollection = isYouTubeCollectionTarget(target);
    let metadataOnly = null;
    try {
        metadataOnly = await extractYouTubeMetadataWithYtSearch(target);
        if (!isCollection && metadataOnly?.tracks?.length) return metadataOnly;
    } catch (metadataError) {
        console.log('yt-search por ID/lista falhou, tentando yt-dlp:', metadataError.message);
    }

    const options = {
        dumpSingleJson: true,
        noWarnings: true,
        ignoreErrors: true,
        socketTimeout: 10
    };

    if (isCollection) {
        options.flatPlaylist = true;
    } else {
        options.noPlaylist = true;
    }

    let output = null;
    try {
        output = await ytDlp(target, options);
    } catch (error) {
        console.log('yt-dlp falhou ao importar YouTube:', error.message);
        if (metadataOnly?.tracks?.length) return metadataOnly;
        return {
            title: isCollection ? 'Playlist do YouTube' : 'YouTube',
            tracks: [],
            source: 'YouTube',
            isCollection
        };
    }

    const entries = Array.isArray(output?.entries) && output.entries.length > 0 ? output.entries : [output];
    const tracks = entries
        .map(entry => mapYtDlpInfo({
            ...entry,
            extractor_key: entry?.extractor_key || output?.extractor_key || 'YouTube'
        }, 'YouTube'))
        .filter(track => track && (track.url || track.id));

    return {
        title: output?.title || metadataOnly?.title || (isCollection ? 'Playlist do YouTube' : 'YouTube'),
        tracks,
        source: 'YouTube',
        isCollection: isCollection || tracks.length > 1
    };
}

async function searchWithYtDlp(query, limit = 10) {
    const output = await ytDlp(`ytsearch${limit}:${query}`, {
        dumpSingleJson: true,
        noWarnings: true,
        flatPlaylist: true,
        ignoreErrors: true,
        socketTimeout: 10
    }, { timeout: 15000 });

    const entries = Array.isArray(output?.entries) ? output.entries.filter(Boolean) : [output].filter(Boolean);
    return entries.map(mapYtDlpInfo).filter(track => track && track.id);
}

function getFormatForQuality(quality = 'audio') {
    if (quality === 'audio') {
        return 'bestaudio[ext=m4a]/bestaudio/best';
    }

    const heightMap = {
        video: 720,
        '360p': 360,
        '720p': 720,
        '1080p': 1080,
        '1440p': 1440,
        best: 2160
    };
    const height = heightMap[quality] || 720;

    return [
        `best[height<=${height}][vcodec!=none][acodec!=none][ext=mp4]`,
        `best[height<=${height}][vcodec!=none][acodec!=none]`,
        '22',
        '18',
        'best[vcodec!=none][acodec!=none]',
        'best'
    ].join('/');
}

function getMaxHeightForQuality(quality = 'audio') {
    const heightMap = {
        video: 720,
        '360p': 360,
        '720p': 720,
        '1080p': 1080,
        '1440p': 1440,
        best: 2160
    };

    return heightMap[quality] || null;
}

function pickPlayableUrl(output, wantsVideo, maxHeight = null) {
    if (!output) return null;

    const hasPlayableVideo = output.vcodec && output.vcodec !== 'none' && output.acodec && output.acodec !== 'none';
    if (output.url && (!wantsVideo || hasPlayableVideo)) return output.url;

    const formats = Array.isArray(output.formats) ? output.formats : [];
    if (wantsVideo) {
        // Modern YouTube serves separate HLS audio/video renditions. Hand the
        // master playlist to Hls.js so it selects and synchronizes both.
        const hlsVideo = formats.find(format => format.manifest_url && /^m3u8/.test(format.protocol || '')
            && format.vcodec && format.vcodec !== 'none' && (!maxHeight || format.height <= maxHeight));
        if (hlsVideo) return hlsVideo.manifest_url;
    }
    const playable = formats
        .filter(format => {
            if (!format.url) return false;
            if (wantsVideo) {
                const withinHeight = !maxHeight || !format.height || format.height <= maxHeight;
                return withinHeight && format.vcodec && format.vcodec !== 'none' && format.acodec && format.acodec !== 'none';
            }
            return format.acodec && format.acodec !== 'none';
        })
        .sort((a, b) => {
            const aScore = (a.height || 0) * 100000 + (a.abr || a.tbr || 0);
            const bScore = (b.height || 0) * 100000 + (b.abr || b.tbr || 0);
            return bScore - aScore;
        });

    return playable[0]?.url || null;
}

function getExtractorAttempts() {
    return [
        { extractorArgs: 'youtube:skip=translated_subs' },
        { extractorArgs: 'youtube:player_client=web_safari;skip=translated_subs' }
    ];
}

function getStreamCacheKey(target, quality) {
    return `${target}::${quality || 'audio'}`;
}

function readCachedStreamUrl(key) {
    const cached = streamUrlCache.get(key);
    if (!cached) return null;
    if (Date.now() >= cached.expiresAt) {
        streamUrlCache.delete(key);
        return null;
    }
    return cached.url;
}

function writeCachedStreamUrl(key, url) {
    if (!url) return;
    let expiresAt = Date.now() + STREAM_CACHE_TTL_MS;
    try {
        const expires = Number(new URL(url).searchParams.get('expire')) * 1000;
        if (expires > 0) expiresAt = Math.min(expiresAt, expires - 60000);
    } catch { /* Non-HTTP sources have no signed expiry. */ }
    if (streamUrlCache.size >= 200) streamUrlCache.delete(streamUrlCache.keys().next().value);
    streamUrlCache.set(key, { url, createdAt: Date.now(), expiresAt });
}

function getUpstreamRange(url, range) {
    const host = new URL(url).hostname;
    if (!/(^|\.)googlevideo\.com$/i.test(host)) return range;
    // Googlevideo rejects open-ended ranges on some clients. Chromium requests
    // the next partial response as needed, including after a seek.
    const match = /^bytes=(\d+)-(\d*)$/.exec(range || 'bytes=0-');
    if (!match) return range;
    const start = Number(match[1]);
    const end = match[2] ? Math.min(Number(match[2]), start + STREAM_CHUNK_BYTES - 1) : start + STREAM_CHUNK_BYTES - 1;
    return `bytes=${start}-${end}`;
}

function shouldProxyStreamUrl(url) {
    const value = String(url || '').trim();
    if (!/^https?:\/\//i.test(value)) return false;

    try {
        const parsed = new URL(value);
        const host = parsed.hostname.toLowerCase();
        if (host === '127.0.0.1' || host === 'localhost') return false;
    } catch {
        return false;
    }

    return !/\.m3u8(?:$|[?#])/i.test(value);
}

function cleanupStreamProxyEntries() {
    const now = Date.now();
    for (const [token, entry] of streamProxyEntries) {
        if (!entry || now - entry.createdAt > STREAM_PROXY_TTL_MS) {
            streamProxyEntries.delete(token);
        }
    }
}

function createStreamProxyUrl(upstreamUrl, target = '', quality = 'audio') {
    if (!shouldProxyStreamUrl(upstreamUrl) || !controlServerInfo.url) return upstreamUrl;

    cleanupStreamProxyEntries();
    const token = crypto.randomBytes(18).toString('hex');
    streamProxyEntries.set(token, {
        url: upstreamUrl,
        target: String(target || '').slice(0, 360),
        quality: String(quality || 'audio').slice(0, 32),
        createdAt: Date.now()
    });

    return `${controlServerInfo.url}/stream/${token}`;
}

function setStreamProxyCorsHeaders(res) {
    res.set({
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
        'Access-Control-Allow-Headers': 'Range, Accept, Content-Type',
        'Access-Control-Expose-Headers': 'Accept-Ranges, Content-Encoding, Content-Length, Content-Range, Content-Type',
        'Cross-Origin-Resource-Policy': 'cross-origin'
    });
}

// ========================================================
// Theme colors from the album cover. The page cannot read pixels of a cover served
// without CORS, so the main process downloads it, shrinks it and picks a palette.
// ========================================================
const COVER_PALETTE_MAX_BYTES = 6 * 1024 * 1024;

function rgbToHex(r, g, b) {
    return '#' + [r, g, b].map(value => Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, '0')).join('');
}

function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const l = (max + min) / 2;
    if (max === min) return [0, 0, l];
    const d = max - min;
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [h * 60, s, l];
}

function hslToRgb(h, s, l) {
    const k = n => (n + h / 30) % 12;
    const a = s * Math.min(l, 1 - l);
    const f = n => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    return [f(0) * 255, f(8) * 255, f(4) * 255];
}

function relativeLuminance([r, g, b]) {
    const channel = value => {
        const v = value / 255;
        return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrastRatio(a, b) {
    const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
}

// pixels: raw BGRA bytes (what nativeImage.toBitmap returns).
function computeCoverPalette(pixels) {
    const buckets = new Map();
    for (let i = 0; i + 3 < pixels.length; i += 4) {
        if (pixels[i + 3] < 128) continue;
        const r = pixels[i + 2], g = pixels[i + 1], b = pixels[i];
        const key = (r >> 4) << 8 | (g >> 4) << 4 | (b >> 4);
        const bucket = buckets.get(key) || { r: 0, g: 0, b: 0, n: 0 };
        bucket.r += r; bucket.g += g; bucket.b += b; bucket.n += 1;
        buckets.set(key, bucket);
    }
    const colors = [...buckets.values()].map(bucket => {
        const rgb = [bucket.r / bucket.n, bucket.g / bucket.n, bucket.b / bucket.n];
        const [h, s, l] = rgbToHsl(...rgb);
        return { rgb, h, s, l, n: bucket.n };
    });
    if (!colors.length) throw new Error('Capa sem cores legiveis.');
    const dominant = [...colors].sort((a, b) => b.n - a.n)[0];
    const vivid = colors.filter(color => color.s > 0.25 && color.l > 0.18 && color.l < 0.85)
        .sort((a, b) => b.n * (0.4 + b.s) - a.n * (0.4 + a.s));
    const hueGap = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
    const first = vivid[0] || { h: dominant.h, s: Math.max(0.55, dominant.s) };
    const second = vivid.find(color => hueGap(color.h, first.h) > 40) || { h: (first.h + 150) % 360, s: first.s };

    const bgHue = dominant.s > 0.12 ? dominant.h : first.h;
    const bgSat = Math.min(0.45, Math.max(0.12, dominant.s * 0.6));
    const bg = hslToRgb(bgHue, bgSat, 0.06);
    const panel = hslToRgb(bgHue, bgSat, 0.1);
    const text = hslToRgb(bgHue, 0.12, 0.93);
    const muted = hslToRgb(bgHue, 0.12, 0.68);
    // Accents get lighter until they read on the panel.
    const readable = ({ h, s }) => {
        let l = 0.55;
        let rgb = hslToRgb(h, Math.min(0.95, Math.max(0.5, s)), l);
        while (contrastRatio(rgb, panel) < 4.5 && l < 0.9) {
            l += 0.04;
            rgb = hslToRgb(h, Math.min(0.95, Math.max(0.5, s)), l);
        }
        return rgb;
    };
    return {
        bg: rgbToHex(...bg), panel: rgbToHex(...panel), text: rgbToHex(...text), muted: rgbToHex(...muted),
        accent: rgbToHex(...readable(first)), second: rgbToHex(...readable(second))
    };
}

function isPublicImageUrl(rawUrl) {
    try {
        const url = new URL(String(rawUrl || ''));
        if (url.protocol !== 'https:' || url.username || url.password) return false;
        const host = url.hostname.toLowerCase();
        if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) return false;
        if (/^[\d.]+$/.test(host) || host.includes(':') || host.startsWith('[')) return false;
        return true;
    } catch {
        return false;
    }
}

async function getCoverPalette(rawUrl) {
    if (!isPublicImageUrl(rawUrl)) throw new Error('Essa faixa nao tem capa online para tirar as cores.');
    const res = await fetch(rawUrl, { signal: AbortSignal.timeout(10000), redirect: 'follow' });
    if (!res.ok) throw new Error(`Capa indisponivel (HTTP ${res.status}).`);
    if (!isPublicImageUrl(res.url || rawUrl)) throw new Error('A capa redirecionou para um endereco nao permitido.');
    if (Number(res.headers.get('content-length')) > COVER_PALETTE_MAX_BYTES) throw new Error('Capa grande demais.');
    const buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.length > COVER_PALETTE_MAX_BYTES) throw new Error('Capa grande demais.');
    const image = nativeImage.createFromBuffer(buffer);
    if (image.isEmpty()) throw new Error('Nao foi possivel ler a imagem da capa.');
    return computeCoverPalette(image.resize({ width: 32, height: 32, quality: 'good' }).toBitmap());
}

// ========================================================
// Offline library: audio files already saved in Downloads/Fluxo Music.
// Tracks carry a "local:<relative path>" id; the main process alone maps it
// back to a file inside the library folder and serves it by a random token.
// ========================================================
const LOCAL_AUDIO_EXTENSIONS = new Set(['.mp3', '.m4a', '.aac', '.ogg', '.opus', '.wav', '.flac', '.webm']);
const LOCAL_LIBRARY_MAX_FILES = 4000;
const LOCAL_LIBRARY_MAX_DEPTH = 4;
const localFileTokens = new Map();
const localFileTokenByPath = new Map();

function getLocalLibraryRoot() {
    return path.join(app.getPath('downloads'), 'Fluxo Music');
}

function isLocalTrackPayload(track) {
    return Boolean(track && typeof track === 'object' && /^local:/i.test(String(track.id || '')));
}

function resolveLocalLibraryFile(localId) {
    const relative = String(localId || '').replace(/^local:/i, '').replace(/\\/g, '/');
    if (!relative || relative.includes('\0')) return null;
    const root = path.resolve(getLocalLibraryRoot());
    const absolute = path.resolve(root, relative);
    if (!absolute.startsWith(root + path.sep)) return null;
    if (!LOCAL_AUDIO_EXTENSIONS.has(path.extname(absolute).toLowerCase())) return null;
    return absolute;
}

function parseLocalFileName(fileName) {
    const base = path.basename(fileName, path.extname(fileName)).replace(/_/g, ' ').trim();
    const parts = base.split(/\s+[-–]\s+/);
    if (parts.length >= 2) {
        return { artist: parts.shift().trim() || 'Arquivo local', title: parts.join(' - ').trim() || base };
    }
    return { artist: 'Arquivo local', title: base || 'Faixa local' };
}

async function scanLocalLibrary() {
    const root = path.resolve(getLocalLibraryRoot());
    const tracks = [];
    async function walk(dir, depth) {
        if (depth > LOCAL_LIBRARY_MAX_DEPTH || tracks.length >= LOCAL_LIBRARY_MAX_FILES) return;
        let entries = [];
        try {
            entries = await fs.promises.readdir(dir, { withFileTypes: true });
        } catch {
            return;
        }
        for (const entry of entries) {
            if (tracks.length >= LOCAL_LIBRARY_MAX_FILES) return;
            if (entry.name.startsWith('.')) continue;
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) {
                await walk(full, depth + 1);
            } else if (entry.isFile() && LOCAL_AUDIO_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
                let stat = null;
                try { stat = await fs.promises.stat(full); } catch { continue; }
                const relative = path.relative(root, full).split(path.sep).join('/');
                const folder = path.dirname(relative) === '.' ? '' : path.dirname(relative);
                tracks.push({
                    id: `local:${relative}`,
                    ...parseLocalFileName(entry.name),
                    album: folder,
                    source: 'local',
                    size: stat.size,
                    modifiedAt: stat.mtimeMs
                });
            }
        }
    }
    await walk(root, 0);
    tracks.sort((a, b) => b.modifiedAt - a.modifiedAt);
    return { root, tracks, truncated: tracks.length >= LOCAL_LIBRARY_MAX_FILES };
}

function createLocalFileUrl(absolutePath) {
    if (!controlServerInfo.url) return null;
    let token = localFileTokenByPath.get(absolutePath);
    if (!token) {
        token = crypto.randomBytes(18).toString('hex');
        localFileTokenByPath.set(absolutePath, token);
        localFileTokens.set(token, absolutePath);
    }
    return `${controlServerInfo.url}/local/${token}`;
}

async function resolveLocalTrackStream(track, quality = 'audio') {
    const absolute = resolveLocalLibraryFile(track.id);
    if (!absolute) throw new Error('Arquivo local invalido.');
    try {
        await fs.promises.access(absolute, fs.constants.R_OK);
    } catch {
        throw new Error('Arquivo local nao encontrado. Ele foi movido ou apagado?');
    }
    const url = createLocalFileUrl(absolute);
    if (!url) throw new Error('Servidor local ainda iniciando. Tente de novo.');
    return { url, target: track.id, source: 'local', quality };
}

function handleLocalFileRequest(req, res) {
    setStreamProxyCorsHeaders(res);
    if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.status(405).end();
        return;
    }
    const absolute = localFileTokens.get(String(req.params.token || ''));
    if (!absolute) {
        res.status(404).end();
        return;
    }
    res.sendFile(absolute, { acceptRanges: true, dotfiles: 'deny', cacheControl: false }, (error) => {
        if (error && !res.headersSent) res.status(404).end();
    });
}

async function handleStreamProxyRequest(req, res) {
    setStreamProxyCorsHeaders(res);
    if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
    }

    cleanupStreamProxyEntries();
    const entry = streamProxyEntries.get(req.params.token);
    if (!entry) {
        res.status(410).send('Fluxo stream expirado. Tente tocar a musica de novo.');
        return;
    }

    const upstreamHeaders = {
        'User-Agent': 'Mozilla/5.0',
        'Accept': req.headers.accept || '*/*'
    };
    const range = getUpstreamRange(entry.url, req.headers.range);
    if (range) upstreamHeaders.Range = range;
    entry.createdAt = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    res.once('close', () => controller.abort());

    try {
        const upstream = await fetch(entry.url, {
            method: req.method === 'HEAD' ? 'HEAD' : 'GET',
            redirect: 'follow',
            headers: upstreamHeaders,
            signal: controller.signal
        });
        clearTimeout(timer);

        res.status(upstream.status);
        const passthroughHeaders = [
            'accept-ranges',
            'content-length',
            'content-range',
            'content-type',
            'last-modified'
        ];
        passthroughHeaders.forEach(name => {
            const value = upstream.headers.get(name);
            if (value) res.setHeader(name, value);
        });
        res.setHeader('Cache-Control', 'private, max-age=240');

        if (req.method === 'HEAD') {
            await upstream.body?.cancel();
            res.end();
            return;
        }

        if (!upstream.ok && upstream.status !== 206) {
            streamUrlCache.delete(getStreamCacheKey(normalizeYouTubeTarget(entry.target), entry.quality));
            const body = await upstream.text().catch(() => '');
            res.send(body || `Falha no upstream do stream (${upstream.status}).`);
            return;
        }

        if (!upstream.body) {
            res.end();
            return;
        }

        Readable.fromWeb(upstream.body).on('error', error => {
            if (res.destroyed || controller.signal.aborted) return;
            console.log('Fluxo stream proxy falhou:', error.message);
            if (!res.headersSent) res.status(502);
            res.end();
        }).pipe(res);
    } catch (error) {
        if (res.destroyed) return;
        console.log('Fluxo stream proxy upstream falhou:', error.message);
        if (!res.headersSent) {
            res.status(502).send('Falha ao abrir stream no proxy local.');
        } else {
            res.end();
        }
    } finally {
        clearTimeout(timer);
    }
}

function extractFirstUrl(output) {
    return String(output || '')
        .split(/\r?\n/)
        .map(line => line.trim())
        .find(line => /^https?:\/\//i.test(line)) || null;
}

async function getStreamUrlFast(target, quality, format) {
    let lastError = null;
    for (const attempt of getExtractorAttempts()) {
        try {
            const output = await ytDlp(target, {
                getUrl: true,
                noWarnings: true,
                noPlaylist: true,
                format,
                socketTimeout: 8,
                retries: 1,
                extractorRetries: 1,
                ...attempt
            }, { timeout: 15000, windowsHide: true });

            const streamUrl = extractFirstUrl(output);
            if (streamUrl) return streamUrl;
        } catch (error) {
            lastError = error;
            console.log(`Extração rápida falhou (${quality}):`, getFriendlyMediaError(error));
        }
    }

    if (lastError) throw new Error(getFriendlyMediaError(lastError));
    return null;
}

async function getStreamUrlWithMetadata(target, quality, format, wantsVideo, maxHeight) {
    for (const attempt of getExtractorAttempts()) {
        try {
            const output = await ytDlp(target, {
                print: '%(.{url,formats,requested_formats,vcodec,acodec})j',
                skipDownload: true,
                noWarnings: true,
                noPlaylist: true,
                format: wantsVideo ? 'bestaudio/best' : format,
                socketTimeout: 8,
                retries: 1,
                extractorRetries: 1,
                ...attempt
            }, { timeout: 15000, windowsHide: true });

            const streamUrl = pickPlayableUrl(output, wantsVideo, maxHeight);
            if (streamUrl) return streamUrl;
        } catch (error) {
            console.log(`Falha ao obter stream (${quality}):`, getFriendlyMediaError(error));
        }
    }

    return null;
}

async function ytDlpWithExtractorFallback(target, options, label = 'yt-dlp') {
    let lastError = null;

    for (const attempt of getExtractorAttempts()) {
        try {
            return await ytDlp(target, {
                ...options,
                ...attempt
            });
        } catch (error) {
            lastError = error;
            console.log(`${label} falhou (${attempt.extractorArgs}):`, error.message);
        }
    }

    throw lastError || new Error(`${label} falhou em todos os extractors.`);
}

function stripYtSearchPrefix(target) {
    const match = String(target || '').match(/^ytsearch\d*:(.+)$/i);
    return match ? match[1].trim() : '';
}

function normalizeLookupText(value) {
    return String(value || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
}

function getTrackSearchTextFromPayload(payload, primaryTarget = '') {
    if (!payload || typeof payload === 'string') {
        return stripYtSearchPrefix(primaryTarget || payload);
    }

    const title = String(payload.title || payload.name || payload.query || '').trim();
    const query = String(payload.query || '').trim();
    const artistRaw = String(payload.artist || payload.author || payload.channel || payload.uploader || '').trim();
    const artist = /^(desconhecido|youtube|soundcloud|importado do spotify)$/i.test(artistRaw) ? '' : artistRaw;

    if (query && query !== title) return query;
    if (title && artist && !normalizeLookupText(title).includes(normalizeLookupText(artist))) {
        return `${artist} ${title}`.replace(/\s+/g, ' ').trim();
    }
    return title || query || stripYtSearchPrefix(primaryTarget);
}

function addUniqueStreamCandidate(candidates, target, source = 'candidate') {
    const normalized = normalizeYouTubeTarget(target);
    if (!normalized) return;
    const key = normalized.toLowerCase();
    if (candidates.some(candidate => candidate.key === key)) return;
    candidates.push({ key, target: normalized, source });
}

async function buildSearchStreamCandidates(searchText, limit = 8) {
    const candidates = [];
    const clean = String(searchText || '').replace(/\s+/g, ' ').trim();
    if (!clean) return candidates;

    try {
        const ytSearchTracks = await searchYouTubeWithYtSearch(clean, limit);
        ytSearchTracks.forEach(track => addUniqueStreamCandidate(candidates, track.url || track.videoId || track.id, 'yt-search'));
    } catch (error) {
        console.log('Candidatos via yt-search falharam:', error.message);
    }

    if (candidates.length) return candidates.slice(0, limit);
    try {
        const ytDlpTracks = await searchWithYtDlp(clean, limit);
        ytDlpTracks.forEach(track => addUniqueStreamCandidate(candidates, track.url || track.videoId || track.id, 'yt-dlp-search'));
    } catch (error) {
        console.log('Candidatos via yt-dlp search falharam:', error.message);
    }

    return candidates;
}

async function getDirectStreamUrl(target, quality = 'audio', options = {}) {
    if (!target) return null;

    const normalizedTarget = normalizeYouTubeTarget(target);
    if (!normalizedTarget) return null;

    const wantsVideo = quality !== 'audio';
    const format = getFormatForQuality(quality);
    const maxHeight = getMaxHeightForQuality(quality);
    const cacheKey = getStreamCacheKey(normalizedTarget, quality);
    if (options.forceRefresh) streamUrlCache.delete(cacheKey);
    const cachedUrl = readCachedStreamUrl(cacheKey);
    if (cachedUrl) return cachedUrl;

    if (streamUrlInflight.has(cacheKey) && (!options.forceRefresh || streamUrlInflight.get(cacheKey).forceRefresh)) {
        return streamUrlInflight.get(cacheKey);
    }

    const inflight = (async () => {
        if (isDirectSoundCloudTarget(normalizedTarget)) {
            try {
                const url = await withDeadline(getSoundCloudStreamUrl(normalizedTarget), 12000, 'SoundCloud');
                if (url) return url;
            } catch (error) {
                console.log('SoundCloud API indisponivel; tentando extrator:', error.message);
            }
        }
        if (wantsVideo) return getStreamUrlWithMetadata(normalizedTarget, quality, format, true, maxHeight);
        const fastUrl = await getStreamUrlFast(normalizedTarget, quality, format);
        if (fastUrl) return fastUrl;

        return getStreamUrlWithMetadata(normalizedTarget, quality, format, wantsVideo, maxHeight);
    })();
    inflight.forceRefresh = Boolean(options.forceRefresh);

    streamUrlInflight.set(cacheKey, inflight);

    try {
        const streamUrl = await inflight;
        if (streamUrlInflight.get(cacheKey) === inflight) writeCachedStreamUrl(cacheKey, streamUrl);
        return streamUrl;
    } finally {
        if (streamUrlInflight.get(cacheKey) === inflight) streamUrlInflight.delete(cacheKey);
    }
}

async function resolveTrackStreamUrl(payload, quality = 'audio', options = {}) {
    if (isLocalTrackPayload(payload)) return resolveLocalTrackStream(payload, quality);
    const primaryTarget = typeof payload === 'string'
        ? normalizeYouTubeTarget(payload)
        : getTrackTargetFromPayload(payload);
    if (!primaryTarget) return null;

    let directUrl = null;
    try {
        directUrl = await getDirectStreamUrl(primaryTarget, quality, options);
    } catch (error) {
        if (!/^ytsearch\d*:/i.test(primaryTarget)) throw new Error(getFriendlyMediaError(error));
        console.log('Stream direto falhou, tentando candidatos:', error.message);
    }
    if (directUrl) {
        return {
            url: createStreamProxyUrl(directUrl, primaryTarget, quality),
            upstreamUrl: directUrl,
            target: primaryTarget,
            source: 'direct',
            quality
        };
    }

    // A failed concrete URL must never silently play a different recording.
    if (!/^ytsearch\d*:/i.test(primaryTarget)) return null;
    const searchText = getTrackSearchTextFromPayload(payload, primaryTarget);
    if (!searchText) return null;

    const candidates = await buildSearchStreamCandidates(searchText, 2);
    for (const candidate of candidates) {
        if (candidate.target.toLowerCase() === String(primaryTarget).toLowerCase()) continue;
        try {
            const url = await getDirectStreamUrl(candidate.target, quality);
            if (url) {
                return {
                    url: createStreamProxyUrl(url, candidate.target, quality),
                    upstreamUrl: url,
                    target: candidate.target,
                    source: candidate.source,
                    quality
                };
            }
        } catch (error) {
            console.log(`Candidato de stream falhou (${candidate.source}):`, error.message);
        }
    }

    return null;
}

async function resolveSpotifyUrl(input) {
    const raw = String(input || '').trim();
    const uri = raw.match(/^spotify:(track|album|playlist):([a-zA-Z0-9]{22})$/i);
    if (uri) return `https://open.spotify.com/${uri[1].toLowerCase()}/${uri[2]}`;
    let url = new URL(raw);
    const signal = AbortSignal.timeout(15000);
    for (let hop = 0; hop < 6; hop++) {
        if (url.protocol !== 'https:' || url.username || url.password || url.port || !['open.spotify.com', 'spotify.link'].includes(url.hostname)) {
            throw new Error('Use um link publico do Spotify.');
        }
        if (url.hostname === 'open.spotify.com') return url.href;
        const res = await fetch(url.href, { method: 'HEAD', redirect: 'manual', signal });
        const location = res.headers.get('location');
        if (res.status < 300 || res.status >= 400 || !location) throw new Error('Link curto do Spotify indisponivel.');
        url = new URL(location, url);
    }
    throw new Error('O link do Spotify tem redirecionamentos demais.');
}

// ========================================================
// Public Deezer metadata (official open API); audio is matched by search like Spotify.
// ========================================================
const DEEZER_HOSTS = new Set(['www.deezer.com', 'deezer.com', 'link.deezer.com', 'deezer.page.link']);
const DEEZER_MAX_TRACKS = 1000;

function isDeezerUrl(value) {
    try {
        const url = new URL(String(value || '').trim());
        return url.protocol === 'https:' && DEEZER_HOSTS.has(url.hostname.toLowerCase());
    } catch {
        return false;
    }
}

function parseDeezerPath(href) {
    const match = new URL(href).pathname.match(/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(playlist|album|track)\/(\d{1,20})\/?$/i);
    return match ? { type: match[1].toLowerCase(), id: match[2] } : null;
}

async function resolveDeezerUrl(input) {
    let url = new URL(String(input || '').trim());
    const signal = AbortSignal.timeout(15000);
    for (let hop = 0; hop < 6; hop++) {
        if (url.protocol !== 'https:' || url.username || url.password || url.port || !DEEZER_HOSTS.has(url.hostname.toLowerCase())) {
            throw new Error('Use um link publico do Deezer.');
        }
        const parsed = parseDeezerPath(url.href);
        if (parsed) return parsed;
        if (!['link.deezer.com', 'deezer.page.link'].includes(url.hostname.toLowerCase())) break;
        const res = await fetch(url.href, { method: 'HEAD', redirect: 'manual', signal });
        const location = res.headers.get('location');
        if (res.status < 300 || res.status >= 400 || !location) throw new Error('Link curto do Deezer indisponivel.');
        url = new URL(location, url);
    }
    throw new Error('Cole um link de musica, album ou playlist publica do Deezer.');
}

async function fetchDeezerJson(apiUrl) {
    const res = await fetch(apiUrl, { signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(`Deezer indisponivel (HTTP ${res.status}).`);
    const data = await res.json();
    if (data?.error) throw new Error(data.error.message === 'no data' ? 'Essa colecao do Deezer nao existe ou e privada.' : `Deezer: ${data.error.message || 'erro'}`);
    return data;
}

function mapDeezerTrack(t, fallbackCover = '') {
    if (!t || typeof t.title !== 'string' || !t.title.trim()) return null;
    const artist = String(t.artist?.name || '').trim();
    const seconds = Math.max(0, Math.round(Number(t.duration) || 0));
    const title = t.title.trim();
    return {
        id: `ghost_deezer_${String(t.id || '').replace(/\D/g, '') || crypto.randomBytes(6).toString('hex')}`,
        title,
        artist,
        thumbnail: t.album?.cover_medium || t.album?.cover || fallbackCover,
        duration: `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`,
        isGhost: true,
        query: `${title} ${artist}`.trim(),
        source: 'Deezer',
        deezerUrl: /^https:\/\/www\.deezer\.com\//.test(String(t.link || '')) ? t.link : ''
    };
}

async function getDeezerCollection(input) {
    const { type, id } = await resolveDeezerUrl(input);
    const base = `https://api.deezer.com/${type}/${id}`;
    const entity = await fetchDeezerJson(base);
    const cover = entity.picture_medium || entity.cover_medium || entity.album?.cover_medium || '';
    let rows = type === 'track' ? [entity] : (entity.tracks?.data || []);
    let next = type === 'track' ? '' : entity.tracks?.next;
    while (next && rows.length < DEEZER_MAX_TRACKS && /^https:\/\/api\.deezer\.com\//.test(next)) {
        const page = await fetchDeezerJson(next);
        rows = rows.concat(page.data || []);
        next = page.next;
    }
    const tracks = rows.slice(0, DEEZER_MAX_TRACKS).map(t => mapDeezerTrack(t, cover)).filter(Boolean);
    if (!tracks.length) throw new Error('Nenhuma musica publica foi encontrada neste link do Deezer.');
    return {
        title: entity.title || 'Deezer',
        tracks,
        searchQueries: tracks.map(t => t.query),
        source: 'Deezer',
        warning: type === 'track' ? '' : 'Faixas importadas do Deezer; o audio de cada uma e encontrado pela busca.'
    };
}

function parseSpotifyEmbed(html, type) {
    const script = html.match(/<script\b(?=[^>]*\bid=["']__NEXT_DATA__["'])[^>]*>([\s\S]*?)<\/script>/i);
    const entity = script && JSON.parse(script[1]).props?.pageProps?.state?.data?.entity;
    if (!entity) throw new Error('O Spotify nao disponibilizou essa colecao. Confira se ela e publica.');
    const images = entity.visualIdentity?.image || entity.coverArt?.sources || [];
    const cover = [...images].sort((a, b) => (b.maxWidth || b.width || 0) - (a.maxWidth || a.width || 0))[0]?.url || '';
    const rows = type === 'track' ? [entity] : entity.trackList || [];
    const tracks = rows.filter(t => t && typeof t.title === 'string' && t.title.trim() && (!t.entityType || t.entityType === 'track')).map((t, index) => {
        const artist = t.artists?.map(a => a.name).filter(Boolean).join(', ') || t.subtitle || (type === 'album' ? entity.subtitle : '') || '';
        const seconds = Math.max(0, Math.round(Number(t.duration || 0) / 1000));
        const spotifyId = String(t.uri || '').match(/^spotify:track:([a-zA-Z0-9]{22})$/)?.[1];
        return { id: `ghost_spotify_${spotifyId || `${entity.id}_${index}`}`, title: t.title.trim(), artist,
            thumbnail: cover, duration: `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`,
            isGhost: true, query: `${t.title} ${artist}`.trim(), source: 'Spotify',
            spotifyUrl: spotifyId ? `https://open.spotify.com/track/${spotifyId}` : '' };
    });
    if (!tracks.length) throw new Error('Nenhuma musica publica foi encontrada neste link do Spotify.');
    return { title: entity.name || entity.title || 'Spotify', tracks, searchQueries: tracks.map(t => t.query),
        source: 'Spotify', warning: type === 'track' ? '' : 'Faixas disponibilizadas pelo Spotify. A lista publica pode ser parcial; colecoes privadas nao sao acessiveis.' };
}

function setupAutoUpdater() {
    if (!app.isPackaged) return;

    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;

    autoUpdater.on('update-available', () => {
        if (mainWindow) mainWindow.webContents.send('update-message', 'NOVA ATUALIZAÇÃO ENCONTRADA. INICIANDO DOWNLOAD...');
    });

    autoUpdater.on('download-progress', (progressObj) => {
        if (mainWindow) mainWindow.webContents.send('update-progress', progressObj.percent);
    });

    autoUpdater.on('update-downloaded', () => {
        if (mainWindow) mainWindow.webContents.send('update-message', 'DOWNLOAD CONCLUÍDO! REINICIANDO O SISTEMA...');
        setTimeout(() => autoUpdater.quitAndInstall(), 3000);
    });

    autoUpdater.on('error', (err) => {
        console.log('Erro detalhado do Update:', err);
        if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('update-error', 'Nao foi possivel concluir a atualizacao. Sua versao atual continua disponivel.');
    });

    setTimeout(() => autoUpdater.checkForUpdatesAndNotify().catch(error => {
        console.log('Verificacao de atualizacao indisponivel:', error.message);
    }), 3000);
}

function getPluginsDir() {
    return path.join(app.getPath('userData'), 'plugins');
}

async function ensurePluginStarterFile() {
    const pluginsDir = getPluginsDir();
    await fs.promises.mkdir(pluginsDir, { recursive: true });
    const starterPath = path.join(pluginsDir, 'fluxo-starter.json');

    if (fs.existsSync(starterPath)) return;

    const starterPlugin = {
        id: 'fluxo-starter',
        name: 'Fluxo Starter Commands',
        description: 'Exemplos seguros da Plugin API: comandos declarativos que o Fluxo executa sem rodar codigo externo.',
        version: '1.0.0',
        commands: [
            { id: 'search-lofi', label: 'Buscar lo-fi', action: { type: 'search', query: 'lofi hip hop radio study' } },
            { id: 'theme-matrix', label: 'Tema Matrix', action: { type: 'theme', value: 'matrix' } },
            { id: 'eq-podcast', label: 'EQ Podcast', action: { type: 'eq', value: 'vocal' } }
        ]
    };

    await fs.promises.writeFile(starterPath, JSON.stringify(starterPlugin, null, 2), 'utf8');
}

async function scanFluxoPlugins() {
    await ensurePluginStarterFile();
    const pluginsDir = getPluginsDir();
    const files = await fs.promises.readdir(pluginsDir).catch(() => []);
    const plugins = [];

    for (const file of files.filter(name => name.toLowerCase().endsWith('.json'))) {
        const filePath = path.join(pluginsDir, file);
        try {
            const parsed = JSON.parse(await fs.promises.readFile(filePath, 'utf8'));
            const commands = Array.isArray(parsed.commands) ? parsed.commands : [];
            plugins.push({
                id: String(parsed.id || path.basename(file, '.json')).slice(0, 80),
                name: String(parsed.name || parsed.id || file).slice(0, 120),
                description: String(parsed.description || '').slice(0, 240),
                version: String(parsed.version || '0.0.0').slice(0, 32),
                file,
                path: filePath,
                commands: commands
                    .filter(command => command && command.action)
                    .map(command => ({
                        id: String(command.id || command.label || 'command').slice(0, 80),
                        label: String(command.label || command.id || 'Comando').slice(0, 120),
                        action: command.action
                    }))
                    .slice(0, 24)
            });
        } catch (error) {
            plugins.push({
                id: path.basename(file, '.json'),
                name: file,
                description: `Plugin invalido: ${error.message}`,
                version: 'erro',
                file,
                path: filePath,
                commands: [],
                error: error.message
            });
        }
    }

    return { directory: pluginsDir, plugins };
}

function sendRemoteControlAction(action, payload = {}) {
    if (!mainWindow || mainWindow.isDestroyed()) return false;
    mainWindow.webContents.send('remote-control-action', {
        action: String(action || '').trim(),
        payload: payload || {},
        receivedAt: Date.now()
    });
    return true;
}

function isLocalControlHost(hostHeader) {
    const host = String(hostHeader || '').trim().toLowerCase();
    return /^(127\.0\.0\.1|localhost|\[::1\])(:\d{1,5})?$/.test(host);
}

function isCrossSiteBrowserRequest(req) {
    const site = String(req.headers['sec-fetch-site'] || '').toLowerCase();
    if (site === 'cross-site' || site === 'same-site') return true;
    const origin = String(req.headers.origin || '').trim();
    if (!origin || origin === 'null' || origin.startsWith('file://')) return false;
    try {
        return !isLocalControlHost(new URL(origin).host);
    } catch {
        return true;
    }
}

function startControlServer(port = 38995, attempts = 8) {
    if (controlServer) return Promise.resolve(controlServerInfo);
    if (controlServerStartup) return controlServerStartup;

    const remoteApp = express();
    remoteApp.disable('x-powered-by');
    // The server only listens on 127.0.0.1, but any web page open in a browser can still
    // send requests to it. Refuse other Host names (DNS rebinding) and requests a site
    // issues from its own page; Stream Deck, curl and typed URLs send neither header.
    remoteApp.use((req, res, next) => {
        if (!isLocalControlHost(req.headers.host)) {
            res.status(403).json({ ok: false, error: 'host not allowed' });
            return;
        }
        // /stream/<token> and /local/<token> feed the app's own <audio>/<video> (a file:// page, so the
        // browser marks it cross-site); the random token already guards it.
        if (!/^\/(stream|local)\//.test(req.path) && isCrossSiteBrowserRequest(req)) {
            res.status(403).json({ ok: false, error: 'cross-site request blocked' });
            return;
        }
        next();
    });
    remoteApp.use(express.json({ limit: '256kb' }));

    remoteApp.get('/', (req, res) => {
        res.json({
            app: 'Fluxo Music',
            version: app.getVersion(),
            status: 'online',
            endpoints: ['/status', '/streamdeck', '/action/:action', '/plugins']
        });
    });

    remoteApp.get('/status', (req, res) => {
        res.json({
            nowPlaying: lastNowPlayingPayload || null,
            discord: discordStatus,
            server: controlServerInfo
        });
    });

    remoteApp.all('/stream/:token', (req, res) => {
        handleStreamProxyRequest(req, res);
    });

    remoteApp.all('/local/:token', (req, res) => {
        handleLocalFileRequest(req, res);
    });

    remoteApp.all('/action/:action', (req, res) => {
        const ok = sendRemoteControlAction(req.params.action, { ...req.query, ...(req.body || {}) });
        res.json({ ok, action: req.params.action });
    });

    remoteApp.get('/plugins', async (req, res) => {
        res.json(await scanFluxoPlugins());
    });

    // OBS browser source: add http://127.0.0.1:<port>/obs as a Browser source.
    remoteApp.get('/obs', (req, res) => sendRemotePage(res, 'html', remotePages.OBS_HTML));
    remoteApp.get('/obs.js', (req, res) => sendRemotePage(res, 'application/javascript', remotePages.OBS_JS));
    remoteApp.get('/obs/state', (req, res) => {
        res.set('Cache-Control', 'no-store');
        res.json(getPublicPlayerState());
    });

    remoteApp.get('/streamdeck', (req, res) => {
        const base = controlServerInfo.url || `http://127.0.0.1:${port}`;
        res.type('html').send(`<!doctype html>
<html><head><meta charset="utf-8"><title>Fluxo Stream Deck</title>
<style>body{font-family:Segoe UI,Arial;background:#07080d;color:#f4f7fb;padding:22px}a{display:inline-block;margin:8px;padding:12px 16px;border:1px solid #00ffcc;color:#00ffcc;text-decoration:none;border-radius:8px}code{color:#ff4f8b}</style></head>
<body><h2>Fluxo Music - Stream Deck Bridge</h2>
<p>Use a acao <code>Open URL</code> do Stream Deck apontando para estes links locais.</p>
${['play-pause','next','prev','vol-up','vol-down','toggle-video','fullscreen','party','mini','focus','ambient'].map(action => `<a href="${base}/action/${action}">${action}</a>`).join('')}
</body></html>`);
    });

    controlServerStartup = new Promise(resolve => {
        const tryListen = (nextPort, remaining) => {
            const server = remoteApp.listen(nextPort, '127.0.0.1', () => {
                controlServer = server;
                controlServerInfo = {
                    enabled: true,
                    host: '127.0.0.1',
                    port: server.address().port,
                    url: `http://127.0.0.1:${server.address().port}`,
                    lastError: ''
                };
                console.log(`Fluxo control server ativo em ${controlServerInfo.url}`);
                resolve(controlServerInfo);
            });

            server.on('error', error => {
                if (error.code === 'EADDRINUSE' && remaining > 0) {
                    tryListen(nextPort + 1, remaining - 1);
                    return;
                }
                controlServerInfo = {
                    ...controlServerInfo,
                    enabled: false,
                    port: null,
                    url: '',
                    lastError: error.message
                };
                console.log('Fluxo control server falhou:', error.message);
                resolve(controlServerInfo);
            });
        };

        tryListen(port, attempts);
    });

    return controlServerStartup;
}

async function timedFetch(url, timeoutMs = 6500) {
    const startedAt = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
        const response = await fetch(url, {
            method: 'GET',
            redirect: 'follow',
            signal: controller.signal
        });
        await response.body?.cancel();
        return {
            url,
            ok: response.ok,
            status: response.status,
            error: response.ok ? '' : `HTTP ${response.status}`,
            ms: Date.now() - startedAt
        };
    } catch (error) {
        return {
            url,
            ok: false,
            status: 0,
            ms: Date.now() - startedAt,
            error: error.name === 'AbortError' ? 'timeout' : error.message
        };
    } finally {
        clearTimeout(timer);
    }
}

function getDiscordClient() {
    if (!DiscordRPC || !discordClientId) {
        setDiscordStatus({
            state: 'unavailable',
            lastError: !DiscordRPC ? 'Pacote discord-rpc indisponivel.' : 'Discord Client ID vazio.'
        });
        return null;
    }

    if (!discordClient) {
        DiscordRPC.register(discordClientId);
        discordClient = new DiscordRPC.Client({ transport: 'ipc' });
        discordClient.on('disconnected', () => {
            discordLoginPromise = null;
            discordReady = false;
            setDiscordStatus({ state: 'disconnected', lastError: 'Discord IPC desconectado.' });
        });
        discordClient.on('error', (error) => {
            console.log('Discord RPC erro:', error.message);
            discordReady = false;
            setDiscordStatus({ state: 'error', lastError: error.message });
        });
    }

    return discordClient;
}

async function destroyDiscordClient(reason = '') {
    const client = discordClient;
    discordClient = null;
    discordLoginPromise = null;
    discordReady = false;

    if (!client) return;

    try {
        client.removeAllListeners();
    } catch (_) {}

    try {
        await client.destroy();
    } catch (error) {
        if (reason) console.log(`Discord RPC destroy apos ${reason} falhou:`, error.message);
    }
}

function scheduleDiscordPresenceRetry(delayMs = 7000) {
    if (discordRetryTimer || !lastDiscordPresenceRequest) return;

    discordRetryTimer = setTimeout(() => {
        discordRetryTimer = null;
        if (!lastDiscordPresenceRequest) return;
        updateDiscordPresence(lastDiscordPresenceRequest.track, lastDiscordPresenceRequest.state)
            .catch(error => console.log('Discord RPC retry falhou:', error.message));
    }, Math.max(delayMs, nextDiscordConnectAt - Date.now()));

    discordRetryTimer.unref?.();
}

async function ensureDiscordReady() {
    if (!discordReady && Date.now() < nextDiscordConnectAt) return null;
    const client = getDiscordClient();
    if (!client) return null;
    if (discordReady || client.user) return client;

    if (!discordLoginPromise) {
        setDiscordStatus({ state: 'connecting', lastError: '' });
        discordLoginPromise = client.login({ clientId: discordClientId })
            .then(() => {
                if (client !== discordClient) return null;
                nextDiscordConnectAt = 0;
                discordReady = true;
                setDiscordStatus({ state: 'connected', lastError: '' });
                return client;
            })
            .catch(async (error) => {
                if (client !== discordClient) return null;
                nextDiscordConnectAt = Date.now() + 30000;
                console.log('Discord RPC login falhou:', error.message);
                await destroyDiscordClient('falha de login');
                setDiscordStatus({
                    state: 'error',
                    lastError: `${error.message}. Abra o Discord desktop. O Fluxo tentara reconectar automaticamente.`
                });
                return null;
            });
    }

    const readyClient = await discordLoginPromise;
    return readyClient || null;
}

function trimPresenceText(value, fallback) {
    const text = String(value || fallback || '').trim();
    return (text || fallback || 'Fluxo Music').slice(0, 128);
}

function normalizePresenceUrl(value) {
    const text = String(value || '').trim();
    return /^https?:\/\//i.test(text) ? text : '';
}

function normalizeYouTubePresenceUrl(value) {
    const url = normalizePresenceUrl(value);
    if (!url) return '';

    try {
        const parsed = new URL(url);
        const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();
        return host === 'youtube.com' || host === 'youtu.be' || host.endsWith('.youtube.com')
            ? url
            : '';
    } catch (_) {
        return '';
    }
}

function toDiscordTimestamp(value) {
    const timestamp = value instanceof Date ? value.getTime() : Number(value);
    if (!Number.isFinite(timestamp) || timestamp <= 0 || timestamp > 2147483647000) return undefined;
    return Math.round(timestamp);
}

function buildDiscordListeningActivity(activity) {
    const start = toDiscordTimestamp(activity.startTimestamp);
    const end = toDiscordTimestamp(activity.endTimestamp);
    const timestamps = {};
    const assets = {};

    if (start) timestamps.start = start;
    if (end) timestamps.end = end;
    if (activity.largeImageKey) assets.large_image = activity.largeImageKey;
    if (activity.largeImageKey && activity.largeImageText) assets.large_text = activity.largeImageText;
    if (activity.smallImageKey) assets.small_image = activity.smallImageKey;
    if (activity.smallImageKey && activity.smallImageText) assets.small_text = activity.smallImageText;

    return {
        type: 2,
        name: 'Fluxo Music',
        details: activity.details,
        state: activity.state,
        timestamps: Object.keys(timestamps).length ? timestamps : undefined,
        assets: Object.keys(assets).length ? assets : undefined,
        buttons: Array.isArray(activity.buttons) && activity.buttons.length ? activity.buttons : undefined,
        instance: false
    };
}

async function sendDiscordActivity(client, activity) {
    let rawError = null;
    const hasButtons = Array.isArray(activity.buttons) && activity.buttons.length > 0;
    const hasCover = Boolean(activity.largeImageKey);

    const withoutButtons = (candidate) => {
        const next = { ...candidate };
        delete next.buttons;
        return next;
    };

    const withoutCover = (candidate) => {
        const next = { ...candidate };
        delete next.largeImageKey;
        delete next.largeImageText;
        return next;
    };

    const sendListening = async (candidate) => {
        await client.request('SET_ACTIVITY', {
            pid: process.pid,
            activity: buildDiscordListeningActivity(candidate)
        });
    };

    const listeningAttempts = [
        {
            activity,
            payloadMode: hasButtons ? 'ouvindo / YouTube' : 'ouvindo / sem botoes',
            warning: '',
            buttonsAccepted: hasButtons
        }
    ];

    if (hasCover) {
        listeningAttempts.push({
            activity: withoutCover(activity),
            payloadMode: hasButtons ? 'ouvindo / YouTube sem thumb' : 'ouvindo / sem thumb',
            warning: hasButtons
                ? 'Thumbnail externa rejeitada pelo Discord; atividade enviada com botao do YouTube e sem capa.'
                : 'Thumbnail externa rejeitada pelo Discord; atividade enviada como Ouvindo sem capa.',
            buttonsAccepted: hasButtons
        });
    }

    if (hasButtons) {
        listeningAttempts.push({
            activity: withoutButtons(activity),
            payloadMode: hasCover ? 'ouvindo / sem botao' : 'ouvindo / sem botoes',
            warning: 'Botao do YouTube rejeitado pelo Discord; atividade enviada sem botao.',
            buttonsAccepted: false
        });

        if (hasCover) {
            listeningAttempts.push({
                activity: withoutButtons(withoutCover(activity)),
                payloadMode: 'ouvindo / sem botao sem thumb',
                warning: 'Botao e thumbnail foram rejeitados pelo Discord; atividade enviada sem ambos.',
                buttonsAccepted: false
            });
        }
    }

    for (const attempt of listeningAttempts) {
        try {
            await sendListening(attempt.activity);
            return {
                payloadMode: attempt.payloadMode,
                warning: attempt.warning,
                buttonsSent: hasButtons,
                buttonsAccepted: attempt.buttonsAccepted,
                lastButtons: attempt.buttonsAccepted ? activity.buttons : []
            };
        } catch (error) {
            rawError = error;
        }
    }

    const fallback = { ...activity };
    if (!fallback.smallImageKey) delete fallback.smallImageText;

    try {
        await client.setActivity(fallback, process.pid);
        return {
            payloadMode: hasButtons ? 'playing fallback / YouTube' : 'playing fallback',
            warning: rawError
                ? `Modo Ouvindo rejeitado (${rawError.message}); usando fallback Playing.`
                : '',
            buttonsSent: hasButtons,
            buttonsAccepted: hasButtons,
            lastButtons: hasButtons ? activity.buttons : []
        };
    } catch (fallbackError) {
        rawError = fallbackError;
        if (fallback.buttons) delete fallback.buttons;

        try {
            await client.setActivity(fallback, process.pid);
            return {
                payloadMode: hasCover ? 'playing fallback / sem botao' : 'playing fallback / sem botoes',
                warning: 'Botao do YouTube rejeitado no fallback; atividade enviada sem botao.',
                buttonsSent: hasButtons,
                buttonsAccepted: false,
                lastButtons: []
            };
        } catch (noButtonError) {
            rawError = noButtonError;
        }

        if (!fallback.largeImageKey) throw rawError;

        delete fallback.largeImageKey;
        delete fallback.largeImageText;
        await client.setActivity(fallback, process.pid);
        return {
            payloadMode: 'playing fallback sem thumb',
            warning: 'Modo Ouvindo, botao e thumbnail foram rejeitados; atividade enviada sem capa.',
            buttonsSent: hasButtons,
            buttonsAccepted: false,
            lastButtons: []
        };
    }
}

async function updateDiscordPresence(track, state = 'playing') {
    if (!track) return;
    lastDiscordPresenceRequest = { track, state };
    const client = await ensureDiscordReady();
    if (!client) {
        scheduleDiscordPresenceRetry();
        return;
    }

    const isPaused = state === 'paused';
    const title = trimPresenceText(track.title, 'Faixa desconhecida');
    const artist = trimPresenceText(track.artist || track.author, 'Artista desconhecido');
    const coverUrl = normalizePresenceUrl(track.thumbnail || track.image);
    const youtubeUrl = normalizeYouTubePresenceUrl(track.youtubeUrl || track.url);
    const startedAt = Number(track.startedAt);
    const endsAt = Number(track.endsAt || track.endTimestamp);
    const progressText = String(track.progressText || '').trim().slice(0, 64);
    const buttons = youtubeUrl ? [{ label: 'Ouvir no YouTube', url: youtubeUrl }] : [];
    const activity = {
        details: trimPresenceText(isPaused ? `Pausado: ${title}` : title, 'Fluxo Music'),
        state: trimPresenceText(progressText ? `${progressText} - ${artist}` : artist, artist),
        largeImageText: trimPresenceText(progressText ? `${title} - ${progressText}` : artist, artist),
        smallImageText: isPaused ? 'Pausado' : 'Tocando',
        instance: false
    };

    if (coverUrl) {
        activity.largeImageKey = coverUrl;
    }

    if (buttons.length) {
        activity.buttons = buttons;
    }

    setDiscordStatus({
        state: 'updating',
        lastError: '',
        buttonsSent: Boolean(buttons.length),
        buttonsAccepted: false,
        lastButtons: buttons,
        payloadMode: buttons.length ? 'ouvindo / YouTube' : 'ouvindo / sem botoes'
    });

    if (!isPaused) {
        activity.startTimestamp = new Date(Number.isFinite(startedAt) ? startedAt : Date.now());
        if (Number.isFinite(endsAt) && endsAt > Date.now()) {
            activity.endTimestamp = new Date(endsAt);
        }
    }

    try {
        const result = await sendDiscordActivity(client, activity);
        setDiscordStatus({
            state: 'active',
            lastError: result.warning || '',
            buttonsSent: Boolean(result.buttonsSent),
            buttonsAccepted: Boolean(result.buttonsAccepted),
            lastButtons: result.lastButtons || [],
            payloadMode: result.payloadMode
        });
    } catch (error) {
        console.log('Discord RPC setActivity falhou:', error.message);
        if (/connection|closed|ipc|socket|pipe/i.test(error.message || '')) {
            await destroyDiscordClient('falha ao enviar atividade');
            scheduleDiscordPresenceRetry();
        }
        setDiscordStatus({ state: 'error', lastError: error.message });
    }
}

async function clearDiscordPresence() {
    lastDiscordPresenceRequest = null;
    if (discordRetryTimer) {
        clearTimeout(discordRetryTimer);
        discordRetryTimer = null;
    }
    const client = await ensureDiscordReady();
    if (!client) return;
    try {
        await client.clearActivity(process.pid);
        setDiscordStatus({
            state: 'connected',
            lastError: '',
            buttonsSent: false,
            buttonsAccepted: false,
            lastButtons: [],
            payloadMode: 'sem botoes'
        });
    } catch (error) {
        console.log('Discord RPC clearActivity falhou:', error.message);
        setDiscordStatus({ state: 'error', lastError: error.message });
    }
}

async function resetDiscordPresenceClient() {
    nextDiscordConnectAt = 0;
    lastDiscordPresenceRequest = null;
    if (discordRetryTimer) {
        clearTimeout(discordRetryTimer);
        discordRetryTimer = null;
    }
    const client = discordClient;
    const wasReady = discordReady;
    discordClient = null;
    discordLoginPromise = null;
    discordReady = false;

    if (client) {
        try {
            if (client.user || wasReady) await client.clearActivity(process.pid);
        } catch (error) {
            console.log('Discord RPC clear antes do reset falhou:', error.message);
        }

        try {
            client.removeAllListeners();
        } catch (_) {}

        try {
            await client.destroy();
        } catch (error) {
            console.log('Discord RPC destroy falhou:', error.message);
        }
    }

    setDiscordStatus({
        state: DiscordRPC ? 'idle' : 'unavailable',
        lastError: DiscordRPC ? '' : 'Pacote discord-rpc indisponivel.',
        buttonsSent: false,
        buttonsAccepted: false,
        lastButtons: [],
        payloadMode: 'sem botoes'
    });
}

const WINDOW_CORNER_RADIUS = 18;

function buildRoundedWindowShape(width, height, radius = WINDOW_CORNER_RADIUS) {
    const safeWidth = Math.max(1, Math.floor(width));
    const safeHeight = Math.max(1, Math.floor(height));
    const corner = Math.min(
        Math.max(0, Math.floor(radius)),
        Math.floor(safeWidth / 2),
        Math.floor(safeHeight / 2)
    );

    if (!corner) {
        return [{ x: 0, y: 0, width: safeWidth, height: safeHeight }];
    }

    const rects = [];
    const middleHeight = safeHeight - (corner * 2);

    if (middleHeight > 0) {
        rects.push({ x: 0, y: corner, width: safeWidth, height: middleHeight });
    }

    for (let y = 0; y < corner; y += 1) {
        const dy = corner - y - 0.5;
        const inset = Math.ceil(corner - Math.sqrt(Math.max(0, (corner * corner) - (dy * dy))));
        const rowWidth = safeWidth - (inset * 2);

        if (rowWidth > 0) {
            rects.push({ x: inset, y, width: rowWidth, height: 1 });
            rects.push({ x: inset, y: safeHeight - y - 1, width: rowWidth, height: 1 });
        }
    }

    return rects;
}

function bindRoundedWindowShape(win) {
    if (!win || process.platform === 'darwin' || typeof win.setShape !== 'function') {
        return;
    }

    let shapeTimer = null;
    const applyShape = () => {
        if (!win || win.isDestroyed()) return;

        const [width, height] = win.getSize();
        const shouldRound = !win.isMaximized() && !win.isFullScreen();
        const shape = shouldRound
            ? buildRoundedWindowShape(width, height)
            : [{ x: 0, y: 0, width, height }];

        try {
            win.setShape(shape);
        } catch (error) {
            console.log('Falha ao aplicar cantos arredondados na janela:', error.message);
        }
    };

    const scheduleShape = () => {
        if (shapeTimer) clearTimeout(shapeTimer);
        shapeTimer = setTimeout(applyShape, 40);
    };

    win.webContents.once('did-finish-load', scheduleShape);
    win.on('resize', scheduleShape);
    win.on('maximize', scheduleShape);
    win.on('unmaximize', scheduleShape);
    win.on('enter-full-screen', scheduleShape);
    win.on('leave-full-screen', scheduleShape);
    setTimeout(scheduleShape, 120);
}

function createWindow() {
// ... (o resto do seu código de criar a janela continua igualzinho para baixo)
    mainWindow = new BrowserWindow({
        width: 1200,
        height: 750,
        minWidth: 800,
        minHeight: 600,
        frame: false, 
        transparent: true,
        backgroundColor: '#00000000',
        icon: path.join(__dirname, 'icon.ico'),
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            preload: path.join(__dirname, 'preload.js')
        }
    });

    bindRoundedWindowShape(mainWindow);
    bindDesktopIntegration(mainWindow);
    mainWindow.loadFile(path.join(__dirname, 'index.html'));
}

// Pages must never load inside a Fluxo window: they would get the preload API.
// window.open and stray link clicks go to the system browser instead.
function openInSystemBrowser(rawUrl) {
    try {
        const url = new URL(String(rawUrl || ''));
        if (url.protocol === 'https:' || url.protocol === 'http:') shell.openExternal(url.toString());
    } catch {}
}

app.on('web-contents-created', (event, contents) => {
    contents.setWindowOpenHandler(({ url }) => {
        openInSystemBrowser(url);
        return { action: 'deny' };
    });
    contents.on('will-navigate', (navigationEvent, url) => {
        const current = contents.getURL();
        let sameDocument = false;
        try {
            const next = new URL(url);
            const now = new URL(current);
            sameDocument = next.protocol === now.protocol && next.host === now.host && next.pathname === now.pathname;
        } catch {}
        if (sameDocument) return;
        navigationEvent.preventDefault();
        openInSystemBrowser(url);
    });
});

// ========================================================
// Local error log. Nothing leaves the PC: the user copies a report only if they want
// to send it to someone. User folder paths are masked before anything is stored.
// ========================================================
const ERROR_LOG_MAX = 200;
const errorLogEntries = [];
let errorLogFile = '';

function maskUserPaths(text) {
    let value = String(text || '');
    const home = require('os').homedir();
    if (home) value = value.split(home).join('~');
    return value.replace(/([A-Za-z]:\\Users\\)[^\\\s]+/g, '$1~').replace(/(\/(?:home|Users)\/)[^/\s]+/g, '$1~');
}

function recordAppError(source, message, stack = '') {
    const entry = {
        at: new Date().toISOString(),
        source: String(source || 'app').slice(0, 40),
        message: maskUserPaths(message).slice(0, 600),
        stack: maskUserPaths(stack).split('\n').slice(0, 8).join('\n').slice(0, 1600)
    };
    const last = errorLogEntries[errorLogEntries.length - 1];
    if (last && last.message === entry.message && last.source === entry.source) {
        last.count = (last.count || 1) + 1;
        last.at = entry.at;
    } else {
        errorLogEntries.push(entry);
        if (errorLogEntries.length > ERROR_LOG_MAX) errorLogEntries.splice(0, errorLogEntries.length - ERROR_LOG_MAX);
    }
    try {
        if (!errorLogFile) {
            const dir = path.join(app.getPath('userData'), 'logs');
            fs.mkdirSync(dir, { recursive: true });
            errorLogFile = path.join(dir, 'fluxo-erros.log');
            const stat = fs.existsSync(errorLogFile) ? fs.statSync(errorLogFile) : null;
            if (stat && stat.size > 512 * 1024) fs.renameSync(errorLogFile, `${errorLogFile}.1`);
        }
        fs.appendFileSync(errorLogFile, `${entry.at} [${entry.source}] ${entry.message}${entry.stack ? `\n${entry.stack}` : ''}\n`);
    } catch {}
}

function buildErrorReport() {
    const lines = [
        `Fluxo Music ${app.getVersion()}`,
        `Sistema: ${process.platform} ${require('os').release()} (${process.arch})`,
        `Electron ${process.versions.electron} / Chrome ${process.versions.chrome}`,
        `Gerado em: ${new Date().toISOString()}`,
        ''
    ];
    if (!errorLogEntries.length) lines.push('Nenhum erro registrado desde que o app abriu.');
    errorLogEntries.slice(-40).forEach(entry => {
        lines.push(`${entry.at} [${entry.source}]${entry.count ? ` (x${entry.count})` : ''} ${entry.message}`);
        if (entry.stack) lines.push(entry.stack.split('\n').map(line => `    ${line.trim()}`).join('\n'));
    });
    return lines.join('\n');
}

// Only inside Electron: the unit tests load this file in a plain Node process.
if (process.versions.electron) {
    process.on('uncaughtException', error => {
        console.error('Erro nao tratado:', error);
        recordAppError('main', error?.message || error, error?.stack);
    });
    process.on('unhandledRejection', reason => {
        console.error('Promessa rejeitada:', reason);
        recordAppError('main', reason?.message || reason, reason?.stack);
    });
}
app.on('render-process-gone', (event, contents, details) => recordAppError('janela', `A janela fechou sozinha: ${details?.reason || 'motivo desconhecido'}`));

ipcMain.on('error-report-record', (event, entry) => {
    recordAppError('pagina', entry?.message, entry?.stack);
});
ipcMain.handle('error-report-get', () => buildErrorReport());
ipcMain.handle('error-report-open-folder', () => {
    const dir = path.join(app.getPath('userData'), 'logs');
    fs.mkdirSync(dir, { recursive: true });
    return shell.openPath(dir);
});

// ========================================================
// Public "now playing" state for the OBS overlay and the phone remote.
// ========================================================
const remotePages = require('./desktop/remote-pages.js');
const publicPlayerState = { title: '', artist: '', thumbnail: '', playing: false, upNext: [], requests: [] };

function cleanStateList(list, max) {
    return (Array.isArray(list) ? list : []).slice(0, max).map(item => String(item || '').slice(0, 140)).filter(Boolean);
}

function getPublicPlayerState() {
    return {
        ...publicPlayerState,
        progressPercent: Number(lastNowPlayingPayload?.progressPercent) || 0
    };
}

function sendRemotePage(res, type, body) {
    res.set({ 'Content-Security-Policy': remotePages.PAGE_CSP, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store' });
    res.type(type).send(body);
}

// ========================================================
// Phone remote: an opt-in second server on the local network. Every API call needs
// the pairing key shown in the QR code; the key survives restarts until renewed.
// ========================================================
const PHONE_REMOTE_PORT = 38990;
const PHONE_ACTIONS = new Set(['play-pause', 'next', 'prev', 'vol-up', 'vol-down']);
const phoneRemote = { server: null, key: '', url: '', error: '', failures: new Map() };

function phoneRemoteConfigPath() {
    return path.join(app.getPath('userData'), 'phone-remote.json');
}

function loadPhoneRemoteKey(renew = false) {
    if (!renew) {
        try {
            const stored = JSON.parse(fs.readFileSync(phoneRemoteConfigPath(), 'utf8'));
            if (/^[a-f0-9]{48}$/.test(stored?.key || '')) return stored.key;
        } catch {}
    }
    const key = crypto.randomBytes(24).toString('hex');
    try { fs.writeFileSync(phoneRemoteConfigPath(), JSON.stringify({ key })); } catch {}
    return key;
}

function getLanAddress() {
    const candidates = [];
    for (const list of Object.values(require('os').networkInterfaces())) {
        for (const item of list || []) {
            if (item.family === 'IPv4' && !item.internal) candidates.push(item.address);
        }
    }
    // Prefer home-network ranges over VPN or virtual adapters.
    return candidates.find(ip => /^192\.168\./.test(ip)) || candidates.find(ip => /^10\./.test(ip))
        || candidates.find(ip => /^172\.(1[6-9]|2\d|3[01])\./.test(ip)) || candidates[0] || '';
}

function isPhoneKeyValid(req) {
    const given = Buffer.from(String(req.get('x-fluxo-key') || ''));
    const expected = Buffer.from(phoneRemote.key);
    return given.length === expected.length && crypto.timingSafeEqual(given, expected);
}

function createPhoneRemoteApp() {
    const remote = express();
    remote.disable('x-powered-by');
    remote.get('/', (req, res) => sendRemotePage(res, 'html', remotePages.REMOTE_HTML));
    remote.get('/remote.js', (req, res) => sendRemotePage(res, 'application/javascript', remotePages.REMOTE_JS));
    remote.use('/api', (req, res, next) => {
        const ip = req.socket.remoteAddress || '';
        const failures = phoneRemote.failures.get(ip) || { count: 0, until: 0 };
        if (failures.until > Date.now()) {
            res.status(429).json({ ok: false });
            return;
        }
        if (!isPhoneKeyValid(req)) {
            failures.count += 1;
            if (failures.count >= 10) { failures.until = Date.now() + 60000; failures.count = 0; }
            phoneRemote.failures.set(ip, failures);
            res.status(401).json({ ok: false });
            return;
        }
        res.set('Cache-Control', 'no-store');
        next();
    });
    remote.get('/api/state', (req, res) => res.json(getPublicPlayerState()));
    remote.post('/api/action/:action', (req, res) => {
        const action = String(req.params.action || '');
        if (!PHONE_ACTIONS.has(action)) {
            res.status(400).json({ ok: false });
            return;
        }
        res.json({ ok: sendRemoteControlAction(action) });
    });
    remote.use((req, res) => res.status(404).end());
    return remote;
}

function getPhoneRemoteInfo() {
    return { enabled: Boolean(phoneRemote.server), url: phoneRemote.url, error: phoneRemote.error, address: getLanAddress() };
}

async function startPhoneRemote({ renew = false } = {}) {
    await stopPhoneRemote();
    phoneRemote.key = loadPhoneRemoteKey(renew);
    phoneRemote.error = '';
    const address = getLanAddress();
    if (!address) {
        phoneRemote.error = 'O PC nao esta em nenhuma rede local. Conecte no Wi-Fi ou no cabo e tente de novo.';
        return getPhoneRemoteInfo();
    }
    const remote = createPhoneRemoteApp();
    await new Promise(resolve => {
        const tryListen = (port, remaining) => {
            const server = remote.listen(port, '0.0.0.0', () => {
                phoneRemote.server = server;
                phoneRemote.url = `http://${address}:${server.address().port}/?k=${phoneRemote.key}`;
                resolve();
            });
            server.on('error', error => {
                if (error.code === 'EADDRINUSE' && remaining > 0) return tryListen(port + 1, remaining - 1);
                phoneRemote.error = `Nao foi possivel abrir o controle remoto: ${error.message}`;
                resolve();
            });
        };
        tryListen(PHONE_REMOTE_PORT, 4);
    });
    return getPhoneRemoteInfo();
}

function stopPhoneRemote() {
    const server = phoneRemote.server;
    phoneRemote.server = null;
    phoneRemote.url = '';
    if (!server) return Promise.resolve();
    return new Promise(resolve => {
        server.close(() => resolve());
        server.closeAllConnections?.();
    });
}

async function phoneRemoteInfoWithQr() {
    const info = getPhoneRemoteInfo();
    if (info.enabled && info.url) {
        try {
            info.qrSvg = await require('qrcode').toString(info.url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' });
        } catch (error) {
            info.error = `QR indisponivel: ${error.message}`;
        }
    }
    return info;
}

ipcMain.handle('phone-remote-get', () => phoneRemoteInfoWithQr());
ipcMain.handle('phone-remote-set', async (event, options) => {
    if (options?.enabled) await startPhoneRemote({ renew: options.renew === true });
    else await stopPhoneRemote();
    return phoneRemoteInfoWithQr();
});

// ========================================================
// Desktop integration: invite links (fluxo://sala/CODE), tray with close-to-tray,
// and play/pause/next buttons on the Windows taskbar thumbnail.
// ========================================================
const desktopState = { closeToTray: false, playing: false, title: '', quitting: false, pendingInvite: '' };
let appTray = null;

function parseInviteLink(raw) {
    try {
        const url = new URL(String(raw || ''));
        if (url.protocol !== 'fluxo:') return '';
        const kind = url.hostname.toLowerCase();
        const code = url.pathname.replace(/^\/+|\/+$/g, '').toUpperCase();
        return (kind === 'sala' || kind === 'join') && /^[A-Z0-9]{4,8}$/.test(code) ? code : '';
    } catch {
        return '';
    }
}

function findInviteInArgs(args) {
    for (const arg of args || []) {
        const code = parseInviteLink(arg);
        if (code) return code;
    }
    return '';
}

function deliverInvite(code) {
    if (!code) return;
    if (!mainWindow || mainWindow.isDestroyed() || mainWindow.webContents.isLoading()) {
        desktopState.pendingInvite = code;
        return;
    }
    showMainWindow();
    mainWindow.webContents.send('invite-link', { room: code });
}

function showMainWindow() {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
}

// Small monochrome glyphs drawn in code, so no extra image files ship with the app.
function drawGlyph(kind, size = 16) {
    const pixels = Buffer.alloc(size * size * 4);
    const set = (x, y) => {
        if (x < 0 || y < 0 || x >= size || y >= size) return;
        const i = (y * size + x) * 4;
        pixels[i] = 255; pixels[i + 1] = 255; pixels[i + 2] = 255; pixels[i + 3] = 255;
    };
    const s = size / 16;
    const triangle = (x0, width, flip = false) => {
        for (let y = 3 * s; y < 13 * s; y++) {
            const half = Math.min(y - 3 * s, 13 * s - 1 - y) * (width / (5 * s));
            for (let x = 0; x <= half; x++) set(Math.round(flip ? x0 - x : x0 + x), Math.round(y));
        }
    };
    const bar = (x0, x1) => { for (let y = 3 * s; y < 13 * s; y++) for (let x = x0; x < x1; x++) set(Math.round(x), Math.round(y)); };
    if (kind === 'play') triangle(5 * s, 8 * s);
    else if (kind === 'pause') { bar(4 * s, 7 * s); bar(9 * s, 12 * s); }
    else if (kind === 'next') { triangle(3 * s, 7 * s); bar(11 * s, 13 * s); }
    else if (kind === 'prev') { triangle(12 * s, 7 * s, true); bar(3 * s, 5 * s); }
    else if (kind === 'logo') { for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const d = Math.hypot(x - size / 2 + 0.5, y - size / 2 + 0.5); if (d < size / 2 - 0.5 && d > size / 2 - 3 * s) set(x, y); } triangle(6 * s, 6 * s); }
    return nativeImage.createFromBitmap(pixels, { width: size, height: size });
}

function updateThumbarButtons() {
    if (process.platform !== 'win32' || !mainWindow || mainWindow.isDestroyed()) return;
    const send = action => () => sendRemoteControlAction(action);
    mainWindow.setThumbarButtons([
        { tooltip: 'Anterior', icon: drawGlyph('prev'), click: send('prev') },
        { tooltip: desktopState.playing ? 'Pausar' : 'Tocar', icon: drawGlyph(desktopState.playing ? 'pause' : 'play'), click: send('play-pause') },
        { tooltip: 'Proxima', icon: drawGlyph('next'), click: send('next') }
    ]);
}

function buildTrayMenu() {
    return Menu.buildFromTemplate([
        { label: desktopState.title ? desktopState.title.slice(0, 60) : 'Fluxo Music', enabled: false },
        { type: 'separator' },
        { label: desktopState.playing ? 'Pausar' : 'Tocar', click: () => sendRemoteControlAction('play-pause') },
        { label: 'Proxima', click: () => sendRemoteControlAction('next') },
        { label: 'Anterior', click: () => sendRemoteControlAction('prev') },
        { type: 'separator' },
        { label: 'Mostrar Fluxo', click: showMainWindow },
        { label: 'Sair', click: () => { desktopState.quitting = true; app.quit(); } }
    ]);
}

function syncTray() {
    if (!desktopState.closeToTray) {
        if (appTray) { appTray.destroy(); appTray = null; }
        return;
    }
    if (!appTray) {
        let icon = nativeImage.createFromPath(path.join(__dirname, 'icon.ico'));
        if (icon.isEmpty()) icon = drawGlyph('logo', 32);
        appTray = new Tray(icon.resize({ width: 16, height: 16 }));
        appTray.on('click', showMainWindow);
    }
    appTray.setToolTip(desktopState.title ? `Fluxo Music - ${desktopState.title}`.slice(0, 120) : 'Fluxo Music');
    appTray.setContextMenu(buildTrayMenu());
}

function bindDesktopIntegration(win) {
    win.on('close', event => {
        if (desktopState.closeToTray && !desktopState.quitting) {
            event.preventDefault();
            win.hide();
        }
    });
    win.webContents.on('did-finish-load', () => {
        updateThumbarButtons();
        const code = desktopState.pendingInvite;
        desktopState.pendingInvite = '';
        if (code) setTimeout(() => deliverInvite(code), 400);
    });
}

if (typeof app.requestSingleInstanceLock === 'function' && !app.requestSingleInstanceLock()) {
    app.quit();
} else {
    app.on('second-instance', (event, argv) => {
        showMainWindow();
        deliverInvite(findInviteInArgs(argv));
    });
}
app.on('open-url', (event, url) => {
    event.preventDefault();
    deliverInvite(parseInviteLink(url));
});
app.on('before-quit', () => { desktopState.quitting = true; });
desktopState.pendingInvite = findInviteInArgs(process.argv);

ipcMain.on('playback-state', (event, state) => {
    const playing = state?.playing === true;
    const title = String(state?.title || '').slice(0, 120);
    publicPlayerState.playing = playing;
    publicPlayerState.title = String(state?.trackTitle || '').slice(0, 160);
    publicPlayerState.artist = String(state?.artist || '').slice(0, 120);
    publicPlayerState.thumbnail = /^https:\/\//.test(String(state?.thumbnail || '')) ? String(state.thumbnail).slice(0, 600) : '';
    publicPlayerState.upNext = cleanStateList(state?.upNext, 8);
    publicPlayerState.requests = cleanStateList(state?.requests, 8);
    if (playing === desktopState.playing && title === desktopState.title) return;
    desktopState.playing = playing;
    desktopState.title = title;
    updateThumbarButtons();
    if (appTray) syncTray();
});

ipcMain.on('desktop-settings', (event, settings) => {
    desktopState.closeToTray = settings?.closeToTray === true;
    syncTray();
});

app.whenReady().then(async () => {
    // fluxo://sala/CODE opens the app on an invite. Only the installed app registers itself.
    if (app.isPackaged && !app.isDefaultProtocolClient('fluxo')) app.setAsDefaultProtocolClient('fluxo');
    await startControlServer();
    warmupYtDlp();
    createWindow();
    setupAutoUpdater();

    app.on('activate', function () {
        if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
});

app.on('window-all-closed', function () {
    if (process.platform !== 'darwin') app.quit();
});

// ========================================================
// CONTROLES DE JANELA (MINIMIZAR, FECHAR, PINAR)
// ========================================================
ipcMain.on('minimize-window', () => {
    if (mainWindow) mainWindow.minimize();
});

ipcMain.on('close-window', () => {
    if (mainWindow) mainWindow.close();
});

ipcMain.on('toggle-fullscreen', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win) return;
    win.setFullScreen(!win.isFullScreen());
});

ipcMain.on('toggle-always-on-top', (event, isPinned) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (win) win.setAlwaysOnTop(isPinned);
});

ipcMain.on('discord-presence-update', (event, track, state) => {
    updateDiscordPresence(track, state);
});

ipcMain.on('discord-presence-clear', () => {
    clearDiscordPresence();
});

ipcMain.handle('discord-status-get', () => discordStatus);

ipcMain.handle('discord-presence-reset', async () => {
    await resetDiscordPresenceClient();
    return discordStatus;
});

ipcMain.handle('discord-presence-test', async () => {
    const testTrack = {
        title: 'Teste do Fluxo RPC',
        artist: 'Fluxo Music',
        thumbnail: '',
        url: 'https://www.youtube.com/',
        fluxoUrl: FLUXO_RPC_URL,
        progressText: '0:11 / 3:39',
        startedAt: Date.now() - 11000,
        endsAt: Date.now() + 208000
    };

    await updateDiscordPresence(testTrack, 'playing');
    return discordStatus;
});

ipcMain.handle('app-info-get', () => ({
    version: app.getVersion(),
    isPackaged: app.isPackaged,
    argv: process.argv,
    platform: process.platform,
    appPath: app.getAppPath(),
    userDataPath: app.getPath('userData'),
    downloadsPath: app.getPath('downloads'),
    discord: discordStatus,
    ytDlpPath,
    ytDlpWarmup: ytDlpWarmupStatus,
    controlServer: controlServerInfo,
    pluginsPath: getPluginsDir()
}));

ipcMain.handle('cover-palette', async (event, url) => {
    try {
        return await getCoverPalette(url);
    } catch (error) {
        return { error: error.message || 'Nao foi possivel tirar as cores da capa.' };
    }
});
ipcMain.handle('local-library-list', () => scanLocalLibrary());
ipcMain.handle('local-library-open-folder', async () => {
    const root = getLocalLibraryRoot();
    await fs.promises.mkdir(root, { recursive: true });
    return shell.openPath(root);
});

ipcMain.handle('plugins-list', () => scanFluxoPlugins());

ipcMain.handle('plugins-open-folder', async () => {
    await ensurePluginStarterFile();
    const directory = getPluginsDir();
    await shell.openPath(directory);
    return { success: true, directory };
});

ipcMain.handle('external-url-open', async (event, rawUrl) => {
    const allowed = new Set(['https://livepix.gg/devpotato']);
    const url = String(rawUrl || '').trim().replace(/\/+$/, '');
    if (!allowed.has(url)) {
        return { success: false, error: 'URL externa nao autorizada.' };
    }

    await shell.openExternal(url);
    return { success: true, url };
});

ipcMain.handle('network-diagnostics-run', async () => {
    async function checkSearch(label, action) {
        const start = Date.now();
        try {
            const tracks = await withDeadline(action(), 8000, label);
            return { label, ok: tracks.length > 0, ms: Date.now() - start, error: tracks.length ? '' : 'Sem resultados' };
        } catch { return { label, ok: false, ms: Date.now() - start, error: 'Busca indisponivel ou lenta' }; }
    }
    const checks = await Promise.all([
        checkSearch('Busca YouTube', () => searchYouTubeWithYtSearch('Kamaitachi Carnaval', 1)),
        checkSearch('Busca SoundCloud', () => searchSoundCloudTracks('Tycho Awake', 1)),
        timedFetch('https://open.spotify.com'),
        timedFetch('https://fluxo-music-default-rtdb.firebaseio.com/rooms/ZZZZ/createdAt.json')
    ]);

    return {
        generatedAt: new Date().toISOString(),
        online: checks.some(check => check.ok),
        checks,
        streamCacheSize: streamUrlCache.size,
        inflightStreams: streamUrlInflight.size,
        ytDlpPath,
        ytDlpExists: fs.existsSync(ytDlpPath),
        jsRuntimeExists: fs.existsSync(jsRuntimePath),
        ytDlpWarmup: ytDlpWarmupStatus,
        controlServer: controlServerInfo,
        pluginsPath: getPluginsDir()
    };
});

ipcMain.handle('stream-cache-clear', () => {
    streamUrlCache.clear();
    streamUrlInflight.clear();
    // Keep current proxy tokens alive so clearing cache does not stop playback.
    return { success: true };
});

ipcMain.handle('diagnose-media', async (event, track, quality = 'audio') => {
    const target = getTrackTargetFromPayload(track);
    const startedAt = Date.now();
    const result = {
        ok: false,
        quality,
        target,
        generatedAt: new Date().toISOString(),
        checks: [
            { name: 'yt-dlp', ok: fs.existsSync(ytDlpPath), detail: ytDlpPath }
        ],
        metadata: null,
        reason: ''
    };

    if (!target) {
        result.reason = 'Faixa sem URL, ID ou termo de busca para diagnosticar.';
        return result;
    }

    if (!fs.existsSync(ytDlpPath)) {
        result.reason = 'yt-dlp nao foi encontrado no pacote do Fluxo.';
        return result;
    }

    try {
        result.metadata = {
            title: track?.title || '',
            extractor: track?.source || '',
            duration: track?.duration || 0
        };
        const stream = await resolveTrackStreamUrl(track, quality, { forceRefresh: true });
        if (!stream?.url) throw new Error('Nao foi possivel resolver esta faixa.');
        const response = await fetchMedia(stream.url, { headers: { Range: 'bytes=0-2047' } }, 12000);
        const type = response.headers.get('content-type') || '';
        result.ok = response.ok && /audio|video|octet-stream|mpegurl/i.test(type);
        await response.body?.cancel();
        result.reason = result.ok ? `Servidor entregou midia: HTTP ${response.status} (${type}).` : `Servidor recusou a midia: HTTP ${response.status} (${type}).`;
        result.checks.push({ name: 'Entrega de midia', ok: result.ok, detail: result.reason });
    } catch (error) {
        result.reason = getFriendlyMediaError(error);
        result.raw = String(error?.stderr || error?.message || error || '').slice(0, 1200);
        result.checks.push({ name: 'stream', ok: false, detail: result.reason });
    }

    result.elapsedMs = Date.now() - startedAt;
    return result;
});

ipcMain.handle('now-playing-widget-open', (event, mode = 'widget') => openNowPlayingWindow(mode));

ipcMain.on('now-playing-widget-update', (event, payload) => {
    lastNowPlayingPayload = payload || {};
    updateAuxNowPlayingWindows();
});

// ========================================================
// LÓGICA DO MINI-PLAYER (COM MEMÓRIA DE TELA)
// ========================================================
ipcMain.on('toggle-mini-player', (event, isMini) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win) return;

    if (isMini) {
        normalBounds = win.getBounds();
        win.setMinimumSize(480, 110);
        win.setSize(580, 110);
        win.setAlwaysOnTop(true);
    } else {
        win.setMinimumSize(800, 600);
        if (normalBounds) {
            win.setBounds(normalBounds);
        } else {
            win.setSize(1200, 750);
            win.center();
        }
        win.setAlwaysOnTop(false);
    }
});

// ========================================================
// MOTOR DE EXTRAÇÃO VIA API DO YT-DLP (ALTA QUALIDADE + ANTI-BOT)
// ========================================================

ipcMain.handle('get-stream-url', async (event, url, quality = 'audio', options = {}) => {
    const resolved = await resolveTrackStreamUrl(url, quality, { forceRefresh: options?.forceRefresh === true });
    return resolved?.url || null;
});

ipcMain.handle('resolve-track-stream', async (event, track, quality = 'audio', options = {}) => {
    return resolveTrackStreamUrl(track, quality, { forceRefresh: options?.forceRefresh === true });
});

// ========================================================
// Public Spotify metadata; audio is resolved separately by the player.
// ========================================================

ipcMain.handle('get-spotify-info', async (event, url) => {
    try {
        url = await resolveSpotifyUrl(url);
        const match = new URL(url).pathname.match(/^\/(?:intl-[a-z-]+\/)?(?:embed\/)?(playlist|album|track)\/([a-zA-Z0-9]{22})\/?$/i);
        if (!match) throw new Error('Cole um link de musica, album ou playlist publica do Spotify.');
        const [, type, id] = match;
        const res = await fetch(`https://open.spotify.com/embed/${type}/${id}`, { signal: AbortSignal.timeout(20000) });
        if (!res.ok) throw new Error(`Spotify indisponivel (HTTP ${res.status}). Tente novamente mais tarde.`);
        const html = await res.text();
        return parseSpotifyEmbed(html, type.toLowerCase());
    } catch (error) {
        console.error("Erro no scraping do Spotify:", error);
        return { error: error.message || 'Nao foi possivel acessar o Spotify.' };
    }
});
ipcMain.handle('get-deezer-info', async (event, url) => {
    try {
        return await getDeezerCollection(url);
    } catch (error) {
        console.error('Erro no Deezer:', error.message);
        return { error: error.message || 'Nao foi possivel acessar o Deezer.' };
    }
});
// =========================================================================
// SISTEMA DE BUSCA (yt-search)
// =========================================================================
ipcMain.handle('search-audio', async (event, query) => {
    try {
        const mediaTarget = extractFirstHttpUrl(query);

        if (isDirectSoundCloudTarget(mediaTarget)) {
            return await extractSoundCloudTracks(mediaTarget);
        }

        if (isDirectYouTubeTarget(mediaTarget)) {
            return await extractYouTubeTracks(mediaTarget);
        }

        let videos = [];
        let providers = [];

        try {
            const [youtubeResult, soundCloudResult] = await Promise.allSettled([
                withDeadline(searchYouTubeWithYtSearch(query, 8), 8500, 'YouTube'),
                withDeadline(searchSoundCloudTracks(query, 5), 4500, 'SoundCloud')
            ]);
            const youtubeTracks = youtubeResult.status === 'fulfilled' ? youtubeResult.value : [];
            const soundCloudTracks = soundCloudResult.status === 'fulfilled' ? soundCloudResult.value : [];
            providers = [
                { name: 'YouTube', ok: youtubeResult.status === 'fulfilled', count: youtubeTracks.length },
                { name: 'SoundCloud', ok: soundCloudResult.status === 'fulfilled', count: soundCloudTracks.length }
            ];
            if (youtubeResult.status === 'rejected') console.log('yt-search falhou:', youtubeResult.reason?.message || youtubeResult.reason);
            if (soundCloudResult.status === 'rejected') console.log('SoundCloud search falhou:', soundCloudResult.reason?.message || soundCloudResult.reason);
            videos = [...youtubeTracks, ...soundCloudTracks];
        } catch (searchError) {
            console.log('yt-search falhou, tentando fallback yt-dlp:', searchError.message);
        }

        if (videos.length === 0) {
            try {
                videos = await searchWithYtDlp(query);
                if (videos.length) providers = providers.map(provider => provider.name === 'YouTube' ? { ...provider, ok: true, count: videos.length } : provider);
            } catch (fallbackError) {
                console.log('yt-dlp search falhou:', fallbackError.message);
                videos = [];
            }
        }

        if (!videos.length && providers.length && providers.every(provider => !provider.ok)) {
            throw new Error('Servicos de busca indisponiveis. Confira a conexao e tente novamente.');
        }
        return { tracks: videos, providers };
    } catch (error) {
        console.error('Erro interno na busca:', error);
        throw new Error('Falha ao buscar no YouTube.');
    }
});
//=================================================
// DESCARREGAR ARQUIVO DE ÁUDIO PARA A PASTA DOWNLOADS
// ========================================================
ipcMain.handle('download-audio', async (event, url, title, collectionTitle = '') => {
    try {
        const downloadsPath = app.getPath('downloads');
        const targetDir = collectionTitle
            ? path.join(downloadsPath, 'Fluxo Music', sanitizeFileName(collectionTitle, 'Playlist'))
            : path.join(downloadsPath, 'Fluxo Music');
        await fs.promises.mkdir(targetDir, { recursive: true });

        const safeTitle = sanitizeFileName(title);
        const outputPath = path.join(escapeYtDlpTemplate(targetDir), `${escapeYtDlpTemplate(safeTitle)}.%(ext)s`);

        await ytDlpWithExtractorFallback(normalizeYouTubeTarget(url || title), {
            extractAudio: true,
            audioFormat: 'mp3',
            audioQuality: '0',
            format: 'bestaudio/best',
            output: outputPath,
            noWarnings: true,
            noPlaylist: true
        }, 'download de audio');

        return { success: true, path: targetDir };
    } catch (error) {
        console.error('Erro no download:', error.message);
        return { success: false, error: getFriendlyMediaError(error) };
    }
});

ipcMain.handle('convert-current-track', async (event, track, format = 'mp3') => {
    try {
        if (isLocalTrackPayload(track)) return { success: false, error: 'Esta faixa ja e um arquivo no seu PC.' };
        const allowed = new Set(['mp3', 'm4a', 'wav', 'opus', 'flac']);
        const audioFormat = allowed.has(String(format).toLowerCase()) ? String(format).toLowerCase() : 'mp3';
        const targetDir = path.join(app.getPath('downloads'), 'Fluxo Music', 'Convertidos');
        await fs.promises.mkdir(targetDir, { recursive: true });

        const title = sanitizeFileName(track?.title, 'Fluxo Convertido');
        const outputPath = path.join(escapeYtDlpTemplate(targetDir), `${escapeYtDlpTemplate(title)}.%(ext)s`);

        await ytDlpWithExtractorFallback(getTrackTargetFromPayload(track), {
            extractAudio: true,
            audioFormat,
            audioQuality: '0',
            format: 'bestaudio/best',
            output: outputPath,
            noWarnings: true,
            noPlaylist: true
        }, 'conversao de faixa');

        return { success: true, path: targetDir };
    } catch (error) {
        console.error('Erro ao converter faixa:', error.message);
        return { success: false, error: getFriendlyMediaError(error) };
    }
});

ipcMain.handle('export-track-sample', async (event, track, startSeconds = 0, endSeconds = 30) => {
    try {
        if (isLocalTrackPayload(track)) return { success: false, error: 'Esta faixa ja e um arquivo no seu PC.' };
        const start = Math.max(0, Number(startSeconds) || 0);
        const end = Math.max(start + 1, Number(endSeconds) || start + 30);
        const targetDir = path.join(app.getPath('downloads'), 'Fluxo Music', 'Samples');
        await fs.promises.mkdir(targetDir, { recursive: true });

        const title = sanitizeFileName(`${track?.title || 'Fluxo Sample'} ${formatSecondsLabel(start)}-${formatSecondsLabel(end)}`, 'Fluxo Sample');
        const outputPath = path.join(escapeYtDlpTemplate(targetDir), `${escapeYtDlpTemplate(title)}.%(ext)s`);

        await ytDlpWithExtractorFallback(getTrackTargetFromPayload(track), {
            extractAudio: true,
            audioFormat: 'mp3',
            audioQuality: '0',
            format: 'bestaudio/best',
            downloadSections: `*${start}-${end}`,
            forceKeyframesAtCuts: true,
            output: outputPath,
            noWarnings: true,
            noPlaylist: true
        }, 'sample de faixa');

        return { success: true, path: targetDir };
    } catch (error) {
        console.error('Erro ao exportar sample:', error.message);
        return { success: false, error: getFriendlyMediaError(error) };
    }
});
// ========================================================
// SISTEMA DE ATALHOS GLOBAIS (SEGUNDO PLANO)
// ========================================================
// A global shortcut takes the key away from every other program, so plain keys
// (Space, arrows, letters) stay in-app only; they need Ctrl/Alt/Shift/Super or an F-key.
// The keyboard's media keys always work while global shortcuts are on.
const GLOBAL_SHORTCUT_ACTIONS = ['playPause', 'volUp', 'volDown', 'nextTrack', 'prevTrack'];
const MEDIA_KEY_ACTIONS = { MediaPlayPause: 'playPause', MediaNextTrack: 'nextTrack', MediaPreviousTrack: 'prevTrack' };

function isSafeGlobalAccelerator(accelerator) {
    const parts = String(accelerator || '').split('+').map(part => part.trim()).filter(Boolean);
    if (!parts.length) return false;
    const key = parts[parts.length - 1];
    const hasModifier = parts.slice(0, -1).some(part => /^(ctrl|control|cmd|command|cmdorctrl|commandorcontrol|alt|option|altgr|shift|super|meta)$/i.test(part));
    // Shift + a printable key would still steal a capital letter or symbol from text boxes.
    const onlyShift = parts.slice(0, -1).every(part => /^shift$/i.test(part));
    const printable = key.length === 1 || /^(space|plus)$/i.test(key);
    if (/^F([1-9]|1\d|2[0-4])$/i.test(key)) return true;
    if (/^Media|^Volume/i.test(key)) return true;
    return hasModifier && !(onlyShift && printable);
}

function registerGlobalShortcutSet(hotkeys = {}) {
    globalShortcut.unregisterAll();
    const result = { enabled: Boolean(hotkeys && hotkeys.globalEnabled), registered: [], skipped: [] };
    if (!result.enabled) return result;

    const send = actionName => {
        if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('global-shortcut-action', actionName);
    };
    const tryRegister = (accelerator, actionName, reasonIfBusy) => {
        try {
            if (globalShortcut.register(accelerator, () => send(actionName))) {
                result.registered.push(accelerator);
                return;
            }
        } catch {}
        if (reasonIfBusy) result.skipped.push({ action: actionName, key: accelerator, reason: reasonIfBusy });
    };

    for (const actionName of GLOBAL_SHORTCUT_ACTIONS) {
        const accelerator = String(hotkeys[actionName] || '').trim();
        if (!accelerator) continue;
        if (!isSafeGlobalAccelerator(accelerator)) {
            result.skipped.push({ action: actionName, key: accelerator, reason: 'needs-modifier' });
            continue;
        }
        tryRegister(accelerator, actionName, 'in-use');
    }
    for (const [mediaKey, actionName] of Object.entries(MEDIA_KEY_ACTIONS)) {
        if (!result.registered.includes(mediaKey)) tryRegister(mediaKey, actionName, '');
    }
    return result;
}

ipcMain.handle('register-global-shortcuts', (event, hotkeys) => registerGlobalShortcutSet(hotkeys && typeof hotkeys === 'object' ? hotkeys : {}));

ipcMain.on('unregister-global-shortcuts', () => {
    globalShortcut.unregisterAll();
});

// Remove os atalhos globais se o app for fechado para não travar as teclas do Windows
app.on('will-quit', () => {
    globalShortcut.unregisterAll();
});
