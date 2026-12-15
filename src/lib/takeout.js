import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { parse } from "csv-parse/sync";

function findHeaderLine(lines) {
  return lines.findIndex((line) => {
    const clean = line.replace(/^\uFEFF/, "");
    return /(^|,)Title(,|$)/i.test(clean) && /(^|,)URL(,|$)/i.test(clean);
  });
}

/**
 * Google Takeout list CSVs are usually `Title,Note,URL,Tags,Comment`,
 * but some files start with a free-text list description before the
 * header, and older exports may lack the Note column entirely.
 */
export function parseListCsv(text) {
  const lines = text.split(/\r?\n/);
  const headerIndex = findHeaderLine(lines);
  if (headerIndex === -1) return [];

  const rows = parse(lines.slice(headerIndex).join("\n"), {
    columns: true,
    skip_empty_lines: true,
    bom: true,
    relax_column_count: true,
    trim: true,
  });

  return rows
    .map((row) => ({
      title: (row.Title ?? "").trim(),
      note: (row.Note ?? "").trim(),
      url: (row.URL ?? "").trim(),
      tags: (row.Tags ?? "").trim(),
      comment: (row.Comment ?? "").trim(),
    }))
    .filter((place) => place.url);
}

/**
 * `Saved Places.json` (starred) is GeoJSON. The current export uses
 * `google_maps_url` + `Comment`; older exports used `Google Maps URL` + `Title`.
 */
export function parseStarredJson(text) {
  const data = JSON.parse(text);
  const features = Array.isArray(data.features) ? data.features : [];

  return features
    .map((feature) => {
      const p = feature.properties ?? {};
      return {
        title: (p.Title ?? p.title ?? "").trim(),
        note: (p.Comment ?? p.comment ?? "").trim(),
        url: (p.google_maps_url ?? p["Google Maps URL"] ?? "").trim(),
      };
    })
    .filter((place) => place.url);
}

/**
 * `Default list(1).csv` is a second list that collided with an existing
 * name in the source account; the UI cannot tell them apart by name, so
 * we merge them and report the collision.
 */
export function listNameFromFile(fileName) {
  return fileName
    .replace(/\.csv$/i, "")
    .replace(/\(\d+\)$/, "")
    .trim();
}

/**
 * Read an extracted Takeout root:
 *   Takeout/Saved/*.csv                    -> lists (with notes)
 *   Takeout/Maps (your places)/Saved Places.json -> starred
 */
export function loadTakeout(rootDir) {
  const lists = new Map();
  const collisions = [];
  const savedDir = join(rootDir, "Takeout", "Saved");

  if (existsSync(savedDir)) {
    const files = readdirSync(savedDir).filter((file) => file.toLowerCase().endsWith(".csv"));
    for (const file of files) {
      const name = listNameFromFile(file);
      const places = parseListCsv(readFileSync(join(savedDir, file), "utf8"));
      if (lists.has(name)) collisions.push(name);
      lists.set(name, [...(lists.get(name) ?? []), ...places]);
    }
  }

  const starredPath = join(rootDir, "Takeout", "Maps (your places)", "Saved Places.json");
  const starred = existsSync(starredPath) ? parseStarredJson(readFileSync(starredPath, "utf8")) : [];

  return { lists, starred, collisions };
}
