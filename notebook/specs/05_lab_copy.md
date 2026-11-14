# Lab copy: three investigations (written from notebook/build_report.md, 14 Nov)

Status: DRAFT for review by Giulio. Lines marked [verify] must be checked against the
published study before meta.PLACEHOLDER is turned off:
Gabitto et al. (2024) Nature Neuroscience, https://doi.org/10.1038/s41593-024-01774-5
Remove the [verify] marks from the text when you put it in the data file, and list every
[verify] line in notebook/accuracy_register.md with status "unverified".

Numbers are never typed. Tokens (add any that do not exist yet):
{{donorTotal}} {{firstGroup}} {{lastGroup}} {{nFirst}} {{nLast}} {{medianFirst}} {{medianLast}}
{{trend}} (higher / lower / about the same)   {{foldWords}} (e.g. "about 20% lower")
{{pValue}}   {{held}}   {{hypothesis}} (higher / no different / lower)

publishedUrl for all three: https://doi.org/10.1038/s41593-024-01774-5

====================================================================================
SHARED WORDING (lab.* keys)
====================================================================================

heading: Run a real investigation
intro: Three questions. Real donors. You set the hypothesis, then the data answers.
stepNames: Introduction | Aims | Methods | Results | Discussion
h0Explainer: The starting assumption that there is no difference. The data has to give us
a reason to drop it.
predictingNull: You are predicting the null hypothesis.
lockWarning: Choose a hypothesis first
lockedNote: Locked. A hypothesis chosen after seeing the data is not a test.
checkInvite: Good researchers try to break their own result.
lopsided: Most donors in {{group}} are {{kind}}. {{variable}} and pathology are tangled
together here.
resample: The direction held in {{held}} of 200 reshuffles.
resampleExplain: If a pattern survives when donors are redrawn at random, it is less likely
to rest on one or two people.
exploratoryLabel: Exploratory result
teachingNote: This is a simplified teaching analysis. The published study used more
advanced statistics on the same donors.
readout labels (mono, capitals): Median {{firstGroup}} | Median {{lastGroup}} | Change |
Donors compared | Evidence
arrow labels: You predicted | Observed
limit marks: Applies | Does not apply
donor card: Donor
abstractTitle: Your abstract
abstractNote: Every research paper starts with a summary like this. You just wrote one.

Methods paragraphs shared by all three (methods.participants, methods.tissue, methods.analysis):
participants: {{donorTotal}} people donated their brains to research after they died.
Pathologists scored each brain for amyloid plaques and tau tangles and placed it in one of
four levels, from Not AD to High.
tissue: Scientists took a small piece from the middle temporal gyrus, a region of the
cortex on the side of the brain.
analysis: Each donor gives one value. We compare the middle value (the median) in
{{firstGroup}} donors with the median in {{lastGroup}} donors, using a Mann-Whitney U test,
which compares two groups by rank. We call a difference significant if p is below 0.05.

Methods check (same for all three):
question: In this study, what counts as one data point?
options: One cell | One donor
correct: One donor
right: Yes. Thousands of cells from one person are not independent. Counting each cell
would make a weak result look strong.
wrong: Not here. Cells from the same person are alike, so each donor is counted once.

Verdict wording (results step). Line 1 is the decision; line 2 is about the hypothesis.
supported:
  Reject the null hypothesis.
  The data support your hypothesis: the value is {{trend}} in {{lastGroup}} donors.
contradicted:
  Reject the null hypothesis.
  The data go against your hypothesis: the value is {{trend}} in {{lastGroup}} donors, the
  opposite of what you predicted. That is a real result, and a useful one.
differenceFound:
  Reject the null hypothesis.
  You predicted no difference, but the data show one: the value is {{trend}} in
  {{lastGroup}} donors.
notSupported:
  Cannot reject the null hypothesis.
  Your hypothesis is not supported by this data. The groups overlap too much to be sure
  there is a difference.
notSupportedTrend (append when p is under 0.1):
  The medians do lean {{trend}}, but not strongly enough to rule out chance.
consistentNotProven:
  Cannot reject the null hypothesis.
  This is consistent with your prediction. But finding no evidence of a difference is not
  proof that there is none.

Abstract templates (four sentences; sentence 1 is per investigation, below)
aim: We tested whether {{measurePhrase}} differs between donors with no Alzheimer's
pathology and donors with high pathology, and predicted it would be {{hypothesis}}.
result: Among {{donorTotal}} donors, the median was {{medianFirst}} in {{firstGroup}} donors
and {{medianLast}} in {{lastGroup}} donors ({{foldWords}}; Mann-Whitney U test, p = {{pValue}}).
conclusion.supported: This supports our hypothesis, although each donor was measured only
once, after death.
conclusion.contradicted: This contradicts our hypothesis and suggests the opposite pattern.
conclusion.differenceFound: We predicted no difference, so this result was unexpected.
conclusion.notSupported: This does not support our hypothesis: the two groups overlapped too
much to show a clear difference.
conclusion.consistentNotProven: This is consistent with no difference, but does not prove
there is none.

