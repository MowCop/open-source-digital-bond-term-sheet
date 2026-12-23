# Phase 2, item 3: USD equivalent on Amount hover and focus

## Outcome
The Deal term sheets table no longer has a separate USD-equivalent column. Each tranche's Amount shows the same indicative USD equivalent in a small shadcn tooltip on pointer hover and keyboard focus, for both editable and read-only views.

## Current behaviour confirmed
- `DealTermSheets.tsx` already calculates `usd` once from the live draft with `usdEquivalent(d)` and renders `usd.perTranche[t.id]` through the existing `fmt` formatter.
- Typing an amount updates draft `d`, so the existing per-tranche USD result already recalculates as the banker types.
- The current missing-value fallback is `fmt(null)` → `—`; this covers missing amounts and currencies without a manual USD rate.
- The table has seven columns and an expanded-row `colSpan={7}`. There is no totals row inside this table; Totals and Aggregate Total are separate content above it.
- `App.tsx` already supplies the app's shadcn/Radix `TooltipProvider`.
- No existing test asserts the `USD eq.` column; the adjacent test file already covers live amount editing and saving.

## Implementation
1. **Remove only the table column.** Delete the `USD eq.` header and both editable/read-only USD cells. Change the expanded tranche row to `colSpan={6}`. Leave the separate Totals / Aggregate Total display untouched.
2. **Reuse the existing result verbatim.** For each row, read only `usd.perTranche[t.id]` from the existing `usdEquivalent(d)` result. Use the existing `fmt` for display; add no FX conversion, parsing, rounding or rate lookup.
3. **Add one local tooltip presentation helper in `DealTermSheets.tsx`.** It uses the existing `Tooltip`, `TooltipTrigger` and `TooltipContent` from `src/components/ui/tooltip.tsx` and is always enabled:
   - Non-USD with a value: `≈ USD ${fmt(value)}`, for example `≈ USD 720m`.
   - USD with a value: `USD ${fmt(value)}`, for example `USD 500m`.
   - Missing amount or unavailable rate: `—`, matching the column today.
4. **Attach it only to Amount.** In editable mode, use `TooltipTrigger asChild` directly around the existing Amount `Input`, preserving its current change handler and adding no focus, caret or keyboard interception. Currency remains a separate input without this tooltip. In read-only mode, wrap only the formatted amount in a focusable inline trigger (`tabIndex={0}`), leaving the currency text outside it; keyboard focus then opens the same tooltip.
5. **Keep all data flow unchanged.** The tooltip reads the same memoized live draft result as the removed cells. No edits to `usdEquivalent`, workspace state, exchange-rate settings, save handlers or any other surface.

## Verification
1. Extend `DealTermSheets.test.tsx` with real-tooltip tests, using the existing `TooltipProvider` with zero test delay when rendering the component in isolation:
   - EUR 600m with the existing manual rate USD per EUR 1.2 shows `≈ USD 720m`, matching `usdEquivalent(...).perTranche` for that tranche.
   - USD 500m shows `USD 500m`, matching the same real calculation.
   - Focus and hover both expose the tooltip; read-only Amount is keyboard-focusable.
   - Typing a replacement non-USD amount updates the open/reopened tooltip using the unchanged calculation.
   - Missing amount and missing non-USD rate show `—`, never a fabricated number.
   - The `USD eq.` header and its cells are absent, while existing amount/save assertions remain unchanged.
2. Run the focused component tests, then the complete suite with `bunx vitest run --maxWorkers=2`; inspect the platform build result after the edits.
3. In the running app on a multi-currency deal, verify pointer hover and keyboard focus on Amount for non-USD and USD tranches. Type a new amount and confirm the tooltip updates immediately with the existing manual rate, the input retains focus/caret and typing remains uninterrupted. Cancel without saving unless a draft-only example row is needed for the check.
4. Confirm the Deal structure dialog, Totals / Aggregate Total and other tabs are unchanged.

## Exact project file list
- `src/components/termsheet/DealTermSheets.tsx` — remove the column, reduce the expanded-row span and add the hover/focus Amount tooltip using the existing value and formatter.
- `src/components/termsheet/DealTermSheets.test.tsx` — add tooltip/value/focus/live-update/fallback coverage and any required isolated tooltip-provider setup; make no unrelated test changes.
- `reference/tranche-display-sync.md` — replace the documented table-header sequence with `Tranche · Ccy / Amount · Type · IPT/Spread Guidance · Tenor` and document the Amount hover/focus USD-equivalent tooltip and `—` fallback.

No other project files, database structures or example data will be changed. Temporary browser-check scripts and screenshots will stay under `/tmp/browser/` and are not project files.
