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

Next numbers in sequence; final names are assigned on creation.

1. **`0030_microsoft_signup_safeguards`**
   - `signup_alerts` (user ID as primary key, claimed and sent times). RLS on, no client access, service role only. Backfilled for existing profiles.
   - `complete_own_signup(name, organization)`: security definer, signed-in users only. Acts on `auth.uid()`, requires a Microsoft identity, `pending` status and a blank organization, trims and limits lengths, then saves the profile and queues the alert in one transaction.
   - `BEFORE INSERT` trigger on `auth.identities` for provider `azure`: rejects when the user already has another identity or a password, when `email_verified` is not true, or when the issuer is Microsoft's personal-account tenant. The failed insert rolls back the whole sign-in.
2. **`0031_remove_bootstrap_master_admin`**
   - Raises an error if profiles exist but no approved `master_admin` has a matching login. Then drops `bootstrap_master_admin_trigger` and `bootstrap_master_admin()`.

Trigger permission on `auth.identities` is present on both the draft and the live database. If the migration tool still refuses it, I will stop and come back to you rather than release without the safeguard.

### Sign-in flow

```text
Continue with Microsoft
  -> store validated next path in sessionStorage
  -> Lovable sign-in service -> Microsoft (organizations)
  -> back to /auth
       error   -> message, clean URL, keep guest session
       success -> load profile, clear guest, go to next
                    pending + no organization -> details step -> one alert -> pending screen
                    pending                   -> pending screen
                    approved                  -> app
```

- The Microsoft check uses server-controlled provider data, not user-editable metadata.
- The alert function claims the row atomically before sending, releases it on failure, and keeps the existing per-user email idempotency keys. The pending screen retries an unsent alert.
- The published site needs no separate redirect allow-list change for its own domains.

### Sources

- [Lovable: Microsoft sign-in](https://docs.lovable.dev/features/microsoft-auth)
- [Lovable: linking sign-in methods](https://docs.lovable.dev/features/authentication-users)
- [Supabase: how identities are linked](https://supabase.com/docs/guides/auth/identities), plus the public source of its sign-in service for the automatic-confirmation behaviour
- [Microsoft: email claim escalation risk](https://www.microsoft.com/en-us/msrc/blog/2023/06/potential-risk-of-privilege-escalation-in-azure-ad-applications)

## Optional idea

The rule letting users create their own profile row does not restrict its status. It is not reachable in normal use, because every login already gets a pending profile, but limiting it to `pending` would be a sensible one-line hardening.
