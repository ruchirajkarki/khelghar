class_name Rules
extends RefCounted
## The rules, step for step the same as packages/nova-shift/src/rules.ts. Nova is as wide
## as the dimension he is in: three cells along every axis he has, one along the rest.
## Time moves in beats, one for each step he takes, so nothing here needs a clock.
## tests/run.gd replays thousands of acts from the TypeScript rules and compares.

## Acts: a step is 0 to 6, a shift is 10 plus the dimension, the power is 20.
enum { RIGHT, LEFT, FAR, NEAR, ANA, KATA, WAIT }
const SHIFT := 10
const POWER := 20

## How long Pause holds everything but Nova, in steps.
const PAUSE_BEATS := 4

## Refusals.
const WALL := "wall"
const DROP := "drop"
const TIGHT := "tight"
const SPENT := "spent"
const NEVER := "never"


class Outcome:
	var ok := false
	var why := ""
	var state: State
	## Each one is [name, value]: key, hit, fell, stage, won.
	var events: Array = []

	func has(what: String) -> bool:
		for e: Array in events:
			if e[0] == what:
				return true
		return false

	func value(what: String) -> Variant:
		for e: Array in events:
			if e[0] == what:
				return e[1]
		return null


static func _no(why: String) -> Outcome:
	var o := Outcome.new()
	o.why = why
	return o


static func _yes(state: State, events: Array = []) -> Outcome:
	var o := Outcome.new()
	o.ok = true
	o.state = state
	o.events = events
	return o


## The world axis and direction of "right" after so many quarter turns.
static func right_of(turn: int) -> Vector2i:
	return [Vector2i(0, 1), Vector2i(2, -1), Vector2i(0, -1), Vector2i(2, 1)][posmod(turn, 4)]


## The same for "far".
static func far_of(turn: int) -> Vector2i:
	return [Vector2i(2, -1), Vector2i(0, -1), Vector2i(2, 1), Vector2i(0, 1)][posmod(turn, 4)]


## The axis he keeps when he goes flat.
static func line_axis(turn: int) -> int:
	return 2 if turn % 2 else 0


## How far his body reaches from its middle along each axis.
static func reach(dim: int, turn: int, thin: bool) -> Vector4i:
	if dim == 4:
		return Vector4i(1, 1, 1, 0 if thin else 1)
	if dim == 3:
		return Vector4i(1, 1, 1, 0)
	var tall := 1 if dim == 2 else 0
	return Vector4i(0, tall, 1, 0) if turn % 2 else Vector4i(1, tall, 0, 0)


static func body_box(at: Vector4i, dim: int, turn: int, thin: bool) -> Box4:
	var r := reach(dim, turn, thin)
	return Box4.new(at - r, at + r)


static func body_of(s: State) -> Box4:
	return body_box(s.at, s.dim, s.turn, s.thin)


static func _ball_touches(ball: Room.Ball, beat: int, body: Box4) -> bool:
	var c := Vector4i(ball.at.x, ball.at.y, ball.at.z, ball.layer(beat))
	var d := c.clamp(body.from, body.to) - c
	# Half a cell of room, so a ball that only brushes a corner is not in the way.
	return d.x * d.x + d.y * d.y + d.z * d.z + d.w * d.w < ball.r * ball.r


## Can a body be at this place at this beat? `was` is where he is now: a gate never shuts
## on him.
static func fits(room: Room, s: State, box: Box4, was: Box4) -> bool:
	var a := box.from
	var b := box.to
	var size := room.size
	if a.x < 0 or a.y < 0 or a.z < 0 or a.w < 0:
		return false
	if b.x >= size.x or b.y >= size.y or b.z >= size.z or b.w >= size.w:
		return false
	var stage := room.stages[s.stage]
	for wall in stage.walls:
		if wall.touches(box):
			return false
	for door in stage.doors:
		if not (s.keys & (1 << door.key)) and door.touches(box):
			return false
	for ball in stage.balls:
		if not ball.moving and _ball_touches(ball, s.beat, box):
			return false
	for gate in stage.gates:
		if gate.shut(s.beat) and gate.touches(box) and not gate.touches(was):
			return false
	return true


