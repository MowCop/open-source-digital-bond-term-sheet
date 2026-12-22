# Batch 3: DTS sub-tab bar restyle

## Exact file list
- `src/pages/DealsPage.tsx` — the only application file changed: restyle the existing DTS `TabsList`, add its local display-only collapse state and toggle, and import `ChevronUp`.
- No changes to `src/components/ui/tabs.tsx`, `IngestDropzone`, `DealPhaseWorkspace`, any term-sheet content component, tests, configuration, data or documentation.
- No new component, dependency, hook, stylesheet or persisted setting.

## Layout and presentation
1. Leave the existing DEAL TERMS heading row, `FileText` icon, DEAL TERMS label and compact `UnifiedDealChecker` chip exactly where and as they are. Replace only the current `TabsList` markup in that row with a full-width bar wrapper containing the Radix list and a sibling toggle.
2. Style the bar wrapper with background `#1A2233`, 1px border `#26344F`, 10px radius, 6px padding, a horizontal flex layout and 4px gap. Keep it within the current DTS header row and allow wrapping on narrow screens.
3. Keep the five existing `TabsTrigger` elements in their current order and with their current values: `sheets`, `view`, `xml`, `dlt`, `fill`. Style each trigger at 40px high, with `0 16px` padding, 8px radius and 14px medium text.
4. Apply selected styling of background `#0B1120` and text `#E8EDF5`; unselected triggers remain transparent with text `#8A97AD` and hover text `#C9D3E3`. Use local classes only, leaving the shared Radix primitives and other tab bars unchanged.
5. Add a 40px icon button at the bar's right end, outside the Radix tab list so the tablist retains valid tab semantics. Use `ChevronUp` in `#C9D3E3`, rotating it 180 degrees when collapsed. Set `aria-expanded` from the local display state and use the exact dynamic labels `Hide deal form views` and `Show deal form views`.
6. Default the local component state to expanded. When collapsed, hide only the row of tab triggers and render the selected view's existing name as plain 14px `#C9D3E3` text in its place; keep the toggle visible and aligned right. Do not persist the state.
7. Keep all trigger targets at least 40px high and allow the trigger row to wrap below the desktop width. Keep the existing app font, with no emoji or gradients.

## Behaviour preservation
- Leave `<Tabs value={tab} onValueChange={setTab}>` unchanged, including the existing `openReview ? 'fill' : 'sheets'` initialisation, effects and every other `setTab` caller.
- Do not change tab values, labels, order, content, `TabsContent` props, `forceMount`, exports, tranche selection or editing. Collapsing only hides the trigger row; it does not call `setTab`, alter `tab`, hide content or unmount any tab content.
- Preserve Radix `tablist`, `tab`, selected-state and keyboard-arrow behaviour while expanded, and preserve all existing deep links and programmatic openings, including Deal Checker field navigation, EDGAR review opening All fields and `onEditorOpen('sheets')`.
- Do not touch data fetching, Supabase, permissions, Deal Checker rules or chip behaviour, totals, Deal structure, analytics, Full DTS, messages or `IngestDropzone`.

## Verification
- Read the latest build result and run the existing application test suite without adding presentation-only test files.
- In the running app, confirm the bar colours, dimensions, selected/unselected states, right-aligned toggle and narrow-screen wrapping.
- Select all five views and confirm the same content appears; use keyboard arrow navigation to confirm Radix behaviour remains intact.
- Collapse and expand from several selected views: confirm the correct plain-text view name, chevron rotation and ARIA label/state, unchanged selection, and continuously visible selected content.
- Confirm the DTS workspace step still opens Deal term sheets and existing All fields navigation still selects All fields. Confirm the DEAL TERMS heading, compact Deal Checker chip and ingest controls are unchanged.
