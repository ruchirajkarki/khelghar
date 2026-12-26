class_name WorldView
extends Node3D
## The 3D picture of one room, and everything that moves in it.

signal slow

## Pictures to time before saying anything, and the first ones to leave out.
const COUNT := 60
const SKIP := 50
## Slower than this and the picture gets lighter.
const SLOW := 1.0 / 45

var show_: Show
var rig := Rig.new()

var _env := Environment.new()
var _sun := DirectionalLight3D.new()
var _nova: NovaBody
var _space: Space
var _slabs: Slabs
var _sparks: Things.Sparks
var _things: Array[Thing] = []
var _parts := Node3D.new()
var _index := 0
var _stage := -1
var _skip := SKIP
var _count := 0
var _spent := 0.0
var _reach := 20.0


func _init() -> void:
	_env.background_mode = Environment.BG_COLOR
	_env.background_color = Look.SPACE
	_env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	_env.ambient_light_color = Color("8a968c")
	_env.ambient_light_energy = 0.3
	_env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	_env.tonemap_exposure = 1.15
	_env.tonemap_white = 1.6
	_env.glow_intensity = 0.55
	_env.glow_strength = 1.0
	_env.glow_bloom = 0.0
	_env.glow_hdr_threshold = 0.85
	_env.glow_blend_mode = Environment.GLOW_BLEND_MODE_SCREEN
	var world := WorldEnvironment.new()
	world.environment = _env
	add_child(world)
	_sun.light_color = Color("e3ece2")
	_sun.shadow_enabled = true
	_sun.directional_shadow_mode = DirectionalLight3D.SHADOW_ORTHOGONAL
	_sun.shadow_bias = 0.04
	_sun.shadow_normal_bias = 1.2
	_sun.shadow_blur = 1.6
	_sun.light_specular = 0.5
	add_child(_sun)
	add_child(rig)
	add_child(_parts)
	rig.make_current()


## Puts a room on screen. `index` gives its map piece a shape of its own.
func open(show: Show, index: int) -> void:
	show_ = show
	_index = index
	for old in _parts.get_children():
		old.queue_free()
	var size := show.room.size
	_space = Space.new(show.room.world, Settings.quality().dust, size)
	_nova = NovaBody.new()
	_sparks = Things.Sparks.new()
	for part: Node3D in [_space, _nova, _nova.trail, _sparks]:
		_parts.add_child(part)
	_things = []
	_slabs = null
	var guardian := Guardians.make(show)
	if guardian:
		_things.append(guardian)
		_parts.add_child(guardian)
	_stage = -1
	_build_stage()
	_sun.basis = Basis.looking_at(Vector3(0.55, -1.35, -0.8))
	var reach := Vector3(size.x, size.y, size.z).length() / 2 + 2
	_sun.position = Vector3(size.x, size.y, size.z) / 2
	_reach = reach
	show.moment.connect(_burst)
	rig.cut()
	tune()


## What this device can carry.
func tune() -> void:
	var q := Settings.quality()
	_env.glow_enabled = q.glow
	_sun.shadow_enabled = q.shadow
	if _nova:
		_nova.lamp.shadow_enabled = q.lamp
	_skip = SKIP
	_count = 0
	_spent = 0


func _build_stage() -> void:
	_stage = show_.state.stage
	if _slabs:
		_slabs.queue_free()
	for i in range(_things.size() - 1, -1, -1):
		if _things[i].has_meta("stage"):
			_things[i].queue_free()
			_things.remove_at(i)
	_slabs = Slabs.new(show_)
	_parts.add_child(_slabs)
	var stage := show_.stage()
	for thing: Thing in [
		Things.Goal.new(stage, _index, show_.room.id == "keeper"),
		Things.Keys.new(stage),
		Things.Lamps.new(stage),
		Things.Balls.new(stage),
		Things.Guides.new(show_),
	]:
		thing.set_meta("stage", true)
		_things.append(thing)
		_parts.add_child(thing)


func _burst(what: String, at: Vector3) -> void:
	var flat := 0.8 if show_.dim() <= 2 else 0.0
	match what:
		"hit":
			_sparks.burst(at, Look.ROSE, 60, 7, flat)
		"key":
			_sparks.burst(at, Look.AMBER, 34, 4, flat)
		"goal":
			_sparks.burst(at, Look.MINT, 90, 6, flat)
		"stage":
			_sparks.burst(Vector3(maxf(at.x, 14), at.y, 0), Look.EYE, 80, 8, flat)
		"shift":
			_sparks.burst(at, Look.GLOW, 36, 5, flat)
		"power":
			_sparks.burst(at, Look.CHALK, 22, 3.4, flat)
		"land":
			_sparks.burst(at - Vector3(0, 1.3 * show_.upright, 0), Look.STONE, 14, 1.8, flat)


func _process(delta: float) -> void:
	if not show_:
		return
	_pace(delta)
	var dt := minf(delta, 0.05)
	if show_.state.stage != _stage:
		_build_stage()
	show_.tick(dt)
	RenderingServer.global_shader_parameter_set("clock", fmod(show_.time, 3600.0))
	RenderingServer.global_shader_parameter_set("hush", show_.hush)
	RenderingServer.global_shader_parameter_set("nova_at", show_.at)
	var size := get_viewport().get_visible_rect().size
	rig.follow(show_, dt, size.x / maxf(1, size.y))
	# The shadows are spread over what the camera sees, so it sees no more than it has to.
	rig.near = maxf(1, rig.away - _reach - 8)
	_sun.directional_shadow_max_distance = rig.away + _reach
	_nova.update(show_, dt, rig)
	_slabs.update(show_, dt)
	for thing in _things:
		thing.update(show_, dt)
	_sparks.update(show_, dt)
	_space.update(show_, dt, rig)
	# The far light dims on the Line, where nothing but the line is lit.
	_sun.light_energy = 0.5 * (1 - 0.65 * show_.spark)


func _pace(delta: float) -> void:
	if _skip > 0:
		_skip -= 1
	elif delta < 0.4:
		# A long gap is an app that was away, not a slow one.
		_spent += delta
		_count += 1
		if _count == COUNT:
			if _spent / COUNT > SLOW:
				slow.emit()
			_count = 0
			_spent = 0
