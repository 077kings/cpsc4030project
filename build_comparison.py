"""Rebuild the static dashboard data with python3 build_comparison.py."""
import csv
import json
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data"
MODELS = ("LAP", "LineageMapper", "Trackastra")


def read(path):
    with path.open(newline="") as stream:
        return list(csv.DictReader(stream))


def point(row):
    return [int(row["cell_id"]), float(row["position_x_t"]), float(row["position_y_t"])]


def assess(rows, path):
    links = defaultdict(set)
    for row in read(path):
        key = int(row["frame_start"]), int(row["frame_end"]), int(row["source_cell_id"])
        links[key].add(int(row["target_spot_id"]))
    points = {(int(r["frame_t"]), int(r["cell_id"])): point(r) for r in rows}
    bins = [dict(total=0, correct=0, predicted=0, missing=0, examples={}) for _ in range(4)]
    for r in rows:
        if r["cell_lifecycle"] != "normal" or r["FUTURE_STATUS"] != "ok" or not r["DISPLACEMENT"]:
            continue
        start, end, source = int(r["frame_t"]), int(r["frame_t_plus_1"]), int(r["cell_id"])
        if end != start + 1:
            continue
        target = int(r["target_spot_id"])
        distance = float(r["DISPLACEMENT"])
        predictions = sorted(links.get((start, end, source), ()))
        hit = target in predictions
        outcome = ("No prediction" if not predictions else "Different target" if not hit
                   else "Match + extra link" if len(predictions) > 1 else "Exact match")
        for group in (bins[0], bins[1 if distance < 10 else 2 if distance < 30 else 3]):
            group["total"] += 1
            group["correct"] += hit
            group["predicted"] += len(predictions)
            group["missing"] += not predictions
            if outcome not in group["examples"]:
                group["examples"][outcome] = dict(frame=start, source=point(r),
                    target=[target, float(r["position_x_t_plus_1"]), float(r["position_y_t_plus_1"])],
                    predictions=[points.get((end, p), [p, None, None]) for p in predictions])
    splits = sum(len(v) == 2 for (a, b, _), v in links.items() if b == a + 1)
    return dict(bins=bins, splits=splits)


def build():
    result = {}
    for path in sorted((DATA / "GT").glob("*/*.csv")):
        line, field = path.parent.name, path.stem[3:]
        files = [list((DATA / model / line / field).glob("*.csv")) for model in MODELS]
        if not all(files):
            continue
        rows = read(path)
        divisions = sum(r["cell_lifecycle"] == "division_parent" and
                        len(r["DAUGHTER_IDS"].split(";")) == 2 for r in rows)
        result.setdefault(line, {})[int(field[4:])] = dict(divisions=divisions,
            models={model: assess(rows, file) for model, [file] in zip(MODELS, files)})
    (ROOT / "comparison-data.js").write_text("const benchmark = " + json.dumps(result, separators=(",", ":")) + ";\n")


if __name__ == "__main__":
    build()
