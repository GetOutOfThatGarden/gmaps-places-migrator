# How it works

```
Takeout old ──► parse ──► plan/dedupe ──► queue ──► Chrome (CDP) ──► new account
Takeout new ──► baseline ──┘                          ▲
                                             Saved panel / save menu
```

## 1. Reading Takeout

- **Lists** live in `Takeout/Saved/*.csv`, one file per list, with columns `Title,Note,URL,Tags,Comment`. Some files start with a free-text description before the header, so the parser finds the header line instead of assuming line 1. BOM and quoted commas are handled.
- **Starred places** live in `Takeout/Maps (your places)/Saved Places.json`, a GeoJSON file. Current exports use `google_maps_url` + `Comment`; older ones used `Google Maps URL` + `Title`. Both are supported.
- Two files can share a name (`Default list` and `Default list(1)`); they are merged and reported.

## 2. Place identity and dedupe

`canonicalPlaceKey` (src/lib/normalize.js) resolves, in order:

1. `!1s0x…:0x…` in the URL path data (stable Google feature id)
2. `ftid=0x…:0x…` (used by starred/search URLs)
3. normalized host + path (minus viewport) + search query

This makes the same place saved through different URLs collapse to one key, both inside a source list (notes merged) and against the target baseline.

## 3. Planning (src/lib/plan.js)

For every source list, `buildPlan` diffs the merged places against the matching target list from the new account's Takeout:

| Status | Meaning | Action |
|---|---|---|
| `import` | not in target | save it |
| `add-note` | in target, no note | fill the note |
| `already-saved` | in target with same/no note | skip |
| `note-conflict` | in target with a different note | leave untouched, report |
| `unsupported-link` | not a Google Maps place | skip |

## 4. Browser automation (src/browser/maps.js)

- Connects to a real Chrome over CDP (`chromium.connectOverCDP`), so the user's manual login is reused. No credentials are handled by the tool.
- Opens the place URL, clicks the Save button (`button[aria-label^="Save"]`), and targets the visible `role="menu"` containing `role="menuitemradio"` rows.
- Finds the row by comparing the row's text lines to the list name, checks `aria-checked`, and only clicks when unchecked. A save is only accepted if the button label changes to `Saved…`.
- Notes are written into `textarea[aria-label="Add note"]` right after saving, then committed by blurring and waiting - never by pressing Escape.
- Missing lists are created from the Saved panel: *New list* creates "Untitled list", which is renamed via `input[maxlength="40"]` and confirmed with *Done*.

## 5. Preflight and safety

`preflight` opens the Saved panel, parses every visible list as `Shared` / `Private` / `Followed` with its count, and refuses to import if a list we'd write to also exists as a shared or followed list (owned by another account). The import command runs this gate automatically.

## 6. Checkpointing

`progress.json` stores `done` and `failed` entries keyed by `list::placeKey`, written atomically after every place. Rerunning the import skips `done` entries and retries `failed` ones; `--ignore-progress` re-processes everything the current plan asks for.

## 7. Verification

The only authoritative check is a fresh Takeout of the new account diffed against the old one: `node src/cli.js plan --new data/new-after`. Panel counts are approximate, and starred dropped pins are not exported at all.
