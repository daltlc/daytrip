#!/usr/bin/env node
// @ts-check
// Validates every day file, index/latest consistency, module syntax, types, and local asset
// references. Usage: node scripts/check.mjs   (exit 1 on any error)
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { splitSentences } from '../text.js';
import { classLabel } from '../classes.js';

/** @import { DayFile, IndexEntry } from '../types.js' */

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/** @type {string[]} */
const errs = [];
/** @type {string[]} */
const warns = [];
const CLASSES = ['road', 'exotic', 'rally', 'f1', 'gt3', 'lemans', 'jdm', 'muscle', 'offroad', 'vintage', 'touring', 'concept'];
const OBSTACLES = ['cone', 'barrel', 'tire', 'rock', 'snow', 'crate', 'puddle'];
const SCENERY = ['city', 'mountain', 'desert', 'coast', 'forest', 'track', 'snow'];
const WEATHER = ['auto', 'none', 'rain', 'snow', 'dust'];
const LANE_COUNTS = [2, 3, 4];
const STAT_TAG_MAX = 16;
const BANNED = /\b(forza|horizon festival|playground games|gran turismo|need for speed)\b/i;
const BROWSER_MODULES = ['app.js', 'dom.js', 'storage.js', 'geom.js', 'types.js', 'page.js', 'render.js', 'sound.js', 'game.js', 'garage.js', 'text.js', 'classes.js', 'photos.js', 'theme.js'];
const SCRIPTS = ['scripts/check.mjs', 'scripts/commons.mjs', 'scripts/roll.mjs'];
const CORE_FILES = ['index.html', 'archive.html', 'style.css', ...BROWSER_MODULES, 'days/latest.json'];
const MAX_CORE_KB = 400;
const HEX_COLOR = /^#[0-9a-f]{6}$/i;

/** @param {unknown} s */
const words = s => String(s ?? '').trim().split(/\s+/).filter(Boolean).length;
/** @param {unknown} u */
const isUrl = u => /^https?:\/\/\S+$/.test(String(u ?? ''));
/** @param {string} f @param {string} m */
const err = (f, m) => { errs.push(`${f}: ${m}`); };
/** @param {string} f @param {string} m */
const warn = (f, m) => { warns.push(`${f}: ${m}`); };
/** @param {string} line */
const print = line => { process.stdout.write(`${line}\n`); };

/**
 * @param {string} rel
 * @returns {unknown}
 */
function readJson(rel) {
  try { return JSON.parse(readFileSync(path.join(root, rel), 'utf8')); }
  catch (e) { err(rel, `invalid JSON — ${e instanceof Error ? e.message : String(e)}`); return null; }
}

/**
 * Lower-cased words with punctuation dropped, for comparing two texts word for word.
 * @param {string} s
 */
const plain = s => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean).join(' ');

/** A run of this many identical words shared by the newest day's story and description warns. */
const ECHO_RUN = 8;
// The name is the page heading; past this many characters it wraps on a phone.
const NAME_AIM = 32;
// A stat label past this many characters (trimmed) squeezes the value column on a phone.
const LABEL_AIM = 18;

/** Newest-day stat `value` longer than this (trimmed) warns: it wraps to three lines on a phone. */
const VALUE_AIM = 48;

/** A bracketed hedge in a stat value ("240 km/h (estimated)", "(est.)", "(approx.)"); the hedge belongs in the value's own words. */
const HEDGE_PAREN = /\(\s*(?:estimated?|est\.?|approx(?:\.|imately)?|circa|ca\.)\s*\)/i;

/** Newest and previous `accent` closer than this (straight-line RGB distance, 0–441) warns. */
const ACCENT_NEAR = 48;

/**
 * Straight-line distance between two `#rrggbb` colours in RGB space.
 * @param {string} a @param {string} b
 */
function rgbDistance(a, b) {
  let sum = 0;
  for (const i of [1, 3, 5]) sum += (parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)) ** 2;
  return Math.sqrt(sum);
}

/** Three newest accents whose hues all sit within this many degrees of each other warn (one hue family, e.g. three reds). */
const HUE_FAMILY = 30;
/** Accents with less saturation than this (HSL, 0–1) are greys and belong to no hue family. */
const HUE_MIN_SAT = 0.25;

/**
 * Hue in degrees (0–360) of a `#rrggbb` colour, or null for a near-grey.
 * @param {string} hex
 */
