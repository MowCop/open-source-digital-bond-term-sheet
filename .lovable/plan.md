# Connect the DTS to the IssuePort Analytics Service

## Outcome
Every bond number in the DTS comes from the Analytics Service. Until `ANALYTICS_BASE_URL` and `ANALYTICS_API_KEY` exist (neither is set today), the DTS runs in the "Analytics unavailable" fallback: calculated fields show pending, the Deal Checker goes amber with one item, and bankers keep typing.

```text
Fill / tranche table / doc drop / Deal Checker / Co-Pilot tool
        |  (debounce 300 ms, newest request wins)
src/lib/analytics  (pure: map, merge, provenance, display)
        |
supabase/functions/analytics  (session check, key, 2 s timeout, 1 retry, timing)
        |
POST {ANALYTICS_BASE_URL}/v1/calculate
```

## Build steps
1. **Adapter.** New edge function `analytics` plus shared client `_shared/analytics-client.ts` (also imported by Co-Pilot). Verifies the caller's session and deal membership, validates the body with Zod, calls the service with a 2 s timeout and one retry, returns the response untouched. Missing secrets, timeout, network error or 5xx return `{ unavailable: true, reason }`; 401 and 422 are passed back as errors with the service's `detail`. Logs request ID, status and milliseconds only, never the body.
2. **Mapping module** `src/lib/analytics/` (no React, no Cloud imports): `request.ts` (tranche → request), `profile.ts`, `merge.ts` (response → field overlay), `checks.ts` (service checks → Deal Checker items), `types.ts`. Reads each tranche through the existing `trancheBdtState`, so Tranche A and later tranches use one path.
3. **Field mapping (reusing existing fields).**
   - `spread_basis`: existing "Spread quoted vs" (`x:spreadConvention`): UST / BENCHMARK → government, MS → mid_swaps; interest type FLOATING → floating. No new field.
   - `reference_rate`: existing "Benchmark yield" (government) or "Mid-swap rate" (mid_swaps).
   - `spread_bp`: existing reoffer spread to benchmark / to mid-swaps; floating margin for FRNs.
   - `coupon`, `reoffer_yield`, `issue_price`, pricing / settlement / maturity / first coupon dates, nominal amount, combined fee %, gross and net proceeds, day count, frequency: existing BDT fields.
   - `tenor_years`, `issue_price_rounded`, `modified_duration`, `dv01`: no DTS field exists; shown in the analytics panel only, not added to the term sheet.
4. **Profile.** USD + "SEC registered" → USD-SEC-CORP; USD + issuer type supranational / sovereign / national → USD-SSA; EUR → EUR-EUROBOND; GBP → GBP-EUROBOND. Banker override stored per tranche in the deal workspace. Anything else: no call, fields left as they are (see open decisions).
5. **Calling.** Hook `useTrancheAnalytics` used by Fill, the tranche table and the Deal Checker: 300 ms debounce, `AbortController` plus a sequence number so an older answer is dropped, re-run after a document drop that changes a mapped field, and on Deal Checker refresh. Request ID `<deal>-<tranche>-<uuid>`.
6. **Provenance.** A field with an entered or document value is never written. For an empty field the service value is held as a `calculated` record (value, stamp, request ID) beside the field, shown in the input with a "Calculated" marker, replaced on each new answer and removed when the banker types. `disagree`: entered value stays, the service value shows beside it, and the Deal Checker adds an amber item. `pending` and fallback: the field shows "Pending". Stamps are kept with the field record on save and in the audit table below.
7. **Deal Checker.** Service `checks` are appended to `unifiedChecks` with new source `analytics` (red → fail, amber → warn, info → info, a new non-counting level). Fallback adds one amber item "Analytics unavailable". Navigation targets go through `checkActions.ts`; no "Try to fix" for analytics items.
8. **Settlement.** Remove the fixed T+1 / T+2 rule; a later agreed settlement is no longer flagged. The only settlement-cycle message is the service's info item.
9. **Scenario panel** on the Deal Term Sheets page per tranche: spread move, yield, price, headed "Scenarios". Read-only, never saved, no helper text.
10. **Schedule panel**: accrual start/end, payment date; moved dates marked with the service's reason.
11. **Co-Pilot.** New tool `calculateBond` in `knowledge/tools.ts` calling the shared client; prompt rule that all figures come from it and that it reports "Analytics unavailable" rather than computing. Pricing specialist's own date counting removed.
12. **Measurement.** Edge function records one row per call (no terms); the browser adds its own round-trip time. Small latency summary (count, p50, p95, failure rate) in Master Admin.
13. **Tests** (mocked service): fill-empty-only; disagree; pending when down, timed out, 5xx or secrets missing; stale response dropped; stamp stored with calculated value; profile selection; T+5 USD not flagged; Deno tests for the adapter (no body in logs, retry once, fallback shape).
14. **Docs**: update `reference/deal-checker-capabilities.md`, regenerate the Co-Pilot library, add an AGENTS rule ("bond arithmetic only via the analytics adapter").

