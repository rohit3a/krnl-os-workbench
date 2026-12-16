// The wave 4 chat lane's browser check, run the same way before and after the change (one mode per run:
// `run chat-lane.mjs`, `--dark`, `--phone`). It never stops at a failed check: each check is recorded in
// "$ATLAS_VERIFY_OUT/checks-<mode>.json" with what it saw, and a screenshot is taken at each step.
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
      await snap(`${name}-crash`).catch(() => {});
    }
  };
  const save = () => {
    const out = process.env.ATLAS_VERIFY_OUT || '.verify/evidence';
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, `checks-${mode}.json`), JSON.stringify(checks, null, 2));
  };
  const box = (p = page) => p.locator('[data-composer] textarea').first();
  const feed = (p = page) => p.locator('[role="log"]').first();
  const list = async (cid = channelId) => (await rpc('query', 'messages:list', { channelId: cid, paginationOpts: { numItems: 60, cursor: null } })).page;
  const chatUrl = (cid) => url(`/w/${workspaceId}/p/${projectId}/chat/${cid}`);
  const toBottom = (p = page) => feed(p).evaluate((el) => (el.scrollTop = el.scrollHeight));

  // ---- Seed: Bea in the workspace, a channel to delete later, and the kinds of message the tour needs.
  const bea = await person('bea');
  const members = await rpc('query', 'members:list', { workspaceId });
  if (!members.some((m) => m.member.name === 'Bea')) {
    const { display } = await rpc('mutation', 'rooms:createCode', { workspaceId });
    await bea.rpc('mutation', 'rooms:enter', { code: display });
    const beaId = (await rpc('query', 'members:list', { workspaceId })).find((m) => m.member.name === 'Bea').member._id;
    await rpc('mutation', 'members:setAccess', { memberId: beaId, perms: { chat: 'edit', issues: 'edit', docs: 'edit', boards: 'comment', agents: 'view' } });
  }
  const designName = `design-${stamp}`;
  const designId = await rpc('mutation', 'channels:create', { workspaceId, projectId, name: designName });
  const wide = 'const answer = await fetch("/api/health").then((r) => r.json()); console.log("a long line that runs past the edge of the message column", answer);';
  await rpc('mutation', 'messages:send', { channelId, body: `Two snippets for the release ${stamp}:\n\n\`\`\`\n${wide}\n\`\`\`\n\n\`\`\`\n${wide.replace('answer', 'result')}\n\`\`\`` });
  await bea.rpc('mutation', 'messages:send', { channelId, body: `Venues ${stamp}\n\n| Venue | Seats | Cost | Distance | Parking | Catering | Notes |\n|---|---|---|---|---|---|---|\n| Hall A | 120 | 4,000 | 2 km | Yes | In house | Stage, two screens and a green room |\n| Loft B | 80 | 2,500 | 5 km | No | Bring your own | Daylight, no lift |` });
  await bea.rpc('mutation', 'messages:send', { channelId, body: `Plan is at https://example.com/launch/plan?ref=${stamp} and [the brief](https://example.com/brief).` });
  await bea.rpc('mutation', 'messages:send', { channelId, body: '🎉🚀' });
  await rpc('mutation', 'messages:send', { channelId, body: `Long note ${stamp}. ` + 'This is a long message that keeps going so the feed has to wrap it over several lines. '.repeat(12) });
  // Enough to scroll at 1440 by 900 too, for the header hairline.
  for (let i = 1; i <= 8; i++) await bea.rpc('mutation', 'messages:send', { channelId, body: `Short note ${i} ${stamp}` });

  await page.goto(url(state.routes.chat));
  await settle();
  if (await page.evaluate(() => localStorage.getItem('atlas.theme') === 'dark')) mode = phone ? 'phone-dark' : 'dark';
  await box().waitFor();

  await step('feed with code blocks, a table and links', async () => {
    await toBottom();
    await page.waitForTimeout(300);
    await snap('01-feed');
    const regions = await page.locator('[role="region"][aria-label="Code block"], [role="region"][aria-label="Table"]').count();
    check('QH-19 code blocks and tables are not landmarks', regions === 0, `${regions} region landmarks`);
    const hint = await page.getByText(/Scroll (code|table) horizontally/).count();
    check('QH-31 no "Scroll … horizontally" line', hint === 0, `${hint} hint lines`);
    const link = page.locator('[role="log"] a[href^="https://example.com/launch/plan"]').last();
    const style = await link.evaluate((a) => {
      const s = getComputedStyle(a);
      return { line: s.textDecorationLine, color: s.textDecorationColor, ink: s.color };
    });
    check('QH-20 a link is underlined in a colour other than the page ground', style.line.includes('underline') && !/rgba\(\d+, \d+, \d+, 0\.1/.test(style.color), JSON.stringify(style));
    const code = page.locator('[role="log"] pre').last();
    const focusable = await code.evaluate((el) => el.tabIndex === 0 && el.scrollWidth > el.clientWidth);
    check('QH-19 a wide code block is a Tab stop that scrolls', focusable);
    await code.focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    // Scrolling is smooth: wait for it to move rather than reading it at once.
    const moved = await page.waitForFunction((el) => el.scrollLeft > 0, await code.elementHandle(), { timeout: 3000 }).then(() => true, () => false);
    check('QH-19 the keyboard scrolls a focused code block', moved);
    await snap('02-code-focused');
  });

  await step('header hairline and the hover bar at the top of the feed', async () => {
    const line = () => page.locator('[data-slot="page-header"]').first().evaluate((el) => getComputedStyle(el).borderBottomColor);
    await feed().evaluate((el) => (el.scrollTop = 0));
    await page.waitForTimeout(300);
    const atTop = await line();
    const room = await feed().evaluate((el) => el.scrollHeight - el.clientHeight);
    await feed().evaluate((el) => (el.scrollTop = Math.max(0, el.scrollHeight / 2)));
    await page.waitForFunction(() => document.querySelector('[role="log"]').scrollTop > 0, null, { timeout: 3000 }).catch(() => {});
    await page.waitForTimeout(300);
    const scrolled = await line();
    check('the feed has room to scroll (so the hairline check means something)', room > 0, `${room}px`);
    check('QH-32 a hairline under the header once the feed has scrolled', atTop !== scrolled && !/, 0\)$/.test(scrolled), `top ${atTop}, scrolled ${scrolled}`);
    if (phone) return;
    // The message nearest the feed's top edge: its hover bar must be wholly inside the feed.
    const index = await page.evaluate(() => {
      const f = document.querySelector('[role="log"]').getBoundingClientRect();
      const rows = [...document.querySelectorAll('[role="log"] [data-message]')];
      return rows.findIndex((r) => r.getBoundingClientRect().bottom > f.top + 24);
    });
    const row = page.locator('[role="log"] [data-message]').nth(index);
    const top = await row.evaluate((el) => el.getBoundingClientRect().top);
    await page.mouse.move(700, Math.max(top + 6, (await feed().boundingBox()).y + 6));
    await page.waitForTimeout(200);
    const bar = await row.locator('.message-hover-actions').evaluate((el) => {
      const b = el.getBoundingClientRect();
      const f = document.querySelector('[role="log"]').getBoundingClientRect();
      return { bar: Math.round(b.top), feed: Math.round(f.top), shown: getComputedStyle(el).display };
    });
    check('QH-32 the top message’s hover bar is not cut off under the header', bar.shown !== 'none' && bar.bar >= bar.feed, JSON.stringify(bar));
    await snap('03-hover-top');
  });

  await step('ask with no one mentioned', async () => {
    await toBottom();
    await box().fill(`Who owns the venue ${stamp}?`);
    await page.getByRole('button', { name: 'Ask' }).click();
    await page.waitForTimeout(200);
    const warned = await page.getByText('No one mentioned', { exact: false }).count();
    check('QH-25 the box warns before sending when no one is mentioned', warned > 0);
    await snap('04-ask-warning');
    await box().press('Enter');
    const row = page.locator('[role="log"] [data-message]').filter({ hasText: `Who owns the venue ${stamp}?` }).last();
    await row.waitFor();
    const first = await row.innerText();
    await page.waitForTimeout(1500);
    const later = await row.innerText();
    check('QH-25 the sent question says "No one mentioned" at once and does not flip', /No one mentioned/.test(first) && /No one mentioned/.test(later) && !/Needs a reply/.test(first), `${first.slice(0, 120)} | ${later.slice(0, 120)}`);
    await snap('05-question-sent');
  });

  await step('delete straight after sending', async () => {
    const text = `Delete fast ${stamp}`;
    await box().fill(text);
    await box().press('Enter');
    const row = page.locator('[role="log"] [data-message]').filter({ hasText: text }).last();
    await row.waitFor();
    if (phone) await row.getByRole('button', { name: /^More actions/ }).first().click();
    else {
      await row.hover();
      await row.locator('.message-hover-actions').getByRole('button', { name: /^More actions/ }).click();
    }
    await page.getByRole('menuitem', { name: 'Delete' }).click({ timeout: 4000 });
    const dialog = page.getByRole('alertdialog', { name: /Delete this message/ });
    // Long enough for the server's copy to take the row's place.
    await page.waitForTimeout(1500);
    const open = await dialog.isVisible();
    check('QH-04 the delete question stays open as the server copy arrives', open);
    await snap('06-delete-fast-dialog');
    if (open) await dialog.getByRole('button', { name: 'Delete' }).click();
    await page.waitForTimeout(1000);
    const left = (await list()).filter((r) => r.message.body === text && !r.message.deletedAt).length;
    check('QH-04 the message deleted straight after sending is gone', left === 0, `${left} left`);
    await snap('07-delete-fast-done');
  });

  await step('a draft survives a reload, per channel', async () => {
    await box().fill(`Half-written plan ${stamp}`);
    await page.waitForTimeout(300);
    await page.reload();
    await settle();
    await box().waitFor();
    const back = await box().inputValue();
    check('QH-08 a draft survives a reload', back === `Half-written plan ${stamp}`, back);
    await snap('08-draft-after-reload');
    await page.goto(chatUrl(designId));
    await settle();
    const other = await box().inputValue();
    check('QH-08 another channel does not show it', other === '', other);
    await box().fill(`Design draft ${stamp}`);
    await page.goto(url(state.routes.chat));
    await settle();
    const launch = await box().inputValue();
    await page.goto(chatUrl(designId));
    await settle();
    const design = await box().inputValue();
    check('QH-08 switching channels mid-typing keeps each draft in its own channel', launch === `Half-written plan ${stamp}` && design === `Design draft ${stamp}`, `${launch} | ${design}`);
    await box().fill('');
    await page.goto(url(state.routes.chat));
    await settle();
    await box().fill('');
    await page.waitForTimeout(200);
  });

  await step('a missing channel is Not found', async () => {
    await page.goto(chatUrl('kd7aaaaaaaaaaaaaaaaaaaaaaaaaaaaa'));
    await settle();
    const text = await page.locator('main').innerText();
    const boxes = await page.locator('[data-composer]').count();
    check('QH-03 an unknown channel link is Not found with no composer', /does not exist or was deleted/.test(text) && boxes === 0, `${boxes} composers; ${text.slice(0, 120)}`);
    await snap('09-missing-channel');
  });

  await step('a channel deleted while Bea types in it', async () => {
    await bea.page.goto(chatUrl(designId));
    await bea.page.waitForLoadState('networkidle').catch(() => {});
    await box(bea.page).waitFor();
    await box(bea.page).fill(`Bea was typing this ${stamp}`);
    await bea.page.waitForTimeout(300);
    await rpc('mutation', 'channels:remove', { channelId: designId, confirm: `#${designName}` });
    await bea.page.getByText(/does not exist or was deleted/).waitFor({ timeout: 10_000 }).catch(() => {});
    const boxes = await bea.page.locator('[data-composer]').count();
    const text = await bea.page.locator('main').innerText();
    check('QH-03 the deleted channel shows Not found with no composer', /does not exist or was deleted/.test(text) && boxes === 0, `${boxes} composers; ${text.slice(0, 160)}`);
    check('QH-03 what Bea typed is shown, not lost', text.includes(`Bea was typing this ${stamp}`), text.slice(0, 200));
    await bea.shot(`${mode}-10-bea-channel-deleted`);
    const general = (await rpc('query', 'workspaces:get', { workspaceId })).channels.find((c) => c.projectId === projectId && c.name === 'general');
    const leaked = (await list(general._id)).some((r) => r.message.body.includes(`Bea was typing this ${stamp}`));
    check('QH-03 nothing Bea typed reached another channel', !leaked);
  });

  await step('two people: mention, thread, edit', async () => {
    await page.goto(url(state.routes.chat));
    await settle();
    await bea.page.goto(url(state.routes.chat));
    await bea.page.waitForLoadState('networkidle').catch(() => {});
    await box(bea.page).fill(`@Verify`);
    await bea.page.getByRole('option', { name: /Verify Owner/ }).first().click();
    await box(bea.page).pressSequentially(` can you check the venue list ${stamp}?`);
    await box(bea.page).press('Enter');
    const fromBea = page.locator('[role="log"] [data-message]').filter({ hasText: `can you check the venue list ${stamp}` }).last();
    await fromBea.waitFor({ timeout: 10_000 });
    check('two people: Bea’s mention reaches the owner live', true);
    if (phone) await fromBea.getByRole('button', { name: /^More actions/ }).first().click().then(() => page.getByRole('menuitem', { name: 'Reply in thread' }).click());
    else {
      await fromBea.hover();
      await fromBea.locator('.message-hover-actions').getByRole('button', { name: /^Reply in thread/ }).click();
    }
    const reply = page.getByRole('textbox', { name: 'Reply in thread' });
    await reply.waitFor();
    await reply.fill(`On it ${stamp}`);
    await reply.press('Enter');
    await page.getByText(`On it ${stamp}`).last().waitFor();
    await snap('11-thread');
    if (phone) await page.getByRole('button', { name: 'Back to channel' }).last().click({ force: true });
    else await page.getByRole('button', { name: 'Close thread' }).click();
    const replies = page.locator('[data-replies]').last();
    await replies.waitFor({ timeout: 10_000 });
    const words = await replies.innerText();
    check('QH-31 a fresh reply reads "just now"', /just now/.test(words) && !/0 seconds/.test(words), words);
    await toBottom();
    await snap('12-replies-just-now');
    await bea.page.locator('[data-replies]').last().waitFor({ timeout: 10_000 }).catch(() => {});
    await bea.shot(`${mode}-13-bea-sees-reply`);
    // Edit the last own message with the up arrow.
    await box().fill(`Typo in this ${stamp}`);
    await box().press('Enter');
    await page.waitForTimeout(800);
    await box().press('ArrowUp');
    const edit = page.getByRole('textbox', { name: 'Edit message' });
    await edit.waitFor();
    await edit.fill(`No typo in this ${stamp}`);
    await edit.press('Enter');
    await page.getByText(`No typo in this ${stamp}`).waitFor();
    await snap('14-edited');
    check('edit lands', (await list()).some((r) => r.message.body === `No typo in this ${stamp}` && r.message.editedAt));
  });

  await step('offline and back', async () => {
    await page.context().setOffline(true);
    await page.waitForTimeout(500);
    await box().fill(`Sent while offline ${stamp}`);
    await box().press('Enter');
    await page.waitForTimeout(800);
    await snap('15-offline');
    await page.context().setOffline(false);
    let arrived = 0;
    for (let i = 0; i < 20 && !arrived; i++) {
      await page.waitForTimeout(500);
      arrived = (await list()).filter((r) => r.message.body === `Sent while offline ${stamp}`).length;
    }
    const kept = await box().inputValue();
    check('offline: the message arrives once, or is kept to send again', arrived === 1 || kept.includes('Sent while offline') || (await page.getByText('Not sent').count()) > 0, `arrived ${arrived}, box "${kept}"`);
    await page.waitForTimeout(500);
    await snap('16-back-online');
  });

  await step('phone width does not scroll sideways', async () => {
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check('no sideways page scroll', over <= 1, `${over}px`);
  });

  save();
  await bea.page.close().catch(() => {});
  const failed = checks.filter((c) => !c.ok);
  console.log(JSON.stringify({ mode, passed: checks.length - failed.length, failed: failed.map((c) => `${c.name}: ${c.detail}`) }, null, 2));
};
