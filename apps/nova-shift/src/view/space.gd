class_name Space
extends Node3D
## The dark the rooms float in: haze, stars, drifting dust, and huge quiet shapes far away.

var _sky: MeshInstance3D
var _dust_look := Look.material(preload("res://shaders/dust.gdshader"))
var _far := Node3D.new()
var _drift := 0.0


func _init(world: int, many: int, size: Vector4i) -> void:
	var haze: Array = Look.HAZE[world]
	_sky = Look.mesh(Shapes.sphere(32), Look.material(preload("res://shaders/sky.gdshader"), {
		"low": haze[0], "high": haze[1], "stars": haze[2],
	}))
	_sky.scale = Vector3.ONE * 400
	add_child(_sky)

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
	dust.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	dust.custom_aabb = AABB(Vector3.ONE * -500, Vector3.ONE * 1000)
	add_child(dust)

	# Slabs from other rooms, far enough off to be only shapes.
	if world > 1:
		var look := Look.glow((haze[1] as Color).darkened(0.62))
		for i in 9:
			var shape := BoxMesh.new()
			shape.size = Vector3(14 + (i * 7) % 11 * 2, 4 + (i * 3) % 5 * 4, 9 + (i * 5) % 7 * 2)
			var slab := Look.mesh(shape, look)
			var a := i / 9.0 * TAU + 0.4
			slab.position = Vector3(sin(a) * (190 + i * 9), -60 + (i * 41) % 110, cos(a) * (190 + i * 9))
			slab.rotation = Vector3(i * 0.7, i * 1.3, i * 0.4)
			_far.add_child(slab)
	_far.position = Vector3(size.x / 2.0, 0, size.z / 2.0)
	add_child(_far)


func update(show: Show, dt: float, camera: Camera3D) -> void:
	_drift += dt * (1 - show.hush)
	_sky.position = camera.position
	_dust_look.set_shader_parameter("drift", _drift)
	_dust_look.set_shader_parameter("falling", show.upright)
	# On a line, or on a page, there is no far away.
	_far.visible = show.dim() >= 3
	_far.rotation.y = _drift * 0.002
