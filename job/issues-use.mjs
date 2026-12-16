// Using issues as a person does, with a picture at each step: make one with every property, open it, edit the title,
// change status, comment, attach a file, then on the list filter, open Display, switch to the board, drag a card to
// another column, use the keyboard on the list, and delete one. Steps note failures and carry on.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export default async ({ page, url, state, settle, shot, rpc }) => {
  const phone = (page.viewportSize()?.width ?? 1280) < 500;
  const dark = await page.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches);
  if (!phone) await page.setViewportSize({ width: 1440, height: 900 });
  const tag = `${phone ? '390' : '1440'}-${dark ? 'dark' : 'light'}`;
  const note = (what, value) => console.log(`NOTE ${tag} ${what}: ${JSON.stringify(value)}`);
  const { projectId } = state.ids;
  const base = state.routes.issues;
  const dialog = page.getByRole('dialog');
  const step = async (what, fn) => {
    try {
      await fn();
      note(`${what} ok`, true);
    } catch (e) {
      note(`${what} FAILED`, String(e).slice(0, 400));
      await shot(`use-${what}-failed-${tag}`).catch(() => {});
      await page.keyboard.press('Escape').catch(() => {});
    }
  };
  const title = `Plan the launch party ${tag}`;
  let issueId;

  await step('create', async () => {
    await page.goto(url(base));
    await settle();
    await page.getByRole('button', { name: /^New issue/ }).first().click();
    await dialog.waitFor();
    await dialog.getByPlaceholder('Issue title').fill(title);
    await dialog.getByPlaceholder(/Add description/).fill('Food, music and a short talk.');
    await dialog.getByRole('button', { name: /^Status/ }).click();
    await page.getByRole('menuitem', { name: /In progress$/ }).click();
    await dialog.getByRole('button', { name: /^Priority/ }).click();
    await page.getByRole('menuitem', { name: /Urgent$/ }).click();
    await dialog.getByRole('button', { name: /Assign someone|Change assignee/ }).click();
    await page.getByRole('menuitem', { name: /Verify Owner/ }).click();
    await dialog.getByRole('button', { name: /^Due date/ }).click();
    await page.getByRole('button', { name: 'Today' }).click().catch(() => {});
    await page.keyboard.press('Escape').catch(() => {});
    const labels = dialog.getByRole('button', { name: /^Labels/ });
    if (await labels.count()) {
      await labels.click();
      const f = page.getByRole('textbox', { name: /^Add label/ });
      await f.fill('party');
      await f.press('Enter');
      await f.fill('launch');
      await f.press('Enter');
      await shot(`use-labels-open-${tag}`);
      await page.keyboard.press('Escape');
    } else {
      const f = dialog.getByRole('textbox', { name: /^Add label/ });
      await f.fill('party');
      await f.press('Enter');
    }
    await page.waitForTimeout(300);
    await shot(`use-new-full-${tag}`);
    await dialog.getByRole('button', { name: /^Create issue/ }).click();
    await dialog.waitFor({ state: 'detached' });
    const made = (await rpc('query', 'issues:list', { projectId })).rows.find((r) => r.issue.title === title);
    if (!made) throw new Error('not made');
    issueId = made.issue._id;
    note('made', { status: made.issue.status, priority: made.issue.priority, labels: made.issue.labels, due: made.issue.dueDate, assignee: made.assignee?.name });
    await settle();
    await shot(`use-list-after-create-${tag}`);
  });

  await step('detail', async () => {
    await page.goto(url(`${base}/${issueId}`));
    await settle();
    await shot(`use-detail-${tag}`);
    const t = page.locator('#issue-title-edit');
    await t.fill(`${title} (edited)`);
    await t.press('Enter');
    await page.getByRole('button', { name: /^Status/ }).first().click();
    await page.getByRole('menuitem', { name: /In review$/ }).click();
    const box = page.getByRole('textbox', { name: /comment/i }).first();
    await box.fill('Booked the room for Friday.');
    await box.press('Enter');
    await page.getByText('Booked the room for Friday.').first().waitFor();
    const file = path.join(os.tmpdir(), 'running-order.txt');
    fs.writeFileSync(file, 'Doors 7pm\nTalk 8pm\n');
    const input = page.locator('section[aria-label="Attachments"] input[type=file], input[type=file]').first();
    if (await input.count()) {
      await input.setInputFiles(file);
      await page.getByText('running-order.txt').first().waitFor({ timeout: 15_000 });
    } else note('attach control shown', false);
    await page.waitForTimeout(500);
    await shot(`use-detail-edited-${tag}`);
    const got = await rpc('query', 'issues:get', { issueId });
    note('detail read back', { title: got?.issue?.title, status: got?.issue?.status });
  });

  await step('filter-display', async () => {
    await page.goto(url(`${base}?status=in_review`));
    await settle();
    await shot(`use-filtered-${tag}`);
    await page.getByRole('button', { name: /^Display/ }).first().click();
    await page.waitForTimeout(300);
    await shot(`use-display-${tag}`);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: /^Filter/ }).first().click();
    await page.waitForTimeout(300);
    await shot(`use-filter-menu-${tag}`);
    await page.keyboard.press('Escape');
  });

  await step('keyboard', async () => {
    if (phone) return;
    await page.goto(url(base));
    await settle();
    await page.keyboard.press('j');
    await page.keyboard.press('j');
    await page.waitForTimeout(200);
    await shot(`use-keyboard-cursor-${tag}`);
    // The shortcut sheet lists S for status on the current issue.
    await page.keyboard.press('s');
    await page.waitForTimeout(300);
    note('menu open after S', await page.getByRole('menu').count());
    await shot(`use-keyboard-s-${tag}`);
    await page.keyboard.press('Escape');
  });

  await step('board', async () => {
    await page.goto(url(base));
    await settle();
    if (phone) {
      await page.getByRole('button', { name: /^Display/ }).first().click();
      await page.getByRole('radio', { name: /Board/ }).first().click().catch(async () => page.getByRole('button', { name: /Board/ }).first().click());
      await page.keyboard.press('Escape');
    } else await page.getByRole('radio', { name: 'Board' }).click().catch(async () => page.getByRole('button', { name: 'Board' }).click());
    await settle();
    await shot(`use-board-${tag}`);
    if (!phone) {
      const card = page.locator('li.issue-card', { hasText: `${title} (edited)` }).first();
      const target = page.getByRole('region', { name: /^Done,/ }).first();
      if (await target.count()) {
        // A person's drag: press on the card, move in steps, let go over the Done column.
        const from = await card.boundingBox();
        const to = await target.boundingBox();
        await page.mouse.move(from.x + 40, from.y + 12);
        await page.mouse.down();
        await page.mouse.move(from.x + 60, from.y + 30, { steps: 5 });
        await page.mouse.move(to.x + to.width / 2, to.y + 60, { steps: 12 });
        await page.mouse.up();
        await page.waitForTimeout(800);
        let got = await rpc('query', 'issues:get', { issueId });
        note('after mouse drag to Done', got?.issue?.status);
        if (got?.issue?.status !== 'done') {
          // The drag events themselves, as the browser fires them, to tell the app from the harness.
          const dt = await page.evaluateHandle(() => new DataTransfer());
          await card.dispatchEvent('dragstart', { dataTransfer: dt });
          await page.waitForTimeout(100);
          await target.dispatchEvent('dragenter', { dataTransfer: dt });
          await target.dispatchEvent('dragover', { dataTransfer: dt });
          await page.waitForTimeout(100);
          await target.dispatchEvent('drop', { dataTransfer: dt });
          await card.dispatchEvent('dragend', { dataTransfer: dt }).catch(() => {});
          await page.waitForTimeout(800);
          got = await rpc('query', 'issues:get', { issueId });
          note('after event drag to Done', got?.issue?.status);
        }
        await shot(`use-board-dragged-${tag}`);
      } else note('no Done column region', true);
    }
  });

  await step('delete', async () => {
    await page.goto(url(`${base}/${issueId}`));
    await settle();
    await page.getByRole('button', { name: 'More actions' }).first().click();
    await page.getByRole('menuitem', { name: /^Delete/ }).click();
    const ask = page.getByRole('alertdialog');
    await ask.waitFor();
    await page.waitForTimeout(500);
    await shot(`use-delete-${tag}`);
    await ask.getByRole('button', { name: /^Delete/ }).last().click();
    await ask.waitFor({ state: 'detached' });
    await settle();
    await shot(`use-after-delete-${tag}`);
    note('gone', (await rpc('query', 'issues:get', { issueId }).catch(() => null)) === null);
  });
};
