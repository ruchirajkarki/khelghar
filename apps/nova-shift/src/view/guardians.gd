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
		"press":
			return Press.new(show)
		"king":
			return FoldedKing.new(show)
		"weathervane", "lamp-post":
			return Vane.new(show)
		"watcher":
			return Watcher.new(show)
		"sieve":
			return Sieve.new(show)
		"builder":
			return Builder.new()
	return null


## A row of folded points, standing up from the middle of a band.
static func crown(size: float, points: int) -> ArrayMesh:
	var at := PackedVector3Array()
	var leans := PackedVector3Array()
	for i in points:
		var a := (float(i) / points - 0.5) * 2 * size
		var b := (float(i + 1) / points - 0.5) * 2 * size
		var top := Vector3((a + b) / 2, size * (1.5 if i % 2 == 0 else 1.05), 0.06)
		# Each point is folded down its middle, so its two sides catch the light differently.
		for half: Array in [
			[Vector3(a, 0, 0), top, Vector3((a + b) / 2, 0, 0.16)],
			[Vector3((a + b) / 2, 0, 0.16), top, Vector3(b, 0, 0)],
		]:
			var n: Vector3 = (half[2] - half[0]).cross(half[1] - half[0]).normalized()
			for v: Vector3 in half:
				at.append(v)
				leans.append(n)
			for v: Vector3 in [half[0], half[2], half[1]]:
				at.append(v)
				leans.append(-n)
	var a := []
	a.resize(Mesh.ARRAY_MAX)
	a[Mesh.ARRAY_VERTEX] = at
	a[Mesh.ARRAY_NORMAL] = leans
	var mesh := ArrayMesh.new()
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, a)
	return mesh


## One heavy-lidded eye.
class Eye extends Node3D:
	var _iris_look := Look.glow(Look.ROSE, 1.1)
	var _iris := Look.mesh(Shapes.sphere(24), _iris_look)
	var _lids: Array[Node3D] = []

	func _init(size: float, lid_color := Look.GUARDIAN) -> void:
		var ball := Look.material(preload("res://shaders/gem.gdshader"), {"tint": Color("2a1f22")})
		add_child(Look.mesh(Shapes.sphere(24), ball))
		_iris.scale = Vector3(0.42, 0.42, 0.2)
		add_child(_iris)
		var skin := Look.material(preload("res://shaders/cloak.gdshader"), {"tint": lid_color.lightened(0.12)})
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
		_body.scale = Vector3.ONE * maxf(0.01, _seen)
		_hole.set_shader_parameter("tint", Color(Look.AMBER, _seen))


## The Press: two eyes under one heavy brow, on the front of the block that comes down.
class Press extends Thing:
	var _eyes: Array[Eye] = []
	var _brow := Look.mesh(BoxMesh.new(), Look.glow(Color("120a0b")))
	var _y := 0.0

	func _init(show: Show) -> void:
		_y = _goal(show).y
		for i in 2:
			var eye := Eye.new(0.62)
			_eyes.append(eye)
			add_child(eye)
		(_brow.mesh as BoxMesh).size = Vector3(4.4, 0.34, 0.5)
		add_child(_brow)

	func _goal(show: Show) -> Vector3:
		var box := show.stage().movers[0].box(show.state.beat)
		return Vector3(box.from.x + box.to.x, box.from.y + box.to.y, 0) / 2

	func update(show: Show, dt: float) -> void:
		var goal := _goal(show)
		var falling := goal.y < _y - 0.1
		_y = Look.ease_to(_y, goal.y, 60.0 if show.still else 8.5, dt)
		var here := show.dim() >= 2
		visible = here
		for i in 2:
			_eyes[i].position = Vector3(goal.x + (i * 2 - 1) * 1.25, _y - 0.1, 0.5)
			_eyes[i].look(0.35 if falling else 0.8, clampf((show.at.x - goal.x) / 8, -1, 1),
				clampf((show.at.y - _y) / 5, -1, 1))
		_brow.position = Vector3(goal.x, _y + (0.5 if falling else 0.72), 0.62)


