"""Check a data file against the contract Unravel expects.

Usage:  python3 notebook/validate_contract.py data/seaad-mtg.json
Exits 0 when the file is safe to load, 1 otherwise. Warnings do not fail the check.

The v5 writing rules are reported under "writing:" for Giulio to fix by hand. They never fail the check, because the
fix is a rewording, and the science is not reworded by the code or by Claude.
"""
import json
import re
import sys

TOKENS = {
    "prizeValue", "wordsMin", "wordsMax", "donorTotal", "cellsTotal", "deadline",
    "metricLabel", "cellLabel", "groupingLabel", "unit", "firstGroup", "lastGroup", "medianFirst", "medianLast",
    "nDonors", "trend", "prediction", "donorId", "value", "age", "sex", "n",
    "nFirst", "nLast", "pValue", "held", "hypothesis", "foldWords", "group", "kind", "variable", "measurePhrase", "medianFirstShort", "medianLastShort", "metricLower", "groupingShort", "foldTimes", "foldPct", "diffMedians", "minDonors",
    "answered", "total", "score", "count", "target", "src",
}
SECTION_IDS = {"question", "video", "poll", "pivot", "lab", "explore", "further"}
TINTS = {"coral", "cream", "peri", "rose"}
PAGES = {"prize", "ucas", "teachers"}
TOKEN = re.compile(r"\{\{\s*([A-Za-z0-9]+)\s*\}\}")


def is_text(v):
    return isinstance(v, str) and v.strip() != ""


def is_num(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool)


def strings(node, path=""):
    if isinstance(node, str):
        yield path, node
    elif isinstance(node, dict):
        for k, v in node.items():
            yield from strings(v, f"{path}.{k}" if path else k)
    elif isinstance(node, list):
        for i, v in enumerate(node):
            yield from strings(v, f"{path}[{i}]")


def check_passage(where, passage, errors, warnings):
    for i, part in enumerate(passage.get("parts") or []):
        kind = part.get("type") if isinstance(part, dict) else None
        at = f"{where}.parts[{i}]"
        if kind == "text":
            if not is_text(part.get("text")):
                errors.append(f"{at}: a text part needs text")
        elif kind == "blank":
            options = part.get("options")
            if not isinstance(options, list) or not 2 <= len(options) <= 4:
                errors.append(f"{at}: a blank needs 2 to 4 options")
                continue
            c = part.get("correct")
            if not isinstance(c, int) or isinstance(c, bool) or not 0 <= c < len(options):
                errors.append(f"{at}: correct must be the position of the right option, counting from 0")
            fb = part.get("feedback") or {}
            if not is_text(fb.get("right")) or not is_text(fb.get("wrong")):
                warnings.append(f"{at}: feedback should have both right and wrong")
        elif kind != "break":
            errors.append(f"{at}: type must be text, blank or break")


