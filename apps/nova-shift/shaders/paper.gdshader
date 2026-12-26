shader_type spatial;
render_mode unshaded, shadows_disabled, cull_disabled;
// Hills cut out of paper, one sheet behind another, each with a lit edge.
global uniform sampler2D grain : filter_linear_mipmap, repeat_enable;
varying vec3 at;

void vertex() {
	at = VERTEX;
}

void fragment() {
	ALBEDO = COLOR.rgb * (0.84 + 0.32 * texture(grain, at.xy * 0.035).r);
}