## The Folded King: a paper crown as tall as the room, and one eye that turns over with it.
class FoldedKing extends Thing:
	var _look := Look.material(preload("res://shaders/cloak.gdshader"), {"tint": Color("a5494f")})
	var _dark := Look.material(preload("res://shaders/cloak.gdshader"), {"tint": Color("5c2a31")})
	var _sheets: Array[MeshInstance3D] = []
	var _eye := Eye.new(1.15, Color("7d3a41"))
	var _halo := Look.Halo.new(Look.ROSE, 9, 0.2)
	var _front := 0.0
	var _over := 1.0

	func _init(show: Show) -> void:
		_front = _face(show)
		for i in 3:
			var sheet := Look.mesh(Guardians.crown(5.2 - i * 0.8, 7 - i), _look if i % 2 == 0 else _dark, true)
			# The points lean out towards him.
			sheet.rotation.z = PI / 2
			_sheets.append(sheet)
			add_child(sheet)
		add_child(_eye)
		add_child(_halo)

	func _face(show: Show) -> float:
		var front := INF
		for wall in show.stage().walls:
			if wall.look == "guardian":
				front = minf(front, wall.from.x)
		return front - 0.5

	func update(show: Show, dt: float) -> void:
		_front = Look.ease_to(_front, _face(show), 3, dt)
		_over = Look.ease_to(_over, -show.state.fall, 6, dt)
		var gone := show.won * 0.5
		var small := maxf(0.02, 1 - show.state.stage * 0.18 - gone)
		var flat := 1 - show.spark
		for i in 3:
			var sheet := _sheets[i]
			var fold := 0.16 + 0.05 * sin(show.time * 0.9 + i * 1.7) + show.shake * 0.12
			sheet.position = Vector3(_front + 1.1 + i * 0.7, 6, 0.42 + i * 0.1)
			sheet.scale = Vector3(small, fold * small * maxf(0.05, flat), 1)
			sheet.visible = flat > 0.05
		_eye.visible = flat > 0.3
		_eye.position = Vector3(_front + 2.6, 6 + _over * 0.5, 0.75)
		_eye.rotation.z = (1 - _over) * PI / 2
		_eye.scale = Vector3.ONE * maxf(0.02, 1.15 * small)
		var to := Vector2(show.at.x - _eye.position.x, (show.at.y - _eye.position.y) * signf(_over))
		var tide := show.stage().tide
		var soon := tide != "" and tide[(show.state.beat + 1) % tide.length()] == "#"
		_eye.look(0.18 if soon else 0.95, clampf(to.x / 10, -1, 1), clampf(to.y / 6, -1, 1))
		_halo.position = _eye.position
		_halo.shine(flat * (0.1 + 0.3 * float(soon)))


## An arrow on a post, and an eye behind each of its lights.
class Vane extends Thing:
	var _arrow := Node3D.new()
	var _metal := Look.material(preload("res://shaders/gem.gdshader"), {"tint": Color("9c8a78")})
	var _eyes: Array[Eye] = []
	var _middle := Vector3.ZERO

	func _init(show: Show) -> void:
		var box: Room.Beam = show.stage().beams[0]
		_middle = Vector3(box.from.x + box.to.x, box.from.y + box.to.y, box.from.z + box.to.z) / 2
		var top := box.to.y + 0.5
		var post := CylinderMesh.new()
		post.top_radius = 0.07
		post.bottom_radius = 0.12
		post.height = 1.4
		var pole := Look.mesh(post, _metal, true)
		pole.position = Vector3(_middle.x, top + 0.7, _middle.z)
		add_child(pole)
		var rod := CylinderMesh.new()
		rod.top_radius = 0.06
		rod.bottom_radius = 0.06
		rod.height = 3.2
		var shaft := Look.mesh(rod, _metal, true)
		shaft.rotation.z = PI / 2
		_arrow.add_child(shaft)
		var tip := CylinderMesh.new()
		tip.top_radius = 0.0
		tip.bottom_radius = 0.42
		tip.height = 0.9
		var head := Look.mesh(tip, _metal, true)
		head.rotation.z = -PI / 2
		head.position.x = 1.9
		_arrow.add_child(head)
		var tail := Look.mesh(Guardians.crown(0.55, 3), _metal, true)
		tail.position = Vector3(-1.5, 0, 0)
		_arrow.add_child(tail)
		_arrow.position = Vector3(_middle.x, top + 1.45, _middle.z)
		add_child(_arrow)
		for beam in show.stage().beams:
			var eye := Eye.new(0.85)
			_eyes.append(eye)
			add_child(eye)

	func update(show: Show, dt: float) -> void:
		var beams := show.stage().beams
		for i in beams.size():
			var angle := show.angle() + beams[i].way * PI / 2
			var out := Vector3(cos(angle), 0, -sin(angle))
			_eyes[i].position = _middle + out * 1.45
			_eyes[i].rotation.y = angle + PI / 2
			_eyes[i].look(0.95, 0, sin(show.time * 0.8) * 0.1)
		_arrow.rotation.y = show.angle() + beams[0].way * PI / 2 + sin(show.time * 2.1) * 0.03