static func _caught(stage: Room.Stage, s: State) -> bool:
	var box := body_of(s)
	for lamp in stage.lamps:
		var age := s.beat % lamp.every
		while true:
			if absi(lamp.speed) * age > lamp.reach or (lamp.speed == 0 and age >= lamp.every):
				break
			var front := lamp.at + lamp.speed * age
			var back := front - (-1 if lamp.speed < 0 else 1) * (lamp.length - 1)
			if lamp.burns(age) and mini(front, back) <= box.to.x and maxi(front, back) >= box.from.x:
				return true
			age += lamp.every
	for ball in stage.balls:
		if ball.moving and _ball_touches(ball, s.beat, box):
			return true
	return false


## Is anything solid right under his feet?
static func _stands_on(room: Room, s: State, box: Box4) -> bool:
	var row := box.from.y - 1 if s.fall < 0 else box.to.y + 1
	if row < 0 or row >= room.size.y:
		return false
	var under := Box4.new(box.from, box.to)
	under.from.y = row
	under.to.y = row
	var stage := room.stages[s.stage]
	for wall in stage.walls:
		if wall.touches(under):
			return true
	for door in stage.doors:
		if not (s.keys & (1 << door.key)) and door.touches(under):
			return true
	for gate in stage.gates:
		if gate.shut(s.beat) and gate.touches(under):
			return true
	for ball in stage.balls:
		if not ball.moving and _ball_touches(ball, s.beat, under):
			return true
	return false


const NOWHERE := Vector4i(-9999, 0, 0, 0)


## Where he lands from here, or NOWHERE if there is nothing below. A line has no down.
static func _land(
	room: Room, s: State, at: Vector4i, dim: int, turn: int, thin: bool, was: Box4
) -> Vector4i:
	if dim == 1:
		return at
	var box := body_box(at, dim, turn, thin)
	while true:
		if _stands_on(room, s, box):
			return at
		var y := at.y + s.fall
		if y < 1 or y > room.size.y - 2:
			return NOWHERE
		var next := Box4.new(box.from, box.to)
		next.from.y += s.fall
		next.to.y += s.fall
		if not fits(room, s, next, was):
			return at
		at.y = y
		box = next
	return NOWHERE


static func begin(room: Room, index := 0) -> State:
	var stage := room.stages[index]
	var s := State.new()
	s.stage = index
	s.at = stage.start
	s.dim = stage.dim
	s.shifts = stage.shifts
	s.powers = stage.powers
	return s


static func _again(room: Room, index: int, old: State) -> State:
	var s := begin(room, index)
	s.moves = old.moves
	s.used_shifts = old.used_shifts
	s.used_powers = old.used_powers
	return s


## Keys, the goal, and the next stage. May change `s`, which must be new.
static func _settle(room: Room, s: State, events: Array) -> Outcome:
	var stage := room.stages[s.stage]
	var box := body_of(s)
	for i in stage.keys.size():
		if s.keys & (1 << i) or not box.holds(stage.keys[i].at(s.beat)):
			continue
		s.keys |= 1 << i
		events.append(["key", i])
	if box.holds(stage.goal):
		if s.stage + 1 < room.stages.size():
			s = _again(room, s.stage + 1, s)
			events.append(["stage", s.stage])
		else:
			s.won = true
			events.append(["won", 0])
	return _yes(s, events)


## A beat passes, and whatever moves, moves. May change `s`, which must be new.
static func _tick(room: Room, s: State, events: Array) -> Outcome:
	var stage := room.stages[s.stage]
	if s.held:
		s.held -= 1
	else:
		s.beat = (s.beat + 1) % stage.cycle
	var landed := _land(room, s, s.at, s.dim, s.turn, s.thin, body_of(s))
	if landed == NOWHERE or _caught(stage, s):
		events.append(["hit", s.at])
		var next := _again(room, s.stage, s)
		next.keys = s.keys
		return _yes(next, events)
	if landed.y != s.at.y:
		events.append(["fell", absi(landed.y - s.at.y)])
		s.at = landed
	return _settle(room, s, events)