====================================================================================
INVESTIGATION 01   id: sst
====================================================================================
plainTitle: Neurons that calm the network
pickerLine: Do these neurons become rarer as Alzheimer's pathology builds up?
measurePhrase: the share of neurons that are Sst neurons

intro.background: Neurons do not only switch each other on. Some switch others off, which
keeps brain activity balanced. One family of these inhibitory neurons is called Sst neurons.
intro.known: In Alzheimer's disease, some brain networks become overactive. Researchers
suspect that losing inhibitory neurons could be part of the reason. [verify]
intro.gap: If that is right, Sst neurons should be rarer in brains with more Alzheimer's
pathology. Is that what the data shows?

aims.aim: To find out whether Sst neurons make up a smaller share of neurons in donors with
more Alzheimer's pathology.
aims.h0: The share of neurons that are Sst neurons is the same in {{firstGroup}} donors and
{{lastGroup}} donors.
aims.question: What do you predict for {{lastGroup}} donors compared with {{firstGroup}} donors?
aims.h1.up: Sst neurons are a higher share of neurons in {{lastGroup}} donors.
aims.h1.same: Sst neurons are the same share of neurons in both groups.
aims.h1.down: Sst neurons are a lower share of neurons in {{lastGroup}} donors.

methods.measure: For each donor, we count the Sst neurons and divide by all of that donor's
neurons. The result is a percentage: the Sst share.

results.look: Each dot is one donor. Higher up means Sst neurons make up more of that
person's neurons.
results.shows: The middle donor in {{lastGroup}} has a {{trend}} Sst share than the middle
donor in {{firstGroup}}.

discussion.claim: In this data, Sst neurons made up {{medianFirst}} of neurons in
{{firstGroup}} donors and {{medianLast}} in {{lastGroup}} donors, which is [b1]. Because the
groups overlap and the test gave p = {{pValue}}, the evidence is [b2].
  b1 options: higher | lower | about the same          correct: lower
  b1 right: Yes. The median drops from the first group to the last.
  b1 wrong: Compare the first and last median lines again.
  b2 options: suggestive, not conclusive | conclusive   correct: suggestive, not conclusive
  b2 right: Yes. The trend is there, but p is not below 0.05.
  b2 wrong: Check the p-value against 0.05.
discussion.limits (select all that apply):
  1. Each brain was measured once, after death, so we cannot watch one person change.
     applies. reason: This is a snapshot of many people, not a film of one.
  2. A smaller share does not prove these cells died. applies. reason: If other neurons
     became more common, the Sst share would fall too.
  3. The {{firstGroup}} group is small. applies. reason: With only {{nFirst}} donors, one or
     two unusual people can move the median.
  4. The data came from mice, not people. does not apply. reason: Every dot is a human donor.
discussion.published: The research team reported that Sst neurons are among the first
neurons lost as the disease begins. [verify]
discussion.next: Does the Sst share also fall with tau stage?   (explore preset: sst /
share / tau stage)
abstract.background: Inhibitory Sst neurons help keep brain activity balanced, and their
loss has been proposed as an early event in Alzheimer's disease.

====================================================================================
INVESTIGATION 02   id: microglia
====================================================================================
plainTitle: The brain's immune cells
pickerLine: Do immune cells turn up a risk gene when pathology builds up?
measurePhrase: TREM2 activity in microglia

intro.background: Microglia are the brain's immune cells. They patrol the tissue, clear
away debris and gather around amyloid plaques.
intro.known: Two genes that microglia use, TREM2 and APOE, are linked to a person's risk of
Alzheimer's disease. Certain versions of each gene raise that risk.
intro.gap: A gene that affects risk might also be more active where there is more
pathology. Is TREM2 more active in the microglia of donors with high pathology?

aims.aim: To find out whether TREM2 is more active in microglia from donors with more
Alzheimer's pathology.
aims.h0: TREM2 activity in microglia is the same in {{firstGroup}} donors and {{lastGroup}}
donors.
aims.question: What do you predict for {{lastGroup}} donors compared with {{firstGroup}} donors?
aims.h1.up: TREM2 activity in microglia is higher in {{lastGroup}} donors.
aims.h1.same: TREM2 activity in microglia is the same in both groups.
aims.h1.down: TREM2 activity in microglia is lower in {{lastGroup}} donors.

methods.measure: A gene is active when a cell copies it into mRNA messages. For each donor,
we count the TREM2 messages in their microglia, out of every million messages counted in
those cells. The unit is counts per million.

