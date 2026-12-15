import test from "node:test";
import assert from "node:assert/strict";
import { canonicalPlaceKey } from "../src/lib/normalize.js";

test("same place with different viewport zooms shares a key (place id wins)", () => {
  const a =
    "https://www.google.com/maps/place/Foo/@1,2,15z/data=!4m6!3m5!1s0x89c25a:0xdeadbeef!8m2!3d1!4d2?hl=en";
  const b =
    "https://www.google.com/maps/place/Foo/@1.5,2.5,17z/data=!4m6!3m5!1s0x89c25a:0xdeadbeef!8m2!3d1!4d2";
  assert.equal(canonicalPlaceKey(a), canonicalPlaceKey(b));
});

test("urls without a place id fall back to host and path, ignoring query and viewport", () => {
  const a = "https://www.google.com/maps/place/Bar/?hl=en";
  const b = "https://www.google.com/maps/place/Bar/@1,2,15z";
  assert.equal(canonicalPlaceKey(a), canonicalPlaceKey(b));
});

test("non-maps links are keyed by their own normalized url", () => {
  const a = "https://www.instagram.com/p/abc/?utm_source=x";
  const b = "https://www.instagram.com/p/abc/";
  assert.equal(canonicalPlaceKey(a), canonicalPlaceKey(b));
});

test("uses ftid from the query string as a stable id", () => {
  const a = "http://maps.google.com/?q=Zandpad+5&ftid=0x47c609e5c37eb41b:0x879f95e2bb4846c8";
  const b = "http://maps.google.com/?q=A+different+label&ftid=0x47c609e5c37eb41b:0x879f95e2bb4846c8";
  const c = "http://maps.google.com/?q=Westhoofdduinpad&ftid=0x47c4f994be65082d:0x2d2f8eb8c7d0210e";
  assert.equal(canonicalPlaceKey(a), canonicalPlaceKey(b));
  assert.notEqual(canonicalPlaceKey(a), canonicalPlaceKey(c));
});

test("keeps the search query when there is no stable id", () => {
  const a = "https://www.google.com/maps/search/?api=1&query=Park";
  const b = "https://www.google.com/maps/search/?api=1&query=Museum";
  assert.notEqual(canonicalPlaceKey(a), canonicalPlaceKey(b));
});

test("empty or missing urls have no key", () => {
  assert.equal(canonicalPlaceKey(""), null);
  assert.equal(canonicalPlaceKey("   "), null);
  assert.equal(canonicalPlaceKey(undefined), null);
});
