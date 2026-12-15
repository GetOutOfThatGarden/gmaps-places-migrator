const VISIBILITY_RE = /^(Shared|Private)(?:\s*·\s*(\d+)\s*places?)?$/i;
const FOLLOWED_RE = /^By .+\s*·\s*(\d+)\s*places?$/i;

/**
 * Parse the text of the Google Maps "Saved" panel. The panel renders each
 * list as a name line followed by e.g. "Shared · 839 places", "Private · 5
 * places" or just "Private"; followed lists show "By <owner> · N places".
 */
export function parseSavedPanel(text) {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const entries = [];
  for (let i = 1; i < lines.length; i++) {
    const visibility = lines[i].match(VISIBILITY_RE);
    if (visibility) {
      entries.push({
        name: lines[i - 1],
        visibility: visibility[1].toLowerCase(),
        count: visibility[2] ? Number(visibility[2]) : null,
      });
      continue;
    }

    const followed = lines[i].match(FOLLOWED_RE);
    if (followed) {
      entries.push({ name: lines[i - 1], visibility: "followed", count: Number(followed[1]) });
    }
  }

  return entries;
}

/**
 * Target list names that also exist as a shared or followed list. Importing
 * into those would write into another account's list.
 */
export function sharedTargetCollisions(targetNames, entries) {
  const nonPrivate = new Set(
    entries.filter((entry) => entry.visibility !== "private").map((entry) => entry.name.toLowerCase())
  );
  return targetNames.filter((name) => nonPrivate.has(name.toLowerCase()));
}
