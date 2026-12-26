class_name RoomScreen
extends Control
## One room being played: the rules, the history for undo, and the buttons over the picture.

## A minute without getting closer, and the hint button lights up.
const STUCK_AFTER := 60.0
const LOOK_EVERY := 5.0
## Points of swipe for each dimension.
const SWIPE := 64.0
## Hold a number this long to look without going.
const PEEK_AFTER := 0.24

var main: Node
var index := 0
var room: Room
var state: State
var show_: Show

var _past: Array[State] = []
var _asked := 0
var _restarts := 0
var _stuck := 0.0
var _closest := INF
var _look_in := LOOK_EVERY
var _solver: Solver
var _want_hint := false
var _won_for := 0.0
var _carded := false
var _over: Control

var _area := Control.new()
var _title: Label
var _count: Label
var _held: Label
var _folds := HBoxContainer.new()
var _folds_shown := Vector2i(-1, -1)
var _undo: Button
var _restart: Button
var _hint: Button
var _menu: Button
var _tools := HBoxContainer.new()
var _ladder: DimLadder
var _stick := Stick.new()
var _power := PowerButton.new()
var _slider := LayerSlider.new()
var _wait: Button
## Darkens the picture under the words, wherever the floor happens to be.
var _under := TextureRect.new()
var _story: Label
var _how: Label
var _note: Label
var _note_box := PanelContainer.new()
var _keys := Repeater.new()
var _down: Array[int] = []
var _digit := 0
var _digit_for := 0.0
var _digit_peek := false

var _finger := -2
var _from := Vector2.ZERO
var _kind := ""
var _lean := Vector2.ZERO
var _to := 0


func _init(m: Node, i: int) -> void:
	main = m
	index = i
	room = Game.rooms[i]
	state = Rules.begin(room)
	show_ = Show.new(room, state)
	set_anchors_preset(PRESET_FULL_RECT)
	mouse_filter = MOUSE_FILTER_IGNORE

	_area.set_anchors_preset(PRESET_FULL_RECT)
	_area.gui_input.connect(_on_area)
	add_child(_area)

	_title = Ui.shadow(Ui.heading(room.title, 21))
	add_child(_title)
	_count = Ui.shadow(Ui.label("", 15, Color(Ui.CHALK, 0.85)))
	add_child(_count)
	_folds.add_theme_constant_override("separation", 2)
	_folds.mouse_filter = MOUSE_FILTER_IGNORE
	add_child(_folds)
	_held = Ui.shadow(Ui.label("", 15, Ui.WARM))
	add_child(_held)

	_undo = Ui.quiet_button("Undo", undo)
	_restart = Ui.quiet_button("Restart", restart)
	_hint = Ui.quiet_button("Hint", help)
	_menu = Ui.quiet_button("Menu", pause)
	for b: Button in [_undo, _restart, _hint, _menu]:
		b.focus_mode = FOCUS_NONE
		_tools.add_child(b)
	_tools.add_theme_constant_override("separation", 0)
	add_child(_tools)

	_ladder = DimLadder.new(Settings.touch)
	_ladder.chosen.connect(func(d: int) -> void: do(Rules.SHIFT + d))
	_ladder.visible = room.dims.size() > 1
	add_child(_ladder)
	_slider.steps.step.connect(do)
	add_child(_slider)
	_stick.steps.step.connect(do)
	_stick.visible = Settings.touch
	add_child(_stick)
	_power.used.connect(do.bind(Rules.POWER))
	add_child(_power)
	_wait = Ui.quiet_button("Wait a beat", do.bind(Rules.WAIT))
	_wait.focus_mode = FOCUS_NONE
	if Settings.touch:
		var edge := Ui.box(Color(Ui.PAPER, 0.7), 24, Color(Ui.AMBER, 0.5))
		edge.set_content_margin_all(13)
		_wait.add_theme_stylebox_override("normal", edge)
	add_child(_wait)

	var fade := GradientTexture2D.new()
	fade.gradient = Gradient.new()
	fade.gradient.colors = PackedColorArray([Color(Ui.INK, 0), Color(Ui.INK, 0.88)])
	fade.gradient.offsets = PackedFloat32Array([0, 0.45])
	fade.fill_to = Vector2(0, 1)
	fade.width = 4
	fade.height = 64
	_under.texture = fade
	_under.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	_under.mouse_filter = MOUSE_FILTER_IGNORE
	add_child(_under)
	move_child(_under, _area.get_index() + 1)
	_story = Ui.shadow(Ui.heading(room.story, 19))
	_story.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_story.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	add_child(_story)
	_how = Ui.shadow(Ui.label("", 15, Color(Ui.CHALK, 0.86), true))
	_how.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	if Words.HOW.has(room.id):
		_how.text = Words.HOW[room.id][1 if Settings.touch else 0]
	add_child(_how)
	var paper := Ui.box(Color(Ui.PAPER, 0.88))
	paper.set_content_margin_all(9)
	paper.content_margin_left = 14
	paper.content_margin_right = 14
	_note_box.add_theme_stylebox_override("panel", paper)
	_note_box.mouse_filter = MOUSE_FILTER_IGNORE
	_note = Ui.label("", 15, Ui.CHALK, true)
	_note.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_note_box.add_child(_note)
	_note_box.hide()
	add_child(_note_box)
	_keys.step.connect(do)
	add_child(_keys)


