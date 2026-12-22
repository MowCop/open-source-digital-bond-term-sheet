# Batch 1: top bar visual restyle only

## Scope
Restyle the existing top bar without changing behaviour. Hold the Deal Checker indicator for a later phase: no indicator, placeholder, divider, new component or checker connection in this batch.

## Exact application file list
1. `src/components/AppLayout.tsx` — header styling and layout, notification button styling, and existing organisation pill styling only.
2. `src/components/CopilotLauncher.tsx` — launcher button styling and its radar, label and focus text only.
3. `src/components/GlobalSearch.tsx` — search trigger button and trigger icon styling only.

No other application files will be edited. No dependencies, global stylesheet changes, data changes or new components are needed.

## Changes in implementation order

### 1. Top bar
- Set the header to approximately 64px tall, background `#0E1626`, and a 1px bottom border `#1E2A40`.
- Retain the existing left, centre and right groups. Keep the existing mobile navigation control and collapsed-sidebar accommodation.
- Keep search on the left, Co-Pilot in the centre, and notifications followed by the existing organisation pill on the right.
- Allow space to the right of Co-Pilot through layout spacing only; add no placeholder element or divider.
- Give the notification button a 44×44px hit area and its bell colour `#8A97AD`. Retain its current unread badge, conditional attention animation, title, accessible label and click behaviour.
- Restyle the existing organisation badge as a rounded, 36px-tall pill with a 1px `#26344F` border and `#C9D3E3` text. Preserve its current content and screen-size visibility; do not replace it with a different user or role source.

### 2. Co-Pilot launcher
- Use `#F2C14E` for the radar icon, semibold for “Co-Pilot”, and `#8A97AD` for the existing “Focus: <deal>” text.
- Preserve the current focus-label calculation, narrow-screen visibility, truncation and icon animation.
- Leave the panel, its positioning, mounted content, open/close behaviour, outside-click handling and existing event listener untouched.

### 3. Search trigger
- Give the trigger a 44×44px hit area and its icon colour `#8A97AD`.
- Preserve accessible labels, keyboard shortcut, click behaviour and focus handling.
- Leave the search panel, results, filtering, permissions and navigation untouched.

## Hard boundaries
- Presentation classes and narrowly scoped header/trigger markup only; retain the existing font and visible elements.
- No changes to handlers, hooks, state management, fetching, queries, routing or permission gates.
- Do not edit `src/components/termsheet/UnifiedDealChecker.tsx` or `src/lib/copilot/liveChecks.ts`.
- Do not add `DealCheckerIndicator`.
- Keep the in-deal Deal Checker chip exactly as it is and where it is.
- No changes to any deal screen, Documents/DTS/Message tabs, Standard text/XML/DLT/All fields switching, Send update, More or Bulletin.
- No emojis or gradients.

## Verification after approval
- Review the diff to confirm only the three listed application files changed and all behavioural code remains unchanged.
- Check the latest build result and run the existing tests with capped workers.
- In the signed-in running app, verify the requested dimensions and colours at desktop and narrow widths, with no overlap or horizontal overflow and existing visibility rules preserved.
- Exercise search by click and keyboard shortcut, Co-Pilot opening/closing, and the notification button’s existing destination. Confirm the badge and focus text still use their existing values.
- Inspect a deal screen to confirm its chip and tab controls remain unchanged. No external messages or deal-data writes are required.

## Approval
No application code has been changed. Approval authorises only the three-file presentation restyle described above; the Deal Checker indicator remains deferred.
