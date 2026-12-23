# Deal list Deal Checker accessibility fix

## Root cause found

The deal list renders `DealCheckFlag` in each row (`src/pages/DealsPage.tsx`). Its accessible name and tooltip come from `useDealChecker`, which independently calls the legacy `validateDeal` against the flat saved deal record. That summary announces “all checks passed” whenever it counts no errors or warnings, including an empty result list.

The visible expanded Deal Checker uses a different source: `UnifiedDealChecker` combines BDT checks, deal completeness, later-tranche pricing checks, analytics, identifier lookups and audit findings, removes dismissed warnings, and publishes its complete tally through `publishCheckerStatus`. Thus the row can announce passed while the actual checker chip shows failures or warnings.

Important distinction: the row's small coloured dot and its own accessible label currently use the same legacy summary; I found no separate label-versus-dot calculation inside that component. The confirmed disagreement is between that independent row summary and the unified checker chip. The existing 120-item limit applies to Co-Pilot's shared check details, not the complete published checker tally. The previously fixed result-array clearing issue is also already fixed here; neither needs changing for this request.

## Proposed change

1. **Before a full tally exists (basic summary):** the row keeps today's dot exactly as it is, with the same colour from the existing basic summary and no new grey or neutral state. Only its accessible name and tooltip change, so they never claim a full pass: "Deal Checker (basic checks): no issues found", "Deal Checker (basic checks): 2 fails", "Deal Checker (basic checks): 3 warnings" (both counts when both exist). The words "all checks passed" are never used for the basic summary.
2. **Once the full checker has published a tally for that deal:** using the existing status subscription by deal ID, the row switches to that tally for colour, accessible name and tooltip together. Red announces fails (and warnings too if both), amber announces warnings, and green announces "Deal Checker: all checks passed". All three come from one presentation value, so they cannot diverge.
3. **If that status is cleared:** the row falls back to the basic-summary behaviour in point 1.
4. Do not run the full checker for every row: no extra mounting and no background calculation.
5. Deal-list rows only. Other uses of `DealCheckFlag` stay unchanged. No validation rule, dismissal, top-bar, navigation, persistence or Co-Pilot detail-cap changes. No visible hint text and no layout change.

## Files to change

- `src/pages/DealsPage.tsx` — opt the row indicator into the unified checker tally.
- `src/components/DealCheckFlag.tsx` — subscribe by deal ID for that mode and use the published tally when present, else the basic summary with "(basic checks)" wording; colour, accessible name and tooltip from one presentation value.
- `src/test/dealCheckFlag.test.tsx` — new focused rendering regressions for the actual row indicator.
- `reference/deal-checker-capabilities.md` — briefly document the row's use of the complete published tally and the basic-checks wording before it exists.

Reuse `src/lib/copilot/liveChecks.ts` and its existing status subscription without changing its tally or publication logic. Leave `useDealChecker` and its other callers unchanged.

## Tests and acceptance checks

- Basic-summary rows (no published tally) never announce "all checks passed", whether that summary has no issues, fails or warnings, and keep today's dot colour.
- A published failing tally makes the dot red and announces fails, overriding a green basic colour; with warnings too, it announces both.
- A published warning-only tally makes the dot amber and announces warnings.
- A published all-pass tally makes the dot green and announces "Deal Checker: all checks passed".
- Clearing the published status falls back to the basic-summary colour and wording.
- Two rows use their own deal IDs, with no counts leaking between deals.
- More than 120 checks, including a failure beyond the detail cap, keep the full published count.
- Other indicator uses keep their behaviour.

After approval, run the full application suite with `bun run test --maxWorkers=2`, inspect the latest platform build/typecheck result, and run `bun run build` for the requested production-build check. Exercise the deal list in the signed-in browser, inspect accessible names against chip states and verify layout at 1280 × 1800. Any controlled responses used for that check will be reported as test data, not live results. Do not change real deal terms to reproduce the bug.

## Differences and boundaries

No new visual state: before a full tally exists, the dot looks exactly as it does today, and only its wording says it reflects basic checks. Collapsed rows whose full checker has not run keep the basic-summary state; no extra checkers are mounted or calculated. The root cause is the independent legacy summary, not a confirmed mismatch between the row dot and its own label.

No database changes, new hints, broad accessibility audit or validation-rule changes are proposed. No implementation, tests or build have been run in plan mode.