## The Watcher: an eye on every face, and only those turned your way are open.
class Watcher extends Thing:
	const SIDES := [Vector3.RIGHT, Vector3.LEFT, Vector3.BACK, Vector3.FORWARD, Vector3.UP]
	var _eyes: Array[Eye] = []
	var _open := PackedFloat32Array([0, 0, 0, 0, 0])
	var _halo := Look.Halo.new(Look.ROSE, 12, 0.1)
	var _middle := Vector3.ZERO

	func _init(show: Show) -> void:
		var box: Room.Beam = show.stage().beams[0]
		_middle = Vector3(box.from.x + box.to.x, box.from.y + box.to.y, box.from.z + box.to.z) / 2
		for side: Vector3 in SIDES:
			var eye := Eye.new(1.18)
			eye.position = _middle + side * (2.3 if side == Vector3.UP else 1.3)
			if side == Vector3.UP:
				eye.rotation.x = -PI / 2
			else:
				eye.rotation.y = atan2(side.x, side.z)
			_eyes.append(eye)
			add_child(eye)
		_halo.position = _middle
		add_child(_halo)

	func update(show: Show, dt: float) -> void:
		var state := show.state
		var seen := false
		for i in 5:
			var open := 0.0
			for beam in show.stage().beams:
				var p := beam.points(state.turn, state.beat)
				var way := Vector3.RIGHT * p.y if p.x == 0 else Vector3.BACK * p.y
				if way == SIDES[i]:
					open = 1.0
			_open[i] = Look.ease_to(_open[i], open, 9, dt)
			seen = seen or open > 0
			_eyes[i].look(_open[i], sin(show.time * 0.5 + i) * 0.15 * _open[i], 0)
			_eyes[i].visible = show.dim() >= 3 or absf((_eyes[i].position - show.at)[2 - Rules.line_axis(state.turn)]) < 1.6
		_halo.shine(0.1 + show.shake * 0.3 + minf(show.won, 1) * 0.5)
		scale = Vector3.ONE


## The Sieve: a sleepy eye at the top of every one of its walls.
class Sieve extends Thing:
	var _eyes: Array[Eye] = []

	func _init(show: Show) -> void:
		var seen := {}
		for wall in show.stage().walls:
			if wall.look == "guardian" and not seen.has(wall.from.x):
				seen[wall.from.x] = true
				var eye := Eye.new(0.55)
				eye.position = Vector3(wall.from.x, wall.to.y + 1.0, 3)
				_eyes.append(eye)
				add_child(eye)

	func update(show: Show, _dt: float) -> void:
		for i in _eyes.size():
			var to := show.at - _eyes[i].position
			_eyes[i].rotation.y = atan2(to.x, to.z + 6)
			var past := show.at.x > _eyes[i].position.x + 1
			_eyes[i].look(0.95 if past else 0.4 + 0.1 * sin(show.time * 0.7 + i), 0, -0.6)


## The Builder: tall, stooped, and in no hurry. He stands at the end of each of his rooms.
class Builder extends Thing:
	var _look := Look.material(preload("res://shaders/cloak.gdshader"), {"tint": Color("7a7566")})
	var _figure := Node3D.new()
	var _eyes: Array[Eye] = []
	var _stone := Look.mesh(Shapes.shard(49), Look.material(preload("res://shaders/gem.gdshader"), {"tint": Look.MINT}))
	var _halo := Look.Halo.new(Look.GLOW, 9, 0.2)
	var _held := 0.0

	func _init() -> void:
		_figure.add_child(Look.mesh(preload("res://art/bodies/builder.obj"), _look, true))
		for i in 2:
			var eye := Eye.new(0.13, Color("5d594d"))
			eye.position = Vector3((i * 2 - 1) * 0.17, 1.12, 0.48)
			_eyes.append(eye)
			_figure.add_child(eye)
		_stone.position = Vector3(0, -0.28, 1.1)
		_figure.add_child(_stone)
		_halo.position = Vector3(0, 0.2, 1)
		_figure.add_child(_halo)
		_figure.scale = Vector3.ONE * 1.9
		add_child(_figure)

	func update(show: Show, dt: float) -> void:
		var size := show.room.size
		var goal := show.stage().goal
		position = Vector3(size.x + 1.4, 5.4 + sin(show.time * 0.6) * 0.12, goal.z - 0.6)
		if show.dim() == 1:
			position.y = show.state.at.y - 1.6
		_figure.rotation.y = lerp_angle(_figure.rotation.y, show.angle() - 0.75, 1 - exp(-4 * dt))
		_figure.rotation.x = 0.06
		_held = Look.ease_to(_held, 1.0 if show.state.won else 0.0, 2, dt)
		_stone.rotation.y += dt * 0.6
		_stone.scale = Vector3.ONE * (0.55 + _held * 0.4)
		_halo.shine(0.14 + 0.05 * sin(show.time) + _held * 0.4)
		for eye in _eyes:
			eye.look(0.04 if sin(show.time * 0.45) > 0.985 else 0.62, -0.5, -0.1)
