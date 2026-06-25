export interface Slide {
  id: string;
  markdown: string;
  notes?: string; // speaker notes, shown in presenter view
}

export type Column = Slide[]; // a vertical stack of slides

export interface Deck {
  id: string;
  title: string;
  theme: string;
  transition?: string; // reveal.js transition: none|fade|slide|convex|concave|zoom
  columns: Column[]; // horizontal axis
}