func _ready() -> void:
	main.world.open(show_, index)
	Sound.restart()
	resized.connect(_lay_out)
	_refresh()
	Ui.rise(_story, 0.2)
	Ui.rise(_how, 0.5)
	Sound.say("room-%s" % room.id)


func _stage() -> Room.Stage:
	return room.stages[state.stage]


func do(what: int) -> void:
	if state.won or _over:
		return
	var old := state
	var o := Rules.act(room, old, what)
	if not o.ok:
		var words := Words.no(o.why, what, old)
		if words:
			_say(words)
		if what != Rules.SHIFT + old.dim:
			show_.say("refuse")
			Sound.play("refuse", 0.7)
		return
	_past.append(old)
	state = o.state
	_say("")
	show_.step(o)
	_sounds(old, what, o)
	if state.won:
		_peek(0)
		Game.record(room, state)
	_refresh()


func _sounds(old: State, what: int, o: Rules.Outcome) -> void:
	if o.has("hit"):
		Sound.play("hit")
		Settings.shake(60)
		_say(
			"It caught you. Go to the end of the stack that the red mark is not at, then walk past."
			if _drifters(0) else "It caught you. Back to where this stage began, with everything you had."
		)
	elif what == Rules.POWER:
		Sound.play(PowerButton.NAMES[old.dim - 1])
		show_.say("power")
		Settings.shake(20)
	elif what > Rules.SHIFT:
		Sound.play("up" if what - Rules.SHIFT > old.dim else "down")
		Settings.shake(14)
	elif what == Rules.WAIT:
		Sound.play("wait")
	elif what == Rules.ANA or what == Rules.KATA:
		Sound.play("slide", 1, 1.12 if what == Rules.ANA else 0.9)
	else:
		Sound.play(["step1", "step2", "step3", "step4"][what], 0.6, randf_range(0.98, 1.02))
	if o.has("fell") and o.value("fell") > 1:
		Sound.play("land", 1, 1, 0.13)
	if old.held and not state.held:
		Sound.play("resume")
	if o.has("gone"):
		Sound.play("gate")
	if o.has("key"):
		Sound.play("key")
		Settings.shake(20)
		Sound.play("door", 1, 1, 0.38)
	if o.has("stage"):
		Sound.play("crack")
		Settings.shake(90)
		_say(Words.MORE[room.stages.size() - state.stage])
	# Gates count out loud: the next tick is higher when one is about to change.
	if what < Rules.SHIFT and state.beat != old.beat and not state.won:
		var changed := false
		var soon := false
		for g in _stage().gates:
			changed = changed or g.shut(old.beat) != g.shut(state.beat)
			soon = soon or g.shut(state.beat) != g.shut(state.beat + 1)
		if changed:
			Sound.play("gate", 0.55)
		elif soon:
			Sound.play("tick", 0.7, 1.2)
	if state.won:
		Sound.play("crack" if room.boss == "big" else "solve")
		if room.boss == "big":
			Sound.play("solve", 1, 1, 0.7)
		Settings.shake(60)


