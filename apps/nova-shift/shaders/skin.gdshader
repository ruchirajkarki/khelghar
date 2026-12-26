shader_type spatial;
render_mode diffuse_burley, specular_schlick_ggx;
// Ember skin: lit from inside at the chest, brighter where it turns away.
uniform vec3 tint : source_color = vec3(0.72, 0.26, 0.1);
uniform float lit = 1.0;
global uniform float clock;
varying vec3 body;

void vertex() {
	body = VERTEX;
}

void fragment() {
	float breath = 0.88 + 0.12 * sin(clock * 2.1);
	vec3 d = (body - vec3(0.0, -0.55, 0.42)) * vec3(1.5, 1.35, 1.0);
	float chest = exp(-dot(d, d) * 2.6);
	float tips = smoothstep(0.75, 1.35, body.y);
	float edge = pow(1.0 - abs(dot(normalize(VIEW), NORMAL)), 2.2);
	ALBEDO = tint;
	ROUGHNESS = 0.55;
	SPECULAR = 0.4;
	EMISSION = (vec3(1.0, 0.24, 0.03) * (0.04 + chest * 1.3 * breath + tips * 0.5 + edge * 0.3)
		+ vec3(1.0, 0.66, 0.23) * chest * chest * 0.9 * breath) * lit;
}
