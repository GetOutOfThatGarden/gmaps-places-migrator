import test from "node:test";
import assert from "node:assert/strict";
import { mergePlaces, resolveTargetList, buildPlan } from "../src/lib/plan.js";
import { isGoogleMapsPlaceUrl } from "../src/lib/normalize.js";

const place = (url, note = "", title = "") => ({
  url,
  note,
  title,
  tags: "",
  comment: "",
});

test("identifies google maps urls, including short links", () => {
  assert.equal(isGoogleMapsPlaceUrl("https://www.google.com/maps/place/A"), true);
  assert.equal(isGoogleMapsPlaceUrl("https://maps.app.goo.gl/abc123"), true);
  assert.equal(isGoogleMapsPlaceUrl("http://maps.google.com/?q=Amsterdam&ftid=0x1:0x2"), true);
  assert.equal(isGoogleMapsPlaceUrl("https://www.instagram.com/p/abc"), false);
  assert.equal(isGoogleMapsPlaceUrl(""), false);
});

test("merges duplicate places within a list and combines their notes", () => {
  const { places, conflicts } = mergePlaces([
    place("https://www.google.com/maps/place/A", "first"),
    place("https://www.google.com/maps/place/A/@1,2,10z", "second"),
  ]);
  assert.equal(places.length, 1);
  assert.equal(places[0].note, "first | second");
  assert.equal(conflicts.length, 1);
});

test("keeps the non-empty note when a duplicate has none", () => {
  const { places, conflicts } = mergePlaces([
    place("https://www.google.com/maps/place/A"),
    place("https://www.google.com/maps/place/A", "kept"),
  ]);
  assert.equal(places[0].note, "kept");
  assert.equal(conflicts.length, 0);
});

test("resolves existing list names case-insensitively when unique", () => {
  const names = ["Want to go", "Bars to visit"];
  assert.equal(resolveTargetList("want to go", names), "Want to go");
  assert.equal(resolveTargetList("Coffee shops", names), null);
});

test("classifies places against the target account baseline", () => {
  const oldLists = new Map([
    [
      "Bars",
      [
        place("https://www.google.com/maps/place/A", "old note"),
        place("https://www.google.com/maps/place/B", "fill me"),
        place("https://www.google.com/maps/place/C", "same"),
        place("https://www.google.com/maps/place/D", "new"),
      ],
    ],
  ]);
  const newLists = new Map([
    [
      "Bars",
      [
        place("https://www.google.com/maps/place/A", "different"),
        place("https://www.google.com/maps/place/B"),
        place("https://www.google.com/maps/place/C", "same"),
      ],
    ],
  ]);

  const plan = buildPlan({
    old: { lists: oldLists, starred: [] },
    current: { lists: newLists, starred: [] },
  });

  const statuses = plan.lists[0].places.map((p) => p.status);
  assert.deepEqual(statuses, ["note-conflict", "add-note", "already-saved", "import"]);
  assert.equal(plan.lists[0].targetList, "Bars");
});

test("marks lists that do not exist in the target account and flags unsupported links", () => {
  const oldLists = new Map([
    ["Coffee shops", [place("https://www.instagram.com/p/abc"), place("https://www.google.com/maps/place/A")]],
  ]);

  const plan = buildPlan({
    old: { lists: oldLists, starred: [] },
    current: { lists: new Map(), starred: [] },
  });

  assert.equal(plan.lists[0].targetList, null);
  const statuses = plan.lists[0].places.map((p) => p.status);
  assert.deepEqual(statuses, ["unsupported-link", "import"]);
});
