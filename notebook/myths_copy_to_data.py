"""Writes Part 2 ("Myth busting") and Part 3 ("Deep dive") into data/seaad-mtg.json straight from notebook/specs/09_copy.md.

    python3 notebook/myths_copy_to_data.py

Nothing is retyped: the four screens, the six data steps and the glossary additions all come from the copy file, with the inline
syntax (**strong**, [[term]], {cell:id}, ==marker==) left as written. [verify] marks are removed from the text on screen and listed
in notebook/accuracy_register.md. Only insights, dataSteps, video.heading/finalLabel/footnote and glossary are touched.
"""
import json, os, re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = open(f"{ROOT}/notebook/specs/09_copy.md").read()
DATA = f"{ROOT}/data/seaad-mtg.json"
VERIFY = []

def clean(where, text):
    t = re.sub(r"\s+", " ", " ".join(x.strip() for x in (text if isinstance(text, list) else [text]))).strip()
    if "[verify]" in t:
        t = re.sub(r"\s*\[verify\]\s*", " ", t).strip()
        VERIFY.append((where, t))
    return t.replace("'", "’")

STOP = re.compile(r"^(graphic labels|disc lines|group labels|control labels|knot[.a-z]*|note|next pill|myth|headline|body|steps|line under|brain labels|final pill|heading under)\b", re.I)


def block(lines, keys):
    """key: value, with following unindented lines that are not a new key joined on."""
    out, cur = {}, None
    pat = re.compile(r"^\s*(" + "|".join(re.escape(k) for k in keys) + r")\s*:\s*(.*)$")
    for ln in lines:
        m = pat.match(ln)
        if m:
            cur = m.group(1); out[cur] = [m.group(2)]
        elif cur is not None and ln.strip() and not ln.startswith(("#", "=")) and not re.match(r"^\s{2}\S", ln) and not STOP.match(ln):
            out[cur].append(ln)
        elif not ln.strip():
            cur = None
    return out

def sub_lines(lines, after):
    """the indented 'name: text' lines under a heading such as 'disc lines (shown on tap):'"""
    out, on = [], False
    for ln in lines:
        if ln.strip().startswith(after):
            on = True; continue
        if on:
            if re.match(r"^\s{2,}\S", ln): out.append(ln.strip())
            elif ln.strip(): break
    return out

part2 = SRC.split("PART 2 ")[1].split("PART 3 ")[0]
part3 = SRC.split("PART 3 ")[1].split("Glossary additions")[0]
gloss = SRC.split("Glossary additions ================================")[1]

screens = re.split(r"## Screen \d+\s+id: ([a-z-]+)\n", part2)
SC = {screens[i]: screens[i + 1].split("\n") for i in range(1, len(screens), 2)}
KEYS = ["myth", "headline", "body", "graphic labels", "note", "control labels", "knot.title", "knot.body", "next pill", "knot"]

CELL_OF = {"Excitatory neurons": "l2-3-it", "Inhibitory neurons": "sst", "Immune cells": "microglia-pvm", "Support cells": "astrocyte"}

