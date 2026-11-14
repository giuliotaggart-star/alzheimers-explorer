# Site-wide round 2: one thread, real knots, chapter openers, guided text

From Giulio's walk-through on 14 Nov. Read all of this before coding. Build parts A to D in
order, one commit each. Do not push. Do not touch extraction or build scripts.

## A. One thread, constant, the whole way

Decision: the thread never fades. It is one solid cream line, 3px, from the L of UNRAVEL to
the footer. There is no faint, dashed, dotted, gradient or semi-transparent section of it
anywhere on the site.

1. Build ONE thread for the home view: a single SVG overlay as tall as the document, with a
   single path. Delete the separate title-screen thread tail and its 170px fade, the
   section-003 thread, the lab stage's own left line, the dotted progress rail and the
   phone's top progress line. They are all replaced by this one path.
2. Route. From inside the L's foot (as now), through the title screen's existing curve, then
   down to a left gutter line (x = max(20px, 3.5vw); 10px on phones) and down the whole page
   in that gutter. Inside the lab and explore stages it runs along the stage's left edge.
   It ends in the footer with a small loose coil.
3. Loops are rare. One loose, wide loop beside each chapter opener (part C), swinging out
   into empty space under the big title, and none elsewhere except knots (part B). Loops
   must keep 24px clear of any text or control.
4. Smoothness. The whole path is one Catmull-Rom spline through waypoints converted to
   cubic Beziers. Minimum bend radius 40px (24px on phones). Sample 400 points and assert no
   neighbouring samples change direction by more than 20 degrees; report the largest change.
5. It is always moving. A slow travelling wave runs along it the whole time (amplitude 5px
   in the gutter, 10px in loops, period 10 to 14 seconds), rebuilt from moved waypoints so
   corners cannot appear. Only animate the part within one screen of the viewport.
6. It unspools as you scroll. The drawn length follows the scroll position: the tip of the
   thread leads the bottom of the viewport by about 15% of the screen height, eased, so the
   thread appears to be pulled down the page as the student reads. Everything already drawn
   stays fully solid. Scrolling back up does not undraw it.
7. A small solid bead rides the thread at the current section. Section names are available
   to screen readers through the existing menu; the thread itself is aria-hidden.
8. Recompute waypoints on resize, font load, and whenever a section changes height
   (ResizeObserver). Reduced motion: fully drawn, still.

## B. "Unravel this" is a real knot that unties

The current version (a straight line with a circle that shrinks) is replaced.

1. Shape. An overhand knot drawn in the thread itself, about 64px across: the line curls
   round, crosses over itself, and passes through its own loop, like a loose pretzel. It is
   slightly irregular, hand-tied, not a perfect circle. At each crossing the strand that
   passes underneath is interrupted by a 6px gap in the background colour, so over and
   under read clearly.
2. Place. The knot sits on the main thread in the left gutter, level with the content it
   explains. Its label "Unravel this" sits to its right as a real button; the knot is part
   of the same button. Idle: the knot tightens and loosens very slightly (3%, 4 seconds).
3. Untying (900ms, ease in-out). The knot holds a fixed length of thread. When pressed, the
   loop does not shrink away: it opens. The crossing slides apart, the loop widens into
   slack, and that slack is paid out sideways into the page as a long, soft, rounded bight
   that runs along the left edge and under the bottom edge of the explainer panel, which
   fades in as the thread reaches it. The student must see the cord getting longer as the
   knot comes undone. Thread length between the knot's two anchor points stays constant
   within 3% through the whole animation (measure it each frame in a test and report).
4. Tying again (700ms) reverses it: the bight is drawn back and the knot re-forms.
5. Implementation note: define the knot and the bight as two waypoint sets with the same
   number of points; interpolate between them, rebuild the spline each frame, and rescale
   to hold arc length. The crossing gaps fade out by 40% of the way through.
6. One knot per screen at most. Button has aria-expanded and aria-controls; the panel is a
   labelled region. Reduced motion: the knot swaps to the open state without animation.
7. Save close-up screenshots of the knot closed, half open and open (desktop and phone) to
   tests/shots/knot-*.png.