def check(doc):
    errors, warnings = [], []
    meta = doc.get("meta") or {}
    for key in ("title", "dataset", "citation", "licence", "accessed"):
        if not is_text(meta.get(key)):
            errors.append(f"meta.{key} is missing")
    if not (isinstance(meta.get("donorTotal"), dict) and is_text(meta["donorTotal"].get("unit"))):
        errors.append("meta.donorTotal must be {value, unit}")
    if meta.get("PLACEHOLDER"):
        warnings.append("meta.PLACEHOLDER is true: this file must not go in front of students")

    donors = doc.get("donors") or []
    n = len(donors)
    if not n:
        errors.append("donors is empty: the Data Lab is hidden")
    donor_ids = [d.get("id") for d in donors]
    if len(set(donor_ids)) != len(donor_ids):
        errors.append("donor ids are not unique")
    for d in donors:
        for bad in ("name", "dob", "dateOfBirth", "postcode"):
            if bad in d:
                errors.append(f"donor {d.get('id')}: remove the field '{bad}'")

    cells = {c.get("id") for c in doc.get("cellTypes") or []}
    metrics = {m.get("id"): m for m in doc.get("metrics") or []}
    for mid, m in metrics.items():
        if not is_text(m.get("unit")):
            errors.append(f"metrics.{mid}: no unit; every number needs one")
        if not is_text(m.get("label")):
            errors.append(f"metrics.{mid}: no label")
    groupings = {g.get("id"): g for g in doc.get("groupings") or []}
    for gid, g in groupings.items():
        key = g.get("key")
        present = {str(d.get(key)) for d in donors if key in d}
        if donors and not present:
            errors.append(f"groupings.{gid}: no donor has the field '{key}'")
        order = [str(x) for x in g.get("order") or []]
        if order and present - set(order):
            errors.append(f"groupings.{gid}: donors have values missing from order: {sorted(present - set(order))}")
    confs = {c.get("id"): c for c in doc.get("confounders") or []}
    for cid, c in confs.items():
        if donors and not any(c.get("key") in d for d in donors):
            errors.append(f"confounders.{cid}: no donor has the field '{c.get('key')}'")

    have = set()
    for i, s in enumerate(doc.get("series") or []):
        pair = (s.get("metric"), s.get("cellType"))
        if pair in have:
            errors.append(f"series[{i}]: {pair} appears twice")
        have.add(pair)
        if s.get("metric") not in metrics:
            errors.append(f"series[{i}]: unknown metric {s.get('metric')}")
        if s.get("cellType") not in cells:
            errors.append(f"series[{i}]: unknown cell type {s.get('cellType')}")
        vals = s.get("values") or []
        if len(vals) != n:
            errors.append(f"series[{i}] {pair}: {len(vals)} values for {n} donors; they must line up one to one")
        if any(v is not None and not is_num(v) for v in vals):
            errors.append(f"series[{i}] {pair}: values must be numbers (or null for a missing donor)")

    def check_question(where, q):
        if (q.get("metric"), q.get("cellType")) not in have:
            errors.append(f"{where}: no series for {q.get('metric')} in {q.get('cellType')}")
        if "grouping" in q and q["grouping"] not in groupings:
            errors.append(f"{where}: unknown grouping {q.get('grouping')}")

    for i, cs in enumerate(doc.get("caseStudies") or []):
        at = f"caseStudies[{i}]"
        if cs.get("grouping") not in groupings:
            errors.append(f"{at}: unknown grouping {cs.get('grouping')}")
        if not cs.get("views"):
            errors.append(f"{at}: needs at least one view")
        for j, v in enumerate(cs.get("views") or []):
            check_question(f"{at}.views[{j}]", v)
        for c in cs.get("confounders") or []:
            if c not in confs:
                errors.append(f"{at}: unknown confounder {c}")
        for o in (cs.get("predict") or {}).get("options") or []:
            if o.get("id") not in ("up", "same", "down"):
                errors.append(f"{at}: predict option ids must be up, same or down")
        if cs.get("takeaway"):
            check_passage(f"{at}.takeaway", cs["takeaway"], errors, warnings)
    for i, pad in enumerate((doc.get("lab") or {}).get("launchpads") or []):
        check_question(f"lab.launchpads[{i}]", pad)

    # home-page sections: ids must be known and unique; removing one removes it from the page
    seen = set()
    for i, sec in enumerate(doc.get("sections") or []):
        sid = sec.get("id") if isinstance(sec, dict) else None
        if sid not in SECTION_IDS:
            errors.append(f"sections[{i}]: unknown id {sid!r}; the code knows {sorted(SECTION_IDS)}")
        elif sid in seen:
            errors.append(f"sections[{i}]: id {sid!r} appears twice")
        seen.add(sid)
        if not is_text((sec or {}).get("name")):
            errors.append(f"sections[{i}]: needs a name")
        if (sec or {}).get("tint") is not None and sec.get("tint") not in TINTS:
            errors.append(f"sections[{i}]: tint must be one of {sorted(TINTS)}")

    # the language split: a plain-English label may simplify a term but never swap Alzheimer's for dementia
    for kind in ("groupings", "cellTypes", "metrics", "confounders"):
        for x in doc.get(kind) or []:
            plain, lab = str(x.get("plainLabel") or ""), str(x.get("label") or "")
            if "dementia" in plain.lower() and "dementia" not in lab.lower():
                errors.append(f"{kind}.{x.get('id')}: plainLabel says 'dementia' but label does not ({plain!r})")
    for i, t in enumerate(doc.get("terms") or []):
        if "dementia" in str(t.get("plain") or "").lower() and "dementia" not in str(t.get("research") or "").lower():
            errors.append(f"terms[{i}]: plain says 'dementia' but the research term does not")
    for i, cs in enumerate(doc.get("caseStudies") or []):
        plain, lab = str(cs.get("plainTitle") or ""), str(cs.get("title") or "")
        if "dementia" in plain.lower() and "dementia" not in lab.lower():
            errors.append(f"caseStudies[{i}]: plainTitle says 'dementia' but title does not")

    # section 003: four insight screens; each shows a headline and a body, a graphic, one Next pill, and (on three) a knot
    IDS = ["symptoms", "cells-disease", "cells", "one-at-a-time"]
    if [i.get("id") for i in doc.get("insights") or []] != IDS:
        errors.append(f"insights: section 003 has exactly these four screens, in order: {IDS}")
    cell_ids = {c.get("id") for c in doc.get("cellTypes") or []}
    for i, it in enumerate(doc.get("insights") or []):
        at = f"insights[{i}]"
        for key in ("myth", "headline", "body", "alt"):
            if not is_text(it.get(key)):
                errors.append(f"{at}.{key}: needs text")
        g = it.get("graphic") or {}
        if it.get("id") == "symptoms":
            if not is_text(g.get("ringLabel")) or not is_text(g.get("note")):
                errors.append(f"{at}.graphic: the ring needs a label and a note")
            if len(g.get("discs") or []) != 4:
                errors.append(f"{at}.graphic.discs: four labelled discs")
            for j, dsc in enumerate(g.get("discs") or []):
                if not (is_text(dsc.get("name")) and is_text(dsc.get("line"))):
                    errors.append(f"{at}.graphic.discs[{j}]: needs a name and a line")
        if it.get("id") == "cells-disease":
            if len(g.get("levels") or []) != 4 or not is_text(g.get("note")):
                errors.append(f"{at}.graphic: four pathology levels and a note")
        if it.get("id") == "cells":
            if len(g.get("groups") or []) != 4:
                errors.append(f"{at}.graphic.groups: four labelled groups")
            for j, gr in enumerate(g.get("groups") or []):
                if not (is_text(gr.get("plain")) and is_text(gr.get("sci")) and is_text(gr.get("job"))):
                    errors.append(f"{at}.graphic.groups[{j}]: needs a plain name, a scientific name and a job")
                if gr.get("cellType") not in cell_ids:
                    errors.append(f"{at}.graphic.groups[{j}]: cellType {gr.get('cellType')!r} is not a cell type")
        if it.get("id") == "one-at-a-time":
            if len(g.get("labels") or []) != 2 or len(g.get("controls") or []) != 2:
                errors.append(f"{at}.graphic: two view labels and two control labels")
            if not is_text(it.get("nextLabel")):
                errors.append(f"{at}.nextLabel is missing")
        # Part 2 explains dementia and cells, not the proteins: those words belong in screen 2's knot only
        for path, text in lab_strings(it, at):
            if ".knot" in path:
                continue
            m = re.search(r"\b(amyloid|tau|plaque|plaques|tangle|tangles)\b", text, re.I)
            if m:
                errors.append(f"{path}: {m.group(0)!r} belongs only in the knot on the cells-disease screen")
        for key in ("headline", "body"):
            if "%" in str(it.get(key) or ""):
                errors.append(f"{at}.{key}: no percentages in the insight screens")
        knot = it.get("knot")
        if knot is not None:
            for key in ("label", "title"):
                if not is_text(knot.get(key)):
                    errors.append(f"{at}.knot.{key}: needs text (or set knot to null)")
            if not (is_text(knot.get("body")) or knot.get("steps") or knot.get("lines")):
                errors.append(f"{at}.knot: needs a body, steps or lines")
            known = {c.get("id") for c in doc.get("cellTypes") or []}
            for ln in knot.get("lines") or []:
                if ln.get("cellType") not in known:
                    errors.append(f"{at}.knot.lines: cellType {ln.get('cellType')!r} is not a cell type in the data")
    if len(doc.get("insights") or []) != 4:
        errors.append("insights: section 003 is built from exactly four insights")
    for i, door in enumerate((doc.get("further") or {}).get("doors") or []):
        if door.get("page") not in PAGES or not doc.get(door.get("page")):
            errors.append(f"further.doors[{i}].page {door.get('page')!r} is not a page that exists ({sorted(PAGES)})")

    poll = doc.get("poll") or {}
    for i, item in enumerate(poll.get("items") or []):
        at = f"poll.items[{i}]"
        if item.get("correct") not in ("true", "false", "dk"):
            errors.append(f"{at}: correct must be true, false or dk")
        if not is_text(item.get("why")):
            errors.append(f"{at}: needs a why line, the one plain sentence shown under the statement on the results screen")
        elif "%" in item["why"]:
            errors.append(f"{at}.why: no percentages anywhere in the poll")
    for key in ("benchmark", "benchmarkUnit", "benchmarkLabel", "benchmarkSource", "benchmarkSourceUrl", "resultCompare", "resultGap"):
        if key in poll or any(key in (i or {}) for i in poll.get("items") or []):
            errors.append(f"poll.{key}: the poll shows no comparison or statistic; remove it")

    prize = doc.get("prize") or {}
    if prize:
        if not (is_num(prize.get("wordsMin")) and is_num(prize.get("wordsMax")) and prize["wordsMin"] < prize["wordsMax"]):
            errors.append("prize.wordsMin and prize.wordsMax must be numbers, min below max")
        levels = prize.get("rubricLevels") or []
        for r in prize.get("rubric") or []:
            if len(r.get("levels") or []) != len(levels):
                errors.append(f"prize.rubric '{r.get('criterion')}': needs one description per level ({len(levels)})")

    config = doc.get("config") or {}
    for key in ("pollEndpoint", "essayFormUrl", "teacherFormUrl", "teacherPackUrl"):
        v = config.get(key)
        if is_text(v) and v != "PLACEHOLDER" and not v.startswith("https://"):
            errors.append(f"config.{key} must start with https://")
    if is_text(config.get("pollEndpoint")) and config["pollEndpoint"].startswith("https://"):
        warnings.append("config.pollEndpoint is set: poll answers and class codes now leave the device. Check the privacy wording.")

    check_video(doc, errors, warnings)
    check_explain(doc, errors, warnings)
    check_lab(doc, errors, warnings)
    check_rich(doc, errors, warnings)
    check_glossary(doc, errors, warnings)

    placeholders = 0
    for path, text in strings(doc):
        if "PLACEHOLDER" in text and (path != "meta.placeholderNotice" or (doc.get("meta") or {}).get("PLACEHOLDER") is not True):
            placeholders += 1
        for name in TOKEN.findall(text):
            if name not in TOKENS:
                errors.append(f"{path}: unknown token {{{{{name}}}}}")
    if placeholders and (doc.get("meta") or {}).get("PLACEHOLDER") is not True:
        # the footer note and #check only exist while the flag is on: with it off, a visitor could read PLACEHOLDER unwarned
        errors.append(f"{placeholders} pieces of text still say PLACEHOLDER but meta.PLACEHOLDER is not true. Finish the prose first, or put the flag back on")
    elif placeholders:
        warnings.append(f"{placeholders} pieces of text still say PLACEHOLDER")
    for key in ("caseStudies", "explore"):
        for path, text in strings({key: doc.get(key)}):
            if re.search(r"\b(causes?|caused|causing|leads? to|led to|drives?|driven by|results? in)\b", text, re.I):
                warnings.append(f"writing: {path}: says cause. One snapshot per donor shows association only: use “higher in people with…”")
    for g in doc.get("groupings") or []:
        # "Braak" is a word students have not met: allowed only in drawerLine, never in a label, axis or band name
        for field in ("label", "plainLabel", "axisTitle", "explainer"):
            if re.search(r"braak", str(g.get(field) or ""), re.I):
                errors.append(f"groupings[{g.get('id')}].{field}: the word Braak may only appear in drawerLine")
        for name in list(g.get("order") or []) + list((g.get("bandNotes") or {}).values()) + list(g.get("ends") or []):
            if re.search(r"braak", str(name), re.I):
                errors.append(f"groupings[{g.get('id')}]: the word Braak may only appear in drawerLine (found in '{name}')")
    mdp = (doc.get("lab") or {}).get("minDonorsPerGroup")
    if not (is_num(mdp) and mdp >= 5):
        errors.append("lab.minDonorsPerGroup must be a number, 5 or more (the fewest donors a group may have before an effect size is shown)")
    return errors, warnings