func undo() -> void:
	if _past.is_empty() or state.won or _over:
		return
	state = _past.pop_back()
	_say("")
	show_.jump_to(state)
	Sound.play("tap")
	_refresh()


func restart() -> void:
	if _past.is_empty():
		return
	if not state.won:
		_restarts += 1
	_closest = INF
	_stuck = 0
	if _restarts >= 2:
		_light(true)
	state = Rules.begin(room)
	_past.clear()
	_say("")
	_close()
	_won_for = 0
	_carded = false
	show_.jump_to(state)
	Sound.play("page")
	_refresh()


func help() -> void:
	if state.won or _over:
		return
	_light(false)
	_stuck = 0
	_restarts = 0
	Sound.play("tap")
	_asked += 1
	# First the idea, and after that the next step from exactly here.
	if _asked == 1:
		_say(room.nudge)
		return
	_say("Looking for a way…")
	_want_hint = true
	_search()


func _light(on: bool) -> void:
	if on and not _hint.has_meta("lit"):
		Sound.play("lit")
	if on:
		_hint.set_meta("lit", true)
		var s := Ui.box(Ui.AMBER)
		s.content_margin_left = 10
		s.content_margin_right = 10
		_hint.add_theme_stylebox_override("normal", s)
		_hint.add_theme_color_override("font_color", Ui.BARK)
		_hint.add_theme_constant_override("outline_size", 0)
	elif _hint.has_meta("lit"):
		_hint.remove_meta("lit")
		_hint.add_theme_stylebox_override("normal", Ui.quiet_button("", func() -> void: pass).get_theme_stylebox("normal"))
		_hint.add_theme_color_override("font_color", Color(Ui.CHALK, 0.88))
		_hint.add_theme_constant_override("outline_size", 4)


func _say(words: String) -> void:
	_want_hint = false
	_note.text = words
	_note_box.visible = words != ""
	_place_words()


func _peek(dim: int) -> void:
	var can := dim if dim and dim != state.dim and room.dims.has(dim) and not state.won else 0
	if show_.peek == can:
		return
	show_.peek = can
	_mood()
	_ladder.set_to(room.dims, state.dim, can, state.shifts)


func _mood() -> void:
	Sound.feel({
		"dim": show_.dim(), "held": state.held > 0, "flipped": state.fall > 0, "thin": state.thin,
		"boss": room.boss == "big",
	})


func _refresh() -> void:
	var stage := _stage()
	var playing := not state.won
	_count.text = Ui.plural(state.moves, "move")
	_show_folds(stage.shifts)
	_held.text = "Held for %s" % Ui.plural(state.held, "step") if state.held else ""
	_undo.disabled = _past.is_empty() or not playing
	_restart.disabled = _undo.disabled
	_hint.disabled = not playing
	_ladder.visible = playing and room.dims.size() > 1
	_ladder.set_to(room.dims, state.dim, show_.peek, state.shifts)
	_stick.visible = Settings.touch and playing
	_stick.deep = state.dim >= 3
	_stick.waits = stage.has_time()
	if not playing:
		_stick.let_go()
		_slider.let_go()
		_keys.hold(-1)
	_power.set_to(state.dim, state.powers[state.dim - 1], stage.powers[state.dim - 1] if playing else 0)
	# Under the thumb, down is a wait in the first two worlds and a step in the others.
	_wait.visible = playing and stage.has_time() and (not Settings.touch or state.dim >= 3)
	_slider.visible = playing and state.dim == 4
	if _slider.visible:
		var open := PackedByteArray()
		var was := Rules.body_of(state)
		for w in room.size.w:
			var at := state.at
			at.w = w
			open.append(int(Rules.fits(room, state, Rules.body_box(at, 4, state.turn, state.thin), was)))
		_slider.set_to(room.size.w, state.at.w, state.thin, open, 18 if size.y < 440 else 24)
		_slider.warn(_drifters(state.beat), _drifters(state.beat + 1))
	elif state.dim != 4:
		_slider.let_go()
	var fresh := state.moves < 4 and playing
	_story.visible = fresh
	_how.visible = fresh and _how.text != ""
	_under.visible = fresh
	_mood()
	_lay_out()


