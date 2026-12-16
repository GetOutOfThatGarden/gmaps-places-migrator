#!/usr/bin/env node
import { parseArgs } from "node:util";
import { loadTakeout } from "./lib/takeout.js";
import { buildPlan } from "./lib/plan.js";
import { writeFileSync } from "node:fs";
import { isDone, loadProgress, markDone, markFailed, progressKey, saveProgress } from "./lib/progress.js";
import { parseSavedPanel, sharedTargetCollisions } from "./lib/savedPanel.js";
import { connectToChrome, createListInPanel, openMapsTab, openSavedPanel, savePlaceToList } from "./browser/maps.js";

const HELP = `gmaps-places-migrator

Usage:
  node src/cli.js check [--port 9222]
  node src/cli.js plan [--old data/old] [--new data/new]
  node src/cli.js preflight [--port 9222]
  node src/cli.js create-lists [--list <name>] [--port 9222]
  node src/cli.js import [--old data/old] [--new data/new] [options]
  node src/cli.js export-failures [--out failed-places.csv]

Import options:
  --list <name>     Only process one source list (case-insensitive)
  --limit <n>       Stop after n places (useful for a pilot run)
  --dry-run         Print what would be done without opening Chrome
  --skip-preflight  Do not check for shared/followed list name collisions
  --skip-starred    Do not import starred places (they cannot hold notes)
  --starred-list <name>  Import starred places into this normal list instead of
                    "Starred places" (so their comments are preserved)
  --ignore-progress Re-process places even if the checkpoint says they are done
  --port <n>        Chrome remote debugging port (default 9222)
  --progress <f>    Checkpoint file (default progress.json)
  --retries <n>     Retries per place (default 2)
  --delay <ms>      Base delay between places (default 2500)
  --create <bool>   Create missing lists automatically (default true)
  --verbose         Print each place as it is processed
`;

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    old: { type: "string", default: "data/old" },
    new: { type: "string", default: "data/new" },
    list: { type: "string" },
    limit: { type: "string" },
    "dry-run": { type: "boolean", default: false },
    "skip-preflight": { type: "boolean", default: false },
    "skip-starred": { type: "boolean", default: false },
    "starred-list": { type: "string" },
    "ignore-progress": { type: "boolean", default: false },
    port: { type: "string", default: "9222" },
    progress: { type: "string", default: "progress.json" },
    retries: { type: "string", default: "2" },
    delay: { type: "string", default: "2500" },
    create: { type: "string", default: "true" },
    verbose: { type: "boolean", default: false },
    help: { type: "boolean", default: false },
  },
});

const REPO_URL = "https://github.com/GetOutOfThatGarden/gmaps-places-migrator";
const command = positionals[0] ?? "help";
const pad = (value, width) => String(value).padEnd(width).slice(0, width);
const truncate = (value, width) => (value.length > width ? `${value.slice(0, width - 1)}…` : value);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function loadPlan() {
  const oldData = loadTakeout(values.old);
  const currentData = loadTakeout(values.new);
  return { oldData, currentData, plan: buildPlan({ old: oldData, current: currentData }) };
}

function printPlan(plan) {
  console.log(
    `${pad("LIST", 30)}${pad("TARGET", 24)}${pad("IMPORT", 8)}${pad("SAVED", 7)}${pad("NOTE", 6)}${pad("CNFL", 6)}${pad("LINK", 6)}`
  );
  console.log("─".repeat(87));

  const totals = { import: 0, "already-saved": 0, "add-note": 0, "note-conflict": 0, "unsupported-link": 0 };
  for (const list of plan.lists) {
    for (const key of Object.keys(totals)) totals[key] += list.stats[key];
    console.log(
      `${pad(list.name, 30)}${pad(list.targetList ?? "(create)", 24)}${pad(list.stats.import, 8)}${pad(list.stats["already-saved"], 7)}${pad(list.stats["add-note"], 6)}${pad(list.stats["note-conflict"], 6)}${pad(list.stats["unsupported-link"], 6)}`
    );
  }

  console.log("─".repeat(87));
  console.log(
    `${pad("TOTAL", 54)}${pad(totals.import, 8)}${pad(totals["already-saved"], 7)}${pad(totals["add-note"], 6)}${pad(totals["note-conflict"], 6)}${pad(totals["unsupported-link"], 6)}`
  );

  const starred = plan.starred;
  console.log(
    `\nStarred places → ${starred.targetList}: import ${starred.stats.import}, already saved ${starred.stats["already-saved"]}, add note ${starred.stats["add-note"]}, conflicts ${starred.stats["note-conflict"]}, links ${starred.stats["unsupported-link"]}`
  );

  const collisions = plan.lists.filter((list) => list.mergeConflicts.length);
  if (collisions.length) {
    console.log("\nMerged duplicate notes inside a list:");
    for (const list of collisions) {
      for (const conflict of list.mergeConflicts.slice(0, 3)) {
        console.log(`  ${list.name}: ${truncate(conflict.title || conflict.key, 40)} (${conflict.notes.length} notes)`);
      }
    }
  }
}

