// All the light there is, worked out in one go. No lamps, no shadow maps and no second pass
// over anything: a phone draws each point once. Light comes softly from above, and warmly
// from Nova, wherever he is.
global uniform vec3 nova_at;
global uniform float nova_glow;
global uniform vec4 goal_at;
global uniform vec3 from_above : source_color;
global uniform vec3 from_below : source_color;
global uniform float hush;

const vec3 KEY = vec3(-0.41, 0.8, 0.44);

vec3 lit(vec3 colour, vec3 p, vec3 n) {
	float above = n.y * 0.5 + 0.5;
	float key = max(0.0, dot(n, KEY));
	vec3 light = mix(from_below, from_above * 0.5, above) + from_above * key * key * 1.15;
	vec3 to = nova_at - p;
	float d = dot(to, to);
	float face = dot(n, to) * inversesqrt(d + 0.01) * 0.62 + 0.38;
	light += vec3(1.0, 0.42, 0.13) * max(0.0, face) * nova_glow * 9.0 / (6.0 + d);
	to = goal_at.xyz - p;
	d = dot(to, to);
	face = dot(n, to) * inversesqrt(d + 0.01) * 0.62 + 0.38;
	light += vec3(0.3, 0.85, 0.58) * max(0.0, face) * goal_at.w * 3.2 / (3.0 + d);
	vec3 c = colour * light;
	return mix(c, vec3(dot(c, vec3(0.3, 0.55, 0.15))) * vec3(0.86, 0.96, 1.0), hush * 0.75);
}
