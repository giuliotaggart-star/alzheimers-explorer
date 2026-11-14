"""Writes notebook/build_report.md from data/seaad-mtg.json, without rebuilding anything.

    python build_report.py            (needs numpy and scipy)

Groups follow the site's order; "first" and "last" are the first and last groups with donors. Fold change is last median over first median, worded as the site
words it. Cohen's d: pooled SD on donor values. Mann-Whitney: two-sided, normal approximation with continuity correction (the same as the site), unadjusted.
The old placeholder effect sizes come from the last committed placeholder file (commit 2d1d7ea).
"""
import json, subprocess, os
from collections import Counter
import numpy as np
from scipy.stats import mannwhitneyu

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
new = json.load(open(f"{ROOT}/data/seaad-mtg.json"))
old = json.loads(subprocess.run(["git", "show", "2d1d7ea:data/seaad-mtg.json"], cwd=ROOT, capture_output=True, text=True, check=True).stdout)
BANDS = [("Early", {"0", "I", "II"}), ("Middle", {"III", "IV"}), ("Late", {"V", "VI"})]
for x in old["donors"]:
    x.setdefault("braakBand", next((n for n, s in BANDS if x["braak"] in s), None))

def ser(d, m, c):
    for s in d["series"]:
        if s["cellType"] == c and (s["metric"] == m or (m.startswith("share-") and s["metric"] == "abundance")):
            return s["values"]
def words(r):
    if r is None: return "n/a (first median is 0)"
    if .9 <= r <= 1.1: return "about the same"
    return f"about {round(r * 10) / 10:.1f} times higher" if r > 1.1 else f"about {max(1, round((1 - r) * 100))}% lower"
def groups(d, gk, vals, flt):
    return [(n, [x for x, dn in zip(vals, d["donors"]) if x is not None and str(dn[gk["key"]]) == str(n) and (not flt or dn[flt["key"]] in flt["values"])]) for n in gk["order"]]
def stats(d, gk, vals, flt):
    g = groups(d, gk, vals, flt); live = [(n, v) for n, v in g if v]
    a, b = live[0], live[-1]
    ma, mb = np.median(a[1]), np.median(b[1])
    sa, sb = np.var(a[1], ddof=1), np.var(b[1], ddof=1)
    pooled = np.sqrt(((len(a[1]) - 1) * sa + (len(b[1]) - 1) * sb) / (len(a[1]) + len(b[1]) - 2))
    return dict(groups=g, tooFew=min(len(a[1]), len(b[1])) < 5, fold=(mb / ma if ma > 0 else None),
                d=((np.mean(b[1]) - np.mean(a[1])) / pooled if pooled > 0 else None),
                p=mannwhitneyu(a[1], b[1], method="asymptotic", use_continuity=True).pvalue)
G = {g["id"]: g for g in new["groupings"]}; Go = {g["id"]: g for g in old["groupings"]}
M = {m["id"]: m for m in new["metrics"]}
rows, seen = [], set()
for cs in new["caseStudies"]:
    for v in cs["views"]:
        rows.append((cs["id"], v["metric"], v["cellType"], cs["grouping"], cs.get("filter"))); seen.add((v["metric"], v["cellType"], cs["grouping"]))
# comparisons asked for on top of the simulations' own views
for extra in [("added", "share-neurons", "sst", "adnc", None), ("added", "share-neurons", "l2-3-it", "braak", None)]:
    if extra[1:4] not in seen: rows.append(extra); seen.add(extra[1:4])
for s in new["series"]:
    if not any(r[1] == s["metric"] and r[2] == s["cellType"] for r in rows): rows.append(("solo explore", s["metric"], s["cellType"], "adnc", None))

short = lambda n: {"Dementia": "Dem", "No dementia": "No dem"}.get(n, n)
tbl = ["| study | cell type | metric | split | donors per group | median per group | fold change (last vs first) | Cohen d | MW p | old d | flag |", "|---|---|---|---|---|---|---|---|---|---|---|"]
fold_flags, opp_flags, dropped_flags = [], [], []
for cid, m, c, gid, flt in rows:
    S = stats(new, G[gid], ser(new, m, c), flt)
    O = stats(old, Go[gid], ser(old, m, c), flt)
    dec, unit = M[m]["decimals"], M[m]["unit"]
    ns = " / ".join(f"{short(n)} {len(v)}" for n, v in S["groups"])
    md = " / ".join(f"{np.median(v):.{dec}f}" if v else "–" for n, v in S["groups"])
    if S["tooFew"]: fold = d_ = p_ = "tooFew"
    else:
        fold = (f"{S['fold']:.2f}× → {words(S['fold'])}" if S["fold"] is not None else words(None)); d_ = f"{S['d']:+.2f}"; p_ = "<0.001" if S["p"] < 0.001 else f"{S['p']:.3f}"
    fl = []
    if not S["tooFew"]:
        if S["fold"] is not None and .9 <= S["fold"] <= 1.1: fl.append("fold 0.9–1.1"); fold_flags.append((c, m, S["fold"], S["d"]))
        if np.sign(O["d"]) != np.sign(S["d"]): fl.append("**opposite**"); opp_flags.append((c, m, gid, O["d"], S["d"], S["p"]))
    miss = sum(1 for x in ser(new, m, c) if x is None)
    if miss > 10: fl.append(f"{miss} donors dropped"); dropped_flags.append((m, c, miss))
    if S["tooFew"]: fl.append("too few")
    tbl.append(f"| {cid} | {c} | {m} ({unit}) | {gid} | {ns} | {md} | {fold} | {d_} | {p_} | {O['d']:+.2f} | {'; '.join(fl)} |")

