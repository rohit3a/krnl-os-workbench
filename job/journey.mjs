// The page's saves, seen: toasts for the board PNG and PDF, the document's Markdown, a failed save, a link the app
// held back, and the export row, in the desktop page and in a browser.
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

const [core, out] = process.argv.slice(2);
const repo = process.cwd();
const { chromium } = createRequire(path.join(repo, 'hub', 'package.json'))('playwright');
fs.mkdirSync(out, { recursive: true });
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'krnl-visual-'));
const problems = [];
const note = (s) => console.log(s);
const fail = (s) => {
  problems.push(s);
  console.log(`FAIL ${s}`);
};

const child = spawn(core, ['--db', path.join(work, 'krnl.db'), '--key-hex', crypto.randomBytes(32).toString('hex'), '--ui', path.join(repo, 'hub/dist-desktop'), '--name', 'Screen Check', '--email', 'screens@example.com'], { stdio: ['ignore', 'pipe', 'inherit'] });
const c = await new Promise((resolve, reject) => {
  let text = '';
  child.stdout.on('data', (d) => {
    text += d;
    const line = text.split('\n').find((l) => l.startsWith('{'));
    if (line) resolve(JSON.parse(line));
  });
  child.on('exit', (code) => reject(new Error(`krnl-serve exited ${code}`)));
});
async function rpc(kind, fnPath, args) {
  const res = await fetch(`${c.url}/api/rpc`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${c.token}` }, body: JSON.stringify({ calls: [{ kind, path: fnPath, args }] }) });
  const r = (await res.json()).results[0];
  if (r.status !== 'success') throw new Error(`${fnPath}: ${r.errorMessage}`);
  return r.value;
}
await rpc('mutation', 'users:ensure', { name: 'Screen Check', email: 'screens@example.com' });
const ws = await rpc('mutation', 'workspaces:create', { name: 'Screens' });
const project = await rpc('mutation', 'projects:create', { workspaceId: ws, name: 'Walk Launch' });
const doc = await rpc('mutation', 'docs:create', { workspaceId: ws, projectId: project, title: 'Launch plan' });
const board = await rpc('mutation', 'boards:create', { workspaceId: ws, projectId: project, name: 'Launch board' });
// One card, so the board has something to draw (an empty board says so and saves nothing).
const card = {
  id: 'c1', x: 0, y: 0, width: { mode: 'fixed', value: 320 }, height: { mode: 'hug' },
  chrome: { background: true, border: true, fill: 'white' },
  components: [{ id: 'k1', kind: 'headline', text: 'Launch board' }, { id: 'k2', kind: 'text', text: 'Ship the desktop saves.' }],
  children: [],
};
await rpc('mutation', 'boards:appendOps', { boardId: board, ops: [
  { hid: 'seed-card', label: 'New card', op: JSON.stringify({ type: 'createCard', card }), inv: JSON.stringify({ type: 'deleteCard', cardId: 'c1' }) },
] });
const at = (p) => `${c.url}/w/${ws}/p/${project}${p}`;

/** The desktop window's launch script, and a stand-in for the app: page_file.rs's commands answer as the app
 *  does, with " (2)" for the second save of a name; one name is refused with the Mac's words. */
function desktopWindow({ origin, token }) {
  if (window.location.origin !== origin) return;
  Object.defineProperty(window, '__KRNL_LOCAL__', { value: Object.freeze({ token, name: 'Screen Check', windowLabel: 'main-0', platform: 'linux' }) });
  const calls = [];
  const names = new Map();
  const taken = new Map();
  let next = 0;
  window.__appCalls = calls;
  const fixed = { cloud_account: null, local_runner_status: { state: 'not_installed' }, remote_home_status: { saved: false }, remote_home_move_status: null, remote_home_move_interrupted: null, 'plugin:window|is_fullscreen': false, 'plugin:window|set_background_color': null, 'plugin:app|set_app_theme': null };
  window.__TAURI_INTERNALS__ = {
    invoke: async (command, args = {}) => {
      calls.push({ command, args: command === 'save_page_file_write' ? { id: args.id } : args });
      if (command in fixed) return fixed[command];
      if (command === 'save_page_file_begin') {
        if (args.name === 'Refused.md') throw 'KRNL OS is not allowed to save in your Downloads folder. Allow it in System Settings, Privacy and Security, Files and Folders, then try again.';
        next += 1;
        names.set(next, args.name);
        return next;
      }
      if (command === 'save_page_file_write' || command === 'save_page_file_cancel' || command === 'save_page_file_show') return null;
      if (command === 'save_page_file_finish') {
        const name = names.get(args.id);
        const n = (taken.get(name) ?? 0) + 1;
        taken.set(name, n);
        return n === 1 ? name : name.replace(/(\.[^.]+)?$/, ` (${n})$1`);
      }
      throw `The stand-in desktop app has no ${command}.`;
    },
  };
}

const browser = await chromium.launch({ headless: true });
async function session(desktop, width, theme) {
  const context = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 900 }, colorScheme: theme, acceptDownloads: true });
  if (desktop) {
    await context.addInitScript(desktopWindow, { origin: new URL(c.url).origin, token: c.token });
    await context.route(`${c.url}/api/native/connectors`, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"runtime":{"node":{"state":"ready","version":"22.12.0"},"minimumNode":"20.0.0","bundled":false,"download":null,"downloadVersion":null},"sidecar":{"state":"stopped"},"workspace":null,"connectors":[]}' }));
  }
  const page = await context.newPage();
  page.on('pageerror', (e) => note(`pageerror: ${e.message}`));
  return { context, page };
}
async function agree(page) {
  const button = page.getByRole('button', { name: 'I agree', exact: true });
  if (await button.count()) await button.first().click();
}
const toast = (page, text) => page.locator('[data-sonner-toast]').filter({ hasText: text }).first();
async function shot(page, name) {
  // Taken once the menu that was used has closed and every toast has finished coming in.
  await page.getByRole('menu').waitFor({ state: 'hidden', timeout: 5000 }).catch(() => note(`${name}: a menu stayed open`));
  await page
    .waitForFunction(() => [...document.querySelectorAll('[data-sonner-toast]')].every((el) => el.getAnimations().length === 0), null, { timeout: 5000 })
    .catch(() => note(`${name}: a toast was still moving`));
  await page.screenshot({ path: path.join(out, `${name}.png`) });
  note(`shot ${name}.png`);
}
let page0 = null;
async function step(name, f) {
  try {
    await f();
  } catch (e) {
    fail(`${name}: ${e.message.split('\n')[0]}`);
    if (page0) {
      const said = await page0.locator('[data-sonner-toast]').allTextContents().catch(() => []);
      note(`${name}: toasts on screen: ${JSON.stringify(said)}`);
      await page0.screenshot({ path: path.join(out, `fail-${name.replaceAll(' ', '-')}.png`) }).catch(() => {});
    }
  }
}

for (const [width, theme] of [[1440, 'light'], [1440, 'dark'], [390, 'light']]) {
  const tag = `${width}-${theme}`;
  // The desktop page.
  {
    const { context, page } = await session(true, width, theme);
    page0 = page;
    await page.goto(at(`/boards/${board}`));
    await agree(page);
    await step(`desktop board png ${tag}`, async () => {
      await page.getByRole('button', { name: 'Board actions' }).click();
      await page.getByRole('menuitem', { name: 'Download as PNG' }).click();
      await toast(page, 'Saved Launch board.png to your Downloads folder').waitFor({ timeout: 30000 });
      await shot(page, `desktop-board-png-${tag}`);
    });
    await step(`desktop board pdf ${tag}`, async () => {
      await page.getByRole('button', { name: 'Board actions' }).click();
      await page.getByRole('menuitem', { name: 'Download as PDF' }).click();
      const t = toast(page, 'Saved Launch board.pdf to your Downloads folder');
      await t.waitFor({ timeout: 30000 });
      await shot(page, `desktop-board-pdf-${tag}`);
      await t.getByRole('button', { name: 'Show file' }).click();
      const calls = await page.evaluate(() => window.__appCalls.filter((x) => x.command === 'save_page_file_show'));
      if (!calls.length || typeof calls[0].args.id !== 'number' || Object.keys(calls[0].args).join() !== 'id') fail(`Show file asked ${JSON.stringify(calls)}`);
      else note(`Show file asked the app for save ${calls[0].args.id}, and nothing else`);
    });
    await step(`desktop link notice ${tag}`, async () => {
      // Exactly the line krnl-desktop notice.rs runs in the window (its test pins the text).
      await page.evaluate((origin) => {
        if (window.location.origin === origin) { window.dispatchEvent(new CustomEvent("krnl-app-notice", { detail: {"kind":"error","text":"Too many links are opening. Try again in a moment."} })); }
      }, new URL(c.url).origin);
      await toast(page, 'Too many links are opening').waitFor({ timeout: 5000 });
      await shot(page, `desktop-link-held-${tag}`);
    });
    await page.goto(at(`/docs/${doc}`));
    await step(`desktop doc md ${tag}`, async () => {
      await page.getByRole('button', { name: 'Page actions' }).first().click();
      await page.getByRole('menuitem', { name: 'Download Markdown' }).click();
      await toast(page, 'Saved Launch plan.md to your Downloads folder').waitFor({ timeout: 15000 });
      await shot(page, `desktop-doc-md-${tag}`);
    });
    await step(`desktop refused ${tag}`, async () => {
      await rpc('mutation', 'docs:update', { docId: doc, title: 'Refused' });
      await page.reload();
      await page.getByRole('button', { name: 'Page actions' }).first().click();
      await page.getByRole('menuitem', { name: 'Download Markdown' }).click();
      await toast(page, 'Refused.md was not saved.').waitFor({ timeout: 15000 });
      await shot(page, `desktop-refused-${tag}`);
      await rpc('mutation', 'docs:update', { docId: doc, title: 'Launch plan' });
    });
    await step(`desktop export row ${tag}`, async () => {
      await page.goto(`${c.url}/w/${ws}/settings/export`);
      await page.getByRole('button', { name: 'Export my data' }).click();
      await page.getByText(/Saved .*\.zip to your Downloads folder/).waitFor({ timeout: 60000 });
      // The row offers the file it saved, as the toast does when no row shows it.
      await page.getByRole('button', { name: 'Show file' }).waitFor({ timeout: 5000 });
      await shot(page, `desktop-export-row-${tag}`);
    });
    await context.close();
  }
  // A browser on the core, as before: the board says it downloaded, the document says nothing of its own.
  {
    const { context, page } = await session(false, width, theme);
    page0 = page;
    // Signed in as the screens tool signs a browser in: the launch token in the address, which the bundle moves out.
    await page.goto(`${c.url}/w/${ws}#krnl=${c.token}`);
    await agree(page);
    await page.goto(at(`/boards/${board}`));
    await agree(page);
    await step(`browser board png ${tag}`, async () => {
      await page.getByRole('button', { name: 'Board actions' }).click();
      const download = page.waitForEvent('download');
      await page.getByRole('menuitem', { name: 'Download as PNG' }).click();
      const d = await download;
      note(`browser downloaded ${d.suggestedFilename()}`);
      const t = toast(page, 'Downloaded Launch board.png');
      await t.waitFor({ timeout: 30000 });
      if (await t.getByRole('button', { name: 'Show file' }).count()) fail('a browser toast offers Show file');
      await shot(page, `browser-board-png-${tag}`);
    });
    await page.goto(at(`/docs/${doc}`));
    await step(`browser doc md ${tag}`, async () => {
      await page.getByRole('button', { name: 'Page actions' }).first().click();
      const download = page.waitForEvent('download');
      await page.getByRole('menuitem', { name: 'Download Markdown' }).click();
      const d = await download;
      note(`browser downloaded ${d.suggestedFilename()}`);
      if (await page.locator('[data-sonner-toast]').count()) fail('a browser said something of its own for the Markdown');
      await shot(page, `browser-doc-md-${tag}`);
    });
    await context.close();
  }
}
await browser.close();
child.kill();
note(problems.length ? `${problems.length} problems` : 'all steps passed');
process.exit(problems.length ? 1 : 0);
