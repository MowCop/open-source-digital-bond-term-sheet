# Technical details

## Files to add
- `src/lib/trancheColumns.ts` — pure, no UI or database imports. `eligibleColumns()` built from `trancheFields` / `FIELDS` (one allowlist of paths); `tableSettings(ws)` returning safe defaults and dropping unknown paths; `addColumn`, `removeColumn`, `moveColumn`, `setFrozen` returning a new workspace; `slotColumns(settings)` and `stepSlot(index, dir, count)`; `columnApplies(path, rateType)`; `readCell(state)` and `editCell(draftState, ws, index, path, value)` (same merge rule as the table's existing `editTerms`, including an explicit blank on a later tranche).
- `src/components/termsheet/AddFieldPicker.tsx` — Popover + Command (existing `ui/popover`, `ui/command`): search, grouped eligible fields, added fields with remove / move up / move down / pin. Buttons with labels, 40px targets.
- `src/components/termsheet/TrancheColumnCell.tsx` — one cell: compact input by dictionary type (number, date, text, select via `optionsFor`), read-only text otherwise. `aria-label` "Tranche B Issue price".
- `src/test/trancheColumns.test.ts` — pure rules.
- `src/test/DealTermSheetsColumns.test.tsx` — table behaviour.

## Files to change
- `src/lib/dealWorkspace.ts` — optional `table?: { columns: string[]; frozen?: number }` on `DealWorkspace`. Version stays 1.
- `src/components/termsheet/DealTermSheets.tsx` — header "Add field" button, pinned added columns, divider, scrolling slot with ‹ › buttons, cells, `colSpan` of the expanded row, sticky right icon column, session-only slot position. In `save()`, a layout-only change is treated like the existing aggregate-only case so it does not normalise unrelated tranche terms. Existing column markup untouched.
- `src/lib/AGENTS.md` — one rule: added table columns come only from the `trancheColumns.ts` allowlist and are stored in `deal_workspace.table`.
- `roadmap.md` — item ticked when done.

No migration, no edge function, no change to `trancheFields.ts`, `trancheState.ts`, `trancheRows.ts`, `fieldStatus`, exports, Message or Deal Checker.

## Layout approach
The table keeps `overflow-x-auto`. Frozen cells use `position: sticky; left` with measured offsets and an opaque background; the icon column uses `sticky; right: 0`. Only one unpinned field is rendered at a time, so the arrows work at any width and no horizontal drag is needed. Arrow buttons are disabled at the ends and announce the field name through `aria-live`.

## Points checked in the code
- A later tranche's value for a path outside the per-tranche list falls back to Tranche A's in `trancheBdtState` but shows blank in the tranche panel; this is why the eligible list is limited to per-tranche fields (open decision 1).
- The save rule decides each field's final status in the database; the test saves through the real path and compares the stored result for Tranche A and a later tranche with a tranche-panel save of the same field.
- The DCM allowlists (browser and database) are not changed: a DCM sees an added column but its cells are read-only unless the field is already a structure field (Maturity date).
- Changing the layout changes the saved workspace, so a pending Co-Pilot command preview for that deal reports "saved terms changed" and must be re-previewed, as after any table save.

## Tests
- add, remove, reorder and pin persist in the workspace and reload; unknown paths in stored settings are dropped.
- the slot cycles added fields in order and stops at the ends.
- freeze point moves; default is all but the last.
- a value edited in an added column for Tranche A and Tranche B saves to the same field All fields and the tranche panel show; Cancel discards it; another tranche is not filled.
- a field not applicable to the rate type is not editable.
- read-only users see values, no "Add field", no inputs; a field-level restriction makes that cell read-only.
- a deal without settings renders the same header and cells as today.
- full suite, then a signed-in check in the running app on this draft's data only, at desktop and narrow width.
