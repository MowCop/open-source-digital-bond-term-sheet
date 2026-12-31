## Every route to deal data

"Admin" means master or any syndicate admin. Master admins keep full access on every row. S1–S3 is the stage that closes the gap.

### Tables and files

| Route | Current rule | Proposed rule | Gap closed |
|---|---|---|---|
| `deals`, incl. workspace | Read: any approved non-actor. Write: any admin; team limits | Read deal; manage deal; team edit limits unchanged; server sets bank | Cross-bank read/write (S3) |
| `deal_team_members` | Any admin manages; team reads | Manage deal; read deal team | Cross-bank teams (S3) |
| `deal_documents` + `deal-documents` files | Read: can access. Any admin adds/deletes; Co-Pilot members add | Read deal; add = work; delete = manage; path must match its deal | Read-only people could upload (S3) |
| `deal_term_sheet_releases` | Read: can access. Any admin inserts | Read deal; insert = work with edit rights | Cross-bank releases (S3) |
| `deal_bulletin_notes` | Read: can access. Admin writes | Work reads; manage writes | Drafts reach outsiders (S3) |
| `deal_signoffs`, check dismissals, reg-cap ticks | Can access; writes by role or function | Read deal; per-deal role for writes | Inherited access hole (S3) |
| `alert_sends`, chunks, recipients | Can access; no direct writes | Owning-bank admins | Mailing lists visible to other banks (S3) |
| `messages` | Read: sender, recipient, any admin. Any approved user sends | Sender, recipient, or manager of **all** named deals; sender must be able to work on them | Self-granted deal access; cross-bank admin (S3) |
| `chat_channels` | Participants, any admin | Participants; owning-bank admin | Cross-bank admin (S3) |
| `chat_messages` | Any approved user reads all, posts anywhere | Same as its channel; server sets sender name | Open to everyone (S3) |
| `message-attachments` files | Owner, any admin; one-year links | Uploader, message participants, owning-bank admin; short links made on opening | Links outlive access (S3) |
| `pdf-versions` files | Can access; any admin writes | Read deal; manage writes | Cross-bank (S3) |
| `pdf_annotations` | Owner, any admin | Owner | Cross-bank admin (S3) |
| Co-Pilot threads, messages, runs, changes, commands, documents | Any deal member | Work on deal; approvals still need edit rights | Owning bank's private chat visible to others (S3) |
| Co-Pilot general messages, reminders | Own rows | Own rows; reminder's deal must be readable | Deal ID unchecked (S3) |
| Co-Pilot gateway state | Any approved | Unchanged; no deal data | None |
| `analytics_calls` + latency summary | Any admin; own timing updates | Work on deal; own timing column only | Cross-bank; editable deal link (S3) |
| `audit_log` | Any admin reads all and can insert as anyone | Own entries plus own bank's deals and users; real actor stamped | Forgery (S1), cross-bank (S3) |
| `notifications` | Own; any admin all | Own; sender only to people on that deal | Cross-bank (S3) |
| `distribution_lists`, `vendor_distribution`, `org_alert_settings` | Self-typed organisation text; admin | Trusted bank reads; its admin writes | Editing your organisation opens another bank's lists (S3) |
| `users` (address book) | Every approved user reads; any admin writes | Own bank; see decision 6 | Cross-bank edits (S3) |
| `profiles`, `user_roles` | Any admin | Self; own-bank admin; writes by function only | Escalation (S1), cross-bank (S3) |
| `guest_passcodes` | Own passcodes, any deal | Own passcodes, only for deals you manage | Cross-bank sharing (S3) |
| `sync_audit_log` | Any admin | Master | Platform data (S3) |
| EDGAR tables | Master | Unchanged | None |
| `bank_intake_requests` | Own rows; master | Unchanged | None |
| Email and sign-up logs | Server only | Unchanged | None |

### Privileged database functions

| Function | Change |
|---|---|
| `is_admin`, `has_role` | Approved accounts only (S1); no lookups about other users by ordinary callers (S3) |
| `can_access_deal` | Becomes "read deal"; message and chat participation no longer count |
| `current_app_user_ids` | Uses the account link, not email |
| `current_user_org` | Retired from access rules |
| `is_deal_actor`, `deal_team_access`, `deal_phase` | Trusted organisation required; phase only for readable deals |
| `copilot_member` / `_open` / `_propose` / `_register_document` | Work on deal |
| `copilot_editor` / `_decide` / `_execute_command` / `_review_saved_terms`, `set_regcap_confirmation`, `dismiss_deal_check` | Inherit the new check; per-deal role replaces app-wide role |
| `deal_actor_context`, `deal_team_directory` | Work on deal / read deal |
| `assign_deal_actor`, `admin_set_actor_role` | No role grants (S1); own bank's deals or users (S3) |
| `get_user_login_stats` | Own bank's users; master sees all |
| Copilot claim/complete/context/enqueue, EDGAR and sign-up functions | Already server-only or limited to the caller; unchanged |
| Deal trigger functions | DCM/legal guards use the per-deal role; field-status logging unchanged |

### Edge functions, MCP and realtime

| Route | Current rule | Proposed rule / gap |
|---|---|---|
| `admin-delete-user` | Master; steps not atomic; can delete the last master | Prepared, audited deletion (S1) |
| `notify-user-on-approval` | Any admin; trusts the supplied role | Target must be manageable and approved; reads the saved role |
| `invite-guest` | Any admin, any deal | Manage every selected deal, also when regenerating |
| `guest-login` | Email and passcode | Unchanged. Guests have no login session, so the server returns them no deal rows today |
| `send-deal-alert` | Admin, organisation text; blank bank passes | Manage deal, trusted bank, no blank-bank bypass; checked again on retry |
| `generate-bulletin-from-deal` | Any admin; deal read under caller's rules | Manage deal |
| `deal-copilot` | Checks thread as caller, then uses full server access | Work-on-deal check before that point |
| `copilot-general` | Deals under caller's rules | Inherits the fix; approved accounts only |
| `analytics` | Deal read under caller's rules | Work on deal |
| `extract-deal-from-chat` | Any admin, text supplied by caller | Approved admin; reads no stored deal |
| `extract-deal-fields-ai`, `audit-deal-fields-ai`, `pdf-ocr-to-html` | Any signed-in user, supplied text | Approved accounts only; read no stored deal |
| `edgar-intake`, `handle-email-events`, `auth-email-hook`, `preview-transactional-email` | Secret or signature | Unchanged |
| `notify-author-on-signup`, `submit-support-request`, `public-market-feeds`, `gleif-lookup`, `openfigi-lookup` | No stored deal data | Unchanged |
| MCP `list_deals`, `get_deal` | Caller's own database rules | Inherits the fix; add access tests |
| Realtime: deals, bulletin notes, send chunks, team, sign-offs | Caller's read rules; delete events carry only row keys | Inherits the fix; tested live. Screens clear a deal when access is lost |

Someone who already downloaded a file, or holds an existing 5-minute link, keeps that copy.