## The layers that moving shapes are in at this beat.
func _drifters(beat: int) -> PackedInt32Array:
	var out := PackedInt32Array()
	for ball in _stage().balls:
		if ball.moving:
			out.append(ball.layer(beat))
	return out


## One small map for each shift, and the used ones folded.
func _show_folds(all: int) -> void:
	var now := Vector2i(state.shifts, all)
	if now == _folds_shown:
		return
	_folds_shown = now
	for old in _folds.get_children():
		_folds.remove_child(old)
		old.queue_free()
	for i in all:
		_folds.add_child(Ui.mark("fold" if i < state.shifts else "fold-used", 20, Color("ffcf9a")))


func _lay_out() -> void:
	var safe: Rect2 = main.safe()
	var low := size.y < 440
	var tall := size.x < size.y
	var a := safe.position + Vector2(12, 8)
	var b := safe.end - Vector2(12, 12)
	_tools.reset_size()
	_tools.position = Vector2(b.x - _tools.size.x + 6, a.y - 2)
	_title.position = a + Vector2(4, 0)
	_title.reset_size()
	if tall and _title.size.x > _tools.position.x - a.x - 8:
		# No room beside the buttons: the name goes under them.
		_title.position.y += 44
	_count.reset_size()
	_count.position = Vector2(a.x + 4, _title.position.y + 27)
	_folds.reset_size()
	_folds.position = Vector2(_count.position.x + _count.size.x + 10, _count.position.y + 1)
	_held.reset_size()
	_held.position = Vector2(
		_folds.position.x + (_folds.size.x + 10 if _stage().shifts else 0.0), _count.position.y
	)
	_ladder.reset_size()
	if Settings.touch:
		_ladder.position = Vector2(a.x, _count.position.y + 32)
	else:
		_ladder.position = Vector2(a.x + 4, size.y * 0.42 - _ladder.size.y / 2)
	_slider.position = Vector2(b.x - _slider.size.x, size.y * (0.44 if not low else 0.38) - _slider.size.y / 2)
	if low and Settings.touch:
		_slider.position = Vector2(b.x - _slider.size.x - 112, b.y - _slider.size.y)
	_stick.reset_size()
	_stick.position = Vector2(a.x + 4, b.y - _stick.size.y - (0 if low else 10))
	_power.reset_size()
	_power.position = Vector2(b.x - _power.size.x, b.y - _power.size.y - (6 if low else 18))
	_wait.reset_size()
	_wait.position = Vector2(b.x - _wait.size.x, (_power.position.y - 8 if _power.visible else b.y) - _wait.size.y)
	var rig: Rig = main.world.rig
	var four := state.dim == 4
	if tall and Settings.touch:
		rig.top = 0.2
		rig.bottom = 0.27
		rig.side = 0.03
		rig.push = -0.13 if four else 0.0
	else:
		# The corners belong to the buttons and the middle to the room, which may use all of
		# the height. A flat room is square, so it stays clear of the thumbs as well.
		var thumbs := Settings.touch and state.dim == 2
		rig.top = 0.08
		rig.bottom = 0.05 if Settings.touch else 0.12
		rig.side = 0.17 if thumbs else 0.05
		rig.push = 0
	_place_words()


