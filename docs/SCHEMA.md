# Day file schema — `days/YYYY-MM-DD.json`

One file per day. `days/latest.json` is an exact copy of the newest file. `days/index.json` lists every day, newest first, as `{date, name, year, maker, class, accent}`; `maker` is optional, must equal the day's `maker`, and lets the garage row name it; `accent` is optional, must equal the day's `game.accent`, and colors the garage swatch (an entry without it shows an empty ring). `node scripts/check.mjs` enforces all of this.

| Field | Type | Required | Notes |
|---|---|---|---|
| `date` | `"YYYY-MM-DD"` | yes | Must match the filename. |
| `name` | string | yes | Model name without the year, e.g. `"Mazda 787B"`, `"Lancia Delta S4"`. Specific trim/chassis when it matters: `"Skyline GT-R V-Spec (R34)"`. |
| `year` | integer | yes | Model year or the year of the famous version. |
| `maker` | string | yes | `"Mazda"`, `"Lancia"`. |
| `country` | string | no | `"Japan"`. Shown after the maker. |
| `class` | enum | yes | `road` `exotic` `rally` `f1` `gt3` `lemans` `jdm` `muscle` `offroad` `vintage` `touring` `concept` |
| `hook` | string | yes | One sentence shown under the name and spoken first. The single most surprising fact. |
| `story` | string | yes | 120–180 words. One angle only: a race, a designer, a scandal, a record, a rivalry. Second person is fine ("you"). Short sentences, since it is read aloud. |
| `description` | string | yes | 60–90 words. What it is, who built it, why it matters. Plain and factual. |
| `stats` | `[{label, value, tag?}]` | yes | 5–7 items, both strings. Optional `tag` (a non-empty string, at most 16 chars) is drawn as a small pill after the label, to tell apart figures that share a label: `{"label": "Engine", "tag": "race", ...}` rather than `"Engine (race)"`. Leave it out when the label says enough. Only stats you found in a source. Omit rather than guess. Suggested labels: `Engine`, `Power`, `Torque`, `0–60 mph`, `Top speed`, `Weight`, `Drivetrain`, `Built`. Values include units: `"700 hp @ 9,000 rpm"`, `"830 kg"`. |
| `photos` | `[{url, thumb, credit, license, source, alt}]` | no | 0–3. Get them with `node scripts/commons.mjs "<car>" 3`. Page renders fine with none. Never hotlink from anywhere but Wikimedia Commons. |
| `photoQuery` | string | no | `"<maker> <model>"`, no year, e.g. `"Lancia Stratos HF"`. When `photos` is empty, the page searches Wikimedia Commons for it at view time. Commons matches every word against file titles, and file titles almost never carry the year, so a year here usually finds nothing. Free licenses only; a file must name the whole query, or at least two of its words. |
| `wikiTitle` | string | no | The English Wikipedia article about this exact car, as titled (spaces, not underscores), e.g. `"Lancia Stratos"`. Take it from an `en.wikipedia.org/wiki/...` search result URL. Its lead image leads the photos. Leave it out when the only article is about a race, a championship, a company with other cars, or a whole model line spanning other generations: its lead photo would show the wrong car. |
| `sprite` | `{w:16, h:24, palette, rows}` | yes | See `docs/SPRITES.md`. |
| `game` | object | yes | See `docs/GAME.md`. `obstacle`, `scenery`, `accent` are the ones to set every day. |
| `sources` | `[url]` | yes | 2–4 pages the facts came from. Shown in the footer. |

Rules:
- No game franchise names, characters, or festivals anywhere. The validator rejects them.
- Content stands alone: someone who has never played a racing game should enjoy it.
- Do not add new top-level fields without adding them to `types.js`, handling them (with a fallback) in `page.js` or `game.js`, validating them in `scripts/check.mjs`, and documenting them here.
