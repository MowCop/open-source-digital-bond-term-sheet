# edgar-intake
- Shared-CUSIP duplicates need the same stage AND form; a preliminary and its final share the CUSIP and must stay 'new' so matching works.
- Store CIKs without leading zeros (cik and ciks) so matching is format-proof.
- Later-tranche values never get written to deals.deal_workspace from the admin; they go to the Deal term sheets review (src/lib/edgarTrancheReview.ts), matched by CUSIP, then maturity year + coupon type, else the user picks.
