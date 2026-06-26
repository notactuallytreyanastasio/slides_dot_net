// Bluesky post embeds, mirroring tweet.ts. A bsky.app post URL looks like
// https://bsky.app/profile/{handle-or-did}/post/{rkey}. Bluesky's embed.js
// (loaded below) turns a `[data-bluesky-uri]` element into a resizing iframe —
// but the at:// URI it needs must carry a DID (the iframe endpoint 400s on a
// bare handle), so we resolve handles to DIDs first via the public AppView.

// Pull {repo, rkey} out of a bsky.app post URL. `repo` is whatever the URL
// carries — a handle (user.bsky.social) or a DID (did:plc:...).
export function parseBlueskyUrl(url: string): { repo: string; rkey: string } | null {
  const m = url.match(/bsky\.app\/profile\/([^/\s]+)\/post\/([^/\s?#]+)/i);
  return m ? { repo: m[1], rkey: m[2] } : null;
}

// Matches a line that is *only* a bsky.app post link (optionally bare, no scheme).
export const BLUESKY_LINE =
  /^(?:https?:\/\/)?(?:www\.)?bsky\.app\/profile\/[^/\s]+\/post\/[^/\s?#]+(?:[?#]\S*)?$/i;

// Resolve a handle to a DID (cached). DIDs pass straight through. resolveHandle
// on the public AppView is CORS-enabled, so this works from the browser.
const didCache = new Map<string, Promise<string | null>>();
export function resolveBlueskyDid(repo: string): Promise<string | null> {
  if (repo.startsWith('did:')) return Promise.resolve(repo);
  const cached = didCache.get(repo);
  if (cached) return cached;
  const p = fetch(
    `https://public.api.bsky.app/xrpc/com.atproto.identity.resolveHandle?handle=${encodeURIComponent(repo)}`,
  )
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => (j && typeof j.did === 'string' ? j.did : null))
    .catch(() => null);
  didCache.set(repo, p);
  return p;
}

// Load Bluesky's embed.js once and resolve with the global `bluesky` object
// (which exposes `scan(node)` to hydrate `[data-bluesky-uri]` elements).
let blueskyPromise: Promise<any> | null = null;
export function loadBluesky(): Promise<any> {
  const w = window as any;
  if (w.bluesky?.scan) return Promise.resolve(w.bluesky);
  if (blueskyPromise) return blueskyPromise;
  blueskyPromise = new Promise((resolve) => {
    const s = document.createElement('script');
    s.src = 'https://embed.bsky.app/static/embed.js';
    s.async = true;
    s.onload = () => resolve((window as any).bluesky);
    document.body.appendChild(s);
  });
  return blueskyPromise;
}
