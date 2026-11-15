# Unravel

A free site for UK A-level Biology students. It starts from a question about dementia, takes them through a six-statement poll, a short explanation of how dementia and Alzheimer's disease differ, five guided simulations on donor-level brain-cell data, and their own question to explore, then points to an optional essay prize.

> **Status: real data, unfinished prose.** The donors, series and units in `data/seaad-mtg.json` now come from the public SEA-AD middle temporal gyrus files (see `meta.provenance` and `notebook/build_report.md`). Text marked `PLACEHOLDER` is still waiting for a subject expert, and the explain lines wait for the real results. There is no banner. Instead: (1) the footer carries `footer.buildNote` while `meta.PLACEHOLDER` is true; (2) open any page with `#check` on the end of the address (for example `index.html#check`) and every piece of text still saying `PLACEHOLDER` is outlined, with a count in the corner; (3) the checker keeps warning. **Do not send the link to students until `meta.PLACEHOLDER` is gone from the data file, and run the checker before every push.**

## The journey

The home page is one continuous, dark page: a title screen, the poll, four screens on what dementia is, the data, then the lab. Each full-height section has one heading, one visual and one coral button. Their order, names, glow colours and numbers come from `sections` in the data file; remove one and the rest renumber themselves, and its deep link goes too.

**The thread.** One solid 3px cream line runs the whole home page, from the L of UNRAVEL to a small coil in the footer. It is a single SVG path in an overlay (`#homethread`), built from waypoints as one Catmull-Rom spline. It runs down a left gutter (along the lab stage's left edge while a stage is open), makes one loose loop beside each chapter opener, drifts on a slow wave near the viewport, and draws itself out as you scroll: its tip leads the bottom of the screen by about 15% and never goes back. There is no separate rail, progress line or per-section thread. Reduced motion shows it fully drawn and still. On the four "what dementia is" screens, "Unravel this" is an overhand knot tied in the thread itself (three crossings, a 6px gap in each under strand); the knot and its label are one button. Pressing it unties the knot in 900ms: the same length of thread is paid out as a bight down the left edge of the explainer panel and under its bottom edge, and the panel fades in as the thread reaches it. Pressing again ties it back up (700ms).

| # | Address | Job |
|---|---|---|
| 001 | `#question` | The title screen: UNRAVEL, one sentence (`hero.tagline`), one button, one glow |
| 002 | `#poll` | `poll.heading`, then the six statements one at a time (an answer moves on after 400ms), a "See how I did" pill, then the score with a plain reason for each (`poll.items[].why`) |
| 003 | `#pivot` | What dementia is: four full-height screens from `insights[]` (headline, two-line body, one hand-drawn graphic, one Next pill), a thread down the left that draws on with each Next, and a knot to unravel on three of them. The id stays `#pivot` so old links work |
| 004 | `#video` | Where the data comes from: a five-step drawn explainer (`dataSteps[]`) on the left two-thirds, a decorative looping film on the right third (below on a phone) |
| 005 | `#lab` | Three investigations (sst, microglia, layers), each a five-step study: introduction, aims, methods, results, discussion. The student commits to a hypothesis before seeing data, the verdict follows from the test, and a short abstract is assembled at the end. Wording comes from `notebook/specs/05_lab_copy.md` via `notebook/lab_copy_to_data.py` |
| 006 | `#explore` | Working solo: launchpads, the "Show me how … changes across … in …" sentence, cell-type orbs, a snapshot card |
| 007 | `#further` | The prize, then the three side pages as tiles |

The other pages: `#prize`, `#ucas`, `#teachers`.

**Chapter openers.** Every main section starts with a full-width opener: a mono kicker, the part title in the display face fitted to 88% of the content width (the same fit-to-width code as UNRAVEL), and one line under it. Their wording is `sections[].kicker`, `.title` and `.line`. The openers also name the parts in the Sections menu in the top bar.

**Guided text.** Body text is `--body` (cream at 80% over the card: 10.1:1 on the page, 9.1:1 on a card). Colour and weight lead the eye, and copy in the data file marks that with a tiny inline syntax the renderer turns into elements and the checker validates:

| Write | You get |
|---|---|
| `**words**` | strong: full cream, weight 700. Use it for the one phrase per sentence that carries the point, and for every key number in running text |
| `[[Braak stage]]` | a key term: periwinkle with a dotted underline, which opens a one-line definition on tap or focus. Only the first use on a screen is marked; the term must be in `glossary` |
| `{cell:sst}` | that cell type's plain name (`cellTypes[].plain`) in bold, in its own colour. `{cell:sst\|Inhibitory neurons}` shows different words in the same colour |
| `==words==` | the marker highlight: cream on coral at 18%. At most one sentence per screen, for the sentence a student must not miss |

Everything else is literal text. Where a panel has several things to read in order, each block starts with a small numbered square (a dot-matrix digit in a 1px coral box) and a mono label. Coral is the colour of the control to press next, and now also marker highlights and step-number boxes, and nothing else.

**Language split.** The name, hero, poll and pivot say *dementia*. From the pivot on, *Alzheimer's* is the disease in the data. The only place the lab says *dementia* is the cognitive-status labels. The checker enforces it.

**Look (Build Spec v5).** Dark only. Eight colour tokens in `assets/app.css` (`--bg`, `--card`, `--cream`, `--muted`, `--coral`, `--peri`, `--rose`, `--line`), plus `--lilac` and `--sand` for the fifth and sixth cell types. Colour arrives as glow in the page background only, never inside a card. Three faces, all self-hosted: Bagel Fat One (title, section titles, big numbers), Plus Jakarta Sans (body), DM Mono (labels). One card style, used everywhere (flat `--card` fill, 20px radius, 1px border at 8% cream, 28px padding; no glow or gradient inside; label, then heading, then body, then at most one action; never a card inside a card). A choice card shows selection with a 2px cream border. Headline figures are plain text, not cards. Other components: orb, chip, pill button, row of equal choice cards.

Every chart is one dot per donor (a circle for every donor, coloured from periwinkle to coral along the groups), with the median and interquartile box and a zero-based axis. Directly under each chart are three lines from the data file: what you are looking at, what it shows, why it matters (`explain.look`, `explain.shows`, `explain.matters`). Beside it, a card says in plain words how the last group's median compares with the first's ("about 1.4 times higher"), once both groups have at least 5 donors. Cohen's d, the Mann–Whitney U, p-values, group sizes and method notes live only in the closed "For the curious" drawer, which is the only fold on the site.

## Everything is in one file

Every sentence, number, unit, colour and address is read from `data/seaad-mtg.json`. To finish or change the site you edit that file; you do not touch the code. Leave a field out and its part of the page disappears; leave a whole section out (`prize`, say) and its link disappears.

Sentences can quote live values with tokens such as `{{medianFirst}}`. `{{donorTotal}}` and `{{cellsTotal}}` give the bare number, so the sentence names what is counted ("{{donorTotal}} people…"). A mistyped token shows on the page, highlighted. Every number needs a unit: if one is missing the page prints `[unit missing]`.

After every edit:

```
python3 notebook/validate_contract.py data/seaad-mtg.json
```

The checker also runs the v5 writing rules: sentences of 20 words or fewer, at most 45 words of body text on screen per section, gene names out of headings and buttons, science words explained at first use (from `glossary`), no exclamation marks or emoji. It prints failures as `writing:` lines for a person to fix; they never fail the run, because the fix is a rewording.

### The data section

Section 004 is a five-step drawn explainer (`dataSteps[]`: a caption and a description of the drawing for each step) beside a decorative film. One drawing morphs from step to step, and the dots made in step 3 are the same dots in steps 4 and 5. Numbers in captions come from `meta` (`{{donorTotal}}`, `{{cellsTotal}}`). The Next pill becomes `video.finalLabel` on step 5 and scrolls to the lab.

The film is `assets/video/data-journey.mp4`: muted, looping, no captions, no controls but a small pause button, and hidden from screen readers (it is decoration). Run `tools/prepare-video.sh` to make the poster and shrink the file if it is over 6 MB. While the file is missing the panel is not shown, the explainer takes the full width, and `#check` reports it. The film is never precached by the service worker; only its poster is.

### Browser checks

```
node tests/acceptance.js
```

Runs the 18 v5 acceptance checks except Lighthouse at 390, 820 and 1440 px (needs Playwright with Chromium; ffmpeg for the film checks, which use a generated test clip). It prints a contrast table at the end.

### The data the lab needs

| Key | What it holds |
|---|---|
| `donors[]` | One record per donor: `id`, plus whatever the groupings and confounders use (`adnc`, `braak`, `cognitive`, `age` as a band (65–77, 78–89, 90+), `sex`, `apoe4`). No names, no dates of birth, no exact ages |
| `groupings[]` | What donors can be split across: `key` (a donor field), `label`, `plainLabel`, `order` |
| `confounders[]` | What step 3 can stratify by: `key`, `label`, optional `bins` for numeric fields (age is stored as bands, so it needs none) |
| `cellTypes[]`, `metrics[]` | Labels, A-level labels, colours; each metric has a `unit` and `decimals` |
| `series[]` | The numbers: `{metric, cellType, values}` where `values` lines up one to one with `donors` |
| `caseStudies[]` | The five simulations: which series, which grouping, the prediction question, the takeaway passage, `explain` (three lines) and `curious` (p-value, method notes) |
| `glossary[]` | `{term, plain}` for every science word a Year 12 student would not know |
| `dataSteps[]` | The five explainer steps: `caption`, `alt` (what the drawing shows) |
| `video` | The decorative film: `src`, `poster`, `heading`, `nextLabel`, `finalLabel`, `footnote`, pause and play labels |

## What is left to fill in

- [ ] `poll.items[].why`: verify the six drafted reasons before shipping
- [ ] download the film to `assets/video/data-journey.mp4` and run `tools/prepare-video.sh`
- [ ] v5: `hero.tagline` (or approve the default)
- [ ] v5: `explain.look/shows/matters` for each case study and `explore.explain.matters`, from the real results; `curious.pValue` and notes
- [ ] fill `glossary`; fix the `writing:` lines the checker prints
- [ ] v5: look at the title on a phone. If Bagel Fat One feels too childish, switch to Lilita One (the only change is the font file and the first `@font-face` in `assets/app.css`)
- [ ] `pivot.body` (your two sentences); `pivot.handoff`; `sections[].name`; `further.doors[].line`; `further.prize.bodyAfterWork`
- [ ] `insights[]`: verify the four insights' wording, and the six one-line cell-type descriptions in insight 3's knot (drafted from the table's own words)
- [ ] Launchpad blurbs
- [ ] `caseStudies[]`: each brief, each takeaway passage, model claim and limitation. These state findings, so they wait for real data
- [ ] `prize`: who can enter, deadline, judging, privacy line; confirm the draft rubric
- [ ] `ucas.founder`: your note
- [ ] `teachers.code[3]`: how a teacher asks for their class results
- [ ] `config`: `essayFormUrl`, `teacherFormUrl`, `teacherPackUrl`, `essayDeadline`, and `pollEndpoint` if you want class results collected
- [ ] `LICENCE`: paste in the full CC BY-NC 4.0 text
- [ ] Remove `meta.PLACEHOLDER` last (it also removes the footer build note)

Sentences already written for you to read through: `poll`, `insights`, `lab.cheats`, `terms`, `prize` (rules, prompts, rubric), `ucas` (everything but the founder's note), `teachers`.

## Privacy: what this site does and does not do

- **No sign-up, no cookies, no tracking, no outside requests.** Fonts and all code are in this repo.
- **Saved on the student's device only:** their poll result and their essay draft, each with a "clear" button.
- **Poll collection is off by default.** If you set `config.pollEndpoint` to an `https://` address, each submission sends the six answers, the class code, the time and the score to it. No name, no email. The wording under the Submit button changes to say so.
- **Forms that take names or emails are links out**, not embedded: the essay entry and the teacher-pack request. Each says what it asks for before the button. Until its address is set, the button is switched off with a note.
- The essay form will collect names and emails from students, most under 18. That is personal data under UK GDPR and it is the organiser's responsibility: ask for as little as possible, say who sees it and for how long, and check the ICO's guidance on children's data. This note is not legal advice.

## Run it locally

```
python3 -m http.server 8000
```

Then open http://localhost:8000. Opening `index.html` straight from the folder will not work. Add `#check` to the address to see what is still unwritten.

## Publish on GitHub Pages

1. Push this folder to a GitHub repository.
2. Repository → Settings → Pages → Source: "Deploy from a branch" → `main`, folder `/ (root)` → Save.
3. The site appears at `https://<your-username>.github.io/<repo-name>/` after a minute or two.

No build step. The service worker is network-first: with a connection, students always get the newest files; offline, they get the last copy.

## Files

```
index.html                     the page shell
assets/app.css                 styles
assets/app.js                  all behaviour; no dependencies; no subject content
assets/fonts/                  Bagel Fat One, Plus Jakarta Sans, DM Mono (SIL Open Font License); no outside fonts
assets/video/                  the data film and its poster (add them; see above)
data/seaad-mtg.json            everything the site says and shows
notebook/                      outline of the analysis, and the data checker
sw.js                          offline support
tests/acceptance.js            browser checks for Build Spec v5
tools/prepare-video.sh         poster and web encode for the film
```

`app.js` is one file with one function per view and per block, each taking the data and returning DOM. That keeps it runnable with no build and makes a later move to React a function-by-function port.

## Credits and licence

Data: Seattle Alzheimer's Disease Brain Cell Atlas (SEA-AD), Allen Institute for Brain Science; Gabitto et al. (2024), Nature Neuroscience. Used under the Allen Institute Terms of Use for non-commercial purposes.

Site and teaching materials: CC BY-NC 4.0, see `LICENCE`. Fonts: SIL Open Font License 1.1, see `assets/fonts/`.
