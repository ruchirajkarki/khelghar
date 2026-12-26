class_name Slabs
extends Node3D
## Everything square: floors, walls, gates, doors and moving blocks, folding along with the
## room. They grow into a slice and shrink out of it, so nothing solid ever needs blending.


class Slab:
	var box: Box4
	var gate: Room.Gate
	var mover: Room.Mover
	var hatch: Room.Hatch
	var key := -1
	var mesh: MeshInstance3D
	var look: ShaderMaterial
	var chalk: MeshInstance3D
	var chalk_look: ShaderMaterial
	## Where it is drawn, on its way to where it belongs.
	var low := Vector3.ZERO
	var high := Vector3.ZERO
	var here := 0.0
	var near := 0.0
	var open := 0.0
	var laid := false
	var shown := -1.0
	var pips: Array[Look.Halo] = []
	var rock: MeshInstance3D
	var shade: MeshInstance3D
	var shade_look: ShaderMaterial
	## Laid from sculpted stones: where its whole wall is, so that folding only cuts it.
	var laid_at := Vector3.ZERO
	var real := false


const CLEAR := {"glass": 0.3, "door": 0.62, "hatch": 0.5}

var _slabs: Array[Slab] = []
var _place: Look.Place
## The ground, for the shadows that fall on it: from x, from z, to x, to z.
var _ground: Array[Vector4] = []


func _init(show: Show) -> void:
	var stage := show.stage()
	_place = Look.place(show.room.world)
	for wall in stage.walls:
		if wall.look == "stone" and wall.from.y == 0 and wall.to.y == 0:
			_ground.append(Vector4(wall.from.x, wall.from.z, wall.to.x, wall.to.z)
				+ Vector4(-0.5, -0.5, 0.5, 0.5))
	for wall in stage.walls:
		_add(show, wall.look, wall)
	for gate in stage.gates:
		_add(show, "gate", gate).gate = gate
	for door in stage.doors:
		_add(show, "door", door).key = door.key
	for mover in stage.movers:
		_add(show, mover.look, mover.box(show.state.beat)).mover = mover
	for beam in stage.beams:
		_add(show, "guardian", beam)
	for hatch in stage.hatches:
		_add(show, "hatch", hatch).hatch = hatch
	for s in _slabs:
		if s.gate:
			s.open = 0.0 if s.gate.shut(show.state.beat) else 1.0
			for i in 4:
				var pip := Look.Halo.new(Look.CHALK, 0.5, 0.0)
				s.pips.append(pip)
				add_child(pip)


## Real stones in place of a block.
func _build(s: Slab, kind: String) -> void:
	var size := s.box.to - s.box.from + Vector4i.ONE
	s.real = true
	s.look = Look.material(preload("res://shaders/real_stone.gdshader"), {
		"skin": preload("res://art/real/stone-skin.webp"), "lines": preload("res://art/real/stone-lines.webp"),
		"around": preload("res://art/real/around.webp"),
	})
	s.mesh = Look.mesh(Masonry.wall(size.x, size.y, _slabs.size() + s.box.from.x), s.look)
	s.laid_at = Vector3(s.box.from.x + s.box.to.x, s.box.from.y + s.box.to.y, s.box.from.z + s.box.to.z) / 2
	s.mesh.position = s.laid_at
	s.chalk = MeshInstance3D.new()
	s.mesh.set_meta("kind", kind)


func _look_of(show: Show, kind: String) -> ShaderMaterial:
	match kind:
		"glass":
			return Look.material(Look.GLASS_SHADER, {"tint": _place.glass, "body": CLEAR.glass})
		"door":
			return Look.material(Look.GLASS_SHADER, {"tint": Look.AMBER, "body": CLEAR.door})
		"hatch":
			return Look.material(Look.GLASS_SHADER, {"tint": Look.CHALK, "body": CLEAR.hatch})
		"gate":
			return Look.material(Look.STONE_SHADER, {
				"tint": _place.stone.darkened(0.45), "inlay": Look.CHALK, "glow": 0.5,
			})
		"guardian":
			return Look.material(Look.STONE_SHADER, {
				"tint": Color("2c3a24") if show.room.id == "hedge" else Look.GUARDIAN,
				"inlay": Look.ROSE, "glow": 0.0 if show.room.id == "hedge" else 0.35,
			})
	return Look.material(Look.STONE_SHADER, {"tint": _place.stone})


func _add(show: Show, kind: String, box: Box4) -> Slab:
	var s := Slab.new()
	s.box = box
	s.look = _look_of(show, kind)
	if show.room.id in Look.REAL and (kind == "stone" or kind == "guardian"):
		_build(s, kind)
		_slabs.append(s)
		add_child(s.mesh)
		return s
	s.look.set_shader_parameter("bevel", 0.05 if CLEAR.has(kind) or kind == "gate" else 0.08)
	s.mesh = Look.mesh(Shapes.block(), s.look)
	add_child(s.mesh)
	s.chalk_look = Look.material(Look.FRAME_SHADER, {"tint": Color(Look.CHALK, 0), "dashes": 1.0})
	s.chalk = Look.mesh(Shapes.frame(), s.chalk_look)
	s.chalk.visible = false
	add_child(s.chalk)
	if box.from.y == 0 and box.to.y == 0 and kind == "stone" and show.room.size.z > 1:
		var size := box.to - box.from
		if mini(size.x, size.z) >= 2:
			s.rock = Look.mesh(
				Shapes.underside(size.x + 0.94, size.z + 0.94, box.from.x + 2.0),
				Look.material(Look.ROCK_SHADER, {"tint": _place.stone.darkened(0.3)})
			)
			add_child(s.rock)
	elif not _ground.is_empty():
		s.shade_look = Look.material(preload("res://shaders/shadow.gdshader"), {
			"dark": 0.3 if CLEAR.has(kind) else 0.62,
		})
		s.shade = Look.mesh(Shapes.sheet(), s.shade_look)
		s.shade.visible = false
		add_child(s.shade)
	_slabs.append(s)
	return s


