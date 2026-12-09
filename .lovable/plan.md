# EDGAR intake and review queue

## Outcome
An outside pipeline posts one extracted EDGAR filing per request. The app stores it unchanged and turns it into BDT 2.0 proposals when a master admin opens it. The admin then creates a deal from it or links it to an existing deal, and accepts or ignores each proposal. Nothing is applied or saved automatically. A final pricing filing is offered as an update to the deal opened from its preliminary.

## Build order
1. Add the reference files: the crosswalk, saved verbatim as `reference/edgar-intake/edgar-bdt-crosswalk.md`; `README.md`; and the placeholder fixtures.
2. Migration: the `edgar_intake_records` table, grants and RLS.
3. Edge function `edgar-intake`: validate, deduplicate, store. Deploy and test it with curl.
4. The pure crosswalk module, with unit tests built from the fixtures.
5. The pure matching module, with unit tests.
6. The "EDGAR intake" admin view: the list and record detail, plus the Create, Link, Ignore and Duplicate actions.
7. Proposals are handed to the existing review panel. When a final updates a preliminary, a diff of the preliminary and final values is shown.
8. Documentation: AGENTS.md lines, and updates to `deal-checker-capabilities.md` only if checker rules change. None are planned.

## Migration outline
`public.edgar_intake_records` has the fields you suggested, plus three additions:
- `ciks text[]`, which the matching rule needs ("any CIK in common").
- `cusips text[]`, extracted when the record is stored so the CUSIP duplicate check can be indexed.
- `ignore_reason text`.

Other details:
- `status` is a check constraint (`new|in_review|linked|ignored|duplicate`), not an enum, so it stays easy to dump and change.
- `stage` is a check constraint (`preliminary|final`). The DTS stage (`LAUNCH`/`PRICED`/`FINAL`) is derived from form and stage when the record is reviewed, not stored.
- `unique(accession)`, with indexes on `registration_no`, `payload_hash` and a GIN index on `ciks`/`cusips`.
- `deal_id` references `deals`, `matched_record_id` references the table itself, and `reviewed_by` is a uuid.
- Grants: select/update to `authenticated`, and all to `service_role`. No anon access and no insert or delete for authenticated users.
- RLS: select and update only when `has_role(auth.uid(),'master_admin')`, the existing role, following the bank intake admin table pattern.
- A `duplicate_of uuid` column points to the original when a CUSIP or hash collides. The duplicate is still stored, so nothing is lost.

## Edge function (`supabase/functions/edgar-intake/index.ts`)
- Requests use `POST /functions/v1/edgar-intake/v1`. The function routes on the trailing `/v1` and returns 404 for any other version.
- The `x-intake-key` header is compared with `EDGAR_INTAKE_KEY` in constant time, using SHA-256 digests of both values and then a byte-wise XOR loop. A missing secret also returns 401. `verify_jwt = false` applies to this function only.
- The body limit is 1 MB, checked against Content-Length and the actual bytes read. Larger requests get a 413 response.
- The request is validated with zod (`source`, `filing.accession/form/filing_date`, `verdict.stage`, `tranches` as an array). Inner fields may be null. A failed check returns 400 with the names of the problem fields.
- `payload_hash` is the SHA-256 of `filing.document_sha256` if one is supplied, otherwise of the raw body text.
- Duplicate handling:
  - Same accession: the existing `{id,status,duplicate:true}` is returned with 200 and no write.
  - Different accession but a shared CUSIP or hash with a record that is not ignored: the record is stored with `status=duplicate` and `duplicate_of` set, and `duplicate:true` is returned.
- The payload is stored as received (jsonb). The function writes with the service role. It has no Lovable-specific dependencies, only `npm:@supabase/supabase-js` and zod.
- The crosswalk does not run here.

## Crosswalk module: placement
`src/lib/taxonomy/edgarCrosswalk.ts`. `src/lib/termsheet` is vendored and should stay a clean copy. `src/lib/taxonomy/` is already the portable BDT library and may import only from `src/lib/termsheet`.

`bdt-bridge.ts` imports UI-adjacent code (fieldStatus), so the module will take paths straight from `FIELDS`/`E` in `src/lib/termsheet/fields.js` and look each one up by path. This is a small deviation from "paths via bdt-bridge", made to keep the module pure. A test asserts that every target path exists in `FIELDS` and every code exists in its `E` list.

It exports:
- `EDGAR_CROSSWALK_VERSION`
- `mapEdgarRecord(payload) -> { stage, deal: Proposal[], tranches: Proposal[][], noHome: Item[], gaps: Gap[], openQuestions: Item[] }`

Each proposal carries `path`, `value`, `label`, `quote | null`, `kind: 'quote'|'default'|'derived'` and `flag?`. Codes are produced only from the crosswalk code maps. Anything unmapped becomes an open question rather than a proposal.

