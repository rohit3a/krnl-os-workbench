// The second chat lane's browser check, run the same way before and after the change (one mode per run:
// `run chat-2.mjs`, `--dark`, `--phone`). It never stops at a failed check: each check is recorded in
// "$ATLAS_VERIFY_OUT/checks2-<mode>.json" with what it saw, and a screenshot is taken at each step.
// Two tabs are two pages of one browser (they share its storage, as a person's two tabs do); two people are the owner
// and Bea, in browsers of their own. A slow connection is a held request: the page's call to send waits until the
// journey lets it go.
import fs from 'node:fs';
import path from 'node:path';

export default async ({ page, url, state, settle, shot, rpc, person }) => {
  const phone = page.viewportSize().width < 768;
  if (!phone) await page.setViewportSize({ width: 1440, height: 900 });
  const { workspaceId, projectId, channelId } = state.ids;
  const stamp = Date.now().toString(36).slice(-5);
  const checks = [];
  let mode = phone ? 'phone' : 'light';
  const check = (name, ok, detail = '') => checks.push({ name, ok: !!ok, detail: String(detail).slice(0, 400) });
  const snap = (name, tab) => shot(`${mode}-${name}`, tab);
  const step = async (name, fn) => {
    try {
      await fn();
    } catch (e) {
      check(`${name} (step crashed)`, false, e.message);
      await snap(`${name.replace(/\W+/g, '-')}-crash`).catch(() => {});
    }
  };
  const save = () => {
    const out = process.env.ATLAS_VERIFY_OUT || '.verify/evidence';
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, `checks2-${mode}.json`), JSON.stringify(checks, null, 2));
  };
  const box = (p = page) => p.locator('[data-composer] textarea').first();
  const list = async (cid = channelId) => (await rpc('query', 'messages:list', { channelId: cid, paginationOpts: { numItems: 60, cursor: null } })).page;
  const count = async (body, cid = channelId) => (await list(cid)).filter((r) => r.message.body === body && !r.message.deletedAt).length;
  const chatUrl = (cid) => url(`/w/${workspaceId}/p/${projectId}/chat/${cid}`);
  const row = (text, p = page) => p.locator('[role="log"] [data-message]').filter({ hasText: text }).last();
  /** Open a message's action: the hover bar on a computer, the "⋯" menu on a phone. */
  const act = async (text, name, p = page) => {
    const r = row(text, p);
    if (phone) {
      await r.getByRole('button', { name: /^More actions/ }).first().click();
      await p.getByRole('menuitem', { name }).click();
    } else {
      await r.hover();
      const bar = r.locator('.message-hover-actions');
      if (name === 'Delete') {
        await bar.getByRole('button', { name: /^More actions/ }).click();
        await p.getByRole('menuitem', { name: 'Delete' }).click();
      } else await bar.getByRole('button', { name: new RegExp(`^${name}`) }).click();
    }
  };
  /** Hold this page's sends until `go()`: a slow connection. With `answer: false` the send reaches the server and the
   *  page never hears back (a reload mid-send). */
  const holdSends = async (p = page, { answer = true } = {}) => {
    let go;
    const gate = new Promise((resolve) => (go = resolve));
    const handler = async (route) => {
      if (!route.request().postData()?.includes('"messages:deliver"')) return route.fallback();
      if (!answer) {
        await route.fetch().catch(() => {});
        await new Promise(() => {});
      }
      await gate;
      await route.continue().catch(() => {});
    };
    await p.route('**/api/rpc', handler);
    return {
      go: async () => {
        go();
        await p.unroute('**/api/rpc', handler).catch(() => {});
      },
    };
  };
  const draftIn = (p, cid) =>
    p.evaluate((cid) => {
      const key = Object.keys(localStorage).find((k) => k.includes('atlas.unsaved.chat.') && k.endsWith(`.${cid}`));
      return key ? JSON.parse(localStorage.getItem(key)) : null;
    }, cid);

  // ---- Seed: Bea in the workspace, with chat but no admin role.
  const bea = await person('bea');
  const members = await rpc('query', 'members:list', { workspaceId });
  if (!members.some((m) => m.member.name === 'Bea')) {
    const { display } = await rpc('mutation', 'rooms:createCode', { workspaceId });
    await bea.rpc('mutation', 'rooms:enter', { code: display });
    const beaId = (await rpc('query', 'members:list', { workspaceId })).find((m) => m.member.name === 'Bea').member._id;
    await rpc('mutation', 'members:setAccess', { memberId: beaId, perms: { chat: 'edit', issues: 'edit', docs: 'edit', boards: 'comment', agents: 'view' } });
  }
  const owner = (await rpc('query', 'members:list', { workspaceId })).find((m) => m.member.name !== 'Bea').member;
  await rpc('mutation', 'messages:send', { channelId, body: `Start of the second chat check ${stamp}` });

  await page.goto(url(state.routes.chat));
  await settle();
  if (await page.evaluate(() => localStorage.getItem('atlas.theme') === 'dark')) mode = phone ? 'phone-dark' : 'dark';
  await box().waitFor();
  await snap('00-chat');

  await step('the composer and the project chat header', async () => {
    if (phone) {
      const h = await box().evaluate((el) => el.getBoundingClientRect().height);
      check('the message box is a 44 px target on a phone', h >= 44, `${h}px`);
    }
    // The project's own chat (its #general): on a phone the project's tabs already say Chat, so the switcher names
    // the channel; on a computer it reads "Chat".
    await page.goto(url(`/w/${workspaceId}/p/${projectId}/chat`));
    await settle();
    const label = (await page.locator('[data-channel-switcher]').first().innerText().catch(() => '')).trim();
    check(phone ? 'the phone header names the channel, not "Chat" again' : 'the computer header reads "Chat"', phone ? label === 'general' : label === 'Chat', label);
    await snap('00-project-chat-header');
    await page.goto(url(state.routes.chat));
    await settle();
  });

  await step('two tabs: one draft', async () => {
    const tab = await page.context().newPage();
    await tab.goto(url(state.routes.chat));
    await tab.waitForLoadState('networkidle').catch(() => {});
    await box(tab).waitFor();
    const text = `Two tab draft ${stamp}`;
    await box().fill(text);
    await tab.waitForFunction((t) => document.querySelector('[data-composer] textarea')?.value === t, text, { timeout: 5000 }).catch(() => {});
    check('item 2: the other tab shows the typing', (await box(tab).inputValue()) === text, await box(tab).inputValue());
    await snap('01-tab-b-follows', tab);
    await box().press('Enter');
    await row(text).waitFor();
    await tab.waitForFunction(() => document.querySelector('[data-composer] textarea')?.value === '', null, { timeout: 5000 }).catch(() => {});
    check('item 2: sending in one tab empties the other tab’s copy', (await box(tab).inputValue()) === '', await box(tab).inputValue());
    await page.waitForTimeout(800);
    check('item 2: the message is posted once', (await count(text)) === 1, `${await count(text)} copies`);
    await snap('02-tab-b-after-send', tab);

    // Tab B sends "bar" on a slow connection; the person types "foo" in tab A before it lands.
    const slow = await holdSends(tab);
    const bar = `bar ${stamp}`;
    const foo = `foo ${stamp}`;
    await box(tab).fill(bar);
    await box(tab).press('Enter');
    await page.waitForTimeout(300);
    const shownInA = await page.getByText(`Not sent: ${bar}`).count();
    check('item 2: a message on its way in another tab is not offered as not sent', shownInA === 0, `${shownInA} shown`);
    await box().fill(foo);
    await page.waitForTimeout(300);
    await slow.go();
    await row(bar, tab).waitFor();
    await page.waitForTimeout(800);
    const kept = await draftIn(page, channelId);
    check('item 2: a send landing in tab B keeps what tab A typed since', kept?.text === foo && !kept.unsent.length, JSON.stringify(kept));
    await page.reload();
    await settle();
    await box().waitFor();
    check('item 2: after a reload the box holds the typing, not the sent message', (await box().inputValue()) === foo, await box().inputValue());
    check('item 2: and nothing shows as not sent', (await page.getByText(/^Not sent:/).count()) === 0);
    await snap('03-after-reload');
    await box().fill('');
    await page.waitForTimeout(300);
    await tab.close();
  });

  await step('a slow send: the actions say they wait', async () => {
    await page.goto(url(state.routes.chat));
    await settle();
    const slow = await holdSends();
    const text = `Slow send ${stamp}`;
    await box().fill(text);
    await box().press('Enter');
    await row(text).waitFor();
    await act(text, 'Reply in thread');
    const toast = page.getByText('Waiting for the message to send');
    await toast.first().waitFor({ timeout: 3000 }).catch(() => {});
    check('item 3: "Reply in thread" on a message still sending says it waits, at once', (await toast.count()) > 0);
    await snap('04-waiting-toast');
    await act(text, 'Delete');
    const dialog = page.getByRole('alertdialog');
    await dialog.getByRole('button', { name: 'Delete' }).click();
    await dialog.getByText('Waiting for the message to send').waitFor({ timeout: 3000 }).catch(() => {});
    check('item 3: the delete question says it waits for the message', (await dialog.getByText('Waiting for the message to send').count()) > 0);
    const cancel = dialog.getByRole('button', { name: 'Cancel' });
    check('item 3: and can still be cancelled', await cancel.isEnabled());
    await snap('05-delete-waiting');
    await cancel.click();
    await dialog.waitFor({ state: 'hidden', timeout: 3000 }).catch(() => {});
    await slow.go();
    await page.waitForFunction(() => !document.querySelector('[data-sending]'), null, { timeout: 10_000 }).catch(() => {});
    await page.waitForTimeout(800);
    check('item 3: cancelled while waiting, the message stays', (await count(text)) === 1, `${await count(text)} copies`);
    const thread = page.getByRole('textbox', { name: 'Reply in thread' });
    await thread.waitFor({ timeout: 5000 }).catch(() => {});
    check('item 3: the thread opens once the message lands', (await thread.count()) > 0);
    check('item 3: the waiting toast has gone once it landed', (await toast.count()) === 0);
    await snap('06-thread-after-landing');
    // Bea, a second person, sees it once.
    await bea.page.goto(url(state.routes.chat));
    await bea.page.waitForLoadState('networkidle').catch(() => {});
    await row(text, bea.page).waitFor({ timeout: 10_000 }).catch(() => {});
    check('item 3: Bea sees the slow message once', (await bea.page.locator('[role="log"] [data-message]').filter({ hasText: text }).count()) === 1);
    await bea.shot(`${mode}-07-bea-sees-slow-send`);
  });

  await step('the phone’s Back closes the thread', async () => {
    await page.goto(url('/'));
    await settle();
    await page.goto(url(state.routes.chat));
    await settle();
    const before = await page.evaluate(() => history.length);
    await act(`Start of the second chat check ${stamp}`, 'Reply in thread');
    await page.getByRole('textbox', { name: 'Reply in thread' }).waitFor();
    const after = await page.evaluate(() => history.length);
    if (phone) {
      check('item 7: on a phone, a thread is a step in the history', after === before + 1, `${before} then ${after}`);
      await page.goBack();
      await page.waitForTimeout(500);
      check('item 7: Back closes the thread and stays in the channel', !/[?&]m=/.test(page.url()) && /\/chat\//.test(page.url()) && (await page.getByRole('textbox', { name: 'Reply in thread' }).count()) === 0, page.url());
      await snap('08-phone-back-closed-thread');
    } else {
      check('item 7: on a computer, a thread adds nothing to the history', after === before, `${before} then ${after}`);
      await snap('08-thread-beside');
      await page.getByRole('button', { name: 'Close thread' }).click();
    }
  });

  await step('a reload mid-send', async () => {
    await page.goto(url(state.routes.chat));
    await settle();
    await holdSends(page, { answer: false });
    const text = `Reload mid send ${stamp}`;
    await box().fill(text);
    await box().press('Enter');
    await page.waitForTimeout(1000);
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await page.reload();
    await settle();
    await box().waitFor();
    await page.waitForTimeout(1000);
    const inFeed = await row(text).count();
    const notSent = await page.getByText(`Not sent: ${text}`).count();
    check('item 5: after a reload mid-send the message is in the feed', inFeed === 1, `${inFeed}`);
    check('item 5: and not also offered as not sent', notSent === 0, `${notSent}`);
    check('item 5: posted once', (await count(text)) === 1, `${await count(text)}`);
    await snap('09-reload-mid-send');
  });

  await step('an archived channel', async () => {
    const name = `old-${stamp}`;
    const old = await rpc('mutation', 'channels:create', { workspaceId, projectId, name });
    // The owner types in it and leaves; opening a channel marks what is in it as read, so Bea writes after.
    await page.goto(chatUrl(old));
    await settle();
    await box().fill(`Half written in ${name}`);
    await page.waitForTimeout(300);
    await page.goto(url(`/w/${workspaceId}/inbox`));
    await settle();
    await bea.rpc('mutation', 'messages:send', { channelId: old, body: `<@${owner._id}> one last thing before we close ${name}` });
    const item = page.getByText(`one last thing before we close ${name}`).first();
    await item.waitFor({ timeout: 10_000 });
    await rpc('mutation', 'channels:setArchived', { channelId: old, archived: true });
    // From the owner's inbox: the item about Bea's message lands on the archived page.
    await item.click();
    await page.getByText('This channel is archived').waitFor({ timeout: 10_000 }).catch(() => {});
    let text = await page.locator('main').innerText();
    check('item 4: an inbox item for it lands on "This channel is archived"', text.includes('This channel is archived') && !/does not exist/.test(text), page.url());
    check('item 4: an owner is offered Restore', (await page.getByRole('button', { name: 'Restore' }).count()) === 1);
    check('item 4: what was typed in it is kept to copy', text.includes(`Half written in ${name}`));
    await snap('10-archived-owner');
    await bea.page.goto(chatUrl(old));
    await bea.page.waitForLoadState('networkidle').catch(() => {});
    await bea.page.getByText('This channel is archived').waitFor({ timeout: 10_000 }).catch(() => {});
    const beaText = await bea.page.locator('main').innerText();
    check('item 4: Bea, not an admin, is told who can restore it and where', /An owner or admin can restore it/.test(beaText) && (await bea.page.getByRole('button', { name: 'Restore' }).count()) === 0, beaText.slice(0, 200));
    await bea.shot(`${mode}-11-archived-member`);
    await page.getByRole('button', { name: 'Restore' }).click();
    await box().waitFor({ timeout: 10_000 }).catch(() => {});
    check('item 4: Restore opens the channel, with the typing back in its box', (await box().inputValue().catch(() => '')) === `Half written in ${name}`);
    await snap('12-restored');
    // Archived again while it is open: the page says so at once.
    await rpc('mutation', 'channels:setArchived', { channelId: old, archived: true });
    await page.getByText('This channel is archived').waitFor({ timeout: 10_000 }).catch(() => {});
    text = await page.locator('main').innerText();
    check('item 4: the channel open when archived says so', text.includes('This channel is archived') && !/does not exist/.test(text), text.slice(0, 200));
    await rpc('mutation', 'channels:setArchived', { channelId: old, archived: false });
    await page.goto(chatUrl(old));
    await settle();
    await box().fill('');
    await page.waitForTimeout(300);
  });

  await step('a question that wraps on a phone', async () => {
    await page.goto(url(state.routes.chat));
    await settle();
    await box().fill(`Who can confirm the venue, the caterer and the stage hire before Friday ${stamp}?`);
    await page.getByRole('button', { name: 'Ask' }).click();
    await page.waitForTimeout(300);
    const geo = await page.locator('[data-unasked]').evaluate((p) => {
      const icon = p.querySelector('svg').getBoundingClientRect();
      const words = p.querySelector('span').getBoundingClientRect();
      return { iconTop: Math.round(icon.top), textTop: Math.round(words.top), lines: Math.round(words.height / 16) };
    });
    check('item 9: the warning’s icon sits on its first line', Math.abs(geo.iconTop - geo.textTop) <= 2, JSON.stringify(geo));
    await snap('13-ask-warning');
    await page.getByRole('button', { name: /Needs reply/ }).click();
    await box().fill('');
    await page.waitForTimeout(300);
  });

  await step('tables: a group only when they scroll', async () => {
    await rpc('mutation', 'messages:send', { channelId, body: `Small table ${stamp}\n\n| A | B |\n|---|---|\n| 1 | 2 |` });
    await page.goto(url(state.routes.chat));
    await settle();
    await row(`Small table ${stamp}`).waitFor();
    const role = await row(`Small table ${stamp}`).locator('.scroll-box').getAttribute('role');
    check('item 9: a table that fits is not wrapped in a group', role === null, String(role));
  });

  save();
  await bea.page.close().catch(() => {});
  const failed = checks.filter((c) => !c.ok);
  console.log(JSON.stringify({ mode, passed: checks.length - failed.length, failed: failed.map((c) => `${c.name}: ${c.detail}`) }, null, 2));
};