RICH = re.compile(r"\*\*([^*]+)\*\*|\[\[([^\]]+)\]\]|\{cell:([a-z0-9-]+)(?:\|([^}]*))?\}|==([^=]+)==")


def check_rich(doc, errors, warnings):
    """The inline syntax in copy: **strong**, [[glossary term]], {cell:id} or {cell:id|words}, ==marker== (one per screen)."""
    terms = {str(g.get("term", "")).lower() for g in doc.get("glossary") or [] if is_text(g.get("term"))}
    cells = {c.get("id") for c in doc.get("cellTypes") or []}
    for c in doc.get("cellTypes") or []:
        if not is_text(c.get("plain")):
            errors.append(f"cellTypes.{c.get('id')}.plain is missing: {{cell:{c.get('id')}}} needs the words to show")
    # a screen is one thing a student sees at once: an insight, a poll statement, one step of one investigation, a page section
    steps = ("intro", "aims", "methods", "results", "discussion", "abstract")

    def screen_of(path):
        parts = path.replace("]", "].").split(".")
        key = parts[0]
        for q in parts[1:]:
            if not q:
                continue
            if "[" in key:
                return key + ("." + q if q in steps else "")
            key += "." + q
        return key

    screens = {}
    for path, text in strings(doc):
        for m in RICH.finditer(text):
            if m.group(2) is not None and m.group(2).lower() not in terms:
                errors.append(f"{path}: [[{m.group(2)}]] is not a glossary term")
            if m.group(3) is not None and m.group(3) not in cells:
                errors.append(f"{path}: {{cell:{m.group(3)}}} is not a cell type id")
            if m.group(5) is not None:
                key = screen_of(path)
                screens.setdefault(key, []).append(path)
    for key, where in sorted(screens.items()):
        if len(where) > 1:
            errors.append(f"{key}: {len(where)} ==marker== highlights ({', '.join(sorted(set(where)))}); at most one sentence per screen may be highlighted")
    for path, text in strings(doc):
        if text.count("**") % 2 or text.count("[[") != text.count("]]") or text.count("==") % 2:
            errors.append(f"{path}: unclosed inline mark (**strong**, [[term]] or ==marker==)")


