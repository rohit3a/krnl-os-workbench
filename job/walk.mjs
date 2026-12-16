// The settings lane's hosted walk on the legacy backend (the verify skill): Welcome, every Settings tab and
// address that has none, the dialogs on them, Dev mode, Apps, a project's Archive, and a joiner's first Inbox.
// TAG names the shots (before-desktop-light, after-phone-dark...). A step that fails is noted and shot, and the
// walk goes on.
import fs from 'node:fs';
import path from 'node:path';

const TAG = process.env.TAG || 'shot';
const OUT = process.env.WB_OUT || '.';

export default async ({ page, url, state, settle, shot, rpc, person }) => {
  const phone = page.viewportSize().width < 768;
  if (!phone) await page.setViewportSize({ width: 1440, height: 900 });
  const { workspaceId, projectId } = state.ids;
  const w = `/w/${workspaceId}`;
  const p = `${w}/p/${projectId}`;
  const report = { tag: TAG, steps: [] };
  const step = async (name, fn) => {
    try {
      const note = await fn();
      report.steps.push({ name, ok: true, note });
    } catch (e) {
      report.steps.push({ name, ok: false, error: String(e).slice(0, 400) });
      await shot(`${TAG}-FAIL-${name}`).catch(() => {});
    }
  };
  const go = async (route, name) => {
    await page.goto(url(route));
    await settle();
    await shot(`${TAG}-${name}`);
    return page.url();
  };
  const dialog = async (button, name) => {
    await page.getByRole('button', { name: button }).first().click();
    await page.getByRole('dialog').first().waitFor();
    await settle();
    await shot(`${TAG}-${name}`);
    await page.keyboard.press('Escape');
  };

  await step('welcome', () => go('/welcome', '01-welcome'));
  await step('welcome-import', () => dialog('Import a workspace export', '02-welcome-import'));
  await step('inbox', () => go(`${w}/inbox`, '03-inbox'));
  for (const [i, tab] of ['general', 'members', 'rules', 'codes', 'agents', 'archive', 'export'].entries())
    await step(`settings-${tab}`, () => go(`${w}/settings/${tab}`, `${10 + i}-settings-${tab}`));
  await step('delete-dialog', async () => {
    await page.goto(url(`${w}/settings/general`));
    await settle();
    await dialog('Delete workspace', '20-delete-workspace');
  });
  await step('connect-device', async () => {
    await page.goto(url(`${w}/settings/agents`));
    await settle();
    await dialog('Connect a device', '21-connect-device');
  });
  await step('new-code', async () => {
    await page.goto(url(`${w}/settings/codes`));
    await settle();
    await dialog('New code', '22-new-code');
  });
  for (const [i, tab] of ['sharing', 'connectors', 'nope'].entries())
    await step(`missing-${tab}`, () => go(`${w}/settings/${tab}`, `${30 + i}-settings-${tab}`));
  await step('devmode', () => go(`${p}/devmode`, '40-devmode'));
  await step('devmode-add', () => dialog('Add a site', '41-devmode-add-site'));
  await step('apps', () => go(`${p}/apps`, '42-apps'));
  await step('project-archive', () => go(`${p}/settings/archive`, '43-project-archive'));

  // A teammate joins with a code and opens the workspace for the first time.
  await step('joiner', async () => {
    const bea = await person('bea');
    const { display } = await rpc('mutation', 'rooms:createCode', { workspaceId });
    await bea.rpc('mutation', 'rooms:enter', { code: display }).catch((e) => `enter: ${e}`);
    if (!phone) await bea.page.setViewportSize({ width: 1440, height: 900 });
    await bea.page.goto(url(`${w}/inbox`));
    await bea.page.waitForLoadState('networkidle');
    await bea.page.getByText(/Good (morning|afternoon|evening)/).first().waitFor();
    await bea.shot(`${TAG}-50-joiner-inbox`);
    return (await bea.page.getByText('Welcome to').count()) > 0 ? 'welcome shown' : 'no welcome';
  });

  fs.writeFileSync(path.join(OUT, `walk-${TAG}.json`), JSON.stringify(report, null, 2));
};
