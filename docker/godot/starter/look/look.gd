class_name Look
extends RefCounted
## Shows models as the person approved them in the art room.

const TOON := preload("res://look/toon.gdshader")


## The approved sky and light, for a scene made with "stage" from the model's recipe. Start from it, and only
## change its mood if the game needs another one.
static func light_up(stage: Dictionary) -> Node3D:
	var toon: bool = stage.get("toon", false)
	var world := WorldEnvironment.new()
	world.environment = Environment.new()
	world.environment.background_mode = Environment.BG_COLOR
	world.environment.background_color = Color(stage.get("sky", "#d8cfc2"))
	world.environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	world.environment.ambient_light_color = Color("#9fb0a0") if toon else Color("#ffffff")
	world.environment.ambient_light_energy = 0.48 if toon else 0.55
	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-49, 35, 0)
	sun.light_color = Color("#fff0d0")
	sun.light_energy = 0.75
	sun.shadow_enabled = true
	var lights := Node3D.new()
	lights.add_child(world)
	lights.add_child(sun)
	return lights


## Call it once for every model you add to a scene. toon comes from "stage" in the model's recipe.
static func dress(model: Node3D, toon: bool) -> void:
	for part: MeshInstance3D in model.find_children("*", "MeshInstance3D", true, false):
		for i in part.mesh.get_surface_count():
			var old := part.mesh.surface_get_material(i) as BaseMaterial3D
			if old and old.resource_name == "outline":
				continue
			# Glass and things that shine by themselves keep their own material.
			if not toon or not old or old.transparency != BaseMaterial3D.TRANSPARENCY_DISABLED \
					or old.shading_mode == BaseMaterial3D.SHADING_MODE_UNSHADED:
				continue
			var painted := ShaderMaterial.new()
			painted.shader = TOON
			painted.set_shader_parameter("tint", old.albedo_color)
			if old.albedo_texture:
				painted.set_shader_parameter("paint", old.albedo_texture)
			if old.emission_enabled:
				painted.set_shader_parameter("glow", old.emission * old.emission_energy_multiplier)
				if old.emission_texture:
					painted.set_shader_parameter("glow_paint", old.emission_texture)
			part.set_surface_override_material(i, painted)
