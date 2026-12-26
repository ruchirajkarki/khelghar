shader_type spatial;
render_mode unshaded, shadows_disabled;
// Ember skin: lit from inside at the chest, brighter where it turns away, with coals moving
// slowly under it.
uniform vec3 tint : source_color = vec3(0.78, 0.25, 0.07);
uniform float lit = 1.0;
global uniform float clock;
global uniform sampler2D grain : filter_linear_mipmap, repeat_enable;
varying vec3 body;

void vertex() {
	body = VERTEX;
}

void fragment() {
	vec3 n = normalize((INV_VIEW_MATRIX * vec4(NORMAL, 0.0)).xyz);
	float breath = 0.88 + 0.12 * sin(clock * 2.1);
	vec3 d = (body - vec3(0.0, -0.55, 0.42)) * vec3(1.5, 1.35, 1.0);
	float chest = exp(-dot(d, d) * 2.4);
	float tips = smoothstep(0.7, 1.35, body.y);
	float edge = pow(1.0 - abs(dot(normalize(VIEW), NORMAL)), 2.0);
	float coals = texture(grain, body.xy * 0.19 + vec2(body.z * 0.1, -clock * 0.018)).b;
	coals = smoothstep(0.5, 0.78, coals);
	float key = max(0.0, dot(n, vec3(-0.41, 0.8, 0.44)));
	vec3 c = tint * (0.3 + 0.75 * key + 0.25 * (n.y * 0.5 + 0.5));
	c += vec3(1.0, 0.27, 0.03) * (chest * 1.15 * breath + tips * 0.7 + edge * 0.5 + coals * 0.3) * lit;
	c += vec3(1.0, 0.7, 0.28) * (chest * chest * 1.0 * breath + tips * tips * 0.5) * lit;
	ALBEDO = c;
}
