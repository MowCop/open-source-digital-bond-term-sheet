# Reference: EDGAR to ICMA BDT 2.0 Crosswalk

9 December 2026 · Karl Mallalieu · Live version: https://claude.ai/artifact/Rm5WPxybVBhRwTd9pp6mS8

> **Amendment, 9 December 2026 (Karl Mallalieu):** the stage table in "EDGAR defaults and stage mapping" has been corrected. A final 424B2/424B5 pricing supplement maps to `PRICED`, not `FINAL`. FINAL ("Settled") is never set from an EDGAR filing. Implemented in `src/lib/taxonomy/edgarCrosswalk.ts` (`EDGAR_CROSSWALK_VERSION`).

EDGAR deal data reaches the Digital Term Sheet (DTS) as BDT 2.0 **proposals**, converted by one versioned crosswalk held in the DTS beside `src/lib/termsheet/fields.js`. Langflow extracts; the DTS converts, validates and asks a person to accept.

## Purpose and rules

1. **Langflow stays source-faithful.** The BDT Bond Extractor outputs neutral fields, values as the document states them, and a verbatim quote per field. It holds no BDT knowledge.
2. **One crosswalk, in the DTS.** This is the only place EDGAR fields meet BDT paths, following the Origin pattern (`reference/origin-templates/origin-bdt-crosswalk.md`). A BDT upgrade changes this file and `fields.js` only.
3. **Paths and codes come from `fields.js`.** Every target is an `f()` path from the dictionary; every code is a member of its `E` list. Paths are never hand-edited.
4. **Proposals, never writes.** Converted values enter the existing review panel with their EDGAR quote; a person accepts or ignores each one.
5. **Nothing is dropped.** Every field lands in one bucket:

| Bucket | Meaning | Destination |
| --- | --- | --- |
| Direct | Same meaning and format | The BDT path |
| Converted | Code, unit or format changes | The BDT path, via a code map (section 6) |
| No BDT home | Real term, no BDT 2.0 element | Envelope `x:` field or `AdditionalIssuanceInformation` |
| Needs a person | Ambiguous mapping | Flagged proposal + gap log |

6. **Validation on every record.** Each value is checked against its `E` list, then `checks(state)` runs, then `buildXML` output must pass `xmllint` against `schema/icma-bond-data-taxonomy.xsd`.

## Deal-level crosswalk

Paths are below `IssuanceDataGroup/` unless marked. Extractor field names are those of the BDT Bond Extractor (Gates 3-4).

| Extractor field | BDT target | Bucket | Rule |
| --- | --- | --- | --- |
| `issuer` | `@parties` row, Roles `ISSUER` | Direct | PartyName as written; LEI left empty for GLEIF lookup in the DTS |
| `guarantor` | `@parties` row, Roles `GUARANTOR`; `Product/GuaranteeType` | Converted | GuaranteeType needs a person: no `E.GuaranteeType` value for a parent-company guarantee |
| `pricing_date` | `Issuance/PricingDate` | Direct | ISO date; from "Trade Date" |
| `settlement_date` | `Issuance/SettlementDate` and `Issuance/IssueDate` | Direct | US "Original Issue Date" = settlement date |
| `settlement_date` | `Product/InterestPayment/.../InterestCommencementDate` | Converted | Same date unless the document states another |
| `settlement_cycle` | `x:settlementBasis` | No BDT home | Text, e.g. "T+6" |
| `listing` | `Issuance/Listing/Listed` | Converted | "None" or "not listed" -> `false`; a named venue -> `true` + needs a person for `ListingVenue/Market` |
| `governing_law` | `Issuance/GoverningLaw/CountryCode` | Needs a person | "New York" -> `US` loses the state (see Gaps) |
| `ratings` | `@ratings` group | Converted | Split per agency; codes in Code maps |
| `document_url`, `form`, `accession` | `@docs` row | Converted | DocumentName = form + " (EDGAR " + accession + ")"; DocumentLink = URL; DocumentDate = filing date |
| `registration_no` | `@docs` row and `Issuance/Programme/ProgrammeIdentifier` | Converted | Shelf number, e.g. 333-285508; also the matching key |

## Tranche-level crosswalk: size, identifiers, pricing

One DTS tranche per extractor row (`tranche_no`). Paths below `IssuanceDataGroup/`.

