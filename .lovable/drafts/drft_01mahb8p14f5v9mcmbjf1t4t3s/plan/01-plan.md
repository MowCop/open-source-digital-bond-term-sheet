# Phase 2, item 4: editable Aggregate Total in Deal term sheets (revised)

## Outcome
A right-aligned, labelled **Aggregate Total (USD Equiv.)** input beside the Totals line edits the same `deal_workspace.aggregateUsd` as the Deal structure dialog, through the table's existing draft and Save/Cancel bar. Both places reject invalid input and, where the intended amount is unambiguous, offer one suggested correction the banker accepts with one click. No autosave, no new stored field, no calculation change.

## Confirmed current implementation
- `DealTermSheets.tsx` holds saved workspace `ws`, draft `d`, `discard()`, the Unsaved changes bar and the shared `save(next, state)` used by both the table and StructureDialog.
- The Totals line reads `d.aggregateUsd`; currency badges and the `tranches ~USD …` comparison come from existing helpers.
- Deal structure is offered under `canEdit`; the header input uses the same gate.
- The dialog's aggregate input is uncontrolled and converts with the local `parseAmt`, which removes commas and spaces, ignores case, accepts `b`/`bn`/`m`/`mm`, and turns any unparseable text into `null` (silently clearing). It also accepts malformed decimals such as `1.2.3` via `parseFloat`.
- When `aggregateUsd` is undefined and all tranches are USD, the dialog pre-fills from `plannedTotals.USD`. This stays untouched.

## 1. Shared validator and suggester (pure, no AI)
New `src/lib/aggregateAmount.ts`, no React or database imports:
- `checkAggregateAmount(text)` returns one of: `empty` (→ `null`), `valid` with the number, or `invalid` with an optional single `suggestion { text, value }`.
- **Valid** = exactly the inputs `parseAmt` accepts today with a well-formed number (digits with at most one decimal point), giving the same value. Commas, spaces and case keep working as now, so `2 bn`, `2b n` and `2,000,000,000 ` are already valid and save as today (no error shown). The only inputs newly rejected are those that today silently clear or misparse (e.g. `1.2.3bn`).
- **Suggestions**, only when exactly one reading results:
  - Spelled or alternate units: `billion`/`bln` → `bn`; `million`/`mn`/`mio` → `m` (e.g. `2billion`, `2 billion` → `2bn`; `750 million`, `750mn` → `750m`).
  - Letter O used for zero inside the number, when the rest is digits and the unit is clear (`2OOOm` → `2000m`, `5OO m` → `500m`).
  - The suggestion text is canonical (`2bn`, `750m`, or plain digits for unit-less values) and is itself re-checked as valid before it is offered.
- **No suggestion, error only:** more than one plausible reading or none, e.g. mixed units (`2bm`), ranges (`2-3bn`), several decimal points, `k`/thousand, letters other than O in the number, text with no number.
- Duplicates nothing from the FX/aggregate maths; `parseAmt` itself is not changed.

## 2. Shared field component
New `src/components/termsheet/AggregateAmountField.tsx`: label, controlled input, inline message and one-click button, used by both the header and the dialog.
- Shows raw text as typed. Valid or empty text reports the parsed value (or `null`) to its parent; invalid text reports "invalid" and keeps the last valid draft value untouched.
- Inline under the field: with a suggestion, "Did you mean 2bn (USD 2,000,000,000)?" plus a **Use 2bn** button; without one, a short error ("Not a valid amount"). Amber focus ring and invalid border in current styling.
- Clicking **Use …** replaces the text, clears the error and reports the value — the draft changes only then, still unsaved.
- Header sizing: about 180px wide, 40px tall. Dialog keeps its current size and position.

