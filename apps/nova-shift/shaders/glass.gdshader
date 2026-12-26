shader_type spatial;
render_mode blend_mix, depth_draw_never, cull_back, shadows_disabled, specular_schlick_ggx;
// Smoked glass: dark in the middle, bright where it turns away from you, with one long
// soft lamp and a small warm one to mirror.
#include "res://shaders/block.gdshaderinc"

uniform vec3 tint : source_color = vec3(0.56, 0.61, 0.57);
uniform vec3 inner : source_color = vec3(0.0);
uniform float body = 0.34;
uniform float fade = 1.0;
global uniform float hush;

varying vec3 lean;

void vertex() {
	VERTEX = block_point(VERTEX, NORMAL);
	lean = MODEL_NORMAL_MATRIX * NORMAL;
}

void fragment() {
	float rim = pow(1.0 - abs(dot(normalize(VIEW), NORMAL)), 2.4);
	vec3 n = normalize(lean);
	float edge = 1.0 - max(abs(n.x), max(abs(n.y), abs(n.z)));
	vec3 back = (INV_VIEW_MATRIX * vec4(reflect(-normalize(VIEW), NORMAL), 0.0)).xyz;
	float lamp = smoothstep(0.72, 0.98, dot(back, normalize(vec3(0.0, 13.0, 4.0))));
	float small = smoothstep(0.9, 0.99, dot(back, normalize(vec3(13.0, 1.0, 6.0))));
	vec3 mirror = vec3(0.87, 0.91, 0.86) * lamp * 0.3 + vec3(1.0, 0.81, 0.61) * small * 0.22;
	vec3 c = tint;
	c = mix(c, vec3(dot(c, vec3(0.3, 0.55, 0.15))), hush * 0.75);
	ALBEDO = c * 0.55;
	EMISSION = c * (rim * 0.34 + smoothstep(0.02, 0.2, edge) * 0.4) + mirror + inner;
	ROUGHNESS = 0.18;
	METALLIC = 0.1;
	ALPHA = min(0.92, body * mix(0.85, 2.3, rim) + smoothstep(0.02, 0.2, edge) * 0.3) * fade;
}
