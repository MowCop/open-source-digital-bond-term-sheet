# Five pricing fields held per tranche

## What changes
Reoffer price, Spread to benchmark, Spread to mid-swaps, Benchmark security and Benchmark yield become tranche fields with the "own" scope, the same scope Issue price, Reoffer yield and Maturity date already use.

- Tranche A keeps reading and writing the main term sheet, exactly as today.
- A later tranche shows only a value recorded for that tranche. With none, it is empty.
- Standard text, XML, DLT, the Message, alert Terms and the Analytics request all read a tranche through the same projection, so they follow without their own changes. View switching is not touched.
- The five fields appear in each tranche's term sheet panel and become eligible in "Add field".

## Existing deals (your point 3)
The fallback-to-Tranche-A rule does not get in the way. It exists only for the "copied" scope (currency, pricing date and similar). The "own" scope has no fallback: a later tranche never sees Tranche A's value.

So no stored data is rewritten:
- The single value stays where it is, in the main term sheet, which is Tranche A.
- Later tranches stop showing it the moment the scope changes. Nothing is copied into them.
- A value already recorded on a later tranche (Co-Pilot's "reoffer price" command already writes per tranche) stays on that tranche.
- No database change is needed. The save rule that records status and history already handles any tranche field, and the DCM edit lists do not include these fields, so permissions stay as they are.

## Deal Checker (your point 5)
Existing checks on these fields: reoffer price out of range, spread and yield inconsistent, price / coupon / yield direction, and spread quoted over the wrong curve for the currency.

Found while reading the code: the Deal Checker bar above the term-sheet tabs runs these term checks on the main term sheet only (Tranche A). Only the Analytics checks and the phase workspace checker already run per tranche. To meet point 5, the bar will also run those four existing checks on each later tranche, with the tranche letter in the title, and open the right tranche when clicked. No new rules, and deal-wide checks are not repeated per tranche.

## Entry rules (your point 6)
One shared rule set for the five fields, used by the table cell, the tranche panel and All fields:
- Reoffer price, Benchmark yield: a plain decimal number; Reoffer price must be above zero.
- Spread to benchmark, Spread to mid-swaps: a plain decimal number in basis points, negative allowed.
- Benchmark security: text, trimmed, single spaces, at most 100 characters.
- Anything else is rejected: the field shows as invalid, the draft keeps the last valid value and Save is disabled, as with Aggregate Total.
- Obvious corrections are offered for the banker to confirm, never applied silently: `99,612` → `99.612`, `4.10%` → `4.10`, `+112bp` / `112 bps` → `112`, letter O typed for zero inside a number.
- No helper or hint text.

## Things that differ from your brief, or that you should know
1. **All fields has no tranche switcher.** It edits the main term sheet, which is Tranche A, and that stays so. The five fields there are Tranche A's values; later tranches are edited in their tranche term sheet and the table. I will not add a switcher, to keep view switching unchanged.
2. **Standard text has no Benchmark yield row today.** It prints reoffer price, re-offer spread and benchmark security. I will not add a row.
3. **DLT stays read-only for later tranches**, as now. It will show the tranche's own values.
4. **Visible side effects on existing multi-tranche deals**, all following from "do not copy":
   - Later tranches lose Tranche A's spread, benchmark and reoffer price in the Message and alert Terms until their own are entered.
   - The Analytics request for a later tranche no longer carries Tranche A's benchmark yield and spread, so its calculated fields show Pending until entered.
   - A later tranche's BDT XML export at Settled will report a missing re-offer price until one is entered.
5. **EDGAR review:** proposals for these five fields on a later tranche become reviewable per tranche (today they are only offered for the main term sheet). Nothing is accepted automatically.
6. **Send update fingerprint:** it covers the main term sheet, not later-tranche values (an existing limit, unchanged here). A later tranche's new reoffer price alone will not mark a prepared update as stale.

## Open decision
The five fields have companions that would stay deal-level: Mid-swap rate, Mid-swap term and description, Benchmark source, maturity, coupon and price, and the two spread types. Left as they are, Tranche B would show its own Spread to mid-swaps beside Tranche A's Mid-swap rate, and Analytics would price B's spread off A's mid-swap rate.

Default in this plan: exactly the five you named. Recommended instead: move the companions to the same per-tranche scope in the same change (same mechanism, same "no copy" rule). Tell me which and I will adjust before building.

## Tests
- Per-tranche storage: editing one tranche never fills another; Tranche A writes the main term sheet.
- Existing deals: a deal holding one value shows it on Tranche A only; later tranches are empty; stored data unchanged.
- Rendering per tranche in Standard text, XML and DLT.
- "Add field" eligibility for the five fields (the current test asserting Reoffer price is not eligible is replaced).
- Deal Checker: each of the four existing checks fires on the tranche that holds the bad value and not on the others.
- Entry rules: invalid input rejected and not saved; each offered correction.
- Full suite and build.
