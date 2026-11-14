# 006 Solo explore: "The console"

Read notebook/specs/00_lab_design.md first and follow it. Build 005 first; this section
reuses its Stage, DotMatrix, Segmented, DonorPlot, DonorCard, EvidenceMeter and readout strip.
Do not run extraction. Do not push. Build in the three tiers below and commit after each
tier. Stop and report after Tier 1 so it can be reviewed before Tiers 2 and 3.

## What it is

One full-screen instrument where a student asks their own question of the 84 donors. The
defining idea: the same 84 dots stay on screen the whole time and rearrange themselves as
the question changes. The student never loads a new chart; they turn dials and watch real
people regroup.

Heading: "Ask your own question". One line: "84 donors. Turn the dials and watch them move."

## Layout (desktop, 12 columns, full viewport)

- Top rule, full width: the QUESTION BAR.
- Columns 1 to 8: the DonorPlot (the main display).
- Columns 9 to 12, top to bottom: READOUTS, EVIDENCE, DONOR card, FINDINGS.
- Bottom rule, full width: TOOLS (segmented buttons) on the left, "Show as table" and
  "Save finding" on the right.
- Far left edge: the thread, with a bead that moves along it as dials are turned.
Phone: question bar (sideways scroll), plot at 55% of height, readouts in a two-column grid,
tools in a bottom bar that stays put. Donor card opens as a bottom sheet.

Remove: the three launchpad cards, the glowing orbs, the dropdown sentence builder, the
"Generate research snapshot card" button and the "For the curious" drawer in their current
form. Their jobs are covered below.

## Tier 1: the core console (must ship)

1. QUESTION BAR. Three Segmented dials, each with a mono label:
   - CELL TYPE: six segments, each with a small dot in that type's colour. Plain names from
     the data file (add cellTypes[].plain): Sst neurons, Immune cells, Myelin cells,
     Support cells, L2/3 neurons, L5 neurons. The scientific name shows in the DonorCard
     header and the table view.
   - MEASURE: only the measures that exist for the chosen cell type (its share, plus any
     genes measured in it). Unavailable measures are not shown at all.
   - SPLIT BY: Pathology level, Tau stage, Diagnosis.
   Above the dials, one sentence rebuilt live from the choices, in large text:
   "How does {measure} in {cell type} differ by {split}?"
2. DOTS THAT TRAVEL. Changing any dial moves every donor dot from its old position to its
   new one (600ms, staggered by up to 150ms left to right). Dots change colour when the
   cell type changes. A donor with no value for the new measure shrinks into a small
   "NO DATA" tray at the bottom right of the plot and returns when a value exists.
   Axis ticks and group labels cross-fade; the dots never disappear.
3. READOUTS. The shared readout strip: first-group median, last-group median, fold change
   in plain words, donors compared. Dot-matrix figures that relight on every change.
4. EVIDENCE. The shared EvidenceMeter with its three-word verdict.
5. DONOR CARD. Hover, focus or tap a dot: the card shows the donor. Click or Enter pins up
   to three donors; pinned donors keep a coral ring and a small number (1, 2, 3) and stay
   pinned through every dial change, so a student can follow one person across questions.
   A "Clear pins" link appears when any are pinned.
6. PRESETS. Under the question bar, three quiet text links: "Immune response",
   "Lost neurons", "Myelin". Each sets the three dials to a starting question. They are
   shortcuts, not cards.
7. EMPTY AND EDGE STATES. Fewer than 5 donors in an end group: the readouts for the
   comparison show "TOO FEW" in dot-matrix and the meter is unlit. Diagnosis split uses its
   real group names from the data file.
8. EXPLAIN LINE. One line under the plot, always visible, built from tokens:
   "Each dot is one donor. The middle donor in {{lastGroup}} is {{trend}} than in
   {{firstGroup}}." No "why it matters" line here: the student decides that.

## Tier 2: the tools (should ship)

TOOLS is one Segmented control; only one tool is active at a time, and "Off" is the default.

9. COLOUR BY. Options: Age band, Sex, APOE4. Recolours dots in tints with a legend. Adds a
   one-line note when a group is lopsided (over 70% one kind), as in the lab.
10. RESAMPLE. Same as the lab's tool (fixed seed, 200 resamples, five shown as quick
    flickers). Result line: "The direction held in {{held}} of 200 reshuffles." A second
    line explains in plain words: "If a pattern survives when donors are redrawn at random,
    it is less likely to rest on one or two people."
11. HIDE A GROUP. Tap a group name to fold that column away; the comparison is then between
    the first and last visible groups. Lets a student ask "what if I ignore the smallest group?"
12. FINDINGS. "Save finding" stores the current dials, the readouts and the verdict in
    localStorage (key unravel.findings, shared with the lab). The FINDINGS panel lists them
    as one-line entries ("L2/3 neurons, share, by pathology: about 20% lower, CLEAR").
    Tapping an entry restores those dials. "Export findings" downloads them as a PNG card
    and as text. This replaces the old snapshot card and feeds the essay prize page.

## Tier 3: compare two measures (build only if Tiers 1 and 2 are reviewed and approved)

13. RELATE. A tool that turns the plot into a scatter: the current measure on the y-axis and
    a second measure, chosen from a Segmented control, on the x-axis. One dot per donor,
    travelling from the strip layout into the scatter. Dots are coloured by the SPLIT BY
    groups. Readouts switch to: Spearman's rank correlation coefficient in dot-matrix, the
    number of donors with both values, and a verdict (STRONG at 0.6 or more, MODERATE at
    0.4, WEAK at 0.2, NONE below, by absolute value). One line under the plot: "Spearman's
    rank compares the order of donors on each measure. It does not show that one causes
    the other."
    Only pairs with at least 20 donors holding both values are offered.

## Details that make it feel finished

- Dial changes are instant to respond: the sentence and labels update at once, dots follow.
- The URL hash records the dials (for example #explore/l2-3-it/share/adnc) using
  replaceState, so a question can be shared or bookmarked. Loading that address restores it.
- Keyboard: 1, 2, 3 focus the three dials; left and right change a segment; T toggles table.
- Table view lists every donor's value, group and attributes, sortable by column. The plot
  hides while the table shows; pins are kept.
- The dots have a 44px invisible hit area on touch screens; the nearest dot wins.
- Performance: 84 dots, SVG, transforms only. No layout work during animation.

## Wording

- No task, no marks, no "PLACEHOLDER". Every label under three words.
- Shares are labelled "% of neurons" or "% of non-neuronal cells".
- Never the word "Braak" on screen here except in the table view column header.

## Checks (run and report each)

1. Every valid combination of the three dials renders without error (loop through all of
   them in a test and assert a plot, readouts and a verdict or "TOO FEW" appear).
2. Dot identity: across ten random dial changes, each donor id maps to the same DOM node.
3. Pins survive dial changes, table view and a page reload.
4. The address round-trips: set dials, reload, same dials.
5. Resample is deterministic.
6. At 1440x900 and 390x844: the whole console fits the viewport with no page scroll on
   desktop; no sideways page scroll on phone.
7. No element in #explore uses a dropdown (select) element.
8. Reduced motion: dots jump; resample shows only the result line.
9. Screenshots to tests/shots/explore-*.png: default state, a pinned donor, colour by APOE4,
   resample result, findings list, and (if built) relate.
