// The docs lane's part 2 tour: items 1, 5 and 6 of the review, before and after. Every step is caught and
// recorded, so one failure does not hide the rest. Results go to results-p2-<tag>.json.
import fs from 'node:fs';
import path from 'node:path';

const OUT = process.env.ATLAS_VERIFY_OUT ?? '.';

export default async ({ page, url, state, settle, shot, rpc }) => {
  const phone = (page.viewportSize()?.width ?? 1280) < 768;
  const dark = process.argv.includes('--dark');
  const tag = `${phone ? '390' : '1440'}-${dark ? 'dark' : 'light'}`;
  if (!phone) await page.setViewportSize({ width: 1440, height: 900 });
  const results = { tag, steps: [] };
  const save = () => fs.writeFileSync(path.join(OUT, `results-p2-${tag}.json`), JSON.stringify(results, null, 2));
  const step = async (name, fn) => {
    try {
      const value = await fn();
      results.steps.push({ name, ok: true, value });
    } catch (e) {
      results.steps.push({ name, ok: false, error: String(e?.stack ?? e) });
      await shot(`${tag}-p2-FAIL-${name}`).catch(() => {});
    }
    save();
  };
  const until = async (check, what, ms = 15_000) => {
    const end = Date.now() + ms;
    for (;;) {
      const value = await check().catch(() => undefined);
      if (value) return value;
      if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
      await page.waitForTimeout(250);
    }
  };
  const still = async (name) => {
    await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
    return shot(`${tag}-p2-${name}`);
  };
  const exported = (docId) => rpc('action', 'knowledge:exportPage', { docId });
  const clickEnd = async (locator) => {
    const box = await locator.boundingBox();
    await locator.click({ position: { x: Math.max(1, box.width - 2), y: box.height / 2 } });
    await page.keyboard.press('End');
  };
  // Where focus is, said the way a person would check it.
  const focus = () =>
    page.evaluate(() => {
      const el = document.activeElement;
      const sel = document.getSelection();
      const block = sel?.anchorNode && (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement)?.closest('.bn-block-content');
      return {
        tag: el?.tagName ?? null,
        role: el?.getAttribute('role') ?? null,
        label: el?.getAttribute('aria-label') ?? null,
        text: (el?.textContent ?? '').trim().slice(0, 60),
        inPanel: !!el?.closest('[data-slot=file-panel]'),
        inEditor: !!el?.closest('.bn-editor') || el?.classList.contains('bn-editor'),
        caretBlock: block ? { type: block.getAttribute('data-content-type'), text: block.textContent.slice(0, 60) } : null,
        panelOpen: !!document.querySelector('[data-slot=file-panel]'),
      };
    });
  const { workspaceId, projectId } = state.ids;
  const stamp = `${Date.now().toString(36)}${phone ? 'p' : 'd'}${dark ? 'k' : 'l'}`;
  const text = (value) => ({ type: 'text', text: value, styles: {} });
  const cell = (value) => ({ type: 'tableCell', content: [text(value)], props: { backgroundColor: 'default', textColor: 'default', textAlignment: 'left', colspan: 1, rowspan: 1 } });

  /* ---- Item 1: Enter in the title of an approved page */
  await step('item1-approved-enter', async () => {
    const made = await rpc('action', 'knowledge:importDocument', {
      workspaceId,
      projectId,
      title: `Approved policy ${stamp}`,
      sourceId: `p2-approved:${stamp}`,
      sourceHash: stamp,
      blocks: [
        { type: 'paragraph', content: [text('First line of the approved policy.')] },
        { type: 'paragraph', content: [text('Second line.')] },
      ],
    });
    const docId = made.docId;
    await rpc('mutation', 'knowledge:updateMetadata', { docId, status: 'in_review' });
    const read = await exported(docId);
    await rpc('mutation', 'knowledge:updateMetadata', { docId, status: 'approved', expectedRevision: read.revision });
    const before = await exported(docId);
    await page.goto(url(`/w/${workspaceId}/p/${projectId}/docs/${docId}`));
    await settle();
    await still('item1-approved-before-enter');
    await page.locator('#doc-title').click();
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    // Long enough for the editor's save to have gone out, had Enter written anything.
    await page.waitForTimeout(2500);
    const where = await focus();
    await still('item1-approved-after-enter');
    const after = await exported(docId);
    return {
      before: { status: before.doc.status, revision: before.revision, markdown: before.markdown },
      after: { status: after.doc.status, revision: after.revision, markdown: after.markdown },
      unchanged: after.markdown === before.markdown && after.revision === before.revision,
      stillApproved: after.doc.status === 'approved',
      focus: where,
    };
  });

  /* ---- Item 5: the [[ menu over a wide table, and the table's frame */
  let tableDoc;
  await step('item5-seed', async () => {
    const made = await rpc('action', 'knowledge:importDocument', {
      workspaceId,
      projectId,
      title: `Wide table ${stamp}`,
      sourceId: `p2-table:${stamp}`,
      sourceHash: stamp,
      blocks: [
        { type: 'paragraph', content: [text('Owners below.')] },
        {
          type: 'table',
          content: {
            type: 'tableContent',
            columnWidths: [null, null, null, null],
            rows: [
              { cells: [cell('Task'), cell('Owner'), cell('Notes on the work and what it depends on'), cell('Due')] },
              { cells: [cell('Venue shortlist'), cell('Alex Tester'), cell('Three venues within walking distance of the station, with step-free access'), cell('20 March')] },
              { cells: [cell('Catering'), cell('Sam Tester'), cell('Two quotes, one vegetarian menu, and the allergy list from sign-up'), cell('27 March')] },
              { cells: [cell('Signs'), cell('Alex Tester'), cell('Printed and laminated, with the room numbers and the step-free route marked'), cell('3 April')] },
            ],
          },
        },
        { type: 'paragraph', content: [text('End.')] },
      ],
    });
    tableDoc = made.docId;
    return made;
  });

  await step('item5-frame', async () => {
    await page.goto(url(`/w/${workspaceId}/p/${projectId}/docs/${tableDoc}`));
    await settle();
    await page.waitForTimeout(500);
    return page.evaluate(() => {
      const t = document.querySelector('.tableWrapper');
      t?.focus();
      return {
        tabIndex: t?.tabIndex ?? null,
        tabindexAttr: t?.getAttribute('tabindex') ?? null,
        role: t?.getAttribute('role') ?? null,
        label: t?.getAttribute('aria-label') ?? null,
        focusable: document.activeElement === t,
        more: t?.dataset.more ?? null,
        dir: t?.dataset.dir ?? null,
      };
    });
  });

  await step('item5-link-menu-over-table', async () => {
    await clickEnd(page.locator('.bn-block-content[data-content-type=paragraph]').filter({ hasText: 'Owners below.' }).first());
    await page.keyboard.type(' [[Wide');
    const menu = page.locator('#bn-suggestion-menu');
    await until(async () => (await menu.count()) && (await menu.isVisible()), 'the [[ menu');
    await page.waitForTimeout(400);
    await still('item5-link-menu');
    const geometry = await page.evaluate(() => {
      const m = document.getElementById('bn-suggestion-menu');
      const floating = m?.closest('[style*="z-index"]') ?? m?.parentElement;
      const block = document.querySelector('.tableWrapper')?.closest('.bn-block-content');
      const r = m?.getBoundingClientRect();
      const b = block?.getBoundingClientRect();
      const a = block && getComputedStyle(block, '::after');
      // The arrow's disc: 24px, 4px in from the edge, centred at min(50%, 6rem) down the block.
      const top = b ? b.top + Math.min(b.height / 2, 96) : 0;
      const ltr = !block || getComputedStyle(block.querySelector('.tableWrapper')).direction !== 'rtl';
      const centre = b ? { x: ltr ? b.right - 16 : b.left + 16, y: top } : null;
      return {
        menu: r && { top: r.top, bottom: r.bottom, left: r.left, right: r.right },
        menuZ: floating ? getComputedStyle(floating).zIndex : null,
        cue: a ? { content: a.content, z: a.zIndex } : null,
        blockIsolation: block ? getComputedStyle(block).isolation : null,
        centre,
        arrowUnderMenu: !!r && !!centre && centre.x > r.left && centre.x < r.right && centre.y > r.top && centre.y < r.bottom,
      };
    });
    let pixels = null;
    if (geometry.arrowUnderMenu) {
      const clip = { x: geometry.centre.x - 14, y: geometry.centre.y - 14, width: 28, height: 28 };
      const withCue = await page.screenshot({ clip });
      await page.addStyleTag({ content: '.document-editor .bn-block-content::after, .document-editor .bn-block-content::before { display: none !important; }' });
      await page.waitForTimeout(100);
      const without = await page.screenshot({ clip });
      // The same pixels with the cue hidden: nothing of the cue shows through the menu.
      pixels = { cueShowsOverMenu: !withCue.equals(without) };
      fs.writeFileSync(path.join(OUT, `${tag}-p2-item5-clip-with-cue.png`), withCue);
      fs.writeFileSync(path.join(OUT, `${tag}-p2-item5-clip-cue-hidden.png`), without);
    }
    await page.keyboard.press('Escape');
    for (let i = 0; i < 7; i++) await page.keyboard.press('Backspace');
    return { ...geometry, pixels };
  });

  await step('item5-rtl', async () => {
    await page.goto(url(`/w/${workspaceId}/p/${projectId}/docs/${tableDoc}`));
    await settle();
    await page.locator('.tableWrapper').first().scrollIntoViewIfNeeded();
    await page.evaluate(() => {
      const block = document.querySelector('.tableWrapper')?.closest('.bn-block-content');
      block?.setAttribute('dir', 'rtl');
      window.dispatchEvent(new Event('resize'));
    });
    await page.waitForTimeout(400);
    await still('item5-rtl');
    const start = await page.evaluate(() => {
      const t = document.querySelector('.tableWrapper');
      const block = t.closest('.bn-block-content');
      const a = getComputedStyle(block, '::after');
      return { direction: getComputedStyle(t).direction, scrollLeft: t.scrollLeft, more: t.dataset.more ?? null, dir: t.dataset.dir ?? null, arrowLeft: a.left, arrowRight: a.right, content: a.content };
    });
    await page.locator('.tableWrapper').first().evaluate((el) => { el.scrollLeft = -el.scrollWidth; });
    await page.waitForTimeout(300);
    await still('item5-rtl-scrolled');
    const end = await page.locator('.tableWrapper').first().evaluate((el) => ({ scrollLeft: el.scrollLeft, more: el.dataset.more ?? null, content: getComputedStyle(el.closest('.bn-block-content'), '::after').content }));
    return { start, end };
  });

  /* ---- Item 6: the image panel by keyboard, and where focus goes after an upload */
  await step('item6-keyboard-panel', async () => {
    const made = await rpc('action', 'knowledge:importDocument', {
      workspaceId,
      projectId,
      title: `Image by keyboard ${stamp}`,
      sourceId: `p2-image:${stamp}`,
      sourceHash: stamp,
      blocks: [{ type: 'paragraph', content: [text('Before the image.')] }],
    });
    const docId = made.docId;
    await page.goto(url(`/w/${workspaceId}/p/${projectId}/docs/${docId}`));
    await settle();
    await clickEnd(page.locator('.bn-block-content[data-content-type=paragraph]').filter({ hasText: 'Before the image.' }).first());
    await page.keyboard.press('Enter');
    await page.keyboard.type('/image');
    await page.waitForTimeout(400);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(600);
    const opened = await focus();
    await still('item6-panel-opened');
    const tabs = [];
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press('Tab');
      await page.waitForTimeout(150);
      tabs.push(await focus());
    }
    await still('item6-panel-tabbed');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
    const escaped = await focus();
    await still('item6-panel-escaped');
    // Open it again from the empty image block, then choose the file the way a person does: through the panel's
    // Choose image button, by keyboard when focus can reach it, so the button is focused when the panel closes.
    const add = page.locator('.bn-block-content[data-content-type=image]').getByText(/add image/i).first();
    if (await add.count()) await add.click();
    else await page.locator('.bn-block-content[data-content-type=image]').first().click();
    await page.waitForTimeout(500);
    const reopened = await focus();
    const png = await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 480;
      c.height = 200;
      const g = c.getContext('2d');
      g.fillStyle = '#2b7a78';
      g.fillRect(0, 0, 480, 200);
      return c.toDataURL('image/png').split(',')[1];
    });
    let how = 'mouse';
    for (let i = 0; i < 4 && (await focus()).text !== 'Choose image'; i++) await page.keyboard.press('Tab');
    const chooser = page.waitForEvent('filechooser', { timeout: 10_000 });
    if ((await focus()).text === 'Choose image') {
      how = 'keyboard';
      await page.keyboard.press('Enter');
    } else await page.locator('[data-slot=file-panel]').getByRole('button', { name: 'Choose image' }).click();
    await (await chooser).setFiles({ name: 'chart.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
    await until(async () => (await exported(docId)).markdown.includes('atlas://file/'), 'the image to save', 30_000);
    await page.waitForTimeout(800);
    const uploaded = await focus();
    // A person keeps typing: the words should land after the image.
    await page.keyboard.type('After the image.');
    const saved = await until(async () => {
      const e = await exported(docId);
      return e.markdown.includes('After the image') ? e : undefined;
    }, 'the typed words to save', 10_000).catch(() => exported(docId));
    await still('item6-after-upload-typed');
    const types = saved.blocks.map((b) => `${b.type}:${(Array.isArray(b.content) ? b.content.map((c) => c.text ?? '').join('') : '').slice(0, 30)}`);
    return { opened, tabs, escaped, reopened, how, uploaded, types, typedAfterImage: types.findIndex((t) => t.includes('After the image')) > types.findIndex((t) => t.startsWith('image')) };
  });

  /* ---- Item 6: a file of the wrong kind is refused in the panel */
  await step('item6-wrong-type', async () => {
    await page.keyboard.press('Enter');
    await page.keyboard.type('/image');
    await page.waitForTimeout(400);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(500);
    const input = page.locator('[data-slot=file-panel] input[type=file]').last();
    if (!(await input.count())) return { panel: false };
    await input.setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('not an image') });
    await page.waitForTimeout(800);
    await still('item6-wrong-type');
    const message = await page.locator('[data-slot=file-panel]').innerText().catch(() => null);
    await page.keyboard.press('Escape');
    return { message };
  });

  /* ---- The Knowledge header on a phone: three controls, Import in the New menu */
  await step('knowledge-header', async () => {
    const name = `Quarterly planning for the northern region offices ${stamp}`;
    const longId = await rpc('mutation', 'projects:create', { workspaceId, name });
    await page.goto(url(`/w/${workspaceId}/p/${longId}/docs`));
    await until(() => page.getByRole('button', { name: 'New', exact: true }).isVisible(), 'the New button');
    await page.waitForTimeout(600);
    const header = await page.evaluate((start) => {
      const button = [...document.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'New' && b.offsetParent);
      let box = button;
      while (box && !box.textContent.includes('Knowledge')) box = box.parentElement;
      const shown = (el) => el.offsetParent !== null && el.getBoundingClientRect().width > 0;
      const controls = [...(box?.querySelectorAll('button') ?? [])].filter(shown).map((b) => b.getAttribute('aria-label') || b.textContent.trim());
      const nameEl = [...(box?.querySelectorAll('*') ?? [])].find((el) => !el.children.length && el.textContent.trim().startsWith(start));
      return { controls, nameWidth: nameEl ? Math.round(nameEl.getBoundingClientRect().width) : null };
    }, name.slice(0, 20));
    await still('knowledge-header');
    await page.getByRole('button', { name: 'New', exact: true }).click();
    const item = page.getByRole('menuitem', { name: 'Import Markdown or JSON' });
    const importInNew = await item.isVisible({ timeout: 3000 }).catch(() => false);
    await still('knowledge-header-new-menu');
    await page.keyboard.press('Escape');
    return { ...header, importInNew };
  });
};