def check_video(doc, errors, warnings):
    """Section 004: a five-step drawn explainer (dataSteps) and a decorative looping video beside it."""
    v = doc.get("video")
    if not v:
        return
    for key in ("src", "heading", "nextLabel", "finalLabel", "footnote", "pauseLabel", "playLabel"):
        if not is_text(v.get(key)):
            errors.append(f"video.{key} is missing")
    if is_text(v.get("src")) and not v["src"].startswith("assets/video/"):
        errors.append("video.src must be a file in assets/video/ (no outside addresses)")
    for key in ("captions", "transcript", "labels", "cta"):
        if key in v:
            errors.append(f"video.{key}: the film has no captions, transcript or watch-again button any more; remove it")
    steps = doc.get("dataSteps") or []
    if len(steps) != 6:
        errors.append(f"dataSteps: the explainer has exactly six steps, found {len(steps)}")
    for key in ("lobe", "sample"):
        if not is_text(((v.get("brainLabels")) or {}).get(key)):
            errors.append(f"video.brainLabels.{key} is missing")
    for i, st in enumerate(steps):
        at = f"dataSteps[{i}]"
        for key in ("caption", "alt"):
            if not is_text(st.get(key)):
                errors.append(f"{at}.{key}: needs text")
        if "%" in str(st.get("caption") or ""):
            errors.append(f"{at}.caption: no percentages")
    for where, text in [(f"dataSteps[{i}].caption", st.get("caption") or "") for i, st in enumerate(steps)] + [("video.footnote", v.get("footnote") or "")]:
        for name in TOKEN.findall(text):
            if name not in ("donorTotal", "cellsTotal"):
                errors.append(f"{where}: token {{{{{name}}}}} is not one the data section can use (donorTotal, cellsTotal)")


