# KAM Operator Matching Review

> Generated after Change 3 same-country matching pass. No KAM, GM, country, or region values from the Excel were invented.

---

## a) NEW MATCHES APPLIED (15 rows)

| # | Country | KAM Name | Website Name | Reason |
| ---: | --- | --- | --- | --- |
| 1 | Armenia | TEAM.Telecom Armenia | Team Telecom Armenia | Same company (punctuation difference: "TEAM.Telecom Armenia" vs "Team Telecom Armenia") |
| 2 | Armenia | Viva Armenia CJSC | VivaCell-MTS | Same company (rebrand: "VivaCell-MTS" rebranded to "Viva Armenia CJSC") |
| 3 | Azerbaijan | Azercell Azerbaijan | Azercell (TeliaSonera) | Same company (name with country suffix vs former parent suffix "(TeliaSonera)") |
| 4 | Cape Verde | CVTelecom Cape Verde | CVMovel (Unitel T+) | Same company (CVMovel is CVTelecom's mobile arm) |
| 5 | Cyprus | MTN Cyprus_Epic | MTN Cyprus (Epic) | Same company (rebrand/formatting: "MTN Cyprus_Epic" vs "MTN Cyprus (Epic)") |
| 6 | Georgia | Cellfie Mobile LLC Georgia | Cellfie Mobile | Same company ("LLC" + country ending) |
| 7 | Georgia | SilkNet (United Telecom) Georgia | Silknet | Same company (former legal name "(United Telecom)" + country ending) |
| 8 | Germany | 1&1 Mobilfunk | 1 und 1 Germany (1&1) | Same company ("1&1" vs German "1 und 1" + mobile arm ending) |
| 9 | Kazakhstan | Kcell Kazakhstan | Kcell (Kazakhtelecom) | Same company (country ending vs parent suffix "(Kazakhtelecom)") |
| 10 | Kazakhstan | Tele2 (Neo) Kazakhstan | Tele2 Kazakhstan | Same company (brand/parent name variant "(Neo)" vs "Tele2 Kazakhstan") |
| 11 | Kyrgyzstan | Beeline Kyrgyzstan_Sky Mobile | Beeline Kyrgyzstan | Same company (legal entity suffix "_Sky Mobile") |
| 12 | MEXICO | America Movil Group | Telcel | Same company group (America Movil Group is parent of mobile arm Telcel in Mexico) |
| 13 | Spain | Telefonica Group Spain | Telefonica Spain | Same company ("Group" ending vs "Telefonica Spain") |
| 14 | Turkey | Turk Telekom | Turk Telekom (TT) | Same company (abbreviation duplicate "Turk Telekom (TT)") |
| 15 | Uzbekistan | Ucell Uzbekistan | Ucell (Coscom) | Same company (country suffix vs legal entity "(Coscom)") |

---

## b) NOT MATCHED, NEEDS A HUMAN (73 rows)

Every remaining unmatched operator in KAM data inside countries that still have unmatched ("Not verified") website operators:

| # | Country | KAM Name | Website Operators Left in Country | Best Guess | Why Not Sure |
| ---: | --- | --- | --- | --- | --- |
| 1 | Belgium | KDDI Europe Limited | Thales Belgium | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (Thales Belgium). |
| 2 | Botswana | BoFiNet (Botswana Fibre Networks) | BTC (beMobile); Mascom; Orange Botswana | No confident match (closest infra link: BTC (beMobile)) | BoFiNet is wholesale national fibre infrastructure, separate from retail MNOs BTC, Mascom, Orange Botswana. |
| 3 | BRAZIL | ABR Telecom | Oi Brasil; Sercomtel; Vivo | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (Oi Brasil, Sercomtel, Vivo). |
| 4 | BRAZIL | SORTech Brazil | Oi Brasil; Sercomtel; Vivo | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (Oi Brasil, Sercomtel, Vivo). |
| 5 | BRAZIL | Surf Telecom Brazil | Oi Brasil; Sercomtel; Vivo | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (Oi Brasil, Sercomtel, Vivo). |
| 6 | BRUNEI | Unified National Networks (UNN) Brunei | DST Communications; Progresif Cellular | No match (do not link to DST Communications) | UNN is Brunei's shared wholesale infra operator; DST Communications and Progresif Cellular are retail telcos. |
| 7 | BRUNEI | Unified National Networks Sdn Bhd | DST Communications; Progresif Cellular | No match (do not link to DST Communications) | Duplicate corporate name for UNN wholesale infra; kept separate from DST Communications and Progresif Cellular. |
| 8 | CHINA | 263.com | China Mobile; China Telecom | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (China Mobile, China Telecom). |
| 9 | CHINA | MTX Connect Hong Kong | China Mobile; China Telecom | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (China Mobile, China Telecom). |
| 10 | Cyprus | Flo Live Cyprus | Get Verified LTD Cyprus; PrimeTel; PrimeTel Cyprus; Vodafone Cyprus | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (Get Verified LTD Cyprus, PrimeTel, PrimeTel Cyprus, ...). |
| 11 | Denmark | TDC NET - Denmark (already blue) | Norlys; Nuuday (TDC) - Denmark | Possible split sibling: Nuuday (TDC) - Denmark | TDC split into TDC NET (network infra) and Nuuday (retail brands); separate companies. |
| 12 | France | Airnity France | Capgemini Global; IDEMIA | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (Capgemini Global, IDEMIA). |
| 13 | France | Free Mobile France (Iliad) | Capgemini Global; IDEMIA | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (Capgemini Global, IDEMIA). |
| 14 | Germany | INVERS Germany | GLOTECH GmbH; Simsalasim Germany GmbH; VIERling Production GmbH | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (GLOTECH GmbH, Simsalasim Germany GmbH, VIERling Production GmbH). |
| 15 | India | Nokia Siemens Networks India | MTNL | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (MTNL). |
| 16 | India | Tata Communications India | MTNL | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (MTNL). |
| 17 | INDONESIA | PT ARGA SOLUSI TECHNOLOGIES | XL Axiata | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (XL Axiata). |
| 18 | INDONESIA | Smartfren | XL Axiata | XL Axiata (pending XLSmart merger) | Smartfren and XL Axiata announced a merger (XLSmart), but they remained separate companies historically. |
| 19 | INDONESIA | Telkom Indonesia | XL Axiata | No amber match (parent of already-blue Telkomsel) | Telkom Indonesia is parent of Telkomsel (not competitor XL Axiata). Needs human check whether parent maps to Telkomsel. |
| 20 | Israel | Monogoto Israel | Golan Telecom; Hot Mobile | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (Golan Telecom, Hot Mobile). |
| 21 | Israel | Telit Communications PLC Israel | Golan Telecom; Hot Mobile | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (Golan Telecom, Hot Mobile). |
| 22 | Israel | Voye Global Connectivity Ltd Israel | Golan Telecom; Hot Mobile | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (Golan Telecom, Hot Mobile). |
| 23 | Israel | Webbing_Telroaming Advanced Communication Solution Ltd. | Golan Telecom; Hot Mobile | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (Golan Telecom, Hot Mobile). |
| 24 | Kenya | Airtel Africa HQ | Airtel Kenya; Telkom Kenya | Airtel Kenya | Airtel Africa HQ is the regional holding HQ in Nairobi, not explicitly named Airtel Kenya OpCo. |
| 25 | Lebanon | Monty Mobile Lebanon | Alfa (MTC Touch); touch (Zain Lebanon) | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (Alfa (MTC Touch), touch (Zain Lebanon)). |
| 26 | Lithuania | Viaota UAB Lithuania | Narayana OU Estonia | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (Narayana OU Estonia). |
| 27 | Luxembourg | Millicom Luxembourg | CFL | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (CFL). |
| 28 | MEXICO | iZZi Telecom_Cablevision Mexico | Altán Redes; Virgin Mobile Mexico (MVNO) | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (Altán Redes, Virgin Mobile Mexico (MVNO)). |
| 29 | MEXICO | Oxio Mexico | Altán Redes; Virgin Mobile Mexico (MVNO) | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (Altán Redes, Virgin Mobile Mexico (MVNO)). |
| 30 | Nigeria | Systegra Technologies Ltd | 9mobile; Glo (Globacom) | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (9mobile, Glo (Globacom)). |
| 31 | Norway | Telenor Linx (already blue) | COM4 AS; IXT Norway; Telenor (Group) - Norway | Possible sibling: Telenor (Group) - Norway | Telenor Linx is international wholesale/carrier unit, separate from Telenor Group HQ. |
| 32 | PANAMA | Cable & Wireless Panama | Claro Panama; Digicel Panama; Movistar Panama; Tigo Panama | No match (+Movil Panama not on website) | Website lists Claro, Digicel, Movistar (Tigo), and Tigo Panama — Cable & Wireless (+Movil) is a separate rival. |
| 33 | PANAMA | Liberty Latin America | Claro Panama; Digicel Panama; Movistar Panama; Tigo Panama | No match (+Movil parent) | Liberty Latin America owns C&W Panama (+Movil), not Claro/Digicel/Movistar/Tigo on website list. |
| 34 | Portugal | 1GLOBAL Portugal (former Truphone) | E-Redes Portugal | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (E-Redes Portugal). |
| 35 | Portugal | Fidelidade | E-Redes Portugal | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (E-Redes Portugal). |
| 36 | SINGAPORE | Rakuten Symphony Singapore | M1 (Keppel) | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (M1 (Keppel)). |
| 37 | Slovakia | SWAN a.s. | O2 Slovakia | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (O2 Slovakia). |
| 38 | Slovenia | Telemach Slovenia | T-2 Slovenia; Telekom Slovenije | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (T-2 Slovenia, Telekom Slovenije). |
| 39 | South Africa | MTN Group | Cell C; Rain; Telkom SA | No amber match (group HQ of already-blue MTN South Africa) | MTN Group is multi-country HQ (Niraj Kumar), distinct from MTN South Africa OpCo (Eli Krakauer, George Moeng). |
| 40 | Spain | GIESECKE + DEVRIENT MOBILE SECURITY TCD IBERIA SL | Firechip Spain; Mas Movil Telecom- Yoigo Spain; MasOrange Spain; Sateliot IoT Services S.L Spain; Valid Spain | No match (Spain entity) | G+D Iberia is an eSIM/security vendor in Spain; website has Firechip, MasMovil/MasOrange, Sateliot, Valid. |
| 41 | Sweden | Telenor Connexion Sweden (already blue) | Arelion (formerly Telia Carrier group Sweden); Telenor Sweden; VoerEir AB; Wrlds Technologies AB Sweden | Possible sibling: Telenor Sweden | Telenor Connexion is global IoT business unit, not necessarily the domestic Telenor Sweden consumer MNO. |
| 42 | TAIWAN | InterAsia Taiwan | Chunghwa Telecom; Far EasTone | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (Chunghwa Telecom, Far EasTone). |
| 43 | THAILAND | Ericsson (Thailand) Limited | DTAC (now merged with True) | No match | Ericsson is a network vendor, not DTAC (and DTAC merged with True Corp, which is already blue under True Move). |
| 44 | UAE | Bayobab (former MTN GlobalConnect) | Virgin Mobile UAE (MVNO/Beyond ONE) | No match | Bayobab is MTN's wholesale carrier arm (registered in Dubai), not Virgin Mobile UAE MVNO. |
| 45 | UAE | DTAC DUBAI | Virgin Mobile UAE (MVNO/Beyond ONE) | No match | Regional entity in Dubai, not Virgin Mobile UAE MVNO. |
| 46 | UAE | KDDI Asia Pacific Pte Ltd UAE | Virgin Mobile UAE (MVNO/Beyond ONE) | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (Virgin Mobile UAE (MVNO/Beyond ONE)). |
| 47 | UAE | KDDI MIDDLE EAST UAE | Virgin Mobile UAE (MVNO/Beyond ONE) | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (Virgin Mobile UAE (MVNO/Beyond ONE)). |
| 48 | United Kingdom | Giffgaff | CKH Innovations Opportunities Development; Callsign; Digis Squared; Fonix UK; GSMA USA; Giesecke+Devrient; Microsoft USA; Sipcom; Vonage Business Inc (Nexmo UK) | No match | Giffgaff is a Virgin Media O2 MVNO; none of the 9 amber UK operators (CKH, Callsign, Fonix, G+D, Sipcom, Vonage, etc.) is Giffgaff/O2. |
| 49 | United States | Aeris Communications USA | UScellular (acquired by T-Mobile, Aug 2025) | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (UScellular (acquired by T-Mobile, Aug 2025)). |
| 50 | United States | Akamai Technologies (FLEX) USA | UScellular (acquired by T-Mobile, Aug 2025) | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (UScellular (acquired by T-Mobile, Aug 2025)). |
| 51 | United States | ATN USA | UScellular (acquired by T-Mobile, Aug 2025) | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (UScellular (acquired by T-Mobile, Aug 2025)). |
| 52 | United States | Cable & Wireless USA | UScellular (acquired by T-Mobile, Aug 2025) | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (UScellular (acquired by T-Mobile, Aug 2025)). |
| 53 | United States | Cape Co. USA | UScellular (acquired by T-Mobile, Aug 2025) | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (UScellular (acquired by T-Mobile, Aug 2025)). |
| 54 | United States | Cellular South Inc. dba C Spire | UScellular (acquired by T-Mobile, Aug 2025) | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (UScellular (acquired by T-Mobile, Aug 2025)). |
| 55 | United States | Comcast Cable USA | UScellular (acquired by T-Mobile, Aug 2025) | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (UScellular (acquired by T-Mobile, Aug 2025)). |
| 56 | United States | Dish Network US | UScellular (acquired by T-Mobile, Aug 2025) | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (UScellular (acquired by T-Mobile, Aug 2025)). |
| 57 | United States | GCI USA | UScellular (acquired by T-Mobile, Aug 2025) | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (UScellular (acquired by T-Mobile, Aug 2025)). |
| 58 | United States | Gigsky | UScellular (acquired by T-Mobile, Aug 2025) | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (UScellular (acquired by T-Mobile, Aug 2025)). |
| 59 | United States | Google Fi Wireless | UScellular (acquired by T-Mobile, Aug 2025) | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (UScellular (acquired by T-Mobile, Aug 2025)). |
| 60 | United States | iBasis | UScellular (acquired by T-Mobile, Aug 2025) | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (UScellular (acquired by T-Mobile, Aug 2025)). |
| 61 | United States | KDDI America | UScellular (acquired by T-Mobile, Aug 2025) | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (UScellular (acquired by T-Mobile, Aug 2025)). |
| 62 | United States | Keysight Technologies USA | UScellular (acquired by T-Mobile, Aug 2025) | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (UScellular (acquired by T-Mobile, Aug 2025)). |
| 63 | United States | Kore Wireless USA | UScellular (acquired by T-Mobile, Aug 2025) | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (UScellular (acquired by T-Mobile, Aug 2025)). |
| 64 | United States | Lumen Technologies USA | UScellular (acquired by T-Mobile, Aug 2025) | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (UScellular (acquired by T-Mobile, Aug 2025)). |
| 65 | United States | Mavenir Systems USA | UScellular (acquired by T-Mobile, Aug 2025) | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (UScellular (acquired by T-Mobile, Aug 2025)). |
| 66 | United States | Microsoft USA | UScellular (acquired by T-Mobile, Aug 2025) | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (UScellular (acquired by T-Mobile, Aug 2025)). |
| 67 | United States | Popcorn Labs, Inc. | UScellular (acquired by T-Mobile, Aug 2025) | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (UScellular (acquired by T-Mobile, Aug 2025)). |
| 68 | United States | Syniverse USA | UScellular (acquired by T-Mobile, Aug 2025) | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (UScellular (acquired by T-Mobile, Aug 2025)). |
| 69 | United States | T-Mobile USA (already blue) | UScellular (acquired by T-Mobile, Aug 2025) | T-Mobile USA | Acquisition closed Aug 2025; KAM sheet has no separate U.S. Cellular row so not verified whether T-Mobile KAMs cover it yet. |
| 70 | United States | Tata Communications USA | UScellular (acquired by T-Mobile, Aug 2025) | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (UScellular (acquired by T-Mobile, Aug 2025)). |
| 71 | United States | TeleSign Corporation | UScellular (acquired by T-Mobile, Aug 2025) | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (UScellular (acquired by T-Mobile, Aug 2025)). |
| 72 | United States | TNSI USA | UScellular (acquired by T-Mobile, Aug 2025) | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (UScellular (acquired by T-Mobile, Aug 2025)). |
| 73 | United States | Wireless Maritime Services USA | UScellular (acquired by T-Mobile, Aug 2025) | No match among website operators left in this country | Enterprise/MVNO/carrier/vendor account not listed in website's remaining operators (UScellular (acquired by T-Mobile, Aug 2025)). |
