import { canonicalPlaceKey, isGoogleMapsPlaceUrl } from "./normalize.js";

/**
 * Collapse duplicate entries inside one list. Notes are merged because
 * the same place is often saved twice with complementary notes.
 */
export function mergePlaces(places) {
  const byKey = new Map();
  const conflicts = [];

  for (const place of places) {
    const key = canonicalPlaceKey(place.url) ?? `raw:${place.url}`;
    const existing = byKey.get(key);

    if (!existing) {
      byKey.set(key, { ...place, key });
      continue;
    }

    if (place.note && existing.note && place.note !== existing.note) {
      conflicts.push({
        key,
        title: place.title || existing.title,
        notes: [existing.note, place.note],
      });
      existing.note = `${existing.note} | ${place.note}`;
    } else if (place.note && !existing.note) {
      existing.note = place.note;
    }

    if (!existing.title && place.title) existing.title = place.title;
    if (!existing.tags && place.tags) existing.tags = place.tags;
    if (!existing.comment && place.comment) existing.comment = place.comment;
  }

  return { places: [...byKey.values()], conflicts };
}

/** Exact match first, then a unique case-insensitive match. */
export function resolveTargetList(sourceName, existingNames) {
  if (existingNames.includes(sourceName)) return sourceName;
  const lower = sourceName.toLowerCase();
  const matches = existingNames.filter((name) => name.toLowerCase() === lower);
  return matches.length === 1 ? matches[0] : null;
}

function indexByKey(places) {
  const map = new Map();
  for (const place of places) {
    const key = canonicalPlaceKey(place.url);
    if (key) map.set(key, place);
  }
  return map;
}

function classify(place, baselineByKey) {
  if (!isGoogleMapsPlaceUrl(place.url)) return "unsupported-link";
  const existing = baselineByKey.get(place.key);
  if (!existing) return "import";
  if (place.note && !existing.note) return "add-note";
  if (place.note && existing.note && place.note !== existing.note) return "note-conflict";
  return "already-saved";
}

function planGroup(places, baselinePlaces) {
  const baseline = indexByKey(baselinePlaces);
  const planned = places.map((place) => ({
    ...place,
    status: classify(place, baseline),
  }));

  const stats = {
    import: 0,
    "already-saved": 0,
    "add-note": 0,
    "note-conflict": 0,
    "unsupported-link": 0,
  };
  for (const place of planned) stats[place.status]++;

  return { places: planned, stats };
}

/**
 * Diff the source account (Takeout) against the target account baseline.
 * `old` and `current` are `{ lists: Map<name, Place[]>, starred: Place[] }`.
 */
export function buildPlan({ old, current }) {
  const targetNames = [...current.lists.keys()];

  const lists = [...old.lists.entries()].map(([name, places]) => {
    const { places: merged, conflicts } = mergePlaces(places);
    const targetList = resolveTargetList(name, targetNames);
    const baseline = targetList ? current.lists.get(targetList) : [];
    const { places: planned, stats } = planGroup(merged, baseline);

    return { name, targetList, places: planned, stats, mergeConflicts: conflicts };
  });

  const starredMerged = mergePlaces(old.starred);
  const starred = {
    targetList: "Starred places",
    ...planGroup(starredMerged.places, current.starred),
    mergeConflicts: starredMerged.conflicts,
  };

  return { lists, starred };
}
