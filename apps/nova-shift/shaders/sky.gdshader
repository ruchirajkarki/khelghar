shader_type spatial;
render_mode unshaded, cull_front, shadows_disabled, fog_disabled;
// Warm black space with a slow haze. Two looks at one texture, so it costs almost nothing.
uniform vec3 low : source_color;
uniform vec3 high : source_color;
uniform float stars = 0.5;
global uniform sampler2D grain : filter_linear_mipmap, repeat_enable;
global uniform float clock;
varying vec3 dir;

void vertex() {
	dir = VERTEX;
}

float hash(vec3 p) {
	p = fract(p * 0.3183099 + 0.1);
	p *= 17.0;
	return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

void fragment() {
	vec3 d = normalize(dir);
	// Two flat sheets instead of a sphere: no pole to pinch at.
	vec2 p = d.xy * 0.42 + d.z * vec2(0.17, 0.11);
	float t = clock * 0.0016;
	float a = texture(grain, p + vec2(t, -t * 0.6)).b;
	float b = texture(grain, p * 1.9 + vec2(-t * 0.7, a * 0.16)).b;
	float veil = smoothstep(0.42, 0.78, a * 0.55 + b * 0.5);
	vec3 c = mix(low, high, veil * (0.5 + 0.5 * smoothstep(-0.6, 0.7, d.y)));
	vec3 s = d * 230.0;
	vec3 i = floor(s);
	float h = hash(i);
	float star = step(0.9965, h) * smoothstep(0.42, 0.05, length(fract(s) - 0.5));
	c += star * stars * vec3(0.8, 0.74, 0.58) * (0.2 + 0.9 * fract(h * 91.7)) * (1.0 - veil * 0.7);
	// A little noise, or a dark sky shows its steps.
	c += (fract(52.98 * fract(dot(FRAGCOORD.xy, vec2(0.0671, 0.00584)))) - 0.5) / 500.0;
	ALBEDO = c;
}
