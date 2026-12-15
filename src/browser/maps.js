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

/** Open Google Maps and the Saved panel, then return the panel's visible text. */
export async function openSavedPanel(page) {
  await page.goto("https://www.google.com/maps?hl=en", { waitUntil: "domcontentloaded", timeout: 45_000 });

  if (isConsentUrl(page.url())) {
    throw new Error("Google consent screen - accept it once in the Chrome window");
  }

  const panelOpen = await page.getByText("New list", { exact: true }).count();
  if (!panelOpen) {
    const saved = page.locator('button[aria-label="Saved"], a[aria-label="Saved"]').first();
    if (await saved.count()) {
      await saved.click();
    } else {
      const byText = page.getByRole("button", { name: /^Saved$/ }).first();
      if (!(await byText.count())) throw new Error('could not find the "Saved" button in Google Maps');
      await byText.click();
    }
  }

  await page.waitForTimeout(2000);
  return page.locator("body").innerText();
}

async function findSavePopup(page) {
  const dialog = page.getByRole("dialog");
  if (await dialog.count()) return dialog.last();

  const fallback = page.locator("div").filter({ has: page.getByText("New list", { exact: false }) });
  if (await fallback.count()) return fallback.last();

  return null;
}

async function findListRow(popup, listName) {
  const row = popup.locator("[aria-checked]").filter({ hasText: listName }).first();
  if (await row.count()) return row;
  return null;
}

async function createListInPopup(popup, listName) {
  const newList = popup.getByText("New list", { exact: false }).first();
  await newList.click();

  const input = popup.locator("input").first();
  await input.waitFor({ state: "visible" });
  await input.fill(listName);

  const create = popup.getByRole("button", { name: /create/i }).first();
  if (await create.count()) await create.click();
  else await input.press("Enter");
}

async function fillNote(page, popup, note) {
  let area = popup.locator('textarea[aria-label="Add note"]').first();

  if (!(await area.count())) {
    const addNote = popup.getByText("Add note", { exact: false }).first();
    if (await addNote.count()) await addNote.click();
    area = popup.locator("textarea").first();
  }

  if (!(await area.count())) return { status: "missing" };

  const current = (await area.inputValue()).trim();
  if (current) {
    return { status: current === note.trim() ? "same" : "conflict", current };
  }

  await area.fill(note);
  await area.blur();
  await page.waitForTimeout(1000);
  return { status: "added" };
}

/**
 * Save one place into one list, without ever toggling an existing save off.
 * Returns { status, reason? } where status is
 * saved | saved-new-list | already-saved | note-added | note-conflict | failed | skipped
 */
export async function savePlaceToList(page, { url, listName, note, createList = true }) {
  await page.goto(withEnglish(url), { waitUntil: "domcontentloaded", timeout: 45_000 });

  if (isConsentUrl(page.url())) {
    return { status: "failed", reason: "Google consent screen - accept it once in the Chrome window" };
  }

  const saveButton = page
    .locator('button[aria-label="Save"], button[aria-label="Saved"]')
    .first();

  try {
    await saveButton.waitFor({ state: "visible", timeout: 15_000 });
  } catch {
    return { status: "failed", reason: "no Save button (dead link, address-only place, or not a place page)" };
  }

  await saveButton.click();
  const popup = await findSavePopup(page);
  if (!popup) return { status: "failed", reason: "save popup did not open" };

  let row = await findListRow(popup, listName);

  if (!row) {
    if (!createList) return { status: "skipped", reason: `list "${listName}" not found` };
    await createListInPopup(popup, listName);
    await page.waitForTimeout(1200);
    row = await findListRow(popup, listName);
    if (!row) return { status: "failed", reason: `could not create list "${listName}"` };
  }

  const checked = (await row.getAttribute("aria-checked")) === "true";
  if (!checked) {
    await row.click();
    await page.waitForTimeout(800);
  }

  let noteResult = { status: "none" };
  if (note) {
    noteResult = await fillNote(page, popup, note);
  }

  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);

  if (!checked) return { status: "saved" };
  if (noteResult.status === "added") return { status: "note-added" };
  if (noteResult.status === "conflict") return { status: "note-conflict", reason: "existing note differs", current: noteResult.current };
  return { status: "already-saved" };
}
