"""Rebuild the static dashboard data with python3 build_comparison.py."""
import csv
import json
from math import hypot
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data"
MODELS = ("LAP", "LineageMapper", "Trackastra")


def read(path):
    with path.open(newline="") as stream:
        return list(csv.DictReader(stream))


def load_links(path):
    links = defaultdict(set)
    for row in read(path):
        key = int(row["frame_start"]), int(row["frame_end"]), int(row["source_cell_id"])
        links[key].add(int(row["target_spot_id"]))
    return links


def assess_field(rows, files):
    links = {model: load_links(path) for model, [path] in zip(MODELS, files)}
    scores = {}
    for model, edges in links.items():
        splits = sum(len(v) == 2 for (a, b, _), v in edges.items() if b == a + 1)
        scores[model] = dict(total=0, correct=0, predicted=0, splits=splits)
    points = {(int(r["frame_t"]), int(r["cell_id"])): (float(r["position_x_t"]), float(r["position_y_t"])) for r in rows}
    observations = []
    for r in rows:
        if r["cell_lifecycle"] != "normal" or r["FUTURE_STATUS"] != "ok" or not r["DISPLACEMENT"]:
            continue
        start, end, source = int(r["frame_t"]), int(r["frame_t_plus_1"]), int(r["cell_id"])
        if end != start + 1:
            continue
        target = int(r["target_spot_id"])
        key = start, end, source
        predictions = {model: edges.get(key, set()) for model, edges in links.items()}
        origin = points[start, source]
        observed = float(r["position_x_t_plus_1"]), float(r["position_y_t_plus_1"])
        # Each endpoint stores predicted distance, spatial error, and connection type.
        # A missing list means the model made no link for this source.
        model_links = []
        for model, targets in predictions.items():
            scores[model]["total"] += 1
            scores[model]["correct"] += target in targets
            scores[model]["predicted"] += len(targets)
            endpoints = []
            for predicted in sorted(targets):
                kind = "match" if predicted == target else "extra" if target in targets else "wrong"
                position = points.get((end, predicted))
                distance = error = None
                if position:
                    distance = round(hypot(position[0]-origin[0], position[1]-origin[1]), 2)
                    error = round(hypot(position[0]-observed[0], position[1]-observed[1]), 2)
                endpoints.append([distance, error, kind])
            model_links.append(endpoints)
        observations.append([round(hypot(observed[0]-origin[0], observed[1]-origin[1]), 2), *model_links])
    return dict(models=scores, observations=observations)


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
        result.setdefault(line, {})[int(field[4:])] = dict(divisions=divisions, **assess_field(rows, files))
    (ROOT / "comparison-data.js").write_text("const benchmark = " + json.dumps(result, separators=(",", ":")) + ";\n")


if __name__ == "__main__":
    build()
