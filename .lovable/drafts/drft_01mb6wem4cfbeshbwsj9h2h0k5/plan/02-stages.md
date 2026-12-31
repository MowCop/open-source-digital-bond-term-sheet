## Stage 1: role escalation (first, on its own)

Migration `0033_lock_role_management`:

- Drop "admins manage roles" and every direct write to roles and approval status. Changes go only through server functions: approve, change role, reject/revoke/disable, and prepare deletion. Each one checks the caller, changes role and status together, and writes the audit entry in the same transaction. If any part fails, everything is undone and a new user stays pending.
- Until trusted banks exist, only a master admin can call them.
- Database guards on roles, profiles and login accounts apply to **every** caller, including edge functions:
  - Only an approved master admin can grant, change or remove the master role.
  - The last usable master admin (approved, not banned, not deleted) cannot be removed, demoted, rejected, disabled, banned or deleted. A lock stops two masters demoting each other at the same moment.
  - Nobody can change their own role or status.
- Admin and role checks count only approved accounts.
- Users can edit only their name and stated organisation, never email or status, and cannot insert profile rows.
- Adding someone to a deal team no longer grants an app-wide role; they must already hold it.
- The audit log stamps the signed-in user as actor and refuses browser-written role, approval and access entries.
- Remove signed-out visitors' ability to query roles, approval and deal phase, and their unused table permissions.

Permanent deletion (`admin-delete-user`) calls the prepare step as the real admin, then deletes the login. If the login deletion fails, the account stays disabled and audited, not half-deleted.

Screens: use the new functions in `UserManagementPage`, `ApprovedUsersSection` and `MasterAdminPage`; default new profiles to Read Only; show failures; remove the sample master-admin fallback. Delete `AdminPage` and `PendingApprovalsTab`: neither is used, and they are the only places offering Master Admin as a choice. "Guest Read Only" is not a real login role, so it goes from the approval choices.

## Stage 2: trusted banks

Migration `0034_trusted_organizations`:

- New `organizations`, `organization_aliases` (legal-entity names) and `organization_members` (one organisation per user). Only a master admin can write them. The self-typed organisation remains a label only.
- New `deal_banks` (confirmed bookrunner banks) and `deal_shares` (a named person or organisation).
- Trusted bank reference on deals, contacts, distribution lists, vendor addresses, alert settings, sends and chats. The server sets it from the caller; only a master can move a deal between banks.
- Contacts link to a login by account ID, never by email.

Screens, with no helper text:
- Master Admin: a Banks list, a bank selector per user, and lists of unassigned users and deals.
- Deal **More** menu: Share, and Bookrunner banks.

### Existing users and deals

- Nothing is matched automatically from organisation text, email domain or bookrunner names.
- You assign your own account, the two pending users when you approve them, and the three deals.
- Unassigned deals stay intact and visible to master admins only; unassigned users see no deals. Neither is deleted.
- Bookrunner names on current deals are legal entities such as "J.P. Morgan Securities plc". An alias only suggests a bank; someone confirms it. A typed or extracted name never grants access.

## Stage 3: deal access everywhere

Migration `0035_scope_deal_access` replaces the rules below using three shared checks: **read deal**, **work on deal** (own-bank admin, team, master) and **manage deal** (own-bank admin, master). Syndicate admins gain user management for their own bank's members, never for a master admin.
