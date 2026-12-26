class_name Movers
extends RefCounted
## What has a will of its own: beams, plates, the Follower, the Echo and the folk.


## Straight light out of a guardian, cut off by whatever stands in it. It keeps pointing the
## same way on screen while the room turns under it.
class Beams extends Thing:
	var _pivots: Array[Node3D] = []
	var _next: Array[Node3D] = []
	var _told := ""
	var _spin := PackedFloat32Array()
	var _sweeps := PackedInt32Array()

	func _init(stage: Room.Stage) -> void:
		for beam in stage.beams:
			for later: bool in [false, true]:
				var pivot := Node3D.new()
				pivot.position = _middle(beam)
				add_child(pivot)
				(_next if later else _pivots).append(pivot)
			_spin.append(0)
			_sweeps.append(beam.sweep[0])

	func _middle(beam: Room.Beam) -> Vector3:
		var a := beam.from
		var b := beam.to
		return Vector3(a.x + b.x, a.y + b.y, a.z + b.z) / 2

	func update(show: Show, dt: float) -> void:
		var stage := show.stage()
		if stage.beams.is_empty():
			return
		var state := show.state
		var told := "%d %d %d %s %d %d" % [
			show.dim(), state.turn, state.beat if stage.cycle > 1 else 0, state.at, state.keys, state.stage,
		]
		var ahead := fposmod(state.turn - show.turn, 4.0)
		var left := ahead - 4 if ahead > 2 else ahead
		for i in stage.beams.size():
			var beam := stage.beams[i]
			var now := beam.sweep[state.beat % beam.sweep.size()]
			if now != _sweeps[i]:
				var by := posmod(now - _sweeps[i], 4)
				_spin[i] = float(by - 4 if by > 2 else by)
				_sweeps[i] = now
			_spin[i] = Look.ease_to(_spin[i], 0, 7, dt)
			var lag := (0.0 if beam.fixed else left) + _spin[i]
			_pivots[i].rotation.y = -lag * PI / 2
			_next[i].rotation.y = -(0.0 if beam.fixed else left) * PI / 2
		if told == _told:
			return
		_told = told
		for i in stage.beams.size():
			var beam := stage.beams[i]
			_draw_beam(show, beam, state, _pivots[i], 0.15)
			var then := state.copy()
			then.beat = (state.beat + 1) % stage.cycle
			for old in _next[i].get_children():
				old.queue_free()
			if not state.held and beam.points(then.turn, then.beat) != beam.points(state.turn, state.beat):
				_draw_beam(show, beam, then, _next[i], 0.05)

	func _draw_beam(show: Show, beam: Room.Beam, s: State, pivot: Node3D, strength: float) -> void:
		for old in pivot.get_children():
			old.queue_free()
		var p := beam.points(s.turn, s.beat)
		var a := 1
		var b := 2 if p.x == 0 else 0
		var edge := beam.to[p.x] if p.y > 0 else beam.from[p.x]
		var size := show.room.size
		# How far each cell of its face shines, then the biggest squares that shine as far.
		var tall := beam.to[a] - beam.from[a] + 1
		var wide := beam.to[b] - beam.from[b] + 1
		var long := PackedInt32Array()
		for v in wide:
			for u in tall:
				var cell := s.at
				cell.w = clampi(s.at.w, beam.from.w, beam.to.w)
				cell[a] = beam.from[a] + u
				cell[b] = beam.from[b] + v
				cell[p.x] = edge + p.y
				var n := 0
				while cell[p.x] >= 0 and cell[p.x] < size[p.x] and Rules.lit_by(show.room, s, beam, cell):
					n += 1
					cell[p.x] += p.y
				long.append(n)
		for v in wide:
			for u in tall:
				var n := long[v * tall + u]
				if n <= 0:
					continue
				var u2 := u
				while u2 + 1 < tall and long[v * tall + u2 + 1] == n:
					u2 += 1
				var v2 := v
				while v2 + 1 < wide and _all(long, v2 + 1, tall, u, u2, n):
					v2 += 1
				for i in range(v, v2 + 1):
					for j in range(u, u2 + 1):
						long[i * tall + j] = 0
				var box := Box4.new(s.at, s.at)
				box.from[a] = beam.from[a] + u
				box.to[a] = beam.from[a] + u2
				box.from[b] = beam.from[b] + v
				box.to[b] = beam.from[b] + v2
				box.from[p.x] = mini(edge + p.y, edge + p.y * n)
				box.to[p.x] = maxi(edge + p.y, edge + p.y * n)
				_ray(show, pivot, box, p, strength)

	static func _all(long: PackedInt32Array, v: int, tall: int, from: int, to: int, n: int) -> bool:
		for u in range(from, to + 1):
			if long[v * tall + u] != n:
				return false
		return true

	func _ray(show: Show, pivot: Node3D, box: Box4, p: Vector2i, strength: float) -> void:
		var e := show.extent(box)
		if not e.here:
			return
		var size := e.high - e.low
		var half := Vector3(size[p.x], size.y, size[2 if p.x == 0 else 0]) / 2
		var cube := BoxMesh.new()
		cube.size = Vector3.ONE
		var ray := Look.mesh(cube, Look.material(preload("res://shaders/beam.gdshader"), {
			"tint": Color(Look.ROSE, strength), "size_half": half,
		}))
		ray.custom_aabb = AABB(-half, half * 2)
		# Its own x runs away from the source.
		var angle := 0.0
		if p.x == 0:
			angle = 0.0 if p.y > 0 else PI
		else:
			angle = -PI / 2 if p.y > 0 else PI / 2
		ray.rotation.y = angle
		ray.position = (e.low + e.high) / 2 - pivot.position
		pivot.add_child(ray)


