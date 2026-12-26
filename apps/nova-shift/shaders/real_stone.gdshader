shader_type spatial;
render_mode unshaded, shadows_disabled, cull_disabled;
// Cut stone from the kit, cut off where the room folds away.
#include "res://shaders/real.gdshaderinc"
uniform sampler2D skin : source_color, filter_linear_mipmap;
uniform sampler2D lines : filter_linear_mipmap;
uniform vec3 tint : source_color = vec3(1.0);
uniform vec3 low = vec3(-1000.0);
uniform vec3 high = vec3(1000.0);
uniform float cut = 0.0;
varying vec3 at;
varying vec3 local;

void vertex() {
	local = VERTEX;
	at = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	if (cut > 0.5 && (any(lessThan(local, low)) || any(greaterThan(local, high)))) {
		discard;
	}
	vec3 lay = texture(lines, UV).rgb;
	vec3 u = unpack(lay);
	vec3 n = normalize(TANGENT * u.x + BINORMAL * u.y + NORMAL * u.z);
	n = normalize((INV_VIEW_MATRIX * vec4(n, 0.0)).xyz);
	vec3 v = normalize((INV_VIEW_MATRIX * vec4(VIEW, 0.0)).xyz);
	vec3 c = texture(skin, UV).rgb * tint * COLOR.rgb;
	float ao = lay.b * COLOR.a;
	ALBEDO = FRONT_FACING ? lit(c, at, n, v, 0.82, 0.0, ao, 0.0) : c * 0.12;
}