## C. Chapter openers: big, bold section starts

Every main section begins with a full-width opener so a student always knows a new part has
started. The title screen is unchanged and has no opener.

| Section id | Kicker (mono) | Title (display face) | Line under it |
|---|---|---|---|
| poll    | PART 1 | DEMENTIA POLL    | Test your knowledge |
| pivot   | PART 2 | MYTH BUSTING     | What dementia really is |
| video   | PART 3 | DEEP DIVE        | Inside a real study |
| lab     | PART 4 | THE LAB          | Run a real investigation |
| explore | PART 5 | EXPLORE          | Ask your own question |
| further | PART 6 | TAKE IT FURTHER  | Prize, UCAS and teachers |

1. Opener layout: at least 70% of the viewport height. Kicker small in DM Mono capitals.
   Title in Bagel Fat One, cream, fitted to 88% of the content width by the same fit-to-width
   code as UNRAVEL (two-word titles may break onto two lines under 600px wide). The line
   under it is 1.5rem, muted cream. Nothing else in the opener.
2. Entering: the title's letters rise 24px and settle, 40ms apart, once. The thread makes
   its one loose loop beside the opener.
3. The old section headings ("What do you already know about dementia?", "Pick a case to
   run", "Where the data comes from", and so on) become normal sub-headings or are removed
   where the opener already says it. All wording comes from the data file (sections[]).
   Update nav labels and the menu to the new titles.
4. Section glow tints stay as they are.

## D. Guided text: colour and weight that lead the eye

Body text is currently one flat cream. Apply this system everywhere, including the lab and
explore stages (it replaces the "monochrome" rule in 00_lab_design.md for text only).

1. Body text: cream at 80% opacity equivalent (use a solid colour that passes 7:1 on --bg
   and --card; report the ratios).
2. Strong: full cream, weight 700. Used for the one phrase per sentence that carries the
   point, and for every key number in running text.
3. Key terms (anything in the glossary, first use on a screen): periwinkle text with a
   dotted underline; tap or focus shows the one-line definition.
4. Cell-type names in running text: bold, in that cell type's colour.
5. Marker highlight: at most one sentence per screen may be highlighted, as cream text on a
   coral background at 18% with 2px rounding and 0.15em padding. Use it for the sentence a
   student must not miss (for example the null-hypothesis decision in Results).
6. Step markers: where a panel has several things to do or read in order, each block starts
   with a small numbered square (dot-matrix digit, 1px coral border) and a mono label.
7. Authoring: copy in the data file marks these with a tiny inline syntax that the renderer
   converts and the checker validates: **strong**, [[term]] for glossary terms,
   {cell:sst} for a coloured cell name, ==marker==. Escape everything else. Add the syntax
   to the README and to validate_contract.py (fail on unknown terms or cell ids, and on
   more than one ==marker== per screen).
8. Coral remains the colour of the control to press next. It now also appears in marker
   highlights and step-number borders, and nowhere else.

## Checks
1. Thread: one path element for the home view; no opacity, dash or gradient on it; the
   direction-change and bend-radius assertions pass at 1440, 768 and 390 wide.
2. Scroll from top to bottom in a test: the thread's drawn length only ever increases.
3. Knot: arc length constant within 3% across the animation; screenshots saved.
4. Every main section starts with an opener; titles fit without clipping at 320, 390, 768,
   1440 and 1920 wide.
5. Text system: contrast ratios reported; checker rules pass; no screen has two markers.
6. Full-page screenshots at 1440 and 390 saved to tests/shots/round2-home-*.png.
7. List anything you could not build or test exactly as written.

## Addendum to D7: cell names
{cell:id} renders that cell type's plain name (add cellTypes[].plain to the data file):
sst "Sst neurons", l2-3-it "L2/3 neurons", l5-it "L5 neurons", microglia-pvm "microglia",
astrocyte "astrocytes", oligodendrocyte "oligodendrocytes". To show different words in the
cell's colour, write {cell:id|words}, for example {cell:sst|Inhibitory neurons}.
