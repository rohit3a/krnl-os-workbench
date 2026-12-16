// Wave 4, issues lane part 2: the issue list with a long key, the New issue draft offer and its Undo, a short window,
// text longer than an issue keeps, two tabs with and without Web Locks, the delete question, the issue page's labels,
// My issues and the S, P and I keys. It runs on main and on the branch alike: it records what it sees (CHECK lines)
// and pictures, and fails only when WB_STRICT=1 and a check failed. Run plain, --dark, --phone, --phone --dark.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

export default async ({ page, url, state, settle, shot, rpc }) => {
  const phone = (page.viewportSize()?.width ?? 1280) < 500;
  const dark = await page.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches);
  if (!phone) await page.setViewportSize({ width: 1440, height: 900 });
  const tag = `${phone ? '390' : '1440'}-${dark ? 'dark' : 'light'}`;
  const failed = [];
  const check = (ok, what, detail) => {
    console.log(`CHECK ${ok ? 'pass' : 'FAIL'} ${tag} ${what}${detail === undefined ? '' : ` ${JSON.stringify(detail)}`}`);
    if (!ok) failed.push(what);
  };
  const section = async (name, fn) => {
    try {
      await fn();
    } catch (e) {
      check(false, `${name} threw`, String(e?.message ?? e).split('\n')[0]);
      await shot(`error-${name}-${tag}`).catch(() => {});
      await page.keyboard.press('Escape').catch(() => {});
    }
  };
  const { projectId, workspaceId } = state.ids;
  const ws = await rpc('query', 'workspaces:get', { workspaceId });
  const me = ws.me._id;
  const dialog = page.getByRole('dialog');
  const band = page.locator('[data-slot=issue-draft-offer]');
  const animationsDone = (locator) =>
    locator.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished))).catch(() => {});

  /* A project keyed ABCDE whose next number is 1234, so a key is "ABCDE-1234". The number is set in the verify
     database: nothing in the API sets it. */
  const keys = ws.projects.find((p) => p.project.name === 'Long keys')?.project._id ??
    (await rpc('mutation', 'projects:create', { workspaceId, name: 'Long keys' }));
  const keysIssues = await rpc('query', 'issues:list', { projectId: keys });
  if (!keysIssues.rows.length) {
    await rpc('mutation', 'projects:update', { projectId: keys, key: 'ABCDE' }).catch((e) => console.log('key', e.message));
    const root = path.resolve(import.meta.dirname, '.');
    const stateFile = [path.join(process.cwd(), '.verify/state.json'), path.join(root, '../../.verify/state.json')].find((f) =>
      fs.existsSync(f),
    );
    const schema = stateFile ? JSON.parse(fs.readFileSync(stateFile, 'utf8')).schema : null;
    const db = process.env.ATLAS_TEST_DATABASE_URL ?? 'postgres://postgres:postgres@127.0.0.1:54329/postgres';
    if (schema)
      execFileSync('psql', [db, '-q', '-c',
        `update ${schema}.documents set doc = jsonb_set(doc, '{nextIssueNumber}', '1234') where tbl = 'projects' and id = '${keys}'`]);
    for (const [title, extra] of [
      ['A four digit number keeps its last digit', { assigneeId: me }],
      ['Nobody has this one yet', {}],
      ['Check the launch page at phone width', { priority: 2 }],
    ])
      await rpc('mutation', 'issues:create', { projectId: keys, title, ...extra });
  }
  const keysBase = `/w/${workspaceId}/p/${keys}/issues`;

  await section('keys', async () => {
    await page.goto(url(keysBase));
    await settle();
    await page.locator('[data-slot=list-row]').first().waitFor();
    await shot(`keys-list-${tag}`);
    const cut = await page.evaluate(() =>
      [...document.querySelectorAll('[data-slot=list-row]')].map((row) => {
        const key = [...row.querySelectorAll('span')].find((s) => /^[A-Z]+-\d+$/.test(s.textContent ?? '') && s.children.length === 0);
        return key ? { key: key.textContent, cut: key.scrollWidth > key.clientWidth + 0.5, width: Math.round(key.getBoundingClientRect().width) } : null;
      }).filter(Boolean),
    );
    check(cut.length > 0 && cut.every((k) => !k.cut), 'every key shows whole', cut);
  });

  /* New issue: the offer is there from the first frame, and does not move the fields. */
  const openNew = async () => {
    if (phone) await page.getByRole('button', { name: /^New issue/ }).first().click();
    else {
      await page.locator('main').click({ position: { x: 5, y: 5 } }).catch(() => {});
      await page.keyboard.press('Escape');
      await page.keyboard.press('c');
    }
    await dialog.waitFor();
  };
  await section('offer', async () => {
    await page.goto(url(state.routes.issues));
    await settle();
    await openNew();
    await dialog.getByPlaceholder('Issue title').fill(`Draft written at ${tag}`);
    await dialog.getByPlaceholder(/Add description/).fill('Kept on this device until it is made.');
    await page.reload();
    await settle();
    await openNew();
    const title = dialog.getByPlaceholder('Issue title');
    const y0 = (await title.boundingBox())?.y;
    const bandAtOpen = await band.count();
    await animationsDone(dialog);
    await page.waitForFunction(() => true);
    const y1 = (await title.boundingBox())?.y;
    check(bandAtOpen === 1, 'the offer is there as the dialog opens');
    check(y0 !== undefined && y0 === y1, 'the title field does not move when the offer is checked', { y0, y1 });
    await shot(`offer-${tag}`);
    await dialog.getByRole('button', { name: 'Discard' }).click();
    const undo = dialog.getByRole('button', { name: 'Undo' });
    const undoFocused = await undo.evaluate((el) => el === document.activeElement).catch(() => false);
    check(undoFocused, 'Undo is in the dialog and has the focus after Discard');
    await shot(`undo-${tag}`);
    if (await undo.count()) {
      await page.keyboard.press('Enter');
      check((await band.textContent())?.includes('Draft written at'), 'Enter on Undo brings the draft back');
    }
    await dialog.getByRole('button', { name: 'Restore' }).click();
    await page.waitForFunction(() => document.querySelector('#issue-title')?.value?.startsWith('Draft written at'));
    check(true, 'Restore fills the fields');
    // Over what an issue keeps: said, and Create issue is off.
    await dialog.getByPlaceholder(/Add description/).fill('x'.repeat(50_001));
    const over = dialog.getByText(/too long\. (An issue keeps|Shorten it to) 50,000/);
    check((await over.count()) === 1, 'a description over 50,000 says by how much');
    check(await dialog.getByRole('button', { name: /^Create issue/ }).isDisabled(), 'Create issue is off while it is too long');
    await dialog.getByPlaceholder(/Add description/).evaluate((el) => (el.scrollTop = 0));
    await shot(`over-${tag}`);
    await page.keyboard.press('Escape');
  });

  if (!phone)
    await section('short', async () => {
      await page.setViewportSize({ width: 1440, height: 560 });
      await page.goto(url(state.routes.issues));
      await settle();
      await openNew();
      await dialog.getByPlaceholder('Issue title').fill('A dialog in a short window');
      await dialog.getByPlaceholder(/Add description/).fill(Array.from({ length: 30 }, (_, i) => `Line ${i + 1}`).join('\n'));
      await animationsDone(dialog);
      const create = await dialog.getByRole('button', { name: /^Create issue/ }).boundingBox();
      check(!!create && create.y + create.height <= 560, 'Create issue stays in a 560 px window', create);
      await shot(`short-${tag}`);
      // Scrolled to the top, the footer still shows.
      await dialog.evaluate((el) => el.scrollTo(0, 0));
      const again = await dialog.getByRole('button', { name: /^Create issue/ }).boundingBox();
      check(!!again && again.y + again.height <= 560, 'Create issue shows with the dialog scrolled to its top', again);
      await shot(`short-top-${tag}`);
      await page.keyboard.press('Escape');
      await page.setViewportSize({ width: 1440, height: 900 });
    });

  /* The delete question names the issue by key and title, and the issue page's labels control. */
  await section('detail', async () => {
    const { id } = await rpc('mutation', 'issues:create', { projectId, title: 'Order the banners', labels: ['launch', 'print'] });
    await page.goto(url(`${state.routes.issues}/${id}`));
    await settle();
    const add = page.getByRole('button', { name: /^Add label$|Change labels|Add a label/ });
    const field = page.getByRole('textbox', { name: /^Add label/ });
    const control = (await add.count()) ? add.first() : field.first();
    const box = await control.boundingBox();
    check(!!box && box.height <= 32, 'the labels control keeps its size', box);
    await shot(`detail-${tag}`);
    // The header's Copy branch name and Assign agent: icons with Hints on a computer, rows of the "⋯" on a phone.
    const main = page.getByRole('main');
    const icons = {
      branch: await main.getByRole('button', { name: 'Copy branch name', exact: true }).count(),
      agent: await main.getByRole('button', { name: 'Assign agent', exact: true }).count(),
    };
    check(phone ? icons.branch === 0 && icons.agent === 0 : icons.branch === 1 && icons.agent === 1, `header icons on ${phone ? 'a phone: none' : 'a computer: both'}`, icons);
    if (phone) {
      await page.context().grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
      await main.getByRole('button', { name: 'More actions', exact: true }).click();
      const row = page.getByRole('menuitem', { name: 'Copy branch name' });
      await row.waitFor({ timeout: 3000 }).catch(() => {});
      const agentRow = page.getByRole('menuitem', { name: 'Assign agent' });
      const menuText = await page.locator('[data-slot=menu-sheet], [data-slot=dropdown-menu-content]').first().innerText().catch(() => '');
      check((await row.count()) === 1 && (await agentRow.count()) === 1, 'the "⋯" has Copy branch name and Assign agent', menuText);
      await animationsDone(page.locator('[data-slot=menu-sheet], [data-slot=dropdown-menu-content]').first()).catch(() => {});
      await shot(`detail-more-${tag}`);
      await row.click();
      const copied = await page.getByText('Branch name copied').waitFor({ timeout: 3000 }).then(() => true, () => false);
      check(copied, 'Copy branch name from the "⋯" copies it');
    }
    await page.getByRole('main').getByRole('button', { name: 'More actions', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Delete…' }).or(page.getByRole('button', { name: 'Delete…' })).click();
    const ask = page.getByRole('alertdialog');
    await ask.getByRole('button', { name: 'Delete', exact: true }).waitFor();
    await animationsDone(ask);
    const title = await ask.locator('[data-slot=dialog-title]').innerText();
    check(title.includes('Order the banners'), 'the delete question names the issue by its title', title);
    await shot(`delete-${tag}`);
    await page.keyboard.press('Escape');
  });

  await section('my-issues', async () => {
    await page.goto(url(`/w/${workspaceId}/my-issues`));
    await settle();
    await page.locator('[data-slot=list-row]').first().waitFor();
    await shot(`my-issues-${tag}`);
  });

  if (!phone)
    await section('shortcuts', async () => {
      await page.goto(url(keysBase));
      await settle();
      await page.locator('[data-slot=list-row]').first().waitFor();
      await page.locator('main').click({ position: { x: 5, y: 5 } }).catch(() => {});
      await page.keyboard.press('j');
      await page.keyboard.press('s');
      const menu = page.getByRole('menu');
      await menu.waitFor({ timeout: 2000 }).catch(() => {});
      check((await menu.count()) === 1, 'S opens the status menu on the keyboard row');
      await shot(`keys-s-${tag}`);
      await page.keyboard.press('Escape');
      await page.keyboard.press('p');
      await menu.waitFor({ timeout: 2000 }).catch(() => {});
      check((await menu.count()) === 1, 'P opens the priority menu on the keyboard row');
      await page.keyboard.press('Escape');
      // The keyboard row is the first; make it one nobody has, then I.
      const rows = await rpc('query', 'issues:list', { projectId: keys });
      const first = await page.locator('[data-slot=list-row][data-current]').innerText().catch(() => '');
      const row = rows.rows.find((r) => first.includes(r.issue.title));
      if (row && row.issue.assigneeId) await rpc('mutation', 'issues:update', { issueId: row.issue._id, assigneeId: null });
      await page.keyboard.press('i');
      let assigned = false;
      for (let i = 0; i < 20 && !assigned; i++) {
        assigned = (await rpc('query', 'issues:list', { projectId: keys })).rows.find((r) => r.issue._id === row?.issue._id)?.issue.assigneeId === me;
        if (!assigned) await page.waitForFunction(() => true);
      }
      check(assigned, 'I assigns the keyboard row to me (read back from the API)');
      // The board: a card's key sits under its title's left edge.
      await page.goto(url(`${keysBase}?view=board`));
      await settle();
      const boardButton = page.getByRole('radio', { name: 'Board' }).or(page.getByRole('tab', { name: 'Board' }));
      if (await boardButton.count()) await boardButton.first().click();
      await page.waitForTimeout(500);
      const gap = await page.evaluate(() => {
        const card = document.querySelector('.issue-board a, .issue-board [draggable=true]');
        if (!card) return null;
        const spans = [...card.querySelectorAll('span')];
        const key = spans.find((s) => /^[A-Z]+-\d+$/.test(s.textContent ?? '') && !s.children.length);
        const text = [...card.querySelectorAll('*')].find((el) => el.textContent?.trim() && !el.children.length && el !== key && !/^[A-Z]+-\d+$/.test(el.textContent));
        return key && text ? Math.round(key.getBoundingClientRect().x - card.getBoundingClientRect().x) - Math.round(text.getBoundingClientRect().x - card.getBoundingClientRect().x) : null;
      });
      check(gap === 0, 'a board card key lines up with its title', gap);
      await shot(`board-${tag}`);
    });

  /* Two tabs of one browser. With Web Locks (this loopback origin is a secure context), then without them. */
  if (!phone && !dark)
    for (const locks of [true, false])
      await section(`tabs-${locks ? 'locks' : 'nolocks'}`, async () => {
        const context = page.context();
        const a = await context.newPage();
        const b = await context.newPage();
        for (const p of [a, b]) {
          await p.setViewportSize({ width: 1440, height: 900 });
          if (!locks) await p.addInitScript(() => Object.defineProperty(Navigator.prototype, 'locks', { get: () => undefined, configurable: true }));
          await p.goto(url(state.routes.issues));
        }
        await Promise.all([a, b].map((p) => p.locator('main').waitFor()));
        const open = async (p) => {
          await p.locator('main').click({ position: { x: 5, y: 5 } }).catch(() => {});
          await p.keyboard.press('Escape');
          await p.keyboard.press('c');
          await p.getByRole('dialog').waitFor();
        };
        const words = `Written in tab A (${locks ? 'locks' : 'no locks'})`;
        await open(a);
        await a.getByRole('dialog').getByPlaceholder('Issue title').fill(words);
        await open(b);
        const bBand = b.locator('[data-slot=issue-draft-offer]');
        await b.waitForTimeout(300);
        const offeredInB = (await bBand.count()) ? await bBand.innerText() : '';
        check(locks ? !offeredInB.includes(words) : true, `${locks ? 'with' : 'without'} locks: B offers A's open draft? ${offeredInB.includes(words)}`);
        if (offeredInB.includes(words)) {
          await b.getByRole('dialog').getByRole('button', { name: 'Restore' }).click();
          await b.waitForTimeout(300);
          const aTitle = await a.getByRole('dialog').getByPlaceholder('Issue title').inputValue();
          const bTitle = await b.getByRole('dialog').getByPlaceholder('Issue title').inputValue();
          const aBand = (await a.locator('[data-slot=issue-draft-offer]').count()) ? await a.locator('[data-slot=issue-draft-offer]').innerText() : '';
          check(!(aTitle === words && bTitle === words), 'the draft is never in both tabs', { aTitle, bTitle, aBand });
          await shot(`tabs-${locks ? 'locks' : 'nolocks'}-a-${tag}`, a);
          await shot(`tabs-${locks ? 'locks' : 'nolocks'}-b-${tag}`, b);
        }
        // Both dialogs opened before either restored: A closes (the draft is left), then both open and are offered it.
        await a.keyboard.press('Escape');
        await b.keyboard.press('Escape');
        await open(a);
        await open(b);
        await a.waitForTimeout(300);
        const aOffer = a.getByRole('dialog').getByRole('button', { name: 'Restore' });
        const bOffer = b.getByRole('dialog').getByRole('button', { name: 'Restore' });
        if ((await aOffer.count()) && (await bOffer.count())) {
          await aOffer.click();
          await b.waitForTimeout(300);
          if (await bOffer.count()) await bOffer.click();
          await b.waitForTimeout(300);
          const aTitle = await a.getByRole('dialog').getByPlaceholder('Issue title').inputValue();
          const bTitle = await b.getByRole('dialog').getByPlaceholder('Issue title').inputValue();
          const bText = (await b.locator('[data-slot=issue-draft-offer]').count()) ? await b.locator('[data-slot=issue-draft-offer]').innerText() : '';
          check(!!aTitle && !bTitle, 'both offered it: only the first to restore has it', { aTitle, bTitle, bText });
          await shot(`tabs-race-${locks ? 'locks' : 'nolocks'}-b-${tag}`, b);
        } else check(true, 'both offered it: not both offered', { a: await aOffer.count(), b: await bOffer.count() });
        await a.close();
        await b.close();
      });

  console.log(`CHECKS ${tag}: ${failed.length} failed${failed.length ? `: ${failed.join('; ')}` : ''}`);
  if (failed.length && process.env.WB_STRICT === '1') throw new Error(`${failed.length} checks failed: ${failed.join('; ')}`);
};
