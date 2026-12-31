## Tests

Database tests apply the real migration files; API tests then sign in to this draft's backend and call it directly, bypassing the screens. Example data: Bank A, Bank B, a law firm, and one user of each kind.

**Syndicate admin of Bank B attempts, all refused:**
- Grant, change or remove master admin on self or others, by direct write, by each function, and via deal team.
- Approve, edit, delete or read Bank A's users; give themselves Bank A.
- Read, create, update or delete Bank A's deals, or move a deal to another bank.
- Reach every table, bucket, function, edge function, MCP tool and realtime channel listed above for a Bank A deal, by known ID.
- Gain access by naming the deal in a message, changing profile email or organisation, or typing Bank B as a bookrunner.
- Create a guest passcode, send an update, or forge an audit actor for Bank A.

**Other rules:**
- The last master survives demotion, rejection, disabling, banning, profile deletion, login deletion, the edge function, and two simultaneous demotions.
- Own-role change is refused, including for a master.
- A failed role save leaves the user pending with no audit entry claiming success.
- No role, no bank, pending and rejected each see zero deals.
- Each entitlement (own bank, bookrunner, team, share) grants only its stated rights, and revoking it takes effect on the next request.
- Master access, password login, Microsoft safeguards, guest passcode and DCM/legal edit limits still pass their existing tests.

## Rollout and rollback

1. Deliver each stage separately: test here, accept, then publish immediately. Accepting changes the live database first, so the old screens' role buttons are refused (safely) until you publish.
2. After stage 2, assign banks. Release stage 3 only when you confirm the unassigned lists look right.
3. Rollback is a new migration, prepared and tested with each stage. New tables, columns and assignments stay, so no data is lost.
4. Stage 1 is not rolled back to the old open rule; a fault is fixed forward with master-only management. Stage 3 falls back to master plus deal team only, never to "every approved user".

Limit: whoever controls this project's database directly can still override any rule. The app, its users and its edge functions cannot.

## Technical details

- **Migrations:** `0033`–`0035`, renumbered if another draft is accepted first. Additive only; no columns dropped.
- **Edge functions:** `admin-delete-user`, `notify-user-on-approval`, `invite-guest`, `send-deal-alert`, `generate-bulletin-from-deal`, `deal-copilot`, `copilot-general`, `analytics`, and the four extraction/audit/OCR functions.
- **Access and data code:** `src/context/AppContext.tsx`, `src/context/AuthContext.tsx` (loads the trusted bank only), `src/integrations/supabase/cloudData.ts`, `src/lib/scoping.ts`, `src/lib/distribution.ts`, `src/hooks/useDealTeam.ts`.
- **Screens:** the user and Master Admin pages named in stage 1; `DealsPage`, `DealPhaseWorkspace`, `MessagesPage`, `AIDraftPage`, `SecureChat`, `SendUpdateDialog`, `DealCopilot`, `GuestsTab`, `GuestDetailDrawer`. Deal, user and list saves currently appear successful even when the server refuses them; those must show the failure and undo the change.
- **Tests:** new `src/test/access/*`; updates to `scoping`, `dealActors` and Co-Pilot database tests.
- Guards use database triggers with an advisory lock. Edge functions act under the caller's token for authorization. New functions explicitly revoke public access, because this project's defaults grant it.
- The deals read rule receives the row's own bank, avoiding recursion and new-row visibility faults.
- `AuthPage.tsx`, `WorldClockFront` and migrations `0030`–`0032` are not touched.

## Decisions for you

Approving the plan accepts the recommendations. Decisions 1 and 9 need your own answer.

1. **What should your own bank be called, and do the three current deals belong to it?** Needed before stage 3.
2. **How is another master admin appointed, with no choice on screen?** Recommended: a server action only a signed-in master can use, run on request. Name a second person soon; if you lose your login today, nobody can replace you.
3. **What may a bookrunner bank see?** Recommended: read-only terms, documents and releases, including unpublished terms, but not the owning bank's Co-Pilot, mailing lists, drafts or audit log.
4. **May a syndicate admin appoint or remove other syndicate admins in their own bank?** Recommended: yes.
5. **Should DCM, issuer legal and counsel see every deal of their own organisation?** Recommended: no, only deals they are assigned to, as today.
6. **Should banks share one address book?** Today everyone approved sees all contacts. Recommended: each bank sees its own contacts, plus names and organisations when adding someone to a deal.
7. **Does being in a chat or on a message open the whole deal?** Recommended: no, only that conversation. Opening the deal needs a share.
8. **Remove the hidden "sees all deals" exception?** Recommended: yes.
9. **Should role, approval and sharing entries in the audit log be permanent?** Master admins can edit or delete audit entries today. I recommend making these permanent, but it reduces existing master access, so it stays as it is unless you say yes.
10. **Should new accounts prove they own their email address?** They currently do not, so whoever approves must check identity another way. Recommended: turn this on separately, as you asked for login to stay unchanged.

## Optional ideas

- Approval emails: the screen in use does not send them; only the unused one did.
- MCP "get deal" expects a different ID format from the app's deal IDs, so it rejects them. It is a small, separate fix.
