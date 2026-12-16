// Wave 4, issues lane: pictures of the issue list, the New issue dialog, a reload while writing one, and the
// question before deleting one. It runs on main and on the branch alike, so it notes what it sees rather than
// asserting what the branch changes. Run it plain, with --dark, and with --phone.
export default async ({ page, url, state, settle, shot, rpc }) => {
  const phone = (page.viewportSize()?.width ?? 1280) < 500;
  const dark = await page.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches);
  if (!phone) await page.setViewportSize({ width: 1440, height: 900 });
  const tag = `${phone ? '390' : '1440'}-${dark ? 'dark' : 'light'}`;
  const note = (what, value) => console.log(`NOTE ${tag} ${what}: ${JSON.stringify(value)}`);
  const { projectId, workspaceId } = state.ids;
  const ws = await rpc('query', 'workspaces:get', { workspaceId });
  const me = ws.me._id;

  // Issues with long titles, some assigned and some not, made once.
  const have = new Set((await rpc('query', 'issues:list', { projectId })).rows.map((r) => r.issue.title));
  const seed = [
    ['Draft the launch announcement for the blog and the newsletter', { assigneeId: me, labels: ['launch'] }],
    ['Book the venue for the launch evening near the station', {}],
    ['Check every page of the new site at phone width before launch', { assigneeId: me, priority: 2 }],
    ['Send the press kit to the five people on the shortlist', { labels: ['press', 'launch'] }],
  ];
  for (const [title, extra] of seed) if (!have.has(title)) await rpc('mutation', 'issues:create', { projectId, title, ...extra });

  await page.goto(url(state.routes.issues));
  await settle();
  await shot(`list-${tag}`);
  // F52: how wide the title cells are against their row, on the first rows.
  const widths = await page.evaluate(() =>
    [...document.querySelectorAll('[data-slot=list-row]')].slice(0, 6).map((row) => {
      const t = row.querySelector('[data-slot=row-title]')?.getBoundingClientRect();
      const tr = row.querySelector('[data-slot=row-trailing]')?.getBoundingClientRect();
      return { title: Math.round(t?.width ?? 0), trailing: Math.round(tr?.width ?? 0), row: Math.round(row.getBoundingClientRect().width) };
    }),
  );
  note('row widths', widths);

  // New issue, empty.
  const dialog = page.getByRole('dialog');
  const openNew = async () => {
    if (phone) await page.getByRole('button', { name: /^New issue/ }).first().click();
    else {
      await page.locator('body').click({ position: { x: 700, y: 600 } }).catch(() => {});
      await page.keyboard.press('Escape');
      await page.keyboard.press('c');
    }
    await dialog.waitFor();
    await page.waitForTimeout(400);
  };
  await openNew();
  await shot(`new-empty-${tag}`);
  const heading = await dialog.locator('[data-slot=dialog-title]').evaluate((el) => {
    const s = getComputedStyle(el);
    return { text: el.textContent, size: s.fontSize, weight: s.fontWeight };
  });
  note('dialog title', heading);
  await dialog.getByPlaceholder('Issue title').fill('Draft the launch announcement');
  await dialog.getByPlaceholder(/Add description/).fill('A short post for the blog and the newsletter.');
  await dialog.getByRole('button', { name: /^Priority/ }).click();
  await page.getByRole('menuitem', { name: /High$/ }).click();
  const box0 = await dialog.boundingBox();
  const labelField = dialog.getByRole('textbox', { name: /^Add label/ });
  if (await labelField.count()) {
    await labelField.fill('launch');
    await labelField.press('Enter');
  } else {
    await dialog.getByRole('button', { name: /^Labels?/ }).click();
    const field = page.getByRole('textbox', { name: /label/i }).last();
    await field.fill('launch');
    await field.press('Enter');
    await page.keyboard.press('Escape');
  }
  await page.waitForTimeout(300);
  const box1 = await dialog.boundingBox();
  note('dialog moved when a label was added', { before: box0, after: box1 });
  // The title field, focused from the keyboard, to see its ring.
  await dialog.getByPlaceholder('Issue title').focus();
  await page.keyboard.press('End');
  await shot(`new-filled-${tag}`);

  // F03: reload while writing, then open New issue again.
  await page.waitForTimeout(1500);
  await page.reload();
  await settle();
  await openNew();
  await page.waitForTimeout(600);
  note('title after reload', await dialog.getByPlaceholder('Issue title').inputValue());
  note('dialog text after reload', (await dialog.innerText()).slice(0, 300));
  await shot(`new-after-reload-${tag}`);
  // Restore it, then make it long: a 40 line description and three labels. Create issue must stay on screen.
  const restore = dialog.getByRole('button', { name: 'Restore' });
  if (await restore.count()) await restore.click();
  await dialog.getByPlaceholder(/Add description/).fill(Array.from({ length: 40 }, (_, i) => `Line ${i + 1} of the plan.`).join('\n'));
  const chip = dialog.getByRole('button', { name: /^Labels/ });
  if (await chip.count()) {
    await chip.click();
    for (const l of ['press', 'venue']) {
      const field = page.getByRole('textbox', { name: /^Add label/ }).last();
      await field.fill(l);
      await field.press('Enter');
    }
    await page.keyboard.press('Escape');
  }
  await page.waitForTimeout(300);
  const submitBox = await dialog.getByRole('button', { name: /^Create issue/ }).boundingBox();
  note('create button in view', { box: submitBox, viewport: page.viewportSize() });
  note('labels chip', await chip.innerText().catch(() => null));
  await shot(`new-long-${tag}`);
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' }).catch(() => {});

  // F47: the question before deleting one issue, from its page.
  const { id: issueId } = await rpc('mutation', 'issues:create', { projectId, title: `Spare issue ${tag}` });
  await page.goto(url(`${state.routes.issues}/${issueId}`));
  await settle();
  await page.getByRole('button', { name: 'More actions' }).first().click();
  await page.getByRole('menuitem', { name: /^Delete/ }).click();
  const ask = page.getByRole('alertdialog');
  await ask.waitFor();
  await page.waitForTimeout(800);
  note('delete question', await ask.innerText());
  await shot(`delete-issue-${tag}`);
  await page.keyboard.press('Escape');
  await rpc('mutation', 'deleteForever:remove', { target: { kind: 'issue', id: issueId }, confirm: (await rpc('query', 'deleteForever:whatGoes', { target: { kind: 'issue', id: issueId } })).name });
};
