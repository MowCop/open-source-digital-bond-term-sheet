# Phase 2, item 1: Deal Checker traffic light in the top bar

## What you get
A pill button in the top bar, right of Co-Pilot, showing one lit dot (red, amber or green) and the label "Deal Checker". It reads the counts the existing DEAL TERMS checker chip has already produced for the deal in focus and opens that checker when clicked. It never runs a checker of its own.

```text
[ Co-Pilot ]  |  [ (o)          ]
                 [ (o)  Deal Checker ]
                 [ (o)          ]
   1px divider     44px pill, one dot lit, no count text
```

## Behaviour
- Red when the chip shows any fail; otherwise amber when it shows any warn; otherwise green. Ignored and dismissed warnings are left out, exactly as in the chip's own counts.
- No numbers on screen. The detail is in the screen-reader label: "Deal Checker: 1 fail, 16 warnings", "Deal Checker: 3 warnings", "Deal Checker: all clear".
- Hidden when no deal is in focus, and until the chip has produced counts for that deal. Counts are cleared when the deal is closed, so an old result is never shown.
- Updates whenever the chip's counts change, including after the chip's refresh button.
- Click expands the existing checker panel for that deal and scrolls it into view. It only ever opens; it does not collapse an open panel.
- Shown on every deal step because it sits in the top bar.

## What I found that affects the plan
1. An open deal has two checker panels, not one. The DEAL TERMS chip works from the live, unsaved term sheet. A second panel appears on the Documents and Sales blasts steps once the deal is past set-up, working from the saved terms. Their counts can differ while there are unsaved edits. The light will follow the DEAL TERMS chip only, as you specified. To tell the two apart reliably, the DEAL TERMS chip needs one marker where it is placed on the deal page. That is a one-attribute change in a third file (`src/pages/DealsPage.tsx`), outside the two files you named. Nothing else in that file changes.
2. The DEAL TERMS chip is only on screen on the Bookbuilding step. On the other two steps it keeps running but is not shown. So a click from those steps needs a rule:
   - Past set-up: the second panel is on screen there, so the click opens that one.
   - During set-up: no checker panel is on screen on Documents or Sales blasts. Within your rules (no change to the deal steps), the click expands the DEAL TERMS chip, which is then already open when you go to Bookbuilding, but nothing visibly moves at the moment of the click.

## Decision for you
For the set-up case above, choose one:
- A (planned, stays inside your rules): the click expands the chip without switching step.
- B: the click also switches to the Bookbuilding step so the opened checker is seen at once. This needs one small addition in `src/components/DealPhaseWorkspace.tsx`, which your rules currently exclude.

Approving the plan as written means A.

## Not changed
Checker rules, how checks are computed, what is fetched, permissions, refresh behaviour, the chip's look and position, the Co-Pilot's 120-check share, deal steps, the three-step strip, sub-tab bar, Send update, tranche table and all data writes. No database change.