D = new["donors"]; cnt = lambda k, order=None: ", ".join(f"{n} {Counter(x[k] for x in D)[n]}" for n in (order or sorted(Counter(x[k] for x in D))))
tot = [f"total donors {len(D)} | total cells (nuclei used) {new['meta']['cellsTotal']['value']:,}",
       "pathology level: " + cnt("adnc", G["adnc"]["order"]), "tau band: " + cnt("braakBand", G["braak"]["order"]),
       "exact Braak stages: " + str(dict(sorted(Counter(x["braak"] for x in D).items()))), "diagnosis group: " + cnt("cognitive", G["cognitive"]["order"]),
       "age band: " + cnt("age"), "sex: " + cnt("sex"), "APOE4: " + cnt("apoe4"), "",
       "gene series: donors dropped for fewer than 20 nuclei of that cell type"]
for s in new["series"]:
    if not s["metric"].startswith("share-"): tot.append(f"  {s['metric']:5} in {s['cellType']:16} dropped {sum(1 for x in s['values'] if x is None)} of {len(s['values'])}")
mx = max([sum(1 for x in s["values"] if x is None) for s in new["series"]])

flags = []
fl_names = {("microglia-pvm", "TREM2"): "TREM2 in microglia-PVM", ("oligodendrocyte", "MBP"): "MBP in oligodendrocytes", ("sst", "GAD1"): "GAD1 in Sst"}
flags.append(f"- **Fold change between 0.9 and 1.1** ({len(fold_flags)}): " + "; ".join(f"{fl_names.get((c, m), m + ' in ' + c)} ({f:.2f}, d {d:+.2f})" for c, m, f, d in fold_flags) + ". Where the headline says \"about the same\" but d is not small, that is because fold change compares medians and d compares means against the spread.")
flags.append(f"- **Direction opposite to the placeholder** ({len(opp_flags)}): " + ("; ".join(f"{m} in {c} by {g} (old {o:+.2f}, now {n:+.2f}, p={p:.3f})" for c, m, g, o, n, p in opp_flags) if opp_flags else "none") + ".")
flags.append("- **More than 10 donors dropped:** " + ("; ".join(f"{m} in {c}: {n}" for m, c, n in dropped_flags) if dropped_flags else f"none (the most dropped is {mx})") + ".")
flags.append(f"- **Small groups:** the Early tau band has {Counter(x['braakBand'] for x in D)['Early']} donors, and the 65–77 age band has {Counter(x['age'] for x in D)['65–77']}.")
flags.append("- **Multiple comparisons:** the p-values are not adjusted across the comparisons in the table; one or two below 0.05 could be chance.")

md = f"""# Build report

Generated by `notebook/build_report.py` from `data/seaad-mtg.json` (nothing is rebuilt). Source: SEA-AD middle temporal gyrus, {len(D)} donors, downloaded {new['meta']['accessed']}. `meta.PLACEHOLDER` is still `{str(new['meta']['PLACEHOLDER']).lower()}`: the prose is unwritten.

Cell-type shares: a neuronal type (Sst, L2/3 IT, L5 IT) is a percentage of that donor's neuronal nuclei; a non-neuronal type (microglia-PVM, oligodendrocyte, astrocyte) is a percentage of that donor's non-neuronal nuclei, split by SEA-AD's own Class label. Fold change is last median over first median, worded as the site words it (about the same between 0.9 and 1.1). Cohen's d uses donor values with a pooled SD. The Mann–Whitney p is two-sided, normal approximation with continuity correction, not adjusted for multiple comparisons. `tooFew` appears when either end group has fewer than 5 donors. "Old d" is the placeholder file's own effect size (for tau, its Braak stage 0 against VI, and its share was of all nuclei). The two rows marked `added` are Sst by pathology level and L2/3 IT by tau band.

## One row per series

""" + "\n".join(tbl) + "\n\n## Totals\n\n```\n" + "\n".join(tot) + "\n```\n\n## Flags\n\n" + "\n".join(flags) + "\n"
open(f"{ROOT}/notebook/build_report.md", "w").write(md)
print(md)
