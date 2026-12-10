# Customer Health to Website Operator Links Report

Source: `data-source/health.xlsx` (`37` ranked customers across `21` countries)  
Editable link registry: [health_operator_links.json](file:///c:/Users/bharg/.gemini/antigravity/scratch/Intelligence_Portal/src/data/health_operator_links.json)

## Summary Totals

| Link Outcome | Count | Notes |
|---|---:|---|
| Matched to website operator | **31** | Appear on that operator's **Analytics** tab, country heatmap score chip, and country Analytics section |
| Country only | **6** | Group / wholesale hub / off-list operator (`Syniverse USA`, `Dish USA`, `Rakuten Japan`, `Orange Middle East and Africa`, `America Movil Group Mexico`, `Bayobab (MTN GlobalConnect)`); shown in their country's Analytics section |
| Not matched | **0** | All 37 customers map cleanly to a website country (`United Arab Emirates - AFRICA` cleaned to `UAE`) |
| **Total customers** | **37** | **21** distinct countries covered |

## Full Mapping Table (All 37 Customers)

| # | Health Customer | Country (Cleaned) | Link Type | Matched Website Operator | Reason |
|---:|---|---|---|---|---|
| 1 | Verizon USA | United States | Operator | Verizon | Same country (United States); direct name match |
| 2 | T-Mobile USA | United States | Operator | T-Mobile US | Existing `customer_mapping.json` / `KNOWN_WEBSITE_OPERATOR_MAPPINGS` |
| 3 | STC Saudi Arabia | Saudi Arabia | Operator | STC | Existing `customer_mapping.json` / `KNOWN_WEBSITE_OPERATOR_MAPPINGS` |
| 4 | NTT Docomo Japan | JAPAN | Operator | NTT Docomo | Existing `customer_mapping.json` / `KNOWN_WEBSITE_OPERATOR_MAPPINGS` |
| 5 | Unitel Angola | Angola | Operator | Unitel Angola | Exact match in Angola |
| 6 | Deutsche Telekom Germany | Germany | Operator | Deutsche Telekom_T-Mobile group | Existing `KNOWN_WEBSITE_OPERATOR_MAPPINGS` |
| 7 | NOS Portugal | Portugal | Operator | NOS Portugal | Exact match in Portugal |
| 8 | AT&T USA | United States | Operator | AT&T Mobility | Existing `customer_mapping.json` / `KNOWN_WEBSITE_OPERATOR_MAPPINGS` |
| 9 | Optus Australia | AUSTRALIA | Operator | Optus (Singtel) | Existing `customer_mapping.json` / `KNOWN_WEBSITE_OPERATOR_MAPPINGS` |
| 10 | Telkomsel Indonesia | INDONESIA | Operator | Telkomsel | Direct brand match in INDONESIA |
| 11 | Orange France | France | Operator | Orange France | Exact match in France |
| 12 | SoftBank Japan | JAPAN | Operator | SoftBank | Existing `customer_mapping.json` / `KNOWN_WEBSITE_OPERATOR_MAPPINGS` |
| 13 | TPG Australia | AUSTRALIA | Operator | TPG Telecom (Vodafone AU) | Existing `customer_mapping.json` / `KNOWN_WEBSITE_OPERATOR_MAPPINGS` |
| 14 | Etisalat UAE | UAE | Operator | e& (Etisalat) | Existing `customer_mapping.json` / `KNOWN_WEBSITE_OPERATOR_MAPPINGS` |
| 15 | Grameenphone Bangladesh | Bangladesh | Operator | Grameenphone (Telenor) | Existing `customer_mapping.json` / `KNOWN_WEBSITE_OPERATOR_MAPPINGS` |
| 16 | Syniverse USA | United States | Country only | — *(country only)* | Wholesale/clearing hub; not a single operator in website US list |
| 17 | TELUS Canada | Canada | Operator | Telus | Existing `KNOWN_WEBSITE_OPERATOR_MAPPINGS` |
| 18 | Mobily Saudi Arabia | Saudi Arabia | Operator | Mobily | Existing `customer_mapping.json` / `KNOWN_WEBSITE_OPERATOR_MAPPINGS` |
| 19 | Dish USA | United States | Country only | — *(country only)* | Dish is not present in the website's United States operator list |
| 20 | True Move Thailand | THAILAND | Operator | True Move H (True Corp) | Existing `customer_mapping.json` / `KNOWN_WEBSITE_OPERATOR_MAPPINGS` |
| 21 | Rakuten Japan | JAPAN | Country only | — *(country only)* | Rakuten Mobile is not in the website's JAPAN operator list |
| 22 | Orange Spain | Spain | Operator | Orange Spain | Exact match in Spain |
| 23 | SingTel Singapore | SINGAPORE | Operator | Singtel | Existing `KNOWN_WEBSITE_OPERATOR_MAPPINGS` |
| 24 | Du UAE | UAE | Operator | du | Existing `customer_mapping.json` / `KNOWN_WEBSITE_OPERATOR_MAPPINGS` |
| 25 | Orange Middle East and Africa | Senegal | Country only | — *(country only)* | Regional multi-country group entity; kept at country level |
| 26 | Taiwan Mobile Taiwan | TAIWAN | Operator | Taiwan Mobile | Exact match in TAIWAN |
| 27 | TIM Italy | Italy | Operator | Telecom Italia Group | Existing `KNOWN_WEBSITE_OPERATOR_MAPPINGS` |
| 28 | Claro Argentina | ARGENTINA | Operator | Claro Argentina | Exact match in ARGENTINA |
| 29 | Bell Canada | Canada | Operator | Bell Mobility | Existing `KNOWN_WEBSITE_OPERATOR_MAPPINGS` |
| 30 | TeliaSonera Sweden | Sweden | Operator | Telia Company (Group) - Sweden | Existing `KNOWN_WEBSITE_OPERATOR_MAPPINGS` |
| 31 | Telefonica Germany | Germany | Operator | Telefonica Deutschland GmbH | Existing `KNOWN_WEBSITE_OPERATOR_MAPPINGS` |
| 32 | America Movil Group Mexico | MEXICO | Country only | — *(country only)* | Parent group entity (`Telcel Mexico` is already linked separately) |
| 33 | Telstra Australia | AUSTRALIA | Operator | Telstra | Direct name match in AUSTRALIA |
| 34 | Telefonica Spain | Spain | Operator | Telefonica Spain | Exact match in Spain |
| 35 | Bayobab (MTN GlobalConnect) | UAE | Country only | — *(country only)* | Wholesale hub (`United Arab Emirates - AFRICA` cleaned to `UAE`) |
| 36 | Telcel Mexico | MEXICO | Operator | Telcel | Direct name match in MEXICO |
| 37 | OINIS France | France | Operator | OINIS France | Exact match in France |
