# Regenerating the data

`data/seaad-mtg.json` is built in two steps: `extract_donors.py` streams the 84 public per-donor objects (one at a time, keeping per-nucleus subclass, supertype, total UMIs and the raw counts of five genes), then `build_data.py` pseudobulks them and writes the JSON. `build_report.py` writes `build_report.md` from the result. The `build_data.ipynb` outline is no longer used.

## Rules the analysis must follow

- **One region:** SEA-AD middle temporal gyrus (MTG).
- **Official data only:** `aws s3 ls --no-sign-request s3://sea-ad-single-cell-profiling/`. The download buttons on the CELLxGENE collection page give reduced metadata and must not be used.
- **Count people, not cells:** aggregate to one value per donor first (pseudobulk), then compare donors. A test run on individual cells overstates certainty enormously.
- **Effect size first:** report the difference and Cohen's d; the adjusted p-value is secondary.

## What the notebook must write (v3: donor-level)

- **`donors`:** one record per donor with an anonymous `id` and the fields the site splits by: `adnc`, `braak` (exact stage) and `braakBand`, `cognitive`, `age` (a band: 65–77, 78–89 or 90+), `sex`, `apoe4`. Use the official SEA-AD donor metadata. No names, dates or exact ages.
- **`series`:** one entry per metric and cell type, `{metric, cellType, values}`, with one value per donor in the same order as `donors` (use `null` where a donor has no value). Cell-type share = a neuronal type's share of that donor's neuronal nuclei (`share-neurons`), or a non-neuronal type's share of that donor's non-neuronal nuclei (`share-nonneuronal`), split by SEA-AD's own Class label. Gene activity = donor-level pseudobulk for that gene in that cell type; record the unit in `metrics[].unit`.
- **`map.points` (retired in v4):** the sorting map was removed from the site, because the rings in section 003 do its job better. If it comes back, this is the format: about 3,000 cells sampled from the real map, `{"<cell type id>": [[x, y], …]}`.
- Ids in `cellTypes`, `metrics`, `groupings` and `confounders` must match what `series`, `caseStudies` and `lab.launchpads` refer to. The checker tells you when they do not.

## Before publishing

```
python3 notebook/validate_contract.py data/seaad-mtg.json
```

Errors must be fixed. Warnings about PLACEHOLDER mean the file is not ready for a classroom.

## Citation

Gabitto et al. (2024), Nature Neuroscience. Seattle Alzheimer's Disease Brain Cell Atlas (SEA-AD), Allen Institute for Brain Science. Follow the Allen Institute Citation Policy when displaying this data publicly.
