shader_type spatial;
render_mode unshaded, shadows_disabled, cull_disabled;
// The rough rock that hangs under a floor, fading into the dark it floats in.
#include "res://shaders/light.gdshaderinc"
uniform vec3 tint : source_color = vec3(0.5);
global uniform sampler2D grain : filter_linear_mipmap, repeat_enable;
varying vec3 at;
varying vec3 lean;
varying float deep;

void vertex() {
	at = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	lean = NORMAL;
	deep = COLOR.r;
}

void fragment() {
	float rough = texture(grain, at.xy * 0.05 + at.z * 0.031).r;
	vec3 c = lit(tint * (0.45 + 0.7 * rough), at, normalize(lean));
	ALBEDO = c * (1.0 - deep * 0.7);
}
