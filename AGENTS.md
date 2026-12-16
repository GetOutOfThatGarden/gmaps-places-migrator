# AGENTS.md

Instructions for AI agents working with this repository. Read this before touching anything.

## What this project does

Migrates Google Maps saved lists, places and notes from one Google account to another:

- **Source of truth:** a Google Takeout export of the old account. Never automate or sign in to the old account.
- **Destination:** the new account, driven through a real Chrome instance over CDP.
- **Backbone:** `src/cli.js` with `plan`, `check`, `preflight`, `create-lists`, `import`, `export-failures`.

## Hard rules

1. **Never delete or close the old Google account.** Reviews, photos and originals live there and cannot be transferred.
2. **Never write into a shared or followed list.** Lists shared from another account are owned by that account. Run `preflight` and stop on any collision; the user must leave/unfollow those lists first (three-dot menu → *Leave list*, never *Delete list*).
3. **Pilot before bulk.** Import one list with `--limit 3`, ask the user to confirm the places and notes look right in the browser, then continue.
4. **Never commit Takeout data.** `data/`, `*.zip`, `*takeout*`, `progress.json`, `failed-places.csv` are gitignored. Keep it that way.
5. **Do not attempt to migrate reviews, photos, Timeline or Local Guide points.** Google forbids transferring contributions between accounts; re-posting reviews risks spam flags.
6. **Ask before any run longer than a few minutes.** Bulk runs take hours and touch the user's account.

## Standard workflow

1. Ask the user for Takeout exports of **both** accounts (old = source, new = baseline). In Takeout: *Deselect all* → select **Saved** and **Maps (your places)** → *.zip*. Extract to `data/old` and `data/new`.
2. `npm install`, then `node src/cli.js plan`. Show the user the summary (IMPORT/SAVED/NOTE/CNFL/LINK per list) and agree on scope.
3. Launch Chrome with a dedicated profile:
   `"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --remote-debugging-port=9222 --user-data-dir="$HOME/.gmaps-migration-chrome"`
   Ask the user to sign in to the **new** account and accept any consent screen. Never automate the Google login.
4. `node src/cli.js check` → confirms the CDP connection.
5. `node src/cli.js preflight` → hard gate against shared/followed list name collisions.
6. `node src/cli.js create-lists` → creates missing lists in the target account.
7. `node src/cli.js import --list "<List>" --limit 3` → pilot. Ask the user to verify in the browser.
8. `node src/cli.js import --skip-starred` (or in batches). Interruptions are safe: `progress.json` resumes per place.
9. `node src/cli.js export-failures` → give the user `failed-places.csv` for manual fixes.
10. Optional verification: ask for a fresh Takeout of the new account and run
    `node src/cli.js plan --new data/new-after`; compare the remaining IMPORT counts against the failure list.

## Interpreting output

- `plan` columns: `IMPORT` = will save, `SAVED` = already in the target, `NOTE` = saved but note missing, `CNFL` = existing note differs (left untouched), `LINK` = not a Google Maps place (skipped).
- `import` statuses: `saved`, `already-saved`, `note-added`, `note-conflict`, `note-missing` (place saved, note failed - retryable), `failed`, `skipped`.

## Known limits (do not "fix" these by force)

- Starred places cannot hold notes. Import their Takeout comments into a normal list instead (`--starred-list <name>`).
- Notes are only editable immediately after a place is saved. For places that already existed in the target, Google offers no note editor in the popup; leave them and report.
- Some entries are not saveable places (raw addresses, plus codes, regions, tour operators, deleted places). They fail with "save popup did not open" and belong in the manual-fix list.
- Duplicate list names are allowed by Google. Avoid creating them; merge by hand if they exist.

## Privacy

Takeout archives contain the user's saved places, notes and reviews. Keep them local, never paste their contents into the repository, issues or logs. `failed-places.csv` also contains personal data and is gitignored.
