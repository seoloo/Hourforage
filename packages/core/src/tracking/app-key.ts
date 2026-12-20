/**
 * Turns raw platform signals into a normalized, privacy-safe app key.
 * The raw window title is used locally to recognise sites inside a browser and
 * is then dropped: only the key ever leaves the device.
 */

const BROWSER_EXES = new Set([
  'chrome.exe',
  'msedge.exe',
  'firefox.exe',
  'whale.exe',
  'brave.exe',
  'opera.exe',
  'arc.exe',
]);

const WEB_TITLE_HINTS: ReadonlyArray<readonly [RegExp, string]> = [
  [/youtube/i, 'web:youtube'],
  [/netflix/i, 'web:netflix'],
  [/instagram/i, 'web:instagram'],
  [/tiktok/i, 'web:tiktok'],
  [/twitch/i, 'web:twitch'],
  [/chzzk|치지직/i, 'web:chzzk'],
  [/afreeca|\bsoop\b/i, 'web:soop'],
  [/namu\.wiki|나무위키/i, 'web:namuwiki'],
  [/reddit/i, 'web:reddit'],
  [/\bx\.com\b|twitter/i, 'web:x'],
  [/webtoon|웹툰/i, 'web:webtoon'],
  // OTT
  [/tving|티빙/i, 'web:tving'],
  [/wavve/i, 'web:wavve'],
  [/coupang\s?play|쿠팡플레이/i, 'web:coupangplay'],
  [/disney\+|disneyplus|디즈니\+/i, 'web:disneyplus'],
  [/watcha|왓챠/i, 'web:watcha'],
  [/laftel|라프텔/i, 'web:laftel'],
  // Communities / SNS
  [/dcinside|디시인사이드/i, 'web:dcinside'],
  [/fmkorea|에펨코리아/i, 'web:fmkorea'],
  [/facebook|페이스북/i, 'web:facebook'],
  // "Threads" alone is also a programming topic, so only the site's own title shapes count.
  // Food delivery (only charged once the player quits delivery)
  [/배달의민족|baemin/i, 'web:baemin'],
  [/쿠팡이츠|coupang\s?eats/i, 'web:coupangeats'],
  [/요기요|yogiyo/i, 'web:yogiyo'],
  [/\bon threads\b|^threads(\s*$|\s+[-–—|•])/i, 'web:threads'],
];

/**
 * The one key for sites that reset all progress (adult sites,
 * docs/GAME_DESIGN.md "리셋"). Deliberately says nothing about the site: records
 * and screens only ever show "리셋". Windows only; the server ignores it from
 * other platforms and no user rule can loosen it.
 */
export const RESET_APP_KEY = 'web:reset';

// A match wipes all progress, and a tab title is written by whatever page is
// open: a search for the name, a news article or a video about it would carry
// the word too. So a reset needs the site's own name as a whole title part
// (the "<page> - Pornhub.com" / "XVIDEOS.COM" shape sites give themselves),
// never a word somewhere inside a longer part, and never on a search results page.
const RESET_SITE_PART = new RegExp(
  '^(?:www\\.)?(?:' +
    '(?:pornhub|xvideos|xnxx|xhamster|redtube|youporn|spankbang|eporner|chaturbate|stripchat|bongacams|nhentai|missav|avsee|야동)' +
    '(?:\\.(?:com|net|org|tv|xxx|to|me|co|la|kr))*' +
    '|hanime\\.tv|hitomi\\.la|jable\\.tv' +
    ')$',
  'i',
);

/** Title separators browsers and sites put between the page, the site and the browser. */
const TITLE_PART_SEPARATOR = /\s+[-–—|:·]\s+/;

/** "<query> - Google 검색", "<query> : 네이버 검색", "<query> - Bing" and the like. */
const SEARCH_RESULTS_PART =
  /^(?:(?:google|naver|네이버|daum|다음|bing|yahoo|ecosia|startpage|brave|duckduckgo)\s*)?(?:검색|search)$|^bing$/i;

export function isResetSiteTitle(windowTitle: string): boolean {
  const parts = windowTitle.split(TITLE_PART_SEPARATOR).map((p) => p.trim());
  if (parts.some((p) => SEARCH_RESULTS_PART.test(p))) return false;
  return parts.some((p) => RESET_SITE_PART.test(p));
}

export function appKeyFromDesktop(exeName: string, windowTitle: string): string {
  const exe = exeName.trim().toLowerCase();
  if (BROWSER_EXES.has(exe)) {
    if (isResetSiteTitle(windowTitle)) return RESET_APP_KEY;
    for (const [pattern, key] of WEB_TITLE_HINTS) {
      if (pattern.test(windowTitle)) return key;
    }
    return 'web:other';
  }
  return `win:${exe}`;
}

export function appKeyFromAndroidPackage(packageName: string): string {
  return `android:${packageName.trim().toLowerCase()}`;
}

/** iOS hides real app identities; keys come from the Screen Time selection or a Shortcut label. */
export function appKeyFromIosLabel(label: string): string {
  return `ios:${label.trim().toLowerCase().replace(/\s+/g, '-')}`;
}
