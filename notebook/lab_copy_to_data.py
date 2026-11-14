"""Writes the lab wording into data/seaad-mtg.json straight from notebook/specs/05_lab_copy.md, so nothing is retyped.

    python3 notebook/lab_copy_to_data.py

- joins the file's wrapped lines, removes the [verify] marks from on-screen text and lists every such line in notebook/accuracy_register.md
- fills lab.* (shared wording) and caseStudies[] (three investigations); the short interface words (pill labels, step labels) come from
  notebook/specs/05_lab.md and 00_lab_design.md and are stored under lab.ui
- changes nothing else in the data file
"""
import json, re, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = open(f"{ROOT}/notebook/specs/05_lab_copy.md").read().split("\n")
DATA = f"{ROOT}/data/seaad-mtg.json"
VERIFY = []   # (where, text)

def squash(parts):
    return re.sub(r"\s+", " ", " ".join(p.strip() for p in parts if p.strip())).strip()

def split_blocks(lines, keys):
    """key: text, with the following lines that are not a new key joined on as continuation."""
    out, cur = {}, None
    pat = re.compile(r"^\s*(" + "|".join(re.escape(k) for k in keys) + r")\s*:\s*(.*)$")
    for ln in lines:
        m = pat.match(ln)
        if m:
            cur = m.group(1); out[cur] = [m.group(2)]
        elif cur is not None and ln.strip() and not ln.startswith("===") and not ln.startswith("Methods ") and not ln.startswith("Verdict ") and not ln.startswith("Abstract templates"):
            out[cur].append(ln)
    return out

def clean(where, text):
    t = squash(text if isinstance(text, list) else [text])
    t = t.replace("'", "\u2019")   # the site's own apostrophe
    if "[verify]" in t:
        VERIFY.append((where, t.replace("[verify]", "").strip()))
        t = t.replace("[verify]", "").strip()
    return t

# ---- split the file into its three regions
txt = "\n".join(SRC)
shared_part = txt.split("SHARED WORDING (lab.* keys)")[1].split("INVESTIGATION 01")[0]
shared_lines = shared_part.split("\n")
inv_parts = re.split(r"={20,}\nINVESTIGATION \d+\s+id: (\w+)\n={20,}\n", txt)
invs = {inv_parts[i]: inv_parts[i + 1] for i in range(1, len(inv_parts), 2)}

# ---- shared wording
SHARED_KEYS = ["heading", "intro", "stepNames", "h0Explainer", "predictingNull", "lockWarning", "lockedNote", "checkInvite", "lopsided", "resample",
               "resampleExplain", "exploratoryLabel", "teachingNote", "readout labels (mono, capitals)", "arrow labels", "limit marks", "donor card",
               "abstractTitle", "abstractNote"]
head = shared_part.split("Methods paragraphs shared by all three")[0]
sh = {k: clean("lab." + k, v) for k, v in split_blocks(head.split("\n"), SHARED_KEYS).items()}
sh["stepNames"] = [x.strip() for x in sh["stepNames"].split("|")]
pipes = lambda k: [x.strip() for x in sh.pop(k).split("|")]
READOUT = pipes("readout labels (mono, capitals)")   # Median {{firstGroup}} | Median {{lastGroup}} | Change | Donors compared | Evidence
ARROWS = pipes("arrow labels")                       # You predicted | Observed
MARKS = pipes("limit marks")                         # Applies | Does not apply
DONOR_CARD = sh.pop("donor card")

mpart = shared_part.split("Methods paragraphs shared by all three")[1].split("Methods check (same for all three):")[0]
methods_shared = {k: clean("methods." + k, v) for k, v in split_blocks(mpart.split("\n"), ["participants", "tissue", "analysis"]).items()}
cpart = shared_part.split("Methods check (same for all three):")[1].split("Verdict wording")[0]
chk = {k: clean("methods.check." + k, v) for k, v in split_blocks(cpart.split("\n"), ["question", "options", "correct", "right", "wrong"]).items()}
chk["options"] = [x.strip() for x in chk["options"].split("|")]

