import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Deck, Slide } from './types';

export const CANVAS_W = 960;
export const CANVAS_H = 700;

const HISTORY_LIMIT = 100;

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

// One undo/redo step: the whole deck plus the selection at that moment.
interface Snapshot {
  deck: Deck;
  col: number;
  row: number;
}

interface Position {
  col: number;
  row: number;
}

interface State {
  deck: Deck;
  col: number;
  row: number;
  mode: 'edit' | 'present';

  // Undo/redo history (not persisted). `lastEdit` coalesces a run of edits with
  // the same signature (e.g. continuous typing in one field) into one step.
  past: Snapshot[];
  future: Snapshot[];
  lastEdit: string | null;

  selectSlide: (col: number, row: number) => void;
  setMode: (mode: 'edit' | 'present') => void;

  setMarkdown: (md: string) => void;
  setNotes: (notes: string) => void;

  // slides.com-style inserts at an explicit position
  addColumnAfter: (col: number) => void;
  addSlideAfter: (col: number, row: number) => void;
  duplicateSlide: (col: number, row: number) => void;
  deleteSlide: () => void;
  moveColumn: (dir: -1 | 1) => void;
  moveSlide: (dir: -1 | 1) => void;
  moveSlideTo: (from: Position, to: Position) => void;

  setTheme: (theme: string) => void;
  setTransition: (transition: string) => void;
  setTitle: (title: string) => void;

