extends SceneTree
## godot --headless --path apps/nova-shift --script tests/run.gd
## Follows every walk from the TypeScript rules, and lets the solver finish every room.

const LIMIT := 2147483647
const WHY := ["wall", "drop", "tight", "spent", "never"]
const KINDS := ["key", "hit", "fell", "stage", "won"]


func _add(sum: int, value: int) -> int:
	return (sum * 1000003 + value + 7) % LIMIT


func _read(path: String) -> Variant:
	return JSON.parse_string(FileAccess.get_file_as_string(path))


func _init() -> void:
	var rooms := {}
	for d: Dictionary in _read("res://data/rooms.json").rooms:
		rooms[d.id] = Room.from_data(d)
	var bad := 0
	var acts := 0
	for level: Dictionary in _read("res://tests/walks.json"):
		var room: Room = rooms[level.id]
		var n := 0
		for w: Dictionary in level.walks:
			var s := Rules.begin(room, int(w.stage))
			var sum := 1
			for a: float in w.acts:
				var o := Rules.act(room, s, int(a))
				acts += 1
				if o.ok:
					s = o.state
					for v: int in s.line():
						sum = _add(sum, v)
					for e: Array in o.events:
						sum = _add(sum, KINDS.find(e[0]))
				else:
					sum = _add(sum, 1000 + WHY.find(o.why))
			if sum != int(w.sum) or s.won != w.won:
				bad += 1
				printerr("%s: walk %d goes differently here" % [level.id, n])
			n += 1
	for id: String in rooms:
		var room: Room = rooms[id]
		var moves := 0
		var spent := 0
		var began := Time.get_ticks_msec()
		for i in room.stages.size():
			var solver := Solver.new(room, Rules.begin(room, i))
			solver.run(-1)
			if solver.acts.is_empty():
				bad += 1
				printerr("%s: stage %d can't be done" % [id, i])
			for a in solver.acts:
				if a < Rules.SHIFT:
					moves += 1
				else:
					spent += 1
		print("%-14s %d moves, %d shifts and powers, %d ms" % [id, moves, spent, Time.get_ticks_msec() - began])
		if moves != room.par.moves or spent != room.par.shifts + room.par.powers:
			bad += 1
			printerr("%s: the best way here isn't the par" % id)
	print("%d acts compared, %d rooms solved, %d problems" % [acts, rooms.size(), bad])
	quit(1 if bad else 0)