function hueOf(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
  if (d === 0 || d / (1 - Math.abs(2 * l - 1)) < HUE_MIN_SAT) return null;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

/**
 * The first run of `n` consecutive words (after `plain()`) that appears in both texts, or ''.
 * @param {string} a @param {string} b @param {number} n
 */
function sharedRun(a, b, n) {
  const wa = plain(a).split(' '), hay = ` ${plain(b)} `;
  for (let i = 0; i + n <= wa.length; i++) {
    const run = wa.slice(i, i + n).join(' ');
    if (hay.includes(` ${run} `)) return run;
  }
  return '';
}

/** Mirrored pixel pairs a newest-day sprite may have differ before the symmetry warning. */
const SYM_SLACK = 2;
/** Rows (inclusive) where docs/SPRITES.md places the front and rear wheels, checked on the newest sprite. */
const WHEEL_BANDS = /** @type {const} */ ([[3, 6, "front"], [15, 18, "rear"]]);
/** Outer columns per side searched for `k` wheel pixels when comparing front and rear wheel width on the newest sprite. */
const WHEEL_COLS = 4;
/** Rows (inclusive) where docs/SPRITES.md places the tail lights; newest-day `r` pixels outside them warn. */
const TAIL_ROWS = /** @type {const} */ ([19, 21]);
/** RGB distance a newest-day ACCENT body colour should keep from the sprite's `k` wheel colour, so the wheels still read. */
const WHEEL_NEAR = 90;
/**
 * The lower-cased article title an English Wikipedia URL points at, or '' for any other URL.
 * @param {unknown} u
 */
function wikiArticle(u) {
  const m = /^https?:\/\/en\.(?:m\.)?wikipedia\.org\/wiki\/([^?#]+)/.exec(String(u ?? ''));
  if (!m) return '';
  try { return decodeURIComponent(m[1]).replace(/_/g, ' ').trim().toLowerCase(); } catch { return ''; }
}
/**
 * The canonical `https://en.wikipedia.org/wiki/<Title>` form of an English Wikipedia link written with another host
 * (mobile `en.m.`, `wikipedia.com`, `www.`, capitals) or `http:`, or '' when the URL is already canonical or not English Wikipedia.
 * @param {unknown} u
 */
function wikiCanonical(u) {
  const s = String(u ?? '');
  const m = /^https?:\/\/((?:en\.)?(?:m\.)?(?:www\.)?wikipedia\.(?:org|com))\/wiki\/(.+)$/i.exec(s);
  if (!m) return '';
  const fixed = `https://en.wikipedia.org/wiki/${m[2]}`;
  return fixed === s ? '' : fixed;
}
/**
 * True when a URL has no path beyond `/` and carries a query (`https://site.com/?p=123`): a blog's short link,
 * which credits as the bare site name in the footer. The article's permalink names the page.
 * @param {unknown} u
 */
function bareQuery(u) {
  try { const url = new URL(String(u ?? '')); return (url.pathname === '/' || url.pathname === '') && url.search.length > 1; } catch { return false; }
}
/**
 * A comparison key for a source URL: host lowercased without `www.`, path percent-decoded
 * (so `%5F` and `_` agree) and without a trailing slash, query kept, fragment dropped.
 * Two sources with one key are the same page written two ways. Null when it does not parse.
 * @param {unknown} u
 */
function pageKey(u) {
  try {
    const url = new URL(String(u ?? ''));
    let p = url.pathname;
    try { p = decodeURIComponent(p); } catch { /* keep it encoded */ }
    return `${url.hostname.toLowerCase().replace(/^www\./, '')}${p.replace(/\/+$/, '')}${url.search}`;
  } catch { return null; }
}
/**
 * True when a URL is on a blog repost host (`*.blogspot.com` and its country domains, `*.wordpress.com`),
 * where press releases are often copied; the original page credits better.
 * @param {unknown} u
 */
function repostHost(u) {
  try { return /(?:^|\.)(?:blogspot\.[a-z.]+|wordpress\.com)$/i.test(new URL(String(u ?? '')).hostname); } catch { return false; }
}
/**
 * True when a URL carries a percent-encoded Unicode replacement or object character (`%EF%BF%BD`, `%EF%BF%BC`),
 * left over from a title that was mangled before it was slugged; the footer shows it as a garbled link.
 * @param {unknown} u
 */
function mangledUrl(u) {
  return /%ef%bf%b[cd]/i.test(String(u ?? '')) || /[\uFFFC\uFFFD]/.test(String(u ?? ''));
}
/**
 * True when a URL's path ends in `about:blank` (search results sometimes return `.../article/about:blank`),
 * which would credit a broken page in the footer.
 * @param {unknown} u
 */
function blankTail(u) {
  try { return /about:blank\/?$/i.test(decodeURIComponent(new URL(String(u ?? '')).pathname)); } catch { return /about:blank\/?$/i.test(String(u ?? '')); }
}
/** Stat labels that name a measured quantity, whose value must carry a unit (`"620 kg"`, not `"620"`). */
const MEASURED_LABEL = /\b(?:power|torque|weight|mass|(?:top )?speed|0[–-]\d+(?: mph| km\/h)?|wheelbase|length|width|height|displacement|capacity|battery|range|fuel tank|motor)\b/i;
/**
 * True when a stat value has a number but no unit: no letter and no unit symbol (`%`, `°`, `″`, `'`, `"`) anywhere.
 * @param {string} v
 */
function unitless(v) {
  return /\d/.test(v) && !/[\p{L}%°″'"]/u.test(v);
}
/**
 * Four-digit years (1880–2049) a text mentions, in order.
 * @param {string} s
 * @returns {number[]}
 */
function yearsIn(s) {
  return [...s.matchAll(/\b(18[89]\d|19\d\d|20[0-4]\d)\b/g)].map(m => Number(m[1]));
}
/**
 * Whether `query` has a word, beyond the maker's own words, that also appears in `name` (both after `plain()`).
 * The caller skips it when `name` equals `maker` (the 1959 Shamrock), since then no model word exists to add.
 * @param {string} query @param {string} maker @param {string} name
 */
function modelWord(query, maker, name) {
  const mk = new Set(plain(maker).split(' ')), nm = new Set(plain(name).split(' '));
  return plain(query).split(' ').some(w => w && !mk.has(w) && nm.has(w));
}

/** Words a newest-day hook should stay within; past 30 already warns on every day. */
const HOOK_AIM = 25;

/**
 * @param {string} f
 * @param {DayFile} d
 * @param {boolean} [newest] the newest day file; style warnings past days can't act on are kept to it
 */
function checkDay(f, d, newest = false) {
  for (const k of /** @type {const} */ (['date', 'name', 'year', 'maker', 'class', 'hook', 'story', 'description', 'stats', 'sprite', 'game', 'sources']))
    if (d[k] === undefined || d[k] === null) err(f, `missing "${k}"`);
  if (d.date && !/^\d{4}-\d{2}-\d{2}$/.test(d.date)) err(f, `date must be YYYY-MM-DD, got "${d.date}"`);
  if (d.date && !f.includes('_template') && !f.endsWith('latest.json') && path.basename(f) !== `${d.date}.json`) err(f, `filename does not match date "${d.date}"`);
  if (d.year !== undefined && !(Number.isInteger(d.year) && d.year > 1880 && d.year < 2100)) err(f, `year must be an integer, got ${JSON.stringify(d.year)}`);
  if (d.class && !CLASSES.includes(d.class)) err(f, `class "${d.class}" not one of ${CLASSES.join(', ')}`);
  if (d.hook && words(d.hook) > 30) warn(f, `hook is ${words(d.hook)} words; keep it to one sentence`);
  if (newest && d.hook && words(d.hook) > HOOK_AIM && words(d.hook) <= 30) warn(f, `hook is ${words(d.hook)} words; aim for ${HOOK_AIM} or fewer so it reads as one breath`);
  if (newest && typeof d.hook === 'string' && splitSentences(d.hook).length > 1) warn(f, `hook is ${splitSentences(d.hook).length} sentences; docs/SCHEMA.md asks for one`);
  if (newest && typeof d.hook === 'string' && typeof d.description === 'string' && plain(d.hook) && plain(d.description).includes(plain(d.hook))) warn(f, 'description repeats the hook word for word; say it once, in the hook');
  if (newest && typeof d.story === 'string' && typeof d.description === 'string') { const run = sharedRun(d.story, d.description, ECHO_RUN); if (run) warn(f, `story and description share ${ECHO_RUN}+ words in a row ("${run}"); let each section say it in its own words`); }
  if (newest && typeof d.hook === 'string' && typeof d.story === 'string') { const run = sharedRun(d.hook, d.story, ECHO_RUN); if (run) warn(f, `hook and story share ${ECHO_RUN}+ words in a row ("${run}"); the hook is spoken first, so let the story tell it fresh`); }
  const storyWords = words(d.story);
  if (d.story && (storyWords < 100 || storyWords > 220)) err(f, `story is ${storyWords} words; target 120–180`);
  const descWords = words(d.description);
  if (d.description && (descWords < 40 || descWords > 120)) err(f, `description is ${descWords} words; target 60–90`);
  if (newest && d.story && storyWords >= 100 && storyWords <= 220 && (storyWords < 120 || storyWords > 180)) warn(f, `story is ${storyWords} words; aim for 120–180`);
  if (newest && d.description && descWords >= 40 && descWords <= 120 && (descWords < 60 || descWords > 90)) warn(f, `description is ${descWords} words; aim for 60–90`);
  for (const k of /** @type {const} */ (['hook', 'story', 'description'])) if (BANNED.test(d[k] ?? '')) err(f, `"${k}" mentions a game franchise; content must stand on its own`);

  if (Array.isArray(d.stats)) {
    if (d.stats.length < 3 || d.stats.length > 8) err(f, `stats has ${d.stats.length} items; target 5–7`);
    else if (newest && (d.stats.length < 5 || d.stats.length > 7)) warn(f, `${d.stats.length} stats; docs/SCHEMA.md asks for 5–7`);
    d.stats.forEach((s, i) => { if (!s || typeof s.label !== 'string' || typeof s.value !== 'string' || !s.label || !s.value) err(f, `stats[${i}] needs string label and value`); });
    d.stats.forEach((s, i) => { if (s && typeof s.label === 'string' && typeof s.value === 'string' && MEASURED_LABEL.test(s.label) && unitless(s.value)) warn(f, `stats[${i}] "${s.label}" is "${s.value}" with no unit; docs/SCHEMA.md asks values to carry units ("620 kg", "700 hp")`); });
    if (newest) d.stats.forEach((s, i) => { if (s && typeof s.label === 'string' && /[()]/.test(s.label)) warn(f, `stats[${i}].label "${s.label}" has parentheses; move the qualifier into "tag"`); });
    if (newest) d.stats.forEach((s, i) => { if (s && typeof s.label === 'string' && s.label.trim().length > LABEL_AIM) warn(f, `stats[${i}].label "${s.label.trim()}" is ${s.label.trim().length} characters; past about ${LABEL_AIM} it squeezes the value column on a phone, so shorten it and move the detail into the value`); });
    // One way to mark an estimate: say it in the value ("about 240 km/h", "an estimated 240 km/h"), not a bracket after it.
    if (newest) d.stats.forEach((s, i) => { if (s && typeof s.value === 'string' && HEDGE_PAREN.test(s.value)) warn(f, `stats[${i}].value "${s.value.trim()}" hedges in brackets; say it in the value instead ("about 240 km/h", "an estimated 240 km/h") so every estimate reads the same way`); });
    if (newest) d.stats.forEach((s, i) => { if (s && typeof s.value === 'string' && s.value.trim().length > VALUE_AIM) warn(f, `stats[${i}].value "${s.value.trim()}" is ${s.value.trim().length} characters; past about ${VALUE_AIM} it wraps to three lines on a phone, so trim it or split it with a tag`); });
    if (newest) {
      /** @type {Map<string, number>} */
      const pairs = new Map();
      d.stats.forEach((s, i) => {
        if (!s || typeof s.label !== 'string') return;
        const key = `${s.label.trim().toLowerCase()}\u0000${typeof s.tag === 'string' ? s.tag.trim().toLowerCase() : ''}`;
        const first = pairs.get(key);
        if (first === undefined) pairs.set(key, i);
        else warn(f, `stats[${i}] shares label "${s.label}"${typeof s.tag === 'string' && s.tag.trim() ? ` and tag "${s.tag}"` : ' (and no tag)'} with stats[${first}]; give one a tag that tells them apart`);
      });
      /** @type {Map<string, number>} */
      const labels = new Map();
      d.stats.forEach((s) => { if (s && typeof s.label === 'string') labels.set(s.label.trim().toLowerCase(), (labels.get(s.label.trim().toLowerCase()) ?? 0) + 1); });
      d.stats.forEach((s, i) => { if (s && typeof s.label === 'string' && typeof s.tag === 'string' && s.tag.trim() && labels.get(s.label.trim().toLowerCase()) === 1) warn(f, `stats[${i}] tags "${s.label}" with "${s.tag}" but no other stat shares that label; a tag tells apart figures that share one, so fold it into the value or drop it`); });
    }
    d.stats.forEach((s, i) => { if (s && s.tag !== undefined && (typeof s.tag !== 'string' || !s.tag.trim() || s.tag.length > STAT_TAG_MAX)) err(f, `stats[${i}].tag must be a non-empty string of at most ${STAT_TAG_MAX} chars`); });
  } else if (d.stats !== undefined) err(f, 'stats must be an array');

  if (d.photos !== undefined) {
    if (!Array.isArray(d.photos)) err(f, 'photos must be an array');
    else {
      if (d.photos.length > 3) warn(f, `${d.photos.length} photos; 2–3 is plenty`);
      d.photos.forEach((p, i) => {
        if (!isUrl(p?.url)) err(f, `photos[${i}].url must be an http(s) URL`);
        if (p?.thumb && !isUrl(p.thumb)) err(f, `photos[${i}].thumb must be an http(s) URL`);
        if (!p?.credit) err(f, `photos[${i}].credit missing (author attribution is required)`);
        if (!p?.license) err(f, `photos[${i}].license missing`);
        if (!isUrl(p?.source)) err(f, `photos[${i}].source must link to the file page`);
        if (p?.licenseUrl !== undefined && !isUrl(p.licenseUrl)) err(f, `photos[${i}].licenseUrl must be an http(s) URL`);
      });
    }
  }
  if (d.photoQuery !== undefined && (typeof d.photoQuery !== 'string' || d.photoQuery.trim().length < 4)) err(f, 'photoQuery must be a short search string like "Lancia Stratos HF"');
  if (d.wikiTitle !== undefined && (typeof d.wikiTitle !== 'string' || !d.wikiTitle.trim() || /^https?:|_/.test(d.wikiTitle))) err(f, 'wikiTitle must be the article title as written, like "Lancia Stratos" (not a URL, spaces not underscores)');
  if (!(Array.isArray(d.photos) && d.photos.length) && !d.photoQuery && !d.wikiTitle) warn(f, 'no photos, photoQuery or wikiTitle; the page will have no pictures');
  if (newest && d.wikiTitle === undefined) warn(f, 'no wikiTitle; set it to the English Wikipedia article about this exact car (from a search result URL) if one exists, since its lead image is the most reliable photo');
  if (newest && typeof d.wikiTitle === 'string' && d.wikiTitle.trim() && Array.isArray(d.sources)) {
    const want = d.wikiTitle.trim().toLowerCase();
    const titles = d.sources.map(wikiArticle).filter(Boolean);
    if (!titles.includes(want)) warn(f, `wikiTitle "${d.wikiTitle.trim()}" matches no en.wikipedia.org/wiki/... URL in sources${titles.length ? ` (found ${titles.map(t => `"${t}"`).join(', ')})` : ''}; take the title from the article's URL and list that article in sources so it is credited`);
  }
  if (newest && Array.isArray(d.sources)) for (const u of d.sources) {
    const fixed = wikiCanonical(u);
    if (fixed) warn(f, `source "${u}" is a non-canonical Wikipedia link; use "${fixed}" so the footer credits the real article and the wikiTitle check can see it`);
  }
  // `country` is optional and printed after the maker ("Renault · France"); a non-string or blank value would print as junk or vanish.
  if (d.country !== undefined && (typeof d.country !== 'string' || !d.country.trim())) err(f, 'country must be a non-empty string when set');
  // A slip in `year` shows in the heading; the story and description usually name the car's years, so a year outside them all is suspect. Newest only.
  if (newest && typeof d.year === 'number' && Number.isInteger(d.year)) {
    const year = d.year;
    const ys = yearsIn(`${typeof d.story === 'string' ? d.story : ''} ${typeof d.description === 'string' ? d.description : ''}`);
    if (ys.length && (year < Math.min(...ys) || year > Math.max(...ys))) warn(f, `year ${year} falls outside the years the story and description mention (${Math.min(...ys)}–${Math.max(...ys)}); check the heading year for a slip, or name it in the text`);
  }
  if (newest && d.country === undefined) warn(f, 'no country; set it (e.g. "Japan") so the maker line on the page says where the car comes from');
  if (newest && typeof d.photoQuery === 'string' && typeof d.maker === 'string' && plain(d.maker) && !` ${plain(d.photoQuery)} `.includes(` ${plain(d.maker)} `)) warn(f, `photoQuery "${d.photoQuery}" does not mention the maker (${d.maker}); Commons titles name it, so the page search needs it`);
  if (newest && typeof d.name === 'string' && typeof d.maker === 'string' && d.maker.trim() && d.name.trim().toLowerCase().startsWith(`${d.maker.trim().toLowerCase()} `)) warn(f, `name "${d.name}" starts with the maker (${d.maker}); the page shows the maker under the name, so drop it (a hyphenated designation like "GAZ-64" is fine)`);
  if (newest && typeof d.name === 'string' && d.name.trim().length > NAME_AIM) warn(f, `name "${d.name}" is ${d.name.trim().length} characters; the heading wraps on a phone past about ${NAME_AIM}, so move the detail into the story or a stat`);
  if (newest && typeof d.photoQuery === 'string' && d.photoQuery.trim() && d.photoQuery.trim().split(/\s+/).length < 2) warn(f, `photoQuery "${d.photoQuery.trim()}" is one word; Commons then matches far too broadly, so use "<maker> <model>"`);
  if (newest && typeof d.photoQuery === 'string' && typeof d.name === 'string' && typeof d.maker === 'string' && plain(d.name) !== plain(d.maker) && !modelWord(d.photoQuery, d.maker, d.name)) warn(f, `photoQuery "${d.photoQuery}" has no word beyond the maker that is also in the name ("${d.name}"); Commons matches the model words, so name the model as the heading does`);
  if (newest && typeof d.photoQuery === 'string' && /^(19|20)\d\d\b/.test(d.photoQuery.trim())) warn(f, `photoQuery "${d.photoQuery}" starts with a year; Commons file titles rarely carry one, so leave it out ("<maker> <model>")`);

  if (d.sprite) {
    const sp = d.sprite;
    if (sp.w !== 16 || sp.h !== 24) err(f, `sprite must be 16×24, got ${sp.w}×${sp.h}`);
    if (!sp.palette || typeof sp.palette !== 'object') err(f, 'sprite.palette must be an object of char → color');
    if (!Array.isArray(sp.rows)) err(f, 'sprite.rows must be an array of strings');
    else {
      if (sp.rows.length !== sp.h) err(f, `sprite has ${sp.rows.length} rows, expected ${sp.h}`);
      sp.rows.forEach((r, i) => {
        if (typeof r !== 'string' || r.length !== sp.w) err(f, `sprite row ${i} is ${typeof r === 'string' ? r.length : typeof r} chars, expected ${sp.w}`);
        else for (const ch of r) if (ch !== '.' && sp.palette && !(ch in sp.palette)) err(f, `sprite row ${i} uses "${ch}" which is not in palette`);
      });
      const filled = sp.rows.join('').replace(/\./g, '').length;
      if (filled < 120) warn(f, `sprite only has ${filled} filled pixels; it may look like a smudge`);
      else if (newest && filled > 260) warn(f, `sprite has ${filled} filled pixels; docs/SPRITES.md aims for 130–260`);
      // A palette key no row draws is usually a typo in the rows; newest only.
      if (newest && sp.palette && typeof sp.palette === 'object') {
        const drawn = sp.rows.filter((r) => typeof r === 'string').join('');
        for (const k of Object.keys(sp.palette)) if (!drawn.includes(k)) warn(f, `sprite palette key "${k}" is never drawn; a stray colour is usually a typo in the rows, so use it or drop it`);
      }
      // docs/SPRITES.md asks for a symmetrical top-down car; a stray pixel or two is fine, more is usually a slip. Newest only.
      if (newest) {
        let off = 0;
        for (const r of sp.rows) if (typeof r === 'string' && r.length === sp.w) for (let x = 0; x < sp.w / 2; x++) if (r[x] !== r[sp.w - 1 - x]) off++;
        if (off > SYM_SLACK) warn(f, `sprite is not left–right symmetric (${off} mirrored pixel pairs differ, aim for ${SYM_SLACK} or fewer); docs/SPRITES.md asks for symmetry, so check the rows for a slip`);
        // docs/SPRITES.md puts the wheels, drawn in `k`, in rows 3–6 and 15–18; a band with none usually means a shifted or recoloured wheel.
        for (const [from, to, what] of WHEEL_BANDS) {
          const band = sp.rows.slice(from, to + 1).filter((r) => typeof r === 'string').join('');
          if (!band.includes('k')) warn(f, `sprite has no "k" wheel pixels in rows ${from}–${to}; docs/SPRITES.md puts the ${what} wheels there in near-black "k"`);
        }
        // Front and rear wheels drawn at different widths usually mean a slip in one row; deliberately wider rear tyres can ignore it.
        const wheelWidth = (/** @type {number} */ from, /** @type {number} */ to) => Math.max(0, ...sp.rows.slice(from, to + 1).filter((r) => typeof r === 'string').map((r) => [...r.slice(0, WHEEL_COLS)].filter((c) => c === 'k').length));
        const [[ff, ft], [rf, rt]] = WHEEL_BANDS;
        const front = wheelWidth(ff, ft), rear = wheelWidth(rf, rt);
        if (front && rear && front !== rear) warn(f, `sprite front wheels are ${front} px wide and rear wheels ${rear} px (the "k" pixels in the outer ${WHEEL_COLS} columns of rows ${ff}–${ft} and ${rf}–${rt}); a lopsided pair usually means a slip in one row, so match them unless the rear tyres really are wider`);
        // docs/SPRITES.md puts the red `r` tail lights in rows 19–21; an `r` elsewhere is usually a shifted tail or a mislabelled colour.
        if (sp.palette && 'r' in sp.palette) {
          const stray = sp.rows.flatMap((r, i) => (typeof r === 'string' && r.includes('r') && (i < TAIL_ROWS[0] || i > TAIL_ROWS[1]) ? [i] : []));
          if (stray.length) warn(f, `sprite draws "r" tail-light pixels in row${stray.length > 1 ? 's' : ''} ${stray.join(', ')}; docs/SPRITES.md puts the tail lights in rows ${TAIL_ROWS[0]}–${TAIL_ROWS[1]}, so move them or give other red details their own key`);
        }
        // A sprite that never draws the accent leaves the car card and the page colour unrelated; a palette hex equal to game.accent counts.
        if (sp.palette && typeof sp.palette === 'object') {
          const drawn = sp.rows.filter((r) => typeof r === 'string').join('');
          const acc = typeof d.game?.accent === 'string' ? d.game.accent.toLowerCase() : '';
          const tied = Object.entries(sp.palette).some(([k, v]) => drawn.includes(k) && typeof v === 'string' && (v === 'ACCENT' || v === 'ACCENT_LIGHT' || (acc && v.toLowerCase() === acc)));
          if (!tied) warn(f, 'sprite never draws ACCENT or ACCENT_LIGHT (or game.accent itself); the car card glows in the accent, so put it on a stripe, the nose or a wing to tie the car to the page colour');
        }
        // A dark ACCENT body next to near-black `k` wheels hides them on the road; ACCENT_LIGHT is lighter, so only ACCENT is checked.
        const wheel = sp.palette?.k, accent = d.game?.accent;
        if (typeof wheel === 'string' && HEX_COLOR.test(wheel) && typeof accent === 'string' && HEX_COLOR.test(accent) && Object.values(sp.palette).includes('ACCENT')) {
          const gap = rgbDistance(accent, wheel);
          if (gap < WHEEL_NEAR) warn(f, `game.accent ${accent} is close to the "k" wheel colour ${wheel} (distance ${Math.round(gap)}, aim for ${WHEEL_NEAR}+); the wheels vanish into the body, so lighten the accent or draw the body in ACCENT_LIGHT`);
        }
      }
    }
    if (sp.palette) for (const [k, v] of Object.entries(sp.palette)) if (k.length !== 1 || !(v === 'ACCENT' || v === 'ACCENT_LIGHT' || HEX_COLOR.test(v))) err(f, `palette "${k}": "${v}" must be #rrggbb, ACCENT or ACCENT_LIGHT`);
  }

  if (d.game) {
    const gm = d.game;
    if (gm.obstacle && !OBSTACLES.includes(gm.obstacle)) err(f, `game.obstacle "${gm.obstacle}" not one of ${OBSTACLES.join(', ')}`);
    if (gm.scenery && !SCENERY.includes(gm.scenery)) err(f, `game.scenery "${gm.scenery}" not one of ${SCENERY.join(', ')}`);
    if (gm.weather !== undefined && !WEATHER.includes(gm.weather)) err(f, `game.weather "${gm.weather}" not one of ${WEATHER.join(', ')}`);
    if (gm.laneCount !== undefined && !LANE_COUNTS.includes(gm.laneCount)) err(f, 'game.laneCount must be 2, 3 or 4');
    if (gm.baseSpeed !== undefined && !(gm.baseSpeed >= 0.6 && gm.baseSpeed <= 1.6)) err(f, 'game.baseSpeed must be between 0.6 and 1.6');
    if (gm.curve !== undefined && !(Number.isFinite(gm.curve) && gm.curve >= 0 && gm.curve <= 1)) err(f, 'game.curve must be between 0 and 1');
    if (gm.grip !== undefined && !(Number.isFinite(gm.grip) && gm.grip >= 0 && gm.grip <= 1)) err(f, 'game.grip must be between 0 and 1');
    if (gm.gears !== undefined && !(Number.isInteger(gm.gears) && (gm.gears === 0 || (gm.gears >= 3 && gm.gears <= 8)))) err(f, 'game.gears must be 0 (a CVT) or a whole number from 3 to 8');
    if (gm.accent && !HEX_COLOR.test(gm.accent)) err(f, 'game.accent must be #rrggbb');
    if (gm.stars && !(Array.isArray(gm.stars) && gm.stars.length === 3 && gm.stars.every((n, i, a) => Number.isFinite(n) && (i === 0 || n > a[i - 1])))) err(f, 'game.stars must be 3 ascending numbers');
  }

  if (Array.isArray(d.sources)) {
    if (!d.sources.length) err(f, 'sources is empty');
    else if (newest && d.sources.length < 2) warn(f, 'only one source; cite every page the text and numbers came from (2–4 is normal)');
    else if (newest && (d.sources.length < 2 || d.sources.length > 4)) warn(f, `${d.sources.length} sources; docs/SCHEMA.md asks for 2–4`);
    d.sources.forEach((s, i) => { if (!isUrl(s)) err(f, `sources[${i}] must be an http(s) URL`); });
    if (newest) {
      const seen = new Set();
      d.sources.forEach((s, i) => {
        if (typeof s !== 'string') return;
        if (seen.has(s)) warn(f, `sources[${i}] repeats an earlier URL`);
        else { const key = pageKey(s), j = key ? (d.sources ?? []).findIndex((t, k) => k < i && typeof t === 'string' && t !== s && pageKey(t) === key) : -1; if (j >= 0) warn(f, `sources[${i}] "${s}" is the same page as sources[${j}] written another way (www., a trailing slash, a #fragment or a percent-escape like %5F); keep one, since the footer would credit it twice`); }
        seen.add(s);
        if (isUrl(s) && !s.startsWith('https://')) warn(f, `sources[${i}] is not https`);
        if (isUrl(s) && repostHost(s)) warn(f, `sources[${i}] "${s}" is on a blog repost host; cite the original press or article page instead if you can find it`);
        if (isUrl(s) && mangledUrl(s)) warn(f, `sources[${i}] "${s}" contains a mangled character (%EF%BF%BD or %EF%BF%BC); find the page's clean permalink`);
        if (isUrl(s) && blankTail(s)) warn(f, `sources[${i}] "${s}" ends in about:blank, a broken link from a search result; drop that tail and cite the article's own URL`);
        if (isUrl(s) && bareQuery(s)) warn(f, `sources[${i}] "${s}" is a bare query link with no page path; the footer would credit only the site, so use the article's permalink if you know it`);
      });
    }
  } else if (d.sources !== undefined) err(f, 'sources must be an array of URLs');
}

// --- day files
const daysDir = path.join(root, 'days');
const dayFiles = readdirSync(daysDir).filter(n => /^\d{4}-\d{2}-\d{2}\.json$/.test(n)).sort().reverse();
for (const n of dayFiles) { const d = readJson(`days/${n}`); if (d) checkDay(`days/${n}`, /** @type {DayFile} */ (d), n === dayFiles[0]); }
const template = readJson('days/_template.json');
if (template) checkDay('days/_template.json', /** @type {DayFile} */ (template));

// --- index + latest
const index = readJson('days/index.json');
if (index) {
  if (!Array.isArray(index)) err('days/index.json', 'must be an array');
  else {
    const entries = /** @type {IndexEntry[]} */ (index);
    const dates = entries.map(e => e.date);
    if (dates.join() !== [...dates].sort().reverse().join()) err('days/index.json', 'entries must be newest first');
    if (new Set(dates).size !== dates.length) err('days/index.json', 'duplicate dates');
    const names = entries.map(e => (e.name ?? '').toLowerCase());
    if (new Set(names).size !== names.length) err('days/index.json', 'duplicate car names — each day must be a different car');
    entries.forEach((e, i) => {
      if (!e.date || !e.name || !e.class) err('days/index.json', `entry ${i} needs date, name, class`);
      if (e.date && !existsSync(path.join(daysDir, `${e.date}.json`))) err('days/index.json', `entry ${e.date} has no days/${e.date}.json`);
      else if (e.date) {
        const day = /** @type {DayFile | null} */ (readJson(`days/${e.date}.json`));
        // The garage lists from the index alone, so it must say what the day page says.
        if (day) for (const k of /** @type {const} */ (['name', 'year', 'class'])) if (e[k] !== day[k]) err('days/index.json', `entry ${e.date}: ${k} ${JSON.stringify(e[k])} does not match ${JSON.stringify(day[k])} in days/${e.date}.json`);
        // Optional maker (garage rows name it, as the tab title does); when present it must match the day file.
        if (e.maker !== undefined && (typeof e.maker !== 'string' || (day && e.maker !== day.maker))) err('days/index.json', `entry ${e.date}: maker ${JSON.stringify(e.maker)} does not match ${JSON.stringify(day?.maker)} in days/${e.date}.json`);
        if (e.accent !== undefined) {
          if (typeof e.accent !== 'string' || !HEX_COLOR.test(e.accent)) err('days/index.json', `entry ${e.date}: accent must be #rrggbb`);
          else if (day && day.game?.accent?.toLowerCase() !== e.accent.toLowerCase()) err('days/index.json', `entry ${e.date}: accent ${e.accent} does not match game.accent in days/${e.date}.json`);
        }
      }
    });
    for (const n of dayFiles) if (!dates.includes(n.replace('.json', ''))) err('days/index.json', `missing entry for days/${n}`);
    // Back-to-back days in similar colours look alike in the garage and the game; newest only.
    const [cur, prev] = entries;
    // Every entry carries a maker since 2026-12-24; the newest one missing it means the garage row quietly drops back to year and name.
    if (cur && cur.maker === undefined) warn('days/index.json', `entry ${cur.date}: no maker; copy it from days/${cur.date}.json so the garage row names it`);
    if (cur && prev && typeof cur.accent === 'string' && typeof prev.accent === 'string' && HEX_COLOR.test(cur.accent) && HEX_COLOR.test(prev.accent)) {
      const gap = rgbDistance(cur.accent, prev.accent);
      if (gap < ACCENT_NEAR) warn('days/index.json', `entry ${cur.date}: accent ${cur.accent} is close to the previous day's ${prev.accent} (distance ${Math.round(gap)}, aim for ${ACCENT_NEAR}+); pick a colour that sets the day apart`);
    }
    // Three newest accents in one hue family (red, red, red) make the garage a stripe of one colour; newest three only.
    const three = entries.slice(0, 3).map((e) => (typeof e.accent === 'string' && HEX_COLOR.test(e.accent) ? hueOf(e.accent) : null));
    if (three.length === 3 && three.every((h) => h !== null)) {
      const hs = /** @type {number[]} */ (three);
      const apart = (/** @type {number} */ x, /** @type {number} */ y) => Math.min(Math.abs(x - y), 360 - Math.abs(x - y));
      const spread = Math.max(apart(hs[0], hs[1]), apart(hs[0], hs[2]), apart(hs[1], hs[2]));
      if (spread <= HUE_FAMILY) warn('days/index.json', `entry ${cur.date}: accents ${entries.slice(0, 3).map((e) => e.accent).join(', ')} are three days in one hue family (hues within ${Math.round(spread)}°, aim for more than ${HUE_FAMILY}°); pick a colour from another family`);
    }
    // Back-to-back days with the same obstacle and scenery play alike; newest only.
    if (cur && prev && cur.date && prev.date && existsSync(path.join(daysDir, `${cur.date}.json`)) && existsSync(path.join(daysDir, `${prev.date}.json`))) {
      const g = /** @type {DayFile | null} */ (readJson(`days/${cur.date}.json`))?.game;
      const pg = /** @type {DayFile | null} */ (readJson(`days/${prev.date}.json`))?.game;
      if (g && pg && g.obstacle && g.scenery && g.obstacle === pg.obstacle && g.scenery === pg.scenery) warn(`days/${cur.date}.json`, `game.obstacle "${g.obstacle}" and game.scenery "${g.scenery}" repeat the previous day's pair; change one so the game feels different from day to day`);
    }
    const latest = readJson('days/latest.json');
    const newest = entries[0];
    if (latest && newest) {
      if (/** @type {DayFile} */ (latest).date !== newest.date) err('days/latest.json', `date ${/** @type {DayFile} */ (latest).date} does not match newest index entry ${newest.date}`);
      const src = readFileSync(path.join(daysDir, `${newest.date}.json`), 'utf8');
      if (JSON.stringify(JSON.parse(src)) !== JSON.stringify(latest)) err('days/latest.json', `content differs from days/${newest.date}.json — copy it again`);
    }
  }
}

// --- syntax (package.json declares "type": "module", so node --check parses the .js files as ESM)
for (const f of [...BROWSER_MODULES, ...SCRIPTS]) {
  const abs = path.join(root, f);
  if (!existsSync(abs)) { err(f, 'missing'); continue; }
  try { execFileSync(process.execPath, ['--check', abs], { stdio: 'pipe' }); }
  catch (e) { err(f, `syntax error\n${String(e instanceof Error && 'stderr' in e ? e.stderr : e).trim()}`); }
}

// --- types (tsc over the JSDoc-annotated modules; needs `npm install` once)
const tsc = path.join(root, 'node_modules', 'typescript', 'bin', 'tsc');
if (existsSync(tsc)) {
  try { execFileSync(process.execPath, [tsc, '-p', path.join(root, 'jsconfig.json')], { stdio: 'pipe', cwd: root }); }
  catch (e) { err('types', `tsc reported errors\n${String(e instanceof Error && 'stdout' in e ? e.stdout : e).trim()}`); }
} else warn('types', 'typescript is not installed; run `npm install` to enable the type check');

// --- console output is not allowed in page code
for (const f of BROWSER_MODULES) {
  const src = readFileSync(path.join(root, f), 'utf8');
  if (/\bconsole\.\w+\(/.test(src)) err(f, 'console.* call in page code');
  if (!src.startsWith('// @ts-check')) err(f, 'must start with // @ts-check');
}

// --- every class the validator accepts needs a friendly label (classLabel echoes an unknown class back)
for (const c of CLASSES) if (classLabel(c) === c) err('classes.js', `CLASS_LABEL has no label for "${c}"`);

// --- local references in html
for (const f of ['index.html', 'archive.html']) {
  const html = readFileSync(path.join(root, f), 'utf8');
  for (const m of html.matchAll(/(?:src|href)="([^"#?:]+)"/g)) {
    const ref = m[1];
    if (ref === './' || ref.endsWith('/')) continue;
    if (!existsSync(path.join(root, ref))) err(f, `references missing file "${ref}"`);
  }
}

// --- weight
const total = CORE_FILES.reduce((sum, f) => existsSync(path.join(root, f)) ? sum + statSync(path.join(root, f)).size : sum, 0);
if (total > MAX_CORE_KB * 1024) warn('page', `core files total ${(total / 1024).toFixed(0)} KB; keep the engine lean`);

for (const w of warns) print(`warn  ${w}`);
for (const e of errs) print(`ERROR ${e}`);
print(errs.length ? `\n${errs.length} error(s), ${warns.length} warning(s)` : `ok — ${dayFiles.length} day(s), ${warns.length} warning(s)`);
process.exit(errs.length ? 1 : 0);
