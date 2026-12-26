shader_type spatial;
render_mode blend_mix, unshaded, shadows_disabled;
// The body of a guardian of the Line: something moving under a dark skin, and up to three
// cracks where the light behind it comes through.
uniform vec3 tint : source_color = vec3(0.94, 0.39, 0.49);
uniform float cracks = 0.0;
uniform float flash = 0.0;
global uniform sampler2D grain : filter_linear_mipmap, repeat_enable;
global uniform float clock;
global uniform float hush;
varying vec3 at;

void vertex() {
	at = VERTEX;
}

void fragment() {
	float rim = pow(1.0 - abs(dot(NORMAL, normalize(VIEW))), 2.8);
	float flow = texture(grain, vec2(at.y * 0.16 + clock * 0.02, at.x * 0.24 + at.z * 0.1)).b;
	flow = smoothstep(0.35, 0.8, flow);
	float a = atan(at.x, at.z);
	float jag = texture(grain, vec2(at.y * 0.35, a * 0.1)).r - 0.5;
	float crack = 0.0;
	for (int i = 0; i < 3; i++) {
		if (float(i) >= cracks) {
			break;
		}
		float line = 0.95 - float(i) * 0.55;
		crack = max(crack, 1.0 - smoothstep(0.0, 0.05, abs(at.y - line + jag * 0.5 + at.x * 0.2)));
	}
	vec3 base = vec3(0.012, 0.007, 0.008) + tint * (0.012 + rim * 0.7 + flow * flow * 0.12);
	vec3 c = mix(base, vec3(1.0, 0.87, 0.67) * 1.6, crack);
	c += tint * flash * 0.3;
	c = mix(c, vec3(dot(c, vec3(0.3, 0.55, 0.15))), hush * 0.7);
	ALBEDO = c;
}