## Plates to stand on, and as many dots on each as on the wall it opens.
class Plates extends Thing:
	var _rings: Array[ShaderMaterial] = []
	var _plates: Array[Node3D] = []
	var _down := PackedFloat32Array()
	var _dots: Array[Look.Halo] = []

	func _init(stage: Room.Stage) -> void:
		var n := 0
		for hatch in stage.hatches:
			n += 1
			var plate := Node3D.new()
			var p := hatch.plate
			plate.position = Vector3(p.x, p.y - 0.5, p.z)
			for r: float in [1.3, 0.95]:
				var look := Look.glow(Look.EYE, 1.1)
				var ring := Look.mesh(Shapes.torus(r, 0.05, 40), look)
				ring.position.y = 0.06
				plate.add_child(ring)
				_rings.append(look)
			add_child(plate)
			_plates.append(plate)
			_down.append(0)
			for i in n:
				for wall: bool in [false, true]:
					var dot := Look.Halo.new(Look.EYE, 0.5, 0.0)
					var off := (i - (n - 1) / 2.0) * 0.5
					dot.position = Vector3(
						(hatch.from.x + hatch.to.x) / 2.0, hatch.to.y + 0.9, (hatch.from.z + hatch.to.z) / 2.0 + off
					) if wall else plate.position + Vector3(off, 0.2, 0)
					dot.set_meta("hatch", n - 1)
					dot.set_meta("wall", wall)
					_dots.append(dot)
					add_child(dot)

	func update(show: Show, dt: float) -> void:
		var stage := show.stage()
		for i in stage.hatches.size():
			var on := Rules.pressed(stage, show.state, stage.hatches[i].plate)
			_down[i] = Look.ease_to(_down[i], 1.0 if on else 0.0, 10, dt)
			var here := 1.0 if show.in_slice(stage.hatches[i].plate) else 0.25
			for k in 2:
				_rings[i * 2 + k].set_shader_parameter(
					"tint", Color(Look.EYE.lerp(Look.GLOW, _down[i]), here * (0.55 + 0.45 * _down[i]))
				)
			_plates[i].scale = Vector3.ONE * (1 - _down[i] * 0.12)
		for dot in _dots:
			var i: int = dot.get_meta("hatch")
			var there: bool = dot.get_meta("wall") or show.in_slice(stage.hatches[i].plate)
			dot.shine((0.55 + 0.4 * _down[i]) if there else 0.12)


