shader_type spatial;
render_mode cull_disabled, diffuse_burley;
// Leaves of dark paper that breathe. On a line only what is level with him is left of them.
uniform vec3 tint : source_color = vec3(0.43, 0.52, 0.31);
uniform float spark = 0.0;
uniform float level = 0.0;
global uniform float clock;

void vertex() {
	float seen = 1.0 - spark * step(0.6, abs(MODEL_MATRIX[3].y - level));
	float a = sin(clock * 1.1 + INSTANCE_CUSTOM.x * 190.0) * 0.07;
	mat2 turn = mat2(vec2(cos(a), sin(a)), vec2(-sin(a), cos(a)));
	VERTEX.xy = turn * VERTEX.xy * max(0.001, seen);
}

void fragment() {
	ALBEDO = tint * (0.7 + 0.5 * UV.y);
	ROUGHNESS = 0.9;
	NORMAL = FRONT_FACING ? NORMAL : -NORMAL;
}
