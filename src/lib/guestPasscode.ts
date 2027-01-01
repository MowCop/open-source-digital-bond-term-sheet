/** Matches the XXXX-XXXX shape issued by invite-guest, ignoring surrounding space. */
export function isGuestPasscodeShape(value: string): boolean {
  return /^[A-Z0-9]{4}-[A-Z0-9]{4}$/i.test(value.trim());
}
