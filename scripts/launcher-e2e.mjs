// Runs "Abrir Tarkov MoA.bat" for real against a pretend GitHub (a local
// repository) and a pretend npm/compiler, in a temporary folder: installing,
// updating, and every way that can fail. Windows only; no window opens, no
// shortcut is touched and the real app is never started (MOA_TESTE).
//   node scripts/launcher-e2e.mjs [part of a scenario's name]
import { execFileSync, spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const BAT = 'Abrir Tarkov MoA.bat';
const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
const only = process.argv[2]?.toLowerCase();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const git = (cwd, ...args) =>
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false', ...args], { cwd, windowsHide: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

// The pretend compiler: the ".exe" is the text of src\version.txt. A version
// with src\fail.txt does not build, saying what is in that file.
const NPX = ['@echo off', 'echo build>>"%MOA_E2E%\\builds.txt"', 'if exist "src\\slow.txt" ping -n 8 127.0.0.1 >nul', 'if exist "src\\fail.txt" (', '  type "src\\fail.txt" 1>&2', '  exit /b 1', ')', 'if not exist "src-tauri\\target\\release" mkdir "src-tauri\\target\\release"', 'copy /y "src\\version.txt" "src-tauri\\target\\release\\tarkov-companion.exe" >nul', 'exit /b 0', ''].join('\r\n');
const NPM = ['@echo off', 'if not exist node_modules mkdir node_modules', 'echo ok>node_modules\\here.txt', 'echo added 1 package', 'exit /b 0', ''].join('\r\n');

class Pc {
  constructor() {
    this.base = mkdtempSync(join(tmpdir(), 'moa-bat-'));
    this.github = join(this.base, 'github.git');
    this.work = join(this.base, 'work');
    this.dest = join(this.base, 'Documentos', 'Tarkov MoA');
    this.temp = join(this.base, 'temp');
    for (const d of [this.work, this.temp, dirname(this.dest), join(this.base, 'Downloads')]) mkdirSync(d, { recursive: true });
    git(this.base, 'init', '--quiet', '--bare', '-b', 'main', this.github);
    git(this.base, 'clone', '--quiet', this.github, this.work);
    const put = (f, text) => {
      mkdirSync(dirname(join(this.work, f)), { recursive: true });
      writeFileSync(join(this.work, f), text);
    };
    put('package.json', '{}');
    put('src-tauri/Cargo.toml', '[package]');
    put('.gitattributes', '*.bat -text\n*.cmd -text\n');
    put('.gitignore', 'node_modules\ntarget\n');
    put('npx.cmd', NPX);
    put('npm.cmd', NPM);
    copyFileSync(join(repo, BAT), join(this.work, BAT));
    this.release({ 'src/version.txt': 'v1' });
  }
  /** A new version on GitHub: files to write (null removes). */
  release(files, title = 'version') {
    for (const [f, text] of Object.entries(files)) {
      const p = join(this.work, f);
      if (text === null) rmSync(p, { force: true });
      else {
        mkdirSync(dirname(p), { recursive: true });
        writeFileSync(p, text);
      }
    }
    git(this.work, 'add', '-A');
    git(this.work, 'commit', '--quiet', '-m', title);
    git(this.work, 'push', '--quiet', 'origin', 'HEAD:main');
    return git(this.work, 'rev-parse', 'HEAD');
  }
  run(bat, env = {}) {
    const child = spawn('cmd.exe', ['/d', '/c', `"${bat}"`], {
      cwd: dirname(bat),
      windowsHide: true,
      windowsVerbatimArguments: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      // (Without that variable the pretend npm, in the folder itself, is the one found.)
      env: { ...process.env, NoDefaultCurrentDirectoryInExePath: undefined, MOA_FROM_LAUNCHER: undefined, TEMP: this.temp, TMP: this.temp, MOA_E2E: this.base, MOA_TESTE: '1', MOA_NO_WAIT: '1', MOA_REPO: this.github, MOA_DEST: this.dest, ...env },
    });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (out += d));
    return new Promise((r) => child.on('close', (code) => r({ code, out, opened: /MOA-TESTE (ABRIU|JA-ABERTO)/.test(out), why: /MOTIVO=\[(.*?)\]/.exec(out)?.[1] ?? '', hint: /DICA=\[(.*?)\]/.exec(out)?.[1] ?? '' })));
  }
  async install() {
    const sent = join(this.base, 'Downloads', BAT);
    copyFileSync(join(repo, BAT), sent);
    return { ...(await this.run(sent)), sent };
  }
  open(env) {
    return this.run(join(this.dest, BAT), env);
  }
  exe(name = 'tarkov-companion.exe') {
    const p = join(this.dest, 'src-tauri', 'target', 'release', name);
    return existsSync(p) ? readFileSync(p, 'utf8').trim() : null;
  }
  builds() {
    const p = join(this.base, 'builds.txt');
    return existsSync(p) ? readFileSync(p, 'utf8').trim().split(/\r?\n/).length : 0;
  }
  folders() {
    return readdirSync(dirname(this.dest)).sort();
  }
  remove() {
    rmSync(this.base, { recursive: true, force: true, maxRetries: 5 });
  }
}