func _place_words() -> void:
	var safe: Rect2 = main.safe()
	var tall := size.x < size.y
	var beside := Settings.touch and tall
	var wide := minf(safe.size.x - (32.0 if beside else 320.0), 560)
	var x := safe.get_center().x - wide / 2
	var y := safe.end.y - (176.0 if beside else 16.0)
	if _note_box.visible:
		var line := _note.get_theme_default_font().get_string_size(_note.text, HORIZONTAL_ALIGNMENT_LEFT, -1, 15).x
		var w := minf(wide, line + 32)
		_note_box.size = Vector2(w, 0)
		_note.size.x = w - 28
		_note_box.size = Vector2(w, _note.get_line_count() * 22 + 18)
		_note_box.position = Vector2(safe.get_center().x - w / 2, y - _note_box.size.y)
		_story.modulate.a = 0.0
		_how.modulate.a = 0.0
		return
	if _story.modulate.a == 0.0 and _story.visible and state.moves > 0:
		_story.modulate.a = 1
		_how.modulate.a = 1
	if _how.visible:
		_how.size = Vector2(wide, 0)
		y -= _how.get_line_count() * 21
		_how.position = Vector2(x, y)
		y -= 4
	_story.size = Vector2(wide, 0)
	y -= _story.get_line_count() * 27
	_story.position = Vector2(x, y)
	_under.position = Vector2(0, y - 40)
	_under.size = Vector2(size.x, size.y - _under.position.y)


func _process(delta: float) -> void:
	if _digit and not _digit_peek:
		_digit_for += delta
		if _digit_for > PEEK_AFTER:
			_digit_peek = true
			_peek(_digit)
	if state.won:
		_won_for += delta
		if not _carded and _won_for > (1.9 if room.boss == "big" else 1.1):
			_carded = true
			_open_card()
		return
	if _hint.has_meta("lit"):
		_hint.modulate.a = 0.78 + 0.22 * sin(show_.time * 2.4)
	else:
		_hint.modulate.a = 1
	if _solver:
		if not OS.has_feature("threads") and _solver.run(3000 if _want_hint else 1000):
			_solved(_solver)
		return
	if _over or _past.is_empty():
		return
	_look_in -= delta
	if _look_in <= 0:
		_look_in = LOOK_EVERY
		_search()


## Looks for the best way on from here, beside the game where that can be done.
func _search() -> void:
	_solver = Solver.new(room, state)
	if OS.has_feature("threads"):
		_solver.start(_solved)


## Is he getting anywhere?
func _solved(s: Solver) -> void:
	# He may have asked again since, or left the room.
	if s != _solver:
		return
	_solver = null
	if _want_hint:
		_say(Words.hint(s, state))
		return
	var left := INF
	if not s.acts.is_empty():
		left = s.acts.size() + 100 * (room.stages.size() - s.first.stage)
	if left < _closest:
		_closest = left
		_stuck = 0
	else:
		_stuck += LOOK_EVERY
	if _stuck >= STUCK_AFTER:
		_stuck = 0
		_light(true)


# The open middle of the picture: swipe for the dimension, or lean the view.
func _on_area(e: InputEvent) -> void:
	if e.device == InputEvent.DEVICE_ID_EMULATION:
		return
	var finger := -1
	if e is InputEventScreenTouch or e is InputEventScreenDrag:
		finger = e.index
	if e is InputEventScreenTouch or (e is InputEventMouseButton and e.button_index == MOUSE_BUTTON_LEFT):
		if e.pressed:
			if _finger != -2 or state.won:
				return
			_finger = finger
			_from = e.position
			_kind = "lean" if finger < 0 else ""
			_lean = show_.lean
			_to = 0
		elif finger == _finger:
			_finger = -2
			if _kind == "swipe":
				_end_swipe(e.position, e is InputEventScreenTouch and e.canceled)
	elif (e is InputEventScreenDrag or e is InputEventMouseMotion) and finger == _finger:
		var d: Vector2 = e.position - _from
		if _kind == "" and d.length() > 14:
			_kind = "swipe" if absf(d.y) > absf(d.x) else "lean"
		if _kind == "lean":
			show_.lean = Vector2(
				clampf(_lean.x - d.x * 0.006, -0.7, 1.0), clampf(_lean.y + d.y * 0.005, -0.35, 0.6)
			)
		elif _kind == "swipe":
			var i := clampi(room.dims.find(state.dim) + roundi(-d.y / SWIPE), 0, room.dims.size() - 1)
			var goal := room.dims[i]
			if goal == state.dim:
				goal = 0
			if goal != _to:
				_to = goal
				_peek(goal)


