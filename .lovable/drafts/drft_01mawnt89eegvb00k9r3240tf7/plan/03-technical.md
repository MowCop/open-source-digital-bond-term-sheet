## Technical details

Files in `src/components/termsheet/`:

- `DealTermSheets.tsx`, `DealTermSheets.css`: freeze line, scrolling, whole-deal cells, save
- `FreezeDivider.tsx`, `BookrunnersCell.tsx` (new)
- `TrancheColumnCell.tsx`, `AddFieldPicker.tsx`: new inputs, "Whole deal" group, search wording

Files in `src/lib/`:

- `trancheColumns.ts`: new columns, freeze limits, nearest field
- `trancheDealCells.ts` (new): ratings, registration and bookrunners as cells
- `trancheFields.ts`: scopes; new rows stay outside completeness counts
- `pricingEntry.ts`: denomination and T+n rules

Also one database migration, tests, `AGENTS.md`, `roadmap.md` and the deals memory.

- Ratings, registration and bookrunners are stored in the layout as column keys, not paths, because each covers a list or several paths. Rating outlooks and other agencies are kept.
- The migration covers `x:firstCallDate`, the three denomination values, `RegSCode`, `RULE144A` and `SEC_Registered`. It fills a later tranche only where the key is absent and copies the matching field status, so an unconfirmed value is not promoted. An explicit blank stays blank.
- The new fields also appear in the expanded tranche panel, which reads the same scope map.

## 4. Tests and checks

- Dragging and Left/Right set the frozen count, stop at both limits, save and reload; Escape and Cancel restore it.
- Small swipes left and right are kept; the arrows, current field and scroll position stay in sync; both arrows disable when everything fits.
- Every new field is offered and edits the right place. Tranche edits leave the other tranches unchanged; deal edits show on every row and save once.
- Registration round-trips all eight choices. Ratings keep outlooks, and bookrunners keep untouched roles.
- Invalid entries are rejected; corrections apply only when confirmed. The migration changes no displayed value or status.
- Full suite and build.
- Signed-in browser check at 1440px with 6+ added fields: trackpad both ways, Shift+wheel, drag, keyboard, save and reload on example data. At 390px: touch scrolling and pinning.

## Differences from your request

1. A plain vertical wheel or vertical swipe over the table will scroll the page again. Today it moves the table sideways.
2. Saving a changed bookrunner, listing or governing law here also updates the copy used by the deal list and board. All fields already does this.
3. Denoms is three columns, because BDT holds three separate values.
4. Pricing date, Settlement date, Issuance type, TEFRA and Use of proceeds are already in Add field and still start from Tranche A. They were not in your list, so I leave them alone.