let failed = 0;
const is = (what, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed += 1;
  console.log(`   ${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : `: got ${JSON.stringify(got)}, wanted ${JSON.stringify(want)}`}`);
  return ok;
};
async function scenario(name, fn) {
  if (only && !name.toLowerCase().includes(only)) return;
  console.log(name);
  const pc = new Pc();
  const before = failed;
  let last;
  const keep = (r) => (last = r);
  try {
    await fn(pc, keep);
  } catch (e) {
    failed += 1;
    console.log('   FAIL', e);
  }
  if (failed > before) console.log(last?.out?.split(/\r?\n/).slice(-45).join('\n'), `\n   (kept: ${pc.base})`);
  else pc.remove();
}
/** A server on this PC that answers every Git request with `status`, or talks nonsense to TLS. */
async function badServer(kind) {
  const s = kind === 'tls' ? net.createServer((c) => { c.on('error', () => undefined); c.end('not tls\r\n'); }) : http.createServer((_, res) => { res.statusCode = kind; res.end('no'); });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  return { url: `${kind === 'tls' ? 'https' : 'http'}://127.0.0.1:${s.address().port}/moa.git`, close: () => s.close() };
}

await scenario('installs from a file someone was sent, then opens and updates', async (pc, keep) => {
  const r = keep(await pc.install());
  is('opened', [r.opened, r.why], [true, '']);
  is('built', [pc.exe(), pc.builds()], ['v1', 1]);
  is('the file that was sent deleted itself', existsSync(r.sent), false);
  keep(await pc.open());
  is('nothing new: not built again', pc.builds(), 1);
  pc.release({ 'data/snapshot/prices.json': '{"a":1}' }, 'chore(data): prices');
  keep(await pc.open());
  is('new prices: downloaded, not built', [pc.builds(), existsSync(join(pc.dest, 'data/snapshot/prices.json'))], [1, true]);
  pc.release({ 'src/version.txt': 'v2' });
  const up = keep(await pc.open());
  is('new version: built and opened', [up.opened, up.why, pc.exe(), pc.builds()], [true, '', 'v2', 2]);
  is('nothing left of the old one', pc.exe('tarkov-companion.anterior.exe'), null);
});

await scenario('a version that does not build leaves the one that was there', async (pc, keep) => {
  await pc.install();
  const bad = pc.release({ 'src/version.txt': 'v2', 'src/fail.txt': "error: linking with `link.exe` failed\nLINK : fatal error LNK1104: cannot open file 'x.exe'\n" });
  const r = keep(await pc.open());
  is('the old one opens', [r.opened, pc.exe(), pc.exe('tarkov-companion.anterior.exe')], [true, 'v1', null]);
  is('and says why', [r.why.startsWith('A versão nova não compilou neste PC'), r.hint.includes('antivírus')], [true, true]);
  is('noted for the app', readFileSync(join(pc.dest, 'src-tauri/target/release/moa-build-failed.txt'), 'utf8').trim(), `${bad} busy`);
  is('the log has what the compiler said', readFileSync(join(pc.temp, 'TarkovMoA.log'), 'utf8').includes('LNK1104'), true);
  pc.release({ 'src/version.txt': 'v3', 'src/fail.txt': null });
  const fixed = keep(await pc.open());
  is('the fixed one builds', [fixed.why, pc.exe(), existsSync(join(pc.dest, 'src-tauri/target/release/moa-build-failed.txt'))], ['', 'v3', false]);
});

