class_name Room
extends RefCounted
## What a room is made of, read from data/rooms.json. The rooms themselves are written and
## proven in packages/nova-shift; `pnpm godot` there writes the file.


class Wall extends Box4:
	var look := "stone"


class Gate extends Box4:
	## Shut on `#`, open on `.`, one mark for each beat, round and round.
	var beat := ""

	func shut(at: int) -> bool:
		return beat[at % beat.length()] == "#"


class Door extends Box4:
	var key := 0


class Lamp:
	## A light on the line: it burns on `#` and is dark on `.`.
	var at := 0
	var length := 1
	var speed := 0
	var every := 1
	var glow := "#"
	var reach := 0

	func burns(age: int) -> bool:
		return glow[age % glow.length()] == "#"


class Ball:
	var at := Vector3i.ZERO
	var r := 1.0
	var drift := PackedInt32Array([0])
	var moving := false

	func layer(beat: int) -> int:
		return drift[beat % drift.size()]


class Token:
	var path: Array[Vector4i] = []
	var stay := 1

	func at(beat: int) -> Vector4i:
		@warning_ignore("integer_division")
		return path[(beat / stay) % path.size()]


class Stage:
	var start := Vector4i.ZERO
	var dim := 1
	var goal := Vector4i.ZERO
	var shifts := 0
	## Uses of pause, flip, turn and phase, in that order.
	var powers := Vector4i.ZERO
	var walls: Array[Wall] = []
	var gates: Array[Gate] = []
	var lamps: Array[Lamp] = []
	var balls: Array[Ball] = []
	var keys: Array[Token] = []
	var doors: Array[Door] = []
	## After this many beats everything is back where it was.
	var cycle := 1

	## Does anything here move by itself? Only then is waiting worth a button.
	func has_time() -> bool:
		return cycle > 1


var id := ""
var world := 1
var title := ""
var story := ""
var nudge := ""
var boss := ""
var par := {"moves": 0, "shifts": 0, "powers": 0}
var size := Vector4i.ONE
var dims := PackedInt32Array([1])
var stages: Array[Stage] = []


static func point(a: Array) -> Vector4i:
	return Vector4i(int(a[0]), int(a[1]), int(a[2]), int(a[3]))


static func from_data(d: Dictionary) -> Room:
	var room := Room.new()
	room.id = d.id
	room.world = int(d.world)
	room.title = d.name
	room.story = d.story
	room.nudge = d.nudge
	room.boss = d.get("boss", "")
	room.par = {"moves": int(d.par.moves), "shifts": int(d.par.shifts), "powers": int(d.par.powers)}
	room.size = point(d.size)
	room.dims = PackedInt32Array(d.dims)
	for s: Dictionary in d.stages:
		var stage := Stage.new()
		stage.start = point(s.at)
		stage.dim = int(s.dim)
		stage.goal = point(s.goal)
		stage.shifts = int(s.shifts)
		stage.powers = point(s.powers)
		stage.cycle = int(s.cycle)
		for w: Dictionary in s.walls:
			var wall := Wall.new(point(w.from), point(w.to))
			wall.look = w.look
			stage.walls.append(wall)
		for g: Dictionary in s.gates:
			var gate := Gate.new(point(g.from), point(g.to))
			gate.beat = g.beat
			stage.gates.append(gate)
		for o: Dictionary in s.doors:
			var door := Door.new(point(o.from), point(o.to))
			door.key = int(o.key)
			stage.doors.append(door)
		for l: Dictionary in s.lights:
			var lamp := Lamp.new()
			lamp.at = int(l.at)
			lamp.length = int(l.length)
			lamp.speed = int(l.speed)
			lamp.every = int(l.every)
			lamp.glow = l.glow
			lamp.reach = int(l.reach)
			stage.lamps.append(lamp)
		for b: Dictionary in s.balls:
			var ball := Ball.new()
			ball.at = Vector3i(int(b.at[0]), int(b.at[1]), int(b.at[2]))
			ball.r = float(b.r)
			ball.drift = PackedInt32Array(b.drift)
			ball.moving = b.moving
			stage.balls.append(ball)
		for k: Dictionary in s.keys:
			var key := Token.new()
			key.stay = int(k.stay)
			for p: Array in k.path:
				key.path.append(point(p))
			stage.keys.append(key)
		room.stages.append(stage)
	return room


## Moves for the second star: a good way, not a perfect one.
func moves_for_star() -> int:
	return ceili(par.moves * 1.15)
