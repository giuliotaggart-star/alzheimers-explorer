"""Step 1 of the real-data build: stream the 84 per-donor SEA-AD MTG objects.

For each donor: download the .h5ad, keep per-cell (subclass, supertype, total UMIs,
raw UMI counts for five genes), write a small CSV, delete the big file.
Peak extra disk is about one donor file (<1 GB). Run with h5py installed:
    python extract_donors.py notebook/raw
Resumable: donors already extracted are skipped. Raw counts come from layers/UMIs.
"""
import csv, os, re, subprocess, sys, urllib.parse, h5py, numpy as np

ROOT = sys.argv[1]
BUCKET = "https://sea-ad-single-cell-profiling.s3.amazonaws.com/"
PREFIX = "MTG/RNAseq/donors_objects/"
GENES = ["TREM2", "C1QA", "APOE", "GAD1", "MBP"]
os.makedirs(f"{ROOT}/extract", exist_ok=True)

def curl(url, out=None):
    cmd = ["curl", "-sfL", "--retry", "5", url] + (["-o", out] if out else [])
    return subprocess.run(cmd, check=True, capture_output=out is None).stdout

xml = curl(BUCKET + "?list-type=2&prefix=" + urllib.parse.quote(PREFIX)).decode()
files = re.findall(r"<Key>(.*?)</Key>.*?<Size>(\d+)</Size>", xml)
files = [(k, int(s)) for k, s in files if k.endswith(".h5ad")]
print(len(files), "donor objects,", round(sum(s for _, s in files) / 1e9, 2), "GB total", flush=True)

def cat(f, col):
    g = f["obs"][col]
    cats = np.array([c.decode() if isinstance(c, bytes) else c for c in g["categories"][:]])
    return cats[g["codes"][:]]

manifest = []
for key, size in files:
    donor = os.path.basename(key).split("_")[0]
    out = f"{ROOT}/extract/{donor}.csv"
    manifest.append((key, size))
    if os.path.exists(out):
        continue
    tmp = f"{ROOT}/tmp_{donor}.h5ad"
    curl(BUCKET + urllib.parse.quote(key), tmp)
    with h5py.File(tmp) as f:
        vi = f["var"].attrs.get("_index", "_index")
        names = np.array([x.decode() if isinstance(x, bytes) else x for x in f["var"][vi][:]])
        cols = {g: int(np.where(names == g)[0][0]) for g in GENES}
        sub, sup, did = cat(f, "Subclass"), cat(f, "Supertype"), cat(f, "Donor ID")
        assert set(did) == {donor}, (donor, set(did))
        umis = f["obs"]["Number of UMIs"][:]
        U = f["layers/UMIs"]
        ind, ptr = U["indices"][:], U["indptr"][:]
        dat = U["data"][:]
        n = len(ptr) - 1
        rows = np.repeat(np.arange(n), np.diff(ptr))
        rowsum = np.bincount(rows, weights=dat, minlength=n)
        assert np.allclose(rowsum, umis), "Number of UMIs does not equal raw row sums"
        counts = {}
        for g, c in cols.items():
            m = ind == c
            v = np.zeros(n); v[rows[m]] = dat[m]; counts[g] = v
    os.remove(tmp)
    with open(out, "w", newline="") as fh:
        w = csv.writer(fh); w.writerow(["donor", "subclass", "supertype", "umis"] + GENES)
        for i in range(n):
            w.writerow([donor, sub[i], sup[i], int(umis[i])] + [int(counts[g][i]) for g in GENES])
    print(donor, n, "cells", flush=True)
with open(f"{ROOT}/manifest.csv", "w", newline="") as fh:
    w = csv.writer(fh); w.writerow(["key", "bytes"]); w.writerows(manifest)
print("done")
