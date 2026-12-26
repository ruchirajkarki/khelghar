shader_type spatial;
render_mode unshaded, cull_front, shadows_disabled, fog_disabled;
// The painted dark, drawn last so that only what is left of the screen costs anything, and
// then a single look at the picture for each point.
uniform sampler2D picture : source_color, filter_linear, repeat_enable;
uniform float dim = 1.0;
varying vec3 at;

void vertex() {
	at = vec3(UV.x * 3.0 + 0.13, 0.42 - VERTEX.y * 0.78, 0.0);
	vec4 p = PROJECTION_MATRIX * (MODELVIEW_MATRIX * vec4(VERTEX, 1.0));
	p.z = -p.w * 0.999995;
	POSITION = p;
}

void fragment() {
	vec2 v = SCREEN_UV - 0.5;
	ALBEDO = textureLod(picture, at.xy, 0.0).rgb * dim * (1.12 - dot(v, v) * 0.95);
}
