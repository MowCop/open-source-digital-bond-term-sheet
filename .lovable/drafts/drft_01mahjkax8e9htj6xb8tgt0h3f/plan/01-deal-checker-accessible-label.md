# Deal list Deal Checker accessibility fix

## Root cause found

The deal list renders `DealCheckFlag` in each row (`src/pages/DealsPage.tsx`). Its accessible name and tooltip come from `useDealChecker`, which independently calls the legacy `validateDeal` against the flat saved deal record. That summary announces “all checks passed” whenever it counts no errors or warnings, including an empty result list.

The visible expanded Deal Checker uses a different source: `UnifiedDealChecker` combines BDT checks, deal completeness, later-tranche pricing checks, analytics, identifier lookups and audit findings, removes dismissed warnings, and publishes its complete tally through `publishCheckerStatus`. Thus the row can announce passed while the actual checker chip shows failures or warnings.

Important distinction: the row's small coloured dot and its own accessible label currently use the same legacy summary; I found no separate label-versus-dot calculation inside that component. The confirmed disagreement is between that independent row summary and the unified checker chip. The existing 120-item limit applies to Co-Pilot's shared check details, not the complete published checker tally. The previously fixed result-array clearing issue is also already fixed here; neither needs changing for this request.

## Proposed change

1. Make the deal-list row indicator subscribe to the complete checker status for its own deal ID. Use that one tally for its colour, accessible name and existing tooltip; do not recalculate, cap or count another list of checks.
2. Use a single presentation mapping for known states: any fail is red and announces the fail count; otherwise warnings are amber and announce the warning count; a known tally with no fails or warnings is green and announces passed. When both fails and warnings exist, include both counts in the accessible name.
3. Treat an absent checker status as unknown, never as a zero tally. Announce “Deal Checker: not yet checked”. Retain the dot's size, position and ring; use a neutral existing theme colour for this state rather than suggesting green success. When the checker mounts, updates or clears its status, the row updates from the same source.
4. Keep other uses of `DealCheckFlag` unchanged by making the published-tally behaviour explicit for deal-list rows only. Do not alter validation rules, dismissal rules, checker mounting, navigation, top-bar behaviour, data persistence or the Co-Pilot detail cap.
5. Add no visible hint text and preserve all existing layout and controls.

## Files to change

- `src/pages/DealsPage.tsx` — opt the row indicator into the unified checker tally.
- `src/components/DealCheckFlag.tsx` — subscribe by deal ID for that mode and derive colour, accessible name and tooltip from one presentation value, including unknown.
- `src/test/dealCheckFlag.test.tsx` — new focused rendering regressions for the actual row indicator.
- `reference/deal-checker-capabilities.md` — briefly document the row's use of the complete published tally and unknown state.

Reuse `src/lib/copilot/liveChecks.ts` and its existing status subscription without changing its tally or publication logic. Leave `useDealChecker` and its other callers unchanged.

## Tests and acceptance checks

- A row with a failing tally has the red chip and announces fails, never passed.
- A warning-only tally has the amber chip and announces warnings.
- A known all-pass tally has the green chip and announces passed.
- An unknown tally announces not yet checked and never passed.
- A tally with both failures and warnings announces both, with red taking precedence.
- Publishing a newer tally updates the same mounted row's colour and accessible name together; clearing it restores unknown.
- Two rows use their own deal IDs, without leaking counts between deals.
- More than 120 checks, including a failure beyond the detail cap, retain the complete published count.
- Existing non-list indicators retain their behaviour.

After approval, run the full application suite with `bun run test --maxWorkers=2`, inspect the latest platform build/typecheck result, and run `bun run build` for the requested production-build check. Exercise the deal list in the signed-in browser, inspect accessible names against chip states and verify layout at 1280 × 1800. Any controlled responses used for that check will be reported as test data, not live results. Do not change real deal terms to reproduce the bug.

## Differences and boundaries

The only necessary visual state addition is a neutral dot when the unified tally is unknown; there are no layout or styling changes to known states. Collapsed rows without a mounted/published checker may remain not yet checked; this fix will not mount extra checkers or calculate substitute counts. The root cause is the independent legacy summary, not a confirmed literal mismatch between the row dot and its own label.

No database changes, new hints, broad accessibility audit or validation-rule changes are proposed. No implementation, tests or build have been run in plan mode.