## Is this gate, hatch or door open right now? Walls never are.
func _is_open(s: Slab, show: Show) -> bool:
	if s.gate:
		return not s.gate.shut(show.state.beat)
	if s.hatch:
		return Rules.pressed(show.stage(), show.state, s.hatch.plate)
	return s.key >= 0 and show.state.keys & (1 << s.key) != 0


func update(show: Show, dt: float) -> void:
	var speed := 50.0 if show.still else 8.5
	for s in _slabs:
		if s.mover:
			s.box = s.mover.box(show.state.beat)
		var e := show.extent(s.box)
		if s.gate or s.hatch or s.key >= 0:
			_slide_open(s, e, _is_open(s, show), 50.0 if show.still else 15.0, dt)
		s.here = Look.ease_to(s.here, 1.0 if e.here else 0.0, speed, dt)
		if s.here > 0.998:
			s.here = 1.0
		_lay(s, e, show, 1.0 if show.still else 1 - exp(-speed * dt))
		_mark(s, e, show, speed, dt)
		if s.gate:
			_count(s, show, e, dt)


## Tall ones slide away upwards, small ones pinch shut and open.
func _slide_open(s: Slab, e: Show.Extent, open: bool, speed: float, dt: float) -> void:
	s.open = Look.ease_to(s.open, 1.0 if open else 0.0, speed, dt)
	if s.open > 0.98 and not s.gate:
		e.here = false
	var tall := maxf(0.05, (e.high.y - e.low.y) / 2 * (1 - s.open))
	if e.high.y - e.low.y > 1.5:
		e.low.y = e.high.y - tall * 2
	else:
		var mid := (e.low.y + e.high.y) / 2
		e.low.y = mid - tall
		e.high.y = mid + tall


func _lay(s: Slab, e: Show.Extent, show: Show, k: float) -> void:
	if s.laid and s.low == e.low and s.high == e.high and s.shown == s.here:
		return
	if s.here < 0.02 or not s.laid:
		k = 1.0
	s.laid = true
	s.shown = s.here
	s.low = s.low.lerp(e.low, k)
	s.high = s.high.lerp(e.high, k)
	if s.low.distance_squared_to(e.low) + s.high.distance_squared_to(e.high) < 1e-5:
		s.low = e.low
		s.high = e.high
	s.mesh.visible = s.here > 0.02
	if s.real:
		var whole := s.here >= 1 and s.low.y == s.box.from.y - 0.5 and s.high.y == s.box.to.y + 0.5
		s.look.set_shader_parameter("cut", 0.0 if whole else 1.0)
		if not whole:
			var core := (s.low + s.high) / 2 - s.laid_at
			var reach := (s.high - s.low) / 2 * s.here + Vector3.ONE * 0.12
			reach.z = 9
			s.look.set_shader_parameter("low", core - reach)
			s.look.set_shader_parameter("high", core + reach)
		return
	# A hair smaller than its cells, so neighbours keep a seam between them.
	var half := (s.high - s.low - Vector3.ONE * 0.03) / 2 * (0.4 + 0.6 * s.here)
	if s.here < 1:
		half *= s.here
	var middle := (s.low + s.high) / 2
	s.look.set_shader_parameter("size_half", half)
	s.mesh.custom_aabb = AABB(-half, half * 2)
	s.mesh.position = middle
	if s.rock:
		s.rock.visible = s.mesh.visible and show.dim() >= 3
		s.rock.position = Vector3(middle.x, middle.y - half.y + 0.04, middle.z)
		s.rock.scale = Vector3.ONE * maxf(0.01, s.here)
	if s.shade:
		_shade(s, show, middle, half)


func _shade(s: Slab, show: Show, middle: Vector3, half: Vector3) -> void:
	s.shade.visible = false
	if not s.mesh.visible or show.dim() < 3:
		return
	var lift := middle.y - half.y - 0.5
	if lift > 5 or lift < -0.3:
		return
	for g in _ground:
		if middle.x >= g.x and middle.x <= g.z and middle.z >= g.y and middle.z <= g.w:
			s.shade.visible = true
			# The light comes from the left, so shadows fall to the right.
			var lean := minf(half.y, 2.6) * 0.42 + lift * 0.4
			s.shade.position = Vector3(middle.x + lean, 0.52, middle.z + 0.2)
			s.shade_look.set_shader_parameter("size_half", Vector2(half.x + lean, half.z + 0.1))
			s.shade_look.set_shader_parameter("soft", 0.9 + lift * 0.3)
			s.shade_look.set_shader_parameter("ground", g)
			return


## A dashed outline for what is in the next layer, or where a moving block is about to be.
func _mark(s: Slab, e: Show.Extent, show: Show, speed: float, dt: float) -> void:
	if s.real:
		return
	var to := e
	var near := e.near
	if s.mover and not show.state.held:
		var ahead := s.mover.box(show.state.beat + 1)
		if ahead.from != s.box.from:
			to = show.extent(ahead)
			near = near or to.here or to.near
	s.near = Look.ease_to(s.near, 1.0 if near else 0.0, speed, dt)
	s.chalk.visible = s.near > 0.02
	if not s.chalk.visible:
		return
	var size := to.high - to.low
	s.chalk.position = (to.low + to.high) / 2
	s.chalk.custom_aabb = AABB(-size / 2, size)
	s.chalk_look.set_shader_parameter("size_half", size / 2)
	s.chalk_look.set_shader_parameter("tint", Color(Look.CHALK, s.near * 0.5))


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
