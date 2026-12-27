# Tranche table: slidable freeze line, sideways scrolling, more fields

View switching (Deal term sheets / Standard text / XML / DLT / All fields) is not touched. Layout and values still save with the table's own Save.

## 1. Slidable freeze line

- The 2px line moves to the right edge of the last frozen column. Today it stays after Tenor even when fields are pinned.
- Drag right to freeze more fields, left to release them. It snaps to column edges and never goes left of Tenor.
- Releasing sets the same `frozen` count that pinning uses. The table shows Unsaved changes; Save keeps it and Cancel restores it. Escape during a drag cancels it.
- Starting a drag returns the fields to the start, so the line always crosses them in their saved order.
- Keyboard: the line can be focused, and Left/Right move it one column. Screen readers hear "Freeze line, frozen up to Issue price". No hint text.
- Limit: the line stops while one full field can still scroll beside it, unless every field fits. At 1440px that means 2 pinned fields. If a wider screen saved more, a narrow screen freezes only what fits and leaves the saved count alone.
- Phone: only Tranche stays frozen, as today, so the line is not draggable there. Pinning in Add field still works.

## 2. Why sideways scrolling fails

Reproduced at 1440px in this draft with unsaved columns. There are two causes:

1. **Your screenshot: nothing overflows.** With the two default fields, the table and its scroll area are both 1,394px wide. Both arrows were disabled. About three fields fit at this width.
2. **With more fields, our own snapping fights the swipe.** With 8 fields the table is 2,626px wide, and the swipe does reach the right area.
   - Swiping left by 20, 60, 90 or 120px sprang back to the same place every time. Only a full 176px column moved.
   - Swiping right by 8px jumped a whole field.
   - The code that snaps to a field when scrolling stops always rounds to the right.

The fixed columns and the surrounding containers are not the cause.

Fix:

- Remove that snapping so trackpad, Shift+wheel and touch scroll freely in both directions, including when the pointer is over the frozen columns.
- The current field becomes the one nearest the freeze line; the arrows follow it and still move exactly one field.
- Restore the remembered position once on opening, or when a field is added, never during a swipe.
- When everything fits there is nothing to scroll and both arrows stay disabled.
