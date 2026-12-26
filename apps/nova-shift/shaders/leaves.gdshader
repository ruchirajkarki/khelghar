shader_type spatial;
render_mode cull_disabled, unshaded, shadows_disabled;
// Leaves of dark paper that breathe. On a line only what is level with him is left of them.
#include "res://shaders/light.gdshaderinc"
uniform vec3 tint : source_color = vec3(0.43, 0.52, 0.31);
uniform float spark = 0.0;
uniform float level = 0.0;
global uniform float clock;
varying vec3 at;
varying vec3 lean;

void vertex() {
	float seen = 1.0 - spark * step(0.6, abs(MODEL_MATRIX[3].y - level));
	float a = sin(clock * 1.1 + INSTANCE_CUSTOM.x * 190.0) * 0.07;
	mat2 turn = mat2(vec2(cos(a), sin(a)), vec2(-sin(a), cos(a)));
	VERTEX.xy = turn * VERTEX.xy * max(0.001, seen);
	at = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	lean = MODEL_NORMAL_MATRIX * NORMAL;
}

void fragment() {
	vec3 n = normalize(lean);
	ALBEDO = lit(tint * (0.5 + 0.7 * UV.y), at, n.z < 0.0 ? -n : n) * 1.2;
}
