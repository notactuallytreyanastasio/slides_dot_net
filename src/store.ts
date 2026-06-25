import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Deck, Slide } from './types';

export const CANVAS_W = 960;
export const CANVAS_H = 700;

const uid = () => Math.random().toString(36).slice(2, 9);

const STARTER_MD = `# Your Title

A reveal.js deck, written in **Markdown**.

Press the **+** buttons to add slides →  or  ↓`;

function makeSlide(markdown = '# New slide\n\nWrite Markdown here.'): Slide {
  return { id: uid(), markdown };
}

export function makeDeck(): Deck {
  return {
    id: uid(),
    title: 'Untitled Deck',
    theme: 'white',
    transition: 'slide',
    columns: [[makeSlide(STARTER_MD)]],
  };
}

interface State {
  deck: Deck;
  col: number;
  row: number;
  mode: 'edit' | 'present';

  selectSlide: (col: number, row: number) => void;
  setMode: (mode: 'edit' | 'present') => void;

  setMarkdown: (md: string) => void;
  setNotes: (notes: string) => void;

  // slides.com-style inserts at an explicit position
  addColumnAfter: (col: number) => void;
  addSlideAfter: (col: number, row: number) => void;
  deleteSlide: () => void;
  moveColumn: (dir: -1 | 1) => void;
  moveSlide: (dir: -1 | 1) => void;

  setTheme: (theme: string) => void;
  setTransition: (transition: string) => void;
  setTitle: (title: string) => void;

  importDeck: (deck: Deck) => void;
  resetDeck: () => void;
}

// Clamp the current selection to valid bounds inside the deck.
function clamp(deck: Deck, col: number, row: number) {
  const c = Math.max(0, Math.min(col, deck.columns.length - 1));
  const r = Math.max(0, Math.min(row, deck.columns[c].length - 1));
  return { col: c, row: r };
}

export const useStore = create<State>()(
  persist(
    (set, get) => ({
      deck: makeDeck(),
      col: 0,
      row: 0,
      mode: 'edit',

      selectSlide: (col, row) => set(clamp(get().deck, col, row)),
      setMode: (mode) => set({ mode }),

      setMarkdown: (md) => {
        const { deck, col, row } = get();
        const next = structuredClone(deck);
        next.columns[col][row].markdown = md;
        set({ deck: next });
      },

      setNotes: (notes) => {
        const { deck, col, row } = get();
        const next = structuredClone(deck);
        next.columns[col][row].notes = notes;
        set({ deck: next });
      },

      addColumnAfter: (col) => {
        const next = structuredClone(get().deck);
        next.columns.splice(col + 1, 0, [makeSlide()]);
        set({ deck: next, col: col + 1, row: 0 });
      },

      addSlideAfter: (col, row) => {
        const next = structuredClone(get().deck);
        next.columns[col].splice(row + 1, 0, makeSlide());
        set({ deck: next, col, row: row + 1 });
      },

      deleteSlide: () => {
        const { deck, col, row } = get();
        const total = deck.columns.reduce((n, c) => n + c.length, 0);
        if (total <= 1) return; // never delete the last remaining slide
        const next = structuredClone(deck);
        next.columns[col].splice(row, 1);
        if (next.columns[col].length === 0) next.columns.splice(col, 1);
        set({ deck: next, ...clamp(next, col, row) });
      },

      moveColumn: (dir) => {
        const { deck, col } = get();
        const t = col + dir;
        if (t < 0 || t >= deck.columns.length) return;
        const next = structuredClone(deck);
        [next.columns[col], next.columns[t]] = [next.columns[t], next.columns[col]];
        set({ deck: next, col: t });
      },

      moveSlide: (dir) => {
        const { deck, col, row } = get();
        const t = row + dir;
        if (t < 0 || t >= deck.columns[col].length) return;
        const next = structuredClone(deck);
        const arr = next.columns[col];
        [arr[row], arr[t]] = [arr[t], arr[row]];
        set({ deck: next, row: t });
      },

      setTheme: (theme) => {
        const next = structuredClone(get().deck);
        next.theme = theme;
        set({ deck: next });
      },

      setTransition: (transition) => {
        const next = structuredClone(get().deck);
        next.transition = transition;
        set({ deck: next });
      },

      setTitle: (title) => {
        const next = structuredClone(get().deck);
        next.title = title;
        set({ deck: next });
      },

      importDeck: (deck) => set({ deck, col: 0, row: 0 }),
      resetDeck: () => set({ deck: makeDeck(), col: 0, row: 0 }),
    }),
    {
      name: 'revealslides-deck',
      version: 3,
      partialize: (s) => ({ deck: s.deck }),
      // v1 (block-based) decks are incompatible -> start fresh. The v2 -> v3
      // change only adds optional fields (notes, transition), so v2+ decks are
      // forward-compatible and preserved as-is.
      migrate: (persisted: any, version) => {
        if (version < 2 || !persisted?.deck?.columns) return { deck: makeDeck() };
        return persisted;
      },
    },
  ),
);
