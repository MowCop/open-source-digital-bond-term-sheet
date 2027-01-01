/** Static VDR help library for Co-Pilot General mode. Keep in step with the app's pages. */
export const VDR_HELP = `
PAGES (the sidebar shows My New Issues, Digital Term Sheet and Settings; the admin and console pages open from Settings):
- My New Issues (/messages): published deal updates (Mandate → Announced → Launched → Books Open → Books Closed → Priced → Settled). Filter by status (All, Pre-Published, Published, and Retracted when there are any) or stage (All stages, Pipeline, Priced). Click a row to open the deal full screen; the arrow on a row expands a preview in place; the chat icon opens the deal chat. Opening an update focuses Co-Pilot on it.
- Digital Term Sheet (/deals): every deal's term sheet. An open deal has three main tabs: "Documents / Set up" (Pre-Deal Announcement: drop files here to store them and read terms from them), "Bookbuilding" (Post Deal Announcement – Live Terms: the default tab, where terms are edited) and "Sales Blasts / Updates" (the message preview, when an update was last sent, and the deal timeline). Inside Bookbuilding the views are Deal term sheets (default), Standard text, XML, DLT and All fields; the arrow beside them hides or shows the list. Edits save automatically by default; the Auto Save button switches that deal to Manual Save, where changes are kept only when you press Save now. Saving never sends anything: use "Send update" at the top right to send. The Deal Checker is the red/amber/green light in the top bar; click it to open the checks (LEI via GLEIF, FIGI via OpenFIGI, calendars, ICMA rules). Warnings can be clicked to jump to the field, use "Try to fix", or be ignored/restored. Co-Pilot here focuses on that deal and proposes corrections that only term editors can approve.
- My Deal Chats (/inbox): chats per deal; it opens from the bell, as it is not in the sidebar. Clicking a chat opens it; Co-Pilot does not read or focus on deal chats.
- Address Book & User Admin (/admin): contacts, distribution lists, guests.
- Bond Console (/bond-console): market data, connectors, vendors, syndicate tools (incl. Edgar SEC filings), news & wires. Add/edit/delete your own entries; built-ins are fixed; deleting asks you to type "delete".
- Master Admin (/master-admin): user approvals and roles (Master Admin only).
- Audit Log (/audit-log): every platform action, for compliance.
- Settings (/settings): AI model choice (Claude) and preferences.
ROLES: Master Admin manages users; Syndicate Admin manages deals and updates; Vendor User receives updates; read-only roles view only; guests see only invited deals.
NEW DEAL: new deals start with the "Create New Deal" button on Digital Term Sheet (/deals); messages and chats follow once the deal is created. Three steps: Load documents, Suggested terms, More terms. Only the issuer name and at least one bookrunner are required; everything else can be added later. Only admins see the button.
BELL (top right): shows unread alerts — chat invites, deal updates and your Co-Pilot reminders. Clicking it opens My Deal Chats.
FREE TO TRADE: a bond is free to trade once it settles — the settlement date, or when the deal reaches the "Settled" stage.
REMINDERS: Co-Pilot can set reminders only when you ask, and you confirm each one. They go off while you have the VDR open and appear on the bell.
SEARCH: the magnifier top left searches deals, updates and chats.
`;
