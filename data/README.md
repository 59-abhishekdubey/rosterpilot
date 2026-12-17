# data/

- `sample-2027-01.json` — **input fixture** (AppState with empty roster): 34 employees (including 2 cross-brand employees `E33` and `E34`), 27 brands (22 single-resource ≈ 81.5%), 52 processes, 4 pods, 4 holidays, 9 leave days, Jan 2027. Engine tests start here.
- `golden-prototype-output-2027-01.json` — roster produced by the prototype engine; reference for behaviour (0 mandatory issues, 150 backup covers). Not a byte-exact target: the production engine may improve on it, but must not regress mandatory issues.

Calendar presets used in the data: `365` (all days, PH worked), `daily` (PH off), `sunoff` (Sun & PH off).
Regenerate with `node scripts/export-sample.mjs`.
