class_name Slabs
extends Node3D
## Everything square: floors, walls, gates and doors, folding along with the room.

const SOLID := {"stone": 1.0, "guardian": 1.0, "glass": 0.42, "gate": 1.0, "door": 0.72}


class Slab:
	var kind := ""
	var box: Box4
	var gate: Room.Gate
	var key := -1
	var mesh: MeshInstance3D
	var look: ShaderMaterial
	var chalk: MeshInstance3D
	var chalk_look: ShaderMaterial
	var low := Vector3.ZERO
	var high := Vector3.ZERO
	var here := 0.0
	var near := 0.0
	var open := 0.0
	var laid := false
	var faded := -1.0
	var pips: Array[Look.Halo] = []


var _slabs: Array[Slab] = []


func _init(show: Show) -> void:
	var stage := show.stage()
	for wall in stage.walls:
		_add(show, wall.look, wall)
	for gate in stage.gates:
		_add(show, "gate", gate).gate = gate
	for door in stage.doors:
		_add(show, "door", door).key = door.key


func _add(show: Show, kind: String, box: Box4) -> Slab:
	var s := Slab.new()
	s.kind = kind
	s.box = box
	match kind:
		"glass":
			s.look = Look.material(Look.GLASS_SHADER, {"body": SOLID.glass, "bevel": 0.05})
		"door":
			s.look = Look.material(Look.GLASS_SHADER, {
				"tint": Look.AMBER, "inner": Look.AMBER * 0.12, "body": SOLID.door, "bevel": 0.05,
			})
		"gate":
			s.look = Look.material(Look.STONE_SHADER, {"tint": Color("77736a"), "bevel": 0.05})
		"guardian":
			s.look = Look.material(Look.STONE_SHADER, {
				"tint": Color("2c3a24") if show.room.id == "hedge" else Look.GUARDIAN,
				"inner": Look.ROSE * 0.02,
			})
		_:
			s.look = Look.material(Look.STONE_SHADER, {"tint": Look.STONE})
	var clear := kind == "glass" or kind == "door"
	s.mesh = Look.mesh(Shapes.block(), s.look, not clear)
	add_child(s.mesh)
	s.chalk_look = Look.material(Look.FRAME_SHADER, {"tint": Color(Look.CHALK, 0), "dashes": 1.0})
	s.chalk = Look.mesh(Shapes.frame(), s.chalk_look)
	s.chalk.visible = false
	add_child(s.chalk)
	if kind == "gate":
		s.open = 0.0 if (box as Room.Gate).shut(show.state.beat) else 1.0
		for i in 4:
			var pip := Look.Halo.new(Look.CHALK, 0.5, 0.0)
			s.pips.append(pip)
			add_child(pip)
	_slabs.append(s)
	return s


func update(show: Show, dt: float) -> void:
	var state := show.state
	var speed := 50.0 if show.still else 8.5
	for s in _slabs:
		var e := show.extent(s.box)
		if s.gate or s.key >= 0:
			var open := (
				0.0 if s.gate.shut(state.beat) else 1.0
			) if s.gate else (1.0 if state.keys & (1 << s.key) else 0.0)
			s.open = Look.ease_to(s.open, open, 50.0 if show.still else 15.0, dt)
			var tall := maxf(0.05, (e.high.y - e.low.y) / 2 * (1 - s.open))
			# Tall ones slide away upwards, small ones pinch shut and open.
			if e.high.y - e.low.y > 1.5:
				e.low.y = e.high.y - tall * 2
			else:
				var mid := (e.low.y + e.high.y) / 2
				e.low.y = mid - tall
				e.high.y = mid + tall
		if not s.laid or s.low != e.low or s.high != e.high:
			var k := 1.0 if s.here < 0.02 or show.still else 1 - exp(-speed * dt)
			s.low = s.low.lerp(e.low, k)
			s.high = s.high.lerp(e.high, k)
			if s.low.distance_squared_to(e.low) + s.high.distance_squared_to(e.high) < 1e-5:
				s.low = e.low
				s.high = e.high
			var size := s.high - s.low
			# A hair smaller than its cells, so neighbours keep a seam between them.
			var half := (size - Vector3.ONE * 0.03) / 2
			s.look.set_shader_parameter("size_half", half)
			s.mesh.custom_aabb = AABB(-half, half * 2)
			s.mesh.position = (s.low + s.high) / 2
			s.chalk_look.set_shader_parameter("size_half", size / 2)
			s.chalk.custom_aabb = AABB(-size / 2, size)
			s.chalk.position = s.mesh.position
			s.laid = true
		s.here = Look.ease_to(s.here, 1.0 if e.here else 0.0, speed, dt)
		s.near = Look.ease_to(s.near, 1.0 if e.near else 0.0, speed, dt)
		var seen := s.here
		if s.gate:
			seen *= 1 - 0.55 * s.open
		elif s.key >= 0:
			seen *= 1 - 0.95 * s.open
		if absf(seen - s.faded) > 0.004:
			s.faded = seen
			s.look.set_shader_parameter("fade", 1.0 if seen > 0.985 else seen)
			s.mesh.visible = seen > 0.012
		s.chalk.visible = s.near > 0.02
		if s.chalk.visible:
			s.chalk_look.set_shader_parameter("tint", Color(Look.CHALK, s.near * 0.5))
		if s.gate:
			_count(s, show, e, dt)


## One dot for each beat until a gate changes.
func _count(s: Slab, show: Show, e: Show.Extent, dt: float) -> void:
	var beat := show.state.beat
	var now := s.gate.shut(beat)
	var left := 1
	while left < 9 and s.gate.shut(beat + left) == now:
		left += 1
	var y := show.state.at.y
	for i in 4:
		var pip := s.pips[i]
		pip.position = Vector3(
			s.mesh.position.x + (i - (mini(left, 4) - 1) / 2.0) * 0.34,
			y + 1.25 if show.dim() == 1 else maxf(e.high.y, y) + 0.45,
			s.mesh.position.z + 0.6
		)
		var on := i < left and s.here > 0.5
		pip.shine(Look.ease_to(pip.tint.a, (0.9 if now else 0.4) if on else 0.0, 14, dt))
