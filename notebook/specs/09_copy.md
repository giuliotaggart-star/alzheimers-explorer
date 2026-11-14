# Copy for Part 2 "Myth busting" and Part 3 "Deep dive" (drafts, 14 Nov)

Status: DRAFT for Giulio's review. [verify] lines go in notebook/accuracy_register.md as
"unverified" and the mark is removed from on-screen text.
Inline syntax: **strong**, [[glossary term]], {cell:id}, ==marker== (one per screen).
Add any missing glossary entries from the "Glossary additions" list at the end.

================================ PART 2 ================================

## Screen 1   id: symptoms
myth: "Dementia and Alzheimer's are the same thing."
headline: Dementia is not one disease.
body: [[Dementia]] is the name for a set of **symptoms**: memory loss, confusion and trouble
with everyday tasks, getting worse over time. It is not a disease in itself. ==Several
different brain diseases cause dementia.== **Alzheimer's disease** is the most common of them.
graphic labels: DEMENTIA: the symptoms | Alzheimer's disease | Vascular dementia |
Lewy body dementia | Frontotemporal dementia | Not to scale
disc lines (shown on tap):
  Alzheimer's disease: The most common cause. The one this site looks at.
  Vascular dementia: Caused by reduced blood flow to the brain.
  Lewy body dementia: Linked to protein deposits called Lewy bodies inside neurons.
  Frontotemporal dementia: Damage starts in the front and side regions of the brain.
knot: none on this screen (the discs do the job).

## Screen 2   id: cells-disease
myth: "Dementia is just part of getting old."
headline: Alzheimer's is a physical disease of brain cells.
body: Your brain works because billions of [[neurons]] pass signals to each other. In
Alzheimer's disease, neurons slowly **stop working, lose their connections and die**. The
damage begins long before any symptoms show. [verify] ==Pathologists can see this damage
under a microscope and grade it==, from **Not AD** to **High**. That grade is called the
[[pathology level]].
control labels: Not AD | Low | Intermediate | High
note: Illustration, not data
knot.title: What do pathologists actually see?
knot.body: Clumps of two proteins that should not be there, called amyloid and tau. The more
clumps, and the further they have spread, the higher the pathology level. Every chart in
the lab sorts donors by this grade.
knot.scenes: reuse the existing plaque scene then the tangle scene, captions:
  Amyloid builds up in the gaps between neurons.
  Tau builds up inside neurons.

## Screen 3   id: cells
myth: "The brain is made of one kind of cell."
headline: The brain is not one kind of cell.
body: Neurons get the attention, but they are only part of the picture, and they are not
all alike. {cell:l2-3-it|Excitatory neurons} **pass signals on**. {cell:sst|Inhibitory neurons} **calm signals
down**. {cell:microglia-pvm|Microglia} are the brain's **immune cells** and clear up damage. Support cells
feed neurons and insulate their wiring. ==A disease can hit one type hard and leave its
neighbour untouched.==
group labels (plain name / scientific name / job shown on tap):
  Excitatory neurons / L2/3 IT, L5 IT / Pass signals on, and link brain areas together.
  Inhibitory neurons / Sst / Switch other neurons off, keeping activity balanced.
  Immune cells / Microglia / Patrol the brain and clear up debris.
  Support cells / Astrocytes, oligodendrocytes / Feed neurons and insulate their wiring.
knot.title: Why does this matter?
knot.body: If you only measure the brain as a whole, a big loss in one small group of cells
can vanish into the average. You will meet three of these cell types again in the lab.

## Screen 4   id: one-at-a-time
myth: "Scientists already know exactly how Alzheimer's damages the brain."
headline: Nobody knows yet which cells go first.
body: Which cells are damaged **first**? Do immune cells **protect** the brain or make
things worse? These are open questions that researchers are working on now. To answer
them, they had to stop grinding tissue into one average. ==They started reading cells one
at a time.== This is called [[single-cell sequencing]].
graphic labels: Tissue ground up: one average | One cell at a time: each type visible
control labels: Averaged | One at a time
next pill: See the study

================================ PART 3 ================================

heading under the opener: Where the data comes from
steps (six):
1. **{{donorTotal}} people** donated their brains to research after they died.
2. Pathologists graded each brain's [[pathology level]]: **Not AD, Low, Intermediate or High**.
3. Scientists took a small piece from one region, the [[middle temporal gyrus]].
4. They separated the tissue into single cell [[nuclei]].
5. For each nucleus, they counted the [[mRNA]] messages: which genes were switched on.
6. ==Add up one person's cells and you get one dot on a chart.==
line under step 6: {{cellsTotal}} cells from {{donorTotal}} donors.
brain labels: Temporal lobe | Sample taken here
final pill: Enter the lab

================================ Glossary additions ================================
dementia: A set of symptoms, including memory loss and confusion, caused by diseases of the brain.
neurons: Brain cells that send and receive signals.
pathology level: A pathologist's grade of how much Alzheimer's-related damage a brain shows.
single-cell sequencing: Reading which genes are active in each cell separately.
middle temporal gyrus: A fold of the cortex on the side of the brain, in the temporal lobe.
nuclei: The part of a cell that holds its DNA. Singular: nucleus.
mRNA: The message a cell copies from a gene when that gene is switched on.
