# Technical details

## BDT paths
| Field | Path |
|---|---|
| Reoffer price | `IssuanceDataGroup/Issuance/ReofferPrice/Value` |
| Spread to benchmark | `IssuanceDataGroup/Issuance/ReofferSpreadToBenchmark/Value` |
| Spread to mid-swaps | `IssuanceDataGroup/Issuance/ReofferSpreadtoMidSwapRate/Value` |
| Benchmark security | `IssuanceDataGroup/Issuance/Benchmark/Ticker/Ticker` |
| Benchmark yield | `IssuanceDataGroup/Issuance/Benchmark/Price/Yield/Value` |

## Mechanism
- `trancheFields.ts`: five new rows with `scope: 'own'`, no rate restriction. `scopeOf` then makes `trancheBdtState` drop Tranche A's value and metadata for later tranches and apply `tranche.values[path]`, with field status under `tranche:<id>:<path>`.
- `trancheColumns.ts`: add the five paths to `ALLOWED` under Pricing; `editCell` / `readCell` need no change.
- Consumers that already read `trancheBdtState` and need no edit: `termSheetView` (Standard text), `BdtXmlPanel` and `TermSheetDlt` overrides, `msgFormat`, `newIssueAlerts`, `useTrancheAnalytics`, `edgarTrancheReview` (`reviewable` follows `scopeOf`).
- No Drizzle migration; `record_dts_field_status` iterates every key in `tranche.values`.

## Files
Changed
- `src/lib/trancheFields.ts`
- `src/lib/trancheColumns.ts`
- `src/components/termsheet/UnifiedDealChecker.tsx` — per-tranche run of the four existing rules, tranche label and navigation
- `src/lib/bdt-bridge.ts` — small helper selecting those rule ids for a later tranche
- `src/components/termsheet/DealTermSheets.tsx`, `TranchePanel.tsx`, `TermSheetFill.tsx` — use the shared entry rule, block Save while invalid, show the offered correction
- `src/test/trancheColumns.test.ts`, `src/lib/trancheFields.test.ts`, `src/lib/trancheState.test.ts`, `src/test/termSheetView.test.ts`, `src/test/msgFormat.test.ts`
- `reference/deal-checker-capabilities.md`, `roadmap.md`, `src/lib/AGENTS.md` (one line: these five are tranche-scoped)

New
- `src/lib/pricingEntry.ts` — pure validation and suggestions (modelled on `aggregateAmount.ts`)
- `src/components/termsheet/PricingEntryField.tsx` — input with the confirm-correction control (modelled on `AggregateAmountField`)
- `src/test/pricingEntry.test.ts`
- `src/test/tranchePricingFields.test.ts` — storage, existing-deal behaviour, XML / DLT / Standard text per tranche, checker per tranche

Not changed: view tabs and tranche switcher, save and send paths, Co-Pilot commands, database.

## Optional ideas
- Reject invalid values for these paths in the database save rule as well, so Co-Pilot commands and EDGAR acceptance cannot bypass the entry rules.
- Cover later-tranche values in the Send update fingerprint.
