import LZString from 'lz-string';
import type { Deck } from './types';

// The hash prefix that marks a URL as a read-only viewer link.
export const VIEW_PREFIX = '#/view/';

// Compress the whole deck JSON into a URL-safe string for the hash payload.
export function encodeDeck(deck: Deck): string {
  return LZString.compressToEncodedURIComponent(JSON.stringify(deck));
}

// Inverse of encodeDeck. Tolerates arbitrary attacker-supplied input: returns
// null on decompress failure, JSON parse failure, or a missing columns array
// (mirrors the import-validation guard in Toolbar.importJson / store.migrate).
export function decodeDeck(s: string): Deck | null {
  try {
    const json = LZString.decompressFromEncodedURIComponent(s);
    if (!json) return null;
    const d = JSON.parse(json);
    if (!d || !Array.isArray(d.columns)) return null;
    return d as Deck;
  } catch {
    return null;
  }
}

// If the current location is a viewer link, return the encoded payload after
// the prefix; otherwise null (also null for an empty payload).
export function readViewerHash(): string | null {
  const hash = window.location.hash;
  if (!hash.startsWith(VIEW_PREFIX)) return null;
  const payload = hash.slice(VIEW_PREFIX.length);
  return payload || null;
}

// Build the full shareable viewer URL for a deck. Drops location.search to keep
// links clean: `<origin><pathname>#/view/<encoded>`.
export function buildViewerUrl(deck: Deck): string {
  return `${location.origin}${location.pathname}${VIEW_PREFIX}${encodeDeck(deck)}`;
}
