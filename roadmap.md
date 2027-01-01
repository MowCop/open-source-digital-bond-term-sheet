## Current draft — deal list, contrast and phone header (1 Jan 2027)
- [x] Remove the Digital Term Sheet segment/stage band; ignore legacy `?segment=` links and keep the list newest first.
- [x] Use readable destructive text tokens on dark and light surfaces without changing red action backgrounds.
- [x] Wrap the Digital Term Sheet header below 1024px so both actions fit at phone width.

# Roadmap — Digital Term Sheet (ICMA BDT 2.0)

## Agreed architecture
- One validation surface: `checks(state)` first, VDR benchmark/identifier/convention rules appended to the same list; Analytics Service results come via src/lib/analytics; the old in-app calendar/tenor/yield checks run beside them until the analyticsAuthoritative switch is on.
- `bdt_state` is authoritative; flat `deals` columns are a derived cache written only on save.
- Release snapshots are immutable rows in `deal_term_sheet_releases`, never JSON in the working state.
- Bridge lives at `src/lib/bdt-bridge.ts`; `src/lib/termsheet/` is vendored and never modified.
- Priority Execution Layer renders `FIELDS` entries selected by path — exactly one definition per field.
- This iteration is fixed-rate single tranche only. No coupon-type switcher.

## Tasks
- [x] Admin roles stage 1 (0033): role and approval changes only through audited server functions, last master admin protected on every route, own role/status locked, Read Only default, real audit actor, deal teams grant no app-wide role. Database, screen, direct API (160 checks) and browser checks passed.
- [ ] Admin roles stage 2: trusted banks — waiting on Karl's approval and the name of his own bank.
- [ ] Admin roles stage 3: deal access on every route — waiting on stage 2 and Karl's confirmation of the unassigned lists.
- [x] Microsoft sign-in draft: hidden release switch, completion step, protected once-only alerts, identity anti-linking safeguard and guarded bootstrap removal (0030–0032). All 774 tests passed; desktop/mobile completion and pending reload, hidden button, signup preview removal and cancellation verified with intercepted emails. Real Microsoft OAuth waits on owner credentials in the main project.
- [ ] Microsoft go-live — release switch opened 31 Dec 2026 (provider on, tenant `organizations`, safeguards live). Waiting on Karl: test with real work accounts in preview (new, returning, cancelled, personal, existing-password address), then publish.
- [x] Default Auto Save across tranche table, All fields, individual tranche editors and structure dialog; green/yellow mode toggle, separate Save now in manual mode, deferred pricing entry review and visible failure/retry. 752 tests passed; signed-in desktop/1111px checks with intercepted writes verified mode switching, saving, reload and on-demand Deal Checker. No real Sasol terms changed or messages sent; permissions and publication approvals preserved.
- [x] Co-Pilot Escape closes only the top-bar panel, retaining Sasol’s active Bookbuilding screen and draft. Nested draft closes first; 5 tests and signed-in desktop/1065px checks passed.
- [x] Deleted Sasol’s 28 Co-Pilot conversation messages at Karl’s request; retained its proposals, commands, execution history and deal terms.
- [x] Manual Sales Blast includes Sasol tranches A–E after loading; untouched drafts follow incoming data, typed/empty drafts remain preserved. 32 relevant tests and signed-in desktop/931px editing, exact copy, mode switching, Bookbuilding and separate Send update checks passed; no terms saved or messages sent.
- [x] Removed the obsolete toolbar line and blank row above workspace tabs; checker display and top-right actions preserved. Desktop/931px browser checks and 9 relevant tests passed; build clean.
- [x] Header controls: Notifications left of Co-Pilot, person icon opens existing Settings, selected-deal Send update/More at top right. Desktop and 931px same-row positioning and Notifications/Settings/Send/More actions checked; no email sent.
- [x] Sales Blast manual message editor: default prefilled text, preserved manual draft, automatic-update radio/collapse; preview and Copy text only, Send update unchanged. 740 tests passed; desktop and 931px browser editing/copy/switching checks passed, no email or deal save.
- [x] Sales Blast: Outlook-style independent Cc/Bcc toggles preserve entered recipients; readiness-aware green Listening for Updates indicator shared with Send update. Desktop and 931px browser checks passed; no emails sent.
- [x] Tranche table follow-ups (27 Dec 2026): draggable/keyboard freeze line, free sideways scrolling, 15 further Add field columns (tranche and whole-deal), first call/denominations/registration separate per tranche with a one-time value-preserving step.
- [x] Approved Bookbuilding tranche table restyle: IPT/GX/Final label, display-only Issue price/Reoffer yield defaults, saved-empty layout, boxed cells, scroll/freeze, per-currency footer totals. 710 tests passed; build clean; 1440px/390px browser arrows, wheel, touch, pinning and all five view tabs verified with a mocked example, no deal saved.
- [x] Phase 2, item 4: shared Aggregate Total header/dialog entry, deterministic validation and click-to-accept corrections/tidy-up; Save/Cancel verified in the running app on this draft’s Northwind example deal. 637 application tests passed; build clean. Aggregate-only saves preserve unrelated terms and identical saved-workspace refreshes preserve new header edits.
- [x] Analytics Service connection (plan 19 Dec 2026): `analytics` adapter + shared client, src/lib/analytics mapping/provenance/checks/store, Calculated / QuantLib-disagree / Pending field marks, Deal Checker feed, per-tranche scenario and schedule panel with profile override, Co-Pilot calculateBond, analytics_calls latency records + Master Admin summary, in-app arithmetic retirement (later put behind the analyticsAuthoritative switch). 527 app + 8 adapter tests; fallback verified signed in on the Equinix deal without saving.
- [x] Amendments 19 Dec 2026: old date/holiday/tenor/yield checks, suggestMaturity and Co-Pilot checkCalendar restored behind the one `analyticsAuthoritative` switch (default off; list in reference/deal-checker-capabilities.md); fixed T+n settlement rules removed for good; effective-dated secondary cycles in _shared/settlement-cycles.ts; reference/settlement-cycles.md in the Co-Pilot library.
- [x] Issuer segments (19 Dec 2026): five segments in src/lib/issuerSegments.ts, Issuer segment and Extended maturity date fields, analytics contract 1.2.0 (segment, currency, covered flag, optional profile, no-default-profile picker, USD-MUNI / EUR-COVERED), covered-bond rule, EDGAR segment tag, Co-Pilot wording.
- [x] Insurer regulatory capital (19 Dec 2026, contract 1.3.0): regime / first call / first incentive inputs, tier from the BDT label, regulatory_capital request, Regulatory capital block with ticked confirmations stored per tranche, reference/regulatory-capital-insurers.md in the Co-Pilot library.
- [x] Bank regulatory capital (19 Dec 2026, contract 1.4.0): grouped insurer/bank regime-tier picker, AT1 CET1 trigger, eligible liabilities, BDT perpetual mapping without maturity date, pass/fail/confirm/info display and reference/regulatory-capital-banks.md in the Co-Pilot library. Insurer RT1, legacy grandfathering and TLAC specifics remain out of scope.
- [x] Regulatory capital follow-up (19 Dec 2026): v0.5.0 answer shape tested (message, confirm amber, string keys); call dates and regime/tier per tranche with deal-level dates as the default; confirmation ticks saved instantly with who/when and audited (deal_regcap_confirmations, set_regcap_confirmation).
- [x] Issuer segment decisions (19 Dec 2026): PARTNERSHIP defaults to Corporates, NATIONAL stays unmapped, entered segment wins; EDGAR stated-segment proposals/reviewer questions unchanged; minimal issuer-segment filters added to the deal list and EDGAR queue.
- [x] Issuer segment rule (19 Dec 2026): ICMA PartyType is the default; an entered segment that differs shows one dismissible amber checker item (who/when recorded, cleared when segment or party type changes); no default, no item.
- [x] Six issuer segments (19 Dec 2026, contract 1.5.0): Agencies and Supranationals split; NATIONAL → Agencies, SUPRANATIONAL → Supranationals; "ssa" no longer sent; deals with the former combined value split by party type or flagged for review; filters, EDGAR crosswalk 1.0.3, docs and Co-Pilot updated. Langflow will later state a proposed segment from the SEC SIC code; no further app change needed.
- [ ] Switch `analyticsAuthoritative` on — waiting on Karl: only after the live service is compared with the old checks on real deals.
- [ ] Analytics Service go-live — waiting on Karl: deploy the service, then add secrets ANALYTICS_BASE_URL and ANALYTICS_API_KEY; then check a real answer end to end (BDT day-count codes are accepted as of contract 1.2.1; calendar names still to confirm, calculated/disagree display, stamp on save, latency rows).
- [ ] Co-Pilot calculateBond calls are logged but not yet written to analytics_calls (the tool has no deal/user context); add when load-testing Co-Pilot.
- [x] EDGAR one row per deal: shared filing groups and backfill (both JPMorgan filings grouped), grouped queue/trail, merged latest plus earlier-only proposals with source accessions, linked-group Update available and whole-group ignored cleanup; 510 application + 26 endpoint tests passed, deployed and signed-in JPMorgan queue/trail/review checked without creating a deal.
- [x] EDGAR sole bookrunners: expanded case-insensitive role matching; sole note without a role gap, stored JPMorgan fixture and Create handler regression (one bookrunner / 23 co-managers), updated crosswalk reference; 507 application tests passed and signed-in filing review checked without creating a real deal.
- [x] EDGAR intake list: Ignore checkbox with undo, 24-hour tombstoned clean-up on heartbeat, Finder-style Filed grouping/filters and header sorting; 471 app + 20 endpoint tests passed; deployed.
- [x] Add EDGAR heartbeat storage (master-admin read, service write, latest 500), London schedule status light and last-20-run details; deployed, 465 application tests and 17 endpoint tests passed, live heartbeat read back in signed-in UI and test row removed.
- [x] EDGAR same-accession re-extraction replaces only records still marked new; reviewed/linked/ignored/duplicate records remain unchanged; 12 endpoint tests and 434 app tests passed; deployed.
- [x] Fix Project monitoring finding 804d87c7: one shared tranche amount/currency/rate-type sync for table, structure, panel and EDGAR saves; Standard Text and live preview regressions; 434 tests passed.
- [x] Add predictive rate-type entry in Deal structure: FR → FRN and FX → FXD, independently per tranche; 25 tests passed and signed-in typing/Enter/cancel checked without saving real terms.
- [x] Fix spread inheritance so typing into A never fills B–E; 43 tests passed; signed-in Sasol A=50bp/C=75bp left B/D/E blank, cancellation preserved saved terms.
- [x] Remove Deal structure duplicate buttons and add editable IPTs/Spread per tranche; 18 tests passed and signed-in Sasol independent draft entry/cancel checked without saving real terms.
- [x] Correct selected-tranche Standard Text currency, Size and tenor; remove inherited A totals from non-A exports while retaining confirmation filtering; refresh non-A DLT overrides. 41 tests passed; signed-in Sasol A–E and C XML verified. Review: reference/tranche-display-sync.md. No records changed or messages sent.
- [x] Fix specialist research-limit HTTP 500 with eight research rounds plus tools-disabled synthesis and explicit incomplete-review reports; regression tests, Cloud type checks and a signed-in Sasol pricing-specialist reply verified. No deal terms changed or external messages sent.
- [x] Save Karl's Set-up/Execution and public versus green/unpublished terms knowledge; no app changes or external messages.
- [ ] Next session (27 November 2026, with Karl): review published versus green/unpublished DTS terms and Set-up's no-external-messaging behaviour; clarify the illustrative IPT range before using it as actual terms.
- [x] Every deal (set-up, execution, closed) and every newly created deal opens on the DTS view — Deal term sheets — in full size; Co-Pilot and Message stay one click away. 3 default-view tests; signed-in open of Mandate/Books Open/Priced deals and a created deal verified.
- [x] Use one top-centre Co-Pilot launcher with active DTS deal focus and shared deal text box.
- [x] Replace actor checklists/gates with Set/Expected/Open field metadata, reviewed template intake, status-aware MSG and pricing completeness; 341 tests and signed-in confirm/approve/MSG/mobile checks passed, no alerts sent. Migrations 0017–0019; reference/dts-field-status.md.
- [ ] Physically delete the retired sign-off table — blocked: needs the backward-incompatible migration permission.
- [ ] Remove the retired execution-gate service from the hosted test backend — blocked: removal was refused until the deleted code is committed.
- [x] Prior gate sweep superseded by the field-status redesign.
- [x] Targeted gate fixes: team-dependent sign-offs, audited administrator override, shared mapping and selective reopening; 324 regression tests passed, signed-in override/IPTs/reload badge, governing-law reopening and mobile verified without alerts. Migrations 0014–0015; reference/deal-phase-workflow.md.
- [x] Step 2: phase-based workspace, actor sign-offs/readiness gate, role-scoped editing, central execution Co-Pilot and preserved DTS/MSG/send workflows. Full tests and signed-in command→approve→save→MSG/reload plus legal read-only/sign-off and mobile checks; inventory and verification limits: reference/deal-phase-workflow.md.
- [x] Step 1: live MSG formatter, collapsible dock, saved-term/notes subscriptions, exact copy and email preview; 28 tests and signed-in save/second-window Realtime/commentary/reload/mobile checks pass. Approvals/audits retained; no alerts sent. Files/limits: reference/live-msg-panel.md.
- [x] Fix missing saved Tranche A commands to return a persisted clarification instead of HTTP 500; 38 tests pass, deployed and signed-in clarification verified.
- [x] Remove the Set-up and Execution links from the deal header; the phase now follows the deal stage automatically. 370 tests pass, signed-in deal open verified.
- [x] Sweep Co-Pilot amount units through direct/AI commands, individual corrections, source reviews and database approvals; explicit units normalized, missing multipliers withheld, stale checks retained. 65 affected tests pass; deployed missing-target-unit clarification verified signed in.
- [x] Fix Tranche C 350 vs 350000000 command failure with a normal explicit-unit clarification; 17 tests pass, deployed and signed-in exact command returns HTTP 200 without a preview or term changes.
- [x] Allow dragging the Co-Pilot heading to move its window; signed-in heading drag, resizing and Esc draft preservation verified.
- [x] Replace native Co-Pilot resizing with a visible draggable handle and label the active borrower; signed-in desktop/mobile shrink/grow, Sasol focus and Esc preservation verified; three tests pass.
- [x] Expand Deal Co-Pilot input on double-click into a resizable pale-blue draft dialog; Esc restores the inline draft. Three tests and signed-in desktop/mobile expansion, resize, Esc and draft-retention checks pass.
- [x] Sweep grouped-command no-ops across DTS/Board Co-Pilot, AI-planned commands, Send Update drafts, background reviews and saved decisions; shared unchanged result deployed, 35 tests passed, direct and AI-worded signed-in replies verified with no additional command records.
- [x] Verify repeated “make Tranche A size 600m” returns a normal already-set reply; deployed, 12 command tests passed and signed-in mobile check showed no error.
- [x] Repair Co-Pilot access-error recovery and support “make Tranche A size 600m”; deployed current handler, 27 tests passed, signed-in saved-deal preview/reload verified and missing-deal explanation checked. Karl’s saved 500m remains unchanged; Execute was not pressed.
- [x] Add Co-Pilot command previews for tranche/deal term changes and Send Update drafts, with affected entries, warnings and atomic human Execute; 38 tests passed, signed-in 500m→600m/Execute/reload/View and AI draft→Send Update verified on a temporary deal. No alerts sent.
- [x] Add a Settings placeholder for the exchange-rate lock source and italic source label in Deal structure; move All fields last and remove the duplicate Deal Checker border.
- [x] Move aggregate USD total beside Deal structure, allow unknown tranche amounts, keep planning outside Deal Checker, and clarify manual exchange rates (9 tests; signed-in dialog verified).
- [x] Propose a multi-tranche DTS redesign: setup dialog, editable deal templates, shared authoritative BDT fields, compact checks/document intake and whole-deal bulletin drafts; no application changes in this planning step.
- [x] Multi-tranche foundation: workspace model, per-currency reconciliation, indicative USD equivalent with recorded FX rate (src/lib/dealWorkspace.ts, tested).
- [x] Deal term sheets tab (default) with tranche table, totals, USD equivalent and Deal structure dialog (add/duplicate/reorder/remove up to 10, rates, FX lock).
- [ ] Per-tranche terms in All fields, per-tranche checker scope, multi-issuance XML and whole-deal bulletin — next step.
- [x] Review Origin templates (uploaded; saved in reference/origin-templates with findings). Full Drive folder still to connect.
- [ ] Add Zero coupon as a third tranche template and the Origin floating-rate fields to the Floating view.
- [ ] Ask Karl about enhanced Send Update/new-issue alert preview features after the multi-tranche design; implementation awaits those requirements. Bloomberg delivery remains a separate integration.
- [x] Correct Sasol borrower headings across Board and DTS; prevent narrative issuer text overwriting recorded names and repair the stale name cache. Signed-in message editor and DTS checked; 35 regression tests passed; legal issuer preserved.
- [x] Add complete May 2026 ICMA Handbook (493 pages, original PDF plus page-labelled searchable text), prioritize it over older handbook editions; 17 knowledge/specialist tests and both XML verification suites pass; updated Co-Pilot deployed.
- [x] Save generated bulletins as persistent DTS drafts, reopen through an orange-bordered megaphone, and publish in-place; signed-in generation/save/reload/reopen/publish verified on an isolated deal (removed), 7 bulletin tests and both term-sheet verification suites pass.
- [x] Improve generated bulletins with investor-announcement order, stored document evidence and optional official source text; signed-in Sasol generation/regeneration verified, sourced ratings and exact legal footer below table checked; no test bulletin published.
- [x] Extend document intake with denomination, maturity, listing, day count, payment frequency and seniority; signed-in text document extraction, New Deal creation, Fill acceptance, View synchronization and save/reload verified; temporary test deal removed.
- [x] Add section-specific Bond Console entry creation/editing and typed-delete confirmation; signed-in add/edit/reload/cancel/delete verified. Entries persist per account in this browser; real feed wiring unchanged.
- [x] Walk separate “Co-Pilot Walkthrough — 17 Oct 2026” deal through PDF upload, review, coupon approval 4 → 4.25 and reload in View/Fill; live rollback permission test confirms member reads, reader approval denial and outsider denial without permanent membership changes.
- [x] Import Deal Co-Pilot with deal-linked conversations, document diffs, automatic reviews and atomic human approvals; signed-in PDF/approve/reject/save/reload flow verified, isolated PostgreSQL permission/job tests pass. See reference/deal-copilot/verification.md for exact coverage.
- [ ] Import historical source Co-Pilot records only if requested: blocked until source export and VDR deal mapping are uploaded.
- [x] Board update checker reviews selected text and real attachments; verified Italy/Emirates mismatch in signed-in UI, read-failure and input-isolation tests pass.
- [x] Bond Console > Syndicate Tools: "Edgar SEC filings" live link to the SEC EDGAR 424B filing search (catalogue in src/lib/vendors.ts); planned separate build will queue EDGAR-sourced term sheets for deal creation in the Digital Term Sheet.
- [x] Wire Bond Console to public published SOFR/EFFR, ECB exchange rates and central bank headlines; authenticated loading and refresh verified with source dates. Commercial vendor feeds deferred pending licensed access, per user selection.
- [x] Replace board OrderBook buttons with DTS and verify matching deal/stage navigation into Fill (Priced and Original IPT checked end-to-end on the demo deal; stage resolver tests pass).
- [x] Remove term-sheet example placeholders and brighten recorded values, including read-only Announcement; preserve proposal review and source-specific benchmarks (verified on the demo deal Announcement snapshot).
- [x] Restore original Word formatting for demo deal board updates and constrain message widths; verify existing updates.
- [x] Make View reflect the current authoritative Fill values, including accepted document proposals and cleared fields; verify synchronization.
- [x] Update New Deal border, blank defaults, issuer extraction, multi-value entries, and issuer/bookrunner creation requirements; verify the flow.
- [x] Migration: `deals.bdt_state`, `deal_term_sheet_releases` table with RLS and grants.
- [x] Fix `verify.mjs` import paths; confirm reference XML still matches.
- [x] CI workflow running `node verify.mjs` + `xmllint` against `schema/icma-bond-data-taxonomy.xsd`.
- [x] `src/lib/bdt-bridge.ts`: `dealToBdtState`, `bdtToDealCache`, `unifiedChecks`.
- [x] Persist `bdtState` through `types/bond.ts` and the cloud data layer.
- [x] Fill tab rebuilt on the BDT core (stage rail, priority layer, full sections, assisted fill, save).
- [ ] Term Sheet / XML / Envelope / Legends tabs.
- [ ] Release & Audit Log tab writing immutable rows to `deal_term_sheet_releases`.
- [x] Point Deal Checker at `unifiedChecks` so the two surfaces become one in the UI.
- [x] Retired the `fieldConfig.ts` prototype — the BDT FIELDS dictionary is the only field list.
- [ ] Later iteration: floating / zero coupon with dependent fields and validation.
- [x] Demo deal (now the fictional Meridian Gulf Bank): library files, demo deal setup, chat replay, stage snapshots
- [x] Bond Console > Vendor & Market Data Connectors: "Public Market Data" and "Central Bank News" each collapsible (chevron, starts open).
- [x] Deal Co-Pilot specialists: ported the four workshop specialists (Compliance, Pricing, ESG, Communications) into deal-copilot; chat delegation tools, sequential panel on save/upload reviews, report JSON v2, unvalidated XML draft download.