func _end_swipe(at: Vector2, canceled: bool) -> void:
	_peek(0)
	if canceled:
		return
	if _to:
		do(Rules.SHIFT + _to)
	elif absf(at.y - _from.y) > 30:
		var i := room.dims.find(state.dim) + (1 if at.y < _from.y else -1)
		if i >= 0 and i < room.dims.size():
			do(Rules.SHIFT + room.dims[i])


const MOVES := {
	KEY_RIGHT: "right", KEY_LEFT: "left", KEY_UP: "up", KEY_DOWN: "down",
	KEY_D: "right", KEY_A: "left", KEY_W: "up", KEY_S: "down", KEY_Q: "kata", KEY_E: "ana",
}


func _way(key: int) -> int:
	match MOVES[key]:
		"right":
			return Rules.RIGHT
		"left":
			return Rules.LEFT
		"ana":
			return Rules.ANA
		"kata":
			return Rules.KATA
		"up":
			return Rules.FAR if state.dim >= 3 else -1
	if state.dim >= 3:
		return Rules.NEAR
	return Rules.WAIT if _stage().has_time() else -1


func _unhandled_key_input(event: InputEvent) -> void:
	var e := event as InputEventKey
	if _over or e.ctrl_pressed or e.meta_pressed or e.alt_pressed:
		return
	var key := e.keycode
	if MOVES.has(key):
		if e.pressed and not e.echo and not _down.has(key):
			_down.append(key)
		elif not e.pressed:
			_down.erase(key)
		_keys.hold(_way(_down[-1]) if _down else -1)
	elif key >= KEY_1 and key <= KEY_4:
		var d := key - KEY_0
		if e.pressed and not e.echo and not _digit:
			_digit = d
			_digit_for = 0
			_digit_peek = false
		elif not e.pressed and _digit == d:
			_digit = 0
			if _digit_peek:
				_peek(0)
			else:
				do(Rules.SHIFT + d)
	elif e.pressed and not e.echo:
		match key:
			KEY_SPACE:
				do(Rules.POWER)
			KEY_Z, KEY_BACKSPACE:
				undo()
			KEY_R:
				restart()
			KEY_H:
				help()
			KEY_X, KEY_PERIOD:
				if _stage().has_time():
					do(Rules.WAIT)
			KEY_P:
				pause()
			_:
				return
	else:
		return
	get_viewport().set_input_as_handled()


func _notification(what: int) -> void:
	if what == NOTIFICATION_APPLICATION_FOCUS_OUT or what == NOTIFICATION_APPLICATION_PAUSED:
		_down.clear()
		_keys.hold(-1)
		_stick.let_go()
		_slider.let_go()
		_finger = -2
		_digit = 0
		_peek(0)


func back() -> bool:
	if _carded and _over:
		main.open_map()
	elif _over:
		_close()
		Sound.play("tap")
	else:
		pause()
	return true


func _close() -> void:
	if _over:
		_over.queue_free()
		_over = null


## Over a room: go on, start again, or leave it. Nothing moves meanwhile.
func pause() -> void:
	if _over:
		return
	Sound.play("tap")
	_peek(0)
	_down.clear()
	_keys.hold(-1)
	_pause_page("menu")


func _pause_page(page: String) -> void:
	_close()
	var sheet := ColorRect.new()
	sheet.color = Color(Ui.INK, 0.9)
	sheet.set_anchors_preset(PRESET_FULL_RECT)
	_over = sheet
	add_child(sheet)
	var scroll := ScrollContainer.new()
	scroll.set_anchors_preset(PRESET_FULL_RECT)
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	sheet.add_child(scroll)
	var safe: Rect2 = main.safe()
	var wide := minf(safe.size.x - 40, 420)
	var middle := CenterContainer.new()
	middle.size_flags_horizontal = SIZE_EXPAND_FILL
	middle.size_flags_vertical = SIZE_EXPAND_FILL
	scroll.add_child(middle)
	var all := VBoxContainer.new()
	all.custom_minimum_size.x = wide
	middle.add_child(Ui.pad(all, 0, 16))
	var back_ := func() -> void:
		Sound.play("tap")
		_pause_page("menu")
	if page == "settings":
		all.add_child(Panels.settings(back_))
	elif page == "how":
		all.add_child(Panels.how(back_))
	else:
		all.add_child(Ui.heading(room.title, 30))
		var on := Ui.main_button("Go on", func() -> void:
			Sound.play("tap")
			_close())
		all.add_child(on)
		var rows := GridContainer.new()
		rows.columns = 2 if size.y < 440 else 1
		var again := Ui.row("Start this room again", restart)
		again.disabled = _past.is_empty() or state.won
		rows.add_child(again)
		rows.add_child(Ui.row("How to play", func() -> void:
			Sound.play("tap")
			_pause_page("how")))
		rows.add_child(Ui.row("Settings", func() -> void:
			Sound.play("tap")
			_pause_page("settings")))
		rows.add_child(Ui.row("Rooms", main.open_map))
		rows.add_child(Ui.row("Main menu", main.open_menu))
		if main.can_fill():
			rows.add_child(Ui.row("Leave full screen" if main.is_full() else "Full screen", func() -> void:
				main.fill()
				_close()))
		all.add_child(rows)
		if not Settings.touch:
			on.grab_focus.call_deferred()
	Ui.rise(all)


