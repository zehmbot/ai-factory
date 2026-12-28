shader_type spatial;
render_mode specular_disabled;
// Light in a few flat steps, as the art room shows it.

uniform vec4 tint : source_color = vec4(1.0);
uniform sampler2D paint : source_color, filter_nearest, hint_default_white;
uniform vec4 glow : source_color = vec4(0.0, 0.0, 0.0, 1.0);
uniform sampler2D glow_paint : source_color, filter_nearest, hint_default_white;

void fragment() {
	ALBEDO = texture(paint, UV).rgb * tint.rgb;
	EMISSION = texture(glow_paint, UV).rgb * glow.rgb;
	ROUGHNESS = 1.0;
}

void light() {
	float facing = clamp(dot(NORMAL, LIGHT), 0.0, 1.0);
	float step_light = facing < 0.25 ? 0.19 : facing < 0.5 ? 0.43 : facing < 0.75 ? 0.75 : 1.0;
	// Godot hands over light colours multiplied by PI.
	DIFFUSE_LIGHT += step_light * ATTENUATION * LIGHT_COLOR / PI;
}
