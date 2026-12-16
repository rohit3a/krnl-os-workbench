// Phone, part 2: the keyboard in Chat, the Agents page with older questions, the tab row scrolled by keyboard, the
// first Overview after Create project, and the title and composer heights. TAG names the shots and the report.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const TAG = process.env.TAG || 'shot';
const OUT = process.env.WB_OUT || '.';
const SHOTS = process.env.ATLAS_VERIFY_OUT || OUT;
const FLAG = path.join(OUT, '.seeded');

export default async ({ page, url, state, settle, shot, rpc }) => {
  const phone = page.viewportSize().width < 768;
  if (!phone) await page.setViewportSize({ width: 1440, height: 900 });
  const { workspaceId, projectId, channelId } = state.ids;
  const w = `/w/${workspaceId}`;
  const p = `${w}/p/${projectId}`;
  const report = { tag: TAG, steps: [] };
  const step = async (name, fn) => {
    const t = Date.now();
    try {
      const note = await fn();
      report.steps.push({ name, ok: true, ms: Date.now() - t, note });
    } catch (e) {
      report.steps.push({ name, ok: false, ms: Date.now() - t, error: String(e).slice(0, 600) });
      await shot(`${TAG}-FAIL-${name}`).catch(() => {});
    }
  };
  const clip = async (name, height) => {
    const file = path.join(SHOTS, `${new Date().toISOString().replace(/[:.]/g, '-')}-${TAG}-${name}.png`);
    await page.screenshot({ path: file, clip: { x: 0, y: 0, width: page.viewportSize().width, height } });
    return file;
  };
  const sql = (text) => execFileSync('psql', [process.env.ATLAS_TEST_DATABASE_URL, '-v', 'ON_ERROR_STOP=1', '-At', '-c', text], { encoding: 'utf8' }).trim();

  // ---- Seed once: chat to scroll, an agent that asks questions, three of them a week and more old. ----
  if (!fs.existsSync(FLAG)) {
    await step('seed', async () => {
      for (let i = 1; i <= 14; i++) await rpc('mutation', 'messages:send', { channelId, body: `Note ${i}: the venue list is in the doc, item ${i}.` });
      const stamp = Date.now().toString(36);
      const desk = await rpc('mutation', 'keys:create', { workspaceId, label: `Desk ${stamp}` });
      const host = 'Scout';
      const agent = async (action, args = {}) => {
        const r = await fetch(url('/api/agent'), {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${desk.key}` },
          body: JSON.stringify({ agent: host, action, args }),
        });
        const body = await r.json();
        if (!r.ok || body.error) throw new Error(`${action}: ${body.error?.message ?? r.status}`);
        return body.result;
      };
      await agent('runner_poll', { device: `dev-${stamp}`, agents: [host], sealed: true, platform: 'linux', kit: 'verify', authorize: true, levels: true });
      for (const text of [
        'Which venue do you want for the launch party?',
        '@types/react 19 breaks the build: pin to 18?',
        'Is the photographer approved? (old)',
        'Shall I book the catering for 80? (old)',
        'Can parking go on the invoice? (old)',
      ])
        await agent('post', { text, to: 'Verify Owner', kind: 'question', needs_reply: true, project: 'Launch' });
      // A question put to a workspace channel rather than to a person: its notice says "asked a question in #general".
      let channelQuestion = 'posted';
      try {
        await agent('post', { text: 'Does anyone know where the brand kit lives?', channel: 'general', kind: 'question', needs_reply: true });
      } catch (e) {
        channelQuestion = String(e);
      }
      // A week and more with nothing happening: the Inbox moves these to Older.
      const moved = sql(
        `with up as (update "${state.schema}".documents set creation_time = creation_time - 9 * 86400000 where tbl = 'notifications' and doc->>'kind' = 'question' and doc->>'preview' like '%(old)%' returning 1) select count(*) from up`,
      );
      fs.writeFileSync(FLAG, 'yes');
      return { moved, channelQuestion };
    });
  }

  const metrics = {};

  // ---- 1. The keyboard in Chat (phone). ----
  if (phone) {
    await step('chat-keyboard', async () => {
      await page.goto(url(`${p}/chat`));
      await settle();
      await page.waitForTimeout(400);
      const box = page.locator('.chat-composer textarea').first();
      const read = () =>
        page.evaluate(() => {
          const r = (el) => (el ? (({ top, bottom, height }) => ({ top: Math.round(top), bottom: Math.round(bottom), height: Math.round(height) }))(el.getBoundingClientRect()) : null);
          const row = document.querySelector('[data-slot="project-tabs-phone"]');
          const msgs = [...document.querySelectorAll('.chat-message')];
          const feed = document.querySelector('.feed-scroll');
          return {
            rowShown: !!row && getComputedStyle(row).display !== 'none',
            row: r(row),
            composer: r(document.querySelector('.chat-composer')),
            lastMessage: r(msgs[msgs.length - 1]),
            feed: r(feed),
            active: document.activeElement?.tagName + (document.activeElement?.closest('[data-slot="project-tabs-phone"]') ? ' in row' : ''),
          };
        });
      const before = await read();
      await shot(`${TAG}-chat-no-keyboard`);
      // The keyboard, as Safari reports it: the visual viewport shrinks by 336 px (an iPhone's keyboard at 390 wide),
      // so the shell is 508 px tall and data-keyboard is set. First with no field focused (as a pinch zoom would be).
      await page.evaluate(() => {
        document.documentElement.style.setProperty('--visual-h', '508px');
        document.documentElement.setAttribute('data-keyboard', '');
      });
      await page.waitForTimeout(300);
      const shrunk = await read();
      await clip('chat-keyboard-no-focus', 508);
      // Then the person taps the composer: the field has the focus and the row steps aside.
      await box.focus();
      await page.waitForTimeout(300);
      const typing = await read();
      await clip('chat-keyboard', 508);
      await box.fill('Booking the venue now');
      await clip('chat-keyboard-typed', 508);
      // The keyboard goes down.
      await page.evaluate(() => {
        document.activeElement.blur();
        document.documentElement.style.removeProperty('--visual-h');
        document.documentElement.removeAttribute('data-keyboard');
      });
      await page.waitForTimeout(300);
      const after = await read();
      await shot(`${TAG}-chat-keyboard-closed`);
      metrics.chatKeyboard = { before, shrunk, typing, after };
      return {
        rowHiddenWhileTyping: !typing.rowShown,
        rowShownWithoutFocus: shrunk.rowShown,
        composerMovedWhenRowWent: typing.composer && shrunk.composer ? typing.composer.top - shrunk.composer.top : null,
        lastMessageMovedWhenRowWent: typing.lastMessage && shrunk.lastMessage ? typing.lastMessage.bottom - shrunk.lastMessage.bottom : null,
        feedGained: typing.feed && shrunk.feed ? typing.feed.height - shrunk.feed.height : null,
        rowBackAfter: after.rowShown,
      };
    });
  }

  // ---- 2. Agents with older questions, and the way to them. ----
  await step('agents-older', async () => {
    await page.goto(url(`${w}/agents`));
    await settle();
    await page.waitForTimeout(300);
    await shot(`${TAG}-agents`);
    const info = await page.evaluate(() => {
      const section = document.querySelector('[aria-label="Waiting on you"][data-slot="page-section"]');
      const line = section?.querySelector('[data-slot="older-questions"]');
      const rows = [...(section?.querySelectorAll('[data-slot="list-row"]') ?? [])].map((r) => ({
        title: r.querySelector('[data-slot="row-title-text"]')?.textContent,
        second: r.querySelector('[data-slot="row-title"] > span:last-child')?.textContent,
        time: r.querySelector('[data-slot="row-trailing"]')?.getBoundingClientRect().right,
        right: r.getBoundingClientRect().right,
        height: Math.round(r.getBoundingClientRect().height),
      }));
      const lr = line?.getBoundingClientRect();
      const title = section?.querySelector('[data-slot="row-title-text"]')?.getBoundingClientRect();
      return { line: line?.textContent, href: line?.getAttribute('href'), lineBox: lr && { left: Math.round(lr.left), height: Math.round(lr.height) }, titleLeft: title && Math.round(title.left), rows };
    });
    if (!info.line) throw new Error(`no older line: ${JSON.stringify(info)}`);
    await page.locator('[data-slot="older-questions"]').click();
    await settle();
    await page.waitForTimeout(400);
    await shot(`${TAG}-inbox-older`);
    info.inbox = await page.evaluate(() => {
      const g = document.querySelector('[data-slot="list-group"]');
      const r = g?.getBoundingClientRect();
      return { url: location.pathname + location.search, expanded: g?.querySelector('button')?.getAttribute('aria-expanded'), groupTop: r && Math.round(r.top), vh: window.innerHeight, text: g?.textContent };
    });
    return info;
  });

  // ---- 3. The tab row, scrolled by the keyboard (phone, at 320 wide so the five tabs overflow). ----
  if (phone) {
    await step('tabs-keyboard', async () => {
      await page.setViewportSize({ width: 320, height: 640 });
      await page.goto(url(`${p}/issues`));
      await settle();
      await page.waitForTimeout(300);
      const first = page.locator('[data-slot="project-tabs-scroll"] a').first();
      await first.focus();
      const out = [];
      for (let i = 0; i < 5; i++) {
        const at = await page.evaluate(() => {
          const row = document.querySelector('[data-slot="project-tabs-scroll"]');
          const a = document.activeElement;
          const rr = row.getBoundingClientRect();
          const ar = a.getBoundingClientRect();
          return {
            tab: a.textContent?.trim().slice(0, 20),
            inRow: row.contains(a),
            leftGap: Math.round(ar.left - rr.left),
            rightGap: Math.round(rr.right - ar.right),
            scrollLeft: Math.round(row.scrollLeft),
            max: row.scrollWidth - row.clientWidth,
            fades: [row.hasAttribute('data-more-start'), row.hasAttribute('data-more-end')],
          };
        });
        out.push(at);
        await clip(`tabs-focus-${i}`, 160);
        if (!at.inRow) break;
        await page.keyboard.press('Tab');
        await page.waitForTimeout(150);
      }
      await page.setViewportSize({ width: 390, height: 844 });
      return out;
    });
  }

  // ---- 4. The first Overview after Create project: does the tab row come late? ----
  await step('create-overview', async () => {
    await page.goto(url(`${w}/inbox`));
    await settle();
    if (phone) {
      await page.getByRole('button', { name: 'Open navigation' }).first().click();
      await page.waitForTimeout(400);
    }
    await page.getByRole('button', { name: 'New project' }).first().click();
    const name = `Garden ${Date.now().toString(36)}`;
    await page.getByLabel('Name').fill(name);
    const t0 = Date.now();
    await page.getByRole('dialog').getByRole('button', { name: 'Create project' }).click();
    const seen = [];
    let headerAt = null;
    let tabsAt = null;
    let notFoundAt = null;
    for (let i = 0; i < 200; i++) {
      const s = await page.evaluate(() => ({
        url: location.pathname,
        h1: document.querySelector('[data-slot="page-header"] h1')?.textContent ?? null,
        tabs: !!document.querySelector('[data-slot="project-tabs-phone"], [data-slot="project-tabs"]'),
        notFound: /not found|no project/i.test(document.querySelector('main')?.textContent ?? ''),
      }));
      const t = Date.now() - t0;
      const onProject = /\/p\/[^/]+$/.test(s.url);
      if (onProject && s.h1 && headerAt === null) headerAt = t;
      if (onProject && s.tabs && tabsAt === null) tabsAt = t;
      if (onProject && s.notFound && notFoundAt === null) notFoundAt = t;
      if (seen.length < 60) seen.push(`${t}:${onProject ? 'P' : '-'}${s.h1 ? 'H' : '-'}${s.tabs ? 'T' : '-'}${s.notFound ? 'N' : '-'}`);
      if (headerAt !== null && tabsAt !== null && t - Math.max(headerAt, tabsAt) > 500) break;
      await page.waitForTimeout(25);
    }
    await shot(`${TAG}-new-overview`);
    return { headerAt, tabsAt, notFoundAt, seen };
  });

  // ---- 5. Heights: a title (a text area) and the composers, which must not grow. ----
  await step('heights', async () => {
    const out = {};
    await page.goto(url(`${p}/issues/${state.ids.issueId}`));
    await settle();
    await page.waitForTimeout(400);
    out.issueTitle = await page.evaluate(() => {
      const t = document.querySelector('main textarea:not([data-variant])') ?? document.querySelector('textarea');
      return t && Math.round(t.getBoundingClientRect().height);
    });
    out.commentBox = await page.evaluate(() => [...document.querySelectorAll('textarea[data-variant="bare"]')].map((t) => Math.round(t.getBoundingClientRect().height)));
    await shot(`${TAG}-issue`);
    await page.goto(url(`${p}/chat`));
    await settle();
    out.chatComposer = await page.evaluate(() => [...document.querySelectorAll('textarea[data-variant="bare"]')].map((t) => Math.round(t.getBoundingClientRect().height)));
    await page.goto(url(state.routes.doc));
    await settle();
    await page.waitForTimeout(500);
    out.docTitle = await page.evaluate(() => {
      const t = document.querySelector('textarea:not([data-variant])');
      return t && Math.round(t.getBoundingClientRect().height);
    });
    await shot(`${TAG}-doc`);
    return out;
  });

  // ---- 6. The pages around it, for anything broken nearby. ----
  for (const [name, route] of [
    ['p-overview', p],
    ['p-issues', `${p}/issues`],
    ['p-chat', `${p}/chat`],
    ['p-docs', `${p}/docs`],
    ['inbox', `${w}/inbox`],
  ])
    await step(name, async () => {
      await page.goto(url(route));
      await settle();
      await shot(`${TAG}-${name}`);
    });

  report.metrics = metrics;
  fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify(report, null, 2));
  const failed = report.steps.filter((s) => !s.ok);
  if (failed.length) console.log('FAILED STEPS', JSON.stringify(failed, null, 2));
};
