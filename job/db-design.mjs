// Database screens for wave 4 (F37, F38, F41, F42): one database with every kind of value, a view of each
// layout, and the form editor. Shots at 1440 (desktop runs) or 390 (--phone), in the theme the run picked.
export default async ({ page, url, state, settle, shot, rpc }) => {
  const phone = (page.viewportSize()?.width ?? 0) < 600;
  if (!phone) await page.setViewportSize({ width: 1440, height: 900 });
  const day = (offset) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
  const status = { options: [
    { id: 'todo', name: 'Todo', color: '#6b7280', group: 'todo' },
    { id: 'doing', name: 'In progress', color: '#3b82f6', group: 'in_progress' },
    { id: 'done', name: 'Done', color: '#22c55e', group: 'done' },
  ] };
  const databaseId = await rpc('mutation', 'databases:create', {
    workspaceId: state.ids.workspaceId,
    projectId: state.ids.projectId,
    name: 'Imported tasks',
    properties: [
      { id: 'title', name: 'Name', type: 'title' },
      { id: 'status', name: 'Status', type: 'status', settings: status },
      { id: 'owner', name: 'Owner email', type: 'email' },
      { id: 'budget', name: 'Budget', type: 'number' },
      { id: 'start', name: 'Start', type: 'date' },
      { id: 'end', name: 'Due', type: 'date' },
      { id: 'done', name: 'Done', type: 'checkbox' },
      { id: 'site', name: 'Website', type: 'url' },
      { id: 'phone', name: 'Phone', type: 'phone' },
      { id: 'notes', name: 'Notes', type: 'text' },
    ],
  });
  await rpc('mutation', 'databases:rowsAdd', {
    databaseId,
    rows: [
      { title: 'Landing page', status: 'doing', owner: 'ana@example.com', budget: 1200.5, start: { start: day(-3) }, end: { start: day(9) }, done: true, site: 'https://example.com/launch/landing-page-final', phone: '+44 20 7946 0958', notes: 'Hero copy and the pricing table' },
      { title: 'Newsletter', status: 'todo', owner: 'ben@example.com', budget: 300, start: { start: day(12) }, end: { start: day(40) }, site: 'https://example.com/newsletter', phone: '+1 555 0100' },
      { title: 'Quoted, with comma', status: 'done', budget: 0, done: true, start: { start: day(-30) }, end: { start: day(-20) } },
      { title: 'مرحبا بالعالم', status: 'todo', budget: 42, start: { start: day(1) }, end: { start: day(2) } },
      { title: 'Emoji 🚀 row', status: 'todo', budget: 7 },
      { title: 'A rather long row title that has to be cut somewhere sensible', status: 'doing', budget: 99, start: { start: day(0) } },
    ],
  });
  const views = [
    ['Board', 'board', {}],
    ['By status', 'board', { groupBy: 'status' }],
    ['List', 'list', {}],
    ['Gallery', 'gallery', {}],
    ['Calendar', 'calendar', { settings: { dateProperty: 'start' } }],
    ['Timeline', 'timeline', { settings: { dateProperty: 'start', endDateProperty: 'end' } }],
  ];
  for (const [name, type, config] of views) await rpc('mutation', 'databases:saveView', { databaseId, name, type, config });
  await page.goto(url(`/w/${state.ids.workspaceId}/p/${state.ids.projectId}/databases/${databaseId}`));
  await settle();
  await page.getByRole('heading', { name: 'Imported tasks' }).first().waitFor().catch(() => {});
  await page.waitForTimeout(500);
  await shot('table');
  // The table scrolled to its right end: the header must stay in line with the body, with padding after the last column.
  await page.evaluate(() => {
    for (const el of document.querySelectorAll('*')) if (el.scrollWidth > el.clientWidth + 4 && getComputedStyle(el).overflowX !== 'visible') el.scrollLeft = el.scrollWidth;
  });
  await page.waitForTimeout(300);
  await shot('table-scrolled-end');
  await page.evaluate(() => {
    for (const el of document.querySelectorAll('*')) if (el.scrollWidth > el.clientWidth + 4) el.scrollLeft = 0;
  });
  // F07 and F08 in the browser: a taken name and a formula naming a missing property, each refused at its field.
  if (!phone) {
    try {
      await page.getByRole('button', { name: 'Add property' }).first().click();
      await page.waitForTimeout(300);
      await page.locator('button').filter({ has: page.locator('.font-medium', { hasText: /^Formula$/ }) }).first().click();
      await page.waitForTimeout(300);
      await page.getByLabel('Property name').fill('budget');
      await page.getByLabel('Formula expression').fill('prop("Nope") * 2');
      await page.waitForTimeout(500);
      await shot('property-errors');
    } catch (error) {
      console.log('property editor step failed:', error.message);
    }
    await page.reload();
    await settle();
    await page.waitForTimeout(500);
  }
  for (const [name] of views) {
    const tab = page.getByRole('tab', { name, exact: true });
    if (await tab.count()) {
      await tab.scrollIntoViewIfNeeded().catch(() => {});
      await tab.click();
    } else {
      // On a phone the view switch may live elsewhere; note it in the shot name.
      await shot(`no-tab-${name}`);
      continue;
    }
    await settle();
    await page.waitForTimeout(400);
    await shot(`view-${name.toLowerCase().replace(/\W+/g, '-')}`);
    if (name === 'Timeline' && !phone) {
      await page.locator('.db-timeline-bar').first().hover().catch(() => {});
      await page.waitForTimeout(200);
      await shot('view-timeline-hover');
      await page.mouse.move(5, 5);
    }
  }
  // The form editor.
  await page.getByRole('button', { name: 'Database actions' }).click();
  await page.getByRole('menuitem', { name: 'Forms' }).click();
  await settle();
  await page.waitForTimeout(400);
  const create = page.getByRole('button', { name: /New form|Create form/ }).first();
  if (await create.count()) {
    await create.click().catch(() => {});
    await settle();
  }
  await page.waitForTimeout(400);
  await shot('forms');
  await page.keyboard.press('End').catch(() => {});
  const sheet = page.getByRole('dialog').first();
  await sheet.evaluate((el) => {
    const scroller = [...el.querySelectorAll('*')].find((n) => n.scrollHeight > n.clientHeight + 4) ?? el;
    scroller.scrollTop = scroller.scrollHeight;
  }).catch(() => {});
  await page.waitForTimeout(300);
  await shot('forms-hidden-defaults');
  // F14: a database that does not exist.
  await page.goto(url(`/w/${state.ids.workspaceId}/p/${state.ids.projectId}/databases/nope`));
  await settle();
  await page.waitForTimeout(500);
  await shot('not-found');
};
