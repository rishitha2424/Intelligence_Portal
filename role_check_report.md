# Role & Territory Verification Report

> Verified on 2026-12-10T11:04:52.448Z against `data-source/KAM_details_SkyGeni_format.xlsx`, `src/data/kam_master.json`, `src/data/master_telecom.json`, and `src/data/sample_operators.json`.

## Summary Table

| Metric | Result |
| --- | ---: |
| Roles tested | 4 (`owner`, `admin`, `management`, `kam`) |
| KAMs tested (country-wise vs KAM-wise vs Excel) | 42 / 42 |
| Total KAM record checks verified | 531 |
| Website countries checked (master_telecom.json parity) | 192 / 192 |
| Total operators visible to Admin / Management / Owner (192 map countries) | 750 (658 website + 92 sample) |
| Total operators including non-map territories (Aruba, Bahamas, Guam) | 756 (658 website + 98 sample) |
| **Mismatches** | **0** |

## Detailed Case Checks

- Canada (Owner): 10 ops -> includes TATA Communications (Canada) Ltd.
- Canada (Admin): 10 ops -> includes TATA Communications (Canada) Ltd.
- Canada (Management): 10 ops -> includes TATA Communications (Canada) Ltd.
- Canada (KAM (Niraj Kumar)): 1 ops -> includes TATA Communications (Canada) Ltd.
- India (Owner): 7 ops -> MTNL visible (Not verified)
- India (Admin): 7 ops -> MTNL visible (Not verified)
- India (Management): 7 ops -> MTNL visible (Not verified)
- India (KAM (Niraj Kumar)): 6 ops -> MTNL hidden (Not verified)
- Angola: Admin=3 ops (1 blue, 2 amber) | KAM Anabela=1 op (Unitel Angola)
- Cape Verde: Admin=2 ops (1 blue, 1 amber) | KAM Anabela=1 op (CVMovel (Unitel T+))
- TAIWAN (Bernard Sin): Admin=4 ops | KAM Bernard Sin=2 ops (InterAsia Taiwan GM blank, Taiwan Mobile)
- Plan 2027 (Canada / TATA Communications (Canada) Ltd.): OK ($2.4M pipeline, 2 initiatives)
- Plan 2027 (India / Nokia Siemens Networks India): OK ($4.9M pipeline, 3 initiatives)
- Plan 2027 (India / MTNL): OK ($5.3M pipeline, 2 initiatives)
- Plan 2027 (India / Airtel (Bharti)): OK ($5.8M pipeline, 2 initiatives)

## Root Causes Fixed

1. **Country-wise vs KAM-wise mismatch (e.g. TATA Communications (Canada) Ltd.):** Bhavia-only operators were absent from `master_telecom.json` and `kam_master.json` `website_operators`/`website_countries` lookups. Generated deterministic sample records for all 98 unmatched Bhavia operators (`scripts/generate_sample_operator_data.mjs`), extended `kam_master.json` & `kamData.js` lookups, and unified `App.jsx` + `api/get-operator-data.js` so country pages and KAM views read the exact same merged operator set.
2. **Missing operator in India (MTNL):** `api/get-operator-data.js` previously discarded `master_telecom.json` operators whenever Postgres returned >= 1 row for a country. It now always merges `master_telecom.json` + Postgres `operators` + sample operators before applying role filtering (`owner`/`admin`/`management` see all including amber `Not verified` operators like `MTNL`; `kam` sees only confirmed operators assigned to them).
