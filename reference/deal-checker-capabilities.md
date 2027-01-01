# Deal Checker capabilities (living reference)

Keep this document in step with the Deal Checker. Any change to its checks, fixes or knowledge sources must update this file in the same change.

Code map: `supabase/functions/_shared/analytics-switch.ts` (the `analyticsAuthoritative` switch), `supabase/functions/_shared/settlement-cycles.ts` (settlement cycle data), `src/lib/analytics/` + `supabase/functions/analytics` (Analytics Service), `src/lib/execution/dates.ts`, `src/lib/bdt-bridge.ts` (unifiedChecks), `src/lib/termsheet/validate.js` (vendored, read-only), `src/lib/bondValidator.ts`, `src/lib/gleif.ts`, `src/lib/openfigi.ts`, `src/lib/conventionChecks.ts`, `src/lib/checkActions.ts`, `src/lib/deepAudit.ts`, `supabase/functions/audit-deal-fields-ai`, `src/components/termsheet/UnifiedDealChecker.tsx`.

## Overview

The Deal Checker acts as an automated bond compliance and syndicate validation desk. It is a **single unified validation surface** (`unifiedChecks`) that evaluates term sheet state in real time across four levels:

1. **ICMA taxonomy rules and identifiers** (instant offline validation, no arithmetic)
2. **Bond arithmetic from the IssuePort Analytics Service (QuantLib)**: calendars, settlement, schedules, price/yield/spread consistency. Until the `analyticsAuthoritative` switch is on, the old in-app date, holiday and yield checks keep running beside it (section 2).
3. **Live institutional registry verification** (GLEIF for LEIs, OpenFIGI for securities)
4. **AI document extraction and automated repair** ("Try to Fix" and auto-suggest driven by dropped prospectuses and term sheets)

Checks update live as terms are typed, stages advance, or documents are uploaded, and can be clicked to jump directly to any flagged field.

Deal-term editors now default to Auto Save, with a shared per-deal Manual Save alternative. Pricing text is retained exactly rather than rejected or corrected during entry; inline validation and confirmed-value prompts are deferred in these editors. The existing Deal Checker rules remain unchanged and its details open on demand. Saving is not publication or send approval; permission checks and audited persistence remain enforced. Numeric workspace aggregate amounts still require a representable number before persistence.

Deal-list row dots use the full published checker tally for colour, accessible name and tooltip together (not the capped Co-Pilot details). Before that tally exists, or after it is cleared, they retain the basic-summary colour and explicitly say “Deal Checker (basic checks)” with counts or “no issues found”, never “all checks passed”. No extra checker panels or background checks are mounted for rows; other uses of the dot are unchanged.

The field-certainty workspace retains the same live checks and field navigation. Actor sign-off/readiness gates have been retired; syndicate administrators control lifecycle stages. At Priced (BDT stage 5) metadata-enabled tranche templates flag each field that remains Open or Expected. Expected suggestions stay outside authoritative BDT values and generated external term rows until human confirmation. DCM/legal/counsel permissions remain unchanged. See [DTS field certainty](dts-field-status.md).

New Deal also offers Fixed-to-floating, Fixed reset / callable, Step-up and Inflation-linked. They retain distinct template identities and ICMA interest classifications (VARIABLE, RESET, FIXED and INDEX_LINKED_INTEREST respectively). For now they reuse the existing fixed-coupon entry/completeness family; this addition does not introduce specialist reset, transition or inflation eligibility checks, or assume a call date or index.

## What checks it can do

### 1. ICMA BDT & stage readiness rules
- **Stage-by-stage completeness:** required fields validated as deals advance (Announced → IPT → Books Open → Books Closed → Priced → Allocated → Settled).
- **Party roles & syndicate composition:** Issuer must be named; syndicated distribution needs at least two named managers/bookrunners; flags missing listing agents or stabilisation managers when applicable.
- **Identifier check digits:** ISIN (Luhn), Common Codes, offline LEI (ISO 7064 MOD 97-10).
- **Date chronology:** Pricing Date ≤ Issue Date ≤ Settlement Date < Maturity Date; flags divergence between final redemption and maturity.
- **Selling restrictions & target markets:** global note format vs US TEFRA (TEFRA D with temporary global notes; TEFRA C with permanent global notes); wholesale/ECP target markets vs retail prohibition legends (PRIIPs `NO_EEA` / `NO_UK`); UK Consumer Composite Investments (CCI) determinations.
- **Amounts and denominations:** total aggregate equals product aggregate; minimum denomination multiples. Price/coupon/yield direction is checked in the app until the switch is on (see section 2).

