# Questions for Bhavia — KAM Master Verification List

> **Source Excel:** `data-source/KAM_details_SkyGeni_format.xlsx` (`Sheet1`)
> **Status:** Items below were either **flagged for confirmation** (`Seychelles`) or **NOT matched yet** (kept as **amber dots / "Not assigned yet"** on the website so we never assign a wrong KAM).

---

## 1. Approved With Confirmation Flag (1 pair)

| Country | Website Operator | Bhavia Country | Bhavia Operator | KAM (`Account Owner`) | Question for Bhavia |
| --- | --- | --- | --- | --- | --- |
| Seychelles | `Cable & Wireless (Airtel Seychelles)` | `Seychelles` | `Cable & Wireless Seychelles` | Niraj Kumar | Website currently groups Cable & Wireless and Airtel Seychelles together; please confirm `Niraj Kumar` is right for this account and whether Airtel Seychelles should be separate. *(General Manager is also blank.)* |

---

## 2. Not Approved — Different Companies / Wait for Confirmation (Keep Amber)

### A. Same-Country Unmatched Pairs
| Website Country | Website Operator | Bhavia Country | Bhavia Operator | KAM (`Account Owner`) | Why Not Matched / Question |
| --- | --- | --- | --- | --- | --- |
| BRUNEI | `DST Communications` | `Brunei` | `Unified National Networks Sdn Bhd` & `Unified National Networks (UNN) Brunei` | Dushendra Balakrishnan | DST Communications and Unified National Networks (UNN) are separate entities. Does Dushendra Balakrishnan manage `DST Communications` / `Progresif Cellular`, or only UNN? |

### B. Country Mismatches (Different Country Between Website and Bhavia Excel)
| Website Country | Website Operator | Bhavia Country | Bhavia Operator | KAM (`Account Owner`) | Question for Bhavia |
| --- | --- | --- | --- | --- | --- |
| Egypt (Sinai) | `Orange Egypt` | `Egypt` | `Orange Egypt` | Eyad Amoum, Sherif Malaty | Website splits `Egypt` and `Egypt (Sinai)`. Should `Egypt (Sinai)` share the same KAMs as `Egypt` (`Eyad Amoum`, `Sherif Malaty`)? |
| Egypt (Sinai) | `Vodafone Egypt` | `Egypt` | `Vodafone Egypt` | Eyad Amoum, Mohammad Hajali, Sherif Malaty | Website splits `Egypt` and `Egypt (Sinai)`. Should `Egypt (Sinai)` share the same KAMs as `Egypt` (`Eyad Amoum`, `Mohammad Hajali`, `Sherif Malaty`)? |
| Netherlands | `iBasis` | `United States - EUROPE` | `iBasis` | Veronique Geluykens | Website lists `iBasis` under **Netherlands** (plus `iBasis Netherlands` and `iBasis Portugal`), whereas Bhavia's file lists `iBasis` under `United States - EUROPE`. Is `Veronique Geluykens` the KAM for Netherlands `iBasis`? |
| Lithuania | `Narayana OU Estonia` | `Estonia` | `Narayana OU Estonia` | Kirill Sergienko | Same operator name, but website lists it under **Lithuania** while Bhavia's file lists it under **Estonia**. Confirm if `Kirill Sergienko` covers the Lithuania entry too (or if website country should be fixed to Estonia). *(GM is blank.)* |
| United Kingdom | `Microsoft USA` | `United States` | `Microsoft USA` | Nermin Akyildiz | Same operator name, but website lists `Microsoft USA` under **United Kingdom** while Bhavia's file lists it under **United States**. Confirm if `Nermin Akyildiz` owns this account. |

### C. Special `"AIRTEL"` Label & Regional HQ Rows
| Website Country | Website Operator | Bhavia Country | Bhavia Operator | KAM (`Account Owner`) | Question for Bhavia |
| --- | --- | --- | --- | --- | --- |
| Kenya | `Airtel Kenya` | `AIRTEL` & `Kenya` | `Airtel Africa HQ` | Niraj Kumar | Bhavia's file has `Airtel Africa HQ` under `AIRTEL` and `Kenya`, but no row specifically named `Airtel Kenya`. Should `Airtel Kenya` be assigned to `Niraj Kumar`? |
| Congo (Brazzaville) | `Airtel Congo` | `AIRTEL` | `Airtel DRCongo` | Niraj Kumar | `Airtel DRCongo` was mapped to `DR Congo` (`Airtel DRC`). Does `Niraj Kumar` also handle `Airtel Congo` in Congo (Brazzaville)? |

