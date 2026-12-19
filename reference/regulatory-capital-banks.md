# Regulatory capital checks for bank issues (CRR / PRA Rulebook)

Decided by Karl M, 19 December 2026. Analytics Service contract 1.4.0 (service v0.5.0). Co-Pilot follows this note.

## What is checked

Bank capital and eligible-liabilities bonds in the Financials segment. The tests are done by the IssuePort Analytics Service, never in the app or by Co-Pilot.

### Additional Tier 1: CRR Article 52
- Perpetual.
- No incentive to redeem.
- No call before 5 years, except regulatory or tax events with permission.
- CET1 write-down/conversion trigger at least 5.125%.

### Tier 2: CRR Articles 63 and 64
- Original maturity at least 5 years.
- No incentive to redeem.
- No call before 5 years.
- Amortisation over the final 5 years (Article 64).

### Eligible liabilities (MREL, including senior non-preferred): CRR Articles 72b and 72c
- No incentive to redeem.
- Not redeemable by holders.
- Calls only with resolution authority permission.
- Residual maturity at least 1 year.

## What these checks are

- They are eligibility flags only. The tier is the issuer's and supervisor's decision.
- Items the service cannot test are confirmed from the documents by the deal team, never by Co-Pilot.
- Item statuses may be pass, fail, confirm (for example an AT1 trigger not stated) or info (for example Tier 2 amortisation over the final 5 years).

## UK rules

UK rules are in the PRA Rulebook Own Funds (CRR) Part, with further CRR restatement and Basel 3.1 effective 1 January 2027.

## Not in scope

- Insurer Restricted Tier 1.
- Legacy grandfathering.
- TLAC specifics.
No rules exist for these; do not state or infer any.

## In the DTS

- One picker on each Financials tranche selects regime and intended tier, grouped under Insurers and Banks. Bank choices are CRR / PRA Rulebook: AT1, Tier 2 and Eligible liabilities.
- AT1 alone shows the CET1 trigger input, sent as `trigger_cet1_pct`.
- Perpetual reuses the BDT Maturity type `PERPETUAL`. The request sends `perpetual: true`, omits `maturity_date`, and sends `regulatory_capital.first_call_date` when recorded; the service requires it and prices to first call.
- `regulatory_capital` is sent only when regime and tier are both set. Results use the same block as insurer capital, including the confirm-from-documents checkboxes stored with who and when.
