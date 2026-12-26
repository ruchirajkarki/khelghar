shader_type spatial;
render_mode unshaded, shadows_disabled;
// A world a long way off, with the sun almost behind it.
uniform vec3 tint : source_color = vec3(0.4);
uniform vec3 air : source_color = vec3(0.7);
global uniform sampler2D grain : filter_linear_mipmap, repeat_enable;
varying vec3 skin;

void vertex() {
	skin = VERTEX;
}

void fragment() {
	// Lit from the same side whichever way the room is turned.
	float day = smoothstep(-0.1, 0.95, dot(NORMAL, normalize(vec3(-0.72, 0.5, 0.2))));
	float band = texture(grain, vec2(skin.y * 0.55, skin.x * 0.09 + skin.z * 0.07)).r;
	float cloud = texture(grain, skin.xy * 0.31 + skin.z * 0.2).b;
	float rim = pow(1.0 - max(0.0, dot(NORMAL, normalize(VIEW))), 3.5);
	vec3 c = tint * (0.3 + band * 0.9 + (cloud - 0.5) * 0.7) * day;
	ALBEDO = c + air * rim * (0.08 + day * 0.9);
}