static func _step(room: Room, state: State, way: int) -> Outcome:
	var events: Array = []
	var s := state.copy()
	s.moves += 1
	if way == WAIT:
		return _tick(room, s, events)
	if (way == FAR or way == NEAR) and s.dim < 3:
		return _no(NEVER)
	if (way == ANA or way == KATA) and s.dim < 4:
		return _no(NEVER)
	var go := Vector4i.ZERO
	match way:
		RIGHT, LEFT:
			var r := right_of(s.turn)
			go[r.x] = r.y if way == RIGHT else -r.y
		FAR, NEAR:
			var f := far_of(s.turn)
			go[f.x] = f.y if way == FAR else -f.y
		ANA:
			go.w = 1
		KATA:
			go.w = -1
	var was := body_of(state)
	var at := state.at + go
	if not fits(room, state, Box4.new(was.from + go, was.to + go), was):
		# One cell up is a stair, and he climbs it by himself.
		var up := Vector4i(0, -s.fall, 0, 0)
		if (
			s.dim == 1
			or go.w != 0
			or not fits(room, state, Box4.new(was.from + up, was.to + up), was)
			or not fits(room, state, Box4.new(was.from + up + go, was.to + up + go), was)
		):
			return _no(WALL)
		at += up
	var landed := _land(room, state, at, s.dim, s.turn, s.thin, was)
	if landed == NOWHERE:
		return _no(DROP)
	var cells := absi(landed.y - at.y)
	if cells > 1:
		events.append(["fell", cells])
	s.at = landed
	return _tick(room, s, events)


static func _shift(room: Room, state: State, dim: int) -> Outcome:
	if dim == state.dim or not room.dims.has(dim):
		return _no(NEVER)
	if not state.shifts:
		return _no(SPENT)
	var was := body_of(state)
	if not fits(room, state, body_box(state.at, dim, state.turn, false), was):
		return _no(TIGHT)
	var landed := _land(room, state, state.at, dim, state.turn, false, was)
	if landed == NOWHERE:
		return _no(DROP)
	var s := state.copy()
	s.dim = dim
	s.thin = false
	s.at = landed
	s.shifts -= 1
	s.used_shifts += 1
	if _caught(room.stages[s.stage], s):
		return _no(TIGHT)
	var cells := absi(landed.y - state.at.y)
	return _settle(room, s, [["fell", cells]] if cells else [])


static func _power(room: Room, state: State) -> Outcome:
	var i := state.dim - 1
	if not room.stages[state.stage].powers[i]:
		return _no(NEVER)
	if not state.powers[i]:
		return _no(SPENT)
	var s := state.copy()
	s.powers[i] -= 1
	s.used_powers += 1
	match state.dim:
		1:
			if state.held == PAUSE_BEATS:
				return _no(NEVER)
			s.held = PAUSE_BEATS
			return _yes(s)
		3:
			s.turn = (s.turn + 1) % 4
			return _yes(s)
		4:
			if state.thin:
				return _no(NEVER)
			s.thin = true
			return _yes(s)
	s.fall = -s.fall
	var landed := _land(room, s, s.at, s.dim, s.turn, s.thin, body_of(s))
	if landed == NOWHERE:
		return _no(DROP)
	var cells := absi(landed.y - state.at.y)
	s.at = landed
	return _settle(room, s, [["fell", cells]] if cells else [])


static func act(room: Room, state: State, what: int) -> Outcome:
	if state.won:
		return _no(NEVER)
	if what == POWER:
		return _power(room, state)
	if what > SHIFT:
		return _shift(room, state, what - SHIFT)
	return _step(room, state, what)


## Everything he could try from here.
static func choices(room: Room, s: State) -> PackedInt32Array:
	var out := PackedInt32Array([RIGHT, LEFT])
	if s.dim >= 3:
		out.append(FAR)
		out.append(NEAR)
	if s.dim == 4:
		out.append(ANA)
		out.append(KATA)
	if room.stages[s.stage].has_time():
		out.append(WAIT)
	if s.shifts:
		for dim in room.dims:
			if dim != s.dim:
				out.append(SHIFT + dim)
	if s.powers[s.dim - 1]:
		out.append(POWER)
	return out
