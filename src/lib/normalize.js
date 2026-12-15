const PLACE_ID_RE = /!1s(0x[0-9a-f]+:0x[0-9a-f]+)/i;
const FTID_RE = /[?&]ftid=(0x[0-9a-f]+:0x[0-9a-f]+)/i;

/**
 * Stable identity for a saved entry.
 * Google Maps URLs embed a stable feature id in the `data` param
 * (`!1s0x...:0x...`); when present it wins because the rest of the URL
 * (viewport, zoom, language) varies between saves of the same place.
 */
export function canonicalPlaceKey(url) {
  if (!url || !url.trim()) return null;

  const trimmed = url.trim();
  const idMatch = trimmed.match(PLACE_ID_RE) ?? trimmed.match(FTID_RE);
  if (idMatch) return `pid:${idMatch[1].toLowerCase()}`;

  try {
    const parsed = new URL(trimmed);
    const path = parsed.pathname
      .replace(/\/+$/, "")
      .replace(/\/@[^/]+$/, "");
    const query = parsed.searchParams.get("query") ?? parsed.searchParams.get("q");
    const suffix = query ? `?${query.toLowerCase()}` : "";
    return `url:${parsed.hostname.toLowerCase()}${path.toLowerCase()}${suffix}`;
  } catch {
    return `raw:${trimmed.toLowerCase()}`;
  }
}

export function isGoogleMapsPlaceUrl(url) {
  if (!url || !url.trim()) return false;
  try {
    const parsed = new URL(url.trim());
    const host = parsed.hostname.toLowerCase();
    if (host === "maps.app.goo.gl") return true;
    if (!/(^|\.)google\.[a-z.]+$/.test(host)) return false;
    return parsed.pathname.startsWith("/maps") || /^maps\.google\./.test(host);
  } catch {
    return false;
  }
}
