shader_type spatial;
render_mode unshaded, shadows_disabled;
// Skin, cloth and paper: everybody but Nova.
#include "res://shaders/light.gdshaderinc"
uniform vec3 tint : source_color = vec3(0.35);
varying vec3 at;
varying vec3 lean;

void vertex() {
	at = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	lean = MODEL_NORMAL_MATRIX * NORMAL;
}

void fragment() {
	vec3 n = normalize(lean);
	float rim = pow(1.0 - abs(dot(NORMAL, normalize(VIEW))), 3.0);
	ALBEDO = lit(tint, at, n) * 1.25 + tint * rim * 0.45;
}