insights = []
for sid in ("symptoms", "cells-disease", "cells", "one-at-a-time"):
    L = SC[sid]
    b = block(L, KEYS)
    it = {"id": sid, "myth": clean(f"{sid}.myth", b["myth"]), "headline": clean(f"{sid}.headline", b["headline"]), "body": clean(f"{sid}.body", b["body"])}
    labels = [x.strip() for x in clean(f"{sid}.labels", b.get("graphic labels", [""])).split("|") if x.strip()] if "graphic labels" in b else []
    ctrl = [x.strip() for x in clean(f"{sid}.control", b["control labels"]).split("|")] if "control labels" in b else []
    g = {}
    if sid == "symptoms":
        discs = [re.match(r"^(.*?):\s*(.*)$", x).groups() for x in sub_lines(L, "disc lines")]
        g = {"ringLabel": labels[0], "note": labels[-1],
             "discs": [{"name": clean(f"{sid}.disc", n), "line": clean(f"{sid}.disc.line", t)} for n, t in discs]}
    elif sid == "cells-disease":
        g = {"levels": ctrl, "note": clean(f"{sid}.note", b["note"])}
    elif sid == "cells":
        groups = []
        for x in sub_lines(L, "group labels"):
            plain, sci, job = [p.strip() for p in x.split(" / ")]   # the scientific names contain slashes (L2/3 IT)
            groups.append({"plain": clean(f"{sid}.group", plain), "sci": clean(f"{sid}.group.sci", sci), "job": clean(f"{sid}.group.job", job), "cellType": CELL_OF[plain]})
        g = {"groups": groups}
    elif sid == "one-at-a-time":
        g = {"labels": labels, "controls": ctrl}
    it["graphic"] = g
    if "knot.title" in b:
        k = {"label": "Unravel this", "title": clean(f"{sid}.knot.title", b["knot.title"]), "body": clean(f"{sid}.knot.body", b["knot.body"])}
        caps = [c.strip() for c in sub_lines(L, "knot.scenes")]
        if caps:
            k["steps"] = [{"scene": s, "caption": clean(f"{sid}.knot.caption", c)} for s, c in zip(("plaque", "tangle"), caps)]
        it["knot"] = k
    else:
        it["knot"] = None
    if "next pill" in b:
        it["nextLabel"] = clean(f"{sid}.next", b["next pill"])
    insights.append(it)

# ---- Part 3
p3 = block(part3.split("\n"), ["heading under the opener", "line under step 6", "brain labels", "final pill", "steps (six)"])
steps = [clean(f"dataSteps[{i}]", m.group(1)) for i, m in enumerate(re.finditer(r"^\d+\.\s*(.*)$", part3, re.M))]
assert len(steps) == 6, steps
brain = [x.strip() for x in clean("brain", p3["brain labels"]).split("|")]

data = json.load(open(DATA))
old_alt = {x["id"]: x.get("alt") for x in data["insights"]}
ALT = {   # what each drawing shows, for a screen reader
    "symptoms": "A ring labelled dementia, holding four labelled discs: Alzheimer’s disease, the largest, with vascular, Lewy body and frontotemporal dementia.",
    "cells-disease": "A network of neurons. As the pathology level rises, links fade, neurons dim and immune cells gather.",
    "cells": "Four labelled groups of cells: excitatory neurons with long links, inhibitory neurons with short blunt links, branching immune cells, and wrapping support cells.",
    "one-at-a-time": "The same cells shown twice: blurred into one grey average, and separated into their four coloured types.",
}
for it in insights:
    it["alt"] = ALT[it["id"]]
    void = old_alt
data["insights"] = insights
data["dataSteps"] = [{"caption": s, "alt": a} for s, a in zip(steps, [
    "A side view of the brain.",
    "Four columns, one for each pathology level, filling with the real number of donors.",
    "A small block lifts out of the temporal lobe.",
    "The block breaks into individual nuclei.",
    "One nucleus opens to show short strands being counted.",
    "The nuclei gather into a single dot that drops on to a chart.",
])]
data["video"]["heading"] = clean("video.heading", p3["heading under the opener"])
data["video"]["footnote"] = clean("video.footnote", p3["line under step 6"])
data["video"]["finalLabel"] = clean("video.final", p3["final pill"])
data["video"]["brainLabels"] = {"lobe": brain[0], "sample": brain[1]}

terms = {g["term"].lower(): g for g in data["glossary"]}
for ln in gloss.strip().split("\n"):
    m = re.match(r"^([^:]+):\s*(.*)$", ln.strip())
    if not m: continue
    term, plain = m.group(1).strip(), clean("glossary", m.group(2))
    if term.lower() in terms: terms[term.lower()]["plain"] = plain
    else: data["glossary"].append({"term": term, "plain": plain})
json.dump(data, open(DATA, "w"), indent=1, ensure_ascii=False)

reg = f"{ROOT}/notebook/accuracy_register.md"
rows = "".join(f"| {w} | {t} | unverified |\n" for w, t in VERIFY)
text = open(reg).read().rstrip() + "\n" + rows
open(reg, "w").write(text)
print(len(VERIFY), "[verify] lines from 09_copy.md")
for w, t in VERIFY: print(" ", w, "|", t[:80])
