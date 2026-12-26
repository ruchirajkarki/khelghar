shader_type spatial;
render_mode blend_mix, unshaded, depth_draw_never, cull_back, shadows_disabled;
// Smoked glass: clear in the middle, bright along every edge, with a slow shine across it.
#include "res://shaders/block.gdshaderinc"
#include "res://shaders/light.gdshaderinc"

uniform vec3 tint : source_color = vec3(0.56, 0.61, 0.57);
uniform float body = 0.34;

varying vec3 at;
varying vec3 local;
varying vec3 lean;

void vertex() {
	VERTEX = block_point(VERTEX, NORMAL);
	local = VERTEX;
	at = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	lean = NORMAL;
}

void fragment() {
	vec3 n = normalize(lean);
	vec3 a = abs(n);
	vec3 in_ = size_half - abs(local);
	float edge = a.y > 0.6 ? min(in_.x, in_.z) : (a.x > 0.6 ? min(in_.y, in_.z) : min(in_.x, in_.y));
	float rim = pow(1.0 - abs(dot(normalize(VIEW), NORMAL)), 2.4);
	float line = 1.0 - smoothstep(0.03, 0.11, edge);
	float halo = 1.0 - smoothstep(0.0, 1.1, edge);
	float shine = smoothstep(0.86, 1.0, sin((at.x + at.y * 1.6 + at.z) * 0.34));
	vec3 c = lit(tint, at, n) * 0.7 + tint * (line * 0.75 + halo * 0.12 + rim * 0.2 + shine * 0.07);
	ALBEDO = c;
	ALPHA = min(0.96, body * (0.55 + halo * 0.5 + shine * 0.25) + rim * 0.25 + line * 0.55);
}
