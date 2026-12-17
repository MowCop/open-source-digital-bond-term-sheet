# EDGAR intake

The external Langflow pipeline posts one extracted SEC filing per request. The app stores every filing unchanged in `public.edgar_intake_records` and assigns a shared `deal_group_id` to filings for the same deal. Master admins review **one row per deal group** under **Master Admin → EDGAR intake**. Mapping follows `edgar-bdt-crosswalk.md`, implemented in `src/lib/taxonomy/edgarCrosswalk.ts`; `src/lib/taxonomy/edgarGroupReview.ts` merges the group's mappings in the browser, so records can be re-mapped when the crosswalk changes.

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

## Pipeline heartbeat and monitoring

The pipeline posts `POST .../functions/v1/edgar-intake/v1/heartbeat` after each run, using the same `x-intake-key` and 1 MB limit as filing intake. It returns `200 { "ok": true }`. Required body:

```json
{
  "source": "edgar", "type": "heartbeat",
  "finished_at": "2026-12-10T14:34:00Z",
  "window_from": "2026-12-09T22:30:00Z", "window_to": "2026-12-10T14:00:00Z",
  "filings_listed": 100, "opened": 100, "passed": 12, "review": 0,
  "rejected": 88, "deferred": 0, "errors": 0,
  "reject_reasons": { "not_bond": 88 },
  "sent": 12, "stored": 10, "replaced": 1, "already_reviewed": 1, "failed": 0
}
```

Timestamps must include a timezone. Counts may be null (unknown), otherwise nonnegative integers; rejection reasons are an object of counts. The original JSON and all fields are stored in `public.edgar_pipeline_runs`. Only master admins can read; only the trusted service can write. Database triggers keep the latest 500 by receipt time, including concurrent submissions.

The intake panel shows a status light next to Refresh and opens the last 20 received runs with all counts and reject reasons. All displayed times use the viewer's local timezone. The single schedule constant in `src/lib/edgarPipelineStatus.ts` is **14:00 and 22:30 Europe/London**, allowing **60 minutes** per run, including British Summer Time.

- Before a run's allowance expires, the previous due run remains the freshness baseline. At exactly 15:00 / 23:30 London, a completion at or after 14:00 / 22:30 respectively is required; completion during the allowance counts.
- Green **Up to date**: the latest completion meets that baseline and deferred/errors/failed are explicitly zero.
- Amber **Partly up to date**: the latest completion meets that baseline but has deferred/errors/failed, or those completion counts are unknown. Deferred filings are shown as left for the next run.
- Red **Not up to date**: the latest completion predates the due schedule, with its local completion time and age.
- Grey **No runs yet**: no completed heartbeat exists. Loading/read failures are shown separately, not as a missing run.

This monitors the external pipeline; it does not schedule or start it. The pipeline must send the new heartbeat request after each run.

## Filing review status values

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

The files in `fixtures/` are placeholders built from the crosswalk's Test cases table. Replace them with the real payloads, keeping the file names. Tests: `src/test/edgarCrosswalk.test.ts`, `src/test/edgarIntakeGroups.test.ts`, `supabase/functions/edgar-intake/handler_test.ts` and `supabase/functions/edgar-intake/deal_group_test.ts`.

## Implementation notes

- The vendored `refreshAuto` regenerates `AdditionalIssuanceInformation` from the `ext` envelope fields. Terms with no BDT home are therefore proposed as text in `x:notes`, and `refreshAuto` mirrors them into `AdditionalIssuanceInformation`.
- Floating-rate proposals also fill the app's `x:referenceRate` and `x:floatingMargin` boxes, so the Deal Checker's floating-rate rules see them.
- Deal-wide and Tranche A proposals open in the deal's All fields review panel. Later-tranche (B+) values open in a review on the Deal term sheets tab with Accept / Ignore per value and the EDGAR quote; accepted values change the unsaved table only and are kept when the user presses Save. EDGAR tranches are matched to the deal's tranches by CUSIP, then by maturity year + coupon type; when that is missing or ambiguous the user picks the target tranche — never by position. Accepting a value records the EDGAR CUSIP on the deal tranche.

