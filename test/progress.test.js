import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { progressKey, loadProgress, saveProgress, markDone, isDone, markFailed } from "../src/lib/progress.js";

test("the same place in two lists has two independent keys", () => {
  assert.notEqual(progressKey("Bars", "pid:abc"), progressKey("Coffee shops", "pid:abc"));
});

test("progress round-trips through disk", () => {
  const dir = mkdtempSync(join(tmpdir(), "progress-"));
  const file = join(dir, "progress.json");

  const progress = loadProgress(file);
  assert.equal(isDone(progress, "Bars", "pid:abc"), false);

  markDone(progress, "Bars", "pid:abc");
  saveProgress(file, progress);

  const reloaded = loadProgress(file);
  assert.equal(isDone(reloaded, "Bars", "pid:abc"), true);
  assert.equal(isDone(reloaded, "Coffee shops", "pid:abc"), false);

  rmSync(dir, { recursive: true, force: true });
});

test("failed places keep their reason and are not marked done", () => {
  const progress = loadProgress("/nonexistent/progress.json");
  markFailed(progress, "Bars", "pid:xyz", "save button missing");
  assert.equal(isDone(progress, "Bars", "pid:xyz"), false);
  assert.equal(progress.failed[progressKey("Bars", "pid:xyz")].reason, "save button missing");
});
