# EDGAR intake

The external Langflow pipeline posts one extracted SEC filing per request. The app stores it unchanged in `public.edgar_intake_records`. Master admins review it under **Master Admin → EDGAR intake**. Mapping follows `edgar-bdt-crosswalk.md`, implemented in `src/lib/taxonomy/edgarCrosswalk.ts`. It runs in the browser when a record is opened, so records can be re-mapped when the crosswalk changes.

## Endpoint

```
POST https://<project-ref>.supabase.co/functions/v1/edgar-intake/v1
Header: x-intake-key: <EDGAR_INTAKE_KEY>
Content-Type: application/json
```

- The function is `supabase/functions/edgar-intake/`. It is a standard Supabase edge function with `verify_jwt = false`, because the caller is a pipeline. The key is checked in code with a constant-time comparison.
- Body limit: 1 MB.
- Responses:
  - `201 { id, status, duplicate }` when a new accession is stored.
  - `200 { id, status: 'new', duplicate: false, replaced: true }` when the same accession is re-extracted while its record is still `new`. The existing row's payload, payload hash, CUSIPs, CIKs, extractor version and receipt time are replaced; no second row is created.
  - `200 { id, status, duplicate: true }` when the same accession is resent but its record is `in_review`, `linked`, `ignored` or `duplicate`. The existing row is returned unchanged.
  - `400 { error, fields[] }` when the payload has the wrong shape.
  - `401` when the key is missing or wrong.
  - `404` for any version other than `v1`.
  - `413` when the body is too large.
- A different accession is stored with `status = duplicate` and `duplicate_of` set when it has the same document hash, or shares a CUSIP with an earlier record of the same stage AND the same form. A final (FWP or 424B) sharing a CUSIP with its preliminary stays `new`; the review screen shows "Same CUSIP as <preliminary accession>" as a strong match hint.
- CIKs are stored without leading zeros (`cik` and `ciks`), whatever format the pipeline sends.

The payload follows the example in the build brief. Required keys are `source: "edgar"`, `filing.accession`, `filing.form`, `filing.filing_date` (YYYY-MM-DD), `verdict.stage` (`preliminary|final`) and `tranches[]`. Every field inside `deal` and `tranches` may be null.

## Status values

| Status | Meaning |
| --- | --- |
| `new` | Received and not yet reviewed |
| `in_review` | Being reviewed |
| `linked` | A deal was created from the record, or it was linked to an existing deal (`deal_id`) |
| `ignored` | Set aside, with `ignore_reason`. Ignored records are never match candidates |
| `duplicate` | The same document as another record (`duplicate_of`), or marked as a duplicate by a person |

## Stages

- A preliminary 424B2, 424B3 or 424B5 maps to **LAUNCH**.
- An FWP or a final 424B2/424B5 maps to **PRICED**.
- EDGAR never sets FINAL. The app displays FINAL as "Settled", while the crosswalk calls it "Final terms".

## Rotating `EDGAR_INTAKE_KEY`

1. Create a new random value, for example with `openssl rand -hex 32`.
2. Update `EDGAR_INTAKE_KEY` in Cloud → Secrets.
3. Put the same value in the Langflow pipeline's `x-intake-key` header.

Requests with the old key get a 401 as soon as the secret changes, so update both together.

## Fixtures

The files in `fixtures/` are placeholders built from the crosswalk's Test cases table. Replace them with the real payloads, keeping the file names. Tests: `src/test/edgarCrosswalk.test.ts` and `supabase/functions/edgar-intake/handler_test.ts`.

## Implementation notes

- The vendored `refreshAuto` regenerates `AdditionalIssuanceInformation` from the `ext` envelope fields. Terms with no BDT home are therefore proposed as text in `x:notes`, and `refreshAuto` mirrors them into `AdditionalIssuanceInformation`.
- Floating-rate proposals also fill the app's `x:referenceRate` and `x:floatingMargin` boxes, so the Deal Checker's floating-rate rules see them.
- Deal-wide and Tranche A proposals open in the deal's All fields review panel. Later-tranche (B+) values open in a review on the Deal term sheets tab with Accept / Ignore per value and the EDGAR quote; accepted values change the unsaved table only and are kept when the user presses Save. EDGAR tranches are matched to the deal's tranches by CUSIP, then by maturity year + coupon type; when that is missing or ambiguous the user picks the target tranche — never by position. Accepting a value records the EDGAR CUSIP on the deal tranche.

## Parties and ratings review (display only)
The parties proposal is reviewed in grouped sections — Borrower side, Syndicate (Joint bookrunners, Lead / Joint lead managers, Co-managers, …, each with a count) and Agents and other roles — with the role-list EDGAR quote (else `deal.managers`) at each header. In the Fill review panel each party row has Accept / Ignore, plus Accept section and Accept all parties; accepted rows merge into the single `@parties` list (one row per party, roles combined) and nothing is saved until Save. Roles, agencies and outlooks show display labels (Joint bookrunner, Moody's, stable); stored values and BDT XML keep the codes. Unmapped roles remain open questions.

## Handoff to the deal
sessionStorage is only the fast path (read, loaded into state, then cleared). The durable path is `src/lib/edgarStored.ts`: any deal referenced by `edgar_intake_records.deal_id` shows "Review EDGAR proposals (n)" in All fields (deal-wide + Tranche A) and on Deal term sheets (B+), re-running the crosswalk on the stored payload minus values equal to the saved state. Create / Link opens the deal on All fields (`review=edgar`) with the review panel scrolled into view.
