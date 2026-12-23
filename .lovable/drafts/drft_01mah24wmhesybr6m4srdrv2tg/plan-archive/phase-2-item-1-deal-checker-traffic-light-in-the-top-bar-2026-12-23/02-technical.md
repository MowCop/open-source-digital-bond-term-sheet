# Technical details

## Files (complete list)

Changed
1. `src/lib/copilot/liveChecks.ts` — add a small checker-status store beside the existing one: `publishCheckerStatus(dealId, { tally, open } | null)`, `getCheckerStatus(dealId)`, `onCheckerStatus(listener)`. Holds the chip's full `{ pass, warn, fail }` (not derived from the 120-capped list) and its open action. Also `requestCheckerStep(dealId)` / `onCheckerStepRequest(listener)`, a plain notification the indicator sends when no checker panel is on screen. Existing exports and the 120 cap are untouched.
2. `src/components/termsheet/UnifiedDealChecker.tsx` — additive only:
   - new optional prop `topBar?: boolean`;
   - a ref on the existing root element (no class or markup change);
   - one effect: when `topBar` and `dealId` are set, publish the already-computed `tally` and an `open` function (`setOpen(true)` plus `scrollIntoView` on the root); publish `null` on unmount or deal change;
   - instances without `topBar` register only their open action and root element, so the top bar can open the panel that is on screen; they never supply counts.
   No change to `checks`, `hidden`, `active`, `tally`, fetches, refresh or rendering.
3. `src/pages/DealsPage.tsx` — add `topBar` to the existing DEAL TERMS `<UnifiedDealChecker …>`. One attribute.
4. `src/components/AppLayout.tsx` — render the divider and `<DealCheckerIndicator />` immediately right of `<CopilotLauncher>` in the centre group. No other top-bar change.
5. `src/lib/copilot/liveChecks.test.ts` — status store tests.
6. `src/components/DealPhaseWorkspace.tsx` — one additive effect: on a step request for this deal, run the existing step switch exactly (`setActive('dts'); setMobile('dts'); onEditorOpen('sheets')`). No other change to that file.
7. `src/lib/AGENTS.md` — one line: the top bar reads the DEAL TERMS checker's published tallies and open action; it never computes checks.
8. `roadmap.md` — mark the item.

New
9. `src/components/DealCheckerIndicator.tsx` — presentational. Reads `useCopilotFocus()` (only `kind === 'deal'`) and the status store via `useSyncExternalStore`. Returns nothing when there is no deal focus or no status. Colours are a single lookup table using the exact values supplied:
   - capsule 14x34px, `#05080F`, 1px `#26344F`; three 7px dots, unlit `#1E2A40`;
   - red: dot `#F05A4F`, border `#6B2B27`, background `#24110F`;
   - amber: dot `#F2C14E`, border `#5A4718`, background `#1F1A0C`;
   - green: dot `#3FB26B`, border `#24563A`, background `#0F2119`;
   - pill 44px tall, label 14px semibold `#E8EDF5`; divider 1px x 24px `#26344F`.
   Dots are `aria-hidden`; the button carries the `aria-label`. On click: call the open action of the panel that is on screen for that deal; if none is on screen, send the step request first, then call the DEAL TERMS chip's open action (its scroll runs after the step has switched).
10. `src/test/dealCheckerIndicator.test.tsx` — component tests.

Not touched: `src/lib/bdt-bridge.ts`, `src/lib/checkActions.ts`, `src/components/CopilotLauncher.tsx`, `src/components/DealCopilot.tsx`, `reference/deal-checker-capabilities.md` (no rule, fix or source changes), migrations.

## Tests
- Store: tallies above 120 checks are reported in full; status is cleared on unmount; a second, unmarked checker for the same deal never replaces the counts.
- Indicator: fail beats warn beats pass; correct `aria-label` for each state including "all clear"; hidden with no focus, with a non-deal focus, and before counts exist; click calls the registered open action once; with no panel on screen the click sends one step request and then opens the chip, and with a panel on screen it sends none; no count text rendered.
- Full existing suite.

## Check in the running app (signed in, no writes)
1. Open a deal whose chip shows at least one fail: the light is red and its `aria-label` numbers equal the chip's warn and fail badges.
2. Press the chip's refresh: the label still equals the chip's badges afterwards. Then use a read-only stand-in that changes a count to confirm the light follows the chip.
3. Click the light on Bookbuilding: the checker panel expands. Repeat from Documents and Sales blasts on a deal past set-up (the panel on screen opens, the step does not change) and on a deal in set-up (the deal moves to Bookbuilding with the chip expanded).
4. Collapse the deal and visit Messages: the light is gone.
5. Compare a screenshot of the DEAL TERMS chip before and after: unchanged. Check the top bar at phone width.

## Risk
At narrow widths the centre of the top bar is tight. If the pill does not fit beside Co-Pilot at phone width, the label will be hidden below 640px and the light kept (the `aria-label` stays); I will report it if that is needed.
