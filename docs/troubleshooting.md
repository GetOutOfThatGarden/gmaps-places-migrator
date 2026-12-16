# Troubleshooting

## Setup and data

**`Takeout/Saved` is missing**
You selected the wrong Takeout product. Re-export and tick **Saved** (and **Maps (your places)** for starred places).

**`plan` shows lists I don't recognize, or `(create)` for a list that exists**
Takeout filenames are sanitized and don't always match the UI name (`Default list.csv` = *Saved places*, `Favourite places.csv` = *Favorites*). Match by hand or pilot with `--list`.

**`plan` says a list is missing but I can see it in Maps**
It is probably a **shared** list. Takeout doesn't export shared lists, so the tool can't see them as owned by you. Leave/unfollow them first (`preflight` will flag collisions).

## Chrome and CDP

**`ECONNREFUSED 127.0.0.1:9222`**
Chrome isn't running with remote debugging. Relaunch:
`"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --remote-debugging-port=9222 --user-data-dir="$HOME/.gmaps-migration-chrome"`
If another Chrome already uses that profile, close it first.

**"This browser or app may not be secure"**
You're trying to automate the Google login. Don't. Sign in manually in the debugging Chrome window.

**`check` connects to the wrong Chrome / the wrong account**
The profile matters. Always pass `--user-data-dir` (a dedicated folder) and confirm the logged-in account in the Maps avatar menu.

**Google consent screen**
`preflight` / `import` stop with a consent error. Accept the consent once in the Chrome window, then rerun.

## During import

**"save popup did not open"**
The place page has no save menu: dead/renamed place, raw address, plus code, region or a tour/rental listing. Not fixable automatically - take it from `failed-places.csv`.

**A place says `saved` but isn't in the account**
Older versions didn't verify the click. Current versions check that the Save button label changed to `Saved…` and retry. If a fresh Takeout still shows it missing, run again with `--ignore-progress`.

**Note missing (`note-missing`)**
Notes are only editable immediately after saving. Starred places have no note field at all; already-saved places offer no editor in the popup. Use `--starred-list` for starred comments, the rest is manual from the list view.

**Notes disappear after typing**
You pressed Escape (or closed the popup too fast). Escape cancels the autosave. Let the tool blur and wait instead.

**Two lists with the same name**
Google allows duplicates. Delete or merge the empty one in the Saved panel; name-based matching is ambiguous otherwise.

**Import crawls or fails in batches**
Google throttles. Raise `--delay`, run in batches, and resume later - `progress.json` makes that safe.

## Verification

**Panel counts don't match the Takeout diff**
Panel counts are approximate: the same place saved through two URLs counts once, and dropped pins aren't exported. Trust the Takeout diff (`plan --new <fresh export>`).

**Starred places show as missing in a fresh Takeout**
Coordinate/dropped-pin starred entries are not exported by Takeout even though they are starred. They are usually already saved.
