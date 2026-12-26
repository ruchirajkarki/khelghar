class_name NovaBody
extends Node3D
## Nova: one creature in four bodies. An ember glow in his chest, two bright eyes and a
## wisp of light that trails behind him. On the Line only the glow is left, and it blinks.

const BODY := preload("res://art/bodies/nova.obj")
const SKIN := preload("res://shaders/skin.gdshader")
const TWIN := preload("res://shaders/twin.gdshader")
const WISP_SHADER := preload("res://shaders/wisp.gdshader")
const WISP := 14

## The trail lives in the room, not on him.
var trail := MeshInstance3D.new()

## How much of his depth he loses in the Flat.
var squeeze := 0.86
## How plainly the space he fills is drawn round him.
var frame := 0.22
var _press := Node3D.new()
var _turner := Node3D.new()
var _figure := Node3D.new()
var _face := Node3D.new()
var _feet: Array[MeshInstance3D] = []
var _eyes: Array[MeshInstance3D] = []
var _twins: Array[MeshInstance3D] = []
var _twin_look := Look.material(TWIN)
var _spark := Node3D.new()
var _halo := Look.Halo.new(Look.EMBER, 5.2, 0.5)
var _outline_look := Look.material(Look.FRAME_SHADER, {"tint": Color(Look.GLOW, 0.22), "thick": 0.01})
var _outline := Look.mesh(Shapes.frame(), _outline_look)
var _shade_look := Look.material(preload("res://shaders/shadow.gdshader"), {
	"size_half": Vector2(0.28, 0.24), "soft": 0.75, "dark": 0.8,
})
var _shade := Look.mesh(Shapes.sheet(), _shade_look)
var _tail := PackedVector3Array()
var _strip := ImmediateMesh.new()
var _size := Vector3(3, 3, 3)
var _blink := 2.0
var _started := false


func _init() -> void:
	var skin := Look.material(SKIN)
	_figure.add_child(Look.mesh(BODY, skin, true))
	for side: int in [-1, 1]:
		var foot := Look.mesh(Shapes.sphere(16), Look.material(SKIN, {"lit": 0.25}), true)
		foot.scale = Vector3(0.23, 0.15, 0.3)
		foot.position = Vector3(side * 0.27, -1.33, 0.08)
		_feet.append(foot)
		_figure.add_child(foot)
		var eye := Node3D.new()
		var rim := Look.mesh(Shapes.sphere(16), Look.glow(Color("1c0a04")))
		rim.scale = Vector3(0.19, 0.25, 0.08)
		var light := Look.mesh(Shapes.sphere(16), Look.glow(Look.EYE, 1.05))
		light.scale = Vector3(0.125, 0.185, 0.1)
		light.position.z = 0.03
		(light.material_override as ShaderMaterial).render_priority = 1
		eye.add_child(rim)
		eye.add_child(light)
		eye.position = Vector3(side * 0.29, 0.26, 0.62)
		eye.rotation.y = side * 0.34
		_eyes.append(light)
		_face.add_child(eye)
	_figure.add_child(_face)
	for i in 2:
		var twin := Look.mesh(BODY, _twin_look)
		_twins.append(twin)
		_turner.add_child(twin)
	_turner.add_child(_figure)
	_press.add_child(_turner)
	add_child(_press)

	# On the Line: a bead of light, as long as he really is there.
	var bead := Look.mesh(Shapes.capsule(0.17, 2.3), Look.glow(Color(Look.EMBER, 0.55), 1.3))
	bead.rotation.z = PI / 2
	_spark.add_child(bead)
	var heart := Look.mesh(Shapes.sphere(20), Look.glow(Color("ffd9a0"), 1.7))
	heart.scale = Vector3.ONE * 0.36
	(heart.material_override as ShaderMaterial).render_priority = 1
	_spark.add_child(heart)
	add_child(_spark)
	add_child(_halo)
	add_child(_outline)
	add_child(_shade)

	_tail.resize(WISP)
	trail.mesh = _strip
	trail.material_override = Look.material(WISP_SHADER)
	trail.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	trail.custom_aabb = AABB(Vector3.ONE * -500, Vector3.ONE * 1000)