| Extractor field | BDT target | Bucket | Rule |
| --- | --- | --- | --- |
| `tranche_label` | `Product/SecurityLongName` | Direct | Verbatim title, e.g. "6.300% Senior Notes due 2034" |
| `currency` | `Issuance/SpecifiedCurrency`; `Product/AggregateNominalAmount/Currency` | Converted | ISO 4217; `US$` or a bare dollar sign on an SEC filing -> `USD` |
| `principal_amount` | `Issuance/TotalAggregateAmount/Value` + AmountType `NOMINAL`; `Product/AggregateNominalAmount/Value` | Direct | Units, not millions; final stage only |
| `upsize_option` | `AdditionalIssuanceInformation` | No BDT home | Document wording, e.g. "may be increased prior to the Original Issue Date" |
| `min_denomination` | `Issuance/SpecifiedDenomination/Value` + `NOMINAL`; `Issuance/MinimumDenomination/Value` | Direct | US "2,000 and multiples of 1,000" -> 2000 |
| `denomination_increment` | `Issuance/IntegralMultiples/Value` + `NOMINAL` | Direct | 1000 |
| `cusip` | `@ids` row Type `CUSIP` | Converted | Spaces removed; check digit must pass |
| `isin` | `@ids` row Type `ISIN` | Direct or converted | From the document, or derived from the CUSIP (`isin_source = derived_from_cusip`); check digit must pass |
| `issue_price_pct` | `Issuance/IssuePrice/Value` + PriceType `PERCENT` | Direct | 99.865 |
| `issue_price_pct` | `Issuance/ReofferPrice/Value` | Direct | Same value: US term sheets state one public offering price |
| `reoffer_yield_pct` | `Issuance/ReofferYield/Value`; `Issuance/IndicationOfYield/Value` | Direct | 6.320 |
| `benchmark` | `Issuance/Benchmark/Ticker/Ticker` | Direct | "UST 4.625% due November 30, 2033"; Source left empty |
| `benchmark` | `Issuance/Benchmark/InterestRate`, `Benchmark/Maturity/MaturityDate` | Converted | Parsed from the ticker text: 4.625, 2033-11-30 |
| `spread_to_benchmark_bps` | `Issuance/ReofferSpreadToBenchmark/Value` + PriceType `BASIS_POINT` | Direct | 140 |
| (derived) | `x:spreadConvention` (envelope) | Converted | `UST` when the benchmark is a Treasury; `MS` for mid-swaps |

## Interest, status and redemption crosswalk

The interest path depends on `coupon_type`: `FixedRatePayment/` for fixed, `FloatingRatePayment/` for floating. Both sit below `Product/InterestPayment/`, shortened to `IP/` here.

| Extractor field | BDT target | Bucket | Rule |
| --- | --- | --- | --- |
| `coupon_type` | `IP/InterestType` | Converted | fixed -> `FIXED`; floating -> `FLOATING`; zero_coupon -> `ZERO_COUPON`; fixed_to_floating needs a person |
| `coupon_rate` | `IP/FixedRatePayment/InterestRate` | Direct | 6.300; fixed only |
| `floating_index` | `IP/FloatingRatePayment/Benchmark/BenchmarkCode` + `BenchmarkName` | Converted | Code from Code maps; the document wording goes in BenchmarkName |
| `floating_index` | `IP/FloatingRatePayment/DeterminationMethod` | Converted | "SOFR Index" in the wording -> `INDEX`; otherwise needs a person |
| `floating_margin_bps` | `IP/FloatingRatePayment/Spread/Value` + PriceType `BASIS_POINT` | Direct | 67 |
| `rate_floor_pct` | `IP/MinimumRate` | Direct | 0.000 |
| `interest_frequency` | `IP/FixedRatePayment/InterestPayments/InterestPaymentFrequency` or the `FloatingRatePayment` equivalent | Converted | Code from Code maps |
| `first_coupon_date` | `IP/<Fixed or Floating>RatePayment/InterestPayments/FirstPayment/PaymentDate` | Direct | ISO date |
| (derived) | `IP/FixedRatePayment/InterestPayments/FirstPayment/BrokenDateProvision/BrokenDateType` | Converted | `LONG` or `SHORT` when the first period differs from the regular period (Equinix: long) |
| (derived) | `IP/FixedRatePayment/InterestPayments/PayableDate/Day`, `/Month` | Converted | From the interest payment dates, e.g. 15, 2 (and 8) |
| `day_count` | `Product/DayCountFraction` | Converted | Code from Code maps; null stays empty, never assumed |
| `business_day_convention` | `Product/BusinessDayConvention/BusinessDayAdjustment` | Converted | Code from Code maps; free wording needs a person |
| `maturity_date` | `Product/Maturity/MaturityDate`; `Issuance/Redemption/FinalRedemptionDate` | Direct | MaturityType `FIXED`; FinalRedemptionPercentage 100 unless stated |
| `ranking` | `Product/StatusOfNote/Seniority`, `/Subordinated`, `/Secured` | Converted | "senior unsecured" -> `SENIOR`, `UNSUBORDINATED`, `UNSECURED`; a missing part needs a person |
| `bail_in` | `Product/StatusOfNote/AdditionalStatusOfNote` | Converted | true -> `BAIL-IN` |
| `optional_redemption` | `Product/Optionality`; `Issuance/Redemption/RedemptionType` | Converted | Any issuer call -> Optionality `CALL`; full wording to `AdditionalIssuanceInformation` (call schedules come in the next template iteration) |
| `change_of_control` | `Issuance/Redemption/RedemptionType` | Converted | Stated -> an extra redemption entry `CHANGE_OF_CONTROL_PUT_EVENT` |

