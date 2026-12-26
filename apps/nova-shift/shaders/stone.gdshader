shader_type spatial;
render_mode blend_mix, depth_draw_opaque, cull_back, diffuse_burley, specular_schlick_ggx;
// Pale stone: a faint engraved grid to count steps by, and a grain that is never flat.
#include "res://shaders/block.gdshaderinc"

uniform vec3 tint : source_color = vec3(0.81, 0.78, 0.72);
uniform vec3 inner : source_color = vec3(0.0);
uniform float fade = 1.0;
global uniform sampler2D grain : filter_linear_mipmap, repeat_enable;
global uniform float hush;

varying vec3 at;
varying vec3 lean;

void vertex() {
	VERTEX = block_point(VERTEX, NORMAL);
	at = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	lean = MODEL_NORMAL_MATRIX * NORMAL;
}

void fragment() {
	vec3 n = abs(normalize(lean));
	vec2 g = n.y > 0.6 ? at.xz : (n.x > 0.6 ? at.zy : at.xy);
	vec3 rough = texture(grain, g * 0.031 + n.xy * 0.37).rgb;
	float fine = texture(grain, g * 0.23).g;
	vec3 c = tint * (0.74 + 0.36 * rough.r + 0.2 * (fine - 0.5));
	vec2 q = abs(fract(g) - 0.5);
	vec2 aw = fwidth(g);
	vec2 l = smoothstep(vec2(0.494) - aw * 0.9, vec2(0.5), q);
	float soft = 1.0 - smoothstep(0.12, 0.5, max(aw.x, aw.y));
	c *= 1.0 - 0.24 * max(l.x, l.y) * soft;
	// The bevel is the only place a face leans: it catches a thin line of light.
	float edge = 1.0 - max(n.x, max(n.y, n.z));
	c *= 1.0 + smoothstep(0.02, 0.2, edge) * 1.1;
	float grey = dot(c, vec3(0.3, 0.55, 0.15));
	ALBEDO = mix(c, vec3(grey) * vec3(0.86, 0.95, 0.98), hush * 0.75);
	ROUGHNESS = 0.8 - 0.25 * smoothstep(0.02, 0.2, edge);
	SPECULAR = 0.35;
	EMISSION = inner;
	// Fading by dots: no sorting, and it still throws a shadow.
	if (fade < 0.99) {
		float dots = fract(52.9829189 * fract(dot(floor(FRAGCOORD.xy), vec2(0.06711056, 0.00583715))));
		if (dots > fade) {
			discard;
		}
	}
}
