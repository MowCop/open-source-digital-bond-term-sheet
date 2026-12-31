## Technical details

### Files

| File | Change |
| --- | --- |
| `src/pages/AuthPage.tsx` | Add button and return/error handling; remove "Link accounts" block and unused imports |
| `src/context/AuthContext.tsx` | Add `signInWithMicrosoft`, guest clearing on success, details submission |
| `src/components/RequireAuth.tsx` | Show the details step before the pending screen |
| `src/components/CompleteSignup.tsx` | New: name and organization form |
| `src/lib/microsoftSignIn.ts` | New: release switch, provider check, return path storage, error mapping |
| `src/integrations/lovable/index.ts`, `package.json` | Add Lovable's sign-in library, `@lovable.dev/cloud-auth-js` |
| `supabase/functions/notify-author-on-signup/index.ts` | Saved-profile data and once-only claim |
| `src/test/` | Tests listed above |
| `AGENTS.md` | One rule: Microsoft identities never auto-link by email |

Generated database types update automatically. `handle_new_user`, guest login, deal visibility policies and `oauthReturnPath` are unchanged.

### Migrations

1. **`0030_microsoft_signup_safeguards`**
   - `signup_alerts` (user ID as primary key, claimed and sent times). RLS on, no client access, service role only. Backfilled for existing profiles.
   - `complete_own_signup(name, organization)`: security definer, signed-in users only. Acts on `auth.uid()`, requires a Microsoft identity, `pending` status and a blank organization, trims and limits lengths, then saves the profile and queues the alert in one transaction.
   - `BEFORE INSERT` trigger on `auth.identities` for provider `azure`: rejects when the user already has another identity or a password, when `email_verified` is not true, or when the issuer is Microsoft's personal-account tenant. This rolls back the whole sign-in.
2. **`0031_remove_bootstrap_master_admin`**
   - Raises an error if profiles exist but no approved `master_admin` has a matching login. Then drops `bootstrap_master_admin_trigger` and `bootstrap_master_admin()`.

Trigger permission on `auth.identities` is present on both the draft and the live database. If the migration tool still refuses it, I will stop and come back to you rather than release without the safeguard.

### Behaviour

- The validated `next` path is kept in `sessionStorage` during the round trip; Microsoft returns people to `/auth`, which finishes sign-in or shows the error.
- The Microsoft check uses server-controlled provider data, not user-editable metadata.
- The alert function claims the row atomically before sending, releases it on failure, and keeps the existing per-user email idempotency keys. The pending screen retries an unsent alert.

## Optional idea

The rule letting users create their own profile row does not restrict its status. Every login already gets a pending profile, so this is not normally reachable, but limiting it to `pending` would be sensible hardening.
