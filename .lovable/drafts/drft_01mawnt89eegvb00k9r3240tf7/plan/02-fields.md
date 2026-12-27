## 3. Fields in Add field

Paths are shortened: `I/` = `IssuanceDataGroup/Issuance/`, `PR/` = `IssuanceDataGroup/Product/`. "Tranche" means its own value, never filled from Tranche A. "Deal" means one value for all.

| Field | Path | Scope | Input | Allowed values |
|---|---|---|---|---|
| Final Maturity | `PR/Maturity/MaturityDate` (already offered as Maturity date) | Tranche | Date | Valid date |
| First Call Date | `x:firstCallDate` | Tranche (today copied from A) | Date | Valid date |
| Moody's | `@ratings`, agency `MOODYS` | Deal | Select | Aaa, Aa1 … C, NR |
| S&P | `@ratings`, agency `SNPG` | Deal | Select | AAA, AA+ … D, NR |
| Fitch | `@ratings`, agency `FITCH` | Deal | Select | AAA, AA+ … D, NR |
| Settle | `x:settlementBasis` | Deal | Text | T+0 to T+99; "t + 5" offers "Use T+5" |
| Listing | `I/Listing/ListingVenue/Market` | Deal | Select | London, Luxembourg, Euronext Dublin / Amsterdam / Paris / Brussels, Frankfurt, Borsa Italiana, SIX Swiss, Vienna, SGX, Hong Kong, Nasdaq Dubai, International Stock Exchange, Not listed |
| Governing Law | `I/GoverningLaw/CountryCode` | Deal | Select | GB English, US New York, FR, DE, CH, LU, NL, IE, IT, ES, SA, AE, HK, SG, JP |
| Denoms: specified | `I/SpecifiedDenomination/Value` (already offered) | Tranche (today copied from A) | Number | Above 0; "100k" offers "Use 100000", "1m" offers "Use 1000000" |
| Denoms: minimum | `I/MinimumDenomination/Value` | Tranche | Number | Same rule |
| Denoms: integral multiple | `I/IntegralMultiples/Value` | Tranche | Number | Same rule |
| Seniority | `PR/StatusOfNote/Seniority` | Tranche | Select | Senior, Super senior, Mezzanine, Junior |
| Subordinated | `PR/StatusOfNote/Subordinated` | Tranche | Yes/No | Yes = SUBORDINATED, No = UNSUBORDINATED |
| Registration | `I/SellingRestrictions/` + `REGS/RegSCode`, `RULE144A`, `SEC_Registered` | Tranche (Reg S today copied from A) | Select | Reg S only Cat 1/2/3; 144A/Reg S Cat 1/2/3; 144A only; SEC registered |
| Bearer | `PR/InitialFormOfNote/LegalTitleFormOfNote` | Deal | Select | Yes: bearer. No: registered, dematerialised, book entry, collective debt registered claim |
| DLT | `PR/DLTBondIndicator` | Deal | Yes/No | true, false |
| Benchmark | `I/Benchmark/Ticker/Ticker` (already offered as Benchmark security) | Tranche | Text | Up to 100 characters |
| Benchmark rate | `I/Benchmark/Price/Yield/Value` (already offered as Benchmark yield) | Tranche | Number | Existing yield rule |
| Bookrunners | `@parties`, bookrunner and manager roles | Deal | List editor | Name, active/passive, Global Coordinator; at least one must remain |

Every field can also be blank. A recorded value outside a list stays visible and is not changed until someone edits it. The four fields already offered keep their current headings, and searching for your wording finds them.

### Not a straight match in BDT

- **Rank (Pari Passu / Force Majeure): not added.** BDT has no value for either. Pari passu is wording in the status clause; force majeure is a subscription agreement termination event, not a ranking.
- **First Call Date** has no single BDT field. BDT only has a repeatable list of redemption dates, which this app does not use, so I keep the app's existing first call field.
- **Settle** has no BDT path either and uses the app's existing Settlement basis field. A new issue longer than T+1 is never flagged. Changing it also updates the settlement assumption in Analytics.
- **Reg S needs a category,** so the choices include Cat 1, 2 or 3 rather than guessing one. An incomplete existing combination is shown as recorded.
- **Bearer "No"** has to say which other form applies.
- **Listing:** New York is not in the BDT venue list. It stays a market code (XNYS) in All fields.
- **Governing Law:** BDT stores a country code, so New York law is stored as US.
- **Ratings** are one list per deal in this app. A senior and a Tier 2 tranche on the same deal cannot hold different ratings yet; that would be separate work.

### Editing a whole-deal field

- The same value shows on every row. Editing any row changes the one deal value, and all rows update as you type.
- These fields sit under "Whole deal" in Add field and carry a small "Deal" tag in the heading. Focusing one cell outlines that field on every row. Screen readers hear "Governing Law, whole deal".
- Bookrunners opens a small editor from the cell. Existing names, LEIs and exact roles are kept unless that bookrunner is edited.
- People who cannot edit a field today see it read-only here too.

## Existing values that Tranche A currently supplies

First Call Date, denominations and registration currently show Tranche A's value on later tranches until someone overrides it. Your rule is no copying, so these become separate.

To avoid blanking existing deals, a one-time step writes the value each later tranche shows today into that tranche. Nothing visible changes, and the tranches are independent afterwards. New tranches start blank for these fields.

It runs in this draft first and reaches your app only if you accept the draft. Update text already prepared but unsent on affected deals may need regenerating.
