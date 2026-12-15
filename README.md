# Google Maps Places Migrator

Moves saved lists, places and notes from one Google account to another using a Google Takeout export and Chrome automation.

It never signs in to the old account. Takeout is the source of truth; the automation only saves into the new account. It is idempotent (never unchecks an existing save) and resumable (`progress.json`).

**What cannot be moved:** reviews, photos, Local Guide points, Timeline and Home/Work labels. Google does not support transferring those between accounts.

## Requirements

- Node 20+
- Google Chrome
- Takeout exports from the accounts

## 1. Export from Google Takeout

At [takeout.google.com](https://takeout.google.com), signed in to the account:

1. **Deselect all**
2. Select **Saved** (Maps lists, with notes) and **Maps (your places)** (starred places, reviews)
3. **Next step** → *Send download link via email* → *Export once* → **.zip** → 2 GB
4. **Create export**, download the zip

Do it for the **old** account (required) and the **new** account (baseline for duplicate detection).

## 2. Put the data in place

Unzip each export so the layout is:

```
data/old/Takeout/Saved/*.csv
data/old/Takeout/Maps (your places)/Saved Places.json
data/new/Takeout/...
```

`data/` is gitignored. Zips are accepted with or without a `.zip` extension.

## 3. Prepare Chrome

Use a dedicated profile so your everyday Chrome can stay open:

```bash
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --remote-debugging-port=9222 \
  --user-data-dir="$HOME/.gmaps-migration-chrome"
```

In that window: sign in to the **new** account, open [maps.google.com](https://maps.google.com) and accept any consent screen once.

## 4. Run

```bash
npm install

# Summary: what would move, what already exists, what can't be moved
node src/cli.js plan

# Verify the Chrome connection
node src/cli.js check

# Gate: make sure no target list is a shared/followed list owned elsewhere
node src/cli.js preflight

# Create the target lists up front (import can also create them on demand)
node src/cli.js create-lists

# Pilot: a few places from one list
node src/cli.js import --list "Bars" --limit 3

# Full run (safe to interrupt; rerun to resume)
node src/cli.js import
```

`import` runs the preflight automatically and refuses to start while a list name collides with a shared or followed list (`--skip-preflight` bypasses it).

Useful options: `--dry-run`, `--list <name>`, `--limit <n>`, `--delay <ms>`, `--retries <n>`, `--create false`, `--progress <file>`, `--port <n>`.

Run `node src/cli.js --help` for everything.

## How duplicates are handled

- Places are deduped by stable Google place id (`!1s0x…:0x…` in the URL, `ftid=`, or normalized path + search query).
- Against the new account's Takeout baseline:
  - not saved yet → **import**
  - saved, no note on the new side → **add-note** (opens the place, fills the note, does not toggle the save)
  - saved with a different note → **note-conflict** (logged, left untouched)
  - saved with the same note → **already-saved** (skipped)
- Within one source list, duplicate entries are merged and their notes combined.
- The importer only clicks a list checkbox when it is unchecked, so an existing save can never be silently removed.

The final `plan` columns are: `IMPORT` (to save), `SAVED` (already there), `NOTE` (note to add), `CNFL` (note conflicts), `LINK` (not a Google Maps place, skipped).

## Caveats

- **Shared lists:** a list shared from the old account is owned by the old account. Before importing, leave/unfollow those lists in the new account (three-dot menu → *Leave list*; never *Delete list*, which can delete the owner's list). `preflight` lists every visible list as Shared/Private/Followed and blocks the import on collisions.
- Some saved entries are not places (Instagram posts, articles) → skipped as `LINK`.
- Notes are written right after a place is saved. If a place already exists in the target, Google's note editor is not available from the place popup, so its note is skipped (reported as `already-saved`); edit those few by hand from the list view.
- **Starred places cannot hold notes in Google Maps.** Starred Takeout comments are only preserved if those places are imported into a normal list instead (`--skip-starred` skips them entirely).
- Google may throttle heavy saving. The default delay is deliberately conservative; run in batches of a few hundred places.
- The Maps UI changes over time; selectors may need updating.
- **Keep the old account.** Don't delete it: reviews and originals live there.
