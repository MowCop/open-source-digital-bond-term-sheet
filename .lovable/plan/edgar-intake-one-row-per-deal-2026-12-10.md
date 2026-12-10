# EDGAR intake: one row per deal

- Add a shared deal-group identifier and matching flags to intake records. Group new filings by CUSIP, or by issuer/shelf, tranche maturity and coupon within ten days; inherit ignored status and preserve every filing. Backfill existing groups, including the two JPMorgan filings.
- Collapse the admin queue to one row per group, with the latest filing details, a filing trail, expandable source links, group-wide Ignore and “Showing N deals (M filings)”.
- Merge crosswalk proposals across the group: latest filing wins, earlier-only values remain, and every value retains its source accession and quote. Create/Link updates every filing in the group; a later filing on a linked group shows “Update available”.
- Extend 24-hour ignored cleanup and tombstones to whole groups, including refusing later filings only when their own accession was deleted while storing later same-group filings as ignored.
- Add endpoint and browser tests for FWP/final, preliminary/FWP/final, different maturities on one shelf, linked-group updates, earlier-only proposals and group cleanup. Update the EDGAR README/crosswalk reference, run all application and endpoint tests, deploy the intake function, and verify the signed-in panel.
