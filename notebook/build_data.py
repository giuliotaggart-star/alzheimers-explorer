"""Step 2 of the real-data build: pseudobulk to one value per donor per cell type, write the JSON.

Inputs (all in notebook/raw/, never committed):
  Supplementary_Table_1.xlsx   official SEA-AD donor metadata (84 donors with snRNA-seq)
  extract/<donor>.csv          per-cell raw UMI counts from extract_donors.py
Usage: python build_data.py notebook/raw data/seaad-mtg.json
Statistics are only ever run on donor-level values, never on single cells.
"""
import glob, json, os, sys, datetime
import numpy as np, pandas as pd

RAW, OUT = sys.argv[1], sys.argv[2]
GENES = ["TREM2", "C1QA", "APOE", "GAD1", "MBP"]
BANDS = [("Early", {"0", "I", "II"}), ("Middle", {"III", "IV"}), ("Late", {"V", "VI"})]
MIN_GROUP = 5       # an effect size needs at least this many donors in both compared groups
MIN_CELLS = 20      # a donor needs at least this many nuclei of a type for a gene value
# site cell type -> how to select its nuclei from SEA-AD's own labels
CELLS = {
    "sst": ("subclass", "Sst"),
    "microglia-pvm": ("supertype_prefix", "Micro-PVM"),
    "oligodendrocyte": ("subclass", "Oligodendrocyte"),
    "astrocyte": ("subclass", "Astrocyte"),
    "l2-3-it": ("subclass", "L2/3 IT"),
    "l5-it": ("subclass", "L5 IT"),
}
# SEA-AD's own Class label for each Subclass. The extracts keep Subclass but not Class, so Class is read off this table. It was checked against
# one full donor object: every one of the 24 subclasses sits wholly in one class, and the class totals match the file (1,413 / 6,470 / 1,216 nuclei).
CLASS_OF = {
    **{s: "Neuronal: GABAergic" for s in ["Chandelier", "Lamp5", "Lamp5 Lhx6", "Pax6", "Pvalb", "Sncg", "Sst", "Sst Chodl", "Vip"]},
    **{s: "Neuronal: Glutamatergic" for s in ["L2/3 IT", "L4 IT", "L5 ET", "L5 IT", "L5/6 NP", "L6 CT", "L6 IT", "L6 IT Car3", "L6b"]},
    **{s: "Non-neuronal and Non-neural" for s in ["Astrocyte", "Endothelial", "Immune", "OPC", "Oligodendrocyte", "VLMC & Perivascular"]},
}
# each site cell type's subclass, to find its class; neuronal types are shown as a share of neurons, the rest as a share of non-neuronal cells
CELL_SUBCLASS = {"sst": "Sst", "microglia-pvm": "Immune", "oligodendrocyte": "Oligodendrocyte", "astrocyte": "Astrocyte", "l2-3-it": "L2/3 IT", "l5-it": "L5 IT"}
IS_NEURONAL = {ct: CLASS_OF[sc].startswith("Neuronal") for ct, sc in CELL_SUBCLASS.items()}
SHARE_METRIC = lambda ct: "share-neurons" if IS_NEURONAL[ct] else "share-nonneuronal"
AGE_BANDS = [("65–77", 0, 77), ("78–89", 78, 89), ("90+", 90, 200)]
age_band = lambda a: next(n for n, lo, hi in AGE_BANDS if lo <= a <= hi)
GENE_CELLS = {"TREM2": ["microglia-pvm"], "C1QA": ["microglia-pvm"], "APOE": ["microglia-pvm", "astrocyte"],
              "GAD1": ["sst"], "MBP": ["oligodendrocyte"]}

meta = pd.read_excel(f"{RAW}/Supplementary_Table_1.xlsx")
meta = meta[meta["Donor ID"].notna() & (meta["snRNA-seq"] == "Y")].copy()
meta = meta.sort_values("Donor ID").reset_index(drop=True)
frames = {os.path.basename(p)[:-4]: pd.read_csv(p) for p in glob.glob(f"{RAW}/extract/*.csv")}
missing = sorted(set(meta["Donor ID"]) - set(frames))
if missing:
    sys.exit(f"extraction incomplete, missing {len(missing)} donors: {missing[:5]}…")
extra = sorted(set(frames) - set(meta["Donor ID"]))
if extra:
    sys.exit(f"extracted donors not in metadata: {extra}")

def select(df, kind, val):
    return df["subclass"] == val if kind == "subclass" else df["supertype"].astype(str).str.startswith(val)

