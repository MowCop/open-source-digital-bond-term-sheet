# Phase 2, item 4: editable Aggregate Total in Deal term sheets

## Outcome
Add a right-aligned, labelled **Aggregate Total (USD Equiv.)** input beside the existing Totals area. It edits the same `deal_workspace.aggregateUsd` used by Deal structure, through the table's existing draft and Save/Cancel workflow. No autosave, new stored field or calculation change.

## Confirmed current implementation
- `DealTermSheets.tsx` owns saved workspace `ws`, editable workspace `d`, `discard()`, the existing Unsaved changes bar and shared `save(next, state)` used by both the table and StructureDialog.
- The Totals line reads `d.aggregateUsd`; calculated currency totals and the `tranches ~USD …` comparison come from the existing helpers.
- Deal structure is offered under `canEdit`. Use that same gate for the new aggregate input, not the separate capital or guidance permissions.
- StructureDialog edits `aggregateUsd` with the local `parseAmt` function. It accepts shorthand such as `2bn` and plain amounts, removing commas/spaces and ignoring case.
- **Validation mismatch:** there is no existing dialog invalid-input error. Invalid nonempty input currently becomes `null`, and the parser also tolerates malformed decimal strings through `parseFloat`. The dialog's save does not reject those cases. The header must reject invalid input to satisfy this request, without changing the dialog.
- **Legacy initialization exception:** when `aggregateUsd` is undefined and all tranches are USD, the dialog initializes it from `plannedTotals.USD`. Explicit `null` does not trigger this fallback. Leave this existing dialog behavior untouched; the header shows only the actual manual aggregate, never invents one from a calculated total.

## Implementation order

### 1. Add the header control
- Add a labelled, controlled Input approximately 180px wide and 40px tall, using existing app styling and an accessible label.
- Keep the Totals currency badges and calculated comparison in place; align the aggregate control/comparison group to the right and allow wrapping on narrow screens.
- Editors see the input; read-only users see the existing formatted manual value as text, or the calculated-only fallback when there is no manual value.
- Keep `aggregate-total` identifying the summary so existing checks can still address it.

### 2. Integrate with the existing draft
- Keep temporary input text separately so shorthand, incomplete typing and invalid text remain visible. This is editing text, not another stored aggregate.
- Valid input updates only `d.aggregateUsd`. Empty/whitespace input sets it to `null`.
- Invalid nonempty input retains the last valid draft amount, marks the control invalid and prevents Save. It must never silently clear the aggregate or persist a partial number.
- Reuse `parseAmt` for conversion of valid input. Validate the complete numeric token and finite result first, keeping the dialog's supported shorthand, comma/space handling, case handling and zero support. Do not alter `parseAmt` or StructureDialog.
- Use the existing error-toast presentation for a header validation error, with concise wording such as “Enter a valid Aggregate Total (USD Equiv.).” There is no dialog-specific validation wording to reuse.
- Include changed/invalid raw input in dirty detection so Unsaved changes and Cancel remain available even if the numeric draft has not changed.
- Cancel restores `ws`, saved BDT state and the header text; it clears validation errors.
- Successful Save synchronizes the displayed text with the saved aggregate; failed Save retains the draft and entered text.
- Reinitialize header text when the saved workspace changes, including a successful Save structure, using the existing workspace reset flow.
- Opening Deal structure receives `d`, as it does now, so a valid unsaved header edit is visible there. Prevent opening it while the header text is invalid, to avoid its separate Save structure bypassing the header guard. Dialog Cancel continues to discard only dialog-local edits; table Cancel remains the way to discard table edits.

### 3. Preserve the save path and scope
- Continue calling the existing `save(d, draftState)`; no alternate write function or new request payload format.
- For an aggregate-only edit, assert the workspace differs only at `aggregateUsd` and other saved deal terms retain their values. Existing save metadata/audit behavior is not redesigned.
- Do not change `aggregateUsdEquivalent`, `usdEquivalent`, allocation helpers, FX, storage, Co-Pilot commands, New Deal, StructureDialog's own behavior, other tabs, exports, Bulletin or Message.
- Existing consumers/events remain untouched. In particular, this work does not introduce a publication-safe aggregate projection or a new save-and-release operation.

### 4. Update reference documentation
Update the inline-editing/Totals description in `reference/tranche-display-sync.md`: both editors share `aggregateUsd`; the header uses Save/Cancel, clearing removes the manual aggregate, read-only users see text, and the calculated comparison is unchanged.

## Verification after approval
Extend the existing component tests with one regression per behavior:
1. Enter `2bn` in the header: no write before Save; Save stores `2000000000`; reopening Deal structure shows that amount.
2. Save a different amount through Deal structure: header and Totals show the same saved manual aggregate. Reopen/remount against the saved mock row to verify persistence rather than only local state.
3. Cancel a header edit: saved value returns and no write occurs.
4. Clear then Save: `aggregateUsd` is `null`, the dialog is empty and Totals shows calculated-only output. Cover initially absent aggregate separately without changing the legacy dialog fallback.
5. Invalid input, malformed decimals and non-finite numbers: input remains visible, Save cannot write, and Cancel restores the saved value. A corrected valid value can then save.
6. Plain `2000000000`, decimal shorthand and supported comma/case variants parse consistently with the dialog's valid inputs.
7. Read-only users have no aggregate textbox and retain the text value/comparison.
8. Aggregate-only Save leaves tranche details, FX, planned totals, BDT term values, IPT and guidance unchanged; existing tranche-save tests still pass.
9. Valid header draft opens in the dialog; invalid input cannot bypass validation through Save structure; failed persistence retains the draft.

Run the focused component tests, then the full application suite using `bun run test -- --maxWorkers=2`. Review the fresh platform typecheck result and fix any reported errors.

In the running app, sign in as a term editor on this draft's separate data. Capture the chosen deal before editing, enter an aggregate, Save, reopen Deal structure and verify the value. Compare stored terms/workspace before and after to confirm only the requested manual amount changed, allowing existing save metadata. Exercise Cancel, clear, invalid input and read-only display. Do not send messages or alter published app data. If this draft needs example data for that check, prepare it only after approval and keep any required example-data file explicitly listed before adding it.

## Exact implementation file list
1. `src/components/termsheet/DealTermSheets.tsx` — header control, temporary input text, validation guard and integration with existing draft/reset/save flow; StructureDialog implementation unchanged.
2. `src/components/termsheet/DealTermSheets.test.tsx` — extend existing tests and persistence mock for header/dialog synchronization, Cancel, clear, invalid input, permissions and unchanged terms.
3. `reference/tranche-display-sync.md` — update the documented Totals/inline editing behavior.
4. `roadmap.md` — track and complete Phase 2, item 4 after verification.

No other application files, dependencies, database fields or migrations are planned. Browser-check scripts stay outside the project. This plan is stored separately from implementation files; no application code has been changed.

## Approval points
Approval authorizes header-only validation using the existing error-toast style, because the requested dialog validation error does not exist. The dialog itself stays unchanged, including its legacy undefined-aggregate initialization. Consequently, invalid dialog input remains outside this change's scope; universal validation parity would require permission to change that dialog. For explicitly saved numbers and cleared values, the two locations share exactly one aggregate.
