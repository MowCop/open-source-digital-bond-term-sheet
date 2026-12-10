# edgar-intake
- Heartbeats share intake authentication and the byte limit, write only pipeline runs, and rely on serialized database retention; freshness is calculated separately from the single London schedule in edgarPipelineStatus.ts.
- Deal grouping is independent of duplicates: shared CUSIP at any stage, or shared issuer CIK + shelf + tranche maturity/coupon within 10 days, assigns one deal_group_id; blank preliminary years match with a review flag. Shared-CUSIP duplicates still need the same stage AND form.
- Store CIKs without leading zeros (cik and ciks) so matching is format-proof.
- Later-tranche values never get written to deals.deal_workspace from the admin; they go to the Deal term sheets review (src/lib/edgarTrancheReview.ts), matched by CUSIP, then maturity year + coupon type, else the user picks.
- Ignored deal groups are deleted only by prune_ignored_edgar_records on heartbeat, after tombstoning every accession in the group; tombstoned accessions are refused, while a new accession joining an ignored group is stored as ignored. The 24h window lives in handler.ts and src/lib/edgarIntakeList.ts — keep both in step.