Where it runs: in the browser, when a record is opened. `crosswalk_version` is written to the record when it is reviewed or linked, so records can be re-mapped later. This matches your preference.

## Matching module
`src/lib/taxonomy/edgarMatch.ts`, pure. It takes a final record and the candidate preliminaries. It applies the four crosswalk conditions:
- A shared CIK.
- The same registration number.
- The same maturity year and coupon type on at least one tranche. A blank year matches but is flagged.
- The final filed between 0 and 10 calendar days after the preliminary.

Ignored records are excluded. It returns every candidate and never links on its own.

## Review UI
- **List:** `src/components/admin/EdgarIntakeQueue.tsx`, a new MasterAdminPage tab beside Bank Intake. Records are newest first, with columns for issuer, form, stage, tranches, currency/size, filing date and status, plus a "Possible match" badge.
- **Detail:** `EdgarIntakeRecord.tsx` shows:
  - The filing details, with an external EDGAR link.
  - Warnings at the top: payload checks, crosswalk gaps and the stage label.
  - Proposals grouped as deal-wide, Tranche A, B and so on. Each shows the BDT label, the value, and either the quote or a "default" badge.
  - A "Not in BDT" section listing the terms with no BDT home and where each will go.
- **Create deal:** goes through `newDeal.ts` (`canCreateNewDeal`, issuer and bookrunners from the proposals). The tranche structure is seeded through `dealWorkspace.ts`. The deal then opens on All fields with the proposals queued in the existing review panel, the same flow as `documentIntake.ts`. Nothing is accepted.
- **Link to existing:** you pick a deal, and its Fill review panel opens with the proposals. When a final is linked to a deal that already has values, `buildDiffRows`/`FieldDiffDialog` shows each preliminary value next to its final value.
- **Documentation entry:** a `@docs` row (form + " (EDGAR accession)", URL, filing date) is added as a proposal in the unsaved term sheet. No file is downloaded. `deal_documents` is not used, because it requires a storage path and cannot simply hold a URL.
- **Proposal routing:** Tranche A and deal-wide fields go to `bdt_state`; tranches B and later go to `deal_workspace` values through `trancheFields` scopes. This needs a small extension so the review panel accepts tranche-targeted proposals.

## Tests
- Placeholder fixtures in `reference/edgar-intake/fixtures/`: bmo-prelim-424b2, bmo-fwp, toyota-fwp, equinix-prelim-424b5, equinix-fwp and bad-cusip.
- Crosswalk tests check the expected values in the Test cases table. They include:
  - Toyota raising the MTN agent gap with no guessed role code, and the New York flag.
  - Equinix producing a `LONG` first coupon.
  - BMO producing the sole-bookrunner flag.
- Matching tests: BMO and Equinix match; Toyota has no candidate and is offered Create deal; a blank year matches with a flag; an ignored record is excluded; two candidates are both returned.
- Edge function Deno tests: 401 for a missing or wrong key, 400 for a bad shape, 413 for an oversized body, and no second record when the same payload is sent again.
- A bad CUSIP check digit is stored and then flagged through the existing `unifiedChecks` once proposals are applied in a test state.
- The BDT XML built after accepting all proposals for each fixture validates against the XSD with the existing validation.

## Stage mapping (user correction, overrides the crosswalk's stage table)
- Preliminary 424B2/424B3/424B5 maps to LAUNCH.
- FWP pricing term sheet maps to PRICED.
- Final 424B2/424B5 pricing supplement maps to PRICED, not FINAL. It is filed before settlement.
- FINAL ("Settled") is never set from an EDGAR filing. It stays a stage the user sets after the settlement date.
- The crosswalk reference copy is saved with this table corrected and a dated note on the change. Tests assert that no fixture ever yields FINAL.

## Conflicts and differences found
- **Stage display names:** the app's display names are used. EDGAR never produces FINAL (see the stage mapping section).
- **Paths via bdt-bridge:** the pure module reads `fields.js` directly, as explained above.
- **The crosswalk prevails on the stage move:** matching "moves the stage LAUNCH → PRICED". This will be a proposed stage change that a person accepts, never automatic.
- **Duplicate hashes:** the brief hashes the payload when there is no document hash. The crosswalk says to deduplicate on CUSIP first, then on the document hash. I will follow the crosswalk's order and treat a payload hash match only as an exact resend.
- **`principal_amount`, "final stage only":** on a preliminary the amount is shown as an open question, not a proposal.
- **Bank intake:** kept separate, with no conflict.
- **Memory "no external messaging in this instance":** unaffected, since this feature only receives data.

## What I need from you
- Set `EDGAR_INTAKE_KEY` in Cloud secrets once the function is deployed. I will give you the URL then.
- The real payloads, to replace the placeholder fixtures.
- Optional: decisions on the nine gaps. Until then they stay flagged.