LAB_ALLOWED_DIGITS = ("L2/3", "TREM2", "0.05", "200")
LAB_SHARED = ("heading", "intro", "h0Explainer", "predictingNull", "lockWarning", "lockedNote", "checkInvite", "lopsided", "resample", "resampleExplain",
              "exploratoryLabel", "teachingNote", "abstractTitle", "abstractNote")
LAB_UI = {"pills": ("setAim", "lock", "run", "discuss", "second", "next", "own"), "intro": ("background", "known", "gap"), "aims": ("aim", "h0", "h1", "up", "same", "down"),
          "methods": ("participants", "tissue", "measure", "analysis"), "check": ("label", "none", "age", "sex", "apoe", "resample"),
          "discussion": ("conclusion", "limitations", "published", "next", "checkButton", "applies", "notApplies"), "abstract": ("copy", "save"),
          "evidence": ("label", "tooFew", "detected", "suggestive", "none"), "common": ("back", "showTable"), "readout": ("first", "last", "change", "donors", "evidence"), "arrows": ("predicted", "observed"),
          "hypothesis": ("up", "same", "down"), "trend": ("up", "same", "down"),
          "verdictWords": ("supported", "contradicted", "differenceFound", "notSupported", "consistentNotProven")}
LAB_SKIP = {"id", "blank", "metric", "cellType", "grouping", "publishedUrl", "views", "title", "nextPreset", "applies", "correct"}
IDENT = re.compile(r"\b[A-Za-z]+\d+(?:/\d+)?\b")   # a name that happens to contain a digit (L5, L2/3, TREM2, APOE4) is not a typed number


