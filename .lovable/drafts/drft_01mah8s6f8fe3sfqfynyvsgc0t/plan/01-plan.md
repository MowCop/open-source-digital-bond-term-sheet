# Phase 2, item 2: last-sent time on the third workspace step

## Outcome
The SALES BLASTS / UPDATES step replaces its static “Message” line with the newest send time for the current deal. The existing timeline continues to show the same entries in the same format.

## Implementation
1. Add a small `useDealSends` hook and move DealTimeline’s existing read into it unchanged: `alert_sends` for `deal.id`, including `alert_send_chunks(status)`, ordered by `created_at` descending and limited to 10. Return the rows plus an initial-loading flag.
2. Reuse the existing realtime channel pattern in that hook. Reload after changes to `alert_send_chunks` and also after changes to this deal’s `alert_sends`, so a newly created send updates the strip even before chunk status changes. Clean up the channel on unmount or deal change. This is read-only; no sends, writes, tables or schema changes.
3. Call the hook once in `DealPhaseWorkspace`. Pass its rows to `DealTimeline`, preserving the current stage-history/send merging, labels, ordering and UTC display. Use the first row—the newest `alert_sends.created_at`—for the third step.
4. Format the third step in Europe/London using 24-hour time:
   - Same Europe/London calendar day: `Last sent HH:MM`.
   - Any earlier day: `Last sent D MMM, HH:MM`.
   - Loaded with no visible rows: `Not sent yet`, including when access rules return no rows.
   - Initial loading: a muted, non-empty placeholder in the same line container, preserving its height and avoiding layout movement.
5. Leave the step labels, selection/click behaviour, other two steps, top bar, Deal Checker, Send update and LiveMsgPanel untouched.

## Exact implementation file list
- `src/hooks/useDealSends.ts` — new shared query, loading state and realtime subscription.
- `src/components/DealPhaseWorkspace.tsx` — use the shared rows for the strip and DealTimeline; add the last-sent formatting and loading/empty display.
- `src/test/useDealSends.test.tsx` — new focused tests with the Cloud client mocked.

No other application, reference, database or configuration files need changing.

## Verification
- Focused tests: same-day and earlier-day formatting in Europe/London, empty rows producing `Not sent yet`, initial loading state, newest-row selection, and realtime changes causing the existing query to reload.
- Run the complete existing test suite and check the build result.
- In the running app, signed in: open a deal with sends and confirm the expected London time; open one without sends and confirm `Not sent yet`; confirm the loading line does not shift the strip; confirm DealTimeline shows the same send and stage entries as before.
- Exercise realtime refresh through the mocked test rather than sending a real external message.