async function runCheck() {
  const browser = await connectToChrome(Number(values.port));
  const version = browser.version();
  const contexts = browser.contexts();
  const pages = contexts.flatMap((context) => context.pages());
  console.log(`Connected to Chrome ${version} on port ${values.port}`);
  console.log(`Contexts: ${contexts.length}, tabs: ${pages.length}`);
  for (const page of pages.slice(0, 10)) console.log(`  - ${page.url()}`);
  await browser.close();
}

function migrationListNames(plan) {
  const names = new Set([values["starred-list"] ?? "Starred places"]);
  for (const list of plan.lists) {
    names.add(list.name);
    if (list.targetList) names.add(list.targetList);
  }
  return [...names];
}

/** Hard gate: refuse to import while a target name is a shared/followed list. */
async function runPreflight(plan) {
  const names = migrationListNames(plan);

  const browser = await connectToChrome(Number(values.port));
  let text;
  try {
    const page = await openMapsTab(browser);
    try {
      text = await openSavedPanel(page);
    } finally {
      await page.close();
    }
  } finally {
    await browser.close();
  }

  const entries = parseSavedPanel(text);
  const collisions = sharedTargetCollisions(names, entries);

  if (!entries.length) {
    throw new Error("could not read any list from the Saved panel - refusing to import unverified");
  }

  console.log("Lists visible in the target account:");
  for (const entry of entries) {
    const count = entry.count === null ? "" : ` (${entry.count})`;
    console.log(`  ${pad(entry.visibility, 9)} ${entry.name}${count}`);
  }

  if (collisions.length) {
    console.log("\n⚠ These names are also SHARED or FOLLOWED lists:");
    for (const name of collisions) console.log(`  - ${name}`);
    console.log("\nLeave/unfollow them first (three-dot menu → Leave list) so the");
    console.log("importer cannot write into another account's list. Nothing was imported.");
  } else {
    console.log("\nOK: no shared or followed list collides with a list we are importing.");
  }

  return { entries, collisions };
}

