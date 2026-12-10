# edgar-intake
- Heartbeats share intake authentication and the byte limit, write only pipeline runs, and rely on serialized database retention; freshness is calculated separately from the single London schedule in edgarPipelineStatus.ts.
- Shared-CUSIP duplicates need the same stage AND form; a preliminary and its final share the CUSIP and must stay 'new' so matching works.
- Store CIKs without leading zeros (cik and ciks) so matching is format-proof.
- Later-tranche values never get written to deals.deal_workspace from the admin; they go to the Deal term sheets review (src/lib/edgarTrancheReview.ts), matched by CUSIP, then maturity year + coupon type, else the user picks.
- Ignored records are deleted only by prune_ignored_edgar_records on heartbeat, after a tombstone; tombstoned accessions are refused. The 24h window lives in handler.ts and src/lib/edgarIntakeList.ts — keep both in step.
