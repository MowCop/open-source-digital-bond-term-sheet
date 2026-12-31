import { oauthReturnPath } from './oauth-return-path';

// Released: own Azure credentials (tenant `organizations`) and the 0030–0032 safeguards are live. Set to false to withdraw.
export const MICROSOFT_RELEASED: boolean = true;
const RETURN_KEY = 'issueport.microsoft.return';
export function microsoftAvailable(released: boolean, settings: unknown): boolean {
  return released && (settings as { external?: { azure?: boolean } })?.external?.azure === true;
}
export function rememberMicrosoftReturn(next: unknown) {
  sessionStorage.setItem(RETURN_KEY, oauthReturnPath(next));
}
export function microsoftReturnPending() { return sessionStorage.getItem(RETURN_KEY) !== null; }
export function takeMicrosoftReturn() {
  const next = oauthReturnPath(sessionStorage.getItem(RETURN_KEY));
  sessionStorage.removeItem(RETURN_KEY);
  return next;
}
export function microsoftError(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error ?? '');
  return /cancel|access_denied/i.test(text)
    ? 'Microsoft sign-in was cancelled.'
    : 'Microsoft sign-in failed. If you already have an IssuePort password, log in with that.';
}