await scenario('the first build failing says why', async (pc, keep) => {
  pc.release({ 'src/fail.txt': 'error: failed to write x: There is not enough space on the disk. (os error 112)\n' });
  const r = keep(await pc.install());
  is('nothing to open', [r.opened, r.out.includes('O disco está cheio')], [false, true]);
});

for (const [name, kind, hint] of [
  ['an antivirus in the middle of HTTPS', 'tls', 'antivírus'],
  ['GitHub answering 502', 502, 'GitHub está com problema'],
  ['no way to GitHub', 'closed', 'internet'],
]) {
  await scenario(`${name} keeps the folder and opens it`, async (pc, keep) => {
    await pc.install();
    writeFileSync(join(pc.dest, 'mine.txt'), 'x');
    const s = kind === 'closed' ? { url: 'https://127.0.0.1:9/moa.git', close() {} } : await badServer(kind);
    const r = keep(await pc.open({ MOA_REPO: s.url }));
    s.close();
    is('opened, saying why', [r.opened, r.why, r.hint.includes(hint)], [true, 'Sem conexão com o GitHub agora.', true]);
    is('the same folder', [pc.folders(), existsSync(join(pc.dest, 'mine.txt')), pc.exe()], [['Tarkov MoA'], true, 'v1']);
  });
}

await scenario('a lock left by a Git that crashed is cleared', async (pc, keep) => {
  await pc.install();
  pc.release({ 'src/version.txt': 'v2' });
  writeFileSync(join(pc.dest, '.git', 'index.lock'), '');
  const r = keep(await pc.open());
  is('updated in the same folder', [r.why, pc.exe(), pc.folders()], ['', 'v2', ['Tarkov MoA']]);
});

await scenario('a damaged folder is replaced by a whole one', async (pc, keep) => {
  await pc.install();
  writeFileSync(join(pc.dest, 'node_modules', 'kept.txt'), 'x');
  rmSync(join(pc.dest, '.git', 'HEAD'));
  pc.release({ 'src/version.txt': 'v2' });
  const r = keep(await pc.open());
  is('opened the new version', [r.opened, r.why, pc.exe()], [true, '', 'v2']);
  is('the old folder is set aside', pc.folders(), ['Tarkov MoA', 'Tarkov MoA (antiga)']);
  is('what was downloaded came along', existsSync(join(pc.dest, 'node_modules', 'kept.txt')), true);
});

await scenario('a damaged folder without GitHub is left as it is', async (pc, keep) => {
  await pc.install();
  rmSync(join(pc.dest, '.git', 'HEAD'));
  const r = keep(await pc.open({ MOA_REPO: 'https://127.0.0.1:9/moa.git' }));
  is('opened the version that was there', [r.opened, pc.exe(), pc.folders()], [true, 'v1', ['Tarkov MoA']]);
  is('saying why', r.why.length > 0, true);
});

await scenario('two windows at once: the second waits for the first', async (pc, keep) => {
  await pc.install();
  pc.release({ 'src/version.txt': 'v2', 'src/slow.txt': 'x' });
  const first = pc.open();
  await sleep(6000);
  const second = keep(await pc.open());
  const one = await first;
  is('both opened', [one.opened, second.opened], [true, true]);
  is('the second waited', second.out.includes('já está abrindo em outra janela'), true);
  is('built once', [pc.exe(), pc.builds()], ['v2', 2]);
});

await scenario('with the game open nothing is built, unless asked', async (pc, keep) => {
  await pc.install();
  pc.release({ 'src/version.txt': 'v2' });
  const game = join(pc.base, 'EscapeFromTarkov.exe');
  copyFileSync(join(process.env.SystemRoot, 'System32', 'PING.EXE'), game);
  const playing = spawn(game, ['-n', '120', '127.0.0.1'], { windowsHide: true, stdio: 'ignore' });
  await sleep(500);
  const r = keep(await pc.open());
  is('the one that was there opens', [r.opened, pc.exe(), pc.builds()], [true, 'v1', 1]);
  const asked = keep(await pc.open({ MOA_UPDATE_NOW: '1' }));
  is('asked for: built', [asked.opened, pc.exe(), pc.builds()], [true, 'v2', 2]);
  playing.kill();
  await sleep(300);
});

console.log(failed ? `\n${failed} failed` : '\nall good');
process.exit(failed ? 1 : 0);
