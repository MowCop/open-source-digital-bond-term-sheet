# src/lib/taxonomy

- Party/rating review: partyReview.ts groups and merges rows; labels.ts holds display labels only — @parties stays one coded list (one row per party, roles combined on accept) so XML keeps codes.
- EDGAR → deal handoff: sessionStorage fast path is cleared only after proposals are in state; src/lib/edgarStored.ts re-derives them from linked records so the review is never lost. edgarGroupReview.ts merges all filings in a deal group: latest values win, earlier-only values remain, and source accessions stay attached.