- [x] Co-Pilot reads all Deal Checker resources (live checks, GLEIF, OpenFIGI, calendars, ICMA/BDT library)
- [x] Merge Deal Checker into Co-Pilot (checker inside the panel, Ask Co-Pilot per check, checker snapshot on automatic reviews)
- [x] Co-Pilot works the checker list after every save (fresh results, per-finding proposed / needs input, header counts)

## Remix setup (30 Oct 2026)
- [x] Remix: copied Drizzle migrations cleared, empty migration set rescaffolded (schema was pre-provisioned; 28 public tables live, migration journal empty).
- [ ] Remix: attach email domain (eurobondmarkets.com verified in workspace) via email setup dialog, then re-check auth/transactional templates and sending.

## Bank intake
- [ ] Email alert to the project author on each bank SDK/API request — blocked: email domain not attached to this project
- [x] Tranche term sheet panels (fixed/floating + seniority), decisions in reference/origin-templates/origin-bdt-crosswalk.md

## Backlog
- [ ] Tranche switcher for the All fields view (today it edits Tranche A / the main term sheet only); to be considered later.
- [ ] Benchmark yield line in Standard text; add once reference data is linked to the platform.
- [ ] Build a bond-issuance ontology using NVIDIA's open-source tooling; identify and confirm the specific tool before planning implementation.
- [ ] Build agents to manage bond issues; define their responsibilities and human-approval boundaries before implementation, alongside the ontology and potential bond-type DTS sub-agents.
- [ ] Add existing pricing data from publicly announced or priced deals to the project: build agents that collect it from public sources such as SEC EDGAR, recording each source and date; confirm which sources and fields before implementation.
- [ ] Potential follow-up: each bond type with its own bond term-sheet template could have a dedicated DTS sub-agent. Explore this alongside the variable-field template workflow; an idea for evaluation only, not an approved architecture or implementation.
- [ ] Follow-up: for any DTS deal, return term-sheet templates that present the variable fields users need to populate during Execution, pricing and subsequent settlement. Include tranche size, coupon, spread, price, final maturity, call/put dates, issue yield, settlement date, FX and any other applicable terms not yet set. Use the deal's BDT fields and tranche types, preserve already recorded terms, leave unset values blank, and distinguish internal/unpublished values from agreed public terms. Pipeline item only; implementation deferred.
- [ ] FX rate capture at deal set-up and at pricing: snapshot rate + source + timestamp on the deal at creation and at pricing, used for USD-equivalent totals. Free daily reference: ECB euro reference rates (https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html, ~16:00 CET, information only) via Frankfurter API (https://frankfurter.dev, free, historical by date). Intraday at-pricing rate needs a licensed feed (Bloomberg B-PIPE / LSEG).

- [x] Hide Set/Expected/Open counts; info-icon help text; collapsible main menu; compact collapsible deal documents list (newest first)

- [x] Co-Pilot: removed quick-command suggestion chips; Send buttons icon-only everywhere the label was just "Send"

- [x] Removed stage pills (Mandate/Announced/Books Open/Priced...) from deal list rows: Digital Term Sheet, Inbox, Dashboard

- [x] Deal header: removed the "Closed" phase step and the uppercase size headline (e.g. "USD BENCHMARK") that followed the stage label, for every DTS deal

- [x] EDGAR intake & review queue built (endpoint, table, crosswalk, matching, admin review). Waiting on: EDGAR_INTAKE_KEY secret (user), real payloads to replace fixtures, decisions on the nine crosswalk gaps.

- [x] Phase 2, item 1: Deal Checker traffic light in the top bar — reads the DEAL TERMS checker's own counts, opens that checker on click (switches to Bookbuilding when no checker panel is on screen).

- [x] Phase 2, item 5: "Add field" columns in the Deal term sheets table — searchable picker of existing per-tranche fields, scrolling last column with arrows, pin to move the freeze point, layout saved per deal with the table.

- [x] Pricing and benchmark fields per tranche (23 Dec 2026): Reoffer price, Spread to benchmark / mid-swaps and their types, Benchmark security / source / maturity / coupon / price / yield, Mid-swap rate / term / term period / description are tranche-scoped (own, never copied from Tranche A; existing single values stay on Tranche A), eligible in Add field, checked per tranche, with shared deterministic entry rules and confirm-to-correct suggestions.

- [x] Deal-list checker accessibility: basic-checks wording until full tally is published; shared colour/name/tooltip from full tally; regression tests, full suite, build and browser verification.
- [x] New Deal → Deal structure: templates named by bond type (Fixed rate, Floating rate, Zero coupon) (23 Dec)
- [x] Additional New Deal templates: Fixed-to-floating, Fixed reset / callable, Step-up and Inflation-linked; retain template identity and ICMA interest classification across tranche editing and views, with no invented dates or rates.
- [x] Create New Deal as one builder: Load documents → Suggested terms (filled from documents, hover shows source and other expressions) → More terms (optional grouped terms, tranche count, issue ratings, identifiers) (23 Dec)
