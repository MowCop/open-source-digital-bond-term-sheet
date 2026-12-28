# Sales Blast manual message editing

## Behaviour
- Default Sales Blast to **Manual Edit**. Replace the instructions box with an editable copy of the full generated message displayed in the black area.
- Place two mutually exclusive radio choices on the timestamp/status line: **Manual Edit** and **Listening for Updates**.
- In Manual Edit, typing updates the black preview and **Copy text** copies the exact edited message, including line breaks. Subsequent deal-term updates must not overwrite manual edits.
- Selecting Listening for Updates collapses the editor and shows the automatically generated message. Retain the manual draft when switching modes; switching back restores it. If no manual draft has been started, initialise it from the current generated message.
- Keep the green pulsing dot only for automatic mode when connected and up to date. Manual mode must not imply that its edited message follows live terms.
- Manual edits apply only to the Sales Blast preview and Copy text. **Send update** retains its existing saved-terms preview, approval requirements and sending checks. Include a short explanation beside the editor that manual edits are for preview and copying only.
- Preserve the existing collapsed Cc/Bcc controls and recipient values.

## Technical changes
- Add Sales Blast-owned editing mode and manual text state in `LiveMsgPanel.tsx`, separate from the existing instructions/recipient draft. Initialise after the generated message is available; preserve deliberately empty manual text. Do not reinterpret old instructions as a complete message.
- Extend `MsgPreview.tsx` with optional controlled editing props. Render the radio controls and editor only when these props are supplied by Sales Blast; the shared Send update preview remains unchanged.
- Use the selected message consistently for the black preview and clipboard. Render manually entered lines without introducing generated terms or change markers that imply saved-term provenance.
- Keep live data loading available in the background so automatic mode resumes with current terms. Do not change term storage, publication filtering, delivery, or recipient policy.

## Verification
- Add tests covering default prefill, manual typing and exact copying, protection against incoming term updates, independent mode switching, preserved edits including an empty draft, and automatic readiness indicators.
- Verify the shared non-editable Send update preview remains unaffected.
- Check the running app at desktop and the current narrow screen size: radios on the status line, editor collapse, black-preview updates, clipboard content and restoration after switching. Do not send an email or save deal terms during testing.
- Run the relevant tests and full suite, check the latest build results, and commit the changes.
