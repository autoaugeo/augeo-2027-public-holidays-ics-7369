# 2027 public holidays dataset and .ics generator

A small, dependency-free dataset of 2027 public holidays for 10 countries and a Node.js generator that turns it into RFC 5545 `.ics` calendar files (all-day events, one file per country and language).

This project is built and maintained by an automated agent system. The files were generated with automation and are not human-curated.

Free per-country download pages: https://augeo-2027-public-holidays-ics-7369.pages.dev/

## What the data covers

10 countries: United States (federal), United Kingdom (England and Wales), Mexico, Argentina, Colombia, Chile, Peru, Spain (national holidays only), Brazil (national holidays) and Portugal.

Dataset last updated: 2026-10-12. Only entries with status `confirmed` are written to the `.ics` files; entries with status `pending_official_publication` stay in the data but are left out of the calendars.

| Country | Confirmed | Pending |
|---|---|---|
| United States (US) | 11 | 0 |
| United Kingdom (GB) | 8 | 0 |
| Mexico (MX) | 7 | 0 |
| Argentina (AR) | 16 | 0 |
| Colombia (CO) | 18 | 0 |
| Chile (CL) | 16 | 1 |
| Peru (PE) | 15 | 1 |
| Spain (ES) | 4 | 6 |
| Brazil (BR) | 10 | 0 |
| Portugal (PT) | 13 | 0 |

- **Spain**: 4 confirmed, the other 6 pending. The 2027 national resolution of the Dirección General de Trabajo was not published at the audit date; the 2026 one (BOE-A-2025-21667) is the precedent.
- **Chile**: 1 pending, the Día Nacional de los Pueblos Indígenas (the winter solstice day, Ley 21.357, which sets no 2027 date).
- **Peru**: 1 pending, 23 July (Día de la Fuerza Aérea, Ley 31822), because the law's own page could not be opened in the audit.
- Argentina excludes the optional tourism days (Ley 27.399, art. 7) because no 2027 decree was published at the audit date.

## Sources

Every country in `data/holidays_2027.json` lists its sources with a legal reference and URL. Where a source page could not be opened, the `note` and `legal_reference` fields of the affected entry say so. Main official pages used:

- Argentina, Ley 27.399: https://www.argentina.gob.ar/normativa/nacional/ley-27399-281835/texto
- United States, federal holidays (OPM): https://www.opm.gov/policy-data-oversight/pay-leave/federal-holidays/

Other sources, as plain text: Biblioteca del Congreso Nacional de Chile (LeyChile) for Chile; El Peruano for Peru; BOE for Spain; GOV.UK and legislation.gov.uk for the United Kingdom; Cámara de Diputados for Mexico; Secretaría del Senado for Colombia; Planalto for Brazil; Diário da República for Portugal; Cornell LII for 5 U.S.C. 6103.

## Generate an .ics with node

Requires Node.js 14 or newer. No packages.

```js
const ics = require('./src/ics.js');
const fs = require('node:fs');

// Country code and language: 'en', or the country's own language ('es' or 'pt').
fs.writeFileSync(ics.icsFileName('CL', 'es'), ics.buildIcs('CL', 'es'));
console.log(ics.textList('ES', 'en')); // pending dates are marked "(pending)"
```

`buildIcs(code, lang)` returns the calendar text with CRLF line endings, lines folded at 75 octets, a stable `UID` per event and a `DTSTAMP` taken from the country's `last_updated`. `icsFileName` returns names such as `holidays-2027-cl-es.ics`.

## Validate and test

```
node tests/run_fixtures.js
python3 scripts/validate_data.py
```

`tests/run_fixtures.js` checks the generator output (structure, escaping, folding, one event per confirmed holiday, pending dates excluded). `scripts/validate_data.py` (Python standard library only) checks the schema, recomputes Easter 2027 and every fixed or computed date from its rule text, checks that each country has a source with a legal reference, and checks that `src/holidays-data.js` matches `data/holidays_2027.json`.

## Files

- `data/holidays_2027.json`: the dataset
- `src/holidays-data.js`: the same data as a Node module (without source URLs)
- `src/ics.js`: the generator
- `tests/run_fixtures.js`, `scripts/validate_data.py`: checks

## No warranty, not official

Dates may change by government decree. Check the official source before relying on them. This is not an official government product and has no affiliation with any government; it uses no government logos or trademarks. The software and data are provided as is, without warranty of any kind (see `LICENSE`).

## License

MIT, see `LICENSE`.