func update(show: Show, dt: float, camera: Camera3D) -> void:
	var state := show.state
	var time := show.time
	position = show.at
	var body := (1 - show.spark) * ease(show.form, 0.4)
	var along_x := Rules.line_axis(state.turn) == 0

	# Pressed flat along the axis he has lost.
	var paper := 1 - show.flat * squeeze
	_press.scale = Vector3(1, 1, paper) if along_x else Vector3(paper, 1, 1)
	# Flat or not, both eyes should show: he turns a little towards us.
	var to_us := wrapf(show.turn * PI / 2 - show.yaw, -PI, PI)
	var facing := show.yaw + to_us * (0.45 if state.dim <= 2 else 0.4)
	# Upside down he rolls over sideways, so his face stays towards us.
	var over := (1 - show.upright) * PI / 2
	_press.rotation = Vector3(0, 0, over) if along_x else Vector3(over, 0, 0)
	_turner.rotation.y = facing if show.upright >= 0 else (-facing if along_x else PI - facing)

	var hop := sin(show.hop * PI)
	var idle := sin(time * 2.1)
	var sit := clampf((show.since_move - 9) / 0.6, 0, 1)
	var squash := 1 + hop * 0.07 + idle * 0.012 - sit * 0.1
	var wide := body / sqrt(squash)
	_figure.visible = body > 0.03
	_figure.scale = Vector3(wide, squash * body, wide).max(Vector3.ONE * 0.001)
	_figure.position.y = hop * 0.16 - sit * 0.12 + (body - 1) * 0.4
	_figure.rotation = Vector3(hop * 0.16, 0, idle * 0.018)
	for i in _feet.size():
		var lift := hop if show.hop < 1 and (i == 0) == show.hop_left else 0.0
		_feet[i].position.y = -1.33 + lift * 0.2 + sit * 0.12
		_feet[i].position.z = 0.08 + lift * 0.16 + sit * 0.24

	_blink -= dt
	if _blink < -0.14:
		_blink = randf_range(1.8, 5.4)
	var lid := maxf(0.08, absf(_blink + 0.07) / 0.07) if _blink < 0 else 1.0
	for eye in _eyes:
		eye.scale.y = 0.185 * lid * (1 - sit * 0.25)

	var apart := show.twin * (0.02 if state.thin else 1.0)
	_twin_look.set_shader_parameter("fade", show.twin)
	for i in 2:
		var side := 1 if i else -1
		var twin := _twins[i]
		twin.visible = show.twin > 0.03
		twin.position = Vector3(
			side * apart * (0.62 + 0.08 * sin(time * 1.7 + i)),
			side * apart * 0.3 + _figure.position.y,
			side * apart * -0.4
		)
		twin.scale = Vector3.ONE * maxf(0.001, body * (1 + 0.03 * sin(time * 2.3 + i * 2)))

	var spark := show.spark
	_spark.visible = spark > 0.02
	if _spark.visible:
		var pulse := lid * (1 + 0.05 * idle)
		_spark.scale = Vector3(spark * (1 + hop * 0.06), spark * pulse, spark * pulse)
		_spark.rotation.y = 0.0 if along_x else PI / 2

	_halo.position.y = body * -0.4
	_halo.shine(0.16 + spark * 0.34 + idle * 0.02)
	_halo.scale = Vector3.ONE * (4.6 + spark * 0.8 + show.won * 3)
	RenderingServer.global_shader_parameter_set(
		"nova_glow", (1.0 + idle * 0.06 + show.won * 1.1) * (0.45 + 0.55 * body)
	)

	# Upright on a floor of the Deep he darkens it a little, or he would seem to float.
	_shade.visible = show.dim() >= 3 and show.upright > 0.5 and show.spark < 0.5
	_shade.position.y = -1.475

	var r := Rules.reach(show.dim(), state.turn, state.thin)
	var goal := Vector3(r.x * 2 + 1, r.y * 2 + 1, r.z * 2 + 1)
	_size = goal + (_size - goal) * exp(-10 * dt)
	_outline_look.set_shader_parameter("size_half", (_size - Vector3.ONE * 0.02) / 2)
	_outline.custom_aabb = AABB(-_size / 2, _size)
	_outline.visible = frame > 0 and not state.won
	_draw_wisp(show, dt, camera)


func _draw_wisp(show: Show, dt: float, camera: Camera3D) -> void:
	var along_x := Rules.right_of(show.state.turn).x == 0
	var head := show.at
	head.y += (1 - show.spark) * 1.12 * show.upright
	head.x -= (sin(show.yaw) if along_x else 0.0) * 0.2 * (1 - show.spark)
	_tail[0] = head
	if not _started:
		_started = true
		_tail.fill(head)
	for i in range(1, WISP):
		var p := _tail[i]
		var k := float(i) / WISP
		var speed := 26 - i * 1.2
		var before := _tail[i - 1]
		p.x = Look.ease_to(p.x, before.x + sin(show.time * 2.4 - i * 0.55) * 0.05 * k, speed, dt)
		p.y = Look.ease_to(p.y, before.y + 0.085 * show.upright * (1 - show.spark * 0.6), speed, dt)
		p.z = Look.ease_to(
			p.z, before.z + cos(show.time * 1.9 - i * 0.5) * 0.035 * k * (1 - show.flat), speed, dt
		)
		_tail[i] = p
	_strip.clear_surfaces()
	_strip.surface_begin(Mesh.PRIMITIVE_TRIANGLE_STRIP)
	var from := camera.position
	for i in WISP:
		var p := _tail[i]
		var along := _tail[mini(WISP - 1, i + 1)] - _tail[maxi(0, i - 1)]
		var side := (from - p).cross(along).normalized()
		if side == Vector3.ZERO:
			side = Vector3.RIGHT
		var u := float(i) / (WISP - 1)
		side *= 0.2 * pow(1 - float(i) / WISP, 0.8) * (0.35 + 0.65 * minf(1, i / 2.0))
		_strip.surface_set_uv(Vector2(u, 0))
		_strip.surface_add_vertex(p + side)
		_strip.surface_set_uv(Vector2(u, 1))
		_strip.surface_add_vertex(p - side)
	_strip.surface_end()