func _open_card() -> void:
	var stars := Game.stars_for(room, state)
	var used := state.used_shifts + state.used_powers
	var fewest: int = room.par.shifts + room.par.powers
	var words := [
		"It broke open" if room.boss == "big" else "Map piece found",
		Ui.plural(state.moves, "move") if stars[1]
			else "%s. The star is for %d or fewer" % [Ui.plural(state.moves, "move"), room.moves_for_star()],
		("Shifts and powers used: %d, the fewest there is" % used if used else "No shifts or powers needed")
			if stars[2] else "Shifts and powers used: %d. It can be done with %d" % [used, fewest],
	]
	var holder: Container = CenterContainer.new() if size.x > size.y else VBoxContainer.new()
	if holder is VBoxContainer:
		(holder as VBoxContainer).alignment = BoxContainer.ALIGNMENT_END
	var safe: Rect2 = main.safe()
	holder.position = safe.position + Vector2(16, 16)
	holder.size = safe.size - Vector2(32, 40)
	holder.mouse_filter = MOUSE_FILTER_IGNORE
	_over = holder
	add_child(holder)
	var card := PanelContainer.new()
	var paper := Ui.box(Color(Ui.PAPER, 0.94), 10, Color(Ui.CHALK, 0.2))
	paper.set_content_margin_all(20)
	paper.shadow_color = Color(0, 0, 0, 0.45)
	paper.shadow_size = 22
	card.add_theme_stylebox_override("panel", paper)
	card.custom_minimum_size.x = minf(holder.size.x, 390)
	holder.add_child(card)
	var all := VBoxContainer.new()
	all.add_theme_constant_override("separation", 9)
	card.add_child(all)
	all.add_child(Ui.heading(room.title, 26))
	for i in 3:
		var line := HBoxContainer.new()
		line.add_theme_constant_override("separation", 10)
		var star := Ui.mark("star" if stars[i] else "star-off", 22)
		line.add_child(star)
		var l := Ui.label(words[i], 15, Ui.CHALK if stars[i] else Color(Ui.CHALK, 0.65), true)
		l.size_flags_horizontal = SIZE_EXPAND_FILL
		line.add_child(l)
		all.add_child(line)
		if stars[i]:
			Sound.play("star", 1, 1 + i * 0.122, 0.15 + i * 0.17)
			Ui.rise(star, 0.15 + i * 0.17)
	var best: Dictionary = Game.done[room.id]
	if best.moves < state.moves:
		all.add_child(Ui.label("Your best here is %s." % Ui.plural(best.moves, "move"), 14, Color(Ui.CHALK, 0.65)))
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 6)
	var next := Ui.main_button("Go on" if index == Game.rooms.size() - 1 else "Next room", func() -> void: main.next(index))
	row.add_child(next)
	row.add_child(Ui.quiet_button("Again", restart, 16))
	row.add_child(Ui.quiet_button("Map", main.open_map, 16))
	all.add_child(Ui.space(2))
	all.add_child(row)
	if not Settings.touch:
		next.grab_focus.call_deferred()
	Ui.rise(card)
