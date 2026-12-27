## Files

- `src/lib/trancheColumns.ts`: add `DEFAULT_TABLE_COLUMNS` (the two paths above: Issue price, Reoffer yield) and `hasSavedLayout(ws)`; `tableSettings` returns the defaults when `deal_workspace.table` is absent; an emptied layout is stored as `table: { columns: [] }` instead of removing the key; add a pure `slotIndexAt(offsets, scrollLeft)` helper for the scroll-to-field mapping.
- `src/lib/dealWorkspace.ts`: comment on `table` only (absent = defaults shown, present = saved layout). No type change.
- `src/components/termsheet/DealTermSheets.tsx`: card and header bar, split Ccy/Amount, boxed cells, frozen divider, all unpinned columns rendered in the scroll area, arrows + scroll sync, Add field column, 36px row icons, IPT/GX/Final header and screen-reader label (same input, same `guidanceText` / `editStructureGuidance` logic), Total footer row, Add tranche button under the table, hint removed. Save, discard, EDGAR review, tranche panel, analytics panel and Deal structure dialog code untouched.
- `src/components/termsheet/TrancheColumnCell.tsx`: boxed styling for inputs, selects and read-only values.
- `src/components/termsheet/AddFieldPicker.tsx`: trigger restyled (dashed border, amber icon). Manage columns list unchanged.
- `src/components/termsheet/RateTypeInput.tsx`: accept a class for the boxed look, if it does not already.
- Tests: `src/test/trancheColumns.test.ts`, `src/test/DealTermSheetsColumns.test.tsx`, `src/components/termsheet/DealTermSheets.test.tsx`.
- `src/lib/AGENTS.md`: update the added-columns rule (defaults shown but unsaved; absent vs empty layout).

No database change. `reference/deal-checker-capabilities.md` is not touched because no checker rule changes.

## Behaviour details

- Defaults are a display fallback: `d.table` stays absent, so the draft equals the saved workspace and the "Unsaved changes" bar does not appear.
- First layout change on a default deal (add, remove, reorder, pin) starts from the two defaults, so adding a third field saves all three. Typing a value in a default column saves the value to the tranche as today and still does not save a layout.
- Sticky left offsets are measured from the header cells (ResizeObserver) so pinned fields of any width freeze correctly.
- Row selection tint, double-click to open, Esc to close and the expanded tranche panel row (colspan recalculated) stay as they are.

## Tests

- Deal with no layout: the two default columns (Issue price, Reoffer yield) are shown and Spread set is not; no unsaved bar; saving an unrelated edit leaves `deal_workspace.table` absent.
- Changing the layout on a default deal saves defaults plus the change.
- A saved layout (including a saved empty one) wins over the defaults.
- Arrows step through every unpinned field and stop at the ends; a scroll event moves the current field and the arrow state (scroll positions stubbed in the test; real scrolling checked in the browser).
- Total row shows one figure per currency and never sums unlike currencies; empty when no amounts.
- Existing tests for view switching, Amount tooltip, Aggregate Total, save/cancel, pinning, read-only and field permissions keep passing, updated only where they look up the old "Ccy / Amount" header or the old "IPTs/Spread" label, or assume no columns on a fresh deal.
- The IPT/GX/Final column edits and shows the same value as before (IPT, guidance or final spread), on Tranche A and a later tranche, without filling other tranches.
- Full suite and build, then a signed-in browser check at 1440px and 390px: wheel/trackpad scroll, arrows, frozen block, right-hand icons, Total row, Add tranche; no deal saved.

## Differences from the brief

1. Header says "Issue price", not "Issue / Reoffer price": column names come from the term sheet dictionary, and Issue price and Reoffer price are two separate fields. Reoffer price stays available via Add field.
2. There is no separate "Final spread" column: the final spread shows in IPT/GX/Final, and Spread set stays in Add field.
3. A layout the user empties and saves must stay empty rather than fall back to the defaults, so an empty saved layout is now stored as an empty list. Same place (`deal_workspace.table`), no new field.
4. Phone width: Tranche to Tenor is wider than a phone screen, so below 640px only the Tranche column is frozen on the left; bin/expand stay fixed right and everything else scrolls. Full freezing applies from 640px.
5. The "Totals" badges line above the table is removed; per-currency totals now live in the Total row.
6. The pin/unpin icons in column headers are removed for the minimalist look; pinning stays in Add field under Manage columns.
7. The "Deal structure" button is not in the design; it is kept in the header bar beside Aggregate Total. Read-only users keep the aggregate text there.
8. The "Unsaved changes / Cancel / Save" controls stay, on the same line as "+ Add tranche", right-aligned.
9. The "Double-click a tranche…" tip under the table is removed as hint text; the behaviour itself stays.
10. The Aggregate Total field's correction line ("Did you mean…", "Not a valid amount") is kept, since it is validation feedback rather than a hint.