vpart = shared_part.split("Verdict wording (results step). Line 1 is the decision; line 2 is about the hypothesis.")[1].split("Abstract templates")[0]
verdicts, cur = {}, None
for ln in vpart.split("\n"):
    m = re.match(r"^(supported|contradicted|differenceFound|notSupported|notSupportedTrend|consistentNotProven)\b[^:]*:\s*$", ln)
    if m: cur = m.group(1); verdicts[cur] = []
    elif cur and ln.strip(): verdicts[cur].append(ln.strip())
verdict_out = {}
for k, v in verdicts.items():
    if k == "notSupportedTrend": verdict_out[k] = clean("verdict." + k, v)
    else: verdict_out[k] = {"decision": clean("verdict." + k, v[0]), "body": clean("verdict." + k, v[1:])}

apart = shared_part.split("Abstract templates")[1]
AKEYS = ["aim", "result", "conclusion.supported", "conclusion.contradicted", "conclusion.differenceFound", "conclusion.notSupported", "conclusion.consistentNotProven"]
ab = {k: clean("abstract." + k, v) for k, v in split_blocks(apart.split("\n")[1:], AKEYS).items()}

# ---- the investigations
def parse_inv(iid, body):
    lines = body.split("\n")
    KEYS = ["plainTitle", "pickerLine", "measurePhrase", "intro.background", "intro.known", "intro.gap", "aims.aim", "aims.h0", "aims.question", "aims.h1.up",
            "aims.h1.same", "aims.h1.down", "methods.measure", "results.look", "results.shows", "results.exploratory", "results.exploratoryShows", "discussion.claim",
            "discussion.limits (select all that apply)", "discussion.published", "discussion.next", "abstract.background"]
    # claim blanks and limits are indented sub-blocks: cut them out of the flat parse first
    blocks = split_blocks([l for l in lines if not re.match(r"^\s{2,}(b\d (options|right|wrong)|\d\.)", l) and not re.match(r"^\s{4,}\S", l)], KEYS)
    d = {k: clean(f"{iid}.{k}", v) for k, v in blocks.items() if not k.startswith("discussion.limits")}
    # the claim: text with [b1] / [b2], then the options for each blank
    claim_lines, in_claim = [], False
    blanks = {}
    cur = None
    for ln in lines:
        if ln.startswith("discussion.claim:"): in_claim = True; claim_lines.append(ln.split(":", 1)[1]); continue
        if in_claim:
            m = re.match(r"^\s{2}(b\d) (options|right|wrong):\s*(.*)$", ln)
            if m:
                cur = (m.group(1), m.group(2)); blanks.setdefault(m.group(1), {})[m.group(2)] = [m.group(3)]; continue
            if cur and re.match(r"^\s{2,}\S", ln) and not re.match(r"^discussion\.", ln):
                blanks[cur[0]][cur[1]].append(ln); continue
            if re.match(r"^discussion\.", ln): in_claim = False
            elif ln.strip() and not cur: claim_lines.append(ln)
    claim_text = clean(f"{iid}.discussion.claim", claim_lines)
    blank_defs = {}
    for b, parts in blanks.items():
        opt = squash(parts["options"]); o, c = re.split(r"\s+correct:\s*", opt)
        blank_defs[b] = {"options": [x.strip() for x in o.split("|")], "correct": c.strip(), "right": clean(f"{iid}.{b}.right", parts["right"]), "wrong": clean(f"{iid}.{b}.wrong", parts["wrong"])}
    segs = re.split(r"\[(b\d)\]", claim_text)
    claim_parts = []
    for i, sgm in enumerate(segs):
        if i % 2 == 0:
            if sgm: claim_parts.append(sgm.strip() if i == 0 else sgm)
        else: claim_parts.append(dict({"blank": sgm}, **blank_defs[sgm]))
    # limits
    limits, cur_item, in_lim = [], None, False
    for ln in lines:
        if ln.startswith("discussion.limits"): in_lim = True; continue
        if in_lim:
            if re.match(r"^discussion\.", ln): break
            m = re.match(r"^\s{2}(\d)\.\s*(.*)$", ln)
            if m: limits.append([m.group(2)]); continue
            if limits and ln.strip(): limits[-1].append(ln)
    lim_out = []
    for i, parts in enumerate(limits):
        t = squash(parts)
        m = re.match(r"^(.*?)\s+(applies|does not apply)\.\s+reason:\s*(.*)$", t)
        lim_out.append({"statement": clean(f"{iid}.limits[{i}]", m.group(1)), "applies": m.group(2) == "applies", "reason": clean(f"{iid}.limits[{i}].reason", m.group(3))})
    nxt = d.pop("discussion.next")
    nm = re.match(r"^(.*?)\s*\(explore preset:\s*(.*?)\)\s*$", nxt)
    return d, claim_parts, lim_out, nm.group(1).strip(), nm.group(2).strip()