### 2. Bond arithmetic: IssuePort Analytics Service (QuantLib)
The service is the one engine for calculated values. It is not deployed yet, so its retirement of the old in-app checks sits behind ONE switch.

#### The `analyticsAuthoritative` switch (default OFF)
One value, `ANALYTICS_AUTHORITATIVE` in `supabase/functions/_shared/analytics-switch.ts`, read by the browser and by Co-Pilot. It is switched on only after the live service has been compared with the old checks on real deals.

While it is **off** the rules below run exactly as before. Service results, when available, are listed alongside them, and the "Analytics unavailable" item is added to the list; it never hides or replaces them.

Turning it **on** turns off exactly these rules, and nothing else:

| # | Rule | Where |
|---|---|---|
| 1 | A maturity, settlement, issue, pricing or first coupon date is not a business day (TARGET2 / London / US, with the Modified Following date) | `dateChecks` in `src/lib/execution/dates.ts` |
| 2 | Maturity is inconsistent with the tenor (more than 5 days from settlement + tenor) | `dateChecks` |
| 3 | Maturity-from-tenor suggestion (settlement + tenor, rolled Modified Following), shown as Expected | `suggestMaturity`, used by `withExpected` in `src/lib/fieldStatus` |
| 4 | Coupon dates fall on non-business days (first four coupon dates) | `coupon-dates-non-business` in `src/lib/bondValidator.ts` |
| 5 | Large coupon / yield divergence (more than 3 points) | `yield-coupon-gap` |
| 6 | Spread + mid-swap ≠ reoffer yield | `spread-yield-inconsistent` |
| 7 | Price, coupon and yield direction (premium, discount, par) | vendored check, filtered in `unifiedChecks` |
| 8 | Co-Pilot `checkCalendar` (TARGET2 / London / US holiday tables 2024–2027, Following and Modified Following roll, T+n date) | `supabase/functions/deal-copilot/knowledge/tools.ts` |
| 9 | Holiday calendar coverage note, non-business-day settlement / maturity / issue / pricing date, tenor / maturity mismatch (legacy validator only, not shown in the unified Deal Checker) | `calendar-coverage`, `settlement-non-business`, `maturity-non-business`, `issue-non-business`, `pricing-non-business`, `tenor-maturity-mismatch` in `src/lib/bondValidator.ts` (`ANALYTICS_RETIRED_RULE_IDS`) |

`supabase/functions/_shared/execution-validator.js` is the generated mirror of these rules. Nothing imports it; it is kept until the switch goes on.

Not behind the switch, removed for good (see [Settlement cycles](settlement-cycles.md)): the "Settlement not T+1 / T+2" warning and the "standard cycles are T+2 to T+5" warning. Co-Pilot's own accrual and T+1/T+2 settlement calculators also stay retired; `calculateBond` answers those.

