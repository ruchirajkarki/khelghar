class_name Guardians
extends RefCounted
## Those who stand in the way. Each world has its own kind.


static func make(show: Show) -> Thing:
	match show.room.id:
		"blinker":
			return OnTheLine.new(show, false)
		"keeper":
			return OnTheLine.new(show, true)
		"hedge":
			return Hedge.new(show)
		"locksmith":
			return Locksmith.new()
	return null


## One heavy-lidded eye.
class Eye extends Node3D:
	var _iris_look := Look.glow(Look.ROSE, 1.5)
	var _iris := Look.mesh(Shapes.sphere(24), _iris_look)
	var _lids: Array[Node3D] = []

	func _init(size: float, lid_color := Look.GUARDIAN) -> void:
		var white := StandardMaterial3D.new()
		white.albedo_color = Color("191312")
		white.roughness = 0.2
		add_child(Look.mesh(Shapes.sphere(24), white))
		_iris.scale = Vector3(0.42, 0.42, 0.2)
		add_child(_iris)
		var skin := StandardMaterial3D.new()
		skin.albedo_color = lid_color
		skin.roughness = 0.7
		var half := SphereMesh.new()
		half.radius = 1.09
		half.height = 1.09
		half.is_hemisphere = true
		half.radial_segments = 24
		half.rings = 8
		for top: bool in [true, false]:
			var hinge := Node3D.new()
			var lid := Look.mesh(half, skin)
			if not top:
				lid.rotation.z = PI
			hinge.add_child(lid)
			_lids.append(hinge)
			add_child(hinge)
		scale = Vector3.ONE * size

	## `open` from 0 to 1. `x` and `y` are where it looks, -1 to 1.
	func look(open: float, x: float, y: float) -> void:
		_iris.position = Vector3(x * 0.5, y * 0.4, sqrt(maxf(0.2, 0.8 - x * x * 0.25)))
		var a := 0.18 + open * 0.85
		_lids[0].rotation.x = -a
		_lids[1].rotation.x = a * 0.8
		_iris_look.set_shader_parameter("tint", Color(Look.ROSE, 0.25 + 0.75 * open))


## The Blinker and the Keeper: something that fills the end of the line and looks at him.
class OnTheLine extends Thing:
	var _big := false
	var _eye: Eye
	var _look := Look.material(preload("res://shaders/guardian.gdshader"), {"tint": Look.ROSE})
	var _bar: MeshInstance3D
	var _halo := Look.Halo.new(Look.ROSE, 7, 0.4)
	var _front := 0.0
	var _wide := 1.0
	var _flash := 0.0

	func _init(show: Show, big: bool) -> void:
		_big = big
		_front = _face(show)
		_eye = Eye.new(1.05 if big else 0.72)
		_bar = Look.mesh(Shapes.capsule(1, 2), _look)
		_bar.rotation.z = PI / 2
		add_child(_bar)
		add_child(_eye)
		add_child(_halo)
		_halo.scale = Vector3.ONE * (7 if big else 4)

	func _face(show: Show) -> float:
		var front := INF
		for wall in show.stage().walls:
			front = minf(front, wall.from.x)
		return front - 0.5

	func update(show: Show, dt: float) -> void:
		_front = Look.ease_to(_front, _face(show), 4, dt)
		var length := 9.0 if _big else 3.0
		var thick := 1.6 + 0.05 * sin(show.time * 1.4) if _big else 0.9
		_bar.scale = Vector3(thick, length / 4, thick)
		_bar.position = Vector3(_front + length / 2, show.state.at.y, 0)
		# Its lid drops one beat before a light sets off: you can always see it coming.
		var lamp := show.stage().lamps[0]
		var until := (lamp.every - show.state.beat % lamp.every) % lamp.every
		var goal := 0.12 if until == 1 else (1.15 if until == 0 else (0.55 if _big else 0.75))
		_wide = Look.ease_to(_wide, goal, 11, dt)
		_flash = Look.ease_to(_flash, 1.0 if until == 0 else 0.0, 7, dt)
		_eye.position = Vector3(_front + thick * 0.45, show.state.at.y, thick * 0.86)
		_eye.rotation.y = -0.35
		_eye.look(_wide, -0.75, sin(show.time * 0.7) * 0.08)
		_look.set_shader_parameter("cracks", float(show.state.stage + int(show.state.won)) if _big else 0.0)
		_look.set_shader_parameter("flash", _flash + show.shake * 0.8)
		_halo.position = _eye.position
		_halo.shine(0.18 + _flash * 0.4)
		var fade := maxf(0.001, 1 - show.won * 0.7)
		scale = Vector3(1, fade, fade)


