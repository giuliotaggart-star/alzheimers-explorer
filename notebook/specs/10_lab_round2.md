# Lab round 2: lighter Methods, clearer Results, guided reading

Build after 08 and 09. Wording changes are at the end of this file; add them to
notebook/specs/05_lab_copy.md under a "ROUND 2" heading (they replace methods.participants,
methods.tissue, methods.analysis and each methods.measure) and regenerate with
notebook/lab_copy_to_data.py. One commit per lettered part. Do not push.

## A. Methods: short, and not a repeat of Part 3

Part 3 has already shown where the data comes from, so Methods must not show that pipeline
again. Remove the donors > tissue > nuclei > one-value pipeline from the lab.

1. Reading panel: at most 70 words in total, in three blocks with step markers:
   1 WHO, 2 WHAT WE MEASURE, 3 HOW WE COMPARE. Then a quiet link, "Where did this data come
   from?", which scrolls back to Part 3.
2. Visual panel: three large tiles side by side (stacked on phones), each a small animated
   demonstration of one statistical idea, drawn on the grid, about 8 seconds, replayable
   on tap:
   - "ONE DOT = ONE DONOR": many small cells gather into a single dot, which takes its
     place on a small axis.
   - "MEDIAN": seven dots line up in order of height; the middle one lights up and a line
     is drawn through it.
   - "MANN-WHITNEY U TEST": two small groups of dots are ranked together in one column;
     when one group's dots sit mostly lower, a readout shows "p < 0.05"; when they are
     mixed, it shows "p > 0.05". It alternates between the two cases.
   Each tile has its one-line caption from the copy below.
3. The methods check question stays, under the tiles.

## B. Results: the left side is only the chart

1. Visual panel: the plot and nothing else, filling the panel: axis, groups, dots, medians,
   "Show as table". Move the two caption lines, the readout strip and the
   predicted/observed indicator out of it.
2. Reading panel, in this fixed order, each block with a step marker and mono label:
   1 READ THE CHART: results.look (one line) and the predicted/observed indicator.
   2 THE NUMBERS: the readouts as a two-by-two grid (median first group, median last
     group, change, donors compared), then the evidence meter with the p-value.
   3 THE VERDICT: the null-hypothesis decision as the screen's one ==marker== sentence,
     then the sentence about the student's hypothesis.
   4 TRY TO BREAK IT: the CHECK control and its result.
   Blocks 2 to 4 appear one after another as the reveal animation reaches them, so the
   student's eye is led down the panel. All four remain visible afterwards.
3. Phones: plot first (50% of height), then the four blocks in the same order.

## C. Apply the text system from 08 part D throughout the lab

Introduction, Aims, Methods, Results and Discussion copy all use **strong**, [[terms]],
{cell:id} and one ==marker== per step. The round 2 copy below already carries the marks for
Methods; add marks to the other steps' existing wording following these rules, without
changing any words: bold the single key phrase in each sentence that has one; mark glossary
terms on first use per step; colour the investigation's cell-type name; in Aims the marker
goes on the student's hypothesis sentence; in Discussion on the claim sentence. Show me the
marked-up copy as a diff before generating the data.

## Checks
1. Methods reading panel is 70 words or fewer for each investigation (count and report).
2. No element of the old pipeline remains in the lab.
3. In Results the visual panel contains only the plot and its table toggle.
4. All part H checks from 05_lab.md still pass.
5. Screenshots of Methods and Results for all three investigations at 1440 and 390, saved
   to tests/shots/lab2-*.png.

## ROUND 2 COPY (Methods)

methods.who (shared): **{{donorTotal}} donors**, sorted into four groups by [[pathology level]].
methods.how (shared): Each donor counts **once**. We compare the [[median]] in
{{firstGroup}} with the median in {{lastGroup}}, and ==call a difference significant if p is
below 0.05.==
methods.what
  sst: The share of each donor's neurons that are {cell:sst}.
  microglia: How active the gene **TREM2** is in each donor's {cell:microglia-pvm}.
  layers: The share of each donor's neurons that are {cell:l2-3-it}.
tile captions:
  ONE DOT = ONE DONOR: Thousands of cells from one person become one value.
  MEDIAN: Line the donors up. The median is the one in the middle.
  MANN-WHITNEY U TEST: Rank everyone together. If one group sits lower, p is small.
link: Where did this data come from?
glossary additions:
  median: The middle value when all values are lined up in order.
  p-value: How likely a difference this big would be if there were really no difference.
