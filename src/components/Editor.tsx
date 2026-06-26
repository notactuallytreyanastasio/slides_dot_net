import { useLayoutEffect, useRef, useState } from 'react';
import type { ClipboardEvent, DragEvent, KeyboardEvent, MouseEvent as ReactMouseEvent } from 'react';
import { CANVAS_H, CANVAS_W, useStore } from '../store';
import { MarkdownSlide, parseDirectives } from '../markdown';
import { THEMES } from '../themes';

// A single edit on the Markdown text + where the selection should land after.
type Edit = (value: string, selStart: number, selEnd: number) => { value: string; selStart: number; selEnd: number };

// Turn a background directive VALUE into a CSS `background` shorthand for the
// static preview/thumbnail. Images get explicit cover sizing so they fill the
// canvas (approximating reveal's data-background-image) instead of tiling.
export function bgStyle(background?: string): string | undefined {
  if (!background) return undefined;
  if (/^url\(/i.test(background)) return `${background} center/cover no-repeat`;
  return background; // gradient or color passes through
}

// A reveal-sized slide canvas, scaled to fit its container.
function PreviewStage({ md, dark }: { md: string; dark: boolean }) {
  const background = bgStyle(parseDirectives(md).background);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => {
      const pad = 32;
      setScale(Math.max(0.1, Math.min((el.clientWidth - pad) / CANVAS_W, (el.clientHeight - pad) / CANVAS_H)));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div className="preview-wrap" ref={wrapRef}>
      <div className="preview-frame" style={{ width: CANVAS_W * scale, height: CANVAS_H * scale }}>
        <div style={{ width: CANVAS_W, height: CANVAS_H, transform: `scale(${scale})`, transformOrigin: 'top left' }}>
          <MarkdownSlide md={md} className={`md-slide${dark ? ' dark' : ''}`} style={background ? { background } : undefined} hydrateTweets hydrateCode tweetTheme={dark ? 'dark' : 'light'} />
        </div>
      </div>
    </div>
  );
}

// Fraction of the editor width given to the source pane. Clamped so neither
// side collapses; persisted so a wide-monitor layout survives reloads.
const SPLIT_KEY = 'rs-source-frac';
const SPLIT_DEFAULT = 0.42;
const SPLIT_MIN = 0.2;
const SPLIT_MAX = 0.8;

export function Editor() {
  const deck = useStore((s) => s.deck);
  const col = useStore((s) => s.col);
  const row = useStore((s) => s.row);
  const setMarkdown = useStore((s) => s.setMarkdown);
  const setNotes = useStore((s) => s.setNotes);
  const sourceRef = useRef<HTMLTextAreaElement>(null);
  const editorRef = useRef<HTMLDivElement>(null);

  // Source/preview split position.
  const [frac, setFrac] = useState(() => {
    const s = parseFloat(localStorage.getItem(SPLIT_KEY) || '');
    return s >= SPLIT_MIN && s <= SPLIT_MAX ? s : SPLIT_DEFAULT;
  });
  const [dragging, setDragging] = useState(false);
  const lastDownRef = useRef(0);

  const resetSplit = () => {
    setFrac(SPLIT_DEFAULT);
    localStorage.setItem(SPLIT_KEY, String(SPLIT_DEFAULT));
  };

  const onSplitDown = (e: ReactMouseEvent) => {
    e.preventDefault(); // suppress text selection (also suppresses native dblclick)
    const now = Date.now();
    if (now - lastDownRef.current < 300) {
      // Manual double-click detection: reset to the default split.
      lastDownRef.current = 0;
      resetSplit();
      return;
    }
    lastDownRef.current = now;
    setDragging(true);
    let latest = frac;
    const move = (ev: MouseEvent) => {
      const el = editorRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      latest = Math.max(SPLIT_MIN, Math.min(SPLIT_MAX, (ev.clientX - r.left) / r.width));
      setFrac(latest);
    };
    const up = () => {
      setDragging(false);
      localStorage.setItem(SPLIT_KEY, String(latest));
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  };

  const column = deck.columns[col] ?? deck.columns[0];
  const slide = column[row] ?? deck.columns[0][0];
  const dark = (THEMES[deck.theme] ?? THEMES.white).dark;
  const posLabel = column.length > 1 ? `${col + 1}.${row + 1}` : `${col + 1}`;

  // Embed a pasted/dropped image as a Markdown image with a base64 data URL,
  // inserted at the cursor. Returns true if an image was handled.
  const embedImage = (files: FileList | undefined | null) => {
    const img = files && Array.from(files).find((f) => f.type.startsWith('image/'));
    if (!img) return false;
    const reader = new FileReader();
    reader.onload = () => {
      const ta = sourceRef.current;
      const md = slide.markdown;
      const start = ta?.selectionStart ?? md.length;
      const end = ta?.selectionEnd ?? md.length;
      const alt = img.name.replace(/\.[^.]+$/, '') || 'image';
      const snippet = `\n![${alt}](${String(reader.result)})\n`;
      setMarkdown(md.slice(0, start) + snippet + md.slice(end));
    };
    reader.readAsDataURL(img);
    return true;
  };

  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    if (embedImage(e.clipboardData?.files)) e.preventDefault();
  };
  const onDrop = (e: DragEvent<HTMLTextAreaElement>) => {
    if (embedImage(e.dataTransfer?.files)) e.preventDefault();
  };

  // Apply a Markdown edit at the current textarea selection, then restore the
  // caret/selection the transform asked for (the textarea is controlled, so the
  // value lands on the next render — set the range after that).
  const apply = (fn: Edit) => {
    const ta = sourceRef.current;
    if (!ta) return;
    const r = fn(slide.markdown, ta.selectionStart, ta.selectionEnd);
    setMarkdown(r.value);
    requestAnimationFrame(() => {
      ta.focus();
      ta.setSelectionRange(r.selStart, r.selEnd);
    });
  };

  // Wrap the selection (or a placeholder) in `before`/`after`.
  const wrap = (before: string, after = before, placeholder = ''): Edit => (v, s, e) => {
    const sel = v.slice(s, e) || placeholder;
    const start = s + before.length;
    return { value: v.slice(0, s) + before + sel + after + v.slice(e), selStart: start, selEnd: start + sel.length };
  };

  // Prepend a prefix (heading/list/quote) to the start of the current line.
  const linePrefix = (prefix: string): Edit => (v, s) => {
    const lineStart = v.lastIndexOf('\n', s - 1) + 1;
    return { value: v.slice(0, lineStart) + prefix + v.slice(lineStart), selStart: s + prefix.length, selEnd: s + prefix.length };
  };

  // Insert a Markdown link, selecting the "url" so it's ready to overtype.
  const link: Edit = (v, s, e) => {
    const sel = v.slice(s, e) || 'text';
    const urlStart = s + 1 + sel.length + 2; // past "[sel]("
    return { value: `${v.slice(0, s)}[${sel}](url)${v.slice(e)}`, selStart: urlStart, selEnd: urlStart + 3 };
  };

  // ⌘B / ⌘I / ⌘K inside the source textarea.
  const onSourceKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === 'b') (e.preventDefault(), apply(wrap('**', '**', 'bold')));
    else if (k === 'i') (e.preventDefault(), apply(wrap('*', '*', 'italic')));
    else if (k === 'k') (e.preventDefault(), apply(link));
  };

  const TOOLS: { label: string; title: string; run: () => void }[] = [
    { label: 'H1', title: 'Heading 1', run: () => apply(linePrefix('# ')) },
    { label: 'H2', title: 'Heading 2', run: () => apply(linePrefix('## ')) },
    { label: 'B', title: 'Bold (⌘B)', run: () => apply(wrap('**', '**', 'bold')) },
    { label: 'I', title: 'Italic (⌘I)', run: () => apply(wrap('*', '*', 'italic')) },
    { label: '• List', title: 'Bullet list', run: () => apply(linePrefix('- ')) },
    { label: '❝', title: 'Quote', run: () => apply(linePrefix('> ')) },
    { label: '🔗', title: 'Link (⌘K)', run: () => apply(link) },
    { label: '</>', title: 'Inline code', run: () => apply(wrap('`', '`', 'code')) },
    { label: '{ }', title: 'Code block', run: () => apply(wrap('\n```\n', '\n```\n', 'code')) },
  ];

  return (
    <div className="md-editor" ref={editorRef}>
      <div className="source-pane" style={{ width: `${frac * 100}%` }}>
        <div className="pane-head">
          Markdown
          <details className="help">
            <summary title="Formatting tips">?</summary>
            <div className="help-pop">
              <p>Paste a <strong>tweet/X</strong> or <strong>Bluesky</strong> link on its own line to embed it.</p>
              <p>Paste or drop an <strong>image</strong> to embed it inline.</p>
              <p>Reveal list items one at a time: <code>&lt;!-- fragments --&gt;</code></p>
              <p>Set a slide background: <code>&lt;!-- bg: #1e293b --&gt;</code> — a color, gradient, or <code>url(...)</code>.</p>
              <p>LaTeX math: <code>$inline$</code> or <code>$$display$$</code>.</p>
            </div>
          </details>
        </div>
        <div className="md-toolbar">
          {TOOLS.map((t) => (
            <button key={t.title} className="md-tool" title={t.title} onMouseDown={(e) => e.preventDefault()} onClick={t.run}>
              {t.label}
            </button>
          ))}
        </div>
        <textarea
          ref={sourceRef}
          className="source-area"
          spellCheck={false}
          value={slide.markdown}
          onChange={(e) => setMarkdown(e.target.value)}
          onPaste={onPaste}
          onDrop={onDrop}
          onKeyDown={onSourceKey}
          placeholder={'# Heading\n\n- point one\n- point two'}
        />
        <div className="pane-head notes-head">
          Speaker notes
          <span className="pane-hint">visible only in presenter view (press S while presenting)</span>
        </div>
        <textarea
          className="notes-area"
          spellCheck={false}
          value={slide.notes ?? ''}
          onChange={(e) => setNotes(e.target.value)}
          placeholder={'Notes for this slide — only you see these.'}
        />
      </div>
      <div
        className={`splitter${dragging ? ' dragging' : ''}`}
        onMouseDown={onSplitDown}
        title="Drag to resize · double-click to reset"
      />
      <div className="preview-pane">
        <div className="pane-head">
          Preview
          <span className="pane-hint">slide {posLabel}</span>
        </div>
        <PreviewStage md={slide.markdown} dark={dark} />
      </div>
      {dragging && <div className="drag-overlay" />}
    </div>
  );
}
