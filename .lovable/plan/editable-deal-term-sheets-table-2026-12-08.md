# Editable Deal term sheets table

Make the Deal term sheets table work like the Deal structure dialog, directly on the screen.

## What the user gets
- Each row's Ccy / Amount, Type, IPT/Spread Guidance and Tenor become editable boxes, the same as in Deal structure (Type uses the FR → FRN / FX → FXD autocomplete; IPT/Spread accepts "50bp area"; each tranche stays independent).
- USD eq. stays a calculated, read-only figure that updates as you type an amount or currency (uses the manual exchange rates).
- "+ Add tranche" under the table and a delete (bin) icon on each row, as in Deal structure.
- The Totals line (per-currency totals and Aggregate Total (USD Equiv.)) recalculates live while you edit.
- A Save / Cancel bar appears only when there are unsaved changes; nothing saves automatically.
- Expand chevron, row double-click and pop-out stay as they are. The Deal structure button stays for exchange rates and reordering.
- Users without term-editing rights see the read-only table as today.

```text
Totals [USD 2bn] · Aggregate Total (USD Equiv.): ~USD 2.095bn (indicative)   [Deal structure]
Tranche | Ccy | Amount    | USD eq. | Type | IPT/Spread Guidance | Tenor |  🗑  >
A       |[EUR]|[600000000]|  720m   |[FRN] |[50bp area        ]  |[5yr ] |  🗑  >
...
[+ Add tranche]                                   (unsaved changes)  [Cancel] [Save]
```

## Aggregate total rule
- Shows the sum of the tranches' USD equivalents, updating as amounts change.
- If the banker typed a manual Aggregate Total in Deal structure, that value is kept and labelled as entered; the calculated sum is shown beside it for comparison. Tranches without an amount never block the aggregate.

## Technical details
- Extract the row editing (fields, add, delete, guidance via `editStructureGuidance`) into a shared hook/helper used by both `TrancheStructureEditor` and `DealTermSheets.tsx`, so the two screens cannot drift.
- `DealTermSheets.tsx`: hold draft `ws` + `bdt_state`; inline inputs replace display cells when `canEdit`; Save reuses the existing structure `save(ws, state)` path (deal_workspace + bdt_state + flat ipt/guidance), same rights gates as `StructureDialog`.
- Stop row click/double-click selection from firing when clicking inside an input.
- Delete asks for confirmation; deleting the selected tranche resets selection to A.
- Totals use `usdEquivalent` / `aggregateUsdEquivalent` on the draft.
- Tests: shared helper (edit one tranche leaves others unchanged, add/delete, totals recalc). Playwright on Sasol: edit C amount → totals change, save persists, cancel discards.
- Update reference/tranche-display-sync.md and AGENTS.md (one shared tranche-row editor).
