class_name Space
extends Node3D
## What the rooms float in: the painted sky, drifting dust, rocks and a far world in the
## Deep, and hills of cut paper behind the Flat.

const ROCKS := 34
## Across the picture behind a sculpted room.
const BACK := 70.0

var _sky: MeshInstance3D
var _sky_look: ShaderMaterial
var _dust_look := Look.material(preload("res://shaders/dust.gdshader"))
var _far := Node3D.new()
var _rocks := MultiMesh.new()
var _paper := Node3D.new()
var _back: MeshInstance3D
var _drift := 0.0
var size_x := 0.0
var _flat := 0.0


func _init(room: Room, many: int) -> void:
	var world := room.world
	var size := room.size
	var place := Look.place(world)
	_sky_look = Look.material(preload("res://shaders/sky.gdshader"), {"picture": place.sky})
	_sky_look.render_priority = Material.RENDER_PRIORITY_MAX
	_sky = Look.mesh(Shapes.sphere(64), _sky_look)
	_sky.scale = Vector3.ONE * 400
	add_child(_sky)
	var middle := Vector3(size.x, size.y, size.z) / 2
	size_x = size.x
	_add_dust(many, size)
	if room.id in Look.REAL:
		_back = Look.mesh(Shapes.quad(), Look.material(preload("res://shaders/real_far.gdshader"), {
			"picture": preload("res://art/real/canyon.webp"),
		}))
		_back.sorting_offset = -10
		_back.scale = Vector3(BACK, BACK, 1)
		_back.position = Vector3(middle.x, middle.y - 1, -16)
		add_child(_back)
	elif world > 1:
		_far.position = middle
		_paper.position = middle
		add_child(_far)
		add_child(_paper)
		_add_far(place)
		for i in 3:
			var sheet := Look.mesh(
				Shapes.hills(190, 13 + i * 9, world * 3.1 + i * 2.3, place.air.darkened(0.78 - i * 0.18)),
				Look.material(preload("res://shaders/paper.gdshader"))
			)
			sheet.position = Vector3(0, -middle.y - 7 + i * 1.5, -14 - i * 13)
			_paper.add_child(sheet)


func _add_dust(many: int, size: Vector4i) -> void:
	var all := MultiMesh.new()
	all.transform_format = MultiMesh.TRANSFORM_3D
	all.use_custom_data = true
	all.mesh = Shapes.quad()
	all.instance_count = many
	for i in many:
		var p := Vector3(
			randf_range(-0.5, 0.5) * (size.x + 16) + size.x / 2.0,
			randf_range(-9, 9) + size.y / 2.0,
			randf_range(-9, 9) + size.z / 2.0
		)
		all.set_instance_transform(i, Transform3D(Basis(), p))
		all.set_instance_custom_data(i, Color(randf(), 0, 0, 0))
	var dust := MultiMeshInstance3D.new()
	dust.multimesh = all
	dust.material_override = _dust_look
	dust.custom_aabb = AABB(Vector3.ONE * -500, Vector3.ONE * 1000)
	add_child(dust)


func _add_far(place: Look.Place) -> void:
	var random := RandomNumberGenerator.new()
	random.seed = 11
	_rocks.transform_format = MultiMesh.TRANSFORM_3D
	_rocks.mesh = Shapes.rock(2)
	_rocks.instance_count = ROCKS
	for i in ROCKS:
		var a := i * 2.39996
		var r := 34 + i * 3.1
		var size := random.randf_range(0.6, 2.6) * (1 + i * 0.05)
		var turn := Basis.from_euler(Vector3(random.randf(), random.randf(), random.randf()) * TAU)
		_rocks.set_instance_transform(i, Transform3D(
			turn.scaled(Vector3.ONE * size), Vector3(cos(a) * r, random.randf_range(-34, 12), sin(a) * r)
		))
	var node := MultiMeshInstance3D.new()
	node.multimesh = _rocks
	node.material_override = Look.material(Look.ROCK_SHADER, {"tint": place.stone.lerp(place.air, 0.55)})
	_far.add_child(node)
	for i in 4:
		# One for each way the room can be turned.
		var world := Look.mesh(Shapes.sphere(48), Look.material(preload("res://shaders/planet.gdshader"), {
			"tint": place.air.lightened(0.2), "air": place.glass,
		}))
		var a := i * PI / 2 - 0.34 + 0.27 * (1 if i % 2 else -1)
		world.scale = Vector3.ONE * (22 + i * 6)
		world.position = Vector3(-sin(a) * 260, -128 - i * 9, -cos(a) * 260)
		_far.add_child(world)


func update(show: Show, dt: float, camera: Rig) -> void:
	_drift += dt * (1 - show.hush)
	_sky.position = camera.position
	# A line has nothing beside it, and a page has only more pages behind.
	_flat = Look.ease_to(_flat, show.flat, 9, dt)
	_sky_look.set_shader_parameter("dim", 1 - show.spark * 0.35)
	_dust_look.set_shader_parameter("drift", _drift)
	if _back:
		_back.position.x = lerpf(camera.position.x, size_x / 2, 0.9)
		(_back.material_override as ShaderMaterial).set_shader_parameter("dim", 1 - show.spark * 0.45)
		return
	_dust_look.set_shader_parameter("falling", show.upright)
	_far.visible = show.dim() >= 3
	if camera.span:
		# Too big a place to stand still in: what is far goes along.
		_far.position.x = show.at.x
		_paper.position.x = show.at.x
	_far.rotation.y = _drift * 0.004
	_paper.visible = _flat > 0.02 and show.dim() == 2
	_paper.rotation.y = show.angle()
	_paper.scale = Vector3(1, maxf(0.02, _flat), 1)