## It only wants company. It steps when he steps.
class Follower extends Thing:
	var _look := Look.material(preload("res://shaders/guardian.gdshader"), {"tint": Look.ROSE})
	var _body := Look.mesh(Shapes.capsule(0.42, 1.1), _look)
	var _eye := Guardians.Eye.new(0.36)
	var _halo := Look.Halo.new(Look.ROSE, 2.6, 0.25)
	var _at := -1.0
	var _here := 0.0

	func _init(stage: Room.Stage) -> void:
		_at = stage.follower
		_here = 1.0 if stage.follower >= 0 else 0.0
		add_child(_body)
		add_child(_eye)
		add_child(_halo)

	func update(show: Show, dt: float) -> void:
		var foe := show.state.foe
		visible = _here > 0.02
		if foe >= 0:
			if absf(foe - _at) > 4:
				_at = foe
			_at = Look.ease_to(_at, foe, 12, dt)
		_here = Look.ease_to(_here, 1.0 if foe >= 0 else 0.0, 9, dt)
		var side := signf(show.at.x - _at)
		position = Vector3(_at, show.state.at.y, 0)
		var hop := sin(show.hop * PI)
		_body.scale = Vector3(1 + hop * 0.16, 1 - hop * 0.1, 1) * maxf(0.001, _here)
		_eye.scale = Vector3.ONE * maxf(0.001, 0.36 * _here)
		_eye.position = Vector3(side * 0.12, 0.1, 0.36)
		var near := clampf(1 - absf(show.at.x - _at) / 14, 0, 1)
		_eye.look(0.45 + near * 0.55, side * 0.8, 0)
		_look.set_shader_parameter("flash", near * near * 0.6)
		_halo.shine(0.22 * _here * (0.5 + near))


## Himself, a few beats ago.
class Echo extends Thing:
	var _look := Look.material(preload("res://shaders/twin.gdshader"), {"fade": 0.0})
	var _body := Look.mesh(NovaBody.BODY, _look)
	var _halo := Look.Halo.new(Look.CHALK, 3.4, 0.0)
	var _frame_look := Look.material(Look.FRAME_SHADER, {
		"tint": Color(Look.CHALK, 0), "size_half": Vector3(1.5, 1.5, 1.5), "dashes": 1.0,
	})
	var _frame := Look.mesh(Shapes.frame(), _frame_look)
	var _here := 0.0
	var _fresh := true

	func _init() -> void:
		_frame.custom_aabb = AABB(Vector3.ONE * -1.5, Vector3.ONE * 3)
		add_child(_body)
		add_child(_halo)
		add_child(_frame)

	func update(show: Show, dt: float) -> void:
		var stage := show.stage()
		var echo := Rules.echo_of(stage, show.state) if stage.echo else null
		var seen := echo != null and (show.dim() == 4 or absi(echo.at.w - show.state.at.w) < 1)
		_here = Look.ease_to(_here, 1.0 if seen else (0.25 if echo else 0.0), 7, dt)
		visible = _here > 0.02
		if echo:
			var goal := Vector3(echo.at.x, echo.at.y, echo.at.z)
			if _fresh or position.distance_to(goal) > 6:
				position = goal
				_fresh = false
			var way := goal - position
			if Vector2(way.x, way.z).length() > 0.1:
				_body.rotation.y = lerp_angle(_body.rotation.y, atan2(way.x, way.z), 1 - exp(-10 * dt))
			position = position.lerp(goal, 1 - exp(-12 * dt))
		else:
			_fresh = true
		_look.set_shader_parameter("fade", _here * 1.1)
		_halo.shine(_here * 0.16)
		_frame_look.set_shader_parameter("tint", Color(Look.CHALK, _here * 0.35))