#### The service
The only caller is the `analytics` adapter (session check, API key from secrets, 2 s timeout, one retry, logs request id/status/time only).
- **Checks:** the service's `checks` are appended to the Deal Checker with source `analytics`: red → fail, amber → warning, info → shown with an info icon and counted as passed. Calendars, business-day adjustment, coupon schedule, settlement cycle and price/yield/spread/coupon consistency all come from here.
- **Disagree:** an entered value the service disagrees with is kept; the service value shows beside the field ("QuantLib …") and the checker adds a warning that opens the field. No "Try to fix".
- **Calculated values:** fill only empty fields, held beside the field (never in the BDT value), marked "Calculated", replaced on every new answer, stored with the service stamp (engine, calendar and profile versions, input hash, request id). They stay out of Messages, alerts and XML until a banker presses Confirm.
- **Settlement:** new issues are outside the T+1 mandates and settle on the cycle agreed at pricing, so a new-issue settlement later than T+1 is never an error or warning, whichever way the switch is set. T+n is a profile default only; the service returns an info item when the entered settlement differs. Secondary-market standard cycles are effective-dated data used only for secondary trades and prices. Full rules: [Settlement cycles](settlement-cycles.md).
- **Issuer segments and profiles (contract 1.5.0, service v0.5.1):** the request carries `issuer_segment`, `currency` and, for Financials, `covered_bond`; `profile_id` is sent only when the banker has picked an override in the Analytics panel. The service chooses the default profile: USD financials/corporates → USD-SEC-CORP; USD agency/supranational/sovereign → USD-SSA; USD muni → USD-MUNI; EUR financials/corporates/agency/supranational/sovereign/muni → EUR-EUROBOND; EUR covered → EUR-COVERED; GBP any → GBP-EUROBOND (also `segment_map` from `GET /v1/profiles`). The app holds no copy of this map and never picks a profile. On 422 "no default profile" the panel shows "Choose a profile" and the checker adds the warning "Analytics profile not chosen".
- **Day counts (contract 1.2.1, service v0.3.1):** the BDT DayCount code is sent exactly as recorded. Accepted: ICMA_ACT/ACT, ISDA_ACT/ACT, ACT/ACT, ACT/360, ACT/365, ACT/365F, 30/360, 30U/360, 30E/360, ISMA_30/360, ISDA_30E/360, NL/365. BUS/252, ACT/365L, 30E+/360, 30/360M and 30/365 come back as 422 "day count ... is not supported": one warning on that tranche ("Day count … is not supported by analytics", opens the Day count field); other tranches and the adapter are unaffected and it is not counted as "Analytics unavailable". The canonical name the service used (`conventions.day_count`) is shown in the Analytics panel.
- **Regulatory capital (contracts 1.3.0 / 1.4.0, services v0.4.0 / v0.5.0):** each Financials tranche has one Analytics-panel regime/tier picker grouped under Insurers (Solvency II / Solvency UK: Tier 2, Tier 3) and Banks (CRR / PRA Rulebook: AT1, Tier 2, Eligible liabilities). It updates `x:regulatoryRegime` and the BDT Regulatory capital label together; eligible liabilities also use `x:eligibleLiabilities` to distinguish them from other bail-in debt. "First call date" (x:firstCallDate) and "First incentive-to-redeem date" (x:firstIncentiveDate) are per tranche in the Analytics panel (e.g. a 10NC5 and a 30NC10): Tranche A uses the deal-level values in All fields, later tranches start from them and keep their own; regime, tier, eligible-liabilities flag and CET1 trigger are each tranche's own and never borrowed from Tranche A. AT1 alone shows "CET1 trigger (%)" (x:triggerCet1Pct). Perpetual reuses BDT Maturity type PERPETUAL: the request sends `perpetual: true`, omits `maturity_date`, and includes first call when recorded; the service requires it and prices to first call. `regulatory_capital` is sent only when regime and tier are both set. Failed items arrive as service checks `regcap_*` (warning), passes as info; block item statuses can be pass, fail, confirm (amber) or info. The "Regulatory capital" block shows the rule reference, automatic items (`{ id, status, message }`; fail and confirm in amber) and confirm-from-documents checkboxes (plain strings; the string is the key). Each tick is saved at once per tranche in `deal_regcap_confirmations` through `set_regcap_confirmation` (term editors only; who and when set by the backend) and every tick and untick is written to the audit record (REGCAP_CONFIRMED / REGCAP_UNCONFIRMED). Eligibility flags only; no rules for insurer Restricted Tier 1, legacy grandfathering or TLAC specifics. See [Insurers](regulatory-capital-insurers.md) and [Banks](regulatory-capital-banks.md).
- **Covered bonds:** flagged by the BDT Regulatory capital label (COVERED / STRUCTURED_COVERED). "Extended maturity date" (x:extendedMaturityDate, Interest section, shown for covered or extendible maturities) is sent as `extended_maturity_date`; the service prices to the scheduled maturity and returns an info item, or a red item if the extension is not after maturity.
- **US munis:** the coupon is set by the structure (often 5% premium bonds). The service never suggests a coupon from the yield: the coupon stays Pending until entered and premium prices are not flagged.
- **Fallback:** secrets `ANALYTICS_BASE_URL` / `ANALYTICS_API_KEY` missing, timeout, unreachable, 5xx or bad key → empty calculated fields show "Pending", one warning "Analytics unavailable", no value is calculated in the app as a substitute; the old checks above still run while the switch is off.
- **Panels:** scenarios (±5/±10 bp yield and price) and the coupon schedule with moved dates and the service's reason, per tranche on Deal term sheets; never saved.
- **Always in the app (not behind the switch):** benchmark & currency pairing (EUR vs Bund/DBR/OBL/Bobl; USD vs US Treasuries; GBP vs Gilts; CHF vs Eidgenossen; JPY vs JGBs), governing law compatibility, date order (pricing ≤ issue, settlement after pricing, maturity after issue/settlement), day count vs interest type, denomination, identifiers.

