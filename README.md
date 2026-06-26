# RevealSlides — a slides.com clone

A browser-based deck editor built on [reveal.js](https://revealjs.com), in the spirit of slides.com.

## Run

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # production bundle in dist/
```

## Features

- **Markdown editor** — each slide is plain Markdown, edited in a source pane with a
  live, reveal-styled preview beside it.
- **2D deck structure** — slides go left/right (horizontal) and up/down (vertical),
  mapped directly onto reveal.js's nested `<section>` model.
- **slides.com-style + buttons** — hover a slide in the rail and click the **+** on its
  right (new horizontal stack) or bottom (new vertical slide).
- **Tweet / X embeds** — put a tweet/X status link on its own line in the Markdown and it
  renders as a live embed (via Twitter's widget script) in the preview and presentation.
- **Fragments (incremental reveal)** — add a `<!-- fragments -->` directive line (alone on its
  line) anywhere in a slide's Markdown and every list item becomes a reveal fragment, shown one
  at a time as you advance (arrows / space). The directive is stripped from output; the editor
  preview shows all items at once.
- **Per-slide backgrounds** — add a `<!-- bg: VALUE -->` directive line (alone on its line) to
  paint a slide's background. VALUE is a CSS color (`#1e293b`, `navy`, `rgb(...)`), a CSS gradient
  (`linear-gradient(...)` / `radial-gradient(...)`), or an image as `url(https://...)`. Last
  directive wins; the line is stripped from output and the background shows in the editor preview,
  thumbnails, and presentation.
- **Themes & transitions** — eight reveal.js themes (defaults to **white**) and a deck-wide
  transition (none/fade/slide/convex/concave/zoom).
- **Syntax highlighting** — fenced code blocks are highlighted with highlight.js, in both the
  live preview and the presentation.
- **LaTeX math** — write inline math between single dollars (`$E = mc^2$`) and display (centered)
  math between double dollars (`$$\int_0^1 x^2 \, dx$$`); rendered with KaTeX in both the live
  preview and the presentation. Dollars inside fenced/inline code are left untouched.
- **Speaker notes & presenter view** — each slide has a notes field; press **S** while
  presenting to open reveal's presenter view (current + next slide, notes, timer).
- **Editing UX** — a **formatting toolbar** (headings, bold/italic, list, quote, link, code) with
  inline shortcuts (⌘B / ⌘I / ⌘K), **undo/redo** (⌘Z / ⇧⌘Z, with a run of typing coalesced into
  one step), **arrow-key navigation** between slides, **⌘D** to duplicate and **⌘↵ / F5** to
  present, **drag-to-reorder** in the thumbnail rail (across stacks too), and a **right-click
  context menu** (Duplicate / Delete / Add right / Add below).
- **Image embedding** — paste or drop an image into the Markdown pane and it's embedded inline
  as a base64 data URL at the cursor.
- **Code copy + line numbers** — fenced code blocks in the editor preview get a hover **Copy**
  button and a line-number gutter (presentation and exports keep clean code blocks).
- **Share links (no backend)** — the **Share** button copies a URL that carries the whole deck,
  LZ-compressed, in the hash (`#/view/<…>`). Opening that link shows the deck as a full-screen,
  read-only presentation — no editor, and it never overwrites the visitor's own saved deck.
- **Present mode** — full reveal.js presentation with real 2D keyboard navigation
  (arrows / space). Esc returns to the editor.
- **Persistence** — autosaves to `localStorage`; Export/Import a deck as JSON.
- **Export HTML / PDF** — **Export HTML** downloads a self-contained reveal.js 5.x
  presentation (single `.html`, assets from the jsDelivr CDN). Each slide is rendered through
  the app's own pipeline, so fragments, KaTeX math, code highlighting, per-slide backgrounds
  and tweet embeds all carry over; the 2D column structure, speaker notes and deck transition
  are preserved. Open it in any browser to present; to get a PDF, use the browser's Print
  dialog (Save as PDF) — or append `?print-pdf` to the file URL first for reveal's print layout.

## Layout

- `src/store.ts` — zustand state: the `Deck` model (`columns: Slide[][]`, each slide a
  Markdown string) + all actions.
- `src/markdown.tsx` — Markdown → HTML (via `marked`) and the `MarkdownSlide` renderer
  that hydrates tweet links into live embeds.
- `src/components/Editor.tsx` — the source + live-preview split.
- `src/components/SlideNavigator.tsx` — the 2D thumbnail rail with + buttons.
- `src/components/Present.tsx` — builds the reveal.js DOM and runs the deck.
- `src/tweet.ts` — tweet-link parsing + the widgets.js loader.
