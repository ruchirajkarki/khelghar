shader_type spatial;
render_mode blend_mix, unshaded, shadows_disabled;
// A slice of a ball in four dimensions. The rings are cut by the hidden axis, and slide
// over its skin as the slice moves.
uniform vec3 tint : source_color = vec3(0.8);
uniform float w = 0.0;
uniform float fade = 1.0;
global uniform vec3 nova_at;
varying vec3 skin;
varying vec3 at;

void vertex() {
	skin = VERTEX;
	at = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	vec3 n = normalize((INV_VIEW_MATRIX * vec4(NORMAL, 0.0)).xyz);
	float bands = abs(fract(skin.y * 2.2 + w * 0.55 + 0.12 * sin(skin.x * 4.0 + w)) - 0.5) * 2.0;
	float line = smoothstep(0.9, 0.99, bands);
	float key = max(0.0, dot(n, normalize(vec3(-0.3, 0.9, 0.45))));
	vec3 to = nova_at - at;
	float near = max(0.0, dot(n, normalize(to))) * 9.0 / (4.0 + dot(to, to));
	float rim = pow(1.0 - max(0.0, dot(NORMAL, normalize(VIEW))), 2.6);
	vec3 c = vec3(0.03, 0.033, 0.03) + tint * (0.04 + key * 0.24) + vec3(1.0, 0.26, 0.04) * near * 0.8;
	c = mix(c, tint * 1.1, line * 0.55);
	c += tint * rim * 0.8;
	ALBEDO = c;
	ALPHA = fade * 0.97;
}
