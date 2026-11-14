# Round 2: Part 2 "Myth busting" (section 003) and Part 3 "Deep dive" (section 004)

Build after notebook/specs/08_sitewide_round2.md. All wording is in
notebook/specs/09_copy.md: use it exactly, using the inline syntax from 08 part D.
One commit per lettered part. Do not push.

## Purpose of Part 2 (read this first)

These screens exist to prepare a student for the three investigations. They are not about
amyloid plaques and tau tangles. By the end a student should know four things: dementia is
not one disease; Alzheimer's is a physical disease of brain cells that pathologists can
grade; the brain has several kinds of cell with different jobs; and researchers do not yet
know which cells are hit first, which is why cells are studied one at a time.

## A. Layout for all four screens

1. Each screen: text on the LEFT (columns 2 to 6), graphic on the RIGHT (columns 7 to 12).
   On phones: text first, graphic under it.
2. Text column, top to bottom: a "MYTH" line (mono label, the myth in quotes, struck
   through after the screen has been visible for 1.2 seconds), the headline, a body of
   three or four sentences, then the knot button if the screen has one. Use the space: the
   body is 1.25rem with comfortable line height, at most 34em wide.
3. Graphic column: the drawing fills the column (at least 60% of the viewport height on
   desktop). Every shape that appears has a visible text label, or it is removed. No
   unlabelled decorative circles.
4. One coral "Next" pill per screen, bottom of the text column.
5. Graphics keep the interactive, moving style of the current plaque and tangle scene,
   which Giulio likes: inline SVG, animated when 60% visible, with one simple control where
   noted.

## B. The four screens

1. id "symptoms". Graphic: keep the nested idea. One large outlined ring. Its label
   "DEMENTIA: the symptoms" sits OUTSIDE the ring at the top left, joined by a short leader
   line, never on top of the ring's edge or contents. Inside: four labelled discs, each
   with its name inside or directly beside it: "Alzheimer's disease" (largest, filled in
   coral tint), "Vascular dementia", "Lewy body dementia", "Frontotemporal dementia". A
   small mono note under the ring: "Not to scale". Tapping a disc shows its one-line
   description from the copy file in a strip under the ring. Delete the three unlabelled
   circles.
2. id "cells-disease" (replaces "proteins"). Graphic: a small network of about fourteen
   neurons with links between them. Under it, a four-segment control: Not AD, Low,
   Intermediate, High. Moving along it, more links fade and more neurons dim, a few
   immune cells drift toward the damage. Mono note: "Illustration, not data". This control
   teaches the four pathology levels that every chart in the lab uses.
   Remove the plaque and tangle scenes from this screen; they move into its knot (see copy).
3. id "cells". Graphic: four labelled groups of cells, each in the colours the charts use
   and each drawn with a simple distinguishing shape: excitatory neurons (long links),
   inhibitory neurons (short blunt-ended links), immune cells (branching), support cells
   (wrapping or star-shaped). Each label is the plain name with the scientific name small
   beneath it. Tapping a group highlights it and shows its one-line job.
4. id "one-at-a-time". Graphic: keep the current blur-to-grey-and-back animation, add
   labels "Tissue ground up: one average" and "One cell at a time: each type visible", and
   a control to switch between the two views.
   Its Next pill reads "See the study" and goes to Part 3.

## C. Part 3 "Deep dive" (section 004)

1. The brain drawing must look like a brain. Replace the current outline with a clean,
   well-defined side view of the left half of the brain, drawn as line art: the outer
   outline of the cerebrum with its characteristic folds suggested by 10 to 14 smooth
   curved lines, the deep groove that separates the temporal lobe from the rest, the
   cerebellum tucked under the back with fine parallel lines, and the brainstem. Stroke
   2px cream, no fill except a soft tint on the temporal lobe. Two labels only, with
   leader lines: "Temporal lobe" and "Sample taken here" (a small marked band on the
   middle of the temporal lobe). Proportions matter more than detail: check it against a
   standard anatomical side view, and save a large crop to tests/shots/brain.png for review.
2. Add one step between the current first and second: pathologists graded each brain
   (wording in the copy file). Its drawing: the four level names as four columns with the
   real donor counts filling in. Six steps in total.
3. Keep the film panel as it is.
4. Step captions follow the copy file and use the text system (strong, terms, marker).

## Checks
1. No SVG shape in Part 2 without a text label or an aria-hidden decorative role that the
   spec names (links between neurons are fine; discs and groups must be labelled).
2. The word "amyloid", "tau", "plaque" or "tangle" appears in Part 2 only inside the knot
   on screen 2.
3. Text is left and graphic right on desktop for all four screens; nothing overlaps at
   1280x720.
4. Screenshots of each Part 2 screen (and its knot open) and each Part 3 step at 1440 and
   390, saved to tests/shots/p2-*.png and p3-*.png.
5. validate_contract.py passes; report the PLACEHOLDER count.
