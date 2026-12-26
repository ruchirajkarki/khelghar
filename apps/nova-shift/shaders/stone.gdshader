shader_type spatial;
render_mode unshaded, shadows_disabled;
// Carved stone. Its edges are worn and catch the light, a small stud marks the corner of
// every cell to count steps by, and a thin inlay along the rim wakes when Nova is near.
#include "res://shaders/block.gdshaderinc"
#include "res://shaders/light.gdshaderinc"

uniform vec3 tint : source_color = vec3(0.81, 0.78, 0.72);
uniform vec3 inlay : source_color = vec3(1.0, 0.62, 0.25);
uniform float glow = 0.0;
global uniform sampler2D grain : filter_linear_mipmap, repeat_enable;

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
	bool top = a.y > 0.6;
	bool side = a.x > 0.6;
	vec2 g = top ? at.xz : (side ? at.zy : at.xy);
	vec2 half_ = top ? size_half.xz : (side ? size_half.zy : size_half.xy);
	vec2 from_edge = half_ - abs(top ? local.xz : (side ? local.zy : local.xy));
	vec2 wide = fwidth(g);
	float blur = max(wide.x, wide.y);
	vec3 rough = texture(grain, g * 0.043 + a.xy * 0.37).rgb;
	float vein = 1.0 - smoothstep(0.0, 0.035, abs(rough.b - 0.52));
	vec3 c = tint * (0.62 + 0.62 * rough.r) * (1.0 - vein * 0.12);

	// Corners of the cells.
	vec2 q = abs(fract(g) - 0.5);
	float stud = 1.0 - smoothstep(0.055, 0.075 + blur, length(q - 0.5));
	float seam = max(smoothstep(0.482 - blur, 0.5, q.x), smoothstep(0.482 - blur, 0.5, q.y));
	float clear_ = 1.0 - smoothstep(0.1, 0.4, blur);
	c *= 1.0 - (seam * 0.12 + stud * 0.16) * clear_;

	// Darker where a side goes down into the dark, and worn pale along the edges.
	float bend = 1.0 - max(a.x, max(a.y, a.z));
	float edge = min(from_edge.x, from_edge.y);
	c *= 1.0 + smoothstep(0.02, 0.25, bend) * 0.9 + (1.0 - smoothstep(0.0, 0.16, edge)) * 0.16;
	vec3 light = lit(c, at, n);

	float line = 1.0 - smoothstep(0.018, 0.03 + blur * 0.8, abs(edge - 0.24));
	vec3 to = nova_at - at;
	float near = nova_glow * 7.0 / (3.0 + dot(to, to));
	light += inlay * line * clear_ * (glow + min(near, 1.4)) * (top ? 0.85 : 0.5) * (1.0 - hush * 0.7);
	ALBEDO = light;
}