def lab_strings(obj, path):
    """Every on-screen string in a lab structure, with where it is."""
    if isinstance(obj, str):
        yield path, obj
    elif isinstance(obj, dict):
        for k, val in obj.items():
            if k in LAB_SKIP and not isinstance(val, dict): continue
            if k == "correct" : continue
            yield from lab_strings(val, f"{path}.{k}")
    elif isinstance(obj, list):
        for i, val in enumerate(obj):
            yield from lab_strings(val, f"{path}[{i}]")


def check_lab(doc, errors, warnings):
    """Section 005: three investigations, each a five-step study (introduction, aims, methods, results, discussion)."""
    lab = doc.get("lab") or {}
    cases = doc.get("caseStudies") or []
    if [c.get("id") for c in cases] != ["sst", "microglia", "layers"]:
        errors.append(f"caseStudies: the lab has exactly three investigations, in this order: sst, microglia, layers (found {[c.get('id') for c in cases]})")
    for key in LAB_SHARED:
        if not is_text(lab.get(key)):
            errors.append(f"lab.{key} is missing")
    if not (isinstance(lab.get("stepNames"), list) and len(lab["stepNames"]) == 5 and all(is_text(x) for x in lab["stepNames"])):
        errors.append("lab.stepNames needs five names: introduction, aims, methods, results, discussion")
    vd = lab.get("verdicts") or {}
    for key in ("supported", "contradicted", "differenceFound", "notSupported", "consistentNotProven"):
        if not (is_text((vd.get(key) or {}).get("decision")) and is_text((vd.get(key) or {}).get("body"))):
            errors.append(f"lab.verdicts.{key} needs a decision line and a body")
    if not is_text(vd.get("notSupportedTrend")):
        errors.append("lab.verdicts.notSupportedTrend is missing")
    for group, keys in LAB_UI.items():
        for key in keys:
            if not is_text(((lab.get("ui") or {}).get(group) or {}).get(key)):
                errors.append(f"lab.ui.{group}.{key} is missing")
    if not is_text((lab.get("ui") or {}).get("donorCard")):
        errors.append("lab.ui.donorCard is missing")
    if len((((lab.get("ui") or {}).get("methods") or {}).get("pipeline")) or []) != 4:
        errors.append("lab.ui.methods.pipeline needs four part names")

    def need(where, obj, keys):
        for k in keys:
            if not is_text((obj or {}).get(k)):
                errors.append(f"{where}.{k} is missing")
    for i, cs in enumerate(cases):
        at = f"caseStudies[{i}]"
        need(at, cs, ("plainTitle", "pickerLine", "measurePhrase"))
        need(f"{at}.intro", cs.get("intro"), ("background", "known", "gap"))
        need(f"{at}.aims", cs.get("aims"), ("aim", "h0", "question"))
        need(f"{at}.aims.h1", (cs.get("aims") or {}).get("h1"), ("up", "same", "down"))
        m = cs.get("methods") or {}
        need(f"{at}.methods", m, ("participants", "tissue", "measure", "analysis"))
        ck = m.get("check") or {}
        need(f"{at}.methods.check", ck, ("question", "correct", "right", "wrong"))
        if not (isinstance(ck.get("options"), list) and len(ck["options"]) == 2 and ck.get("correct") in ck["options"]):
            errors.append(f"{at}.methods.check: two options, and the correct one must be one of them")
        need(f"{at}.results", cs.get("results"), ("look", "shows"))
        if cs.get("id") == "microglia":
            need(f"{at}.results", cs.get("results"), ("exploratory", "exploratoryShows"))
            if len(cs.get("views") or []) != 2:
                errors.append(f"{at}: the microglia investigation has a primary and a secondary view")
        d = cs.get("discussion") or {}
        need(f"{at}.discussion", d, ("published", "publishedUrl", "next"))
        parts = (d.get("claim") or {}).get("parts") or []
        blanks = [p for p in parts if isinstance(p, dict)]
        if not blanks or not any(isinstance(p, str) for p in parts):
            errors.append(f"{at}.discussion.claim.parts: needs text and blanks")
        for b in blanks:
            if not (isinstance(b.get("options"), list) and b.get("correct") in b["options"] and is_text(b.get("right")) and is_text(b.get("wrong"))):
                errors.append(f"{at}.discussion.claim blank {b.get('blank')}: needs options, a correct one, right and wrong feedback")
        lm = d.get("limits") or {}
        opts = lm.get("options") or []
        if len(opts) != 4 or [o.get("applies") for o in opts] != lm.get("correct"):
            errors.append(f"{at}.discussion.limits: four options, with a correct[] that matches each option's applies")
        for j, o in enumerate(opts):
            if not (is_text(o.get("statement")) and is_text(o.get("reason")) and isinstance(o.get("applies"), bool)):
                errors.append(f"{at}.discussion.limits.options[{j}]: needs statement, applies and reason")
        if not isinstance((d.get("nextPreset") or {}).get("cellType"), str):
            errors.append(f"{at}.discussion.nextPreset: needs the Solo explore dials")
        ab = cs.get("abstract") or {}
        need(f"{at}.abstract", ab, ("background", "aim", "result"))
        need(f"{at}.abstract.conclusion", ab.get("conclusion"), ("supported", "contradicted", "differenceFound", "notSupported", "consistentNotProven"))
    # no number is ever typed into lab wording: it comes from the data through a token
    for path, text in list(lab_strings(cases, "caseStudies")) + [p for k in LAB_SHARED + ("verdicts", "ui") for p in lab_strings(lab.get(k), f"lab.{k}")]:
        rest = TOKEN.sub("", text)
        for ok in LAB_ALLOWED_DIGITS:
            rest = rest.replace(ok, "")
        rest = IDENT.sub("", rest)
        if re.search(r"\d", rest):
            errors.append(f"{path}: a number is typed into the wording ({text[:50]!r}). Use a token; only L2/3, TREM2, 0.05 and 200 may be typed")


