# Deal Checker bar: hidden by default, shown from the top button

## What changes for the user
- The Deal Checker bar (shield, "Deal Checker", pass / warn / fail counts, refresh, arrow) no longer sits beside "Deal Terms". It is hidden when a deal is opened.
- Clicking the Deal Checker button at the top of the screen brings the bar into view in the row that holds the Send update button: centred in that row, to the left of Send update.
- Clicking the top button again hides it.
- The bar appears as in the screenshot (counts only). Its arrow still opens the full list of checks, which drops down across the full width below that row.
- The top button keeps showing its red / amber / green light and counts at all times, including while the bar is hidden.
- Nothing about the checks themselves, fixes, dismissals or Co-Pilot changes.

```text
Before:  [ Deal Terms ] [ Deal Checker 5 pass 16 warn 1 fail ]
         ...
After:   [                [ Deal Checker 5 pass 16 warn 1 fail ]      ] [Send update] [More]
         (bar present only after the top Deal Checker button is clicked)
```

## One bar instead of two
Today a second copy of the checker appears lower down on the Documents and Sales blasts steps. Because the new bar sits in the Send update row, which is visible on every step, that second copy is removed so there is only ever one.

Choosing an item in the list (go to field, Try to fix) still switches to the term sheet and opens the field, as now.

## Technical details
- `src/components/DealPhaseWorkspace.tsx`: add an empty centred slot (`id="checker-slot-<dealId>"`, `flex-1 justify-center`) in the header row before the Send update / More group; remove the second `UnifiedDealChecker` and its now-unused imports.
- `src/pages/DealsPage.tsx`: keep the single `UnifiedDealChecker topBar` mounted where its state and callbacks live, but render it through `createPortal` into that slot (same pattern as the existing ingest and Co-Pilot slots); `onNavigate` / `onFix` first request the Bookbuilding step via the existing `requestCheckerStep`.
- `src/components/termsheet/UnifiedDealChecker.tsx`: new `shown` state, default false; when false the root is not displayed but the component still computes and publishes tallies and live checks (top light and Co-Pilot unaffected). The published `open` action becomes a toggle of `shown`. Expanded list keeps `basis-full` so it wraps under the header row.
- `src/lib/copilot/liveChecks.ts`: `openDealChecker` simplified to call the published toggle (no on-screen panel search, no step switch on click); keep `registerCheckerPanel` only if still used, else remove with its tests.
- `src/lib/AGENTS.md`: amend the top-bar light rule: one checker, hidden by default, toggled by the light, portalled into the Send update row.
- Tests: update `src/test/dealCheckerIndicator.test.tsx` and `src/lib/copilot/liveChecks.test.ts` for hidden-by-default, toggle on click, and tallies still published while hidden. Run the full suite and check signed in on a deal in the browser at the current viewport width (930 px) for wrapping.
