"""Runs models/<name>.py, a character script, and writes models/<name>.glb with a report."""

import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import character  # noqa: E402

name = sys.argv[1]
with open(f"{name}.json", encoding="utf-8") as file:
    recipe = json.load(file)
with open(f"{name}.py", encoding="utf-8") as file:
    code = compile(file.read(), f"{name}.py", "exec")
exec(code, {"__name__": "model"})
report = character.finish(name, recipe)
with open("/tmp/model-report.json", "w", encoding="utf-8") as file:
    json.dump(report, file)