function csvCell(value) {
  const text = String(value ?? "");
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

async function runExportFailures() {
  const { plan } = loadPlan();
  const progress = loadProgress(values.progress);
  const rows = [];

  const collect = (listName, places) => {
    for (const place of places) {
      const failed = progress.failed[progressKey(listName, place.key)];
      if (!failed) continue;
      rows.push({ list: listName, title: place.title, url: place.url, note: place.note, reason: failed.reason });
    }
  };

  for (const list of plan.lists) collect(list.name, list.places);
  collect("Starred places", plan.starred.places);

  const file = values.out ?? "failed-places.csv";
  const header = "list,title,url,note,reason\n";
  writeFileSync(
    file,
    header + rows.map((row) => [row.list, row.title, row.url, row.note, row.reason].map(csvCell).join(",")).join("\n") + "\n"
  );

  const byReason = {};
  for (const row of rows) byReason[row.reason] = (byReason[row.reason] ?? 0) + 1;
  console.log(`Wrote ${rows.length} failed places to ${file}`);
  for (const [reason, count] of Object.entries(byReason)) console.log(`  ${count} × ${reason}`);
}

async function runCreateLists() {
  const { plan, currentData } = loadPlan();
  let missing = plan.lists.filter((list) => !list.targetList).map((list) => list.name);
  if (values.list) {
    const wanted = values.list.toLowerCase();
    missing = missing.filter((name) => name.toLowerCase() === wanted);
  }

  if (values["starred-list"]) {
    const wanted = values["starred-list"];
    const exists = [...currentData.lists.keys()].some((name) => name.toLowerCase() === wanted.toLowerCase());
    const queued = missing.some((name) => name.toLowerCase() === wanted.toLowerCase());
    if (!exists && !queued) missing.push(wanted);
  }

  if (!missing.length) {
    console.log("All lists already exist in the target account.");
    return;
  }

  console.log(`Creating ${missing.length} list(s) in the target account...`);
  const browser = await connectToChrome(Number(values.port));
  const page = await openMapsTab(browser);
  try {
    await openSavedPanel(page);
    for (const name of missing) {
      await createListInPanel(page, name);
      const found = await page.getByText(name, { exact: true }).count();
      console.log(`${found ? "created " : "UNVERIFIED"} ${name}`);
    }
  } finally {
    await page.close();
    await browser.close();
  }
}

async function runImport() {
  const { plan } = loadPlan();
  printPlan(plan);

  const limit = values.limit ? Number(values.limit) : Infinity;
  const retries = Number(values.retries);
  const delay = Number(values.delay);
  const createList = values.create !== "false";

  const queue = [];
  for (const list of plan.lists) {
    if (values.list && list.name.toLowerCase() !== values.list.toLowerCase()) continue;
    const target = list.targetList ?? list.name;
    for (const place of list.places) {
      if (place.status === "import" || place.status === "add-note") {
        queue.push({ listName: list.name, targetList: target, place });
      }
    }
  }
  if (!values["skip-starred"]) {
    const starredTarget = values["starred-list"] ?? "Starred places";
    for (const place of plan.starred.places) {
      const wanted = values["starred-list"]
        ? true
        : place.status === "import" || place.status === "add-note";
      if (wanted) {
        queue.push({ listName: starredTarget, targetList: starredTarget, place });
      }
    }
  }

  const progress = loadProgress(values.progress);
  const todo = queue.filter(
    (item) => values["ignore-progress"] || !isDone(progress, item.listName, item.place.key)
  );
  console.log(`\nPlaces to process: ${todo.length} (already done: ${queue.length - todo.length})\n`);

  if (values["dry-run"]) {
    const shown = Math.min(limit, 10);
    for (const item of todo.slice(0, shown)) {
      console.log(`would import: ${truncate(item.place.title || item.place.url, 60)} → ${item.targetList}`);
    }
    if (todo.length > shown) console.log(`... and ${todo.length - shown} more`);
    return;
  }

  if (!todo.length) return;

  if (!values["skip-preflight"]) {
    const { collisions } = await runPreflight(plan);
    if (collisions.length) {
      process.exitCode = 1;
      return;
    }
    console.log("");
  }

  const browser = await connectToChrome(Number(values.port));
  const page = await openMapsTab(browser);

  let processed = 0;
  const counts = {};

  try {
    for (const item of todo) {
      if (processed >= limit) break;

      const { listName, targetList, place } = item;
      const label = truncate(place.title || place.url, 45);
      let result = { status: "failed", reason: "no attempt" };

      for (let attempt = 0; attempt <= retries; attempt++) {
        try {
          result = await savePlaceToList(page, {
            url: place.url,
            listName: targetList,
            note: place.note,
            createList,
          });
        } catch (error) {
          result = { status: "failed", reason: error.message.split("\n")[0] };
        }
        if (result.status !== "failed") break;
        await sleep(2000 * (attempt + 1));
      }

      if (["failed", "skipped", "note-missing"].includes(result.status)) {
        markFailed(progress, listName, place.key, result.reason ?? result.status);
      } else {
        markDone(progress, listName, place.key, result.status);
      }
      saveProgress(values.progress, progress);

      processed++;
      counts[result.status] = (counts[result.status] ?? 0) + 1;
      const suffix = result.reason ? ` (${truncate(result.reason, 60)})` : "";
      console.log(`[${processed}/${Math.min(todo.length, limit)}] ${pad(targetList, 24)} ${pad(result.status, 14)} ${label}${suffix}`);

      if (values.verbose && result.current) console.log(`    existing note: ${truncate(result.current, 80)}`);
      await sleep(delay + Math.floor(Math.random() * 1000));
    }
  } finally {
    await page.close();
    await browser.close();
  }

  console.log("\nSummary:");
  for (const [status, count] of Object.entries(counts)) console.log(`  ${pad(status, 16)} ${count}`);
  console.log(`\nCheckpoint: ${values.progress} (rerun to resume)`);

  if (processed > 0) {
    console.log("\nThanks for using gmaps-places-migrator.");
    console.log("If it saved you time, a ⭐ on the repo or a small donation keeps it maintained:");
    console.log(`  ${REPO_URL}`);
  }
}

async function main() {
  if (values.help || command === "help") {
    console.log(HELP);
  } else if (command === "check") {
    await runCheck();
  } else if (command === "plan") {
    printPlan(loadPlan().plan);
  } else if (command === "preflight") {
    await runPreflight(loadPlan().plan);
  } else if (command === "create-lists") {
    await runCreateLists();
  } else if (command === "export-failures") {
    await runExportFailures();
  } else if (command === "import") {
    await runImport();
  } else {
    console.error(`Unknown command: ${command}\n`);
    console.log(HELP);
    process.exitCode = 1;
  }
}

try {
  await main();
} catch (error) {
  console.error(`\nError: ${error.message.split("\n")[0]}`);
  if (/ECONNREFUSED|connect|context/i.test(error.message)) {
    console.error(
      `Could not reach Chrome on port ${values.port}. Start it with:\n` +
        `  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --remote-debugging-port=${values.port} --user-data-dir="$HOME/.gmaps-migration-chrome"\n` +
        `and log in to the target Google account in that window. See README.md.`
    );
  }
  process.exitCode = 1;
}
