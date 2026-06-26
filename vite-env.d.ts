/// <reference types="vite/client" />

declare module 'reveal.js';
declare module 'reveal.js/plugin/notes/notes.esm.js';
declare module 'lz-string';
declare module '*.css?url' {
  const url: string;
  export default url;
}
