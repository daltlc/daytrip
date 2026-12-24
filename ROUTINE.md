# Daytrip — the daily run

You are building today's Daytrip: one real car, a short story, numbers, photos, a pixel sprite, and one small engine improvement. Work in this repo. Everything you need is here. Finish in one pass and push.

## 0. Orient
- `git pull --ff-only`, then `npm install --no-audit --no-fund` (TypeScript for the type check; dev only, nothing ships). If the install fails, continue; the validator will warn instead of type-checking.
- Get today's date in Pacific time: `TZ=America/Los_Angeles date +%F` (the file name and `date` field use this). If `days/<date>.json` already exists, skip steps 1–3 and only do the engine improvement.
- Read `NOTES.md` (the last entry and its "Next up" list), `docs/SCHEMA.md`, `docs/SPRITES.md`, `docs/GAME.md`. Skim `app.js`.

## 1. Pick the car
- Run `node scripts/roll.mjs`. It prints a random brief: a class (hard rule; never one used in the last 5 days, which it lists on the `Recent:` line, with a `Counts:` line of days per class and a `Last:` line of the last date each class was used underneath), plus a decade, a region and an angle (strong hints), and the list of cars already covered.
- Search the web from that brief (2–3 WebSearch queries with different phrasings) and choose ONE specific, real, well-documented car that fits it and is not already covered. Prefer a car an enthusiast would be delighted to discover over the most famous car in that class. Be specific: "1999 Nissan Skyline GT-R V-Spec (R34)", not "a Skyline". A different generation of a covered model is fine only if it has its own story.
- If nothing good turns up, relax the hints in the order the `Relax:` line gives (never the class), or roll again (at most 3 rolls). In NOTES.md write "the roll was <class> / <decade> / <region> / <angle>." and, if you dropped the angle, the region or the decade, the words "relaxed the angle", "relaxed the region" or "relaxed the decade" (each in full, even when you drop two) on the same Content line: `roll.mjs` reads those to draw that angle, region or decade less often for the next 10 days. Never keep a candidate list in the repo; the daily surprise is the point.

## 2. Research
- Use WebSearch and WebFetch. Two to four solid sources (manufacturer heritage pages, Wikipedia, reputable motoring press, museum pages).
- Collect: one angle for the story, the plain description, 5–7 stats with units, and the source URLs.
- Never invent a number. If a stat is disputed or missing, leave it out.
- Network in this sandbox: WebSearch works. WebFetch to Wikipedia, Wikimedia Commons and most motoring sites is blocked by the egress proxy. Do not probe, inspect or work around the proxy; search-result snippets plus manufacturer pages that do load are enough.
- Photos: set `"photoQuery": "<maker> <model>"` (no year) and, when an English Wikipedia article about this exact car exists, `"wikiTitle"` to its title (take it from an `en.wikipedia.org/wiki/...` search result URL; see docs/SCHEMA.md for when to leave it out). Leave `"photos": []`. The page finds and attributes the photos itself when viewed; this sandbox cannot reach Wikimedia, so do not try to fetch them here.

## 3. Write `days/YYYY-MM-DD.json`
- Follow `docs/SCHEMA.md` exactly. Voice: a warm, curious guide talking to a friend on a morning drive. Short sentences (it is read aloud). Second person is fine. No filler, no "in conclusion".
- `hook`: one sentence, the most surprising true thing.
- `story`: 120–180 words, one angle.
- `description`: 60–90 words.
- Draw the `sprite` per `docs/SPRITES.md`. Match the real livery or a famous color.
- Set `game.obstacle`, `game.scenery`, `game.accent` to match the car's world (see `docs/GAME.md`).
- Copy the file to `days/latest.json` (exact copy). Prepend `{date, name, year, maker, class, accent}` to `days/index.json` (`accent` is `game.accent`, for the garage swatch).
- Content rule: no game franchise names, characters or events. The validator rejects them.

## 4. Improve the engine (one thing)
- Choose the top item from the last "Next up" list in `NOTES.md`, or fix a bug you noticed reading `app.js`. One improvement, finished and small. Do not start a rewrite.
- Any new day-file field must be optional with a fallback. Old days must still render.
- If you touch obstacle or scenery types, update `scripts/check.mjs` and `docs/GAME.md` too.

## 5. Check
- `node scripts/check.mjs` must print `ok`. Fix everything it reports.

## 6. Log
- Append to `NOTES.md`:
  ```
  ## YYYY-MM-DD — <year> <car>
  - Engine: <what you changed, one line>
  - Content: <anything notable: no photos found, stat omitted, etc.>
  - Next up:
    1. ...
    2. ...
    3. ...
  ```

## 7. Ship
- `git add -A && git commit -m "day N: <year> <car>" && git push origin main` where N is the number of entries in `days/index.json`.
- Do not open pull requests or branches. If the push is rejected, retry once, then stop and report the error verbatim in your final message. Do not push through any other tool or API, do not export patches, do not force.

## Credit
- Write the hook, story and description in your own words. Never copy a sentence or a distinctive phrase from a source; if a quote is worth using, put it in quotation marks and name who said it in the text.
- `sources` must list every page a fact, figure or quote came from, including each Wikipedia article you used. The page turns this list into the day's credits, so a page you used but did not list goes uncredited.
- Never take photos from anywhere but Wikimedia Commons or a Wikipedia lead image. The page credits each with its title, author and license.

## Hard rules
- No runtime dependencies, no build step, no frameworks. Plain HTML, CSS, JS modules with JSDoc types, checked by TypeScript (`jsconfig.json`). Every module starts with `// @ts-check`; no `console.*` in page code. See `docs/GAME.md` → Code rules.
- Core page weight (html + css + js + latest.json) under 400 KB; photos are hotlinked from Wikimedia Commons only.
- The whole page should be readable in under two minutes.
- Do not change the `days/` schema in a breaking way. Do not delete or rewrite past day files.
