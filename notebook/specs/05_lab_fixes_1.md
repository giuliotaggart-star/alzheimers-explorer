# 005 Lab: review fixes, round 1 (from the screenshots in tests/shots/, 14 Nov)

The build is good. These are refinements. Wording changes are already in
notebook/specs/05_lab_copy.md (regenerate the data with notebook/lab_copy_to_data.py).
Do not push. One commit per numbered group. Re-take the screenshots at the end.

## 1. Numbers must read correctly (highest priority)
- In the dot-matrix figures the decimal point reads as a comma ("6,1", "0,082"). Every
  decimal must show an unmistakable point on the baseline. If Doto's full stop is the
  cause, draw the point as a single square dot yourself, or raise the weight; check
  "6.1", "3.9", "0.082", "0.0073", "47.2" at both sizes and zoom a crop to confirm.
- The unit ("%", "counts per million") sits beside the figure in DM Mono at a readable
  size (at least 12px), not as a tiny subscript.
- Readout labels, from the copy file: "MEDIAN NOT AD", "MEDIAN HIGH", "CHANGE",
  "DONORS COMPARED", "EVIDENCE". The fold-change figure gets the label "CHANGE".

## 2. Take the arrows off the data
- Remove the dashed prediction arrow and the solid observed arrow from inside the plot;
  they cross the dots, clutter the chart, and their slope implies a size that was never
  predicted.
- Replace them with a compact indicator in the top-left of the visual panel, above the
  plot: two small glyph boxes side by side with mono labels "YOU PREDICTED" and
  "OBSERVED", each holding one arrow glyph (up-right, flat, or down-right). In step 02
  only the first box is filled; the second fills in step 04 after the medians draw.
  When they match, both boxes get a cream border; when they differ, no extra styling.

## 3. Dots
- Dots use the investigation's cell-type colour (the design file allows colour on dots
  only). Median lines stay cream.
- Radius: 5px on desktop, 3.5px under 480px wide, with 85% opacity so overlaps show.
  Keep the 44px touch target and nearest-dot selection.
- In the Introduction drawings, the featured cells use the same cell-type colour.

## 4. Methods step
- The pipeline is too small and floats in an empty panel. Scale it to fill the visual
  panel's width and about 60% of its height.
- Move the methods check ("what counts as one data point?") out of the reading panel and
  into the visual panel, directly under the pipeline, so it is never cut off by the
  footer. It appears after the fourth pipeline part has drawn.
- Nothing in any reading panel may be clipped by the footer. Where content is taller than
  the panel, the panel scrolls and shows a 24px fade at its bottom edge while more content
  is below. Check all five steps at 1440x900, 1280x720 and 390x844.

## 5. Small things
- Results verdict: remove the "Locked. A hypothesis chosen after seeing the data..." line
  from the verdict block. It belongs in step 02 only.
- While the lab stage is in view, hide the site's dotted progress rail on the far left.
  The stage's own thread is the only progress line there.
- Delete the three leftover PLACEHOLDER strings from the old simulation wording in lab.*.
- Limit marks use "APPLIES" / "DOES NOT APPLY" from the copy file; the donor card header
  reads "DONOR D07" (label from the copy file, then the id).
- Phone: the progress rule scrolls so the current step is fully visible and centred.

## Checks
1. Zoomed crops of every dot-matrix figure in investigation 01 results at 1440 and 390
   wide, saved as tests/shots/lab-digits-*.png. Each decimal point is clearly a point.
2. No arrow elements inside the plot area in any step.
3. No reading-panel content hidden behind the footer at the three sizes above.
4. All part H checks still pass. Report the PLACEHOLDER count.
5. New screenshots replace the old ones in tests/shots/.
