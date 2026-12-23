# Phase 2, item 5: "Add field" columns with a scrolling last column and frozen columns

## What the banker gets
- An "Add field" (+) button in the table header, after Tenor and before the bin/expand icons. It opens a searchable picker of existing per-tranche term-sheet fields.
- Added fields share one scrolling slot at the right of the data columns. Header arrows ‹ › step through them one at a time, with a position marker such as "2 / 4".
- Default freeze: Tranche to Tenor stay frozen and only the last slot scrolls. A divider marks the frozen edge.
- A pin on each added field's header moves the freeze point, so pinned fields sit to the left of the divider and stay visible while the rest scroll.
- Bin and expand icons stay fixed at the far right.
- A "Manage columns" list inside the picker removes and reorders added fields (up / down buttons, keyboard operable).

```text
| Tranche | Ccy / Amount | Type | IPT/Spread Guidance | Tenor ║ ‹ Issue price 1/3 › | + | bin  > |
|   frozen (default)                                         ║ scrolling slot      | fixed right  |
                                                    divider ─┘
```

## Where the layout is stored: per deal, inside the deal workspace
A small optional settings object on the deal's workspace record, so there is no change to how data is structured:

```text
table?: { columns: string[]   // BDT field paths, in order
          frozen?: number }   // how many added columns are pinned; absent = 0 (freeze all but the last)
```

Recommendation: per deal, not per user.
- The pricing grid is a shared working view; the whole syndicate desk should see the same columns for a deal.
- It travels with the deal across devices and needs no new storage.
- It saves through the table's existing Save / Cancel bar, so it follows the same permissions as every other table edit.

Which field the scrolling slot currently shows is a personal viewing position: kept in the browser for the session only, never saved.

Older deals have no settings object: no added columns, no scrolling slot, no divider. The table looks and behaves as today, plus the "Add field" button for people who may edit.

## Values
- Each cell reads the tranche's value through the same per-tranche projection All fields and the tranche panel use.
- Edits go into the table's existing unsaved draft: Tranche A into the main term sheet draft, later tranches into that tranche's own values. Save and Cancel work as today.
- A cell is editable only when the person may edit the table and that field; otherwise it shows the value as text.
- A field that does not apply to a tranche's rate type (for example Coupon on a floating tranche) shows "—" and is not editable.
- Independent tranche spreads rule holds: typing in one tranche never fills another.

## Not changed
Ccy / Amount with the USD tooltip, Type, IPT/Spread Guidance, Tenor, Aggregate Total, the Deal structure dialog, other tabs, exports, Bulletin, Message and Deal Checker rules.