## Retire / keep
**Retire from `src/lib/bondValidator.ts`**
- `TARGET2_HOLIDAYS`, `LONDON_HOLIDAYS`, `US_HOLIDAYS`, `holidaySet`, `isBusinessDay`, `modifiedFollowing`, `calendarForCurrency`
- `CALENDAR_MAX_YEAR`, `beyondCalendarCoverage`, rule `calendar-coverage`
- rules `settlement-non-business`, `maturity-non-business`, `issue-non-business`, `pricing-non-business`
- `generateCouponDates`, rule `coupon-dates-non-business`
- `tenorToDays`, rule `tenor-maturity-mismatch`
- `expectedSettlementDays`, rule `settlement-convention`
- `checkYieldCouponConsistency` (`yield-coupon-gap`), `checkSpreadYieldImplied` (`spread-yield-inconsistent`)

**Keep in `bondValidator.ts`**
- ISIN, ISIN country prefix, LEI format and check digit, CUSIP, common code
- `pricing-after-issue`, `maturity-before-issue` (date order only)
- size parsing and `size-very-small`, `zero-coupon-rate-set`, `daycount-interesttype-mismatch`, `reoffer-price-extreme`
- `floating-no-spread`, `frn-no-reference-rate`, `denomination-below-minimum`
- `governing-law-currency`, `benchmark-currency-mismatch`, `scanTextBenchmarks`

**Other arithmetic found (same rule applies)**
- `src/lib/execution/dates.ts`: a second, rule-based holiday engine (`holidays`, `isBusinessDay`, `rollModifiedFollowing`) and `dateChecks` (non-business-day and tenor-vs-maturity warnings) → retire; keep "settlement after pricing" and the message date formatter.
- `suggestMaturity` (used by the field-certainty "Expected" maturity) → the contract returns no maturity from tenor, so there is no replacement; see open decisions.
- `src/lib/taxonomy/validator.ts`: `businessDaysBetween` and the `SETTLEMENT_CYCLE` warning (weekends only, T+2 to T+10) → retire; keep the order errors.
- Vendored `src/lib/termsheet/validate.js` "Price, coupon and yield disagree" → not edited (vendored); hidden in `bdt-bridge.ts` and replaced by the service's `disagree`.
- Co-Pilot `knowledge/tools.ts` holiday tables and `checkCalendar`, and the settlement-day counting in `domain/specialists.ts` and `src/lib/copilot/specialists.ts` → replaced by `calculateBond`.
- `supabase/functions/_shared/execution-validator.js`: the mirrored copies of all the above → removed in step with the browser.

## Conflicts with current code and rules
- `execution-validator.js` says it is generated by `scripts/gen-execution-validator.mjs`, which is not in the project. It would need hand-editing or a restored generator; I would restore a generator.
- Current rule "empty authoritative fields remain empty": calculated values are therefore kept beside the field, not in the BDT value, until the decision below.
- Field status today is only set / expected / open, and the save path classifies status in the database; `calculated` must be added in both. First build step is to read that trigger and confirm.
- `spreadConvention()` defaults a USD floating tranche to UST (the open Sasol fault). The new basis mapping fixes the basis; the Message wording stays "US$ Libor + spread" per your earlier instruction.
- "Reference rate" for FRNs is a name (SOFR, EURIBOR…), with no numeric level field.
- The ask is for checks on every keystroke; live GLEIF/OpenFIGI already work that way, so no conflict, but each call needs network, so offline typing shows Pending.

## Technical details
- Migration: table `analytics_calls` (request_id, deal_id, tranche, user_id, outcome, http_status, edge_ms, client_ms, stamp jsonb, created_at); members of the deal can read, only the function inserts, the caller may set `client_ms` on their own row. No terms stored; `stamp.input_hash` is a hash.
- Migration: allow `calculated` in the saved field record (after confirming the trigger).
- `CheckItem.src` gains `'analytics'`; `CheckLevel` gains `'info'`.
- New files: `supabase/functions/analytics/index.ts`, `handler.ts`, `handler_test.ts`; `supabase/functions/_shared/analytics-client.ts`; `src/lib/analytics/{types,request,profile,merge,checks,client}.ts`; `src/hooks/useTrancheAnalytics.ts`; `src/components/termsheet/{ScenarioPanel,SchedulePanel,CalculatedMark}.tsx`; `src/test/analytics/*.test.ts`.
- Changed: `bondValidator.ts`, `bdt-bridge.ts`, `execution/dates.ts`, `fieldStatus/index.ts`, `taxonomy/validator.ts`, `checkActions.ts`, `TermSheetField`, `TermSheetFill.tsx`, `DealTermSheets.tsx`, `TranchePanel.tsx`, `UnifiedDealChecker.tsx`, `dealWorkspace.ts`, Co-Pilot `knowledge/tools.ts`, `agent.ts`, `domain/specialists.ts`, `src/lib/copilot/specialists.ts`, `execution-validator.js`, Master Admin page, reference docs, existing tests that assert retired rules.

## Open decisions (I will use the stated default unless you say otherwise)
1. **Do calculated values count as recorded terms?** Default: they show in the DTS marked "Calculated" but stay out of Messages, alerts and BDT XML until a banker confirms them.
2. **Floating-rate reference level.** Default: add one numeric field "Reference rate level (%)" for FRNs; I will not pick or imply which rate it is.
3. **USD deals that are neither SEC-registered nor SSA (144A / Reg S corporates) and other currencies.** Default: no automatic profile; banker chooses one, otherwise no calculation and no amber light.
4. **Maturity suggested from tenor.** Default: remove the suggestion, since the service does not return one.
