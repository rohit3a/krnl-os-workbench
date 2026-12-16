// The docs lane's editor tour: reproduces F10, F11, F13, F40 and F43 and then uses the editor the way a person does.
// Every step is caught and recorded, so one failure does not hide the rest. Results go to results-<tag>.json.
import fs from 'node:fs';
import path from 'node:path';

const OUT = process.env.ATLAS_VERIFY_OUT ?? '.';
const mod = process.platform === 'darwin' ? 'Meta' : 'Control';

export default async ({ page, url, state, settle, shot, rpc }) => {
  const phone = (page.viewportSize()?.width ?? 1280) < 768;
  const dark = process.argv.includes('--dark');
  const tag = `${phone ? '390' : '1440'}-${dark ? 'dark' : 'light'}`;
  if (!phone) await page.setViewportSize({ width: 1440, height: 900 });
  const results = { tag, steps: [] };
  const save = () => fs.writeFileSync(path.join(OUT, `results-${tag}.json`), JSON.stringify(results, null, 2));
  const step = async (name, fn) => {
    try {
      const value = await fn();
      results.steps.push({ name, ok: true, value });
    } catch (e) {
      results.steps.push({ name, ok: false, error: String(e?.stack ?? e) });
      await shot(`${tag}-FAIL-${name}`).catch(() => {});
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
    return shot(`${tag}-${name}`);
  };
  const exported = (docId) => rpc('action', 'knowledge:exportPage', { docId });
  const docIdOf = () => /\/docs\/([^/?#]+)/.exec(page.url())?.[1];
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  // Clicks just inside the right end of a block's text, so the caret lands after its last word.
  const clickEnd = async (locator) => {
    const box = await locator.boundingBox();
    await locator.click({ position: { x: Math.max(1, box.width - 2), y: box.height / 2 } });
    await page.keyboard.press('End');
  };
  const { workspaceId, projectId } = state.ids;
  const stamp = Date.now().toString(36);

  /* ---- F10: every way to make a page, and Enter in the title */
  let brandId;
  await step('f10-new-page-menu', async () => {
    await page.goto(url(`/w/${workspaceId}/p/${projectId}/docs`));
    await settle();
    await page.getByRole('button', { name: 'New', exact: true }).click();
    await page.getByRole('menuitem', { name: /^Page(\s*N)?$/ }).first().click();
    await page.waitForURL(/\/docs\/[^/]+/);
    await settle();
    await still('f10-new-page');
    brandId = docIdOf();
    const fresh = await exported(brandId);
    await page.keyboard.type(`Brand guidelines ${stamp}`);
    await page.keyboard.press('Enter');
    await page.keyboard.type('Use the teal mark on dark grounds.');
    const after = await until(async () => {
      const e = await exported(brandId);
      return e.markdown.includes('teal') && e.doc.title.startsWith('Brand') ? e : undefined;
    }, 'the typed text to save');
    await still('f10-after-enter');
    return { freshMarkdown: fresh.markdown, afterMarkdown: after.markdown, blocks: after.blocks };
  });
  await step('f10-new-page-shortcut', async () => {
    await page.goto(url(`/w/${workspaceId}/docs`));
    await settle();
    await page.locator('body').click({ position: { x: 5, y: 300 } }).catch(() => {});
    await page.keyboard.press('n');
    await page.waitForURL(/\/docs\/[^/]+/);
    await settle();
    return { markdown: (await exported(docIdOf())).markdown };
  });
  await step('f10-new-page-command-menu', async () => {
    await page.goto(url(`/w/${workspaceId}/p/${projectId}/issues`));
    await settle();
    await page.keyboard.press(`${mod}+k`);
    await page.getByRole('option', { name: /New doc/ }).first().click();
    await page.waitForURL(/\/docs\/[^/]+/);
    await settle();
    return { markdown: (await exported(docIdOf())).markdown };
  });

  /* ---- A page with a link, a wide table and room for an image */
  let planId;
  await step('seed-plan', async () => {
    const link = url(`/w/${workspaceId}/p/${projectId}/docs/${brandId}`);
    const cell = (text) => ({ type: 'tableCell', content: [{ type: 'text', text, styles: {} }], props: { backgroundColor: 'default', textColor: 'default', textAlignment: 'left', colspan: 1, rowspan: 1 } });
    const result = await rpc('action', 'knowledge:importDocument', {
      workspaceId,
      projectId,
      title: `Plan ${stamp}`,
      sourceId: `tour:${stamp}`,
      sourceHash: stamp,
      blocks: [
        { type: 'heading', props: { level: 2 }, content: [{ type: 'text', text: 'Owners', styles: {} }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'See ', styles: {} }, { type: 'link', href: link, content: [{ type: 'text', text: 'Brand guidelines', styles: {} }] }, { type: 'text', text: ' first.', styles: {} }] },
        {
          type: 'table',
          content: {
            type: 'tableContent',
            columnWidths: [null, null, null, null],
            rows: [
              { cells: [cell('Task'), cell('Owner'), cell('Notes on the work and what it depends on'), cell('Due')] },
              { cells: [cell('Venue shortlist'), cell('Alex Tester'), cell('Three venues within walking distance of the station, with step-free access'), cell('20 March')] },
            ],
          },
        },
        { type: 'paragraph', content: [{ type: 'text', text: 'End of the plan.', styles: {} }] },
      ],
    });
    planId = result.docId;
    return result;
  });

  /* ---- F43: the image block's own control, and nothing overlapping the table */
  await step('f43-image-block', async () => {
    await page.goto(url(`/w/${workspaceId}/p/${projectId}/docs/${planId}`));
    await settle();
    await clickEnd(page.locator('.bn-block-content[data-content-type=paragraph]').filter({ hasText: 'first.' }).first());
    await page.keyboard.press('Enter');
    await page.keyboard.type('/image');
    await page.waitForTimeout(400);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(600);
    await still('f43-image-panel');
    const panel = await page.evaluate(() => {
      const box = (el) => (el ? (({ top, bottom, left, right }) => ({ top, bottom, left, right }))(el.getBoundingClientRect()) : null);
      const p = document.querySelector('[data-slot=file-panel], .bn-panel, .bn-file-panel, [class*="FilePanel"]');
      const table = document.querySelector('.tableWrapper');
      const input = p?.querySelector('input[type=file]');
      const block = document.querySelector('.bn-block-content[data-content-type=image]')?.closest('.bn-block-outer');
      const next = block?.nextElementSibling;
      const a = p?.getBoundingClientRect();
      const b = next?.getBoundingClientRect();
      return {
        panel: box(p),
        table: box(table),
        nextBlock: box(next),
        overlapsNext: !!a && !!b && a.bottom > b.top && a.top < b.bottom,
        pageFits: document.documentElement.scrollWidth <= innerWidth,
        nativeInputVisible: !!input && getComputedStyle(input).display !== 'none' && input.getBoundingClientRect().width > 0 && getComputedStyle(input).opacity !== '0',
        panelText: p?.textContent ?? null,
      };
    });
    const png = await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 640;
      c.height = 240;
      const g = c.getContext('2d');
      g.fillStyle = '#2b7a78';
      g.fillRect(0, 0, 640, 240);
      g.fillStyle = '#def2f1';
      g.fillRect(40, 40, 200, 160);
      return c.toDataURL('image/png').split(',')[1];
    });
    const input = page.locator('input[type=file]').last();
    await input.setInputFiles({ name: 'banner.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
    await until(async () => (await exported(planId)).markdown.includes('atlas://file/'), 'the image to save', 30_000);
    await page.waitForTimeout(800);
    await still('f43-image-uploaded');
    // Replacing the image from its toolbar.
    let replace = null;
    await page.locator('.bn-block-content[data-content-type=image] img').first().click().catch(() => {});
    await page.waitForTimeout(500);
    const button = page.locator('.bn-formatting-toolbar').getByRole('button', { name: /replace/i }).first();
    if (await button.count()) {
      await button.click();
      await page.waitForTimeout(500);
      await still('f43-replace-panel');
      replace = await page.evaluate(() => {
        const visible = [...document.querySelectorAll('input[type=file]')].filter(
          (i) => getComputedStyle(i).display !== 'none' && i.getBoundingClientRect().width > 0,
        );
        return { nativeInputsVisible: visible.length, panel: !!document.querySelector('[data-slot=file-panel]') };
      });
      await page.keyboard.press('Escape');
    }
    return { ...panel, replace };
  });

  /* ---- F11: the [[ picker's preview */
  await step('f11-wikilink-preview', async () => {
    await clickEnd(page.locator('.bn-block-content[data-content-type=paragraph]').filter({ hasText: 'End of the plan.' }).first());
    await page.keyboard.type(' [[Brand');
    const menu = page.locator('#bn-suggestion-menu');
    await until(async () => (await menu.textContent())?.includes('Brand guidelines'), 'the page in the [[ menu');
    await still('f11-wikilink-menu');
    const text = await menu.innerText();
    await page.keyboard.press('Escape');
    for (let i = 0; i < 8; i++) await page.keyboard.press('Backspace');
    return { menu: text };
  });

  /* ---- F40: the wide table at this width */
  await step('f40-table', async () => {
    await page.locator('.tableWrapper').first().scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    await still('f40-table');
    return page.evaluate(() => {
      const t = document.querySelector('.tableWrapper');
      const s = t && getComputedStyle(t);
      return {
        pageFits: document.documentElement.scrollWidth <= innerWidth,
        wrapper: t && { scrollWidth: t.scrollWidth, clientWidth: t.clientWidth, overflowX: s.overflowX, more: t.dataset.more ?? null, mask: s.maskImage || s.webkitMaskImage, right: t.getBoundingClientRect().right },
        viewport: innerWidth,
        arrow: (() => {
          const block = t?.closest('.bn-block-content');
          if (!block) return null;
          const a = getComputedStyle(block, '::after');
          const b = getComputedStyle(block, '::before');
          return { after: a.content, afterWidth: a.width, before: b.content, beforeMask: b.maskImage || b.webkitMaskImage };
        })(),
      };
    });
  });

  await step('f40-table-scrolled', async () => {
    const t = page.locator('.tableWrapper').first();
    await t.evaluate((el) => { el.scrollLeft = el.scrollWidth; });
    await page.waitForTimeout(300);
    await still('f40-table-scrolled');
    return t.evaluate((el) => ({ more: el.dataset.more ?? null, after: getComputedStyle(el.closest('.bn-block-content'), '::after').content }));
  });

  /* ---- F13: Download Markdown, and import it again */
  await step('f13-export', async () => {
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Page actions' }).last().click();
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 30_000 }),
      page.getByRole('menuitem', { name: 'Download Markdown' }).click(),
    ]);
    const file = path.join(OUT, `export-${tag}.md`);
    await download.saveAs(file);
    const markdown = fs.readFileSync(file, 'utf8');
    const before = await exported(planId);
    const again = await rpc('action', 'knowledge:importDocument', {
      workspaceId,
      projectId,
      title: `Reimported ${stamp}`,
      sourceId: `reimport:${stamp}`,
      sourceHash: `${stamp}r`,
      markdown: markdown.replace(/^# .*\n+/, ''),
    }).catch((e) => ({ error: String(e) }));
    const back = again.docId ? await exported(again.docId) : null;
    return {
      bytes: markdown.length,
      head: markdown.slice(0, 1500),
      hasFence: markdown.includes('atlas-block'),
      hasPipeTable: /^\|.*\|\s*$/m.test(markdown),
      hasDataImage: markdown.includes('](data:image/'),
      absoluteLinks: [...markdown.matchAll(/\]\((https?:\/\/[^)\s]+)/g)].map((m) => m[1]),
      originalTypes: before.blocks.map((b) => b.type),
      reimport: again.error ?? { types: back?.blocks.map((b) => b.type), markdown: back?.markdown.slice(0, 1200) },
    };
  });

  /* ---- F13: the downloaded file imported through Knowledge's Import, twice */
  await step('f13-ui-import', async () => {
    const file = path.join(OUT, `export-${tag}.md`);
    await page.goto(url(`/w/${workspaceId}/p/${projectId}/docs`));
    await settle();
    const before = page.url();
    await page.locator('input[type=file][aria-label="Import Markdown or JSON"]').setInputFiles(file);
    await page.waitForURL((u) => u.href !== before && /\/docs\/[^/]+/.test(u.href), { timeout: 60_000 });
    await settle();
    const docId = docIdOf();
    const first = await until(async () => {
      const e = await exported(docId);
      return e.markdown.includes('atlas://file/') ? e : undefined;
    }, 'the imported page to hold its image as a file', 30_000);
    await page.waitForTimeout(800);
    await still('f13-imported');
    // The same file again: nothing changed, so no dialog and no second page.
    await page.goto(url(`/w/${workspaceId}/p/${projectId}/docs`));
    await settle();
    await page.locator('input[type=file][aria-label="Import Markdown or JSON"]').setInputFiles(file);
    const toast = await until(
      async () => (await page.locator('[data-sonner-toast]').allInnerTexts()).join(' | ') || undefined,
      'a toast after the second import',
      30_000,
    );
    const dialog = await page.getByRole('dialog').count();
    await still('f13-imported-again-toast');
    // The toast comes first and the page opens after it: wait for the same page's body.
    await page.waitForURL((u) => u.href.includes(`/docs/${docId}`), { timeout: 30_000 });
    const body = await until(
      async () => {
        const text = await page.locator('.document-editor .bn-block-content').allInnerTexts();
        return text.join(' ').includes('End of the plan') ? text.length : undefined;
      },
      'the existing page body after the second import',
      30_000,
    );
    const again = await exported(docId);
    await still('f13-imported-again');
    return {
      reopened: page.url().includes(`/docs/${docId}`),
      bodyBlocks: body,
      unchanged: again.markdown === first.markdown,
      types: first.blocks.map((b) => b.type),
      image: first.blocks.find((b) => b.type === 'image')?.props,
      table: first.blocks.find((b) => b.type === 'table')?.content?.rows?.map((r) => r.cells.map((c) => (c.content ?? c).map?.((x) => x.text ?? x.props?.name).join(''))),
      links: first.markdown.match(/\]\([^)]*docs[^)]*\)/g),
      secondToast: toast,
      dialogOpen: dialog,
    };
  });

  /* ---- The editor tour: type a whole page the way a person does */
  await step('tour-type', async () => {
    const id = await rpc('mutation', 'docs:create', { workspaceId, projectId, title: `Field notes ${stamp}` });
    await page.goto(url(`/w/${workspaceId}/p/${projectId}/docs/${id}`));
    await settle();
    await page.locator('#doc-title').click();
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    const k = page.keyboard;
    await k.type('Opening line of the notes.');
    await k.press('Enter');
    await k.type('## Section heading');
    await k.press('Enter');
    await k.type('- first bullet');
    await k.press('Enter');
    await k.type('second bullet');
    await k.press('Enter');
    await k.press('Enter');
    await k.type('1. numbered one');
    await k.press('Enter');
    await k.type('numbered two');
    await k.press('Enter');
    await k.press('Enter');
    await k.type('```');
    await k.press('Space').catch(() => {});
    await k.type('const answer = 42;');
    // Arrow down cannot leave a code block at the end of a page; three Enters can (BlockNote).
    await k.press('ArrowDown');
    const leftByArrow = await page.evaluate(() => !document.getSelection()?.anchorNode?.parentElement?.closest('[data-content-type=codeBlock]'));
    await k.press('Enter');
    await k.press('Enter');
    await k.press('Enter');
    await still('tour-typed');
    // A link on a word: first the link shortcut, then the toolbar's link button.
    await k.type('Read the handbook today.');
    const select = async () => {
      await clickEnd(page.locator('.bn-block-content').filter({ hasText: 'Read the handbook today.' }).last());
      for (let i = 0; i < 6; i++) await k.press('Shift+ArrowLeft');
    };
    await select();
    await k.press(`${mod}+k`);
    await page.waitForTimeout(400);
    const modK = await page.evaluate(() => (document.querySelector('[role=dialog]') ? 'dialog' : document.querySelector('.bn-link-toolbar, [data-slot=popover-content] input') ? 'link' : 'nothing'));
    await still('tour-mod-k');
    await k.press('Escape');
    await page.waitForTimeout(300);
    await select();
    await page.waitForTimeout(400);
    await still('tour-toolbar');
    const linkButton = page.locator('.bn-formatting-toolbar').getByRole('button', { name: /link/i }).first();
    const hasLinkButton = (await linkButton.count()) > 0;
    let linkField = null;
    if (hasLinkButton) {
      await linkButton.click();
      // Typing before the field has the focus would go to the app's one-letter shortcuts: wait for the field.
      const asked = Date.now();
      linkField = await until(() => page.evaluate(() => document.activeElement?.tagName === 'INPUT'), 'the link field', 5000)
        .then(() => ({ focused: true, ms: Date.now() - asked }))
        .catch(() => ({ focused: false, ms: Date.now() - asked }));
      if (!linkField.focused) throw new Error(`the link field never took the focus: ${JSON.stringify(linkField)}`);
      await k.type('https://example.com/handbook');
      await k.press('Enter');
      await page.waitForTimeout(300);
    }
    await clickEnd(page.locator('.bn-block-content').filter({ hasText: 'Read the handbook today.' }).last());
    await still('tour-link');
    // A mention and a page link.
    await k.press('Enter');
    await k.type('Ask @Veri');
    await page.waitForTimeout(800);
    await k.press('Enter');
    await k.type('about [[Brand');
    await until(async () => (await page.locator('#bn-suggestion-menu').textContent())?.includes('Brand'), 'the [[ menu');
    await k.press('Enter');
    await still('tour-mention-link');
    // Undo then redo the last insert.
    await k.press(`${mod}+z`);
    await page.waitForTimeout(300);
    await still('tour-undo');
    await k.press(`${mod}+Shift+z`);
    await page.waitForTimeout(300);
    await still('tour-redo');
    // Paste plain text and rich text.
    await k.press('Enter');
    await page.evaluate(() => {
      const target = document.activeElement;
      const paste = (kind, value) => {
        const data = new DataTransfer();
        data.setData('text/plain', kind === 'plain' ? value : value.replace(/<[^>]+>/g, ''));
        if (kind === 'html') data.setData('text/html', value);
        target.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
      };
      paste('plain', 'Pasted plain line one\nPasted plain line two');
      paste('html', '<p>Rich <strong>bold</strong> and <em>italic</em> with a <a href="https://example.org">link</a></p><ul><li>rich item</li></ul>');
    });
    await page.waitForTimeout(800);
    await still('tour-pasted');
    // A table from the slash menu.
    await k.press('Enter');
    await k.type('/table');
    await page.waitForTimeout(400);
    await k.press('Enter');
    await page.waitForTimeout(400);
    await k.type('Cell A');
    await k.press('Tab');
    await k.type('Cell B');
    await page.waitForTimeout(800);
    await still('tour-table');
    await page.evaluate(() => scrollTo(0, 0));
    await page.locator('.bn-editor').evaluate((el) => el.closest('main, [data-slot=page-body], .overflow-y-auto')?.scrollTo?.(0, 0));
    await page.waitForTimeout(1500);
    await still('tour-whole-top');
    await page.locator('.tableWrapper').last().scrollIntoViewIfNeeded();
    await still('tour-whole-bottom');
    const e = await until(async () => {
      const x = await exported(id);
      return x.markdown.includes('Cell B') ? x : undefined;
    }, 'the tour page to save');
    return { fits: await fits(), leftByArrow, modK, hasLinkButton, linkField, markdown: e.markdown, types: e.blocks.map((b) => b.type) };
  });
};
