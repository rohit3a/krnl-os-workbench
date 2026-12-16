// Every place that asks before deleting for good (DeleteForeverDialog), opened and photographed, then cancelled:
// an archived page and board from the project's Archive, a database from its menu, a channel from its settings, an
// issue from its page and from its row (with and without comments), and an archived project from Settings, Archive.
// Run it plain, with --dark, and with --phone. Nothing is deleted.
export default async ({ page, url, state, settle, shot, rpc }) => {
  const phone = (page.viewportSize()?.width ?? 1280) < 500;
  const dark = await page.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches);
  if (!phone) await page.setViewportSize({ width: 1440, height: 900 });
  const tag = `${phone ? '390' : '1440'}-${dark ? 'dark' : 'light'}`;
  const note = (what, value) => console.log(`NOTE ${tag} ${what}: ${JSON.stringify(value)}`);
  const { workspaceId } = state.ids;
  const ask = page.getByRole('alertdialog');
  const run = Date.now().toString(36).slice(-4);
  const projectId = await rpc('mutation', 'projects:create', { workspaceId, name: `Dlg ${run}` });
  const base = `/w/${workspaceId}/p/${projectId}`;

  const capture = async (what) => {
    await ask.waitFor();
    // The count comes in, then the buttons fade in.
    await ask.getByRole('button', { name: /^Delete|^Finish/ }).last().waitFor({ timeout: 10_000 }).catch(() => {});
    await page.waitForTimeout(400);
    note(`${what} text`, await ask.innerText());
    await shot(`dlg-${what}-${tag}`);
    await page.keyboard.press('Escape');
    await ask.waitFor({ state: 'detached' });
  };
  const step = async (what, fn) => {
    try {
      await fn();
    } catch (e) {
      note(`${what} FAILED`, String(e).slice(0, 300));
      await shot(`dlg-${what}-failed-${tag}`).catch(() => {});
      await page.keyboard.press('Escape').catch(() => {});
    }
  };

  const docId = await rpc('mutation', 'docs:create', { workspaceId, projectId, title: 'Old brief' });
  await rpc('mutation', 'docs:update', { docId, archived: true });
  const boardId = await rpc('mutation', 'boards:create', { workspaceId, projectId, name: 'Old map' });
  await rpc('mutation', 'boards:update', { boardId, archived: true });
  await step('page-archived', async () => {
    await page.goto(url(`${base}/archive`));
    await settle();
    await page.getByRole('button', { name: 'Actions for Old brief' }).click();
    await page.getByRole('menuitem', { name: 'Delete forever' }).click();
    await capture('page-archived');
  });
  await step('board-archived', async () => {
    await page.getByRole('button', { name: 'Actions for Old map' }).click();
    await page.getByRole('menuitem', { name: 'Delete forever' }).click();
    await capture('board-archived');
  });

  await step('database', async () => {
    const databaseId = await rpc('mutation', 'databases:create', { workspaceId, projectId, name: 'Suppliers' });
    await page.goto(url(`${base}/databases/${databaseId}`));
    await settle();
    await page.getByRole('button', { name: 'Database actions' }).first().click();
    await page.getByRole('menuitem', { name: 'Delete forever' }).click();
    await capture('database');
  });

  await step('channel', async () => {
    const channelId = await rpc('mutation', 'channels:create', { workspaceId, projectId, name: 'venues' });
    await rpc('mutation', 'messages:send', { channelId, body: 'Shortlist of venues' });
    await page.goto(url(`${base}/chat/${channelId}`));
    await settle();
    await page.getByRole('button', { name: 'venues: switch channel' }).click();
    await page.getByRole('menuitem', { name: 'Channel settings' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete forever' }).click();
    await capture('channel');
    await page.keyboard.press('Escape');
  });

  const { id: issueId, key } = await rpc('mutation', 'issues:create', { projectId, title: 'Book the hall' });
  await step('issue-page', async () => {
    await page.goto(url(`${base}/issues/${issueId}`));
    await settle();
    await page.getByRole('button', { name: 'More actions' }).first().click();
    await page.getByRole('menuitem', { name: /^Delete/ }).click();
    await capture('issue-page');
  });
  await step('issue-row', async () => {
    await page.goto(url(`${base}/issues`));
    await settle();
    await page.getByRole('button', { name: `More actions for ${key}` }).click({ force: true });
    await page.getByRole('menuitem', { name: /^Delete/ }).click();
    await capture('issue-row');
  });
  await step('issue-with-comments', async () => {
    const { id } = await rpc('mutation', 'issues:create', { projectId, title: 'Talked about at length' });
    for (const body of ['First thought', 'Second thought', 'Third thought']) await rpc('mutation', 'issues:comment', { issueId: id, body });
    await page.goto(url(`${base}/issues/${id}`));
    await settle();
    await page.getByRole('button', { name: 'More actions' }).first().click();
    await page.getByRole('menuitem', { name: /^Delete/ }).click();
    await capture('issue-with-comments');
  });

  await step('project-archived', async () => {
    const spare = await rpc('mutation', 'projects:create', { workspaceId, name: `Spare ${run}` });
    await rpc('mutation', 'docs:create', { workspaceId, projectId: spare, title: 'Keep this' });
    await rpc('mutation', 'projects:update', { projectId: spare, status: 'archived' });
    await page.goto(url(`/w/${workspaceId}/settings/archive`));
    await settle();
    await page.getByRole('button', { name: `Actions for Spare ${run}` }).click();
    await page.getByRole('menuitem', { name: 'Delete forever' }).click();
    await capture('project-archived');
  });
};
