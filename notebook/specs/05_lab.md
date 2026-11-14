# 005 The lab: three investigations, each run as a real study

This file replaces any earlier version of the 005 instructions. If you already started
building 005 from an earlier version, keep the shared parts (Stage, DotMatrix, Segmented,
DonorPlot, DonorCard, EvidenceMeter, readout strip) and rebuild the steps as below.

Read first: notebook/specs/00_lab_design.md (design language), notebook/specs/05_lab_copy.md
(all wording), notebook/build_report.md (the real results).
Do not run extraction. Do not push. Commit after each lettered part (A to H) with a clear
message. If anything here conflicts with the copy file, stop and ask.

## The idea

Each investigation follows the structure of a published scientific paper, in five steps:

  01 INTRODUCTION   what is known, and the gap
  02 AIMS           the aim, the null hypothesis, and the student's own hypothesis
  03 METHODS        who was studied, what was measured, how it is compared
  04 RESULTS        the data, the test, the verdict on the hypothesis
  05 DISCUSSION     what it means, its limits, how it compares with the published study

The student commits to a hypothesis before seeing any data, and the data then supports it
or does not. At the end the site assembles what they did into a short abstract they can keep.
An A-level student should finish one investigation in four to six minutes.

## A. Scope and data

1. Exactly three investigations, in this order: sst, microglia, layers (id "layers" now
   covers L2/3 IT only). Delete the myelin and resilience entries from caseStudies and
   remove the "More" button. Myelin stays in Solo explore.
2. Views:
   - sst: Sst share of neurons, by pathology level (adnc).
   - microglia: primary view TREM2 in microglia-PVM by adnc; secondary view APOE in
     microglia-PVM by adnc. The hypothesis is about TREM2 only.
   - layers: L2/3 IT share of neurons, by adnc.
3. Contract: replace each case's brief / predict / takeaway / explain / curious with the
   structure in the copy file: intro{background, known, gap}, aims{aim, h0, question,
   h1{up, same, down}}, methods{participants, tissue, measure, analysis, check{question,
   options, correct, right, wrong}}, results{look, shows, exploratory?}, discussion{claim
   {parts}, limits{options[], correct[]}, published, publishedUrl, next}, abstract{background,
   aim, result{...}, conclusion{...}}. Update validate_contract.py to require every field
   and to fail on any digit typed in these strings outside a token (allowed: "L2/3",
   "TREM2", "0.05", "200").
4. Lab heading: "Run a real investigation". Intro line: "Three questions. Real donors. You
   set the hypothesis, then the data answers."

## B. Picker and stage

5. Picker: three equal cards in one row (stacked on phone). Each has a dot-matrix number
   (01, 02, 03), the plain title, the one-line question, and a small dot in that cell
   type's colour. A finished investigation shows a small cream tick and its verdict word.
6. Choosing one opens the Stage (full viewport) and scrolls it into view. The picker
   collapses to a slim bar at the top of the stage: three numbered segments to switch
   investigation, and on the right the five step names as a progress rule
   (INTRODUCTION, AIMS, METHODS, RESULTS, DISCUSSION). Completed steps can be clicked to go
   back; later steps cannot be skipped to.
7. Desktop layout (12 columns): columns 1 to 7 are the visual panel (diagram in steps 01 to
   03, DonorPlot in 04 and 05). Columns 8 to 12 are the reading panel: the step number and
   name in dot-matrix, the step content, then the single coral pill at the bottom.
   Phone: step name, visual (50% of height), content, pill fixed at the bottom.
8. Exactly one coral pill is visible at any time. "Back" is a quiet text link. Reading
   panel text is at most 60 characters wide, 1.125rem, generous line height.
9. Progress and choices for each investigation are saved in localStorage
   (unravel.lab.<id>) so a refresh or a return visit resumes at the same step.

## C. Step 01 INTRODUCTION

10. Visual panel: a simple hand-drawn SVG of the cell type in context, in its own colour on
    the monochrome grid, animated once (about 2 seconds), then still:
    - sst: a small network of neurons where two Sst cells send short "stop" links to others
    - microglia: branching immune cells among neurons, branches gently extending
    - layers: a slice of cortex in layers, upper-layer neurons sending long links sideways
    Keep them schematic and accurate; no brains with faces, no decoration.
11. Reading panel, three short labelled paragraphs from intro: "BACKGROUND", "WHAT IS
    KNOWN", "THE GAP". Glossary terms (already in the data file) are underlined with a
    dotted line and open a one-line definition on tap or focus.
12. Pill: "Set the aim".

## D. Step 02 AIMS

13. Visual panel: the DonorPlot frame with its axis, group names and donor counts, but no
    dots; each column shows a faint dotted outline where donors will appear.
14. Reading panel:
    - "AIM": aims.aim.
    - "NULL HYPOTHESIS": aims.h0, with a one-line explainer: "The starting assumption that
      there is no difference. The data has to give us a reason to drop it."
    - "YOUR HYPOTHESIS": aims.question, answered with a Segmented control: "Higher",
      "No difference", "Lower". On choosing, the matching sentence from aims.h1 appears
      as the student's hypothesis, and a dashed arrow (up, flat or down) draws across the
      empty plot from the first group to the last.
    - Choosing "No difference" adds one line: "You are predicting the null hypothesis."
15. The choice locks when the pill is pressed and cannot be changed afterwards (the
    Results step shows why: a hypothesis set after seeing data is not a test).
16. Pill: "Lock my hypothesis". Disabled look until a choice is made; pressing it early
    shows "Choose a hypothesis first" inline.

## E. Step 03 METHODS