### 2-tr. Pricing checks per tranche
Each tranche prices separately. Reoffer price, the benchmark terms (security, source, maturity, coupon, price, yield), Spread to benchmark and its type, the mid-swap terms (rate, term, term period, description) and Spread to mid-swaps and its type are held per tranche (`scope: 'own'` in `src/lib/trancheFields.ts`): Tranche A in the main term sheet, later tranches in their own values, never inherited from Tranche A.

- The DEAL TERMS checker runs the existing pricing rules on every later tranche's own terms (`tranchePricingChecks` in `src/lib/bdt-bridge.ts`): reoffer price out of range, spread + mid-swap against reoffer yield, spread quoted over the wrong curve for the currency, and price / coupon / yield direction. Same rules and levels as Tranche A; no new rule; deal-wide checks are not repeated.
- Items are titled "Tranche B: …" and open that tranche's term sheet. "Try to fix" never edits Tranche A for a later tranche's item.
- These fields are outside the template lists, so they add nothing to the status counts or to the "Pricing term sheet incomplete" check.
- Entry rules (`src/lib/pricingEntry.ts`, shared by the table cell, the tranche panel and All fields): prices are plain decimals above zero; rates and spreads are plain decimals (negative allowed); mid-swap term is a whole number above zero; text is trimmed to single spaces, at most 100 characters. Invalid text is never stored and blocks Save; an obvious correction (decimal comma, a trailing % or bp, a leading +, letter O for zero) is offered for the banker to confirm, never applied. A recorded value that predates the rules is marked but does not block Save until edited.

### 2-seg. Issuer segments
One definition, `src/lib/issuerSegments.ts`, used for profile selection, Deal Checker rules, filters, EDGAR intake and Co-Pilot:

| Segment | Service code | Covers |
|---|---|---|
| Financials | `financials` | Banks, insurers, finance companies, including covered bonds |
| Corporates | `corporates` | Non-bank |
| Agencies | `agency` | State-owned or state-backed issuers within one sovereign state, for example KfW |
| Supranationals | `supranational` | Owned by several states, for example EIB, World Bank |
| Sovereigns | `sovereign` | |
| Munis | `muni` | Including local and regional government |

