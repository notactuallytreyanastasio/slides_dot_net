import blackUrl from 'reveal.js/dist/theme/black.css?url';
import whiteUrl from 'reveal.js/dist/theme/white.css?url';
import leagueUrl from 'reveal.js/dist/theme/league.css?url';
import skyUrl from 'reveal.js/dist/theme/sky.css?url';
import nightUrl from 'reveal.js/dist/theme/night.css?url';
import moonUrl from 'reveal.js/dist/theme/moon.css?url';
import serifUrl from 'reveal.js/dist/theme/serif.css?url';
import solarizedUrl from 'reveal.js/dist/theme/solarized.css?url';

// Maps theme name -> built stylesheet URL + whether it is a dark theme
// (used to pick the matching tweet-embed card theme).
export const THEMES: Record<string, { url: string; dark: boolean }> = {
  white: { url: whiteUrl, dark: false },
  black: { url: blackUrl, dark: true },
  league: { url: leagueUrl, dark: true },
  sky: { url: skyUrl, dark: false },
  night: { url: nightUrl, dark: true },
  moon: { url: moonUrl, dark: true },
  serif: { url: serifUrl, dark: false },
  solarized: { url: solarizedUrl, dark: false },
};

export const THEME_NAMES = Object.keys(THEMES);