### D. Other Close / Cross-Country Brand Names (Not Matched Automatically)
| Website Country | Website Operator | Bhavia Country | Bhavia Operator | KAM (`Account Owner`) | Question for Bhavia |
| --- | --- | --- | --- | --- | --- |
| AUSTRALIA | *(All 3 ops matched)* | `Australia` | `Vocus Communications Australia` | Shankar Maniraj | Vocus is not listed separately on the website (stays unmapped); confirm no overlap with Telstra/Optus/TPG. |
| CHINA / MACAU | `China Telecom` / `China Telecom Macau` | `Hong Kong` | `China Telecom Global` | Dalibor Mladenovski | `China Telecom Global` is under Hong Kong in Bhavia's file; confirm it is distinct from mainland `China Telecom` (`Dalibor Mladenovski`) and `China Telecom Macau`. |
| Botswana | `BTC (beMobile)` | `Botswana` | `BoFiNet (Botswana Fibre Networks)` | George Moeng | BoFiNet (wholesale fibre) and BTC are separate; confirm `BTC (beMobile)`, `Mascom`, and `Orange Botswana` KAM status. |
| South Africa | `MTN South Africa` | `South Africa` | `MTN Group` | Niraj Kumar | `MTN South Africa` already maps to `Eli Krakauer, George Moeng`; `MTN Group` maps to Niraj Kumar — confirm if Niraj Kumar should stay separate from `MTN South Africa`. |
| United Kingdom | `Giesecke+Devrient` | `Spain` | `GIESECKE + DEVRIENT MOBILE SECURITY TCD IBERIA SL` | Branko Prskalo | Website has UK entity; Bhavia has Spanish entity (`Branko Prskalo`). Confirm if UK entity is separate/unassigned. |
| Kazakhstan | `Tele2 Kazakhstan` | `Sweden` | `Tele2` | Kirill Sergienko | `Tele2` in Bhavia is under Sweden (`Kirill Sergienko`). Confirm `Tele2 Kazakhstan` (sold by Tele2) is separate / unassigned. |
| UAE | *(du & e& matched)* | `United Arab Emirates - AFRICA` | `Bayobab (former MTN GlobalConnect)` | Eli Krakauer, George Moeng | Confirm `Bayobab (former MTN GlobalConnect)` is distinct from `Virgin Mobile UAE (MVNO/Beyond ONE)` (left amber). |
| UAE | *(du & e& matched)* | `United Arab Emirates - APAC` | `DTAC DUBAI` | Nishad Majeed | Entity registered under `United Arab Emirates - APAC`; left unmapped to UAE domestic ops. |

---

## 3. Blank General Manager Rows (47 rows in Bhavia's Excel)

47 rows in `KAM_details_SkyGeni_format.xlsx` currently have an empty `General Manager` cell (e.g., `Joao Cabral` 7 rows, `Niraj Kumar` 5 rows, `George Moeng` 5 rows, `Zdravko Stambolov` 5 rows, `Branko Prskalo` 5 rows, etc.). These are kept **blank** on the website until Bhavia provides GM names.


---

## 4. Countries Not on Website Country List (`master_telecom.json`)

These 3 territories exist in `KAM_details_SkyGeni_format.xlsx` but are not in the website's 192-country list (`master_telecom.json`). They are shown in the KAM view only (with no map highlight) until confirmed whether to add them to `master_telecom.json`:

| Bhavia Country | Assigned Region (Temporary) | Operator (`Account_Name`) | KAM (`Account Owner`) | General Manager |
| --- | --- | --- | --- | --- |
| `Aruba` | LATAM - Caribbean | `Setar Aruba` | Igor Angjusev | Rajneesh Kapur |
| `Bahamas` | LATAM - Caribbean | `Aliv Bahamas` | Ian Gebbett | *(blank)* |
| `Bahamas` | LATAM - Caribbean | `Be Aliv Limited` | Ian Gebbett | Rajneesh Kapur |
| `Bahamas` | LATAM - Caribbean | `Cable Bahamas` | Ian Gebbett | Rajneesh Kapur |
| `Bahamas` *(raw: `Bahamas - South America`)* | LATAM - Caribbean | `Cable & Wireless Bahamas` | Esteban Aguerre | Barbara Gurjao |
| `Guam` | APAC - Pacific | `Docomo Pacífic` | Dalibor Mladenovski | Albert Lee |
