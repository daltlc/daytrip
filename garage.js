// @ts-check
/* Daytrip — the garage: every past day, newest first. */
/** @import { IndexEntry } from './types.js' */
import { el, must } from './dom.js';
import { classLabel } from './classes.js';
import { carTitle } from './text.js';
import { recentPicks, rememberPick } from './storage.js';

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

/** The days the list is showing right now (all, or one class); the surprise link draws from these. @type {IndexEntry[]} */
let shown = [];
/** The class filter that is on ('' for all), so the surprise link can name it. */
let shownClass = '';
/** The search box's text, trimmed and lower-cased ('' for none): matched against each row's `carTitle()`. */
let shownQuery = '';
/** Puts the surprise link back to its plain label; `show()` calls it whenever the filter changes the list. */
let resetSurprise = () => {};

/**
 * The day's accent dot, as in the list rows: an entry without a usable accent gets an empty ring.
 * @param {IndexEntry} day
 * @returns {HTMLSpanElement}
 */
function swatchFor(day) {
  const swatch = el('span', { class: 'g-swatch', 'aria-hidden': 'true' });
  if (day.accent && HEX_COLOR.test(day.accent)) swatch.style.backgroundColor = day.accent;
  return swatch;
}

/** @param {IndexEntry} day */
const dayHref = day => `index.html?d=${encodeURIComponent(day.date)}`;

/**
 * The date of the day page that sent you here, read from `document.referrer`: its `?d=`, or the newest
 * day for a bare day page. Anything else (another site, the garage itself, no referrer) gives ''.
 * @param {string} newest the newest date in the index, which a day page without `?d=` shows
 * @returns {string}
 */
function cameFrom(newest) {
  try {
    const url = new URL(document.referrer);
    if (url.origin !== location.origin || url.pathname.endsWith('archive.html')) return '';
    return url.searchParams.get('d') || newest;
  } catch {
    // No referrer (typed URL, privacy settings) is an empty string, which `new URL` rejects: nothing to skip.
    return '';
  }
}

/**
 * "Surprise me": jumps to a random car from the list as it is filtered right now, never the day you came from,
 * and not one of the last few cars it picked this session while others are left. The pick happens on click, so
 * every tap is a fresh draw; with nothing shown it just goes to today. When the list shows only the car you came
 * from, the first tap says so ("No other Rally car yet · Back to the …") and the next one goes back to it.
 * @param {string} skip the date to leave out of the draw ('' for none)
 * @returns {HTMLAnchorElement}
 */
function surpriseLink(skip) {
  const label = 'Surprise me →';
  const link = el('a', { class: 'g-surprise', href: 'index.html' }, label);
  // The date the link has said it will go back to; the next tap follows it rather than relabelling again.
  let backTo = '';
  resetSurprise = () => {
    if (!backTo) return;
    backTo = '';
    link.textContent = label;
    link.href = 'index.html';
  };
  link.addEventListener('click', e => {
    const others = shown.filter(d => d.date !== skip);
    const only = others.length ? undefined : shown.find(d => d.date === skip);
    if (only) {
      // The list shows only the car you came from: say so once instead of quietly linking back to it.
      if (backTo === only.date) return;
      e.preventDefault();
      backTo = only.date;
      const what = shownClass ? `${classLabel(shownClass)} car` : 'car';
      // The car's own accent dot sits before its name, so the label reads like its row in the list below.
      link.replaceChildren(`No other ${what} yet · Back to the `, swatchFor(only), `${only.name} →`);
      link.href = dayHref(only);
      return;
    }
    const recent = recentPicks();
    const fresh = others.filter(d => !recent.includes(d.date));
    const pool = fresh.length ? fresh : others;
    if (!pool.length) return;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    rememberPick(pick.date);
    link.href = dayHref(pick);
  });
  return link;
}

/**
 * @param {IndexEntry} day
 * @returns {HTMLLIElement}
 */
function row(day) {
  const href = dayHref(day);
  // Always present so the grid columns line up.
  return el('li', {}, el('a', { href },
    el('span', { class: 'g-date' }, day.date),
    swatchFor(day),
    el('span', { class: 'g-name' }, carTitle(day)),
    el('span', { class: 'badge' }, day.class)));
}

/**
 * The line under the heading: how many cars, and how many of them a filter or search is showing.
 * @param {number} shown
 * @param {number} total
 * @param {string} cls the active class, or '' for all
 * @param {string} [query] the search text, or '' for none
 * @returns {string}
 */