## The Hedge: leaves of dark paper all the way up the wall, and two slow eyes in them.
class Hedge extends Thing:
	var _look := Look.material(preload("res://shaders/leaves.gdshader"))
	var _eyes: Array[Eye] = []

	func _init(show: Show) -> void:
		var x := 0
		var holes := PackedInt32Array()
		for gate in show.stage().gates:
			x = maxi(x, gate.from.x)
			holes.append(gate.from.y)
		var random := RandomNumberGenerator.new()
		random.seed = 5
		var spots: Array[Transform3D] = []
		while spots.size() < 190:
			var y := 0.6 + random.randf() * 10.6
			var side := -1 if random.randf() < 0.5 else 1
			var free := true
			for h in holes:
				free = free and absf(h - y) >= 0.62
			if not free:
				continue
			var turn := Basis(Vector3.BACK, side * -(0.7 + random.randf() * 1.1))
			var size := 0.5 + random.randf() * 0.55
			spots.append(Transform3D(
				turn.scaled(Vector3.ONE * size),
				Vector3(x + side * (0.2 + random.randf() * 0.32), y, (random.randf() - 0.5) * 0.75)
			))
		var all := MultiMesh.new()
		all.transform_format = MultiMesh.TRANSFORM_3D
		all.use_custom_data = true
		all.mesh = Shapes.leaf()
		all.instance_count = spots.size()
		for i in spots.size():
			all.set_instance_transform(i, spots[i])
			all.set_instance_custom_data(i, Color(float(i) / spots.size(), 0, 0, 0))
		var leaves := MultiMeshInstance3D.new()
		leaves.multimesh = all
		leaves.material_override = _look
		add_child(leaves)
		for i in 2:
			var eye := Eye.new(0.42, Color("2c3a24"))
			eye.position = Vector3(x - 0.62 + i * 1.24, 8.6, 0.5)
			_eyes.append(eye)
			add_child(eye)

	func update(show: Show, _dt: float) -> void:
		_look.set_shader_parameter("spark", show.spark)
		_look.set_shader_parameter("level", float(show.state.at.y))
		for i in 2:
			var eye := _eyes[i]
			var lid := 0.05 if sin(show.time * 0.5 + i * 0.12) > 0.985 else 0.7
			eye.look(
				lid,
				clampf((show.at.x - eye.position.x) / 12, -1, 1),
				clampf((show.at.y - eye.position.y) / 9, -1, 1)
			)
			eye.visible = show.spark < 0.6


## The Locksmith: a hooded thing with a keyhole for a face, always holding the key.
class Locksmith extends Thing:
	var _body := Node3D.new()
	var _look := Look.material(preload("res://shaders/cloak.gdshader"), {"tint": Color("5b5650")})
	var _hole := Look.glow(Look.AMBER, 1.3)
	var _seen := 0.0

	func _init() -> void:
		_body.add_child(Look.mesh(preload("res://art/bodies/locksmith.obj"), _look, true))
		var top := Look.mesh(Shapes.sphere(16), _hole)
		top.scale = Vector3.ONE * 0.12
		top.position = Vector3(0, 0.68, 0.4)
		_body.add_child(top)
		var rod := CylinderMesh.new()
		rod.top_radius = 0.04
		rod.bottom_radius = 0.09
		rod.height = 0.26
		var slot := Look.mesh(rod, _hole)
		slot.position = Vector3(0, 0.5, 0.42)
		_body.add_child(slot)
		add_child(_body)
		_body.position = Vector3(-1000, 0, 0)

	func update(show: Show, dt: float) -> void:
		var p := show.stage().keys[0].at(show.state.beat)
		var got := show.state.keys & 1
		# It stands on the wall over the slit it is guarding, leaning down.
		if _body.position.x < -500:
			_body.position = Vector3(p.x + 1, 0, p.z)
		_body.position.x = Look.ease_to(_body.position.x, p.x + 1, 5, dt)
		_body.position.z = Look.ease_to(_body.position.z, p.z, 5, dt)
		_body.position.y = 6.2 + absf(sin(show.time * 1.4)) * 0.12
		_body.rotation = Vector3(0.3 if got else 0.12, show.angle() + 0.2 + sin(show.time * 0.8) * 0.2, 0)
		var here := show.dim() >= 3 or show.in_slice(Vector4i(p.x, show.state.at.y, p.z, p.w))
		_seen = Look.ease_to(_seen, (0.4 if got else 1.0) if here else 0.0, 8, dt)
		_body.visible = _seen > 0.02
		_look.set_shader_parameter("fade", _seen)
		_hole.set_shader_parameter("tint", Color(Look.AMBER, _seen))
