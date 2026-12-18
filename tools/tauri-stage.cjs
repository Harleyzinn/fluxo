// Prepares what the Tauri (Rust) build embeds and ships:
//   dist-tauri/web  - the interface: only the files the app loads, so the .exe stays small;
//   dist-tauri/bin  - yt-dlp and Deno, shipped next to the app as resources.
// Also exports the phone remote / OBS pages for the Rust server to embed.
'use strict';

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const out = path.join(root, 'dist-tauri');
const web = path.join(out, 'web');
const bin = path.join(out, 'bin');

const WEB_FILES = [
    'index.html', 'script.js', 'style.css', 'icon.ico', 'themes-registry.js', 'themes-meta.js',
    'themes-collection.css', 'themes-volume-two.css', 'themes-volume-three.css', 'themes-volume-four.css',
    'themes-volume-five.css', 'themes-volume-six.css', 'themes-volume-seven.css', 'themes-volume-eight.css',
    'themes-volume-nine.css', 'themes-volume-ten.css', 'themes-volume-eleven.css', 'themes-rework.css',
    'node_modules/hls.js/dist/hls.min.js',
    'node_modules/@phosphor-icons/web/src/regular/style.css',
    'node_modules/@phosphor-icons/web/src/regular/Phosphor.woff2',
    'node_modules/@phosphor-icons/web/src/fill/style.css',
    'node_modules/@phosphor-icons/web/src/fill/Phosphor-Fill.woff2'
];
const WEB_DIRS = ['fonts', 'features'];

function copy(rel, toRoot = web) {
    const from = path.join(root, rel);
    const to = path.join(toRoot, rel);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(from, to);
}

function copyDir(rel) {
    for (const entry of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
        const child = path.join(rel, entry.name);
        if (entry.isDirectory()) copyDir(child);
        else copy(child);
    }
}

fs.rmSync(web, { recursive: true, force: true });
fs.mkdirSync(web, { recursive: true });
WEB_FILES.forEach(rel => copy(rel));
WEB_DIRS.forEach(copyDir);
copy('desktop/tauri-bridge.js');

// Only woff2 fonts ship: drop the other formats from the icon font CSS so it never asks for them.
for (const weight of ['regular', 'fill']) {
    const cssPath = path.join(web, 'node_modules/@phosphor-icons/web/src', weight, 'style.css');
    const css = fs.readFileSync(cssPath, 'utf8')
        .replace(/src:\s*url\(([^)]*\.woff2"?)\)\s*format\("woff2"\)[^;]*;/, 'src: url($1) format("woff2");');
    fs.writeFileSync(cssPath, css);
}

// The bridge runs before every other script, and the page may talk to Tauri's IPC.
const indexPath = path.join(web, 'index.html');
let html = fs.readFileSync(indexPath, 'utf8');
if (!html.includes('tauri-bridge.js')) {
    html = html.replace('<link rel="icon"', '<script src="desktop/tauri-bridge.js"></script>\n    <link rel="icon"');
}
html = html.replace(/connect-src 'self'/, "connect-src 'self' ipc: http://ipc.localhost");
fs.writeFileSync(indexPath, html);

// Helper binaries. The Windows build ships the .exe files the Electron build already downloads.
fs.mkdirSync(bin, { recursive: true });
const binaries = [
    ['node_modules/yt-dlp-exec/bin/yt-dlp.exe', 'yt-dlp.exe'],
    ['vendor/deno/deno.exe', 'deno.exe']
];
let missing = [];
for (const [from, name] of binaries) {
    const src = path.join(root, from);
    if (fs.existsSync(src)) fs.copyFileSync(src, path.join(bin, name));
    else missing.push(from);
}
if (missing.length) console.warn(`[tauri-stage] faltando (rode npm run prepare:media): ${missing.join(', ')}`);

// Remote control and OBS pages, embedded by src-tauri/src/server.rs.
const pages = require(path.join(root, 'desktop', 'remote-pages.js'));
const remoteDir = path.join(root, 'src-tauri', 'assets', 'remote');
fs.mkdirSync(remoteDir, { recursive: true });
const writeIfChanged = (file, content) => {
    const target = path.join(remoteDir, file);
    if (!fs.existsSync(target) || fs.readFileSync(target, 'utf8') !== content) fs.writeFileSync(target, content);
};
writeIfChanged('remote.html', pages.REMOTE_HTML);
writeIfChanged('remote.js', pages.REMOTE_JS);
writeIfChanged('obs.html', pages.OBS_HTML);
writeIfChanged('obs.js', pages.OBS_JS);
writeIfChanged('csp.txt', pages.PAGE_CSP);

let bytes = 0;
(function size(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) size(full);
        else bytes += fs.statSync(full).size;
    }
})(web);
console.log(`[tauri-stage] interface pronta: ${(bytes / 1024 / 1024).toFixed(1)} MB em dist-tauri/web`);
