import { chromium } from "playwright-core";

export async function connectToChrome(port = 9222) {
  return chromium.connectOverCDP(`http://127.0.0.1:${port}`);
}

/** Use the real default profile context (already logged in) and open a fresh tab. */
export async function openMapsTab(browser) {
  const context = browser.contexts()[0];
  if (!context) throw new Error("No browser context found. Is Chrome running with --remote-debugging-port?");

  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  return page;
}

export function withEnglish(url) {
  try {
    const parsed = new URL(url);
    parsed.searchParams.set("hl", "en");
    return parsed.toString();
  } catch {
    return url;
  }
}

function isConsentUrl(url) {
  return /consent\.(google|youtube)\./.test(url);
}

/**
 * Create one list from the Saved panel. "New list" creates an
 * "Untitled list" and opens an inline editor; we rename it and press Done.
 */
export async function createListInPanel(page, listName) {
  if (!(await page.getByRole("button", { name: /new list/i }).count())) {
    const back = page.locator('button[aria-label="Back"]').first();
    if (await back.count()) {
      await back.click();
    } else {
      await page.goto("https://www.google.com/maps?hl=en", { waitUntil: "domcontentloaded" });
      await openSavedPanel(page);
    }
    await page.waitForTimeout(1200);
  }

  await page.getByRole("button", { name: /new list/i }).first().click();
  await page.waitForTimeout(1200);

  const input = page.locator('input[maxlength="40"]').first();
  await input.waitFor({ state: "visible", timeout: 10_000 });
  await input.fill(listName);
  await page.waitForTimeout(400);

  const done = page.getByRole("button", { name: /^done$/i }).first();
  if (await done.count()) await done.click();
  else await input.press("Enter");
  await page.waitForTimeout(1500);
}

async function savedPanelVisible(page) {
  return page
    .getByText("New list", { exact: true })
    .first()
    .waitFor({ state: "visible", timeout: 10_000 })
    .then(() => true)
    .catch(() => false);
}

async function clickSavedRailItem(page) {
  await page
    .getByText("Saved", { exact: true })
    .first()
    .waitFor({ state: "visible", timeout: 15_000 })
    .catch(() => {});

  let trigger = page.locator('button[aria-label="Saved"], a[aria-label="Saved"]').first();
  if (!(await trigger.count())) {
    trigger = page.locator("button").filter({ hasText: /^\s*Saved\s*$/ }).first();
  }
  if (!(await trigger.count())) {
    const savedText = page.getByText("Saved", { exact: true }).first();
    if (!(await savedText.count())) throw new Error('could not find the "Saved" control in Google Maps');
    const button = savedText.locator("xpath=ancestor-or-self::button[1]");
    trigger = (await button.count()) ? button : savedText;
  }
  await trigger.click();
}

/** Open Google Maps and the Saved panel, then return the panel's visible text. */
export async function openSavedPanel(page) {
  await page.goto("https://www.google.com/maps?hl=en", { waitUntil: "domcontentloaded", timeout: 45_000 });

  if (isConsentUrl(page.url())) {
    throw new Error("Google consent screen - accept it once in the Chrome window");
  }

  if (!(await savedPanelVisible(page))) {
    await clickSavedRailItem(page);
    if (!(await savedPanelVisible(page))) {
      await page.getByText("Saved", { exact: true }).first().click({ force: true }).catch(() => {});
      if (!(await savedPanelVisible(page))) throw new Error("could not open the Saved panel");
    }
  }

  await page.waitForTimeout(800);
  return page.locator("body").innerText();
}

async function findSavePopup(page) {
  const menus = page.locator('[role="menu"]');
  const count = await menus.count();
  for (let i = count - 1; i >= 0; i--) {
    const menu = menus.nth(i);
    if (!(await menu.isVisible().catch(() => false))) continue;
    if (await menu.locator('[role="menuitemradio"]').count()) return menu;
  }
  return null;
}

/** Rows carry an icon glyph, so match the list name against the row's lines. */
async function findListRow(popup, listName) {
  const rows = popup.locator('[role="menuitemradio"]');
  const count = await rows.count();
  for (let i = 0; i < count; i++) {
    const row = rows.nth(i);
    const lines = (await row.innerText()).split("\n").map((line) => line.trim());
    if (lines.includes(listName)) return row;
  }
  return null;
}