## 3. Header in Deal term sheets
- Editors see the field right-aligned in the Totals row, with currency badges and the `tranches ~USD …` comparison kept as they are. Read-only users see the formatted manual value as text, or the calculated-only fallback when none is entered. `aggregate-total` stays on the summary.
- Valid text updates only `d.aggregateUsd`; empty sets `null`.
- Changed or invalid raw text counts as unsaved, so the Save/Cancel bar appears. While invalid, **Save is disabled**.
- Cancel restores `ws`, saved term state and the header text, and clears errors. A successful save (table or dialog) resets the header text to the saved value; a failed save keeps the draft.
- The Deal structure button is disabled while the header text is invalid, so an invalid entry cannot be carried into the dialog. A valid unsaved header value is shown in the dialog, as drafts are today.

## 4. Narrow dialog change (aggregate input only)
- Replace the dialog's aggregate input with the shared field. Invalid text never clears `aggregateUsd`; **Save structure is disabled** until it is fixed or a suggestion is accepted.
- Unchanged: the legacy undefined-aggregate pre-fill, tranche editing, exchange rates, Cancel, and the save call itself.

## 5. Scope kept
Same `save(d, draftState)` path; no change to `aggregateUsdEquivalent`, `usdEquivalent`, allocation, FX, storage, Co-Pilot commands, New Deal, other tabs, exports, Bulletin or Message.

## Verification after approval
Unit tests for the validator:
1. Valid parity with today: `2bn`, `2b`, `750m`, `750mm`, `2000000000`, `2,000,000,000`, `2 bn`, `2b n`, `1.25bn`, `0`, upper case.
2. Suggestions: `2billion`, `2 billion` → `2bn`; `750 million`, `750mn` → `750m`; `2OOOm` → `2000m`; each suggestion re-validates.
3. No suggestion: `2bm`, `2-3bn`, `1.2.3bn`, `5k`, `2x00m`, `abc`, `O`; empty → `null`.

Component tests (extending the existing file):
4. Header `2bn` + Save stores `2000000000`; reopening Deal structure shows it. Dialog save → header and Totals show the same value after remount against the saved row.
5. Cancel restores and writes nothing; clear + Save stores `null` with calculated-only Totals.
6. Header and dialog each block Save on invalid text, keep the previous value, show the suggestion, change nothing until **Use …** is clicked, then save normally after Save.
7. Read-only users get text, no input; aggregate-only save leaves tranches, FX, planned totals, term values, IPT and guidance unchanged; existing tranche-save tests still pass.

Then the full suite (`bun run test -- --maxWorkers=2`) and the platform typecheck result. In the running app, as a term editor on this draft's own data: type an invalid value, accept the suggestion, Save, reopen Deal structure and see the value; check the same in the dialog; compare the deal before and after to confirm only the aggregate changed. No messages sent, no published-app data touched. If this draft has no suitable deal, add example data first (the example-data file would be added to the list below).

## Exact file list
1. `src/lib/aggregateAmount.ts` — new: validator and suggester.
2. `src/test/aggregateAmount.test.ts` — new: validator/suggester tests.
3. `src/components/termsheet/AggregateAmountField.tsx` — new: shared field, inline message and Use button.
4. `src/components/termsheet/DealTermSheets.tsx` — header field, draft/Cancel/Save integration, disabled Save and Deal structure button while invalid; dialog aggregate input swapped for the shared field and Save structure blocked while invalid.
5. `src/components/termsheet/DealTermSheets.test.tsx` — header/dialog sync, Cancel, clear, invalid blocking, click-to-accept, read-only, unchanged terms.
6. `reference/tranche-display-sync.md` — Totals/aggregate editing behaviour and the validation rule.
7. `roadmap.md` — track and close Phase 2, item 4.

No dependencies, database fields or migrations. Browser-check scripts stay outside the project.

## Decision included in this plan
Inputs that `parseAmt` already accepts (spaces, commas, e.g. `2 bn`, `2b n`, `2,000,000,000 `) stay valid and save as today, without an error or a suggestion prompt, so existing valid entries keep working. If you would rather show a "Use 2bn" tidy-up prompt for those as well, say so and I will add it as a non-blocking hint.