PRESET = {  # the copy file's words for the Solo explore dials, as ids in the data
    "sst / share / tau stage": {"cellType": "sst", "metric": "share-neurons", "grouping": "braak"},
    "astrocyte / APOE / pathology level": {"cellType": "astrocyte", "metric": "APOE", "grouping": "adnc"},
    "l5-it / share / pathology level": {"cellType": "l5-it", "metric": "share-neurons", "grouping": "adnc"},
}
VIEWS = {"sst": [{"metric": "share-neurons", "cellType": "sst"}],
         "microglia": [{"metric": "TREM2", "cellType": "microglia-pvm"}, {"metric": "APOE", "cellType": "microglia-pvm"}],
         "layers": [{"metric": "share-neurons", "cellType": "l2-3-it"}]}

data = json.load(open(DATA))
old = {c["id"]: c for c in data["caseStudies"]}
new_cases = []
for iid in ("sst", "microglia", "layers"):
    d, claim_parts, limits, nxt_text, nxt_preset = parse_inv(iid, invs[iid])
    url = "https://doi.org/10.1038/s41593-024-01774-5"
    case = {
        "id": iid, "title": old[iid]["title"], "plainTitle": d["plainTitle"], "pickerLine": d["pickerLine"], "measurePhrase": d["measurePhrase"],
        "views": VIEWS[iid], "grouping": "adnc",
        "intro": {"background": d["intro.background"], "known": d["intro.known"], "gap": d["intro.gap"]},
        "aims": {"aim": d["aims.aim"], "h0": d["aims.h0"], "question": d["aims.question"], "h1": {"up": d["aims.h1.up"], "same": d["aims.h1.same"], "down": d["aims.h1.down"]}},
        "methods": {"participants": methods_shared["participants"], "tissue": methods_shared["tissue"], "measure": d["methods.measure"], "analysis": methods_shared["analysis"], "check": chk},
        "results": {"look": d["results.look"], "shows": d["results.shows"]},
        "discussion": {"claim": {"parts": claim_parts}, "limits": {"options": limits, "correct": [l["applies"] for l in limits]},
                       "published": d["discussion.published"], "publishedUrl": url, "next": nxt_text, "nextPreset": PRESET[nxt_preset]},
        "abstract": {"background": d["abstract.background"], "aim": ab["aim"], "result": ab["result"],
                     "conclusion": {k.split(".")[1]: v for k, v in ab.items() if k.startswith("conclusion.")}},
    }
    if "results.exploratory" in d:
        case["results"]["exploratory"] = d["results.exploratory"]; case["results"]["exploratoryShows"] = d["results.exploratoryShows"]
    new_cases.append(case)
data["caseStudies"] = new_cases

