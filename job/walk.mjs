// What the first Overview after Create project shows, frame by frame: the h1, the tab row, the sidebar's rows, and
// the requests in flight.
import fs from 'node:fs';
import path from 'node:path';
const TAG = process.env.TAG || 'probe';
const OUT = process.env.WB_OUT || '.';
export default async ({ page, url, state, settle, shot }) => {
  const phone = page.viewportSize().width < 768;
  const w = `/w/${state.ids.workspaceId}`;
  const runs = [];
  for (let n = 0; n < 3; n++) {
    await page.goto(url(`${w}/inbox`));
    await settle();
    const log = [];
    let t0 = 0;
    const onReq = (r) => {
      if (!r.url().includes('/api/rpc')) return;
      try {
        const calls = JSON.parse(r.postData() || '{}').calls || [];
        log.push(`${Date.now() - t0} req ${calls.map((c) => `${c.kind}:${c.path}`).join(',')}`);
      } catch {}
    };
    const onRes = (r) => r.url().includes('/api/rpc') && log.push(`${Date.now() - t0} res ${r.status()}`);
    page.on('request', onReq);
    page.on('response', onRes);
    if (phone) {
      await page.getByRole('button', { name: 'Open navigation' }).first().click();
      await page.waitForTimeout(400);
    }
    await page.getByRole('button', { name: 'New project' }).first().click();
    const name = `Garden ${Date.now().toString(36)}`;
    await page.getByLabel('Name').fill(name);
    // Watch the DOM from inside the page: every change, with what the header and the tabs show.
    await page.evaluate((name) => {
      window.__frames = [];
      const t0 = performance.now();
      const snap = () => {
        const h1 = document.querySelector('[data-slot="page-header"] h1')?.textContent ?? null;
        const tabs = !!document.querySelector('[data-slot="project-tabs-phone"], [data-slot="project-tabs"]');
        const loading = !!document.querySelector('[data-slot="page-loading"]');
        const inSidebar = [...document.querySelectorAll('[data-sidebar="menu-button"], [data-slot="sidebar-menu-button"]')].some((a) => a.textContent?.includes(name));
        const key = `${location.pathname.split('/').slice(3).join('/') || '-'}|${h1}|${tabs ? 'tabs' : 'no tabs'}|${loading ? 'loading' : ''}|${inSidebar ? 'in sidebar' : ''}`;
        const last = window.__frames[window.__frames.length - 1];
        if (!last || last.key !== key) window.__frames.push({ t: Math.round(performance.now() - t0), key });
      };
      new MutationObserver(snap).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
      window.__t0 = t0;
    }, name);
    t0 = Date.now();
    await page.getByRole('dialog').getByRole('button', { name: 'Create project' }).click();
    await page.waitForTimeout(2500);
    page.off('request', onReq);
    page.off('response', onRes);
    const frames = await page.evaluate(() => window.__frames);
    await shot(`${TAG}-${n}-end`);
    runs.push({ frames, log });
  }
  fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify(runs, null, 2));
};
