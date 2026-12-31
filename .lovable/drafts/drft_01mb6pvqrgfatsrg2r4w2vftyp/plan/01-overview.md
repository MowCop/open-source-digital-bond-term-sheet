# Microsoft work-account sign-in for IssuePort

## Outcome

Bankers can choose **Continue with Microsoft** on the Log in tab using a work or school account. New people give their name and organization once, then wait for admin approval as today. Email/password, Sign up and Guest keep working as they do now.

## Three findings that shape the plan

1. **There is an account takeover risk to close first.** The live site currently confirms new email addresses automatically, without checking that the person owns them. With that setting on, the sign-in service treats every Microsoft email as verified and joins it to an existing account with the same address. The plan blocks this before Microsoft is switched on (see "Same email address").
2. **Nobody is locked out by removing the hard-coded admin rule.** Checked on the live app today: one `master_admin` exists, approved, with a working login. It is the only one, so a second is advisable.
3. **Hiding the button is not enough protection.** Once credentials are saved, the Microsoft route is reachable even if the button is hidden. The safeguards must therefore be live before you enter them.

## What changes

**1. Log in tab**
- Outline button in the existing style, with the Microsoft logo and the label "Continue with Microsoft".
- After success: any guest session is cleared and the person goes to their original `next` page, validated by `oauthReturnPath`.
- After cancel or failure: they return to the Log in tab with a clear message, and any existing guest session is left alone.
  - Cancelled: "Microsoft sign-in was cancelled."
  - Other failure: "Microsoft sign-in failed. If you already have an IssuePort password, log in with that."

**2. Your own credentials only**
- The button has two locks, and both must be open: a release switch in the app, off by default, and the live sign-in service reporting Microsoft as enabled. If that check fails, the button stays hidden.
- The release switch is needed because the service reports only "enabled", not whether the credentials are yours or managed.
- I will not use any tool that enables managed mode, and there is no managed fallback.

**3. Sign up tab**
- Remove the whole "Link accounts" preview block and the divider above it.

**4. One-time details step**
- Shown only to a pending Microsoft user with no organization: Full name (prefilled if Microsoft supplied it), Organization, Continue, Log out. No helper text.
- Then the existing pending-approval screen. The step does not return once submitted.
- Status stays `pending`. No role is assigned and nothing is inferred from the email domain.

**5. Admin alert, once per new user**
- Submitting the details saves them and records that one alert is due, in a single operation.
- `notify-author-on-signup` identifies the person only from their signed-in session and reads name and organization from their saved profile, not from the request. Nobody can trigger an alert for someone else.
- Repeat clicks, refreshes and second tabs do nothing. A failed send can be retried without starting a second alert.
- Password sign-ups use the same once-only record. Existing users are marked as already alerted.
- "One alert" means today's set: the author address, the business mailbox and the user's acknowledgement.

**6. Hard-coded admin rule**
- A migration first checks for an approved `master_admin` with a working login, and stops without changing anything if there is none. It then removes the trigger and function. No role rows are touched.

## Same email address

**If we did nothing:** on the current live settings, accounts would link automatically by matching email address.

- **Basis:** the service normally requires a verified email. It accepts a Microsoft email as verified unless Microsoft explicitly says otherwise, and with automatic confirmation on it skips even that.
- **Risk A, impersonation:** someone running their own Microsoft tenant could present your address and enter your account, including `master_admin`. Microsoft removes unverified addresses by default for new multi-tenant registrations, but that should not be the only barrier.
- **Risk B, planted account:** someone could sign up now with a banker's address and their own password. When the real banker later used Microsoft, both would share one account.

**What I propose:** never link automatically. If the address already has an IssuePort account, Microsoft sign-in is refused and the person uses their password. The existing account and its roles are unchanged. This is also Lovable's documented rule for its newer account system.

The same safeguard refuses emails Microsoft marks as unverified, and personal Microsoft accounts, even if a setting is later changed by mistake. Returning Microsoft users are recognised by their Microsoft identity, not their email.

**Remaining risk:** Microsoft proves control of a work account, not that the person should see your deals. Admin approval remains the real gate.
