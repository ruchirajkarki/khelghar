shader_type spatial;
render_mode diffuse_burley;
// Heavy cloth. Fades by dots, so it needs no sorting.
uniform vec3 tint : source_color = vec3(0.35);
uniform float fade = 1.0;
global uniform float hush;

void fragment() {
	float rim = pow(1.0 - abs(dot(NORMAL, normalize(VIEW))), 3.0);
	ALBEDO = mix(tint, vec3(dot(tint, vec3(0.33))), hush * 0.75);
	ROUGHNESS = 0.78;
	EMISSION = tint * rim * 0.18;
	float dots = fract(52.9829189 * fract(dot(floor(FRAGCOORD.xy), vec2(0.06711056, 0.00583715))));
	if (dots > fade) {
		discard;
	}
}
