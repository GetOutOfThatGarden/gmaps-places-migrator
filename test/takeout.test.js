import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseListCsv, parseStarredJson, listNameFromFile, loadTakeout } from "../src/lib/takeout.js";

const HEADER = "Title,Note,URL,Tags,Comment";

test("parses a list csv whose header is not the first line", () => {
  const csv = `A few spots to stealhcamp for free.\n${HEADER}\n"Camp A","near the river","https://www.google.com/maps/place/A","camping",""\n`;
  const places = parseListCsv(csv);
  assert.equal(places.length, 1);
  assert.equal(places[0].title, "Camp A");
  assert.equal(places[0].note, "near the river");
  assert.equal(places[0].url, "https://www.google.com/maps/place/A");
});

test("handles a BOM, quoted commas and a missing Note column", () => {
  const csv = `\uFEFFTitle,URL,Tags\n"Bar, Dublin",https://www.google.com/maps/place/Bar,"pub"\n`;
  const [place] = parseListCsv(csv);
  assert.equal(place.title, "Bar, Dublin");
  assert.equal(place.note, "");
  assert.equal(place.url, "https://www.google.com/maps/place/Bar");
});

test("skips rows without a url", () => {
  const csv = `${HEADER}\n"No url","",,"",""\n"Has url","n",https://example.com/x,,\n`;
  const places = parseListCsv(csv);
  assert.equal(places.length, 1);
  assert.equal(places[0].title, "Has url");
});

test("parses the current starred json schema", () => {
  const json = JSON.stringify({
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: {
          google_maps_url: "https://www.google.com/maps/place/X",
          Comment: "good",
          date: "2020",
        },
        geometry: { type: "Point", coordinates: [1, 2] },
      },
    ],
  });
  const [place] = parseStarredJson(json);
  assert.equal(place.url, "https://www.google.com/maps/place/X");
  assert.equal(place.note, "good");
});

test("parses the legacy starred json schema", () => {
  const json = JSON.stringify({
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: {
          "Google Maps URL": "https://www.google.com/maps/place/Y",
          Title: "Why",
          Comment: "legacy note",
        },
        geometry: { type: "Point", coordinates: [1, 2] },
      },
    ],
  });
  const [place] = parseStarredJson(json);
  assert.equal(place.url, "https://www.google.com/maps/place/Y");
  assert.equal(place.title, "Why");
  assert.equal(place.note, "legacy note");
});

test("strips a duplicate-name suffix from takeout file names", () => {
  assert.equal(listNameFromFile("Default list(1).csv"), "Default list");
  assert.equal(listNameFromFile("Want to go.csv"), "Want to go");
  assert.equal(listNameFromFile("cheapoldhouses.csv"), "cheapoldhouses");
});

test("loads a takeout directory, merging colliding list names", () => {
  const root = mkdtempSync(join(tmpdir(), "takeout-"));
  const saved = join(root, "Takeout", "Saved");
  const maps = join(root, "Takeout", "Maps (your places)");
  mkdirSync(saved, { recursive: true });
  mkdirSync(maps, { recursive: true });

  writeFileSync(join(saved, "Bars.csv"), `${HEADER}\n"Bar A","n1",https://www.google.com/maps/place/A,,\n`);
  writeFileSync(join(saved, "Default list.csv"), `${HEADER}\n"One","",https://www.google.com/maps/place/1,,\n`);
  writeFileSync(join(saved, "Default list(1).csv"), `${HEADER}\n"Two","",https://www.google.com/maps/place/2,,\n`);
  writeFileSync(
    join(maps, "Saved Places.json"),
    JSON.stringify({
      type: "FeatureCollection",
      features: [{ type: "Feature", properties: { google_maps_url: "https://www.google.com/maps/place/S" } }],
    })
  );

  const { lists, starred, collisions } = loadTakeout(root);
  assert.equal(lists.get("Bars").length, 1);
  assert.equal(lists.get("Default list").length, 2);
  assert.deepEqual(collisions, ["Default list"]);
  assert.equal(starred.length, 1);

  rmSync(root, { recursive: true, force: true });
});
