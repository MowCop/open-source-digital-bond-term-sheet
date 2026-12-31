import { afterEach, describe, expect, it } from 'vitest';
import { MICROSOFT_RELEASED, microsoftAvailable, microsoftError, rememberMicrosoftReturn, takeMicrosoftReturn, microsoftReturnPending } from '@/lib/microsoftSignIn';
afterEach(() => sessionStorage.clear());
describe('Microsoft release and return path', () => {
 it('stays hidden until deliberately released and provider is available', () => {
   expect(MICROSOFT_RELEASED).toBe(false);
   expect(microsoftAvailable(false, {external:{azure:true}})).toBe(false);
   expect(microsoftAvailable(true, {external:{azure:false}})).toBe(false);
   expect(microsoftAvailable(true, undefined)).toBe(false);
   expect(microsoftAvailable(true, {external:{azure:true}})).toBe(true);
 });
 it('retains the complete safe return path once', () => {
   rememberMicrosoftReturn('/deals?dealId=sasol#terms');
   expect(microsoftReturnPending()).toBe(true);
   expect(takeMicrosoftReturn()).toBe('/deals?dealId=sasol#terms');
   expect(microsoftReturnPending()).toBe(false);
 });
 it.each(['https://evil.test/', '//evil.test/', '/\\evil.test/', '/\nunsafe'])('rejects unsafe next %s', next => {
   rememberMicrosoftReturn(next); expect(takeMicrosoftReturn()).toBe('/');
 });
 it('reports cancellation and failures without provider details', () => {
   expect(microsoftError(new Error('Sign in was cancelled'))).toBe('Microsoft sign-in was cancelled.');
   expect(microsoftError('access_denied')).toBe('Microsoft sign-in was cancelled.');
   expect(microsoftError('secret failure detail')).toBe('Microsoft sign-in failed. If you already have an IssuePort password, log in with that.');
 });
});