## The people of free play, who have nowhere to be.
class Folk extends Thing:
	const TINT := {
		"keeper": Color("5a3338"), "flat": Color("c9b48a"), "king": Color("a5494f"),
		"deep": Color("93a097"), "watcher": Color("4a3a3c"), "open": Color("b9926a"),
		"builder": Color("6c6a5e"),
	}
	var data: Dictionary
	var at := Vector4i.ZERO
	var _body := Node3D.new()
	var _look: ShaderMaterial
	var _eyes: Array[Guardians.Eye] = []
	var _here := 0.0
	var _seed := 0.0

	func _init(d: Dictionary) -> void:
		data = d
		at = Room.point(d.at)
		_seed = at.x * 1.7
		_look = Look.material(preload("res://shaders/cloak.gdshader"), {"tint": TINT[d.kind]})
		var size := 0.3
		var where := [Vector3(-0.16, 0.3, 0.12), Vector3(0.16, 0.3, 0.12)]
		match d.kind:
			"keeper":
				var bar := Look.mesh(Shapes.capsule(0.5, 1.8), _look)
				bar.rotation.z = PI / 2
				_body.add_child(bar)
				where = [Vector3(-0.5, 0.1, 0.42)]
				size = 0.36
			"flat":
				_body.add_child(Look.mesh(preload("res://art/bodies/flat.obj"), _look, true))
				size = 0.13
			"king":
				_body.add_child(Look.mesh(preload("res://art/bodies/flat.obj"), _look, true))
				_body.add_child(Look.mesh(Guardians.crown(0.42, 5), _look))
				size = 0.13
			"deep":
				_body.add_child(Look.mesh(preload("res://art/bodies/deep.obj"), _look, true))
				where = [Vector3(-0.13, 0.66, 0.3), Vector3(0.1, 0.66, 0.3)]
				size = 0.09
			"watcher":
				var cube := BoxMesh.new()
				cube.size = Vector3.ONE * 1.7
				_body.add_child(Look.mesh(cube, _look, true))
				where = [Vector3(0, 0, 0.8), Vector3(0, 0, -0.8), Vector3(0.8, 0, 0), Vector3(-0.8, 0, 0)]
				size = 0.42
			"open":
				_body.add_child(Look.mesh(Shapes.sphere(32), _look, true))
				where = [Vector3(-0.26, 0.2, 0.82), Vector3(0.26, 0.2, 0.82)]
				size = 0.16
			"builder":
				var tall := Look.mesh(preload("res://art/bodies/builder.obj"), _look, true)
				tall.position.y = 2.2
				_body.add_child(tall)
				where = [Vector3(-0.15, 3.34, 0.46), Vector3(0.15, 3.34, 0.46)]
				size = 0.1
		for w: Vector3 in where:
			var eye := Guardians.Eye.new(size, TINT[d.kind])
			eye.position = w
			eye.rotation.y = atan2(w.x, w.z) if d.kind == "watcher" else 0.0
			_eyes.append(eye)
			_body.add_child(eye)
		add_child(_body)

	func update(show: Show, dt: float) -> void:
		var here := show.in_slice(at) or (show.dim() >= 3 and absi(at.w - show.state.at.w) <= 1)
		_here = Look.ease_to(_here, 1.0 if here else 0.0, 8, dt)
		visible = _here > 0.02 and not show.is_far(at)
		if not visible:
			return
		scale = Vector3.ONE * _here
		var float_ := 0.12 * sin(show.time * 0.9 + _seed) if data.kind in ["open", "watcher"] else 0.0
		position = Vector3(at.x, at.y + float_, at.z)
		var to := show.at - position
		var flat: bool = data.kind in ["flat", "king", "keeper"]
		var want := show.angle() if flat else atan2(to.x, to.z)
		_body.rotation.y = lerp_angle(_body.rotation.y, want, 1 - exp(-4 * dt))
		var lid := 0.05 if sin(show.time * 0.6 + _seed) > 0.985 else 0.75
		if data.kind == "watcher":
			lid = 0.06
		for eye in _eyes:
			eye.look(lid, clampf(to.x / 6, -1, 1) if flat else 0.0, clampf(to.y / 6, -1, 1))