- **Field:** "Issuer segment" (x:issuerSegment) at deal level, in the Parties section. BDT 2.0 has no segment element; the BDT issuer Party type is reused as the default.
- **Party type → segment:** FINANCIALINSTITUTION → Financials; CORPORATION and PARTNERSHIP → Corporates; NATIONAL → Agencies (ICMA has no agency value); SUPRANATIONAL → Supranationals; SOVEREIGN → Sovereigns; MUNICIPAL, PROVINCE, STATE, COUNTY → Munis. The entered field always wins.
- **ICMA default and banker override:** ICMA BDT is the default: the segment comes from the issuer's PartyType (PROVINCE, STATE and COUNTY, e.g. German Länder, Canadian provinces and US states, stay in Munis). A banker can enter a different segment during execution; the entered segment is used. When it differs from the ICMA default the checker shows one warning, e.g. "Issuer segment Agencies differs from ICMA party type default (PROVINCE → Munis)" (opens the field). It never blocks. The banker can dismiss it: who and when are recorded (`deal_check_dismissals` via `dismiss_deal_check`, term editors only, audited as DEAL_CHECK_DISMISSED) and it stays dismissed until the saved segment or issuer party type changes again, when the dismissal is cleared. Unlike other warnings it is not ignored in the browser and has no Restore.
- **No default:** when the issuer party type is empty or unknown there is no default and no warning; the segment is empty until chosen.
- **Former combined value:** a deal stored as AGENCIES_AND_SUPRANATIONALS becomes Agencies where the issuer party type is NATIONAL and Supranationals where it is SUPRANATIONAL; otherwise it has no segment and the checker warns "Issuer segment: choose Agencies or Supranationals" (opens the field). Never guessed; `ssa` is never sent to the service.
- **Filters:** only the EDGAR queue has an issuer-segment filter (All segments plus the six segments). The Digital Term Sheet deal list always shows every deal the user may see, newest first, and ignores any old `?segment=` link. EDGAR uses the latest stated segment in the filing group, retaining an earlier-only value; missing/unmapped values appear only under All segments.
- **Rule:** a covered bond whose segment is not Financials → warning.
- **EDGAR:** a record that states `deal.issuer_segment` (financials, corporates, agency, supranational, sovereign) proposes the field; otherwise the review shows the open question "Issuer segment". US munis are not SEC-registered and are not on EDGAR (MSRB EMMA), so `muni` is never proposed. The former `ssa` value is not proposed either: the reviewer is asked to choose Agencies or Supranationals.

### 2a. Floating-rate conventions (when Interest type is FLOATING)
- **Day count vs currency:** ACT/360 for EUR, USD, CHF; ACT/365F for GBP, CAD, AUD; ACT/360 or ACT/365F for JPY (warning otherwise).
- **Business days:** Modified Following expected; unadjusted interest periods flagged.
- **Coupon frequency:** annual, biannual or at-maturity payment flagged as unusual.
- **ISDA definitions:** missing → warning; 2006 → warning (2021 carries the risk-free-rate fallbacks); 2021 → pass.
- **Floor/cap:** floor above cap → fail; no floor → warning (zero floor is standard).
- **Fixed coupon on an FRN:** warning.
- **Reference rate vs currency:** VDR boxes "Reference rate" (x:referenceRate), "Reference rate level (%)" (x:referenceRateLevel, the numeric level sent to the Analytics Service; it never implies which rate) and "Margin (bp)" (x:floatingMargin) appear in the Interest section for floating deals (not part of BDT 2.0, not in the XML). SOFR→USD, €STR/EURIBOR→EUR, SONIA→GBP, SARON→CHF, TONA/TIBOR→JPY, CORRA→CAD, BBSW/AONIA→AUD; mismatch → fail, missing rate or margin → warning, non-numeric margin → fail.

### 2b. ESG disclosure (ICMA Green/Social/Sustainability Bond and SLB Principles)
- **Framework cited:** labelled bonds without a document named "framework" in the Documentation list → warning.
- **External review:** no second party opinion / external review / verification cited → warning.
- **Sustainability-linked:** no coupon step-up margin → fail.
- **Use-of-proceeds (green, social, sustainability):** no allocation/impact reporting document cited → warning.
- **Auto-citation:** every file dropped on a deal (ESG documents included) is cited in the Documentation list by file name on drop; checks match on those names.
- **Unlabelled:** green/social/sustainability documents cited but no ESG label → warning.