  undo: () => void;
  redo: () => void;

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
    (set, get) => {
      // Capture the current state as a past step and clear the redo stack.
      // Returns a partial to spread into the same set() as the mutation, so a
      // change and its history entry land atomically.
      const record = () => {
        const { deck, col, row, past } = get();
        return {
          past: [...past.slice(-(HISTORY_LIMIT - 1)), { deck: structuredClone(deck), col, row }],
          future: [] as Snapshot[],
        };
      };

      return {
        deck: makeDeck(),
        col: 0,
        row: 0,
        mode: 'edit',
        past: [],
        future: [],
        lastEdit: null,

        selectSlide: (col, row) => set({ ...clamp(get().deck, col, row), lastEdit: null }),
        setMode: (mode) => set({ mode }),

        setMarkdown: (md) => {
          const { deck, col, row, lastEdit } = get();
          const sig = `md:${deck.columns[col][row].id}`;
          const hist = lastEdit === sig ? {} : record();
          const next = structuredClone(deck);
          next.columns[col][row].markdown = md;
          set({ deck: next, lastEdit: sig, ...hist });
        },

        setNotes: (notes) => {
          const { deck, col, row, lastEdit } = get();
          const sig = `notes:${deck.columns[col][row].id}`;
          const hist = lastEdit === sig ? {} : record();
          const next = structuredClone(deck);
          next.columns[col][row].notes = notes;
          set({ deck: next, lastEdit: sig, ...hist });
        },

        addColumnAfter: (col) => {
          const hist = record();
          const next = structuredClone(get().deck);
          next.columns.splice(col + 1, 0, [makeSlide()]);
          set({ deck: next, col: col + 1, row: 0, lastEdit: null, ...hist });
        },

        addSlideAfter: (col, row) => {
          const hist = record();
          const next = structuredClone(get().deck);
          next.columns[col].splice(row + 1, 0, makeSlide());
          set({ deck: next, col, row: row + 1, lastEdit: null, ...hist });
        },

        // Deep-clone the slide, give it a fresh id, drop the copy right below the
        // source in the same column, and select the copy.
        duplicateSlide: (col, row) => {
          const hist = record();
          const next = structuredClone(get().deck);
          const src = next.columns[col][row];
          const copy: Slide = { ...structuredClone(src), id: uid() };
          next.columns[col].splice(row + 1, 0, copy);
          set({ deck: next, col, row: row + 1, lastEdit: null, ...hist });
        },

        deleteSlide: () => {
          const { deck, col, row } = get();
          const total = deck.columns.reduce((n, c) => n + c.length, 0);
          if (total <= 1) return; // never delete the last remaining slide
          const hist = record();
          const next = structuredClone(deck);
          next.columns[col].splice(row, 1);
          if (next.columns[col].length === 0) next.columns.splice(col, 1);
          set({ deck: next, ...clamp(next, col, row), lastEdit: null, ...hist });
        },

        moveColumn: (dir) => {
          const { deck, col } = get();
          const t = col + dir;
          if (t < 0 || t >= deck.columns.length) return;
          const hist = record();
          const next = structuredClone(deck);
          [next.columns[col], next.columns[t]] = [next.columns[t], next.columns[col]];
          set({ deck: next, col: t, lastEdit: null, ...hist });
        },

        moveSlide: (dir) => {
          const { deck, col, row } = get();
          const t = row + dir;
          if (t < 0 || t >= deck.columns[col].length) return;
          const hist = record();
          const next = structuredClone(deck);
          const arr = next.columns[col];
          [arr[row], arr[t]] = [arr[t], arr[row]];
          set({ deck: next, row: t, lastEdit: null, ...hist });
        },

        // Drag-and-drop relocation: pull the slide at `from` and insert it at the
        // slot currently occupied by `to` (in its column). Empties are pruned.
        moveSlideTo: (from, to) => {
          if (from.col === to.col && from.row === to.row) return;
          const { deck } = get();
          const hist = record();
          const next = structuredClone(deck);
          const [moved] = next.columns[from.col].splice(from.row, 1);
          let tc = to.col;
          let tr = to.row;
          if (next.columns[from.col].length === 0) {
            next.columns.splice(from.col, 1);
            if (from.col < tc) tc--; // removing an earlier column shifts the target left
          } else if (from.col === to.col && from.row < to.row) {
            tr--; // removing an earlier slide in the same column shifts the target up
          }
          tr = Math.max(0, Math.min(tr, next.columns[tc].length));
          next.columns[tc].splice(tr, 0, moved);
          set({ deck: next, col: tc, row: tr, lastEdit: null, ...hist });
        },

        setTheme: (theme) => {
          const hist = record();
          const next = structuredClone(get().deck);
          next.theme = theme;
          set({ deck: next, lastEdit: null, ...hist });
        },

        setTransition: (transition) => {
          const hist = record();
          const next = structuredClone(get().deck);
          next.transition = transition;
          set({ deck: next, lastEdit: null, ...hist });
        },

        setTitle: (title) => {
          const { lastEdit } = get();
          const hist = lastEdit === 'title' ? {} : record();
          const next = structuredClone(get().deck);
          next.title = title;
          set({ deck: next, lastEdit: 'title', ...hist });
        },

        undo: () => {
          const { past, future, deck, col, row } = get();
          if (!past.length) return;
          const prev = past[past.length - 1];
          set({
            deck: prev.deck,
            ...clamp(prev.deck, prev.col, prev.row),
            past: past.slice(0, -1),
            future: [...future, { deck: structuredClone(deck), col, row }],
            lastEdit: null,
          });
        },

        redo: () => {
          const { past, future, deck, col, row } = get();
          if (!future.length) return;
          const nextStep = future[future.length - 1];
          set({
            deck: nextStep.deck,
            ...clamp(nextStep.deck, nextStep.col, nextStep.row),
            future: future.slice(0, -1),
            past: [...past, { deck: structuredClone(deck), col, row }],
            lastEdit: null,
          });
        },

        // Importing replaces the deck but is undoable: record the current deck
        // into history first, so an accidental import (over unsaved work) can be
        // reverted with ⌘Z.
        importDeck: (deck) => set({ deck, col: 0, row: 0, lastEdit: null, ...record() }),
        resetDeck: () => set({ deck: makeDeck(), col: 0, row: 0, past: [], future: [], lastEdit: null }),
      };
    },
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