## Parties and ratings review (display only)
Bookrunner roles match book-running, book running, bookrunner and book runner, case-insensitively, with or without Manager and with Sole / Joint / Lead prefixes. A sole bookrunner, including a self-led issuer broker-dealer, maps to `JOINT_BOOKRUNNER` without a role gap; `Sole bookrunner: <name>` travels through `x:notes` into `AdditionalIssuanceInformation`. Unclear roles still require review. Create deal counts that party as a bookrunner, not the co-managers. The stored JPMorgan FWP 0001193125-26-491599 fixture verifies one bookrunner and 23 co-managers.

The parties proposal is reviewed in grouped sections — Borrower side, Syndicate (Joint bookrunners, Lead / Joint lead managers, Co-managers, …, each with a count) and Agents and other roles — with the role-list EDGAR quote (else `deal.managers`) at each header. In the Fill review panel each party row has Accept / Ignore, plus Accept section and Accept all parties; accepted rows merge into the single `@parties` list (one row per party, roles combined) and nothing is saved until Save. Roles, agencies and outlooks show display labels (Joint bookrunner, Moody's, stable); stored values and BDT XML keep the codes. Unmapped roles remain open questions.

## Handoff to the deal
sessionStorage is only the fast path (read, loaded into state, then cleared). The durable path is `src/lib/edgarStored.ts`: any deal referenced by `edgar_intake_records.deal_id` shows "Review EDGAR proposals (n)" in All fields (deal-wide + Tranche A) and on Deal term sheets (B+). It merges the whole filing group through `mapEdgarGroup`, then drops values equal to the saved state. Create / Link opens the deal on All fields (`review=edgar`) with the review panel scrolled into view.

## Ignoring from the list and 24-hour deletion
- The intake list has an **Ignore** checkbox left of Status. Ticking sets every filing in the deal group to `ignored` at once (`ignore_reason` "Ignored from list", reviewer and time recorded); unticking reinstates the group to `new`, clears the reason and adds the note "Reinstated from list <date>". Disabled for linked/update-available and duplicate groups. Ignored deal rows show dimmed with "deleted in Xh".
- Every heartbeat runs `prune_ignored_edgar_records(now − 24h)` (service role only). Once an ignored group reaches the cutoff, it writes a tombstone for **every accession in that group** to `edgar_intake_tombstones` (company, form, filing date, reason, ignored/deleted times; master admins read), clears `matched_record_id` / `duplicate_of` references, then deletes the whole group. A later filing joining an already ignored group is stored as ignored with the same reason. A clean-up failure is logged and never loses the heartbeat. The panel hides expired ignored groups straight away.
- A filing whose accession has a tombstone is refused: `200 { status: 'ignored', duplicate: true, tombstoned: true }`, nothing stored.

## Deal-group list, sorting and filters
`src/lib/edgarIntakeGroups.ts` collapses records into one row per `deal_group_id`, with the latest filing's details, the trail (for example `Prelim 8 Dec → FWP 9 Dec → 424B2 10 Dec`) and expandable accession/source links. A linked group with a later unreviewed filing shows **Update available**. An unlinked group keeps its latest unreviewed status (`new` or `in_review`) even when a later filing is a repeat, so Ignore and Mark duplicate stay available; a group made only of repeats stays `duplicate`. Ignore applies to every filing in the group. Filed sorts newest first by default (click to flip); Issuer, Form, Stage, Size and Status also sort from their headers. Deal rows are grouped Today / Yesterday / Previous 7 days / Previous 30 days / Earlier by latest filing date in the viewer's local time, with counts, and date sections collapse. Filters: All · Today · Yesterday · Last 7 days · Last 30 days · Custom range, with **Showing N deals (M filings)**. Logic: `src/lib/edgarIntakeList.ts` and `src/lib/edgarIntakeGroups.ts`; tests: `src/test/edgarIntakeList.test.ts`, `src/test/edgarIntakeGroups.test.ts`, `supabase/functions/edgar-intake/deal_group_test.ts` and `supabase/functions/edgar-intake/tombstone_test.ts`.