donors, ids = [], {}
for i, r in meta.iterrows():
    did = f"D{i + 1:02d}"; ids[r["Donor ID"]] = did
    braak = str(r["Braak"]).replace("Braak ", "")
    donors.append({
        "id": did, "age": age_band(int(r["Age at Death"])), "sex": r["Sex"],
        "apoe4": "APOE4 carrier" if "4" in str(r["APOE Genotype"]) else "No APOE4",
        "adnc": r["Overall AD neuropathological Change"], "braak": braak, "cognitive": r["Cognitive Status"],
    })
    donors[-1]["braakBand"] = next(name for name, stages in BANDS if braak in stages)

# Braak bands: print donors per band; stop before writing if any band is too small to compare
band_n = {name: sum(1 for x in donors if x["braakBand"] == name) for name, _ in BANDS}
print("Donors per Braak band:", ", ".join(f"{k}: {v}" for k, v in band_n.items()), "| exact stages kept in each donor record")
small = [k for k, v in band_n.items() if v < MIN_GROUP]
if small:
    sys.exit(f"STOPPED, nothing written: Braak band(s) with fewer than {MIN_GROUP} donors: {small}. Tell the site owner.")

rows = {}
for did_raw in meta["Donor ID"]:
    df = frames[did_raw]; n_all = len(df); tot = {}
    unknown = set(df["subclass"]) - set(CLASS_OF)
    assert not unknown, f"subclass not in the class table: {unknown}"
    is_neuron = df["subclass"].map(CLASS_OF).str.startswith("Neuronal")
    n_neuron, n_non = int(is_neuron.sum()), int((~is_neuron).sum())
    for ct, (kind, val) in CELLS.items():
        sub = df[select(df, kind, val)]
        denom = n_neuron if IS_NEURONAL[ct] else n_non
        tot[ct] = {"n": len(sub), "pct": 100 * len(sub) / denom, "umis": sub["umis"].sum(),
                   **{g: sub[g].sum() for g in GENES}}
    rows[did_raw] = (n_all, tot)

series = []
for ct in CELLS:
    series.append({"metric": SHARE_METRIC(ct), "cellType": ct,
                   "values": [round(rows[d][1][ct]["pct"], 3) for d in meta["Donor ID"]]})
for g, cts in GENE_CELLS.items():
    for ct in cts:
        vals = []
        for d in meta["Donor ID"]:
            t = rows[d][1][ct]
            vals.append(round(1e6 * t[g] / t["umis"], 2) if t["n"] >= MIN_CELLS and t["umis"] > 0 else None)
        series.append({"metric": g, "cellType": ct, "values": vals})

d = json.load(open(OUT))
BEFORE = json.loads(json.dumps(d))
DATA_KEYS = {"meta", "donors", "groupings", "cellTypes", "metrics", "series", "confounders"}
old = {(s["metric"], s["cellType"]): s["values"] for s in d["series"]}
for (m, ct), v in list(old.items()):
    if m == "abundance": old.setdefault((SHARE_METRIC(ct), ct), v)
oldd = d["donors"]
for x in oldd:   # the placeholder donors predate the bands: derive theirs from the stage, for the old-vs-new comparison only
    x.setdefault("braakBand", next((n for n, st in BANDS if x.get("braak") in st), None))
cells_total = sum(r[0] for r in rows.values())
files = pd.read_csv(f"{RAW}/manifest.csv")
d["donors"], d["series"] = donors, series
for g in d["groupings"]:
    if g["id"] == "braak":
        g["key"] = "braakBand"
        g["order"] = [name for name, _ in BANDS]
shares = [
    {"id": "share-neurons", "label": "Share of neurons", "plainLabel": "Share of neurons", "unit": "% of neurons", "decimals": 1},
    {"id": "share-nonneuronal", "label": "Share of non-neuronal cells", "plainLabel": "Share of non-neuronal cells", "unit": "% of non-neuronal cells", "decimals": 1},
]
d["metrics"] = shares + [m for m in d["metrics"] if m["id"] not in ("abundance", "share-neurons", "share-nonneuronal")]
# the simulations' views named the old "abundance" metric: point each at its cell type's share metric (the only change to caseStudies)
for cs in d["caseStudies"]:
    for v in cs["views"]:
        if v["metric"] in ("abundance", "share-neurons", "share-nonneuronal"):
            v["metric"] = SHARE_METRIC(v["cellType"])
# donor age is stored and shown as a band, so the age split has no numeric bins
for c in d["confounders"]:
    if c["id"] == "age":
        c.pop("bins", None); c["label"] = "Donor age"
for m in d["metrics"]:
    if m["id"] in GENES:
        m["unit"] = "counts per million"
        allv = [v for s in series if s["metric"] == m["id"] for v in s["values"] if v is not None]
        m["decimals"] = 0 if np.median(allv) >= 100 else 1
