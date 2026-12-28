# Remove the obsolete toolbar separator

- Remove the horizontal line and empty spacing above the Documents / Set Up, Bookbuilding and Sales Blasts tabs shown in your screenshot.
- Keep Send update and More in the top-right app header.
- Preserve the Deal Checker’s display area: it should take space only when the checker is visible, not leave an empty row when hidden.

## Technical changes
- In `DealPhaseWorkspace.tsx`, remove the old toolbar border and bottom spacing, and collapse its container while the checker is hidden. Retain the checker portal target so opening Deal Checker continues to work.
- Avoid reserving an empty setup-status row when there are no unsaved terms.
- Do not change deal terms, checker rules, sending or other controls.

## Verification
- Check the screenshot’s area in the running app at desktop and the current screen size: no obsolete line or blank toolbar row above the tabs.
- Open and close Deal Checker to verify its panel remains available.
- Verify the top-right Send update and More controls remain in place, run the relevant regression tests and check the latest build results.
