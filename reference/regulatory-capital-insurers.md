# Regulatory capital checks for insurer issues (Solvency II / Solvency UK)

Decided by Karl M, 19 December 2026. Analytics Service contract 1.3.0 (service v0.4.0). Co-Pilot follows this note.

## What is checked

Insurer capital bonds in the Financials segment. The tests are done by the IssuePort Analytics Service, never in the app or by Co-Pilot.

### Tier 2: Delegated Regulation (EU) 2015/35, Article 73
- Original maturity at least 10 years.
- First call not before 5 years from issue.
- Incentives to redeem (first step-up) not before 10 years.

### Tier 3: Delegated Regulation (EU) 2015/35, Article 77
- Original maturity at least 5 years.
- Maturity = first redemption opportunity.

## What these checks are

- They are eligibility flags only. The tier is the issuer's and the supervisor's decision.
- Items the service cannot test are confirmed from the documents by the deal team: subordination, supervisory approval for redemption, deferral on SCR breach, no encumbrance, permitted early redemption.

## Rule changes

- EU: Directive (EU) 2025/2 and Delegated Regulation (EU) 2026/269 apply from 30 January 2027.
- UK: the rules are in the PRA Rulebook (Own Funds Part), with amendments in force from 31 December 2026.

## Not in scope

- Restricted Tier 1.
- Bank capital and MREL: AT1, bank Tier 2, senior non-preferred.
No rules exist for these; do not state or infer any.

## In the DTS

- Inputs on a Financials deal: Regulatory regime (EU Solvency II / UK Solvency), intended tier (the BDT Regulatory capital label: Tier 2 or Tier 3), First call date, First incentive-to-redeem date.
- Sent to the service as `regulatory_capital: { regime, tier, first_call_date, first_incentive_date }`, only when the regime and the tier are both set.
- The service returns `regulatory_capital` with `reference` (rule citation), `automatic` items (pass/fail on original maturity, first call and incentive dates), `confirm_from_documents` and a note. Failed items also arrive as amber checks with ids `regcap_*`; passes as info.
- The tranche's Analytics panel shows the rule reference, each automatic item with its status, and the confirm-from-documents list as checkboxes the deal team ticks, stored with the deal with who and when.
