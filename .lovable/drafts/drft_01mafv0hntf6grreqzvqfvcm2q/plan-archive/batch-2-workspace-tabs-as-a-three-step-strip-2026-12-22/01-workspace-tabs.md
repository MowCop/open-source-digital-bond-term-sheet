# Batch 2: workspace tabs as a three-step strip

## Exact file list
- `src/components/DealPhaseWorkspace.tsx` — the only application file changed: move the existing workspace tab markup into a new presentational row and apply the requested styling and static labels.
- No other application, test, configuration, data or documentation files.
- No new component, dependency, hook, stylesheet or placeholder element.

## Layout and presentation
1. Keep the existing header as row 1, removing only its current tab-button group. Leave `FieldStatusSummary` on the left and the existing conditional `Send update` button and `More` menu on the right, with their current conditions, handlers and menu items unchanged.
2. Add row 2 immediately below that header: one full-width container with background `#111A2C`, a 1px `#1E2A40` border, 12px radius and hidden overflow.
3. Render the steps by mapping the existing `WORKSPACE_TABS` array, preserving its order. Use a three-column equal-width CSS grid at 640px and above, stacking to one column below 640px. Add 1px `#1E2A40` dividers between cells in both orientations.
4. Make every step a native `<button>` with left alignment, `16px 20px` padding and at least a 44px touch height. Preserve keyboard focus and add `aria-pressed` for the active step. Keep an accessible group label of `Workspace tabs`.
5. Use these static two-line labels in tab order:
   - `docs`: `DOCUMENTS / SET UP` over `Pre-Deal Announcement`
   - `dts`: `BOOKBUILDING` over `Post Deal Announcement – Live Terms`
   - `message`: `SALES BLASTS / UPDATES` over `Message`
6. Style line 1 as 12px uppercase, weight 700, letter-spacing `.06em`, colour `#8A97AD`; style line 2 as 15px semibold, colour `#E8EDF5`. Keep the existing app font, with no emoji or gradients.
7. Give the active cell background `#16213A` and an inset 2px `#F2C14E` bottom bar. Leave inactive cells transparent, with hover background `#16213A` at 50% opacity.

## Behaviour preservation
- Reuse the current click body exactly for each step: `setActive(t); setMobile(t); if (t === 'dts') onEditorOpen('sheets');`.
- Keep `active`, `mobile`, `defaultWorkspaceTab(phase)`, tab order, phase rendering and all show/hide classes unchanged.
- Do not alter data fetching, Supabase calls, state beyond moving the existing buttons, routing, permissions, Deal Checker logic, `FieldStatusSummary` logic, sending, editor opening, document handling, messages or timeline behaviour.
- Leave `DealsPage.tsx`, `UnifiedDealChecker.tsx`, `FieldStatusSummary`, `LiveMsgPanel.tsx`, `DealTimeline`, the setup/execution grids, Full DTS and every other existing file untouched.

## Verification
- Read the latest build result after the edit and resolve any reported error.
- Run the existing application test suite without adding presentation-only tests.
- In the running app, check the two-row layout, labels, colours, dividers, active amber bar and keyboard/active semantics at desktop width.
- Click all three steps and confirm the same Documents, DTS and Message behaviour, including DTS opening the sheets editor; confirm `FieldStatusSummary`, `Send update` and every existing `More` menu action remain available under the same conditions.
- Check below 640px for the one-column layout, at least 44px step heights and no horizontal overflow.
