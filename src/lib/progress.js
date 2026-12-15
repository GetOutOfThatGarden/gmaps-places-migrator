import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";

export function progressKey(listName, placeKey) {
  return `${listName}::${placeKey}`;
}

export function loadProgress(file) {
  if (!existsSync(file)) return { done: {}, failed: {} };
  const parsed = JSON.parse(readFileSync(file, "utf8"));
  return { done: parsed.done ?? {}, failed: parsed.failed ?? {} };
}

/** Write via a temp file + rename so a crash never corrupts the checkpoint. */
export function saveProgress(file, progress) {
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, JSON.stringify(progress, null, 2));
  renameSync(tmp, file);
}

export function markDone(progress, listName, placeKey, status = "saved") {
  progress.done[progressKey(listName, placeKey)] = { status, at: new Date().toISOString() };
  delete progress.failed[progressKey(listName, placeKey)];
}

export function markFailed(progress, listName, placeKey, reason) {
  progress.failed[progressKey(listName, placeKey)] = { reason, at: new Date().toISOString() };
}

export function isDone(progress, listName, placeKey) {
  return Boolean(progress.done[progressKey(listName, placeKey)]);
}
