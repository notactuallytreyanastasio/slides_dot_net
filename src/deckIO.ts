import { useStore } from './store';
import { THEME_NAMES } from './themes';
import type { Deck, Slide } from './types';

const uid = () => Math.random().toString(36).slice(2, 9);
const TRANSITIONS = ['none', 'fade', 'slide', 'convex', 'concave', 'zoom'];

// Coerce one loose value into a valid Slide (or drop it). Accepts a bare string
// (treated as the slide's markdown) or an object with markdown/notes/id.
function normalizeSlide(s: unknown): Slide | null {
  if (typeof s === 'string') return { id: uid(), markdown: s };
  if (!s || typeof s !== 'object') return null;
  const o = s as Record<string, unknown>;
  const slide: Slide = {
    id: typeof o.id === 'string' ? o.id : uid(),
    markdown: typeof o.markdown === 'string' ? o.markdown : '',
  };
  if (typeof o.notes === 'string') slide.notes = o.notes;
  return slide;
}

// Validate + repair an arbitrary parsed JSON value into a Deck the app can
// render. Regenerates missing ids, drops junk slides/columns, and falls back to
// safe defaults for title/theme/transition. Returns null only when there isn't
// a single usable slide.
export function normalizeDeck(raw: unknown): Deck | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r.columns)) return null;

  const columns = (r.columns as unknown[])
    .map((col) => (Array.isArray(col) ? (col.map(normalizeSlide).filter(Boolean) as Slide[]) : []))
    .filter((c) => c.length > 0);
  if (columns.length === 0) return null;

  return {
    id: typeof r.id === 'string' ? r.id : uid(),
    title: typeof r.title === 'string' && r.title.trim() ? r.title : 'Imported Deck',
    theme: typeof r.theme === 'string' && THEME_NAMES.includes(r.theme) ? r.theme : 'white',
    transition: typeof r.transition === 'string' && TRANSITIONS.includes(r.transition) ? r.transition : 'slide',
    columns,
  };
}

export interface LoadResult {
  ok: boolean;
  error?: string;
}

// Read a user-supplied File, parse + normalize it, and load it into the store.
// Shared by the File-menu import and drag-and-drop so both behave identically.
export async function loadDeckFromFile(file: File): Promise<LoadResult> {
  let text: string;
  try {
    text = await file.text();
  } catch {
    return { ok: false, error: 'Could not read that file.' };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: `"${file.name}" is not valid JSON.` };
  }
  const deck = normalizeDeck(parsed);
  if (!deck) return { ok: false, error: `"${file.name}" isn't a RevealSlides deck export.` };
  useStore.getState().importDeck(deck);
  return { ok: true };
}