### 3. Live entity & security registry checks (hybrid)
- **GLEIF LEI registry:** valid LEIs checked live for active status and legal-name match.
- **Unidentified entity matching:** name without LEI → live GLEIF search with ranked suggestions (never auto-applied).
- **OpenFIGI mapping:** ISIN → FIGI, Share Class FIGI, Composite FIGI (suggestions never auto-applied).
- **CUSIP check digit:** fails a CUSIP in the identifiers list whose ninth character does not match the modulus-10 check digit (offline, `identifierChecks` in src/lib/conventionChecks.ts). Added for EDGAR intake, whose filings carry CUSIPs.
- **Regulatory reporting:** warns when reporting pairs are incomplete (ESMA MiFIR/EMIR/SFTR: ISIN + issuer LEI; FINRA TRACE: CUSIP/FIGI for USD deals).

### 4. Document repository alignment & "Try to Fix"
- **Vault document verification:** documents stored in the deal's Documents tab turn "No deal documents attached" green.
- **Auto-fix actions:** "Try to Fix" (warnings and fails) fills currency, benchmark, tenor, bookrunners, common code, FIGI, GLEIF legal name or saved documents from the last dropped file or registry data. Fixes edit only the unsaved Fill state; the user still presses Save. Warnings can be ignored per deal (per browser).

### 5. AI Deep Audit (on demand, Claude)
- **Trigger:** "Run Deep Audit" inside the expanded Deal Checker (a compact chip on the Deal Terms row with counts, refresh and expand chevron); disabled until the deal has stored documents. Uses the Claude model chosen in Settings.
- **Scope:** compares only the live Fill field values against text from the deal's stored documents (high-value sections: terms and conditions, use of proceeds/ESG, redemption/dissolution, pricing supplement/final terms). Chat blasts are not audited.
- **Severity:** every finding is a **warning** (marked AI), never a fail. A clean run shows one pass.
- **Actions:** click to open the field; "Try to fix" writes the document value into the unsaved Fill state only when the document states it unambiguously; the user still saves. Results are kept per deal in the browser until the next run.

## Deal Co-Pilot (deal-linked, separate from the live checker)
- Source transfer guide and VDR host template: `reference/deal-copilot/`; copied domain rules: `src/lib/copilot/`; Cloud coordinator: `supabase/functions/deal-copilot`.
- One coordinating Claude agent reads saved BDT terms, runs the source's deterministic checks, reads completed document reports and proposes corrections. It does not replace the VDR checker, registry checks or Deep Audit.
- Upload starts a document comparison and subsequent automatic syndicate review. Saving BDT terms queues a deduplicated review. Exact source quotes and atomic live comparisons protect against unsupported and stale corrections.
- Originals remain in VDR's private repository. Copied reader limits: 10 MB, PDF 50 pages with readable text on every page, 60,000 characters; DOCX text excludes interpretation of comments/revisions/images. Oversized/unreadable originals remain saved, but Co-Pilot needs a split/readable source.
- Conversations, dated reports and corrections persist per VDR deal. Deal members use the agent; only server-authorized term editors decide changes, with stale-original checks. Agents never approve.
- Event-driven durable jobs, expiring leases, single-flight, superseded-result protection, explicit failed/paused resumption and global provider-credit/access blocks. No scheduled watcher. Historical source workspace records require export/import.
- Programme-ceiling quotations are withheld from tranche-size corrections; a programme maximum is not this bond's issuance amount.
- **Shared Deal Checker resources:** the coordinator and specialists can read the live checker results the user sees (incl. ignored flags, GLEIF/OpenFIGI, ESG, Deep Audit items), query GLEIF and OpenFIGI live, get all bond arithmetic from the Analytics Service (calculateBond; "Analytics unavailable" instead of a figure when it is down) and search the bundled library (complete May 2026 ICMA Handbook preferred over historical Appendix A8, Appendix C1, DLT FAQ, HKMA digital green bond precedent, BDT v2.0 XSD/enums/types/example, this reference). Compliance: checker results, GLEIF, OpenFIGI, library; Pricing: checker results, Analytics Service, library; ESG and Communications: checker results, library. No sanctions feed. Registry suggestions are never auto-applied. 
- **Merged panel:** the Deal Checker renders inside the Deal Co-Pilot panel at the top of each deal (always visible; chat, corrections and reviews expand below). Every warning/fail has **Ask Co-Pilot**, which sends that check to the chat for an explanation and, when evidenced, a correction for term-editor approval. Save/upload-triggered reviews receive the checker results and store a snapshot (tally + open warnings/fails) in the report.
- Explicit coupon percentages (including “per annum”) are normalized to numeric Fill values while preserving the verbatim evidence quote.

