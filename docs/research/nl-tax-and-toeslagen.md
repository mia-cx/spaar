# NL bruto→netto, zorgtoeslag, huurtoeslag (2026, 2027)

Research date: 2026-12-05. Scope: employee below AOW age, 18+, Netherlands.
Every number cites a primary source (Belastingdienst / Dienst Toeslagen, Rijksoverheid, Staatscourant, Kamerstukken). Worked examples were re-computed in code and match the official examples to the cent.

## 1. Status: what is official, what is proposed

| Topic | 2026 | 2027 |
| --- | --- | --- |
| Box 1 tariff, heffingskortingen | **Official** (in force). | **Not final.** Belastingplan 2027 passed the Tweede Kamer on 2026-11-12 with amendments; the Eerste Kamer votes in December. The numbers below come from the Belastingdienst "voorlopige aanslag 2027" page, which already includes the amendments. The original September proposal differs (see 2.4). Treat as *expected*. |
| Employee premiums / Zvw | **Official.** | Loonheffingen 2027 tables not yet published (searched; not found). |
| Zorgtoeslag | **Official.** | Standaardpremie **official** (Staatscourant 2026-11-27). Percentages: from a Besluit draft that went to Raad van State (Stcrt 2025-42977); the final Staatsblad was not located. The Belastingdienst's published 2027 maxima (income limits, €140/€270) are consistent with these percentages, so they are very likely final. Drempelinkomen 2027 is **derived**, not read from a source (see 4.3). |
| Huurtoeslag | **Official** (Dienst Toeslagen calculation sheet, June 2026). | Huurgrens, kwaliteitskortingsgrens, aftoppingsgrenzen, ijkpunten, vermogensgrens **official** (Stcrt 2026-39507, in force 2027-01-01). **Basishuur 2027, afbouwpercentages 2027: not found.** |
| Toetsingsinkomen | Definition is year-independent. | Same. |

Not read directly: the Wettenbank (wetten.overheid.nl) blocks automated clients (anti-bot check), so no statute text was read verbatim. Legal formulas below are taken from the Dienst Toeslagen calculation sheets, which are the operational source.

## 2. Bruto → netto (employee, below AOW age)

### 2.1 Formula (annual)

```
gross        = annual gross employment income incl. 8% vakantiegeld
             = monthly_gross * 12 * 1.08   (when salary is quoted ex vakantiegeld)
taxable      = gross                       (arbeidsinkomen = verzamelinkomen = gross, see 2.5)

bruto_tax    = 35.75% * min(taxable, B1)
             + 37.56% * max(0, min(taxable, B2) - B1)
             + 49.50% * max(0, taxable - B2)

AHK          = taxable <= T_AHK ? AHK_MAX
             : max(0, AHK_MAX - AHK_RATE * (taxable - T_AHK))

AK(x):  x <= X1 : r1 * x
        x <= X2 : A2 + r2 * (x - X1)
        x <= X3 : A3 + r3 * (x - X2)
        x <= X4 : max(0, A4 - r4 * (x - X3))
        else    : 0

net_tax      = max(0, bruto_tax - AHK - AK)     // clamp: see 2.6
netto        = gross - net_tax
```

Bracket 1 combines loonbelasting and premie volksverzekeringen (AOW 17.90% + Anw 0.10% + Wlz 9.65% + loonbelasting 8.10% = 35.75%). Brackets 2 and 3 are loonbelasting only.

### 2.2 Parameters 2026 (official)

