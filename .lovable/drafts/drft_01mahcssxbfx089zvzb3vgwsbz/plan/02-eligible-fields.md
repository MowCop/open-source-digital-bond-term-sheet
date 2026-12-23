# Proposed eligible fields

Rule: a field is eligible when it already exists in the term-sheet dictionary and is already held per tranche (the tranche panel's "own" or "copied from A" fields). Labels come from the dictionary; nothing is free text.

Pricing
- Issue price
- Reoffer yield
- Spread set (the final spread)
- Price talk
- Yield talk
- Tranche size indication
- Net proceeds
- Indication of yield (zero coupon only)

Coupon and dates
- Coupon (fixed only)
- Coupon frequency (fixed only)
- First coupon date (fixed only)
- Maturity date
- Pricing date
- Settlement date
- Day count fraction
- Final redemption percentage

Floating rate (floating only)
- Reference rate
- Reference rate term
- Reference rate term period
- Spread
- Spread type
- Floating interest frequency
- First floating interest date
- Reset date
- Minimum rate of interest
- Maximum rate of interest

Other
- Series identifier
- Specified denomination
- Issuance type
- Regulation S category
- TEFRA
- Use of proceeds

Left out, with the reason
- Currency, amount and rate type: already columns.
- IPT and Guidance: already the IPT/Spread Guidance column.
- Seniority, Subordination, Security, Preference, Regulatory capital label: set together by the Seniority choice in the tranche panel and the capital picker; a lone cell could break that set.
- Regime, CET1 trigger, first call and first incentive dates: edited in the Analytics panel only.
- Use of proceeds description, Business day centres, Reference rate source, Determination method, Coupon payable day/month, Initial physical form, Business day convention, Eurosystem eligibility: long text or set-up detail that does not suit a narrow cell (can be added on request).
- Deal-wide fields (governing law, listing, clearing and so on): one value for the whole deal, so not a per-tranche column.

## Open decisions (defaults used unless you say otherwise)
1. Reoffer price, Spread to benchmark, Spread to mid-swaps, Benchmark security and Benchmark yield are in the dictionary but are not held per tranche today: later tranches carry Tranche A's value in View and XML. Default: leave them out of this item, so exports do not change. Making them per tranche is a separate change to existing behaviour; say if you want it, as "Issue/Reoffer price" in your note suggests you may.
2. Spread set also appears in the existing IPT/Spread Guidance cell once recorded. Default: offer it as a column; both cells edit the same entry and stay in step.
3. Who may change the column layout: default is anyone who may edit the table (including DCM), with Save. Say if only syndicate admins should.
