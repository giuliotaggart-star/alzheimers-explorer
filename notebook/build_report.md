# Build report

Generated from `data/seaad-mtg.json` (not rebuilt). Source: SEA-AD middle temporal gyrus, 84 donors, `2026-11-14` download. `meta.PLACEHOLDER` is still `true`: the prose is unwritten.

How to read it: groups run in the site's order and "first" and "last" are the first and last groups with donors. Fold change is last median over first median, worded as the site words it (about the same between 0.9 and 1.1). Cohen's d uses donor values with a pooled SD. The Mann–Whitney p is two-sided, normal approximation with continuity correction, and is not adjusted for the 13 comparisons. `tooFew` appears when either end group has fewer than 5 donors; none do. "Old d" is the placeholder file's own effect size (for tau, its Braak stage 0 against VI).

## One row per series

| study | cell type | metric | split | donors per group | median per group | fold change (last vs first) | Cohen d | MW p | old d | flag |
|---|---|---|---|---|---|---|---|---|---|---|
| sst | sst | abundance (% of all cells) | braak | Early 6 / Middle 29 / Late 49 | 4.3 / 3.6 / 3.0 | 0.70× → about 30% lower | -0.47 | 0.240 | -1.83 |  |
| microglia | microglia-pvm | TREM2 (counts per million) | adnc | Not AD 9 / Low 12 / Intermediate 21 / High 42 | 47.2 / 51.0 / 48.6 / 43.2 | 0.92× → about the same | +0.20 | 0.941 | +3.07 | fold 0.9–1.1 |
| microglia | microglia-pvm | abundance (% of all cells) | adnc | Not AD 9 / Low 12 / Intermediate 21 / High 42 | 2.5 / 2.9 / 2.1 / 2.9 | 1.17× → about 1.2 times higher | +0.57 | 0.049 | +2.65 |  |
| myelin | oligodendrocyte | MBP (counts per million) | adnc | Not AD 9 / Low 12 / Intermediate 21 / High 40 | 3018 / 3105 / 3012 / 2745 | 0.91× → about the same | -0.39 | 0.333 | -1.94 | fold 0.9–1.1 |
| myelin | oligodendrocyte | abundance (% of all cells) | adnc | Not AD 9 / Low 12 / Intermediate 21 / High 42 | 9.2 / 7.1 / 6.4 / 7.4 | 0.80× → about 20% lower | -0.40 | 0.195 | +0.28 | opposite to placeholder |
| layers | l2-3-it | abundance (% of all cells) | adnc | Not AD 9 / Low 12 / Intermediate 21 / High 42 | 26.3 / 26.7 / 24.7 / 20.7 | 0.79× → about 21% lower | -1.08 | 0.005 | -1.77 |  |
| layers | l5-it | abundance (% of all cells) | adnc | Not AD 9 / Low 12 / Intermediate 21 / High 42 | 8.7 / 7.8 / 8.5 / 9.2 | 1.05× → about the same | -0.03 | 0.795 | -0.16 | fold 0.9–1.1 |
| resilience | sst | abundance (% of all cells) | cognitive | No dem 11 / Dem 31 | 3.5 / 2.8 | 0.78× → about 22% lower | +0.07 | 0.689 | +0.55 |  |
| resilience | astrocyte | abundance (% of all cells) | cognitive | No dem 11 / Dem 31 | 3.8 / 6.5 | 1.68× → about 1.7 times higher | +0.44 | 0.103 | -0.42 | opposite to placeholder |
| solo explore | microglia-pvm | C1QA (counts per million) | adnc | Not AD 9 / Low 12 / Intermediate 21 / High 42 | 142 / 121 / 167 / 157 | 1.11× → about 1.1 times higher | +0.48 | 0.241 | +1.73 |  |
| solo explore | microglia-pvm | APOE (counts per million) | adnc | Not AD 9 / Low 12 / Intermediate 21 / High 42 | 298 / 385 / 434 / 486 | 1.63× → about 1.6 times higher | +0.79 | 0.020 | +1.88 |  |
| solo explore | astrocyte | APOE (counts per million) | adnc | Not AD 9 / Low 12 / Intermediate 21 / High 42 | 194 / 217 / 259 / 152 | 0.78× → about 22% lower | -0.10 | 0.129 | -0.44 |  |
| solo explore | sst | GAD1 (counts per million) | adnc | Not AD 9 / Low 12 / Intermediate 21 / High 41 | 344 / 330 / 329 / 326 | 0.95× → about the same | -0.59 | 0.143 | -1.20 | fold 0.9–1.1 |

## Totals

```
total donors 84 | total cells 1178694
pathology level: Not AD 9, Low 12, Intermediate 21, High 42
tau band: Early 6, Middle 29, Late 49
exact Braak stage: 
diagnosis group: No dementia 42, Dementia 42
sex: Female 51, Male 33
APOE4: APOE4 carrier 25, No APOE4 59

gene series: donors dropped for <20 nuclei of that cell type
  TREM2 in microglia-pvm    dropped 0 of 84
  C1QA  in microglia-pvm    dropped 0 of 84
  APOE  in microglia-pvm    dropped 0 of 84
  APOE  in astrocyte        dropped 0 of 84
  GAD1  in sst              dropped 1 of 84
  MBP   in oligodendrocyte  dropped 2 of 84
age range 65 102
```
Exact Braak stages: {'0': 2, 'II': 4, 'III': 6, 'IV': 23, 'V': 34, 'VI': 15}

## Flags

- **Fold change between 0.9 and 1.1** (4): TREM2 in microglia-PVM (0.92), MBP in oligodendrocytes (0.91), L5 IT abundance (1.05), GAD1 in Sst (0.95). For GAD1 and MBP the headline says "about the same" while Cohen's d is −0.59 and −0.39, because fold change compares medians and d compares means against the spread.
- **Direction opposite to the placeholder** (2): oligodendrocyte abundance (old +0.28, now −0.40, p=0.195) and astrocyte abundance in the High-pathology diagnosis comparison (old −0.42, now +0.44, p=0.103). Both are small and not significant.
- **More than 10 donors dropped:** none. The most dropped is 2 (MBP).
- **Small group:** the Early tau band has 6 donors, so the Sst tau result is weak.
- **Multiple comparisons:** only a few p-values are below 0.05 (L2/3 IT abundance, microglia APOE, microglia abundance). They are unadjusted, so one or two could be chance.