async function createListInDialog(page, listName) {
  const newListButton = page.getByRole("button", { name: /new list/i }).first();
  if (await newListButton.count()) await newListButton.click();
  else await page.getByText("New list", { exact: true }).first().click();

  // The name field lives in its own dialog, outside the save menu.
  let input = page.locator('input[maxlength="40"]').first();
  if (!(await input.count())) input = page.locator("input:visible").last();
  await input.waitFor({ state: "visible", timeout: 10_000 });
  await input.fill(listName);

  const create = page.getByRole("button", { name: /^create$/i }).first();
  if (await create.count()) await create.click();
  else await input.press("Enter");

  await page.waitForTimeout(1500);
}

async function fillNote(page, note) {
  const expected = note.trim();
  const area = page.locator('textarea[aria-label="Add note"]').first();

  try {
    await area.waitFor({ state: "visible", timeout: 8000 });
  } catch {
    return { status: "missing" };
  }

  const current = (await area.inputValue()).trim();
  if (current) {
    return { status: current === expected ? "same" : "conflict", current };
  }

  await area.fill(expected);
  await page.waitForTimeout(500);

  // Blur onto a neutral element and let the autosave run. Never press
  // Escape here: it cancels the pending note save.
  const heading = page.locator("h1").first();
  if (await heading.count()) await heading.click().catch(() => {});
  else await page.mouse.click(600, 200);
  await page.waitForTimeout(4000);

  return { status: "added" };
}

async function openSavePopup(page) {
  const saveButton = page.locator('button[aria-label^="Save" i]').first();
  await saveButton.waitFor({ state: "visible", timeout: 15_000 });
  await saveButton.click();
  await page
    .locator('[role="menuitemradio"]')
    .first()
    .waitFor({ state: "visible", timeout: 10_000 })
    .catch(() => {});
  await page.waitForTimeout(500);
  return findSavePopup(page);
}

/**
 * Save one place into one list, without ever toggling an existing save off.
 * Returns { status, reason? } where status is
 * saved | already-saved | note-added | note-conflict | note-missing | failed | skipped
 */
export async function savePlaceToList(page, { url, listName, note, createList = true }) {
  await page.goto(withEnglish(url), { waitUntil: "domcontentloaded", timeout: 45_000 });

  if (isConsentUrl(page.url())) {
    return { status: "failed", reason: "Google consent screen - accept it once in the Chrome window" };
  }

  let popup;
  try {
    popup = await openSavePopup(page);
  } catch {
    return { status: "failed", reason: "no Save button (dead link, address-only place, or not a place page)" };
  }
  if (!popup) return { status: "failed", reason: "save popup did not open" };

  let row = await findListRow(popup, listName);

  if (!row) {
    if (!createList) return { status: "skipped", reason: `list "${listName}" not found` };
    await createListInDialog(page, listName);
    const reopenedPopup = await findSavePopup(page);
    if (reopenedPopup) row = await findListRow(reopenedPopup, listName);
    if (!row) return { status: "failed", reason: `could not create list "${listName}"` };
  }

  const checked = (await row.getAttribute("aria-checked")) === "true";
  if (!checked) {
    const saveButton = page.locator('button[aria-label^="Save" i]').first();
    const labelBefore = await saveButton.getAttribute("aria-label");
    await row.click();
    // The save menu closes on success; the Save button label reflects it.
    const stuck = await page
      .waitForFunction(
        ([before]) => {
          const button = document.querySelector('button[aria-label^="Save" i]');
          const label = button?.getAttribute("aria-label") ?? "";
          return label !== before && /^Saved/.test(label);
        },
        [labelBefore],
        { timeout: 8000 }
      )
      .then(() => true)
      .catch(() => false);
    if (!stuck) return { status: "failed", reason: "save click did not stick" };
  }

  let noteResult = { status: "none" };
  if (note) noteResult = await fillNote(page, note);

  if (!checked) {
    if (!note || noteResult.status === "added" || noteResult.status === "same") return { status: "saved" };
    if (noteResult.status === "conflict") return { status: "saved", noteConflict: noteResult.current };
    return { status: "note-missing", reason: "place saved, note not confirmed" };
  }
  if (noteResult.status === "added") return { status: "note-added" };
  if (noteResult.status === "conflict") return { status: "note-conflict", reason: "existing note differs", current: noteResult.current };
  if (noteResult.status === "missing") return { status: "already-saved", noteSkipped: true };
  return { status: "already-saved" };
}
