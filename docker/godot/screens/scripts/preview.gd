extends Control
## Shows one screen from ui/ by itself, over a picture of the game. The address says which: /?screen=start

const BACKDROP := "res://backdrop.jpg"

var _name := ""
var _made := false


func _ready() -> void:
	if OS.has_feature("web"):
		_name = str(JavaScriptBridge.eval("new URLSearchParams(location.search).get('screen') || ''", true))
	if ResourceLoader.exists(BACKDROP):
		var backdrop := TextureRect.new()
		backdrop.texture = load(BACKDROP)
		backdrop.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		backdrop.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED
		_fill(backdrop)
	var path := "res://ui/%s.tscn" % _name
	if not _name.is_valid_filename() or not ResourceLoader.exists(path):
		return
	var screen: Control = load(path).instantiate()
	_fill(screen)
	if screen.has_method("preview"):
		screen.call("preview")
	_made = true


func state() -> Dictionary:
	return {"screen": _name, "made": _made}


func _fill(node: Control) -> void:
	add_child(node)
	node.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
