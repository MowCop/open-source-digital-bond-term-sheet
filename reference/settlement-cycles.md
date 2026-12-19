# Settlement cycles: new issues versus the secondary market

Decided by Karl M, 19 December 2026. Co-Pilot and every settlement check follow this document.
Data: `supabase/functions/_shared/settlement-cycles.ts` (the one effective-dated table; never repeat these numbers as constants elsewhere).

## 1. New issues (primary market)

- New issues are OUT of scope of the T+1 mandates.
- A new issue settles on the cycle agreed at pricing: often T+3 to T+5, or longer. In the US this is under SEC Rule 15c6-1(d).
- The agreed cycle is entered per deal (Settlement date, and "Settlement basis", for example "T+5, delivery versus payment").
- A voluntary shorter new-issue settlement is also entered per deal.
- A new-issue settlement later than T+1 is never an error and never a warning. At most it is an information item when it differs from the profile default.
- T+n in an Analytics Service profile is a default only. The service (v0.2.1) returns an info item when an entered settlement differs from that default.
- Never test a new issue against the secondary-market cycles in section 2.

## 2. Secondary market (standard settlement, effective-dated)

Use these only where a secondary trade or a secondary price is involved.

| Currency | Standard cycle | Applies to trade dates |
|---|---|---|
| USD | T+1 | from 28 May 2024 |
| EUR | T+2 | until Friday 8 October 2027 |
| EUR | T+1 | from Monday 11 October 2027 |
| GBP | T+2 | until Friday 8 October 2027 |
| GBP | T+1 | from Monday 11 October 2027 |
| CHF | T+2 | until Friday 8 October 2027 |
| CHF | T+1 | from Monday 11 October 2027 |

The EUR, GBP and CHF change is the joint UK, EU and Switzerland move to T+1.
No cycle is recorded for other currencies, or for USD trade dates before 28 May 2024: do not assume one, ask.
The Analytics Service returns the same figure as `conventions.secondary_settlement_days`.

## 3. How the DTS applies this

- Deal Checker: there is no T+n rule for new issues, whichever way the `analyticsAuthoritative` switch is set. The old "Settlement not T+1 / T+2" warning and the "standard cycles are T+2 to T+5" warning are removed for good. Settlement must still fall after the pricing date.
- Co-Pilot: answers settlement questions with the `settlementConvention` tool, which reads the table above and states the new-issue rule. It never applies the secondary cycle to a new issue.
- Settlement dates themselves (business-day counting from the pricing date) come from the Analytics Service.
