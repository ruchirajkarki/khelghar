shader_type spatial;
render_mode blend_mix, depth_draw_always, specular_schlick_ggx, shadows_disabled;
// Small bright things to pick up: map pieces and keys.
uniform vec3 tint : source_color = vec3(1.0);
uniform float fade = 1.0;

void fragment() {
	float rim = pow(1.0 - abs(dot(NORMAL, normalize(VIEW))), 2.0);
	vec3 n = normalize((INV_VIEW_MATRIX * vec4(NORMAL, 0.0)).xyz);
	float top = 0.35 + 0.65 * max(0.0, dot(n, normalize(vec3(-0.3, 0.9, 0.45))));
	ALBEDO = tint * 0.6;
	EMISSION = tint * (0.32 * top + rim * 0.5);
	ROUGHNESS = 0.28;
	METALLIC = 0.3;
	ALPHA = fade;
}