results.look: Each dot is one donor. Higher up means more TREM2 messages in that person's
microglia.
results.shows: The middle donor in {{lastGroup}} is {{trend}} compared with the middle donor
in {{firstGroup}}.
results.exploratory: You did not set a hypothesis for APOE, so this result is exploratory.
It is a lead worth testing in new data, not a confirmed finding. Researchers keep the two
kinds apart, because looking at many genes makes it easy to find a pattern by chance.
results.exploratoryShows: APOE activity in microglia is {{trend}} in {{lastGroup}} donors
than in {{firstGroup}} donors.

discussion.claim: In this data, TREM2 activity in microglia was [b1] in {{lastGroup}} donors
compared with {{firstGroup}} donors. A gene can affect disease risk [b2] changing how active
it is.
  b1 options: higher | about the same | lower           correct: about the same
  b1 right: Yes. The medians barely move.
  b1 wrong: Compare the first and last TREM2 median lines again.
  b2 options: without | only by                          correct: without
  b2 right: Yes. A different version of a gene can change what its protein does, with no
  change in how much is made.
  b2 wrong: Think about what a different version of a gene changes: the protein itself.
discussion.limits (select all that apply):
  1. We counted mRNA messages, not protein. applies. reason: More messages often means
     more protein, but not always.
  2. We cannot tell whether a change came before the pathology or after it. applies.
     reason: Each brain was measured once, after death.
  3. The APOE result was not part of our hypothesis. applies. reason: It is exploratory
     and needs testing in new data.
  4. All the donors were the same age. does not apply. reason: The donors span three age
     bands; use the Age band check to see them.
discussion.published: The research team reported that microglia shift into an inflammatory
state early in the disease. [verify]
discussion.next: Is APOE also more active in the brain's support cells?   (explore preset:
astrocyte / APOE / pathology level)
abstract.background: TREM2 is a microglial gene linked to the risk of Alzheimer's disease,
but whether its activity changes with pathology is less clear.

====================================================================================
INVESTIGATION 03   id: layers
====================================================================================
plainTitle: Neurons that link brain areas
pickerLine: Which neurons are missing where pathology is highest?
measurePhrase: the share of neurons that are L2/3 IT neurons

intro.background: Excitatory neurons pass signals on. In the upper layers of the cortex, a
family called L2/3 IT neurons sends long connections from one area of the cortex to another.
intro.known: Alzheimer's disease involves the loss of neurons and of the connections
between brain areas. Not every type of neuron is affected equally.
intro.gap: Are these linking neurons among the ones that become rarer when pathology is high?

aims.aim: To find out whether L2/3 IT neurons make up a smaller share of neurons in donors
with more Alzheimer's pathology.
aims.h0: The share of neurons that are L2/3 IT neurons is the same in {{firstGroup}} donors
and {{lastGroup}} donors.
aims.question: What do you predict for {{lastGroup}} donors compared with {{firstGroup}} donors?
aims.h1.up: L2/3 IT neurons are a higher share of neurons in {{lastGroup}} donors.
aims.h1.same: L2/3 IT neurons are the same share of neurons in both groups.
aims.h1.down: L2/3 IT neurons are a lower share of neurons in {{lastGroup}} donors.

methods.measure: For each donor, we count the L2/3 IT neurons and divide by all of that
donor's neurons. The result is a percentage: the L2/3 IT share.

results.look: Each dot is one donor. Higher up means L2/3 IT neurons make up more of that
person's neurons.
results.shows: The middle donor in {{lastGroup}} has a {{trend}} L2/3 IT share than the
middle donor in {{firstGroup}}.

discussion.claim: In this data, L2/3 IT neurons made up {{medianFirst}} of neurons in
{{firstGroup}} donors and {{medianLast}} in {{lastGroup}} donors, which is [b1]. With
p = {{pValue}}, this difference is [b2].
  b1 options: higher | lower | about the same           correct: lower
  b1 right: Yes. The drop is clearest in the last group.
  b1 wrong: Compare the first and last median lines again.
  b2 options: statistically significant | not significant   correct: statistically significant
  b2 right: Yes. The p-value is below 0.05.
  b2 wrong: Check the p-value against 0.05.
discussion.limits (select all that apply):
  1. Only one brain region was studied. applies. reason: Other regions may be affected
     earlier, later or differently.
  2. A smaller share does not prove these cells died. applies. reason: If other neurons
     became more common, this share would fall too.
  3. Donors in the {{lastGroup}} group may be older, so age could explain part of the
     difference. applies. reason: Use the Age band check to see how the groups compare.
  4. There are too few donors to compare any groups. does not apply. reason: There are
     {{donorTotal}} donors, with {{nFirst}} and {{nLast}} in the two groups compared.
discussion.published: The research team reported that excitatory neurons are lost in the
later phase of the disease. [verify]
discussion.next: Do the deeper-layer L5 neurons show the same drop?   (explore preset:
l5-it / share / pathology level)
abstract.background: Alzheimer's disease damages the connections between brain areas, but
not every type of neuron is affected equally.
