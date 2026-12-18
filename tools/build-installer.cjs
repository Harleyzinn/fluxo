#!/usr/bin/env node
// Builds dist/Fluxo-Music-Setup-<version>.exe: the Rust app, its uninstaller and helper
// binaries packed into one custom installer.
//
// On Windows it uses cargo with the MSVC toolchain. Elsewhere it cross-compiles with
// cargo-xwin (cargo install cargo-xwin --locked; needs clang, lld and llvm-rc).
// Usage: node tools/build-installer.cjs [--skip-app]

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const root = path.resolve(__dirname, '..');
const target = 'x86_64-pc-windows-msvc';
const onWindows = process.platform === 'win32';
const version = require(path.join(root, 'package.json')).version;
const skipApp = process.argv.includes('--skip-app');

function run(cmd, args, opts = {}) {
    console.log(`> ${cmd} ${args.join(' ')}`);
    execFileSync(cmd, args, { stdio: 'inherit', cwd: root, ...opts });
}

function cargoWin(dir, args, env = {}) {
    const sub = onWindows ? ['build'] : ['xwin', 'build'];
    run('cargo', [...sub, '--release', '--target', target, ...args], { cwd: path.join(root, dir), env: { ...process.env, ...env } });
}

function need(file, hint) {
    if (!fs.existsSync(file)) {
        console.error(`faltando: ${path.relative(root, file)}${hint ? ` (${hint})` : ''}`);
        process.exit(1);
    }
    return file;
}

const appOut = path.join(root, 'src-tauri', 'target', target, 'release');
const instOut = path.join(root, 'installer', 'target', target, 'release');
const work = path.join(root, 'dist-tauri', 'installer');
fs.mkdirSync(work, { recursive: true });

// 1. Interface and helper binaries, then the app itself.
run('node', ['tools/tauri-stage.cjs']);
if (!skipApp) cargoWin('src-tauri', []);

// 2. Uninstaller (no payload) and the host packer.
cargoWin('installer', ['--bin', 'fluxo-uninstall']);
run('cargo', ['build', '--release', '--bin', 'fluxo-pack'], { cwd: path.join(root, 'installer') });
const packer = path.join(root, 'installer', 'target', 'release', onWindows ? 'fluxo-pack.exe' : 'fluxo-pack');

// 3. Payload: names are the paths inside the install folder.
const bin = path.join(root, 'dist-tauri', 'bin');
const files = [
    ['Fluxo Music.exe', need(path.join(appOut, 'fluxo-music.exe'), 'build do app')],
    ['uninstall.exe', need(path.join(instOut, 'fluxo-uninstall.exe'))],
    ['yt-dlp-bin/yt-dlp.exe', need(path.join(bin, 'yt-dlp.exe'), 'npm ci baixa o yt-dlp')],
    ['yt-dlp-bin/deno.exe', need(path.join(bin, 'deno.exe'), 'npm run prepare:media baixa o Deno')],
    ['THIRD_PARTY_NOTICES.txt', need(path.join(root, 'THIRD_PARTY_NOTICES.txt'))]
];
const payload = path.join(work, 'payload.zst');
run(packer, [payload, ...files.map(([name, file]) => `${name}=${file}`)]);

// 4. The setup embeds the payload.
cargoWin('installer', ['--bin', 'fluxo-setup'], { FLUXO_PAYLOAD: payload });

const dist = path.join(root, 'dist');
fs.mkdirSync(dist, { recursive: true });
const setup = path.join(dist, `Fluxo-Music-Setup-${version}.exe`);
fs.copyFileSync(path.join(instOut, 'fluxo-setup.exe'), setup);
// latest.yml: the 3.9 apps (electron-updater, generic provider on releases/latest/download)
// read it, download this setup and run it with --updated, which installs without asking.
const bytes = fs.readFileSync(setup);
const sha512 = require('crypto').createHash('sha512').update(bytes).digest('base64');
const name = path.basename(setup);
fs.writeFileSync(path.join(dist, 'latest.yml'), [
    `version: ${version}`,
    'files:',
    `  - url: ${name}`,
    `    sha512: ${sha512}`,
    `    size: ${bytes.length}`,
    `path: ${name}`,
    `sha512: ${sha512}`,
    `releaseDate: '${new Date().toISOString()}'`,
    ''
].join('\n'));
const mb = (bytes.length / 1048576).toFixed(1);
console.log(`\ninstalador pronto: ${path.relative(root, setup)} (${mb} MB) e dist/latest.yml`);
