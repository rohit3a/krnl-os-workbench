// w4/loading in a real browser, on the verify skill's hosted app (the legacy backend on Postgres).
// The states: the rate-limited bar on the loading screen and in the app, the not-answering bar on a hang and on
// the loading screen, no bar for a slow query, a refused session going to Sign in, the not-answering screen when a
// page file fails (from the error screen and at boot), and the realtime pass back-off.
// Run three times: plain (1440 light), --dark (1440 dark), --phone (390).
import assert from 'node:assert/strict';
import fs from 'node:fs';

export default async ({ page, url, state, shot }) => {
  const width = page.viewportSize()?.width ?? 0;
  const dark = await page.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches);
  const tag = width < 600 ? '390' : dark ? '1440-dark' : '1440-light';
  const log = [];
  const note = (what, extra = {}) => log.push({ at: new Date().toISOString(), what, ...extra });
  const wait = (ms) => page.waitForTimeout(ms);
  const bar = (slot) => page.locator(`[data-slot="${slot}"]`);
  const rpcCount = { n: 0 };
  page.on('request', (r) => {
    if (r.url().includes('/api/rpc')) rpcCount.n++;
  });
  const home = url(state.routes.inbox);
  const issues = url(state.routes.issues);

  // 1. Over the limit at boot: the loading screen says so, counts down, and Try again asks at once.
  await page.route('**/api/rpc', (r) =>
    r.fulfill({
      status: 429,
      headers: { 'retry-after': '45', 'content-type': 'application/json' },
      body: JSON.stringify({ results: JSON.parse(r.request().postData() ?? '{"calls":[]}').calls.map(() => ({ status: 'error', errorMessage: 'Too many requests. Wait a moment and try again.', code: 'rate_limited' })) }),
    }),
  );
  rpcCount.n = 0;
  await page.goto(home);
  await bar('rate-limited-bar').waitFor({ timeout: 20_000 });
  const first = await bar('rate-limited-bar').innerText();
  assert.match(first, /Too many requests\. Trying again in \d+ s\./);
  await wait(3_000);
  const later = await bar('rate-limited-bar').innerText();
  const s1 = Number(first.match(/in (\d+) s/)[1]);
  const s2 = Number(later.match(/in (\d+) s/)[1]);
  assert.ok(s2 < s1 && s1 - s2 <= 4, `counts down: ${s1} then ${s2}`);
  const sentWhileWaiting = rpcCount.n;
  await wait(5_000);
  assert.equal(rpcCount.n, sentWhileWaiting, 'nothing is sent during the wait');
  note('rate limited at boot', { first, later, requests: sentWhileWaiting });
  await shot(`${tag}-rate-limited-loading`);
  await page.unroute('**/api/rpc');
  await bar('rate-limited-bar').getByRole('button', { name: 'Try again' }).click();
  await bar('rate-limited-bar').waitFor({ state: 'detached', timeout: 10_000 });
  await page.getByRole('main').first().waitFor();
  await wait(1_500);
  note('Try again after the limit');
  await shot(`${tag}-rate-limited-recovered`);

  // 2. Over the limit in the app.
  await page.route('**/api/rpc', (r) =>
    r.fulfill({
      status: 429,
      headers: { 'retry-after': '30', 'content-type': 'application/json' },
      body: JSON.stringify({ results: JSON.parse(r.request().postData() ?? '{"calls":[]}').calls.map(() => ({ status: 'error', errorMessage: 'Too many requests. Wait a moment and try again.', code: 'rate_limited' })) }),
    }),
  );
  await page.evaluate((to) => {
    history.pushState({}, '', to);
    dispatchEvent(new PopStateEvent('popstate'));
  }, new URL(issues).pathname);
  await bar('rate-limited-bar').waitFor({ timeout: 15_000 });
  note('rate limited in the app', { text: await bar('rate-limited-bar').innerText() });
  await shot(`${tag}-rate-limited-in-app`);
  await page.unroute('**/api/rpc');
  await bar('rate-limited-bar').getByRole('button', { name: 'Try again' }).click();
  await bar('rate-limited-bar').waitFor({ state: 'detached', timeout: 10_000 });

  // 3. A hang: requests never answer and the probe fails. The bar comes after the hang timer, and goes within a
  //    probe pause of the home coming back, though the hung requests are never released.
  const held = [];
  await page.route('**/api/rpc', (r) => void held.push(r));
  await page.route('**/api/config', (r) => r.abort());
  const hungAt = Date.now();
  await page.goto(issues);
  await bar('not-answering-bar').waitFor({ timeout: 40_000 });
  const hangBar = Date.now() - hungAt;
  const hangText = await bar('not-answering-bar').innerText();
  assert.match(hangText, /Cannot reach the server\./);
  note('hang: not-answering bar', { afterMs: hangBar, text: hangText, screen: (await page.locator('[data-slot="page-loading"]').count()) ? 'loading' : 'app' });
  await shot(`${tag}-hang-not-answering`);
  await page.unroute('**/api/config');
  await page.unroute('**/api/rpc');
  const backAt = Date.now();
  await bar('not-answering-bar').waitFor({ state: 'detached', timeout: 30_000 });
  note('hang: home back', { barGoneMs: Date.now() - backAt, heldNeverReleased: held.length });
  await wait(2_000);
  await shot(`${tag}-hang-recovered`);

  // 4. A slow query on a home that answers: no bar, even past the hang timer.
  await page.route('**/api/rpc', async (r) => {
    await new Promise((ok) => setTimeout(ok, 26_000));
    await r.continue().catch(() => {});
  });
  await page.goto(home);
  await wait(23_000);
  assert.equal(await bar('not-answering-bar').count(), 0, 'no bar for a slow answer');
  note('slow query: no bar at 23 s');
  await shot(`${tag}-slow-no-bar`);
  await page.unroute('**/api/rpc');

  // 5. The home refuses to answer at all at boot (connection refused): the loading screen says so.
  await page.route('**/api/rpc', (r) => r.abort('connectionrefused'));
  await page.route('**/api/config', (r) => r.abort('connectionrefused'));
  await page.goto(home);
  await bar('not-answering-bar').waitFor({ timeout: 40_000 });
  note('refused at boot', { loading: await page.locator('[data-slot="page-loading"]').count() });
  await shot(`${tag}-loading-not-answering`);
  await page.unroute('**/api/rpc');
  await page.unroute('**/api/config');
  await bar('not-answering-bar').getByRole('button', { name: 'Try again' }).click();
  await bar('not-answering-bar').waitFor({ state: 'detached', timeout: 15_000 });

  // 6. A session the server refuses, even fetched afresh: Sign in, not an error screen.
  await page.route('**/api/rpc', (r) => r.fulfill({ status: 401, contentType: 'application/json', body: '{"error":"Unauthenticated"}' }));
  await page.goto(home);
  await page.getByRole('heading').first().waitFor({ timeout: 20_000 });
  await wait(1_500);
  const h = await page.getByRole('heading').allInnerTexts();
  assert.ok(!h.some((t) => /stopped working/i.test(t)), `no error screen: ${h.join(' | ')}`);
  note('401 at boot', { headings: h, url: page.url() });
  await shot(`${tag}-refused-session`);
  await page.unroute('**/api/rpc');

  // 7. A page file fails while the home is away, signed out (the last error screen, not a panel's).
  const site = 'abcdefghijklmnop1234';
  const connect = url(`/connect/devmode?out&site=${site}&origin=${encodeURIComponent('http://127.0.0.1:9')}`);
  const away = async (r) => (r.request().method() === 'HEAD' ? r.abort('connectionrefused') : r.fallback());
  await page.route('**/*', away);
  await page.route('**/ConnectDevmode*', (r) => r.abort('connectionrefused'));
  await page.goto(connect);
  await bar('home-away').waitFor({ timeout: 20_000 });
  assert.ok(!(await page.locator('body').innerText()).includes('updated'), 'never says updated');
  note('boundary: home away', { text: await bar('home-away').innerText() });
  await shot(`${tag}-away-boundary`);
  await page.unroute('**/ConnectDevmode*');
  await page.unroute('**/*', away);
  await page.waitForLoadState('load');
  await bar('home-away').waitFor({ state: 'detached', timeout: 20_000 });
  await wait(1_500);
  note('boundary: home back, reloaded', { url: page.url() });
  await shot(`${tag}-away-boundary-back`);

  // 8. The app's first file fails at boot while the home is away: the same screen, never a blank window.
  await page.route('**/*', away);
  await page.route(/\/(src\/boot\.tsx|assets\/boot-[^/]+\.js)/, (r) => r.abort('connectionrefused'));
  await page.goto(home);
  await bar('home-away').waitFor({ timeout: 20_000 });
  note('boot: home away', { text: await bar('home-away').innerText() });
  await shot(`${tag}-away-boot`);
  await page.unroute(/\/(src\/boot\.tsx|assets\/boot-[^/]+\.js)/);
  await page.unroute('**/*', away);
  await bar('home-away').getByRole('button', { name: 'Try again' }).click();
  await page.getByRole('main').first().waitFor({ timeout: 20_000 });
  await bar('home-away').waitFor({ state: 'detached', timeout: 20_000 });
  await wait(1_500);
  await shot(`${tag}-away-boot-back`);

  // 9. The realtime pass back-off, once: a pass Realtime refuses each time is asked for less and less often.
  if (tag === '1440-light') {
    const asked = [];
    await page.route('**/api/realtime-token', async (r) => {
      asked.push(Date.now());
      const res = await r.fetch();
      const body = await res.json();
      if (body.pass?.token) body.pass.token = body.pass.token.replace(/.{6}$/, 'AAAAAA');
      await r.fulfill({ response: res, json: body });
    });
    await page.goto(home);
    await wait(100_000);
    const gaps = asked.slice(1).map((t, i) => Math.round((t - asked[i]) / 1000));
    note('pass back-off', { asked: asked.length, gapsS: gaps });
    await page.unroute('**/api/realtime-token');
  }

  fs.writeFileSync(`${process.env.ATLAS_VERIFY_OUT ?? '.'}/hosted-${tag}.json`, JSON.stringify(log, null, 1));
  console.log(JSON.stringify(log));
};
