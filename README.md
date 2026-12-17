# gmaps-places-migrator

Move your Google Maps saved lists, places and notes from one Google account to another.

Google offers no transfer, import or merge for Maps data. This tool takes a Google Takeout export of the old account and re-saves everything into the new one through a real Chrome window: every list, every place, and the notes you wrote on them. It never signs in to the old account, it never removes an existing save, and it resumes where it stopped.

**If this helps you, [star the repository](https://github.com/GetOutOfThatGarden/gmaps-places-migrator) - it helps other people find it.**

## What moves and what doesn't

| Data | Moves? | Notes |
|---|---|---|
| Saved lists and their places | ✅ | Re-saved into lists owned by the new account |
| Notes / descriptions on each place | ✅ | Written to the new list entry |
| Starred places | ✅ | As places; their Takeout comments only survive if imported into a normal list (`--starred-list`) |
| List icons / emojis | ❌ | Takeout doesn't export them; set them again manually |
| Reviews and photos | ❌ | Google does not allow transferring contributions between accounts; re-posting can be flagged as spam |
| Timeline, Home/Work labels, Local Guide points | ❌ | Bound to the account |

**Not for moving reviews:** if you're a Local Guide hoping to transfer reviews, photos or points, this tool can't help - Google doesn't allow contributions to move between accounts. It only migrates saved lists, places and notes.

### Starred places are special

- **The Starred list has no note field.** Comments attached to starred places in Takeout cannot move with them. Import them into a normal list instead (`--starred-list "Starred (imported)"`), where notes work.
- **Takeout does not export dropped pins** (coordinate-only stars), so a fresh Takeout diff will report starred places as "missing" even when they are still saved. Check in the Maps UI before assuming one is lost.
- **Repeated stars collapse.** The same place starred many times over the years is one entry after dedupe.
- Starred entries are saved as ordinary places; Google offers no bulk transfer for them either.

## Requirements

- Node.js 20+
- Google Chrome
- Google Takeout exports from both accounts

## Quickstart

### 1. Export your data

At [takeout.google.com](https://takeout.google.com), signed in to the account:

1. **Deselect all**
2. Select **Saved** (Maps lists, with notes) and **Maps (your places)** (starred places, reviews)
3. **Next step** → *Send download link via email* → *Export once* → **.zip** → 2 GB
4. **Create export**, then download it from the email

Do this for the **old** account (required) and the **new** account (used as a baseline to avoid duplicates).

### 2. Put the exports in place

Unzip each export so the layout is:

```
data/old/Takeout/Saved/*.csv
data/old/Takeout/Maps (your places)/Saved Places.json
data/new/Takeout/...
```

`data/` is gitignored - never commit it.

### 3. Prepare Chrome

Use a dedicated profile so your everyday Chrome can stay open:

```bash
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --remote-debugging-port=9222 \
  --user-data-dir="$HOME/.gmaps-migration-chrome"
```

In that window, sign in to the **new** account, open [maps.google.com](https://maps.google.com) and accept any consent screen once. Keep this window open while importing.

### 4. Run

```bash
npm install

# Summary: what would move, what already exists, what can't be moved
node src/cli.js plan

# Verify the Chrome connection
node src/cli.js check

# Gate: refuse to run while a target name is a shared/followed list
node src/cli.js preflight

# Create the destination lists up front
node src/cli.js create-lists

# Pilot on a few places, check them in the browser
node src/cli.js import --list "Bars to visit" --limit 3

# Full run - safe to interrupt, rerun to resume
node src/cli.js import --skip-starred
```

## Commands

| Command | Purpose |
|---|---|
| `plan` | Offline diff of old vs new account (`IMPORT`, `SAVED`, `NOTE`, `CNFL`, `LINK` per list) |
| `check` | Confirm Chrome is reachable over CDP |
| `preflight` | Hard gate: block if a target name is also a shared/followed list |
| `create-lists` | Create missing lists in the target account |
| `import` | Save places, notes and lists into the target account |
| `export-failures` | Write `failed-places.csv` for manual review |

Import options include `--list <name>`, `--limit <n>`, `--dry-run`, `--skip-starred`, `--starred-list <name>`, `--ignore-progress`, `--delay <ms>`, `--retries <n>`, `--progress <file>` and `--port <n>`. See `node src/cli.js --help`.

## How duplicates are handled

- Entries are deduped by stable Google place id (`!1s0x…:0x…` in the URL, `ftid=`, or normalized path + search query).
- Compared with the new account's Takeout baseline:
  - not saved yet → **import**
  - saved with no note → **add note** (never toggles the save off)
  - saved with a different note → **note conflict**, left untouched and logged
  - saved with the same note → **already saved**, skipped
- Duplicate entries inside one list are merged and their notes combined.
- The importer only clicks a list checkbox when it is unchecked, so an existing save can never be removed by accident.

## Safety notes

- **Do this before closing the old account, and keep it.** Reviews and originals live there.
- **Leave shared lists first.** A list shared from another account is owned by that account. `preflight` blocks the run if a name collides; leave or unfollow those lists (three-dot menu → *Leave list*, never *Delete list*).
- Long runs can be interrupted at any time; `progress.json` resumes per place.
- Google may throttle heavy saving; defaults are deliberately slow.
- The Maps UI changes over time, so selectors may need updating.
- Some entries are not saveable places (raw addresses, plus codes, regions, tour operators, deleted places). They end up in `failed-places.csv`.

## Hand it to your AI agent

This repo is written to be handed off:

- [`AGENTS.md`](AGENTS.md) - rules and workflow for coding agents
- [`skills/gmaps-places-migrator/SKILL.md`](skills/gmaps-places-migrator/SKILL.md) - an agent skill for running the migration

## Troubleshooting

Common symptoms and fixes: [`docs/troubleshooting.md`](docs/troubleshooting.md). The full history of what broke and why: [`docs/lessons-learned.md`](docs/lessons-learned.md).

## Sponsor this project

This took weeks of engineering across several rewrites - mostly spent fighting Google Maps' ever-changing interface so you don't have to. It moved 1,500+ saved places, lists and notes where Google offers no transfer at all.

If it saved you a weekend of clicking (or rescued your lists before you closed an old account), sponsorship keeps it maintained:

- [GitHub Sponsors](https://github.com/sponsors/GetOutOfThatGarden)

It's MIT-licensed and free to use either way. Thanks for your help.

## Credits

- The original idea and early script: [benjibee's gist](https://gist.github.com/benjibee/37e0031a8aa7a25e9814a01bdb03217c)
- The first CLI version of this approach: [robinnorth/google-migration-utils](https://github.com/robinnorth/google-migration-utils) (MIT)

## License

[MIT](LICENSE)