| Parameter | Value | Source |
| --- | --- | --- |
| Bracket 1 up to and incl. B1 | €38,883 at 35.75% | [Belastingdienst box 1](https://www.belastingdienst.nl/wps/wcm/connect/bldcontentnl/belastingdienst/prive/inkomstenbelasting/heffingskortingen_boxen_tarieven/boxen_en_tarieven/box_1/box_1), [Tabel 1](https://download.belastingdienst.nl/belastingdienst/docs/bijlage-nieuwsbrief-loonheffingen-2026-lh2091b63fd.pdf) |
| Bracket 2 over €38,883 up to and incl. B2 | €78,426 at 37.56% | same |
| Bracket 3 over €78,426 | 49.50% | same |
| Split of bracket 1 | AOW 17.90, Anw 0.10, Wlz 9.65, loonbelasting 8.10 | Tabel 1 (loonheffingen PDF above) |
| AHK max (T_AHK = income up to and incl.) | €3,115 up to €29,736 | [Tabel AHK 2026](https://www.belastingdienst.nl/wps/wcm/connect/bldcontentnl/belastingdienst/prive/inkomstenbelasting/heffingskortingen_boxen_tarieven/heffingskortingen/algemene_heffingskorting/tabel-algemene-heffingskorting-2026), Tabel 2a |
| AHK afbouw | 6.398% of (income − €29,736); zero from €78,427 | same |
| AK bracket 1 (X1 = €11,965) | 8.324% × arbeidsinkomen | [Tabel arbeidskorting 2026](https://www.belastingdienst.nl/wps/wcm/connect/bldcontentnl/belastingdienst/prive/inkomstenbelasting/heffingskortingen_boxen_tarieven/heffingskortingen/arbeidskorting/tabel-arbeidskorting-2026), Tabel 2a |
| AK bracket 2 (X2 = €25,845) | €996 + 31.009% × (x − 11,965) | same |
| AK bracket 3 (X3 = €45,592) | €5,300 + 1.950% × (x − 25,845) | same (page prints "1.950%" with a period; Tabel 2a confirms 1,950%) |
| AK bracket 4 (X4 = €132,920) | €5,685 − 6.510% × (x − 45,592) | same |
| AK above €132,920 | €0 | same |
| AK max | €5,685 | Tabel 2a |

Employee premiums withheld from pay (confirmed):

| Item | Finding | Source |
| --- | --- | --- |
| Werknemersverzekeringen (AWf, Aof, Whk, Wko) | Paid in full by the employer; only up to 50% of the Whk differentiated premium may be recovered from the employee. | [Tabel 9, loonheffingen 2026](https://download.belastingdienst.nl/belastingdienst/docs/bijlage-nieuwsbrief-loonheffingen-2026-lh2091b63fd.pdf); [Belastingdienst: werkgeversheffing Zvw of bijdrage Zvw](https://www.belastingdienst.nl/wps/wcm/connect/bldcontentnl/belastingdienst/prive/werk_en_inkomen/zorgverzekeringswet/bijdrage_zorgverzekeringswet/tabel_werkgeversheffing_zvw_of_bijdrage_zvw/tabel_werkgeversheffing_zvw_of_bijdrage_zvw) |
| Zvw | Employer pays *werkgeversheffing* 6.10% (max premieloon €79,409/yr); not withheld from the employee, not wage. The 4.85% *inhouding* applies to other groups (self-employed, some benefit recipients), not regular employees. | Tabel 11 and 12 of the PDF above; same Belastingdienst page |
| Employee's own zorgverzekering premium | Separate bill to the insurer; not part of payroll. | n/a (budget item) |

So for an employee, **netto = gross − loonbelasting/premie volksverzekeringen after credits**. Nothing else is withheld by law (pension and other contractual deductions are outside this model).

### 2.3 Parameters 2027 (expected; Tweede Kamer version, Eerste Kamer pending)

Source for all rows: [Belastingdienst, voorlopige aanslag 2027: tarieven en heffingskortingen](https://www.belastingdienst.nl/wps/wcm/connect/nl/voorlopige-aanslag/content/voorlopige-aanslag-tarieven-en-heffingskortingen).

| Parameter | Value |
| --- | --- |
| Bracket 1 | up to €39,337 at 35.84% |
| Bracket 2 | over €39,337 up to €80,819 at 38.02% |
| Bracket 3 | over €80,819 at 49.50% |
| AHK | €3,164 up to €30,910; then €3,164 − 6.340% × (income − €30,910); zero from €80,819 |
| AK 1 | up to €12,438: 8.273% × x |
| AK 2 | €12,438–€26,865: €1,029 + 30.297% × (x − 12,438) |
| AK 3 | €26,865–€47,784: €5,400 + 1.869% × (x − 26,865) |
| AK 4 | €47,784–€136,740: €5,791 − 6.510% × (x − 47,784) |
| AK above | €0 |

The page does not label these as final or provisional, and it gives no belasting/premie split for 2027.

### 2.4 2027: why this is not final

- Original proposal (Belastingplan 2027, 2026-09-15, [wetsvoorstel PDF, parametertabellen](https://www.rijksoverheid.nl/site/binaries/site-content/collections/documents/2026/09/15/wetsvoorstel-belastingplan-2027/wetsvoorstel-belastingplan-2027.pdf)): bracket 1 36.23% to €39,247, bracket 2 38.16% to €78,426, AHK max €3,154 / afbouwpunt €30,910 / 6.638%, AK kinkpoints €1,182 / €5,540 / €5,929, AK afbouwpunt €47,834.
- Adopted Tweede Kamer amendments ([Staatssecretaris brief to Eerste Kamer, 2026-11-18](https://www.eerstekamer.nl/behandeling/20261118/brief_van_de_staatssecretaris_van/document3/f=/vn2ri3s85ht4.pdf)): −0.14 pp on brackets 1 and 2 (nr. 42), −0.25 pp on bracket 1 (separate amendment), arbeidskorting increase cut back to €17 at the kinkpoints. 36.23 − 0.14 − 0.25 = 35.84 and 38.16 − 0.14 = 38.02 reproduce the Belastingdienst rates. I could not reproduce the bracket limits (39,337; 80,819) or the AHK/AK amounts from the amendments; they come from the Belastingdienst page only.
- Afbouwpunten (AHK, AK) are linked to the minimum wage and are only definitive after the WML is set (per the wetsvoorstel footnote).
- Loonheffingen 2027 cijferbijlage is not yet published.

### 2.5 Simplifications when computing on total annual gross

What the app can safely do:
- Compute tax once on annual gross incl. vakantiegeld (8%). The aangifte settles the whole year, so the **annual** result equals the payroll result after assessment, regardless of how withholding was spread.
- Treat arbeidsinkomen = verzamelinkomen = gross. Valid with no deductions, no own home, no box 2/3.

What differs from payroll (document in UI as "annual estimate"):
- Payroll withholds the regular salary with the *loonheffingskorting* applied monthly via the tabel, and the vakantiegeld through the *tabel bijzondere beloningen* at a higher marginal rate. Monthly net salary and the month vakantiegeld is paid therefore differ from `netto / 12`; the difference is settled via aangifte (refund or bill).
- Pension premium (employee share), cost reimbursements, bijtelling auto, WKR items, own-home deductions, IACK, ouderenkorting, jonggehandicaptenkorting, box 2/3: not modelled.
- Employer-side loonheffingen (Zvw 6.10%, WW/WIA) are not employee income; ignore.

What the app cannot ignore:
- Pension premium and similar deductions lower both belastbaar loon *and* the toetsingsinkomen for toeslagen. If the user enters a pension line, subtract it before both tax and toeslag.
- Gross should include vakantiegeld whenever it is paid in the year.

### 2.6 Open points

- Whether AHK is limited to the tax due when gross is very low (roughly below €10k). The Dienst/Belastingdienst tables read do not say. Clamping `net_tax` at 0 is the conservative choice.
- Rounding: sources give no rounding rule for the annual credit amounts. Treat results as ±€1.

### 2.7 Worked examples (2026, computed from the formulas above; no official examples exist)

| # | Gross incl. vakantiegeld | Bruto tax | AHK | AK | Net tax | Netto/yr | Netto/month |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | €36,000 (= €2,777.78 × 12 × 1.08) | 0.3575 × 36,000 = 12,870.00 | 3,115 − 0.06398 × 6,264 = 2,714.23 | 5,300 + 0.0195 × 10,155 = 5,498.02 | 4,657.75 | **31,342.25** | 2,611.85 |
| 2 | €60,000 | 13,900.67 + 0.3756 × 21,117 (7,931.55) = 21,832.22 | 3,115 − 0.06398 × 30,264 = 1,178.71 | 5,685 − 0.0651 × 14,408 = 4,747.04 | 15,906.47 | **44,093.53** | 3,674.46 |
| 3 | €100,000 | 13,900.67 + 0.3756 × 39,543 (14,852.36) + 0.495 × 21,574 (10,679.13) = 39,432.15 | 0 | 5,685 − 0.0651 × 54,408 = 2,143.04 | 37,289.11 | **62,710.89** | 5,225.91 |

Example 4 (2027, expected figures from 2.3): gross €60,000 → bruto tax 21,954.45, AHK 1,319.69, AK 4,995.74, net tax 15,639.02, **netto €44,360.98**. Mark as expected until the Eerste Kamer vote.

(Example 1: 36,000 is below 38,883, so only bracket 1 applies. Its arbeidskorting falls in bracket 3 (25,845 < x ≤ 45,592). Tolerance for tests: ±€1.)

## 3. Toetsingsinkomen

Source: [Handboek Toeslagen ch. 12 Inkomen](https://handboek.toeslagen.nl/htsn/12-inkomen-inkomen/) (Dienst Toeslagen).

```
toetsingsinkomen = inkomensgegeven + NINBI
inkomensgegeven  = verzamelinkomen   (when an IB assessment exists)
                 = belastbaar loon   (when none exists)
verzamelinkomen  = box 1 (wages etc. net of deductions) + box 2 + box 3 (forfaitair, never negative)
NINBI            = income not taxable in NL (foreign non-resident cases); zero for a resident employee
```

- Box 1 for an employee = gross loon (incl. vakantiegeld) minus deductions such as employee pension premium. Gross, not net: "Het belastbare loon is het bedrag aan loon voordat de belasting er vanaf is gehaald."
- The handbook text says box 3 is part of the verzamelinkomen (for a household with savings above the box 3 heffingsvrij vermogen this adds income on top of salary; ignore when box 3 is zero).
- The relevant income is the annual income of the **berekeningsjaar** (the year the toeslag is for). Amounts during the year are estimates.
- Combining partners: zorgtoeslag and huurtoeslag add the toetsingsinkomen of applicant and toeslagpartner. Huurtoeslag also adds medebewoners (see 5.3 for the exceptions). A negative income of one member offsets a positive one; a negative total counts as €0 (stated in the huurtoeslag calculation sheet).
- Vakantiegeld is part of loon (inference from the definition; the page does not name it).
- Toeslagpartner: for zorgtoeslag a spouse/registered partner, or anyone registered at the same address who meets the partner criteria ([informatieblad zorgtoeslag 2026](https://download.belastingdienst.nl/toeslagen/docs/informatieblad_zorgtoeslag_tg7211z61pl.pdf)). For huurtoeslag the partner must be registered in the BRP at the same address ([Handboek ch. 20](https://handboek.toeslagen.nl/htsn/20-huurtoeslag-huurtoeslag/)). Other registered adults are *medebewoners*.

## 4. Zorgtoeslag

Sources: [Berekening zorgtoeslag 2026 (Dienst Toeslagen)](https://download.belastingdienst.nl/toeslagen/docs/berekening_zorgtoeslag_tg0821z61fd.pdf), [Informatieblad Zorgtoeslag 2026](https://download.belastingdienst.nl/toeslagen/docs/informatieblad_zorgtoeslag_tg7211z61pl.pdf), [Handboek ch. 21](https://handboek.toeslagen.nl/htsn/21-zorgtoeslag-zorgtoeslag/).

### 4.1 Conditions (age 18+)

- Age 18 or older, Dutch health insurance (zorgverzekering), Dutch nationality or valid residence permit.
- Toetsingsinkomen not above the limit (table below); vermogen on 1 January not above the vermogensgrens (no right for the **whole year** otherwise).
- Groene beleggingen count as vermogen for toeslagen.

### 4.2 Formula

```
S  = standaardpremie                      (single: S;  with toeslagpartner: 2*S)
D  = drempelinkomen
TI = toetsingsinkomen                      (with partner: combined)

normpremie = A * D + max(0, B * (TI - D))      A = A1 (single) or A2 (with partner)
toeslag/yr = (single ? S : 2*S) - normpremie   (no right if <= 0 or TI > income limit)

partner is not an "verzekerde" (e.g. military): toeslag = 50% of the two-person result
monthly    = toeslag/yr / 12, rounded DOWN to whole euros (derived from official examples)
```

Rules from the sheet: if the second term is negative use €0. The maximum is paid at TI ≤ D. Official cutoffs ("geen recht als toetsingsinkomen hoger is dan") are given as a fixed limit; the formula alone would reach €0 slightly later (single 2026: €41,028). At the official limits the formula yields about €23.5 per year, so **use the official limit as a hard cutoff** (observed for 2025, 2026 and 2027 limits).

### 4.3 Parameters

| Parameter | 2026 (official) | 2027 | Source |
| --- | --- | --- | --- |
| Standaardpremie S | €2,119 | **€2,286** (official; €2,038 premium + €248 eigen risico) | 2026: calc sheet above. 2027: [Staatscourant 2026, 41699](https://zoek.officielebekendmakingen.nl/stcrt-2026-41699.html) (2026-11-27, in force 2027-01-01) |
| Drempelinkomen D | €29,736 | **≈ €30,910 (derived)** | 2026: calc sheet. 2027: not read from a source. D = 108% × 12 × monthly minimum wage of January ([Handboek ch. 21](https://handboek.toeslagen.nl/htsn/21-zorgtoeslag-zorgtoeslag/)); 2026's D equals the 2026 AHK afbouwpunt, and the Belastingplan lists the 2027 AHK afbouwpunt as €30,910 ([wetsvoorstel](https://www.rijksoverheid.nl/site/binaries/site-content/collections/documents/2026/09/15/wetsvoorstel-belastingplan-2027/wetsvoorstel-belastingplan-2027.pdf)); WML 2027 is €15.29/hr ([Rijksoverheid](https://www.rijksoverheid.nl/themas/werk/minimumloon/bedragen-minimumloon/bedragen-minimumloon-2027)). |
| A1 (no partner) | 1.912% | 1.930% | 2026: calc sheet. 2027: [Stcrt 2025, 42977](https://zoek.officielebekendmakingen.nl/stcrt-2025-42977.html) (Besluit draft, RvS advice stage) |
| A2 (with partner) | 4.289% | 4.307% | same |
| B (above D) | 13.730% | 13.760% | same |
| Max toetsingsinkomen, no partner | €40,857 | €43,017 | 2026: calc sheet. 2027: [Belastingdienst](https://www.belastingdienst.nl/wps/wcm/connect/nl/zorgtoeslag/content/maximaal-inkomen-voor-zorgtoeslag) |
| Max toetsingsinkomen, with partner | €51,142 | €54,290 | same |
| Max toeslag per month (no partner / partner) | €129 / €246 | €140 / €270 | [Belastingdienst: hoeveel zorgtoeslag](https://www.belastingdienst.nl/wps/wcm/connect/nl/zorgtoeslag/content/hoeveel-zorgtoeslag) |
| Max toeslag per year | €1,550 / €2,963 | €1,689.44 / €3,240.70 (computed) | 2026: calc sheet. 2027: derived from the rows above |
| Vermogensgrens 1 Jan (single / partner) | €146,011 / €184,633 | **not found** | 2026: calc sheet |

Consistency check for 2027: with D = 30,910, S = 2,286 and the 2027 percentages, the formula gives €23.51 (single, at €43,017) and €23.62 (partner, at €54,290), the same ≈€23.5 residual as the 2026 limits, and €140.79 / €270.06 per month, matching the published €140 / €270. This supports D ≈ 30,910 and the draft percentages.

### 4.4 Worked examples

2026, official (calc sheet):

| # | Input | Calculation | Expected |
| --- | --- | --- | --- |
| 1 | Single, TI €19,000 | normpremie = 0.01912 × 29,736 + 0.1373 × max(0, 19,000 − 29,736) = 568.55 | €1,550.45/yr; €129.20/mo → **€129/mo** |
| 2 | Married, partner not insured (military), applicant TI €7,000 + partner €26,200 = €33,200 | normpremie = 0.04289 × 29,736 + 0.1373 × (33,200 − 29,736) = 1,750.98; (4,238 − 1,750.98) × 50% | €1,243.51/yr; €103.62/mo → **€103/mo** |

2026, computed with the same formula (both partners insured):

| # | Input | Expected |
| --- | --- | --- |
| 3 | Couple, combined TI €33,200 | normpremie 1,750.98; 4,238 − 1,750.98 = **€2,487.02/yr**; €207.25/mo → €207 |
| 4 | Single, TI €41,000 (above the €40,857 limit) | **€0** |

2027, computed (expected; see status): single TI €19,000 → normpremie 0.0193 × 30,910 = 596.56, toeslag **€1,689.44/yr**, €140.79/mo → €140.

## 5. Huurtoeslag

Sources: [Berekening huurtoeslag 2026 (Dienst Toeslagen, June 2026)](https://download.belastingdienst.nl/toeslagen/docs/berekening_huurtoeslag_tg0831z62fd.pdf), [Informatieblad Huurtoeslag 2026](https://download.belastingdienst.nl/toeslagen/docs/informatieblad_huurtoeslag_tg7201z61pl.pdf), [Belastingdienst: huurtoeslag verandert vanaf 2026](https://www.belastingdienst.nl/wps/wcm/connect/nl/huurtoeslag/content/huurtoeslag-verandert-vanaf-2026), [Rijksoverheid huurtoeslagparameters 2026](https://www.rijksoverheid.nl/actueel/nieuws/2025/11/25/indexering-inkomensgrenzen-woningcorporaties-maximale-huurprijsgrenzen-en-huurtoeslagparameters-2026), [Regeling huurtoeslaggrenzen 2026 (Stcrt 2025, 39783)](https://zoek.officielebekendmakingen.nl/stcrt-2025-39783.html).

### 5.1 What changed in 2026 (new system)

- Basishuur no longer depends on income; it depends only on household size (1 person vs 2+).
- A linear income-dependent *correction* is subtracted above an income ijkpunt.
- Maximum rent is no longer an eligibility limit; rent above the huurgrens is simply not subsidised (rekenhuur is capped at the huurgrens).
- Youth threshold is 21 (was 23). The oldest household member decides which huurgrens applies.
- Servicekosten no longer count. Rekenhuur is the kale huur (woonwagen: plus standplaats rent).

### 5.2 Formula (monthly)

```
members      = applicant + toeslagpartner + medebewoners (+ children); onderhuurders excluded
size         = number of members
youth_hh     = every member is under 21 (and no (pleeg)child / handicap exception, see 5.3)

rekenhuur    = min(kale_huur, youth_hh ? HUURGRENS_JONG : HUURGRENS)
basishuur    = size == 1 ? BASIS_1 : BASIS_2+
if rekenhuur <= basishuur: toeslag = 0

A = min(rekenhuur, KKG) - basishuur                         // 100%
if youth_hh:  toeslag = A                                    // no B, C, D (sheet: "alleen onderdeel A")
else:
  AG = size <= 2 ? AFTOP_LAAG : AFTOP_HOOG
  B  = 0.65 * max(0, min(rekenhuur, AG) - KKG)               // 65%
  C  = 0.40 * max(0, rekenhuur - AG)                         // 40% up to the huurgrens
  rekeninkomen = sum of toetsingsinkomen of all members (children under 23: only the part above 6,218 p.p.; negative offsets positive; total < 0 -> 0)
  (IJK, AFB) = size == 1 ? (IJK_1, 27%) : (IJK_2+, 22%)
  D  = max(0, rekeninkomen - IJK) * AFB / 12                 // income correction, monthly
  toeslag = A + B + C - D

monthly payout = floor(max(0, toeslag))  // whole euros, rounded down
```

Vermogen on 1 January must be at most the vermogensgrens for the whole year (single, with partner; each medebewoner at most the single amount). Greens/investments count.

### 5.3 Rules and edge cases (from the sheet)

- Min age 18 (exceptions for under-18s are outside the app's scope).
- Huurgrens: €498.20 for under-21 households; €932.93 for persons 21+ and for under-21s with a (pleeg)child or a handicap.
- Aftoppingsgrens applies only if at least one member is 21+; otherwise skip B and C.
- Servicekosten are excluded; the rekenhuur is the kale huur.
- Onderhuurders and their household members are ignored for household size and income.
- Partner or medebewoner assets/income count only if the same partner/medebewoner was present the whole year.
- Inwonende children under 23 at the start of the year: only income above the €6,218 exemption counts.

### 5.4 Parameters

| Parameter | 2026 (official) | 2027 | Source |
| --- | --- | --- | --- |
| HUURGRENS (21+) | €932.93 | €959.71 | 2026: calc sheet. 2027: [Stcrt 2026, 39507](https://zoek.officielebekendmakingen.nl/stcrt-2026-39507.html), [Belastingdienst](https://www.belastingdienst.nl/wps/wcm/connect/nl/huurtoeslag/content/hoeveel-huurtoeslag) |
| HUURGRENS_JONG (<21) | €498.20 | €517.14 | same |
| Kwaliteitskortingsgrens KKG | €498.20 | €517.14 | 2026: calc sheet. 2027: Stcrt 2026, 39507 |
| AFTOP_LAAG (1–2 persons) | €713.02 | €740.12 | same |
| AFTOP_HOOG (3+ persons) | €764.14 | €793.18 | same |
| Percentages (100% / 65% / 40%) | 100 / 65 / 40 | not restated | calc sheet; [Rijksoverheid](https://www.rijksoverheid.nl/actueel/nieuws/2025/11/25/indexering-inkomensgrenzen-woningcorporaties-maximale-huurprijsgrenzen-en-huurtoeslagparameters-2026) |
| BASIS_1 (1 person) | €202.52 | **not found** | 2026: calc sheet |
| BASIS_2+ (2+ persons) | €200.71 | **not found** | 2026: calc sheet |
| Income ijkpunt IJK_1 / IJK_2+ (per year) | €23,425 / €31,500 | €24,150 / €32,475 | 2026: calc sheet. 2027: Stcrt 2026, 39507 |
| Afbouwpercentage 1 person / 2+ | 27% / 22% | **not found** (assumed unchanged) | 2026: calc sheet |
| Vermogensgrens 1 Jan: single / with partner / per medebewoner | €38,479 / €76,958 / €38,479 | €39,480 / €78,960 / €39,480 | 2026: calc sheet. 2027: [Belastingdienst](https://www.belastingdienst.nl/wps/wcm/connect/nl/huurtoeslag/content/maximaal-vermogen-huurtoeslag) |
| Child income exemption (<23) | €6,218 | not found | calc sheet |
| Minimum normhuur 1 / 2+ persons (context) | €250.67 / €248.86 | not found | Rijksoverheid 2026 page; basishuur = minimum normhuur − €48.15 for 2026 (250.67 − 48.15 = 202.52) |

### 5.5 Worked examples (2026)

All three are from the official calculation sheet; my implementation reproduces them (Part C of example 2 differs by one cent in rounding: 67.52 vs the sheet's 67.51; totals agree).

| # | Input | A | B | C | D | Total | Payout |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Sem, 20, single, income €22,000, kale huur €600 → rekenhuur 498.20 (youth cap), basishuur 202.52 | 498.20 − 202.52 = 295.68 | n/a | n/a | n/a (income below 23,425; youth sheet shows A only) | 295.68 | **€295** |
| 2 | Couple 30 + 27 + child 2 (3 persons), incomes 26,000 + 8,000 = 34,000, kale huur €1,200 → rekenhuur 932.93, basishuur 200.71, AG 764.14 | 498.20 − 200.71 = 297.49 | 0.65 × (764.14 − 498.20) = 172.86 | 0.40 × (932.93 − 764.14) = 67.51 | (34,000 − 31,500) × 22% / 12 = 45.83 | 492.03 | **€492** |
| 3 | Marina, 69, single, income €29,000, kale huur €710, basishuur 202.52, AG 713.02 | 498.20 − 202.52 = 295.68 | 0.65 × (710 − 498.20) = 137.67 | 0 (rent below AG) | (29,000 − 23,425) × 27% / 12 = 125.44 | 307.91 | **€307** |

Extra case computed by the same formula (not from the sheet): 2 persons, income €40,000, kale huur €800 → A 297.49, B 0.65 × (713.02 − 498.20) = 139.63, C 0.40 × (800 − 713.02) = 34.79, D (40,000 − 31,500) × 22% / 12 = 155.83 → 316.08 → **€316**.

2027: formula structure is unchanged, but BASIS_1/BASIS_2+ and the afbouwpercentages are not published in sources I could read, so no 2027 example is given. Do not hard-code a 2027 basishuur; keep it as a config value flagged "unconfirmed".

## 6. Simplifications for a budget app

Safe to ignore:
- Payroll timing (loonheffingskorting tables, bijzonder tarief on vakantiegeld): the annual result equals the assessed result.
- Employer-paid premiums (werknemersverzekeringen, Zvw werkgeversheffing).
- Zorgtoeslag/huurtoeslag special cases: military, detainees, residents abroad (woonlandfactor), co-parents, under-18s, nabetalingen, schadevergoedingen.
- Aftoppingsgrens details for under-21 households (A only).

Cannot ignore:
- Toeslagen use the **household** toetsingsinkomen, so partner and (for huurtoeslag) medebewoner income must be modelled together.
- Pension premium and other deductions must lower gross before both tax and toeslag.
- Zorgtoeslag: hard cutoff at the official income limit; vermogensgrens as an all-or-nothing flag for the year.
- Huurtoeslag: household size changes basishuur, aftoppingsgrens, ijkpunt and afbouw percentage; age (<21) changes huurgrens and the whole formula; everything is monthly and rounded down.
- Toeslagen are advances; the final amount depends on actual annual income (berekeningsjaar), so label output as an estimate.

## 7. Open questions

1. **2027 box 1**: final figures after the Eerste Kamer vote in December. Re-check the Belastingdienst page and the loonheffingen 2027 cijferbijlage when published. The 2027 bracket limits (39,337; 80,819) and credit amounts could not be derived from the adopted amendments.
2. **2027 zorgtoeslag drempelinkomen** (≈ €30,910) and **A1/A2/B** (1.930 / 4.307 / 13.760) are derived or from a pre-final Besluit; the published 2027 maxima agree with them. Confirm once the Besluit is in the Staatsblad or the Dienst Toeslagen 2027 calculation sheet appears. Zorgtoeslag vermogensgrens 2027 not found.
3. **2027 huurtoeslag**: basishuur (both household types) and afbouwpercentages not found. A search summary of a 2023 bill mentions a smaller normhuur reduction in 2027 (€32.94 vs €48.15 in 2026); I did not read that text, so treat as unverified. The Belastingdienst page says the part of rent you always pay is "ongeveer €210" with no year.
4. **Youth households**: the sheet says to fill in only part A. It does not say whether the income correction (D) is also skipped for under-21 households with income above the ijkpunt; implemented as "A only" per the sheet.
5. **Huurtoeslag vs the Rijksoverheid list**: "voordeel sparen en beleggen €5,516" and "gezamenlijk toetsingsinkomen €60,525" (Besluit huurtoeslag art. 2a) are listed without explanation. They apply to box 3 handling; irrelevant when the household has no box 3 income.
6. **Toetsingsinkomen and box 3**: the handbook states box 3 is part of the verzamelinkomen; confirm against the Dienst Toeslagen proefberekening if a household has savings above the box 3 allowance.
7. **Wettenbank access**: wetten.overheid.nl blocked automated reads, so statute text (Wet op de zorgtoeslag, Wet op de huurtoeslag, Wet IB 2001) was not read verbatim. Formulas come from the Dienst Toeslagen calculation sheets for 2026.

## 8. Source index

- Box 1 2026: https://www.belastingdienst.nl/wps/wcm/connect/bldcontentnl/belastingdienst/prive/inkomstenbelasting/heffingskortingen_boxen_tarieven/boxen_en_tarieven/box_1/box_1
- Tabel AHK 2026: https://www.belastingdienst.nl/wps/wcm/connect/bldcontentnl/belastingdienst/prive/inkomstenbelasting/heffingskortingen_boxen_tarieven/heffingskortingen/algemene_heffingskorting/tabel-algemene-heffingskorting-2026
- Tabel arbeidskorting 2026: https://www.belastingdienst.nl/wps/wcm/connect/bldcontentnl/belastingdienst/prive/inkomstenbelasting/heffingskortingen_boxen_tarieven/heffingskortingen/arbeidskorting/tabel-arbeidskorting-2026
- Loonheffingen 2026 cijferbijlage (uitgave 3): https://download.belastingdienst.nl/belastingdienst/docs/bijlage-nieuwsbrief-loonheffingen-2026-lh2091b63fd.pdf
- Werkgeversheffing Zvw: https://www.belastingdienst.nl/wps/wcm/connect/bldcontentnl/belastingdienst/prive/werk_en_inkomen/zorgverzekeringswet/bijdrage_zorgverzekeringswet/tabel_werkgeversheffing_zvw_of_bijdrage_zvw/tabel_werkgeversheffing_zvw_of_bijdrage_zvw
- Voorlopige aanslag 2027: https://www.belastingdienst.nl/wps/wcm/connect/nl/voorlopige-aanslag/content/voorlopige-aanslag-tarieven-en-heffingskortingen
- Belastingplan 2027 wetsvoorstel: https://www.rijksoverheid.nl/site/binaries/site-content/collections/documents/2026/09/15/wetsvoorstel-belastingplan-2027/wetsvoorstel-belastingplan-2027.pdf
- Belastingplan 2027 nieuwsbericht: https://www.rijksoverheid.nl/actueel/nieuws/2026/09/15/belastingplan-2027-voorstellen-voor-beter-werkend-belastingstelsel-en-gezonde-overheidsfinancien
- Brief amendementen Belastingplan 2027: https://www.eerstekamer.nl/behandeling/20261118/brief_van_de_staatssecretaris_van/document3/f=/vn2ri3s85ht4.pdf
- Berekening zorgtoeslag 2026: https://download.belastingdienst.nl/toeslagen/docs/berekening_zorgtoeslag_tg0821z61fd.pdf
- Informatieblad zorgtoeslag 2026: https://download.belastingdienst.nl/toeslagen/docs/informatieblad_zorgtoeslag_tg7211z61pl.pdf
- Handboek Toeslagen ch. 21, 12, 20: https://handboek.toeslagen.nl/htsn/21-zorgtoeslag-zorgtoeslag/ , https://handboek.toeslagen.nl/htsn/12-inkomen-inkomen/ , https://handboek.toeslagen.nl/htsn/20-huurtoeslag-huurtoeslag/
- Standaardpremie 2027: https://zoek.officielebekendmakingen.nl/stcrt-2026-41699.html
- Percentages zorgtoeslag 2026–2040 (draft Besluit): https://zoek.officielebekendmakingen.nl/stcrt-2025-42977.html
- Zorgtoeslag 2027 maxima: https://www.belastingdienst.nl/wps/wcm/connect/nl/zorgtoeslag/content/maximaal-inkomen-voor-zorgtoeslag , https://www.belastingdienst.nl/wps/wcm/connect/nl/zorgtoeslag/content/hoeveel-zorgtoeslag
- Minimumloon 2027: https://www.rijksoverheid.nl/themas/werk/minimumloon/bedragen-minimumloon/bedragen-minimumloon-2027
- Berekening huurtoeslag 2026: https://download.belastingdienst.nl/toeslagen/docs/berekening_huurtoeslag_tg0831z62fd.pdf
- Informatieblad huurtoeslag 2026: https://download.belastingdienst.nl/toeslagen/docs/informatieblad_huurtoeslag_tg7201z61pl.pdf
- Huurtoeslag verandert vanaf 2026: https://www.belastingdienst.nl/wps/wcm/connect/nl/huurtoeslag/content/huurtoeslag-verandert-vanaf-2026
- Huurtoeslagparameters 2026: https://www.rijksoverheid.nl/actueel/nieuws/2025/11/25/indexering-inkomensgrenzen-woningcorporaties-maximale-huurprijsgrenzen-en-huurtoeslagparameters-2026
- Regeling huurtoeslaggrenzen 2026: https://zoek.officielebekendmakingen.nl/stcrt-2025-39783.html
- Regeling huurtoeslaggrenzen 2027: https://zoek.officielebekendmakingen.nl/stcrt-2026-39507.html
- Huurtoeslag 2027 (huurgrens, vermogen): https://www.belastingdienst.nl/wps/wcm/connect/nl/huurtoeslag/content/hoeveel-huurtoeslag , https://www.belastingdienst.nl/wps/wcm/connect/nl/huurtoeslag/content/maximaal-vermogen-huurtoeslag
