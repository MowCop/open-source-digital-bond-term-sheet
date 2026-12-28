# Include every tranche in Manual Sales Blast editing

## Confirmed finding
Sasol has five saved tranches, labelled A, B, C, D and E. Listening for Updates generates its message from the loaded tranche workspace. Manual Edit currently captures generated text before the initial load completes, when only the main term sheet is available, and retains that incomplete text afterward.

## Changes
1. Initialise Manual Edit only after the initial message load succeeds, using the same complete message and tranche data as Listening for Updates.
2. Make every available tranche appear in the orange editable message and the black preview, including A–E on Sasol. Retain existing scrolling so the entire message can be edited and copied.
3. Track whether the user has actually edited the manual draft. Until then, keep it aligned with the complete generated message so incoming tranche data cannot leave an untouched draft incomplete. Once edited, preserve the exact draft, including deliberate deletions or an empty message, across incoming updates and mode switches.
4. Keep manual edits limited to the black preview and Copy text. Do not write them into Documents, Bookbuilding or Send update; those continue using the existing shared deal terms. Do not change tranche pricing, publication rules, approvals or delivery.

## Technical details
- Adjust the manual draft initialisation and edit tracking in `src/components/LiveMsgPanel.tsx`; reuse `buildMsgText` and the existing live workspace rather than introducing another tranche formatter.
- Keep `MsgPreview` shared Send update behaviour unchanged.
- Extend the Sales Blast tests to cover initial loading without a workspace, arrival of five tranches, untouched draft updates, edited draft preservation, empty drafts and mode switching.

## Verification
- Reproduce Sasol in the running app and check A–E in Manual Edit, the black preview and copied text.
- Switch to Listening for Updates and back; verify all five tranches and preservation of manual changes.
- Check Documents and Bookbuilding retain their tranche entries and Send update remains based on saved terms, without sending any message.
- Check at 1280×1800 and 931×640, run the relevant tests and review the latest build checks.
