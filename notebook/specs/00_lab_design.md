# Lab design language ("the instrument")

Applies to section 005 (The lab) and 006 (Solo explore). Everything else on the site keeps the
soft editorial style. These two sections should feel like a precise piece of lab equipment:
calm, technical, exact. Inspiration is modern hardware-style product design (dot-matrix
readouts, monochrome panels, one accent colour used sparingly). Do not copy any brand's logo,
glyphs or wording.

## Rules

1. Monochrome first. Cream on dark for everything. Coral is used for exactly two things:
   the control you should press next, and the donor or value currently selected.
   Cell-type colours appear only on dots.
2. Dot-matrix readouts. Every headline number in these two sections (medians, fold change,
   donor counts, step numbers) is drawn as a dot-matrix figure.
   - First choice: the open-source font "Doto" (SIL Open Font Licence), self-hosted like the
     other fonts. Confirm the licence and that an npm @fontsource package exists before using it.
   - If not available: draw digits, ".", "%", "x" and "-" from a 5x7 dot grid in SVG.
   - Dots that make up a number light up left to right over 300ms when the value changes.
3. Mono labels. Every control and readout has a small DM Mono label in capitals above it,
   e.g. "CELL TYPE", "SPLIT BY", "DONORS". No label longer than three words.
4. Hard grid. The lab stage is a 12-column grid with 1px rules at 8% cream between regions.
   Regions touch; there are no floating cards inside the stage and no rounded panels inside
   it (the stage itself keeps the site's 20px radius).
5. Segmented controls, never dropdowns. Choices are a row of equal segments; the selected
   segment is filled cream with dark text. On phones the row scrolls sideways with snap.
6. Motion means something. Things move only when data changes. Dots travel to their new
   place (never fade out and in). Durations 500 to 700ms, ease-in-out. Reduced motion: jump.
7. One instruction at a time. A single line at the top of the stage says what to do now,
   prefixed with the step number in dot-matrix, e.g. "04  Results".
8. The thread is present but quiet: a 3px cream line down the far left edge of the stage,
   with a small bead marking the current step. Nothing else decorative.
9. Sound: none. Haptics: on phones that support it, a 10ms vibration when a choice locks.
10. Every chart has a "Show as table" control and full keyboard access (arrow keys move
    between donors, Enter pins one).

## Shared parts (build once, used by 005 and 006)

- Stage: full-viewport container (100dvh minus the top bar on desktop; full height on phone)
  with the 12-column grid.
- DotMatrix(value, unit): the readout.
- Segmented(options, value, onChange): the selector.
- DonorPlot: the dot chart. Each donor is one circle with a stable key (donor id) so it can
  animate between layouts. Supports: grouped strip layout, reveal by group, colour-by,
  highlight, pin, and table view.
- DonorCard: shown when a dot is hovered, focused or tapped: donor id (D01 to D84), age band,
  sex, APOE4 carrier or not, pathology level, tau band, diagnosis. Never exact age.
- EvidenceMeter: three segments. Rule, computed on the two end groups with a two-sided
  Mann-Whitney U test:
  - either group under 5 donors: "TOO FEW DONORS", no segments lit
  - p under 0.05: "DIFFERENCE DETECTED", three lit
  - p from 0.05 to under 0.1: "SUGGESTIVE", two lit
  - otherwise: "NO CLEAR DIFFERENCE", one lit
  The p-value is shown beside the meter in dot-matrix, to two significant figures.
  0.05 is the significance level used everywhere in the lab and is stated in Methods.
- Readout strip: a row of DotMatrix figures: median of first group, median of last group,
  fold change in plain words, donors compared, and the EvidenceMeter.

## Wording rules for these sections

- Association only: "lower in donors with more pathology", never "causes" or "kills".
- A share going down does not prove cells died. Say so wherever a share is shown.
- Every number on screen comes from the data file through tokens. No number is typed into copy.