d["meta"]["donorTotal"] = {"value": len(donors), "unit": "donors"}
d["meta"]["cellsTotal"] = {"value": int(cells_total), "unit": "cells"}
d["meta"]["dataset"] = "SEA-AD — middle temporal gyrus (snRNA-seq, final nuclei)"
d["meta"]["accessed"] = datetime.date.today().isoformat()
d["meta"]["provenance"] = {
    "bucket": "s3://sea-ad-single-cell-profiling/ (public, no-sign-request)",
    "downloaded": datetime.date.today().isoformat(),
    "donorMetadata": {"file": "MTG/RNAseq/Supplementary Information/Supplementary Table 1.xlsx", "bytes": os.path.getsize(f"{RAW}/Supplementary_Table_1.xlsx")},
    "expressionFiles": {"pattern": "MTG/RNAseq/donors_objects/<donor>_SEAAD_MTG_RNAseq_final-nuclei.2026-06-22.h5ad",
                        "count": int(len(files)), "totalBytes": int(files["bytes"].sum())},
    "method": "Raw UMI counts (layers/UMIs) summed per donor per cell type, divided by that donor's total UMIs in the same cell type, times one million. Cell-type share: a neuronal type (Sst, L2/3 IT, L5 IT) as a percentage of that donor's neuronal nuclei, a non-neuronal type (microglia-PVM, oligodendrocyte, astrocyte) as a percentage of that donor's non-neuronal nuclei, split by SEA-AD's own Class label. Age is stored as a band (65–77, 78–89, 90+). One value per donor; no statistics on single cells.",
    "nucleiUsed": int(cells_total),
    "nucleiNote": "Every nucleus in the 84 donors' final-nuclei objects is counted: all of them feed the neuron and non-neuronal denominators.",
    "minCellsForGene": MIN_CELLS,
}

def cd(vals, groups, order, mask, enforce=True):
    g = [[v for v, k, m in zip(vals, groups, mask) if m and k == o and v is not None] for o in order]
    g = [x for x in g if len(x) > 0]
    a, b = g[0], g[-1]
    if enforce and min(len(a), len(b)) < MIN_GROUP:
        return None, len(a), len(b)
    pooled = np.sqrt(((len(a) - 1) * np.var(a, ddof=1) + (len(b) - 1) * np.var(b, ddof=1)) / (len(a) + len(b) - 2))
    return (np.mean(b) - np.mean(a)) / pooled, len(a), len(b)

report = []
for cs in d["caseStudies"]:
    gk = next(g for g in d["groupings"] if g["id"] == cs["grouping"])
    for v in cs["views"]:
        key = (v["metric"], v["cellType"])
        new = next(s["values"] for s in series if (s["metric"], s["cellType"]) == key)
        mask = [True] * len(donors)
        if cs.get("filter"): mask = [x[cs["filter"]["key"]] in cs["filter"]["values"] for x in donors]
        dn = cd(new, [x[gk["key"]] for x in donors], gk["order"], mask)
        do = cd(old[key], [x[gk["key"]] for x in oldd], gk["order"], mask if not cs.get("filter") else [x[cs["filter"]["key"]] in cs["filter"]["values"] for x in oldd], enforce=False)
        report.append((cs["id"], v["metric"], v["cellType"], gk["id"], do[0], dn[0], dn[1], dn[2]))
changed = {k for k in set(d) | set(BEFORE) if d.get(k) != BEFORE.get(k)}
# the one allowed change outside the data keys: the metric id inside each simulation view (abundance -> its share metric)
if "caseStudies" in changed:
    strip = lambda cs: [{**c, "views": [{k: v for k, v in x.items() if k != "metric"} for x in c["views"]]} for c in cs]
    assert strip(d["caseStudies"]) == strip(BEFORE["caseStudies"]), "caseStudies changed by more than the view metric ids"
    changed.discard("caseStudies")
assert changed <= DATA_KEYS, f"build_data.py would change copy keys: {sorted(changed - DATA_KEYS)}"
print("keys changed:", sorted(changed))
json.dump(d, open(OUT, "w"), indent=1, ensure_ascii=False)
print(f"donors {len(donors)}  cells {cells_total:,}")
print(f"{'study':<11}{'metric':<10}{'cell':<17}{'split':<10}{'old d':>7}{'new d':>7}  n(first, last)")
f2 = lambda v: f"{v:>7.2f}" if v is not None else "  tooFew"
for r in report: print(f"{r[0]:<11}{r[1]:<10}{r[2]:<17}{r[3]:<10}{f2(r[4])}{f2(r[5])}  {r[6]}, {r[7]}")
