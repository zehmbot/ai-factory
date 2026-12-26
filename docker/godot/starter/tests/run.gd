extends SceneTree
## Run with: godot --headless --script res://tests/run.gd

var _failures := 0


func _init() -> void:
	# Add checks here, such as: check(Rules.score_for(3) == 30, "three gems give 30 points")
	quit(1 if _failures else 0)


func check(passed: bool, what: String) -> void:
	print("%s %s" % ["PASS" if passed else "FAIL", what])
	if not passed:
		_failures += 1