17. Visual panel: a four-part horizontal pipeline that builds left to right as the student
    reads, drawn in the monochrome grid style: DONORS (rows of small figures, counted into
    their groups) > TISSUE (one small block) > NUCLEI (the block becomes many dots, the
    case's cell type picked out in colour) > ONE VALUE PER DONOR (the coloured dots collapse
    to a single dot that lands in the empty plot). Group counts are real, from the data.
18. Reading panel: four short labelled paragraphs from methods: "PARTICIPANTS", "TISSUE",
    "MEASURE", "ANALYSIS". Each appears as its part of the pipeline draws.
19. A methods check, one question from methods.check: "In this study, what counts as one
    data point?" with two options ("One cell" / "One donor"). The right answer and a wrong
    answer each give one line of feedback. The student must answer to continue; a wrong
    answer can be corrected.
20. Pill: "Run the analysis".

## F. Step 04 RESULTS

21. Reveal. Donors drop into place one group at a time, left to right (about 600ms per
    group). Then each median line draws. Then the readout strip lights up in order: median
    of first group, median of last group, fold change in plain words, donors compared,
    p-value, EvidenceMeter. The student's dashed hypothesis arrow stays; a solid arrow for
    the observed direction draws beside it.
22. Under the plot: results.look and results.shows.
23. The verdict, in the reading panel, built from the test result and the locked hypothesis.
    Use exactly these rules and the wording in the copy file's "Verdict wording" section:
    - p under 0.05, observed direction matches the hypothesis: "supported"
    - p under 0.05, hypothesis was the other direction: "contradicted"
    - p under 0.05, hypothesis was "No difference": "difference found"
    - p 0.05 or more, hypothesis was a direction: "not supported"
      (add the "trend" sentence when p is under 0.1)
    - p 0.05 or more, hypothesis was "No difference": "consistent, not proven"
    The first line always states the decision on the null hypothesis in words:
    "Reject the null hypothesis" or "Cannot reject the null hypothesis".
24. Hover, focus or tap a dot for its DonorCard. Tap or Enter pins a donor (coral ring);
    pins persist into step 05.
25. Check the result. A Segmented control labelled "CHECK" with: None, Age band, Sex, APOE4,
    Resample.
    - Age band / Sex / APOE4 recolour the dots in two or three tints with a legend, and show
      a small table of how many donors of each kind sit in each group. If a group is over
      70% one kind, show the lopsided line from the copy file.
    - Resample redraws donors at random, with replacement, inside each end group, 200 times
      with a fixed seed. Show five resamples as quick flickers, then the line from the copy
      file with {{held}} filled in.
    The pill is available without using CHECK, but a muted line invites it:
    "Good researchers try to break their own result."
26. Investigation 02 only: after the TREM2 verdict, the pill reads "Look at a second gene".
    The same donor dots travel to their APOE positions and the readouts relight. This view
    is labelled "EXPLORATORY RESULT" and shows results.exploratory, which explains that it
    was not part of the hypothesis. Then the pill reads "Discuss".
27. Pill: "Discuss" (or as in 26).

## G. Step 05 DISCUSSION

28. Visual panel: the finished plot stays, with pins and the two arrows.
29. Reading panel, in this order:
    - "YOUR CONCLUSION": the claim sentence with its blanks as inline Segmented choices
      (discussion.claim). One line of feedback per blank.
    - "LIMITATIONS": discussion.limits.options as four tappable statements. The student
      selects the ones that apply to this study; pressing "Check" marks each as applies or
      does not apply with its one-line reason. No score.
    - "THE PUBLISHED STUDY": discussion.published with a link (publishedUrl), and the
      standing line: "This is a simplified teaching analysis. The published study used
      more advanced statistics on the same donors."
    - "NEXT QUESTION": discussion.next, a text link that opens Solo explore with the dials
      preset for that follow-up.
30. Abstract. Below the discussion, a panel titled "YOUR ABSTRACT" assembles four sentences
    from the abstract templates in the copy file, using the student's hypothesis, the real
    numbers and the verdict. It is plain text, selectable, with two quiet links:
    "Copy" and "Save to my findings" (localStorage key unravel.findings, shared with Solo
    explore and the essay prize page). One muted line beneath: "Every research paper
    starts with a summary like this. You just wrote one."
31. Pill: "Next investigation" (after the third: "Ask your own question", to #explore).

## H. Checks (run every one and report pass or fail with evidence)

1. Three investigations only; no "More"; no myelin or resilience in caseStudies.
2. For every step of every investigation at 1440x900 and 390x844: exactly one coral pill
   is visible; no sideways scroll; the visual panel is at least 45% of the stage height.
3. The hypothesis cannot be changed after it is locked, including after a reload.
4. Verdict logic: unit-test all five rules with synthetic inputs, then record the real
   verdict for each investigation under each of the three possible hypotheses (nine rows).
   Print that table.
5. Donor dots keep the same DOM node from step 04 through step 05 and through the APOE view.
6. Resample gives the same {{held}} on two page loads.
7. No typed digits in caseStudies strings outside tokens (checker rule from A3).
8. The abstract for each investigation reads as four correct sentences under each of the
   three hypotheses: print all nine and check each number against notebook/build_report.md.
9. Keyboard only: complete investigation 01 from picker to abstract without a mouse.
   Focus is always visible; arrow keys move between donors; Enter pins.
10. Reduced motion: nothing travels or draws; every step shows its final state.
11. The site still passes validate_contract.py with meta.PLACEHOLDER true, and the count of
    PLACEHOLDER strings has gone down; report the new count and where the rest are.
12. Screenshots saved to tests/shots/: lab-picker, then lab-01-intro, lab-01-aims,
    lab-01-methods, lab-01-results, lab-01-check-resample, lab-01-discussion,
    lab-01-abstract, lab-02-exploratory, each at 1440 and 390 wide.

When finished, list anything you could not build or test exactly as written.
