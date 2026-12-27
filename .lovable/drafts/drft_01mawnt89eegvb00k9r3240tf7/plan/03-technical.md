## Technical details

| File | Change |
|---|---|
| `src/components/termsheet/DealTermSheets.tsx` | Freeze line, scroll handling, whole-deal cells, save of deal lists |
| `src/components/termsheet/DealTermSheets.css` | Line at the last frozen column, drag handle, whole-deal outline; remove scroll snapping |
| `src/components/termsheet/FreezeDivider.tsx` (new) | Pointer capture, snapping, keyboard, `role="separator"` with value text |
| `src/lib/trancheColumns.ts` | New columns, scope, `frozenFromPosition`, `maxFrozen`, nearest-field `slotIndexAt` |
| `src/lib/trancheDealCells.ts` (new) | Read/write ratings, registration and bookrunners as cells |
| `src/lib/trancheFields.ts` | Scopes for the new paths; new rows stay outside completeness counts |
| `src/lib/pricingEntry.ts` | Denomination and T+n rules |
| `src/components/termsheet/TrancheColumnCell.tsx` | Yes/No, labelled selects, rating and registration cells |
| `src/components/termsheet/BookrunnersCell.tsx` (new) | Bookrunner editor |
| `src/components/termsheet/AddFieldPicker.tsx` | "Whole deal" group and search by your wording |
| One database migration | Preserve later-tranche values, as above |
| Tests, `AGENTS.md`, `roadmap.md`, deals memory | Update to match |

- Ratings, registration and bookrunners are stored in the layout as column keys, not paths, because each covers a list or several paths. Rating outlooks and other agencies are kept.
- Whole-deal cells write only the main term sheet. Tranche cells write only that tranche: A in the main term sheet, later ones in `tranches[].values`.
- The migration covers `x:firstCallDate`, the three denomination values, `RegSCode`, `RULE144A` and `SEC_Registered`. It fills a later tranche only where the key is absent and copies the matching field status, so an unconfirmed value is not promoted. An explicit blank stays blank.
- The new per-tranche and whole-deal fields also appear in the expanded tranche panel, which reads the same scope map.

## 4. Tests and checks

- Dragging and Left/Right set the frozen count, stop at both limits, save and reload; Escape and Cancel restore it.
- Small swipes left and right are kept; the arrows, current field and scroll position stay in sync; both arrows disable when everything fits.
- Every new field is offered and edits the right place. Tranche edits leave the other tranches unchanged; deal edits show on every row and save once.
- Registration round-trips all eight choices. Ratings keep outlooks, and bookrunners keep untouched roles.
- Invalid denominations and T+n are rejected, and corrections apply only when confirmed.
- The migration leaves every displayed value and status unchanged, tested with a multi-tranche example.
- Full suite and build.
- Signed-in browser check at 1440px with 6+ added fields: trackpad both ways, Shift+wheel, drag, keyboard, save and reload on example data. At 390px: touch scrolling and pinning.

## Differences from your request

1. A plain vertical wheel or vertical swipe over the table will scroll the page again. Today it moves the table sideways, which also interferes with trackpads. Shift+wheel still goes sideways.
2. Saving a changed bookrunner, listing or governing law here also updates the copy used by the deal list and board. That is a small addition to the table's Save; All fields already does it.
3. Denoms is three columns, because BDT holds three separate values.
4. Pricing date, Settlement date, Issuance type, TEFRA and Use of proceeds are already in Add field and still start from Tranche A. They were not in your list, so I leave them alone.
