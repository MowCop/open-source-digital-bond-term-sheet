# Tranche table restyle to the "Bookbuilding Tab Active" design

## What changes for the user

The Deal term sheets tranche table is rebuilt to match the design. Nothing changes in view switching, saving, per-tranche values, the Deal Checker or how added fields are stored.

```text
+--------------------------------------------------------------------------------------------+
| Tranches                                              Aggregate Total [ 1.5bn ]  [structure] |
+---------+-----+--------+------+---------------+-------++----------------------+-----+-------+
| TRANCHE | CCY | AMOUNT | TYPE | IPT / SPREAD  | TENOR || ‹ Issue price | Reoffer yield | Spread set › | [+] | bin > |
|         |     |        |      | GUIDANCE      |       ||   (scrolls sideways)                        |     |       |
+---------+-----+--------+------+---------------+-------++----------------------+-----+-------+
| A       |[EUR]|[600m ] |[Fixed]|[MS+110 area ] |[5Y ]  || [99.85] [3.412] [MS + 82]                   |     | bin > |
| B       |[USD]|[1.375bn]| ...                                                                        |
+---------+-----+--------+------+---------------+-------++----------------------+-----+-------+
| Total   |     | EUR 600m · USD 1.375bn                                                              |
+--------------------------------------------------------------------------------------------+
[ + Add tranche ]                                             Unsaved changes  [Cancel] [Save]
```

1. Table card (panel #111A2C, border #1E2A40, radius 12px): header bar with "Tranches" on the left and the existing Aggregate Total field on the right, unchanged in behaviour.
2. Columns: Tranche | Ccy | Amount | Type | IPT / Spread guidance | Tenor | scrolling fields | Add field + | bin + expand. Ccy and Amount become two columns; Amount keeps its USD hover tooltip.
3. Every value sits in a small bordered box (bg #0B1120, 1px #26344F, 6px radius, monospace 12.5px). Editable cells keep their inputs and behaviour; read-only cells get the same box.
4. A 2px #2A3852 divider after Tenor. Tranche to Tenor plus any pinned added fields stay frozen on the left.
5. The scrolling field area is always present. On a deal with no saved layout it shows three default fields (paths below). They are shown only; nothing is written until the user changes the layout and saves. A saved layout is used exactly as today.
6. Sideways scrolling by trackpad, mouse wheel and touch, plus the ‹ › arrows stepping one field at a time.
7. Add field "+": dashed 1px #3A4A68 border, amber #F2C14E icon, in its own column.
8. Bin and expand icons at the far right of every row, 36px targets.
9. Total footer row: "Total", then under Amount the per-currency totals of the amounts on screen (for example "EUR 600m · USD 1.375bn"); other cells empty. Unlike currencies are never summed.
10. Dashed "+ Add tranche" button directly under the table, same action and 10-tranche limit.
11. No hint text. All keyboard and screen-reader labels kept.

## Default fields (exact paths)

| Design label | Path used | Label shown (from the term sheet dictionary) |
|---|---|---|
| Issue / Reoffer price | `IssuanceDataGroup/Issuance/IssuePrice/Value` | Issue price |
| Reoffer yield | `IssuanceDataGroup/Issuance/ReofferYield/Value` | Reoffer yield |
| Final spread | `x:spreadSet` | Spread set |

All three are already per-tranche fields in the Add field list, so each tranche keeps its own value and nothing is copied from Tranche A.

Why `x:spreadSet` for Final spread: it is the field the app already records as the tranche's set spread at launch (free text such as "MS + 82"), it is required from Launched, and it is one of the three independent per-tranche spread entries (IPT, guidance, spread set). The alternatives, `ReofferSpreadtoMidSwapRate/Value` and `ReofferSpreadToBenchmark/Value`, are numeric and only fit deals priced against that particular reference, so either would be blank on the other kind of deal. Both remain available through Add field.

## How arrows and scrolling stay in sync

- One horizontal scroll area holds the whole table. Tranche to Tenor and pinned fields are stuck to the left; Add field and bin/expand are stuck to the right; the unpinned fields scroll between them, side by side when there is room.
- Each unpinned field column is a snap point. The "current field" is the first unpinned column fully visible after the frozen block.
- Arrows: ‹ and › sit at the two edges of the scrolling header area. Pressing one scrolls the area so the previous/next field becomes the current one. They disable at either end.
- Scrolling by hand: a scroll listener (one update per animation frame) recomputes the current field from the scroll position, so the arrows' enabled state, the screen-reader announcement ("Reoffer yield, 2 of 3") and the remembered position follow the scroll.
- The current field is still remembered for the browser session only (as today) and is scrolled back into view on return; it is never saved.
- When every unpinned field fits, there is nothing to scroll and both arrows are disabled.
- At phone width only one unpinned field fits, so the header reads exactly ‹ field name ›.
