shader_type spatial;
render_mode blend_mix, unshaded, depth_draw_always, shadows_disabled;
// Small bright things to pick up: map pieces and keys.
uniform vec3 tint : source_color = vec3(1.0);
uniform float fade = 1.0;

void fragment() {
	float rim = pow(1.0 - abs(dot(NORMAL, normalize(VIEW))), 2.0);
	vec3 n = normalize((INV_VIEW_MATRIX * vec4(NORMAL, 0.0)).xyz);
	float top = max(0.0, dot(n, vec3(-0.41, 0.8, 0.44)));
	float glint = pow(max(0.0, dot(reflect(-normalize(VIEW), NORMAL), normalize(vec3(-0.3, 0.8, 0.5)))), 24.0);
	ALBEDO = tint * (0.24 + top * 0.6 + rim * 0.55) + vec3(1.0, 0.95, 0.85) * glint * 0.8;
	ALPHA = fade;
}