function countLine(shown, total, cls, query = '') {
  const cars = total === 1 ? 'car' : 'cars';
  const what = [cls ? classLabel(cls) : '', query ? `“${query}”` : ''].filter(Boolean).join(', ');
  return what ? `${shown} of ${total} ${cars} · ${what}, newest first.` : `${total} ${cars} so far, newest first.`;
}

/**
 * Does this row's title ("1936 Allard Special (CLK 5)") contain the search text? Empty text matches every row.
 * @param {IndexEntry} day
 * @param {string} query trimmed and lower-cased
 * @returns {boolean}
 */
const matches = (day, query) => !query || carTitle(day).toLowerCase().includes(query);

/**
 * Filter chips: "all" plus every class in the list, in order of first appearance (newest first).
 * Each chip carries its friendly label (classes.js) and count ("Rally · 2"; "all" counts every day).
 * Tapping one shows only that class; the choice rides in `?class=` so a filtered garage can be linked.
 * @param {IndexEntry[]} days
 * @param {HTMLElement} list
 * @param {HTMLElement | null} count the line under the heading, kept in step with the filter
 * @returns {HTMLElement}
 */
function filters(days, list, count) {
  /** @type {string[]} */
  const classes = [...new Set(days.map(d => d.class).filter(Boolean))];
  /** @type {Map<string, number>} */
  const counts = new Map();
  for (const d of days) if (d.class) counts.set(d.class, (counts.get(d.class) ?? 0) + 1);
  const asked = new URLSearchParams(location.search).get('class');
  let current = asked && classes.includes(asked) ? asked : '';
  const bar = el('div', { class: 'g-filters', role: 'group', 'aria-label': 'Filter by class' });
  /** @type {HTMLButtonElement[]} */
  const chips = [];
  const show = () => {
    shown = days.filter(d => (!current || d.class === current) && matches(d, shownQuery));
    shownClass = current;
    resetSurprise();
    if (shown.length) list.replaceChildren(...shown.map(row));
    else list.replaceChildren(el('li', { class: 'muted' }, 'No car matches that search.'));
    if (count) count.textContent = countLine(shown.length, days.length, current, shownQuery);
    for (const chip of chips) chip.setAttribute('aria-pressed', String(chip.value === current));
  };
  for (const cls of ['', ...classes]) {
    const chip = el('button', {
      type: 'button', class: 'g-chip', value: cls,
      onclick: () => {
        current = current === cls ? '' : cls;
        const url = new URL(location.href);
        if (current) url.searchParams.set('class', current); else url.searchParams.delete('class');
        history.replaceState(null, '', url);
        show();
      },
    }, `${cls ? classLabel(cls) : 'all'} · ${cls ? counts.get(cls) ?? 0 : days.length}`);
    chips.push(chip);
  }
  // Search by maker or name: typing narrows whatever the chips show; the text rides in `?q=`
  // (dropped when empty) so a searched garage can be linked, like `?class=`.
  const search = el('input', {
    type: 'search', class: 'g-search', placeholder: 'Search maker or name',
    'aria-label': 'Search cars by maker or name', autocomplete: 'off', spellcheck: 'false',
  });
  search.value = (new URLSearchParams(location.search).get('q') ?? '').trim().slice(0, 80);
  shownQuery = search.value.toLowerCase();
  search.addEventListener('input', () => {
    shownQuery = search.value.trim().toLowerCase();
    const url = new URL(location.href);
    const q = search.value.trim();
    if (q) url.searchParams.set('q', q); else url.searchParams.delete('q');
    history.replaceState(null, '', url);
    show();
  });
  bar.replaceChildren(...chips, search);
  show();
  return bar;
}

async function main() {
  const list = must('#list');
  // Optional: an older archive.html without the line still gets its list.
  const count = document.querySelector('#count');
  const counter = count instanceof HTMLElement ? count : null;
  try {
    const res = await fetch(`days/index.json?v=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    /** @type {IndexEntry[]} */
    const days = await res.json();
    if (!days.length) { list.replaceChildren(el('li', { class: 'muted' }, 'Nothing here yet.')); return; }
    shown = days;
    list.before(surpriseLink(cameFrom(days[0].date)));
    // A class with one car still gets a chip; the bar only stays hidden for a single-class garage.
    if (new Set(days.map(d => d.class)).size > 1) list.before(filters(days, list, counter));
    else {
      list.replaceChildren(...days.map(row));
      if (counter) counter.textContent = countLine(days.length, days.length, '');
    }
  } catch {
    list.replaceChildren(el('li', { class: 'muted' }, 'Could not load the garage list.'));
  }
}

void main();
