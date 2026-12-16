// w4/loading in a real browser, on krnl-serve (the Rust core) serving the desktop UI bundle.
//  - F22: a core for one person with no app window. The Dev mode page and the site frame's Connect card say to
//    open the app before Connect, and the Connect popup says to open the app, then press Connect again.
//  - The real rate limit (ATLAS_RPC_LIMIT=40): the core's own 429 and Retry-After, on the loading screen.
// Usage: node core.mjs <krnl-serve> <ui dir> <out dir>
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const [bin, ui, out] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const require = createRequire(path.resolve('hub/package.json'));
const { chromium } = require('playwright');
const log = [];
const note = (what, extra = {}) => {
  log.push({ what, ...extra });
  console.log(what, JSON.stringify(extra));
};

function start(env = {}) {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'core-'));
  const core = spawn(bin, ['--db', path.join(work, 'krnl.db'), '--key-hex', crypto.randomBytes(32).toString('hex'), '--ui', ui, '--name', 'Core Check', '--email', 'core@example.com'], {
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, NO_COLOR: '1', ...env },
  });
  core.stderr.on('data', () => {});
  return new Promise((resolve, reject) => {
    let buf = '';
    core.stdout.on('data', (c) => {
      buf += c;
      const line = buf.split('\n').find((l) => l.startsWith('{'));
      if (line) resolve({ ...JSON.parse(line), core, url: JSON.parse(line).url.replace(/\/$/, '') });
    });
    core.on('exit', (code) => reject(new Error(`krnl-serve exited ${code}`)));
  });
}
async function post(c, calls) {
  const res = await fetch(`${c.url}/api/rpc`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${c.token}` }, body: JSON.stringify({ calls }) });
  return { status: res.status, retryAfter: res.headers.get('retry-after'), body: await res.json() };
}
async function one(c, kind, p, args) {
  const { body } = await post(c, [{ kind, path: p, args }]);
  const r = body.results[0];
  if (r.status !== 'success') throw new Error(`${p}: ${r.errorMessage}`);
  return r.value;
}
async function seed(c) {
  await one(c, 'mutation', 'users:ensure', { name: 'Core Check', email: 'core@example.com' });
  const ws = await one(c, 'mutation', 'workspaces:create', { name: 'Core' });
  const pid = await one(c, 'mutation', 'projects:create', { workspaceId: ws, name: 'Site' });
  return { ws, pid };
}

const VARIANTS = [
  { tag: '1440-light', viewport: { width: 1440, height: 900 }, colorScheme: 'light' },
  { tag: '1440-dark', viewport: { width: 1440, height: 900 }, colorScheme: 'dark' },
  { tag: '390', viewport: { width: 390, height: 844 }, colorScheme: 'light', isMobile: true, hasTouch: true },
];

const browser = await chromium.launch({ headless: true });
const a = await start();
const ids = await seed(a);
const config = await (await fetch(`${a.url}/api/config`)).json();
note('core config', { devmodeHandoff: config.devmodeHandoff });

for (const v of VARIANTS) {
  const context = await browser.newContext({ viewport: v.viewport, colorScheme: v.colorScheme, isMobile: v.isMobile, hasTouch: v.hasTouch });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  // Signed in as a browser on the core is, with the launch token in the address.
  await page.goto(`${a.url}/w/${ids.ws}/p/${ids.pid}/devmode#krnl=${a.token}`);
  const noteEl = page.locator('[data-slot="devmode-no-app"]');
  await noteEl.waitFor({ timeout: 30_000 }).catch(() => {});
  await page.waitForTimeout(1_000);
  note(`${v.tag} dev mode page`, { noApp: (await noteEl.count()) ? await noteEl.innerText() : null });
  await page.screenshot({ path: `${out}/${v.tag}-f22-devmode-page.png`, fullPage: false });
  if (await noteEl.count()) {
    await noteEl.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${out}/${v.tag}-f22-devmode-page-note.png` });
  }

  // The site frame, as a site would load it, and its Connect.
  const frame = await context.newPage();
  await frame.goto(`${a.url}/api/devmode/frame?site=abcdefghijklmnop1234`);
  await frame.waitForTimeout(2_000);
  note(`${v.tag} frame`, { text: (await frame.locator('body').innerText()).slice(0, 400) });
  await frame.screenshot({ path: `${out}/${v.tag}-f22-frame.png` });
  const connect = frame.getByRole('button', { name: /connect/i }).first();
  if (await connect.count()) {
    const popupP = context.waitForEvent('page', { timeout: 10_000 }).catch(() => null);
    await connect.click();
    const popup = await popupP;
    if (popup) {
      await popup.setViewportSize(v.viewport);
      await popup.waitForLoadState('load');
      await popup.getByText(/Open the KRNL OS app|Sign in|Connect/).first().waitFor({ timeout: 20_000 }).catch(() => {});
      await popup.waitForTimeout(1_500);
      note(`${v.tag} popup`, { url: popup.url().replace(/site=[^&]+/, 'site=…'), text: (await popup.locator('body').innerText()).slice(0, 300) });
      await popup.screenshot({ path: `${out}/${v.tag}-f22-popup.png` });
    } else note(`${v.tag} popup`, { opened: false });
  } else note(`${v.tag} frame`, { connectButton: false });
  note(`${v.tag} page errors`, { errors });
  await context.close();
}

// The real limit: 40 calls a minute. The page's first loads pass it, and the loading screen or the app says so.
const b = await start({ ATLAS_RPC_LIMIT: '40' });
const bIds = await seed(b);
const burn = await post(b, Array.from({ length: 40 }, () => ({ kind: 'query', path: 'users:me', args: {} })));
note('limit: after 40 calls and seeding', { status: burn.status, retryAfter: burn.retryAfter });
for (const v of VARIANTS) {
  const context = await browser.newContext({ viewport: v.viewport, colorScheme: v.colorScheme, isMobile: v.isMobile, hasTouch: v.hasTouch });
  const page = await context.newPage();
  let rpc = 0;
  let refused = 0;
  page.on('response', (r) => {
    if (!r.url().includes('/api/rpc')) return;
    rpc++;
    if (r.status() === 429) refused++;
  });
  await page.goto(`${b.url}/w/${bIds.ws}/p/${bIds.pid}/issues#krnl=${b.token}`);
  const bar = page.locator('[data-slot="rate-limited-bar"]');
  await bar.waitFor({ timeout: 30_000 }).catch(() => {});
  await page.waitForTimeout(1_000);
  note(`${v.tag} limit`, { bar: (await bar.count()) ? await bar.innerText() : null, loading: await page.locator('[data-slot="page-loading"]').count(), rpc, refused });
  await page.screenshot({ path: `${out}/${v.tag}-core-rate-limited.png` });
  const before = rpc;
  await page.waitForTimeout(10_000);
  note(`${v.tag} limit: requests in the next 10 s`, { sent: rpc - before });
  await context.close();
}

a.core.kill('SIGTERM');
b.core.kill('SIGTERM');
await browser.close();
fs.writeFileSync(`${out}/core.json`, JSON.stringify(log, null, 1));
