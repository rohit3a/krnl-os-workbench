// The shell lane's second probe: each section measures one item and takes its screenshots. A failing section is
// noted and the rest still run. Results go to probe-<mode>.json next to the screenshots.
import { writeFileSync } from "node:fs";
import { join } from "node:path";

export default async ({ page, url, state, settle, shot }) => {
  const phone = (page.viewportSize()?.width ?? 1280) < 500;
  await page.goto(url(state.routes.inbox));
  await settle();
  const dark = await page.evaluate(() => document.documentElement.classList.contains("dark") || matchMedia("(prefers-color-scheme: dark)").matches);
  const mode = `${phone ? "390" : "1440"}-${dark ? "dark" : "light"}`;
  if (!phone) await page.setViewportSize({ width: 1440, height: 900 });
  const ctx = page.context();
  const out = {};
  const section = async (name, fn) => {
    try {
      out[name] = await fn();
    } catch (e) {
      out[name] = { error: String(e?.message ?? e).slice(0, 400) };
      await shot(`${mode}-${name}-failed`).catch(() => {});
    }
    console.log(JSON.stringify({ section: name, result: out[name] }).slice(0, 1500));
  };
  const go = async (path, tab = page) => {
    await tab.goto(url(path));
    await tab.waitForLoadState("networkidle").catch(() => {});
    await tab.waitForTimeout(500);
  };
  const w = state.routes.inbox.replace(/\/inbox$/, "");
  const spa = (tab, path) =>
    tab.evaluate((p) => {
      history.pushState({}, "", p);
      dispatchEvent(new PopStateEvent("popstate"));
    }, new URL(url(path)).pathname);
  // A fresh tab: its own session storage, so the once-a-minute reload guard starts clear; it notes any "updated"
  // overlay and every load.
  const tab = async () => {
    const p = await ctx.newPage();
    if (phone) await p.setViewportSize({ width: 390, height: 844 });
    else await p.setViewportSize({ width: 1440, height: 900 });
    const seen = { updating: false, loads: 0, errorPage: false };
    await p.exposeBinding("__sawUpdating", () => void (seen.updating = true));
    await p.addInitScript(() => {
      new MutationObserver(() => {
        if (document.getElementById("atlas-updating")) window.__sawUpdating?.();
      }).observe(document, { childList: true, subtree: true });
    });
    p.on("load", () => void seen.loads++);
    p.on("framenavigated", (f) => {
      if (f === p.mainFrame() && f.url().startsWith("chrome-error")) seen.errorPage = true;
    });
    return { p, seen };
  };
  const panel = (p) =>
    p.evaluate(() => {
      const el = document.querySelector("[data-slot=error-panel]");
      return {
        url: location.pathname,
        panel: el ? el.querySelector("p, h2, div")?.textContent ?? el.textContent : null,
        panelText: el?.textContent ?? null,
        buttons: el ? [...el.querySelectorAll("button")].map((b) => b.textContent.trim()) : [],
        offlineBar: !!document.querySelector("[data-slot=offline-bar]"),
        notAnsweringBar: !!document.querySelector("[data-slot=not-answering-bar]"),
        updating: !!document.getElementById("atlas-updating"),
      };
    });

  // Step 0: offline, a page whose code never loaded says so, offers no Reload, and opens by itself on reconnect.
  await section("offline-reconnect", async () => {
    const { p, seen } = await tab();
    try {
      await go(state.routes.inbox, p);
      await ctx.setOffline(true);
      await p.locator("[data-slot=offline-bar]").waitFor({ timeout: 8000 });
      await spa(p, `${w}/my-issues`);
      await p.locator("[data-slot=error-panel]").waitFor({ timeout: 8000 });
      await p.waitForTimeout(800);
      const offline = await panel(p);
      await shot(`${mode}-offline-unopened`, p);
      // It waits: no reload, no error page, for a good while.
      await p.waitForTimeout(12000);
      const later = await panel(p);
      const loadsOffline = seen.loads;
      await ctx.setOffline(false);
      const t0 = Date.now();
      await p.waitForFunction(() => !document.querySelector("[data-slot=error-panel]") && /\/my-issues$/.test(location.pathname) && document.querySelector("main, [data-slot=sidebar-inset]"), null, { timeout: 30000 });
      await p.waitForLoadState("networkidle").catch(() => {});
      await p.waitForTimeout(800);
      const opened = Date.now() - t0;
      const after = await panel(p);
      await shot(`${mode}-offline-reconnected`, p);
      return { offline, later, loadsOffline, opened, after, seen: { ...seen } };
    } finally {
      await ctx.setOffline(false);
      await p.close();
    }
  });

  // Step 0: the home stops answering (every request refused, as when the local app is closed). The bar says so, a
  // page never opened waits and never says "updated", and the offline bar takes over while there is no network.
  await section("not-answering", async () => {
    const { p, seen } = await tab();
    try {
      await go(state.routes.inbox, p);
      await p.route("**/*", (r) => r.abort("connectionrefused"));
      // Something must ask the home: a page change asks for its data.
      await spa(p, state.routes.issues);
      await p.locator("[data-slot=not-answering-bar]").waitFor({ timeout: 20000 });
      await p.waitForTimeout(600);
      const bar = await panel(p);
      await shot(`${mode}-not-answering-bar`, p);
      await ctx.setOffline(true);
      await p.locator("[data-slot=offline-bar]").waitFor({ timeout: 8000 });
      await p.waitForTimeout(600);
      const both = await panel(p);
      await shot(`${mode}-not-answering-offline`, p);
      await ctx.setOffline(false);
      await p.waitForTimeout(1500);
      // A page whose code never loaded, while the home does not answer.
      await spa(p, `${w}/my-issues`);
      await p.locator("[data-slot=error-panel]").waitFor({ timeout: 10000 });
      await p.waitForTimeout(800);
      const unopened = await panel(p);
      await shot(`${mode}-not-answering-unopened`, p);
      await p.waitForTimeout(8000);
      const later = await panel(p);
      await p.unroute("**/*");
      const t0 = Date.now();
      await p.waitForFunction(() => !document.querySelector("[data-slot=error-panel]") && !document.querySelector("[data-slot=not-answering-bar]") && /\/my-issues$/.test(location.pathname), null, { timeout: 30000 });
      await p.waitForLoadState("networkidle").catch(() => {});
      await p.waitForTimeout(800);
      const after = await panel(p);
      await shot(`${mode}-not-answering-back`, p);
      return { bar, both, unopened, later, opened: Date.now() - t0, after, seen: { ...seen } };
    } finally {
      await ctx.setOffline(false);
      await p.unroute("**/*").catch(() => {});
      await p.close();
    }
  });

  // Item 3: a toast while a sheet (a phone) or dialog is open with a list open in it.
  await section("toast-select", async () => {
    await go(`${state.routes.settings}/codes`);
    await page.getByRole("button", { name: "New code" }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.waitFor();
    await dialog.getByRole("radio", { name: "An agent" }).click();
    await dialog.getByRole("button", { name: "Create agent invite" }).click();
    const toast = page.locator("[data-sonner-toast]").first();
    await toast.waitFor();
    await page.getByRole("combobox", { name: "Ends" }).click();
    const list = page.locator("[data-slot=select-content], [data-slot=menu-sheet], [data-slot=popover-content]").last();
    await list.waitFor({ timeout: 5000 });
    await page.waitForTimeout(700);
    await shot(`${mode}-toast-over-select`);
    const m = await page.evaluate(() => {
      const r = (el) => (el ? el.getBoundingClientRect().toJSON() : null);
      const toasts = [...document.querySelectorAll("[data-sonner-toast]:not([data-removed=true])")].map(r);
      const lists = [...document.querySelectorAll("[data-slot=select-content], [data-slot=popover-content]")].map((el) => ({ slot: el.dataset.slot, box: r(el) }));
      const sheet = r(document.querySelector("[data-slot=dialog-content], [data-slot=sheet-content]"));
      const s = getComputedStyle(document.documentElement);
      return { toasts, lists, sheet, toastBottom: s.getPropertyValue("--toast-bottom"), toastRoom: s.getPropertyValue("--toast-room"), sheetRoom: document.querySelector("[data-slot=dialog-content]")?.style.getPropertyValue("--sheet-room") ?? null, vh: innerHeight };
    });
    const overlap = m.toasts.some((t) => m.lists.some(({ box: b }) => t.x < b.x + b.width && b.x < t.x + t.width && t.y < b.y + b.height && b.y < t.y + t.height));
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    await page.keyboard.press("Escape");
    return { ...m, overlap };
  });

  // Items 1 and 2: the command menu on a project page, empty and while typing.
  await section("command-menu", async () => {
    await go(state.routes.issues);
    await page.keyboard.press("Control+k");
    const dialog = page.getByRole("dialog");
    await dialog.waitFor({ timeout: 5000 });
    await page.waitForTimeout(400);
    const groups = () =>
      dialog.evaluate((d) =>
        [...d.querySelectorAll("[cmdk-group]")]
          .filter((g) => !g.hidden && g.getClientRects().length)
          .map((g) => ({
            heading: g.querySelector("[cmdk-group-heading]")?.textContent ?? "",
            items: [...g.querySelectorAll("[cmdk-item]")].filter((i) => i.getClientRects().length).map((i) => i.textContent.trim()),
          })),
      );
    const empty = await groups();
    await shot(`${mode}-command-empty`);
    const input = dialog.locator("input").first();
    const typed = {};
    for (const q of ["dev mode", "launch", "kx7zq"]) {
      await input.fill(q);
      await page.waitForTimeout(400);
      typed[q] = await groups();
      await shot(`${mode}-command-${q.replace(/\s+/g, "-")}`);
    }
    await page.keyboard.press("Escape");
    return { empty, typed };
  });

  // Item 4: the edge of an unchecked tick box on a hovered row.
  await section("edges", async () => {
    await go(state.routes.issues);
    const row = page.locator("[data-slot=list-row]").first();
    await row.hover();
    await page.waitForTimeout(300);
    await shot(`${mode}-row-hover-checkbox`);
    return await row.evaluate((r) => {
      const box = r.querySelector("[data-slot=checkbox]");
      const probe = document.createElement("span");
      probe.style.color = "var(--subtle-foreground)";
      document.body.appendChild(probe);
      const subtle = getComputedStyle(probe).color;
      probe.style.color = "var(--faint-foreground)";
      const faint = getComputedStyle(probe).color;
      probe.remove();
      return {
        border: box ? getComputedStyle(box).borderTopColor : null,
        opacity: box ? getComputedStyle(box).opacity : null,
        subtle,
        faint,
        rowBg: getComputedStyle(r).backgroundColor,
      };
    });
  });

  // Item 11 and 6: the account and workspace menus.
  await section("menus", async () => {
    await go(state.routes.inbox);
    if (phone) {
      await page.getByRole("button", { name: "Open navigation" }).click();
      await page.waitForTimeout(500);
    }
    await page.getByRole("button", { name: /^Workspace:/ }).last().click();
    await page.waitForTimeout(500);
    await shot(`${mode}-workspace-menu`);
    const ws = await page.evaluate(() => {
      const sheet = document.querySelector("[data-slot=menu-sheet]");
      const pop = document.querySelector("[data-slot=dropdown-menu-content]");
      const el = sheet ?? pop;
      return {
        kind: sheet ? "sheet" : pop ? "popup" : null,
        rows: el ? [...el.querySelectorAll("[role^=menuitem]")].map((i) => ({ text: i.textContent.trim(), role: i.getAttribute("role"), checked: i.getAttribute("aria-checked"), h: Math.round(i.getBoundingClientRect().height) })) : [],
        groups: el ? [...el.querySelectorAll("[role=group]")].map((g) => document.getElementById(g.getAttribute("aria-labelledby") ?? "")?.textContent ?? null) : [],
      };
    });
    await page.keyboard.press("Escape");
    await page.waitForTimeout(400);
    if (phone && !(await page.getByRole("button", { name: /: account and settings$/ }).last().isVisible().catch(() => false))) {
      await page.getByRole("button", { name: "Open navigation" }).click();
      await page.waitForTimeout(500);
    }
    await page.getByRole("button", { name: /: account and settings$/ }).last().click();
    await page.waitForTimeout(500);
    await shot(`${mode}-account-menu`);
    const account = await page.evaluate(() => {
      const el = document.querySelector("[data-slot=menu-sheet]") ?? document.querySelector("[data-slot=dropdown-menu-content]");
      return {
        rows: el ? [...el.querySelectorAll("[role^=menuitem]")].map((i) => [i.textContent.trim(), i.getAttribute("role"), i.getAttribute("aria-checked")]) : [],
        groups: el ? [...el.querySelectorAll("[role=group]")].map((g) => document.getElementById(g.getAttribute("aria-labelledby") ?? "")?.textContent ?? null) : [],
      };
    });
    await page.keyboard.press("Escape");
    return { ws, account };
  });

  // Item 8 and 11: where each full-panel empty line sits.
  await section("empties", async () => {
    const lines = {};
    for (const [name, path] of [
      ["my-issues", `${w}/my-issues`],
      ["connections", "/connections"],
      ["agents", state.routes.agents],
      ["settings-agents", `${state.routes.settings}/agents`],
      ["settings-archive", `${state.routes.settings}/archive`],
      ["project-archive", `${state.routes.project}/settings/archive`],
    ]) {
      await go(path);
      await page.waitForTimeout(600);
      lines[name] = await page.evaluate(() =>
        [...document.querySelectorAll("[data-slot=empty]")].map((e) => ({
          text: e.querySelector("p")?.textContent ?? null,
          top: Math.round((e.querySelector("p") ?? e).getBoundingClientRect().top),
          emptyAt: getComputedStyle(e).getPropertyValue("--empty-at"),
          paddingTop: getComputedStyle(e).paddingTop,
        })),
      );
      await shot(`${mode}-empty-${name}`);
    }
    return lines;
  });

  // Item 5: the Inbox date line.
  await section("inbox", async () => {
    await go(state.routes.inbox);
    await shot(`${mode}-inbox`);
    return await page.evaluate(() => ({
      date: document.querySelector("[data-slot=inbox-date]")?.textContent ?? null,
      gutters: [...document.querySelectorAll("[data-slot=row-gutter]")].slice(0, 3).map((g) => Math.round(g.getBoundingClientRect().left)),
      dots: [...document.querySelectorAll("[data-slot=waiting-dot]")].slice(0, 3).map((g) => Math.round(g.getBoundingClientRect().left)),
    }));
  });

  // Item 12: the phone lane's three: a project mark's contrast, a dot's distance from the edge, the back header.
  await section("phone-lane", async () => {
    // Every colour a page shows, as sRGB, through a canvas; grounds composited from the page up.
    const measure = () =>
      page.evaluate(() => {
        const c = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
        const rgba = (css) => {
          c.clearRect(0, 0, 1, 1);
          c.fillStyle = "#000";
          c.fillStyle = css;
          c.fillRect(0, 0, 1, 1);
          const [r, g, b, a] = c.getImageData(0, 0, 1, 1).data;
          return [r, g, b, a / 255];
        };
        const over = (top, under) => top.slice(0, 3).map((v, i) => v * top[3] + under[i] * (1 - top[3]));
        const ground = (el) => {
          const chain = [];
          for (let e = el.parentElement; e; e = e.parentElement) chain.push(e);
          let g = rgba(getComputedStyle(document.documentElement).backgroundColor);
          if (g[3] === 0) g = [255, 255, 255, 1];
          for (const e of chain.reverse()) {
            const bg = rgba(getComputedStyle(e).backgroundColor);
            if (bg[3] > 0) g = [...over(bg, g), 1];
          }
          return g;
        };
        const lum = ([r, g, b]) => {
          const l = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
          return 0.2126 * l(r) + 0.7152 * l(g) + 0.0722 * l(b);
        };
        const ratio = (a, b) => {
          const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
          return Math.round(((x + 0.05) / (y + 0.05)) * 100) / 100;
        };
        const marks = [...document.querySelectorAll("[data-slot=project-mark]")]
          .filter((m) => m.getClientRects().length)
          .map((m) => {
            const fill = rgba(getComputedStyle(m).backgroundColor);
            const g = ground(m);
            return { where: m.closest("[data-slot]:not([data-slot=project-mark])")?.dataset.slot ?? null, colour: m.dataset.colour, fill: fill.slice(0, 3), ground: g.slice(0, 3).map(Math.round), ratio: ratio(over(fill, g), g), left: Math.round(m.getBoundingClientRect().left) };
          });
        const back = document.querySelector("[data-slot=crumb-back]");
        return {
          marks,
          back: back && back.getClientRects().length ? { label: back.getAttribute("aria-label"), text: back.innerText.trim(), width: Math.round(back.getBoundingClientRect().width) } : null,
          dots: [...document.querySelectorAll("[data-slot=waiting-dot], [data-slot=sidebar-menu-badge]")].filter((d) => d.getClientRects().length).map((d) => ({ slot: d.dataset.slot, left: Math.round(d.getBoundingClientRect().left), right: Math.round(innerWidth - d.getBoundingClientRect().right) })),
          vw: innerWidth,
        };
      });
    await go(`${state.routes.issues}/${state.ids.issueId}`);
    const issue = await measure();
    await shot(`${mode}-issue-header`);
    await go(state.routes.project);
    const project = await measure();
    await shot(`${mode}-project`);
    let nav = null;
    if (phone) {
      await page.getByRole("button", { name: "Open navigation" }).click();
      await page.waitForTimeout(500);
      nav = await measure();
      await shot(`${mode}-nav-sheet`);
      await page.keyboard.press("Escape");
    } else nav = await measure();
    return { issue, project, nav };
  });

  writeFileSync(join(process.env.ATLAS_VERIFY_OUT ?? ".", `probe-${mode}.json`), JSON.stringify(out, null, 2));
  console.log(JSON.stringify({ mode, sections: Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v?.error ? "error" : "ok"])) }));
};