def check_explain(doc, errors, warnings):
    """Every chart carries three lines: what you are looking at, what it shows, why it matters."""
    targets = []
    if doc.get("explore") is not None:
        targets.append(("explore", doc["explore"]))
    for where, owner in targets:
        ex = owner.get("explain")
        if not isinstance(ex, dict):
            errors.append(f"{where}.explain is missing: every chart needs look, shows and matters")
            continue
        for key in ("look", "shows", "matters"):
            val = ex.get(key)
            if not is_text(val):
                errors.append(f"{where}.explain.{key} is empty")
            elif "PLACEHOLDER" in val:
                warnings.append(f"{where}.explain.{key} is still PLACEHOLDER (write it from the real results)")
    labels = (doc.get("lab") or {}).get("explainLabels") or {}
    for key in ("look", "shows", "matters"):
        if not is_text(labels.get(key)):
            errors.append(f"lab.explainLabels.{key} is missing")


def check_glossary(doc, errors, warnings):
    gl = doc.get("glossary")
    if gl is None:
        warnings.append("glossary is missing: add {term, plain} for every science word")
        return
    for i, g in enumerate(gl):
        if not (is_text(g.get("term")) and is_text(g.get("plain"))):
            errors.append(f"glossary[{i}]: needs term and plain")


# ---------- writing rules (v5): reported, never fixed by the code ----------

SKIP_ROOTS = ("donors", "series", "config", "meta", "sections", "glossary", "groupings", "confounders", "cellTypes", "metrics", "nav", "ui", "footer")
SKIP_KEYS = {"id", "src", "poster", "colour", "url", "key", "metric", "cellType", "grouping", "page", "type", "correct", "benchmarkSourceUrl", "pivotItemId", "value"}
READING_ORDER = ("hero", "poll", "insights", "dataSteps", "video", "pivot", "lab", "caseStudies", "explore", "further", "prize", "ucas", "teachers", "footer")
SENTENCE = re.compile(r"(?<=[.?!])\s+(?=[A-Z“\"(])")
HEADING_KEY = re.compile(r"(heading|Heading|title|Title|cta|Cta|Label|label|Labels|hint)$")


