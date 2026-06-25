// Pull the numeric status id out of a twitter.com / x.com status URL.
export function tweetId(url: string): string | null {
  const m = url.match(/(?:twitter\.com|x\.com)\/[^/]+\/status(?:es)?\/(\d+)/i);
  return m ? m[1] : null;
}

// Matches a line that is *only* a tweet/X link (optionally bare, without scheme).
export const TWEET_LINE = /^(?:https?:\/\/)?(?:www\.)?(?:twitter\.com|x\.com)\/[^/\s]+\/status(?:es)?\/\d+(?:\?\S*)?$/i;

// Load Twitter's widgets.js once and resolve with the global `twttr` object.
let twttrPromise: Promise<any> | null = null;
export function loadTwitter(): Promise<any> {
  const w = window as any;
  if (w.twttr?.widgets) return Promise.resolve(w.twttr);
  if (twttrPromise) return twttrPromise;
  twttrPromise = new Promise((resolve) => {
    const s = document.createElement('script');
    s.src = 'https://platform.twitter.com/widgets.js';
    s.async = true;
    s.onload = () => resolve((window as any).twttr);
    document.body.appendChild(s);
  });
  return twttrPromise;
}
