// Databases, part 2: what a person sees after the review's changes. One database with a far-off timeline bar,
// a board with nothing to group by, the table's right end, a relation with no database chosen, a row's Not found
// pages, a linked view inside a document, and the List for a viewer who cannot edit. Shots at 1440 (desktop
// runs) or 390 (--phone), in the theme the run picked. What the journey reads back goes to checks.json.
import { writeFileSync } from 'node:fs';
import path from 'node:path';

export default async ({ page, url, state, settle, shot, rpc, person }) => {
  const phone = (page.viewportSize()?.width ?? 0) < 600;
  if (!phone) await page.setViewportSize({ width: 1440, height: 900 });
  const tag = `${phone ? 'phone' : 'desktop'}-${await page.evaluate(() => (document.documentElement.classList.contains('dark') ? 'dark' : 'light'))}`;
  const checks = {};
  const day = (offset) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
  const { workspaceId, projectId } = state.ids;
  const status = { options: [
    { id: 'todo', name: 'Todo', color: '#6b7280', group: 'todo' },
    { id: 'doing', name: 'In progress', color: '#3b82f6', group: 'in_progress' },
  ] };
  const databaseId = await rpc('mutation', 'databases:create', {
    workspaceId,
    projectId,
    name: `Launch tasks ${tag}`,
    properties: [
      { id: 'title', name: 'Name', type: 'title' },
      { id: 'status', name: 'Status', type: 'status', settings: status },
      { id: 'budget', name: 'Budget', type: 'number', settings: { format: 'currency', currency: '$' } },
      { id: 'start', name: 'Start', type: 'date' },
      { id: 'end', name: 'Due', type: 'date' },
      { id: 'phone', name: 'Phone', type: 'phone' },
      { id: 'notes', name: 'Notes', type: 'text' },
    ],
  });
  const added = await rpc('mutation', 'databases:rowsAdd', {
    databaseId,
    rows: [
      { title: 'Landing page', status: 'doing', budget: 1200.5, start: { start: day(-3) }, end: { start: day(9) }, phone: '+44 20 7946 0958', notes: 'Hero copy' },
      { title: 'Newsletter', status: 'todo', budget: 300, start: { start: day(2) }, end: { start: day(12) } },
      { title: 'Next year launch', status: 'todo', budget: 42, start: { start: day(200) }, end: { start: day(210) } },
      { title: 'Deleted later', status: 'todo' },
    ],
  });
  const rowIds = added.ids ?? added;
  for (const [name, type, config] of [
    ['List', 'list', {}],
    ['Board', 'board', {}],
    ['Timeline', 'timeline', { settings: { dateProperty: 'start', endDateProperty: 'end' } }],
  ])
    await rpc('mutation', 'databases:saveView', { databaseId, name, type, config });
  const base = `/w/${workspaceId}/p/${projectId}/databases/${databaseId}`;
  const open = async (route) => {
    await page.goto(url(route));
    await settle();
    await page.waitForTimeout(500);
  };
  const tab = async (name) => {
    const t = page.getByRole('tab', { name, exact: true });
    await t.scrollIntoViewIfNeeded().catch(() => {});
    await t.click();
    await settle();
    await page.waitForTimeout(500);
  };

  // The table, and at its right end the hairlines under the "+" column.
  await open(base);
  await shot(`table-${tag}`);
  if (!phone) {
    await page.locator('.db-grid').evaluate((el) => (el.scrollLeft = el.scrollWidth));
    await page.waitForTimeout(300);
    await shot(`table-right-end-${tag}`);
  }

  // A database with one view: its only tab keeps every letter clear of the strip's fade (the fade sits on padding).
  const soloId = await rpc('mutation', 'databases:create', { workspaceId, projectId, name: `Solo ${tag}` });
  await open(`/w/${workspaceId}/p/${projectId}/databases/${soloId}`);
  checks.soloTabs = await page.evaluate(() => {
    const list = document.querySelector('.db-viewbar-lead [role="tablist"]');
    const tabs = [...(list?.querySelectorAll('[role="tab"]') ?? [])];
    if (!list || !tabs.length) return { missing: true };
    const style = getComputedStyle(list);
    const box = list.getBoundingClientRect();
    const last = tabs[tabs.length - 1].getBoundingClientRect();
    return {
      tabs: tabs.map((t) => t.textContent),
      paddingRight: style.paddingRight,
      mask: style.maskImage || style.webkitMaskImage,
      overflows: list.scrollWidth > list.clientWidth,
      lastTabRight: last.right,
      fadeStarts: box.right - 16,
      clear: last.right <= box.right - 16 + 0.5,
    };
  });
  await shot(`viewbar-solo-${tag}`);
  await open(base);

  // The board with nothing to group by shows its line and its one action.
  await tab('Board');
  checks.boardLine = await page.getByText('Choose a status, select or person property', { exact: false }).isVisible();
  checks.boardAction = await page.getByRole('button', { name: 'Group by Status' }).isVisible();
  await shot(`board-empty-${tag}`);

  // The timeline: a far bar's edge chip, then the focus it hands on, by keyboard.
  await tab('Timeline');
  await shot(`timeline-${tag}`);
  const chip = page.getByRole('button', { name: 'Scroll to Next year launch' });
  checks.chipShown = await chip.isVisible();
  await chip.focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(1200);
  checks.focusAfterChip = await page.evaluate(() => ({
    label: document.activeElement?.getAttribute('aria-label'),
    className: document.activeElement?.className,
    shown: !!document.activeElement && document.activeElement !== document.body && getComputedStyle(document.activeElement).display !== 'none',
  }));
  await shot(`timeline-after-chip-${tag}`);

  // A relation with no database chosen says why Add is off.
  if (!phone) await tab('Table').catch(() => {});
  await page.getByRole('button', { name: /Add property|New property/ }).first().click().catch(() => {});
  await page.waitForTimeout(300);
  await page.locator('button').filter({ has: page.locator('.font-medium', { hasText: /^Relation$/ }) }).first().click().catch(() => {});
  await page.waitForTimeout(400);
  checks.relationLine = await page.getByText('Choose a database', { exact: true }).isVisible().catch(() => false);
  checks.relationDescribed = await page.getByLabel('Relation database').getAttribute('aria-describedby').catch(() => null);
  await shot(`relation-choose-${tag}`);
  await page.keyboard.press('Escape');

  // A linked view of the list inside a document.
  const { views } = await rpc('query', 'databases:get', { databaseId });
  const listView = views.find((v) => v.name === 'List');
  const docId = await rpc('mutation', 'docs:create', { workspaceId, projectId, title: `Linked ${tag}` });
  const { doc } = await rpc('query', 'docs:get', { docId });
  await rpc('action', 'docs:write', {
    docId,
    expectedRevision: doc.revision,
    blocks: [
      { id: 'p1', type: 'paragraph', content: [{ type: 'text', text: 'This week’s tasks:', styles: {} }] },
      { id: 'v1', type: 'databaseView', props: { databaseId, viewId: listView._id, config: '{}' } },
    ],
  });
  await open(`/w/${workspaceId}/p/${projectId}/docs/${docId}`);
  await page.locator('.db-linked-view').first().waitFor({ timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(800);
  await shot(`linked-view-${tag}`);
  checks.linkedView = await page.locator('.db-linked-view .db-linked-title').first().isVisible().catch(() => false);

  // Not found: a deleted row, a cut-off row link, a row of a deleted database.
  await rpc('mutation', 'databases:rowsUpdate', { databaseId, edits: [{ rowId: rowIds[3], values: {}, archived: true }] }).catch(
    (e) => (checks.archiveError = String(e)),
  );
  await open(`${base}/rows/${rowIds[3]}`);
  checks.deletedRow = await page.locator('main, body').first().innerText();
  await shot(`row-deleted-${tag}`);
  await open(`${base}/rows/${String(rowIds[0]).slice(0, 20)}`);
  checks.cutRow = await page.locator('main, body').first().innerText();
  await shot(`row-cut-link-${tag}`);

  // The List for a viewer who cannot edit.
  try {
    const { display } = await rpc('mutation', 'rooms:createCode', { workspaceId });
    const bea = await person('bea');
    await bea.rpc('mutation', 'rooms:enter', { code: display }).catch(() => {});
    const members = await rpc('query', 'members:list', { workspaceId });
    const beaId = members.find((m) => m.member.name === 'Bea').member._id;
    await rpc('mutation', 'members:setAccess', { memberId: beaId, perms: { chat: 'edit', issues: 'view', docs: 'view', boards: 'view', agents: 'view' } });
    await bea.page.setViewportSize(phone ? { width: 390, height: 844 } : { width: 1440, height: 900 });
    await bea.page.goto(url(base));
    await bea.page.waitForLoadState('networkidle').catch(() => {});
    await bea.page.getByRole('tab', { name: 'List', exact: true }).click();
    await bea.page.waitForTimeout(800);
    await bea.shot(`list-viewer-${tag}`);
    checks.viewerList = await bea.page.locator('[aria-label="Rows"]').innerText().catch((e) => String(e));
  } catch (error) {
    checks.viewerError = String(error);
  }

  // Last, as it deletes the database: a row of a deleted database.
  const deletedDb = await rpc('mutation', 'databases:create', { workspaceId, projectId, name: `Gone ${tag}` });
  const gone = await rpc('mutation', 'databases:rowsAdd', { databaseId: deletedDb, rows: [{ title: 'Orphan' }] });
  await rpc('mutation', 'deleteForever:remove', { target: { kind: 'database', id: deletedDb }, confirm: `Gone ${tag}` }).catch(
    (e) => (checks.deleteDbError = String(e)),
  );
  await open(`/w/${workspaceId}/p/${projectId}/databases/${deletedDb}/rows/${(gone.ids ?? gone)[0]}`);
  checks.rowOfDeletedDb = await page.locator('main, body').first().innerText();
  await shot(`row-of-deleted-db-${tag}`);

  writeFileSync(path.join(process.env.ATLAS_VERIFY_OUT ?? '.', `checks-${tag}.json`), JSON.stringify(checks, null, 2));
  console.log(JSON.stringify(checks));
};
