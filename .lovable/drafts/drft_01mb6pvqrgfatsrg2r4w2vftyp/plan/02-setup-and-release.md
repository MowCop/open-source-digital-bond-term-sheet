## Azure setup (owner)

- Supported account types: **Accounts in any organizational directory (multitenant)**.
- Platform: **Web**.
- Token configuration: add the optional `email` claim to the ID token, and `xms_edov` if Azure offers it.
- Do not turn off Microsoft's default removal of unverified email claims.
- Note the secret's expiry date. Sign-in stops when it expires.

### Redirect URLs to register

| Used for | URL |
| --- | --- |
| Preview, draft previews and shared callback | `https://oauth.lovable.app/callback` |
| Published site | `https://bond-beacon-workspace.lovable.app/~oauth/callback` |
| Main custom domain | `https://issueport.com/~oauth/callback` |

- Preview addresses need no entry of their own: their callback forwards to the shared one.
- `www.issueport.com`, `eurobondmarkets.com` and `www.eurobondmarkets.com` all forward to `issueport.com`, so sign-in starts there. If the Microsoft settings page lists them, leave them unticked unless you also register them in the same `/~oauth/callback` form.
- I cannot see that settings page from here. Its **Redirect URL(s)** list is the final authority: compare it exactly before saving, and tick only URLs registered in Azure.

## Release order

1. Build and test in this draft, with the button hidden.
2. Accept the draft and publish. The safeguards go live; the button stays hidden.
3. You enter the client ID, secret and Tenant ID `organizations` in More > Users > Settings > Microsoft, with **Your own credentials** selected.
4. You tell me it is saved, without sending the values. I open the release switch and we test in the main preview, which uses the live accounts.
5. Publish again. The button appears on the live site.

Please do not enable Microsoft before step 2 is complete. Enabling it may also post an automatic chat message asking for a button to be added; that can be ignored.

**To withdraw it:** close the release switch and publish. Turning Microsoft off in settings also clears the stored credentials.

## Testing

**Automated**
- Button hidden when the switch is off, the provider is off, or the check fails.
- Success clears the guest session and honours `next`; unsafe `next` values go home; cancel and failure show the right message and keep the guest session.
- Details step appears only for the right users, prefills the name, requires both fields and never returns.
- Database: new Microsoft user is pending with no role; same-email linking, unverified email and personal accounts are refused; a returning Microsoft user is accepted.
- Alert: two simultaneous calls produce one alert; another person's ID in the request is ignored; a failed send can be retried.
- Admin rule: migration stops with no usable admin; otherwise roles are identical before and after, and a new profile with the formerly hard-coded address stays pending.
- Regression: password login, Sign up and Guest, plus the full existing suite.

**In the browser, in this draft:** all three tabs, the details step and the pending screen, at desktop and small sizes, with the Microsoft response simulated and emails intercepted.

**With real Microsoft accounts, at release step 4:** a new work account, a returning one, a cancelled sign-in, a personal account, and a work account whose address already has a password. This cannot be proven in the draft, because it has separate accounts and your credentials belong to the main project. The exact way cancellation is reported back will also be confirmed here.

## Decisions needed

1. **Same email address:** refuse Microsoft and keep the password login (recommended and assumed), or allow linking? Linking would first require email confirmation and a clean-up of existing unproven accounts.
2. **Email confirmation for password sign-ups:** it is effectively off on the live site, so admins approve addresses nobody has proven they own. I recommend turning it on as a separate change, because you asked for Sign up to stay exactly as now. Agreed?
3. **Second `master_admin`:** who should it be? You can appoint them before the hard-coded rule goes. This does not block the build.