def words(text):
    return len(re.findall(r"[A-Za-z0-9£%’'‘\-–]+", TOKEN.sub("N", text)))


def prose(doc):
    """User-facing sentences, in reading order."""
    for root in READING_ORDER:
        if root not in doc:
            continue
        for path, text in strings(doc[root], root):
            leaf = re.sub(r"\[\d+\]$", "", path).rsplit(".", 1)[-1]
            if leaf in SKIP_KEYS or text.startswith("http"):
                continue
            yield path, text


def writing(doc):
    out = []
    flat = list(prose(doc))
    for path, text in flat:
        clean = text.replace("PLACEHOLDER:", "").replace("PLACEHOLDER", "").strip()
        for sentence in SENTENCE.split(clean):
            n = words(sentence)
            if n > 20:
                out.append(f"{path}: a sentence of {n} words (limit 20): “{sentence[:90]}{'…' if len(sentence) > 90 else ''}”")
        if "!" in text:
            out.append(f"{path}: has an exclamation mark")
        if re.search(r"[\U0001F300-\U0001FAFF\u2600-\u27BF]", text):
            out.append(f"{path}: has an emoji")

    # gene names stay out of headings and buttons
    genes = [m.get("id") for m in doc.get("metrics") or [] if m.get("id") and not m["id"].startswith("share-") and m["id"].isupper()]
    for path, text in flat:
        leaf = re.sub(r"\[\d+\]$", "", path).rsplit(".", 1)[-1]
        if HEADING_KEY.search(leaf) or leaf in ("question",) and path.startswith("hero"):
            for g in genes:
                if re.search(rf"\b{re.escape(g)}\b", text):
                    out.append(f"{path}: gene name {g} in a heading or button")

    # no section shows more than 45 words of body text at once (chart explanations not counted)
    def longest(items):
        return max((words(x) for x in items if is_text(x)), default=0)
    lab, pv, poll, ex, fur = (doc.get(k) or {} for k in ("lab", "pivot", "poll", "explore", "further"))
    cases = doc.get("caseStudies") or []
    budgets = {
        "title screen": words((doc.get("hero") or {}).get("tagline") or ""),
        "the data (one step)": max((words(st.get("caption") or "") for st in doc.get("dataSteps") or []), default=0) + words(((doc.get("video") or {}).get("footnote")) or ""),
        "poll": words(poll.get("framing") or "") + longest(i.get("statement") for i in poll.get("items") or []),
        "what dementia is (one screen)": max((words(i.get("headline") or "") + words(i.get("body") or "") for i in doc.get("insights") or []), default=0),
        "explore": words(ex.get("intro") or "") + sum(words(p.get("blurb") or "") for p in lab.get("launchpads") or []),
        "take it further": words(((fur.get("prize") or {}).get("body")) or "") + words(((fur.get("prize") or {}).get("heading")) or "") + sum(words(d.get("line") or "") for d in fur.get("doors") or []),
    }
    for name, n in budgets.items():
        if n > 45:
            out.append(f"section '{name}': {n} words of body text on screen at once (limit 45)")

    # a science word is explained the first time it appears: in brackets or after a dash, in the same sentence
    for g in doc.get("glossary") or []:
        term = g.get("term") or ""
        if not is_text(term) or "PLACEHOLDER" in term:
            continue
        pat = re.compile(rf"(?<![A-Za-z]){re.escape(term)}(?![A-Za-z])", 0 if term.isupper() or term[:1].isupper() and len(term) < 5 else re.I)
        for path, text in flat:
            m = pat.search(text)
            if not m:
                continue
            sentence = next((x for x in SENTENCE.split(text) if pat.search(x)), text)
            after = text[m.end():m.end() + 3]
            explained = after.startswith((" (", " —", " –", " - ")) or "(" + term in text or (g.get("plain") or "").lower() in sentence.lower()
            if not explained:
                out.append(f"{path}: first use of “{term}” is not explained in the same sentence (glossary: {g.get('plain')})")
            break
    return out


if __name__ == "__main__":
    path = sys.argv[1] if len(sys.argv) > 1 else "data/seaad-mtg.json"
    doc = json.load(open(path, encoding="utf-8"))
    errors, warnings = check(doc)
    for w in writing(doc):
        print("writing:", w)
    for w in warnings:
        print("warning:", w)
    for e in errors:
        print("ERROR:", e)
    print("OK" if not errors else f"{len(errors)} error(s)")
    sys.exit(1 if errors else 0)