# ---- lab.*: the new shared wording replaces the old simulation wording
lab = data["lab"]
keep = ["donorTitle", "tableColumns", "nLabel", "foldWords", "minDonorsPerGroup", "launchpads", "builder", "snapshotLabel", "snapshotTitle", "snapshotQuestion", "snapshotDone", "snapshotBridge",
        "exportLabel", "effectLabel", "effectNote", "effectWords", "tooFewLabel", "tooFewNote", "dLabel", "dNote", "effectUnit", "noRatioLabel", "noRatioNote", "uLabel", "uPLabel", "uNote",
        "sizesLabel", "sizesNote", "dotNote", "statsHeading", "explainLabels", "curiousLabel", "toExplore", "trendWords", "pValueLabel", "stepLabels", "chooseLabel"]
lab_new = {k: lab[k] for k in keep if k in lab}
for k, v in sh.items(): lab_new[k] = v
lab_new["verdicts"] = verdict_out
lab_new["ui"] = {
    # short interface words, taken as written from notebook/specs/05_lab.md and 00_lab_design.md
    "pills": {"setAim": "Set the aim", "lock": "Lock my hypothesis", "run": "Run the analysis", "discuss": "Discuss", "second": "Look at a second gene", "next": "Next investigation", "own": "Ask your own question"},
    "intro": {"background": "Background", "known": "What is known", "gap": "The gap"},
    "aims": {"aim": "Aim", "h0": "Null hypothesis", "h1": "Your hypothesis", "up": "Higher", "same": "No difference", "down": "Lower"},
    "methods": {"participants": "Participants", "tissue": "Tissue", "measure": "Measure", "analysis": "Analysis", "pipeline": ["Donors", "Tissue", "Nuclei", "One value per donor"]},
    "check": {"label": "Check", "none": "None", "age": "Age band", "sex": "Sex", "apoe": "APOE4", "resample": "Resample"},
    "discussion": {"conclusion": "Your conclusion", "limitations": "Limitations", "published": "The published study", "next": "Next question", "checkButton": "Check", "applies": MARKS[0], "notApplies": MARKS[1]},
    "abstract": {"copy": "Copy", "save": "Save to my findings"},
    "evidence": {"label": READOUT[4], "tooFew": "Too few donors", "detected": "Difference detected", "suggestive": "Suggestive", "none": "No clear difference"},
    "common": {"back": "Back", "showTable": "Show as table"},
    "readout": {"first": READOUT[0], "last": READOUT[1], "change": READOUT[2], "donors": READOUT[3], "evidence": READOUT[4]},
    "arrows": {"predicted": ARROWS[0], "observed": ARROWS[1]},
    "donorCard": DONOR_CARD,
    "hypothesis": {"up": "higher", "same": "no different", "down": "lower"},
    "trend": {"up": "higher", "same": "about the same", "down": "lower"},
    "verdictWords": {"supported": "supported", "contradicted": "contradicted", "differenceFound": "difference found", "notSupported": "not supported", "consistentNotProven": "consistent, not proven"},
}
data["lab"] = lab_new
json.dump(data, open(DATA, "w"), indent=1, ensure_ascii=False)

# ---- the accuracy register
rows = "\n".join(f"| {w} | {t} | unverified |" for w, t in VERIFY)
open(f"{ROOT}/notebook/accuracy_register.md", "w").write(f"""# Accuracy register

Lines from `notebook/specs/05_lab_copy.md` that were marked [verify]. Each must be checked against the published study
(Gabitto et al. (2024) Nature Neuroscience, https://doi.org/10.1038/s41593-024-01774-5) before `meta.PLACEHOLDER` is turned off.
The marks are removed from the text on screen; this file is where they live now.

| Where | Line | Status |
|---|---|---|
{rows}
""")
print(len(VERIFY), "[verify] lines")
for w, t in VERIFY: print(" ", w, "|", t[:70])