## New Issue Board update checker
- **Check update** uses the selected Claude model to review the current update's subject/body and readable excerpts of its own attachments, not syndicate chat or another update's documents.
- Both board checker entry points pass attachments. Shared PDF/DOCX readers extract content; unsupported/unreadable files produce explicit warnings, never a clean verification claim.
- AI findings are warnings only and never modify data. Earlier indicative terms are not assumed final. Results clear when the selected update, edits or attachments change.
- **Saved deal checks** remain a separately labelled deterministic assessment. Its Refresh does not run AI; **Check update** reruns the content audit.
- Invalid AI output reports failure instead of silently reporting zero findings.

## Knowledge base

| Knowledge layer | Sources | Role |
| :--- | :--- | :--- |
| ICMA Bond Data Taxonomy (BDT v2.0) | `schema/icma-bond-data-taxonomy.xsd`, enums and type-restriction schemas | Data dictionary, required fields by stage, XML schema validation. |
| ICMA Primary Market Handbook | Complete 493-page edition, last updated May 2026 (`reference/ICMA-Primary-Market-Handbook-May-2026.txt`; original PDF: `src/assets/icma-handbook-may-2026.pdf.asset.json`) | Preferred Co-Pilot handbook reference, including chapters 1–12 and appendices A/B/C. Takes precedence over older handbook editions wherever they overlap or conflict. September 2018 Appendix A8 remains available for historical queries only. Applicable law and transaction legal documents prevail. Deterministic checker rules are unchanged. |
| ICMA Sustainable Finance Principles | Green Bond, Social Bond, Sustainability Bond Guidelines and Sustainability-Linked Bond Principles | ESG framework, external review, reporting and SLB step-up disclosure rules. |
| ISDA Definitions & money-market conventions | 2006/2021 ISDA Definitions; currency day-count conventions | Floating-rate determination, fallbacks and accrual conventions. |
| GLEIF Global Registry | `api.gleif.org` via the gleif-lookup function | Live source of truth for LEIs, legal names, registration status. |
| OpenFIGI & global reporting | `api.openfigi.com` + ESMA RTS 23 / MiFIR / EMIR / SFTR, FINRA TRACE | Security identifiers and cross-border reporting requirements. |
| IssuePort Analytics Service | Stateless Python + QuantLib container (own AWS account, London), contract v1 `/v1/calculate` | Only source of bond arithmetic: calendars, settlement, schedules, yields, prices, duration, proceeds, scenarios; every answer carries a version stamp. |
| Deal-specific vault documents | Offering circulars, term sheets, prospectuses, supplements in the deal repository | Parsed by Claude models to suggest terms, propose citations and feed "Try to Fix". |

## Co-Pilot checker remediation (after every save)
After a term-sheet save, the Co-Pilot waits for the Deal Checker to recalculate, then its automatic review works through every open fail/warning (ignored warnings skipped). Each finding is reported as "correction proposed" (only when an evidenced, verbatim-quoted term correction survived the evidence guard) or "needs human input". Proposals still require term-editor approval with stale-value checks; nothing is saved automatically. Live pass/warning/fail counts show in the Co-Pilot panel header. Code: src/lib/copilot/liveChecks.ts (waitForFreshChecks), supabase/functions/deal-copilot/domain/remediation.ts.

- Priced deal completeness (src/lib/execution `pricingDealCompleteness`): fails for any tranche whose final size, issue price, re-offer yield or fixed coupon is not Set, for an unset total size, and for an unset USD-equivalent total on multi-currency deals. Talk/size wording fields are excluded from template completeness.
- Date checks (src/lib/execution/dates.ts) replace the hard-coded-calendar VDR business-day/tenor rules: rule-based TARGET2/US/London calendars for any year, run only on dates that exist. Missing evolving fields are not issues before Priced.