## Issuer segment

Crosswalk `edgar-bdt-1.0.3`. Every deal carries one of six issuer segments (src/lib/issuerSegments.ts). US munis are not SEC-registered and do not appear on EDGAR (their disclosure is on the MSRB's EMMA system), so an EDGAR deal is tagged with one of the other five.

| Payload `deal.issuer_segment` | Proposal for "Issuer segment" (x:issuerSegment) |
|---|---|
| `financials` | FINANCIALS |
| `corporates` | CORPORATES |
| `agency` | AGENCIES |
| `supranational` | SUPRANATIONALS |
| `sovereign` | SOVEREIGNS |
| missing, `muni`, the former `ssa` or anything else | no proposal; open question "Issuer segment" for the reviewer |

Nothing is inferred from the issuer's name. The intake endpoint is unchanged: a stated segment is proposed, otherwise the reviewer is asked. The Langflow extractor may later state a proposed segment from the registrant's SEC SIC code without any further app change.

The deal-level fallback map in `src/lib/issuerSegments.ts` is explicit: issuer PartyType `PARTNERSHIP` → Corporates; `NATIONAL` → Agencies (ICMA has no agency value); `SUPRANATIONAL` → Supranationals. ICMA PartyType is the default and an entered Issuer segment always wins over it; when the two differ the Deal Checker shows one dismissible warning ("Issuer segment … differs from ICMA party type default (…)"), and with no PartyType default there is no warning. The same six-segment definition drives the deal-list and EDGAR-queue filters; an unmapped record appears only under All segments.

## Parties and roles

Each entry in the extractor's `managers` list becomes one `@parties` row: PartyName as written, PartyType `FINANCIALINSTITUTION`, Roles from this map. A bank named twice keeps one row with several roles.

| Role as the document labels it | `PartyRoleType` | Bucket |
| --- | --- | --- |
| Joint Book-Running Manager | `JOINT_BOOKRUNNER` | Converted |
| Bookrunner / Book Runner / Book-Running / Book Running (with or without Manager, including Joint or Lead) | `JOINT_BOOKRUNNER` | Converted; case-insensitive |
| Sole Bookrunner (including a self-led issuer broker-dealer) | `JOINT_BOOKRUNNER` | Decided: no person needed; preserve `Sole bookrunner: <name>` in notes |
| Passive Joint Book-Running Manager | `JOINT_BOOKRUNNER` | Needs a person: "passive" is lost; note it in `AdditionalIssuanceInformation` |
| Lead Manager / Joint Lead Manager | `LEAD_MANAGER` / `JOINT_LEAD_MANAGER` | Converted |
| Co-Manager | `CO_MANAGER` | Converted |
| Underwriter | `UNDERWRITER` | Converted |
| Agent (MTN programme) | `PLACEMENT_AGENT` proposed | Needs a person |
| Purchasing Agent | `PLACEMENT_AGENT` proposed | Needs a person (retail programmes are excluded upstream) |
| Calculation Agent | `CALCULATION_AGENT` | Converted |
| Trustee | `TRUSTEE` | Converted |
| Stabilising Manager | `STABILISATION_MANAGER` | Converted |

Issuer and guarantor rows come from the deal-level fields, with PartyType left for a person unless the filer's SIC code makes it clear.

**Decided 10 December 2026:** a single mapped bookrunner is recorded as sole even when co-managers are present. Sole status is not a role gap and does not flag the parties proposal. Unclear roles remain open questions; passive and agent gaps are unchanged. Create deal counts the mapped bookrunner, not the co-managers.

## Code maps

Matching is case-insensitive on the document wording. Anything not listed is not guessed: it becomes a flagged proposal.

| Document wording | BDT code | `E` list |
| --- | --- | --- |
| Actual/360, Act/360 | `ACT/360` | DayCount |
| Actual/365 (Fixed) | `ACT/365F` | DayCount |
| Actual/Actual (ICMA) | `ICMA_ACT/ACT` | DayCount |
| 30/360 (US corporate) | `30U/360` proposed | DayCount; needs a person |
| 30E/360 | `30E/360` | DayCount |
| semi-annual, semi-annually | `SEMIANNUALLY` | Frequency |
| quarterly | `QUARTERLY` | Frequency |
| monthly | `MONTHLY` | Frequency |
| annual, annually | `ANNUALLY` | Frequency |
| SOFR, Compounded SOFR, SOFR Index | `SOFR` | floating BenchmarkCode |
| SONIA | `SONA` | floating BenchmarkCode |
| EURIBOR | `EURI` | floating BenchmarkCode |
| €STR | `ESTR` | floating BenchmarkCode |
| Modified Following | `MODIFIED_FOLLOWING` | BusinessDayAdj |
| Following, next business day | `FOLLOWING` | BusinessDayAdj |
| Preceding | `PRECEDING` | BusinessDayAdj |
| Moody's | `MOODYS` | RatingAgency |
| S&P, Standard & Poor's | `SNPG` | RatingAgency |
| Fitch | `FITCH` | RatingAgency |
| DBRS, Morningstar DBRS | `DBRS` | RatingAgency |
| stable, positive, negative, developing | `STABLE`, `POSITIVE`, `NEGATIVE`, `DEVELOPING` | RatingOutlook |
| DTC, The Depository Trust Company | `THE_DEPOSITORY_TRUST_COMPANY` | ClearingSystem |

Rating values (Baa1, BBB+) are kept as written in `RatingValue`. Structured-finance suffixes such as "(sf)" are kept too.

## EDGAR defaults and stage mapping

Every EDGAR record is an SEC-registered offering, so these values are proposed on every deal. Each is still a proposal a person can change.

| BDT target | Proposed value | Reason |
| --- | --- | --- |
| `Issuance/SellingRestrictions/SEC_Registered` | `true` | Filed on EDGAR under a 333- shelf |
| `Issuance/SellingRestrictions/TEFRA/TefraCode` | `TEFRA_NA` | Registered US offering |
| `Issuance/SellingRestrictions/REGS/RegSCode` | `REGS_NA` | Registered US offering |
| `Issuance/SecuritiesClearingSystem/Code` | `THE_DEPOSITORY_TRUST_COMPANY` | Only when the document names DTC |
| `Issuance/MethodOfDistribution/DistributionMethod` | `SYNDICATED` | Two or more bookrunners or managers; one agent needs a person |
| `Issuance/IssuanceType` | `STANDALONE` or `PROGRAMME_NOTE` | `PROGRAMME_NOTE` when the title says Medium-Term Notes or a Series |
| `DocumentInformation/DocumentStatus` | `PENDING` | Until settlement; `ISSUED` after |

The EDGAR document decides the DTS execution stage (envelope, not BDT). **Corrected 9 December 2026:**

| EDGAR document | Screener stage | DTS stage |
| --- | --- | --- |
| Preliminary prospectus or pricing supplement (424B2, 424B3, 424B5) | preliminary | `LAUNCH` (Spread set / launch) |
| FWP pricing term sheet | final | `PRICED` |
| Final prospectus or pricing supplement (424B2, 424B5) | final | `PRICED` — filed a day or two after pricing, before settlement, so it must not show the deal as Settled |

`FINAL` (displayed as "Settled") is never set from an EDGAR filing. It stays a normal user-driven stage after the settlement date has passed.

Fields required at a stage but absent from the document stay empty and show as Expected in the DTS. For a preliminary these are typically size, coupon, price, yield and dates.

## Terms with no BDT home

These never enter the BDT payload as invented elements (HANDOVER invariant 4). They travel in the VDR envelope and are mirrored as text into `Issuance/AdditionalIssuanceInformation`.

| Term | Destination | Example |
| --- | --- | --- |
| Settlement cycle | `x:settlementBasis` | T+6 (BMO), T+3 (Toyota), T+5 (Equinix) |
| Upsize option | `AdditionalIssuanceInformation` | Toyota: "may be increased prior to the Original Issue Date" |
| Call schedule detail | `AdditionalIssuanceInformation` | Equinix: make-whole at Treasury + 25bp, par call 15 Dec 2033 |
| Sole bookrunner status | `x:notes` → `AdditionalIssuanceInformation` | "Sole bookrunner: J.P. Morgan Securities LLC" |
| Passive bookrunner status | `AdditionalIssuanceInformation` | "Passive Joint Book-Running Manager" |
| Underwriting or agent commission | `x:mgmtFee` | Toyota: 0.030% (J.P. Morgan), 0.150% (TFS) |
| EDGAR provenance | envelope | Accession number, form, filing time, extractor confidence, source quotes per field |

## Gaps needing a decision

Each gap is logged once in the gap log and decided once, then the decision becomes a crosswalk rule.

- [ ] **Governing law "New York".** `fields.js` only exposes `GoverningLaw/CountryCode`, so `US` loses the state. Option: add the BDT subdivision choice (`US-NY`) to the dictionary from the XSD.
- [x] **Sole bookrunner (10 December 2026).** `JOINT_BOOKRUNNER` with `Sole bookrunner: <name>` in notes, including self-led deals; no sole-role gap.
- [ ] **MTN agents and purchasing agents.** No exact code. Option: `PLACEMENT_AGENT`.
- [ ] **Passive bookrunners.** "Passive" has no code. Option: `JOINT_BOOKRUNNER` plus a note in `AdditionalIssuanceInformation`.
- [ ] **Parent-company guarantee.** `E.GuaranteeType` covers government, state and joint guarantees only. Option: leave `GuaranteeType` empty and keep the `GUARANTOR` party row.
- [ ] **US 30/360.** Term sheets rarely say which variant. Option: propose `30U/360`, always flagged.
- [ ] **Fixed-to-floating notes.** `InterestType` has `RESET` but no fixed-to-floating code. Option: the fixed period as `FIXED` plus the switch in `AdditionalIssuanceInformation`, until the floating template iteration.
- [ ] **Floating-rate determination.** Daily compounded SOFR without the SOFR Index has no clear `DeterminationMethod`. Option: leave empty, flagged.
- [ ] **Utility securitisations and other ABS.** Currently rejected upstream. Decide whether they are in scope.

## Deal grouping and preliminary-to-final matching

Every accession is stored, but filings for one deal share `deal_group_id` and appear as one intake row at any stage (preliminary, FWP or final 424B). A new filing joins an existing group when either:

1. **CUSIP:** at least one CUSIP is shared; or
2. **Issuer, shelf and notes:** an issuer CIK and `registration_no` match, at least one tranche has the same maturity year and `coupon_type`, and the filing dates are no more than 10 calendar days apart. A blank year on a preliminary matches but is flagged for confirmation.

The registration number alone is not enough: BMO files its Series K structured notes under the same shelf (333-285508) as its vanilla FRN. Different maturity years on one shelf therefore remain separate groups. The stored JPMorgan FWP **0001193125-26-491599** and final 424B2 **0001193125-26-492755** are one group.

The queue shows the latest filing's form, stage, size and filed date, plus the complete filing trail and links. Opening the group maps the latest filing and adds earlier-only values as proposals, each with its own source accession and quote. Latest values win for the same field; party roles and document lists are merged. Create deal / Link to existing deal updates the whole group. A new filing on a linked group shows **Update available** and offers before → after proposals on that deal; stage history remains in the DTS.

Duplicate detection remains separate: two filings of the same document under different accession numbers are duplicates on document hash, or on a shared CUSIP only when the earlier record has the same stage and form. A preliminary and its final share a CUSIP by design, so they remain reviewable filings in one group rather than duplicates.

## Test cases

Three real December 2026 deals, checked by hand against their EDGAR term sheets, are the regression fixtures. Any crosswalk change must still produce these values. Empty cells stay empty: the document does not state them.

| BDT target | BMO FRN 2028 | Toyota FRN 2027 | Equinix 2034 |
| --- | --- | --- | --- |
| Source | [FWP 0001193125-26-489853](https://www.sec.gov/Archives/edgar/data/927971/000119312526489853/d851494dfwp.htm) | [FWP 0000950103-26-018919](https://www.sec.gov/Archives/edgar/data/834071/000095010326018919/dd258276_fwp-mtn1389.htm) | [FWP 0001104659-26-135314](https://www.sec.gov/Archives/edgar/data/2015000/000110465926135314/tm2630906d6_fwp.htm) |
| Issuer / guarantor | Bank of Montreal | Toyota Motor Credit Corporation | Equinix Europe 2 Financing Corporation LLC / Equinix, Inc. |
| `SpecifiedCurrency` | USD | USD | USD |
| `TotalAggregateAmount/Value` | 550000000 | 2000000000 | 750000000 |
| `InterestType` | FLOATING | FLOATING | FIXED |
| Rate | SOFR + 67 `BASIS_POINT`, `INDEX` | SOFR + 40 `BASIS_POINT`, floor 0.000 | 6.300 |
| `MaturityDate` | 2028-12-15 | 2027-12-10 | 2034-02-15 |
| `IssuePrice/Value` (`PERCENT`) | 100.000 | 100.000 | 99.865 |
| `ReofferYield` / spread | | | 6.320 / UST + 140 `BASIS_POINT` |
| `PricingDate` / `SettlementDate` | 2026-12-07 / 2026-12-15 | 2026-12-07 / 2026-12-10 | 2026-12-07 / 2026-12-14 |
| `x:settlementBasis` | T+6 | T+3 | T+5 |
| `InterestPaymentFrequency` | QUARTERLY | MONTHLY | SEMIANNUALLY |
| `DayCountFraction` | ACT/360 | ACT/360 | |
| First payment | 2027-03-15 | 2027-01-10 | 2027-08-15, `LONG` |
| `BusinessDayAdjustment` | | MODIFIED_FOLLOWING | |
| Status | `SENIOR`, `BAIL-IN` | flagged: ranking not stated | `SENIOR` |
| Specified denomination / multiples | 2000 / 1000 | 1000 / 1000 | |
| CUSIP / ISIN | 06368M4K7 / US06368M4K78 (derived) | 89236TQR9 / US89236TQR94 (derived) | 29390XAQ7 / US29390XAQ79 (document) |
| Parties | BMO Capital Markets Corp. (`JOINT_BOOKRUNNER`, sole note, not flagged) | J.P. Morgan; Toyota Financial Services Securities (`PLACEMENT_AGENT`, flagged) | 11 `JOINT_BOOKRUNNER`, 10 `CO_MANAGER` |
| Ratings | | Moody's A1 positive; S&P A+ stable; Fitch A+ stable | Moody's Baa1 stable; S&P BBB+ stable; Fitch BBB+ positive |
| `GoverningLaw` | | flagged: New York | |
| `Optionality` | `CALL` | `NOT_APPLICABLE` | `CALL` |
| Preliminary match | 424B2 preliminary, 333-285508 | none on file | 424B5 preliminary, 333-299680 |

### JPMorgan sole-bookrunner regression

`fixtures/jpmorgan-fwp.json` is the stored payload of FWP **0001193125-26-491599**: JPMorgan Chase & Co., J.P. Morgan Securities LLC labelled **Sole Bookrunner**, and **23 co-managers**. Mapping must produce one `JOINT_BOOKRUNNER` and 23 `CO_MANAGER` rows, no sole gap or role flag, and `Sole bookrunner: J.P. Morgan Securities LLC` in `x:notes` and refreshed `AdditionalIssuanceInformation`. Create deal must succeed and hand the parties to unsaved review.
