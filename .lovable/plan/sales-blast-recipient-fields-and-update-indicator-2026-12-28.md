# Sales Blast recipient fields and update indicator

## Changes

1. Collapse **Cc** and **Bcc** in the Sales Blast panel by default, with Outlook-style **Cc** and **Bcc** links beside the **To** row to reveal each field independently.
   - Keep To and Subject visible.
   - Allow each optional field to be collapsed again without clearing its contents.
   - Keep already-entered Cc/Bcc values visible when reopening the panel so recipients are not hidden accidentally.
   - Preserve the existing default distribution addresses and sending behaviour; collapsing is presentation only.

2. Rename **Live** to **Listening for Updates** in the shared message preview, including the Send update preview.
   - Show a green pulsing dot when the connection is active and the latest saved data has loaded successfully.
   - Use a non-green state while connecting, refreshing or disconnected, or when the preview contains unsaved IPT/guidance entries.
   - Retain the update timestamp and existing unsaved-terms warning.
   - The indicator describes update synchronisation, not approval, delivery or a Bloomberg connection.

## Technical scope

- Update the recipient layout in `src/components/LiveMsgPanel.tsx` without changing recipient storage or email delivery.
- Update the shared status display in `src/components/MsgPreview.tsx` and its styling in `src/index.css`.
- Expose refresh readiness from `src/hooks/useLiveMessage.ts` if needed to prevent a green indicator during a reload; pass readiness and pending-preview information from the existing preview callers.
- No schema, recipient-policy or external messaging changes.

## Verification

- Add focused tests for independent Cc/Bcc expansion, retained values after collapse, and visibility of existing entered recipients.
- Test indicator readiness: current and connected is green; refreshing, disconnected, failed or unsaved is not green.
- Check the Sales Blast panel in the browser at desktop and the current narrow viewport, including keyboard access, the longer status label and both recipient toggles.
- Confirm the shared Send update preview uses the new label, document the preferences, and check the final build results.
