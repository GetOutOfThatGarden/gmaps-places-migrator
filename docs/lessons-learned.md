# Lessons learned

Everything here was discovered the hard way while migrating two real Google accounts with ~1,500 saved places across 36 lists, in December 2026.

## What Google does and doesn't allow

- There is no transfer, import or merge of Maps data between accounts. Takeout is export-only.
- Reviews, photos, Timeline, Home/Work labels and Local Guide points cannot be moved. Google's Local Guides terms say contributions "cannot be transferred between owned accounts". Re-posting reviews from another account risks spam flags.
- List sharing gives access, not ownership. The owner's account must stay alive for a shared list to exist.

## The two old approaches and why they failed

1. **Selenium scraper (2025):** read places from one signed-in account and re-saved them in the other. Brittle absolute XPaths, fixed sleeps, one hardcoded list, no resume, no dedupe. It also automated the source account, which is unnecessary.
2. **Puppeteer CLI (2026):** better, but Puppeteer 18 (2022), obfuscated CSS selectors, no checkpointing, and Google's automated-login block caused timeouts.

## The lessons

- **Never automate the source account.** Takeout already contains every list, place and note. Automation only needs the destination.
- **Shared lists poison name matching.** Lists shared from account A appear in B's Saved panel, owned by A. Takeout of B excludes them (only owned lists are exported), so a tool matching by name can silently write into A's list. Check the Saved panel's "Shared · N places" labels, leave those lists first, and gate the import on it.
- **Takeout filenames are sanitized.** `&` and `'` become `_`: `Stealth & Boondock camping` → `Stealth _ Boondock camping.csv`. That is why destination lists got odd names. Rename manually if desired.
- **UI names ≠ Takeout names.** `Default list.csv` is the list shown as *Saved places*; `Favourite places.csv` vs *Favorites*. Exact-name matching can create a duplicate list. Pilot one list and look.
- **Starred places have no note field.** Their Takeout `Comment` text can only be preserved by importing them into a normal list.
- **Google blocks automated logins.** Sign in manually in a real Chrome profile, then attach over CDP (`--remote-debugging-port=9222`). Never automate the login form.
- **The save popup is a `role="menu"`**, not a dialog, and list rows are `div[role="menuitemradio"][aria-checked]`. The row's inner text includes an icon glyph, so match by lines, not by anchored regex.
- **Saved state changes the button label**: `Save` → `Saved in <list>` → `Saved (N)`. Match with a prefix (`aria-label^="Save"`), and use the label change to verify a save actually stuck.
- **Save clicks can silently fail under load.** The menu re-renders and a click can be swallowed. Always verify after clicking, and re-run from a fresh Takeout diff rather than trusting the log.
- **Notes are only editable right after saving.** Reopening the popup of an already-saved place shows no note editor.
- **Never press Escape after typing a note.** It cancels the pending autosave. Blur to a neutral element and wait a few seconds instead.
- **List creation in the save popup is flaky.** The reliable flow is: Saved panel → *New list* (creates "Untitled list") → rename in the inline `input[maxlength="40"]` → *Done*.
- **Duplicate list names are allowed** by Google Maps, which makes name-based targeting ambiguous. Avoid creating duplicates; clean them up by hand.
- **Takeout is the verification oracle.** Panel counts are approximate (a place saved through two URLs counts once) and dropped pins are not exported at all. A fresh Takeout + `plan --new` is the only trustworthy diff.
- **The UI varies between loads.** The Saved rail item is sometimes a `button`, sometimes a plain `div`; always wait for it and keep fallbacks.
- **Batch and resume.** Hundreds of saves per session, with `progress.json` after each place, beat one heroic run.
