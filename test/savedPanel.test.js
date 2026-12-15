import test from "node:test";
import assert from "node:assert/strict";
import { parseSavedPanel, sharedTargetCollisions } from "../src/lib/savedPanel.js";

const PANEL = `New list
Want to go
Shared · 839 places
Saved places
Private · 5 places
Bars to visit
Private · 4 places
Starred places
Private
Cool gafs
Shared · 1 place
Lists you saved
Want to go
By N H · 839 places`;

test("parses shared and private lists from the saved panel text", () => {
  const entries = parseSavedPanel(PANEL);
  assert.deepEqual(entries.slice(0, 4), [
    { name: "Want to go", visibility: "shared", count: 839 },
    { name: "Saved places", visibility: "private", count: 5 },
    { name: "Bars to visit", visibility: "private", count: 4 },
    { name: "Starred places", visibility: "private", count: null },
  ]);
  assert.equal(entries.find((entry) => entry.name === "Cool gafs").count, 1);
});

test("parses followed lists from the lists-you-saved section", () => {
  const entries = parseSavedPanel(PANEL);
  const followed = entries.filter((entry) => entry.visibility === "followed");
  assert.equal(followed.length, 1);
  assert.equal(followed[0].name, "Want to go");
  assert.equal(followed[0].count, 839);
});

test("flags target names that are shared or followed", () => {
  const entries = parseSavedPanel(PANEL);
  const collisions = sharedTargetCollisions(["Want to go", "Bars to visit", "Restaurants"], entries);
  assert.deepEqual(collisions, ["Want to go"]);
});
